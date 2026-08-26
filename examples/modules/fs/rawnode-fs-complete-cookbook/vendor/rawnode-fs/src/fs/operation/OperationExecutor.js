'use strict';

import { performance } from 'node:perf_hooks';
import { AdmissionController } from './AdmissionController.js';
import { OperationContext, getOperationContext, withOperationContext } from './OperationContext.js';
import {
  DeliveryState,
  deliveryMayHaveCommitted,
  deliveryWasAttempted,
} from './DeliveryState.js';
import {
  RNFSOperationAbortedError,
  normalizeError,
  serializeRNFSError,
} from '../errors.js';

function isReadable(value) {
  return value && typeof value.on === 'function' && typeof value.pipe === 'function';
}

function boundedSubject(value) {
  const text = value == null ? '' : String(value);
  const query = text.indexOf('?');
  const withoutQuery = query === -1 ? text : `${text.slice(0, query)}?[redacted]`;
  return withoutQuery.length > 1024 ? `${withoutQuery.slice(0, 1024)}…` : withoutQuery;
}

function operationLabels(operation) {
  return {
    op: operation.operation,
    mount: operation.mount || 'none',
  };
}

export class OperationExecutor {
  constructor(options = {}) {
    this.metrics = options.metrics || null;
    this.emit = typeof options.emit === 'function' ? options.emit : null;
    this.logger = options.logger || null;
    this.defaultTimeoutMs = Math.max(0, Number(options.defaultTimeoutMs || options.deadlineMs || 0));
    this.observabilityStrict = options.observabilityStrict === true;
    this.historyLimit = Math.max(0, Math.min(10_000, Number(options.historyLimit ?? 256) || 0));
    this.history = [];
    this.active = new Map();
    this.admission = options.admission instanceof AdmissionController
      ? options.admission
      : new AdmissionController(options.admission || options);
    this.closed = false;
  }

  async execute(spec = {}) {
    if (this.closed) throw new RNFSOperationAbortedError('Filesystem execution engine is closed.', {
      code: 'RNFS_EXECUTOR_CLOSED',
    });

    const parent = getOperationContext(spec.context);
    const operation = parent
      ? parent.child({
          operation: spec.name,
          subject: spec.subject,
          mount: spec.mount,
          mutation: spec.mutation,
          timeoutMs: spec.options?.timeoutMs,
          signal: spec.options?.signal,
          correlationId: spec.options?.correlationId,
          requestId: spec.options?.requestId,
          tenantId: spec.options?.tenantId,
          principalId: spec.options?.principalId,
          authContext: spec.options?.authContext,
          idempotencyKey: spec.options?.idempotencyKey,
          metadata: spec.metadata,
        })
      : new OperationContext({
          ...(spec.context && typeof spec.context === 'object' ? spec.context : {}),
          operation: spec.name,
          subject: spec.subject,
          mount: spec.mount,
          mutation: spec.mutation,
          timeoutMs: spec.options?.timeoutMs ?? this.defaultTimeoutMs,
          deadlineAt: spec.options?.deadlineAt,
          signal: spec.options?.signal,
          correlationId: spec.options?.correlationId,
          requestId: spec.options?.requestId,
          tenantId: spec.options?.tenantId,
          principalId: spec.options?.principalId,
          authContext: spec.options?.authContext,
          idempotencyKey: spec.options?.idempotencyKey,
          bytesReserved: spec.bytes,
          metadata: spec.metadata,
        });
    const internalContext = withOperationContext(spec.context || {}, operation);
    const root = !parent;
    let lease = null;
    const started = performance.now();

    try {
      operation.deadline.throwIfAborted('admission');
      if (root) {
        lease = await this.admission.acquire(operation, {
          weight: spec.weight || 1,
          bytes: spec.bytes,
        });
        operation._lease = lease;
      } else {
        operation.admitted(0);
      }
      operation.executing();
      this.active.set(operation.operationId, operation);
      this.metrics?.inc?.('operations_total', 1, operationLabels(operation));
      this.metrics?.gauge?.('operations_active', this.active.size);
      await this._event('fs:operation:start', this._eventPayload(operation));

      const result = await spec.run({
        operation,
        context: internalContext,
        signal: operation.signal,
        deadline: operation.deadline,
      });

      if (spec.streamResult === true && isReadable(result)) {
        return this._trackStream(result, operation, lease, started);
      }

      await this._finishSuccess(operation, lease, started);
      return result;
    } catch (error) {
      throw await this._finishError(operation, lease, started, error);
    }
  }

  snapshot(options = {}) {
    return Object.freeze({
      closed: this.closed,
      active: Object.freeze([...this.active.values()].map((operation) => operation.toJSON({
        includeSubject: options.includeSubjects === true,
      }))),
      admission: this.admission.snapshot(),
      history: Object.freeze(this.history.map((entry) => Object.freeze({ ...entry }))),
    });
  }

  async close(options = {}) {
    if (this.closed) return this.snapshot();
    this.closed = true;
    this.admission.close();
    if (options.abortActive === true) {
      for (const operation of this.active.values()) operation.deadline.abort('Filesystem execution engine is closing.');
    }
    return this.snapshot();
  }

  _trackStream(stream, operation, lease, started) {
    let settled = false;
    const onAbort = () => {
      const reason = operation.signal.reason instanceof Error
        ? operation.signal.reason
        : new RNFSOperationAbortedError('Filesystem stream aborted.');
      if (!stream.destroyed) stream.destroy(reason);
    };

    const cleanup = () => {
      operation.signal.removeEventListener('abort', onAbort);
      stream.removeListener('end', onEnd);
      stream.removeListener('error', onError);
      stream.removeListener('close', onClose);
    };
    const success = () => {
      if (settled) return;
      settled = true;
      cleanup();
      void this._finishSuccess(operation, lease, started).catch((error) => {
        this.logger?.warn?.('[RNFS] Post-success observability failed', {
          operationId: operation.operationId,
          error: error?.message || String(error),
        });
      });
    };
    const failure = (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      void this._finishError(operation, lease, started, error).catch(() => {});
    };
    const onEnd = () => success();
    const onError = (error) => failure(error);
    const onClose = () => {
      if (stream.readableEnded || stream.complete === true) success();
      else failure(new RNFSOperationAbortedError('Filesystem read stream closed before completion.', {
        code: 'RNFS_STREAM_CLOSED_EARLY',
        operation,
      }));
    };

    operation.signal.addEventListener('abort', onAbort, { once: true });
    stream.once('end', onEnd);
    stream.once('error', onError);
    stream.once('close', onClose);

    Object.defineProperty(stream, 'rnfsOperation', {
      configurable: true,
      enumerable: false,
      writable: false,
      value: operation,
    });

    if (operation.signal.aborted) queueMicrotask(onAbort);
    else if (stream.readableEnded) queueMicrotask(success);
    return stream;
  }

  async _finishSuccess(operation, lease, started) {
    if (operation.outcome !== 'pending') return;
    operation.succeed();
    this.metrics?.inc?.('operations_ok_total', 1, operationLabels(operation));
    this.metrics?.observe?.('operation_duration_ms', performance.now() - started, operationLabels(operation));
    this.metrics?.observe?.('operation_queue_ms', operation.queueDurationMs, operationLabels(operation));
    if (operation.bytesTransferred > 0) this.metrics?.inc?.('bytes_transferred_total', operation.bytesTransferred, operationLabels(operation));
    this._release(operation, lease);
    this._remember(operation, null);
    await this._event('fs:operation:success', this._eventPayload(operation));
  }

  async _finishError(operation, lease, started, error) {
    if (operation.outcome === 'success') {
      return normalizeError(error, {
        operation,
        committed: true,
        delivery: operation.delivery || DeliveryState.ACKNOWLEDGED,
      });
    }
    if (operation.outcome === 'error') return normalizeError(error, { operation });
    if (operation.mutation && deliveryWasAttempted(operation) && operation.delivery !== DeliveryState.SERVER_REJECTED) {
      operation.markDelivery(DeliveryState.OUTCOME_UNKNOWN);
    }
    operation.fail(error);
    const normalized = normalizeError(error, {
      code: `RNFS_${String(operation.operation || 'operation').replace(/[^a-z0-9]+/gi, '_').toUpperCase()}_FAILED`,
      operation,
      delivery: operation.delivery,
      committed: deliveryMayHaveCommitted(operation),
    });
    normalized.withOperation?.(operation, {
      delivery: operation.delivery,
      committed: deliveryMayHaveCommitted(operation),
    });
    this.metrics?.inc?.('operations_error_total', 1, {
      ...operationLabels(operation),
      code: normalized.code || 'RNFS_ERROR',
    });
    this.metrics?.observe?.('operation_duration_ms', performance.now() - started, operationLabels(operation));
    this._release(operation, lease);
    this._remember(operation, normalized);
    await this._event('fs:operation:error', {
      ...this._eventPayload(operation),
      error: serializeRNFSError(normalized),
    });
    return normalized;
  }

  _release(operation, lease) {
    this.active.delete(operation.operationId);
    this.metrics?.gauge?.('operations_active', this.active.size);
    lease?.release?.();
    operation.close();
  }

  _remember(operation, error) {
    if (!this.historyLimit) return;
    this.history.push(Object.freeze({
      ...operation.toJSON({ includeSubject: false }),
      error: error ? serializeRNFSError(error) : null,
    }));
    if (this.history.length > this.historyLimit) {
      this.history.splice(0, this.history.length - this.historyLimit);
    }
  }

  _eventPayload(operation) {
    return {
      schemaVersion: 1,
      ...operation.toJSON({ includeSubject: false }),
      subject: boundedSubject(operation.subject),
    };
  }

  async _event(name, payload) {
    if (!this.emit) return;
    try {
      await this.emit(name, payload);
    } catch (error) {
      this.logger?.warn?.('[RNFS] Observability event failed', {
        event: name,
        error: error?.message || String(error),
      });
      if (this.observabilityStrict) throw error;
    }
  }
}

export default OperationExecutor;
