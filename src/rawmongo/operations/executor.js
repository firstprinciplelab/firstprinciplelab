'use strict';

import BSON from '#bson';
import { performance } from 'node:perf_hooks';
import { createOperationContext } from '../core/operation-context.js';
import { OperationPhase } from '../core/operation-state.js';
import { DeliveryState } from '../operation/delivery.js';
import {
  commandResultError,
  normalizeMongoError,
} from '../errors.js';
import { isRetryableMongoError, shouldRetryCommand, withRetry, RetryBudget } from '../retry.js';
import { redactCommand } from '../utils/redact.js';
import { attachOperationMetadata } from './metadata.js';
import { PostAcknowledgementCoordinator } from './post-ack.js';

function toLong(value) {
  if (value instanceof BSON.Long) return value;
  if (typeof BSON.Long?.fromString === 'function') return BSON.Long.fromString(String(value ?? 0));
  return new BSON.Long(typeof value === 'bigint' ? Number(value) : value);
}

function normalizeConcern(value, kind) {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') return value;
  return kind === 'read' ? { level: value } : { w: value };
}

function mergeReadConcern(base, additions) {
  if (!base && !additions) return undefined;
  return { ...(normalizeConcern(base, 'read') || {}), ...(additions || {}) };
}

function addLabel(error, label) {
  if (!label) return error;
  if (typeof error?.addErrorLabel === 'function') error.addErrorLabel(label);
  else {
    if (!Array.isArray(error.labels)) error.labels = [];
    if (!error.labels.includes(label)) error.labels.push(label);
    error.errorLabels = error.labels;
  }
  return error;
}

function retryCount(clientOptions, options, classification) {
  if (options.retry === false) return 0;
  const configured = options.retries ?? clientOptions.retries;
  if (configured != null) return Math.max(0, Number(configured) | 0);
  if (clientOptions.profile === 'compat') return 0;
  return classification.retryableRead || classification.retryableWrite ? 1 : 0;
}

function hasClientListeners(client, eventName) {
  try { return typeof client?.listenerCount === 'function' && client.listenerCount(eventName) > 0; }
  catch { return false; }
}

/** Observability listeners are never allowed to change database semantics. */
function emitObserved(client, eventName, payload) {
  if (!hasClientListeners(client, eventName)) return null;
  try {
    client.emit(eventName, typeof payload === 'function' ? payload() : payload);
    return null;
  } catch (error) {
    try {
      if (eventName !== 'observerError' && hasClientListeners(client, 'observerError')) {
        client.emit('observerError', { event: eventName, error });
      }
    } catch {}
    return error;
  }
}

function safely(callback) {
  try { return callback(); }
  catch { return undefined; }
}

function operationAttributes(context) {
  return {
    'db.system': 'mongodb',
    'db.name': context.dbName,
    'db.operation.name': context.commandName,
    'rawmongo.operation.id': context.operationId,
    'rawmongo.tenant.present': context.tenantId != null,
  };
}

export class OperationExecutor {
  constructor(client, topology, options = {}) {
    this.client = client;
    this.topology = topology;
    this.options = options;
    this.postAcknowledgement = options.postAcknowledgement
      || client.postAcknowledgement
      || new PostAcknowledgementCoordinator({
        policy: options.postCommitPolicy || client.options?.postCommitPolicy || 'propagate',
        events: client,
        metrics: client.metricsCollector,
        recorder: client.flightRecorder,
      });
  }

  async execute(dbName, command, options = {}) {
    const context = createOperationContext(dbName, command, {
      ...options,
      commandDescriptorRegistry: options.commandDescriptorRegistry || this.client.commandDescriptors,
    }, {
      ...this.client.options,
      commandDescriptorRegistry: this.client.commandDescriptors,
    });
    context.execution.begin();
    const capabilities = this.topology.capabilities();
    let implicitSession = null;

    const span = this.client.tracer?.startSpan?.(`rawmongo.${context.commandName}`, {
      traceId: context.traceId || undefined,
      spanId: context.spanId || undefined,
      kind: 'client',
      attributes: operationAttributes(context),
    });
    if (span?.traceId && !context.traceId) context.traceId = span.traceId;
    if (span?.spanId && !context.spanId) context.spanId = span.spanId;

    const mayUseSession = context.classification.supportsSession
      && options.session !== null
      && capabilities.sessions;
    if (!context.session && mayUseSession) {
      implicitSession = this.client.startSession({ explicit: false, causalConsistency: false });
      context.session = implicitSession;
    }

    const requestedRetry = shouldRetryCommand(command, {
      ...this.client.options,
      ...options,
      session: context.session,
      retryReads: options.retryReads ?? this.client.options.retryReads,
      retryWrites: options.retryWrites ?? this.client.options.retryWrites,
    });
    const retryableRead = context.classification.retryableRead;
    const retryableWrite = context.classification.retryableWrite
      && capabilities.retryableWrites
      && context.session
      && !context.session.inTransaction;
    const retryableWriteIdentity = requestedRetry && retryableWrite;
    const safeRetry = requestedRetry && (retryableRead || retryableWrite);
    const retries = safeRetry ? retryCount(this.client.options, options, context.classification) : 0;
    context.retryBudget = options.retryBudget || new RetryBudget({ retries, deadline: context.deadline });

    if (retryableWriteIdentity) {
      context.retryableWriteTxnNumber = context.session.nextTransactionNumber();
    }

    try {
      const acknowledged = await withRetry(({ attempt, history }) => {
        context.retryHistory = history.slice();
        context.retryBudget = new RetryBudget({
          maxAttempts: retries + 1,
          deadline: context.deadline,
          attempt,
          history,
        });
        return this.executeOnce(context, { ...options, attempt });
      }, {
        retries,
        baseDelayMS: options.retryBaseDelayMS ?? this.client.options.retryBaseDelayMS ?? 25,
        maxDelayMS: options.retryMaxDelayMS ?? this.client.options.retryMaxDelayMS ?? 1000,
        jitter: options.retryJitter ?? this.client.options.retryJitter ?? 0.2,
        deadline: context.deadline,
        signal: context.deadline.signal,
        retryOn: (error) => {
          // This is the hard boundary: an acknowledged or outcome-sensitive
          // delivered command can never re-enter the database retry loop.
          if (context.execution.retryProhibited || error?.committed === true) return false;
          if ([DeliveryState.ACKNOWLEDGED, DeliveryState.POSSIBLY_EXECUTED, DeliveryState.OUTCOME_UNKNOWN].includes(error?.delivery)) return false;
          return isRetryableMongoError(error);
        },
        onRetry: (error, info) => {
          context.retryHistory = info.history.slice();
          context.execution.retry(error, { nextAttempt: info.nextAttempt, delayMS: info.delayMS });
          safely(() => this.client.metricsCollector?.recordRetry?.(context.commandName, error, info));
          emitObserved(this.client, 'commandRetry', () => ({
            operationId: context.operationId,
            correlationId: context.correlationId,
            commandName: context.commandName,
            dbName,
            attempt: info.nextAttempt,
            delayMS: info.delayMS,
            history: info.history,
            error,
          }));
          span?.addEvent?.('retry', { attempt: info.nextAttempt, delayMS: info.delayMS, code: error?.code || null });
          if (context.selectedServer && !context.session?.inTransaction) {
            this.topology.clearServer(context.selectedServer, error);
          }
        },
      });

      context.execution.startPostAck({ actions: true });
      const result = await this._afterAcknowledgement(acknowledged, context, options);
      context.execution.complete();
      safely(() => this.client.flightRecorder?.record?.('operationCompleted', context.execution.snapshot()));
      span?.setAttributes?.({
        'rawmongo.delivery': context.delivery,
        'rawmongo.committed': context.execution.committed,
        'rawmongo.attempts': context.execution.attempt + 1,
        'server.address': context.selectedServer || '',
      });
      span?.end?.();
      return result;
    } catch (error) {
      const normalized = error?.operationId
        ? error
        : normalizeMongoError(error, {
          operationId: context.operationId,
          correlationId: context.correlationId,
          traceId: context.traceId,
          spanId: context.spanId,
          tenantId: context.tenantId,
          commandName: context.commandName,
          dbName: context.dbName,
          server: context.selectedServer,
          retryHistory: context.retryHistory,
          delivery: context.delivery,
          committed: context.execution.committed,
          phase: context.phase,
        });
      context.execution.fail(normalized);
      safely(() => this.client.flightRecorder?.record?.('operationFailed', {
        ...context.execution.snapshot(),
        error: normalized,
      }));
      span?.recordException?.(normalized)?.end?.();
      throw normalized;
    } finally {
      if (implicitSession) await implicitSession.endSession({ command: false }).catch(() => {});
    }
  }

  _buildCommand(context) {
    const session = context.session;
    const classification = context.classification;
    const finalCommand = { ...context.command, $db: context.dbName };
    const topologyType = this.topology.description?.type;

    if (context.readPreference && context.readPreference !== 'primary' && topologyType === 'Sharded') {
      finalCommand.$readPreference = typeof context.readPreference === 'string'
        ? { mode: context.readPreference }
        : context.readPreference;
    }

    let readConcern = normalizeConcern(context.readConcern, 'read');
    if (session?.snapshotEnabled && classification.read) readConcern = mergeReadConcern(readConcern, { level: 'snapshot' });
    if (session?.causalConsistency && session.operationTime && classification.read && !session.inTransaction) {
      readConcern = mergeReadConcern(readConcern, { afterClusterTime: session.operationTime });
    }

    const transactionCommand = classification.transactionCommand;
    const inTransaction = session?.inTransaction === true;
    if (inTransaction && session.transactionState === 'starting' && !transactionCommand) {
      readConcern = mergeReadConcern(session.transactionOptions?.readConcern, readConcern);
    }
    if (readConcern && finalCommand.readConcern === undefined) finalCommand.readConcern = readConcern;

    if ((!inTransaction || transactionCommand) && (classification.write || transactionCommand)) {
      const concern = normalizeConcern(context.writeConcern, 'write');
      if (concern !== undefined && finalCommand.writeConcern === undefined) finalCommand.writeConcern = concern;
    } else if (inTransaction && !transactionCommand) {
      delete finalCommand.writeConcern;
    }

    let startTransactionApplied = false;
    if (session && classification.supportsSession) {
      session.assertUsable();
      finalCommand.lsid = session.id;
      if (session.clusterTime && finalCommand.$clusterTime === undefined) finalCommand.$clusterTime = session.clusterTime;

      if (inTransaction || transactionCommand) {
        finalCommand.txnNumber = toLong(session.transactionNumber?.() ?? session.txnNumber);
        finalCommand.autocommit = false;
        if (session.transactionState === 'starting' && !transactionCommand) {
          finalCommand.startTransaction = true;
          startTransactionApplied = true;
        }
      } else if (context.retryableWriteTxnNumber != null && classification.retryableWrite) {
        finalCommand.txnNumber = toLong(context.retryableWriteTxnNumber);
        if (context.statementIds.length === 1) finalCommand.stmtId ??= context.statementIds[0];
        else if (context.statementIds.length > 1) finalCommand.stmtIds ??= context.statementIds;
      }
    }

    return { finalCommand, startTransactionApplied };
  }

  async executeOnce(context, options = {}) {
    context.deadline.throwIfExpired('operation');
    context.execution.beginAttempt(options.attempt || 0);
    const session = context.session;
    const { finalCommand, startTransactionApplied } = this._buildCommand(context);
    const checkoutStartedAt = performance.now();
    const operationStartedAt = checkoutStartedAt;
    let handle = null;
    let event = null;

    try {
      handle = await this.topology.acquire(context, options);
      context.connection = handle.connection;
      context.selectedServer = handle.server.address;
      context.execution.checkedOut(handle.server.address, handle.connection.id).writing();
      if (session?.inTransaction && !session.pinnedConnection) {
        session.pin(handle.server, handle.pool, handle.connection);
      }

      const checkedOutAt = performance.now();
      event = {
        operationId: context.operationId,
        correlationId: context.correlationId,
        traceId: context.traceId,
        spanId: context.spanId,
        tenantId: context.tenantId,
        commandName: context.commandName,
        dbName: context.dbName,
        requestId: context.legacyRequestId,
        wireRequestId: context.wireRequestId ?? null,
        connectionId: handle.connection.id,
        server: handle.server.address,
        checkoutMS: checkedOutAt - checkoutStartedAt,
        attempt: options.attempt || 0,
      };
      emitObserved(this.client, 'commandStarted', () => ({
        ...event,
        command: this.client._redactCommands
          ? redactCommand(finalCommand, { fields: this.client._redactFields })
          : finalCommand,
      }));

      const commandOptions = {
        ...context.options,
        ...options,
        deadline: context.deadline,
        signal: context.deadline.signal,
        wireRequestId: context.wireRequestId,
        isWrite: context.classification.write,
        moreToCome: context.classification.unacknowledged || options.moreToCome === true,
      };
      if (context.deadline.finite) commandOptions.timeoutMS = context.deadline.remainingMS();

      const startedAt = performance.now();
      const result = await handle.connection.command(finalCommand, commandOptions);
      const commandError = commandResultError(result, {
        operationId: context.operationId,
        correlationId: context.correlationId,
        traceId: context.traceId,
        spanId: context.spanId,
        tenantId: context.tenantId,
        commandName: context.commandName,
        dbName: context.dbName,
        server: handle.server.address,
        wireRequestId: result?.responseTo ?? context.wireRequestId,
        requestId: context.legacyRequestId,
        retryHistory: context.retryHistory,
      });
      if (commandError) throw commandError;

      // Crossing this line permanently disables command retries.
      if (context.classification.unacknowledged || options.moreToCome === true) {
        context.execution.deliveredUnknown({ server: handle.server.address });
      } else {
        context.execution.serverResult().acknowledge({ server: handle.server.address });
      }

      return Object.freeze({
        result,
        finalCommand,
        startTransactionApplied,
        event,
        durationMS: performance.now() - startedAt,
        server: handle.server.address,
        connectionId: handle.connection.id,
      });
    } catch (error) {
      const normalized = normalizeMongoError(error, {
        operationId: context.operationId,
        correlationId: context.correlationId,
        traceId: context.traceId,
        spanId: context.spanId,
        tenantId: context.tenantId,
        commandName: context.commandName,
        dbName: context.dbName,
        server: handle?.server?.address || context.selectedServer,
        retryHistory: context.retryHistory,
        delivery: error?.delivery || context.delivery,
      });
      context.execution.setDelivery(normalized.delivery || context.delivery);

      const attempted = ![DeliveryState.NOT_ADMITTED, DeliveryState.QUEUED].includes(normalized.delivery);
      if (startTransactionApplied) {
        if (attempted) session?.markTransactionInProgress?.();
        else session?.markTransactionStarting?.();
      }

      if (isRetryableMongoError(normalized) && !context.execution.retryProhibited) {
        if (context.classification.transactionCommand && context.commandName === 'commitTransaction') {
          addLabel(normalized, 'UnknownTransactionCommitResult');
        } else if (session?.inTransaction) {
          addLabel(normalized, 'TransientTransactionError');
        } else if (context.classification.retryableWrite && context.retryableWriteTxnNumber != null) {
          addLabel(normalized, 'RetryableWriteError');
        }
        if (handle?.server && !session?.inTransaction) handle.server.requestCheck?.();
      }

      const durationMS = performance.now() - operationStartedAt;
      safely(() => this.client.metricsCollector?.recordCommand?.(context.commandName, durationMS, normalized));
      emitObserved(this.client, 'commandFailed', () => ({
        ...(event || {
          operationId: context.operationId,
          correlationId: context.correlationId,
          commandName: context.commandName,
          dbName: context.dbName,
          connectionId: handle?.connection?.id ?? null,
          server: handle?.server?.address ?? context.selectedServer ?? null,
        }),
        durationMS,
        error: normalized,
      }));
      throw normalized;
    } finally {
      const pinned = session?.pinnedConnection === handle?.connection;
      if (handle && !pinned) this.topology.release(handle);
    }
  }

  async _afterAcknowledgement(envelope, context, options = {}) {
    const { result, startTransactionApplied, event, durationMS, server, connectionId } = envelope;
    const session = context.session;
    const actions = [
      {
        kind: 'session',
        policy: 'propagate',
        run: () => {
          if (!session) return;
          if (result?.$clusterTime) session.advanceClusterTime(result.$clusterTime);
          if (result?.operationTime) session.advanceOperationTime(result.operationTime);
          if (startTransactionApplied) session.markTransactionInProgress();
        },
      },
      {
        kind: 'metrics',
        policy: 'isolate',
        run: () => this.client.metricsCollector?.recordCommand?.(context.commandName, durationMS, null),
      },
      {
        kind: 'observer',
        policy: options.observerFailurePolicy || this.client.options.observerFailurePolicy || 'isolate',
        run: () => {
          const error = emitObserved(this.client, 'commandSucceeded', () => ({
            ...event,
            durationMS,
            durationMs: durationMS,
            ok: result?.ok ?? 1,
            acknowledged: result?.acknowledged !== false && context.execution.committed,
            delivery: context.delivery,
          }));
          if (error) throw error;
          if (durationMS >= this.client._slowCommandMS) {
            const slowError = emitObserved(this.client, 'commandSlow', () => ({ ...event, durationMS, durationMs: durationMS }));
            if (slowError) throw slowError;
          }
        },
      },
      {
        kind: 'metadata',
        policy: 'propagate',
        replaceResult: true,
        run: (value) => attachOperationMetadata(value, {
          operationId: context.operationId,
          correlationId: context.correlationId,
          traceId: context.traceId,
          spanId: context.spanId,
          server,
          connectionId,
          retryHistory: context.retryHistory.slice(),
          readPreference: context.readPreference,
          delivery: context.delivery,
          committed: context.execution.committed,
        }),
      },
      context.classification.write && this.client.queryCache ? {
        kind: 'cache',
        policy: options.cacheFailurePolicy || this.client.options.cacheFailurePolicy || 'propagate',
        run: async () => this.client.queryCache.invalidateForCommand(context.dbName, context.command, {
          session,
          operationId: context.operationId,
          committed: context.execution.committed,
          delivery: context.delivery,
          failurePolicy: options.cacheFailurePolicy || this.client.options.cacheFailurePolicy || 'propagate',
        }),
      } : null,
      this.client.applyResultCodecs ? {
        kind: 'codec',
        policy: options.codecFailurePolicy || this.client.options.codecFailurePolicy || 'propagate',
        replaceResult: true,
        run: (value) => this.client.applyResultCodecs(value, context),
      } : null,
    ].filter(Boolean);

    return this.postAcknowledgement.run(result, context, actions, {
      policy: options.postCommitPolicy || this.client.options.postCommitPolicy || 'propagate',
    });
  }
}
