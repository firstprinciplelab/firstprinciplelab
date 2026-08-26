'use strict';

import BSON from '#bson';
import { Deadline } from '../core/deadline.js';
import { withRetry, isRetryableMongoError } from '../retry.js';
import {
  RawMongoObserverError,
  RawMongoPostCommitError,
  RawMongoTransactionError,
  normalizeMongoError,
} from '../errors.js';
import { runMongoContext, getMongoContext } from '../context.js';

const STATES = Object.freeze({
  NONE: 'none',
  STARTING: 'starting',
  IN_PROGRESS: 'inProgress',
  COMMITTING: 'committing',
  COMMITTED: 'committed',
  COMMIT_UNKNOWN: 'commitUnknown',
  COMMIT_FAILED: 'commitFailed',
  ABORTING: 'aborting',
  ABORTED: 'aborted',
});

function labels(error) { return error?.labels || error?.errorLabels || []; }
function normalizePolicy(value, fallback = 'propagate') {
  const policy = String(value || fallback);
  return ['isolate', 'collect', 'propagate'].includes(policy) ? policy : fallback;
}
function safeEmit(client, event, payload) {
  if (!client || typeof client.emit !== 'function') return null;
  try { client.emit(event, payload); return null; }
  catch (error) {
    try {
      if (event !== 'observerError' && client.listenerCount?.('observerError') > 0) {
        client.emit('observerError', { event, error, subsystem: 'session' });
      }
    } catch {}
    return error;
  }
}

export class ClientSession {
  constructor(client, options = {}) {
    this.client = client;
    this.options = options;
    this.serverSession = options.serverSession || client?._sessionPool?.acquire?.() || {
      id: { id: new BSON.UUID() },
      txnNumber: 0n,
      dirty: false,
      nextTransactionNumber() { this.txnNumber += 1n; return this.txnNumber; },
    };
    this.id = this.serverSession.id;
    this.inTransaction = false;
    this.txnNumber = Number(this.serverSession.txnNumber || 0n);
    this.isStartingTransaction = false;
    this.hasEnded = false;
    this.transactionState = STATES.NONE;
    this.transactionOptions = null;
    this.txnOptions = null; // legacy alias
    this.transactionEmpty = true;
    this.clusterTime = null;
    this.operationTime = null;
    this.pinnedServer = null;
    this.pinnedPool = null;
    this.pinnedConnection = null;
    this.explicit = options.explicit !== false;
    this.causalConsistency = options.causalConsistency !== false;
    this.snapshotEnabled = options.snapshot === true;
    this._afterCommit = [];
    this._afterRollback = [];
    this._commitResult = null;
    this._commitPromise = null;
    this._abortPromise = null;
    this._endPromise = null;
    this.client?._activeSessions?.add?.(this);
    safeEmit(this.client, 'sessionStarted', { session: this, explicit: this.explicit });
  }

  assertUsable() {
    if (this.hasEnded) throw new RawMongoTransactionError('Cannot use a session that has ended.');
    return this;
  }

  nextTransactionNumber() {
    this.assertUsable();
    const value = this.serverSession.nextTransactionNumber();
    this.txnNumber = Number(value);
    return value;
  }

  transactionNumber() { return this.serverSession.txnNumber; }

  startTransaction(options = {}) {
    this.assertUsable();
    if (this.inTransaction || [STATES.STARTING, STATES.IN_PROGRESS, STATES.COMMITTING].includes(this.transactionState)) {
      throw new RawMongoTransactionError('Transaction already in progress');
    }
    if (this.snapshotEnabled) throw new RawMongoTransactionError('Snapshot sessions cannot start transactions.');
    if (this.client?.connected && this.client.capabilities?.().transactions === false) {
      throw new RawMongoTransactionError('The connected MongoDB deployment does not support transactions.');
    }

    this.inTransaction = true;
    this.isStartingTransaction = true;
    this.transactionState = STATES.STARTING;
    this.transactionEmpty = true;
    this.nextTransactionNumber();
    this.transactionOptions = {
      ...(this.options.defaultTransactionOptions || {}),
      ...options,
    };
    this._afterCommit.length = 0;
    this._afterRollback.length = 0;
    this._commitResult = null;
    this._commitPromise = null;
    this._abortPromise = null;
    this.txnOptions = this.transactionOptions;
    safeEmit(this.client, 'transactionStarted', { session: this, txnNumber: this.txnNumber, options: this.transactionOptions });
    return this;
  }

  markTransactionInProgress() {
    if (!this.inTransaction) return;
    this.isStartingTransaction = false;
    this.transactionState = STATES.IN_PROGRESS;
    this.transactionEmpty = false;
  }

  markTransactionStarting() {
    if (!this.inTransaction) return;
    this.isStartingTransaction = true;
    this.transactionState = STATES.STARTING;
  }

  pin(server, pool, connection) {
    if (this.pinnedConnection && this.pinnedConnection !== connection) {
      throw new RawMongoTransactionError('A transaction cannot switch pinned MongoDB connections.');
    }
    this.pinnedServer = server;
    this.pinnedPool = pool;
    this.pinnedConnection = connection;
    return this;
  }

  unpin() {
    const connection = this.pinnedConnection;
    const server = this.pinnedServer;
    this.pinnedConnection = null;
    this.pinnedPool = null;
    this.pinnedServer = null;
    if (connection && server) server.release(connection);
    return this;
  }

  afterCommit(callback, options = {}) {
    if (typeof callback !== 'function') throw new TypeError('afterCommit(callback) expects a function.');
    this._afterCommit.push(Object.freeze({ callback, name: options.name || callback.name || 'afterCommit', policy: options.policy || null }));
    return this;
  }

  afterRollback(callback, options = {}) {
    if (typeof callback !== 'function') throw new TypeError('afterRollback(callback) expects a function.');
    this._afterRollback.push(Object.freeze({ callback, name: options.name || callback.name || 'afterRollback', policy: options.policy || null }));
    return this;
  }

  async _runCallbacks(list, payload, options = {}) {
    const callbacks = list.splice(0, list.length);
    const fallbackPolicy = normalizePolicy(options.policy, 'propagate');
    const failures = [];
    for (const entry of callbacks) {
      const descriptor = typeof entry === 'function' ? { callback: entry, name: entry.name || options.phase } : entry;
      const policy = normalizePolicy(descriptor.policy, fallbackPolicy);
      try {
        await descriptor.callback(payload, this);
      } catch (error) {
        const failure = Object.freeze({
          name: descriptor.name || options.phase || 'callback',
          policy,
          error,
        });
        failures.push(failure);
        safeEmit(this.client, `${options.phase || 'transactionCallback'}Failed`, {
          session: this,
          txnNumber: this.txnNumber,
          committed: options.committed === true,
          callback: failure.name,
          error,
        });
        if (policy === 'propagate') break;
      }
    }
    return failures;
  }

  _postCommitPolicy(options = {}) {
    return normalizePolicy(
      options.postCommitPolicy
      || this.transactionOptions?.postCommitPolicy
      || this.client?.options?.transactionPostCommitPolicy
      || this.client?.options?.postCommitPolicy,
      'propagate',
    );
  }

  async _completePostCommit(result, options = {}) {
    const policy = this._postCommitPolicy(options);
    const failures = await this._runCallbacks(this._afterCommit, result, {
      phase: 'transactionPostCommit',
      policy,
      committed: true,
    });
    this._afterRollback.length = 0;
    if (!failures.length) return result;

    if (policy === 'isolate') return result;
    if (policy === 'collect') {
      const metadata = Object.freeze({
        ok: false,
        committed: true,
        failures: Object.freeze(failures.map((item) => Object.freeze({
          name: item.name,
          code: item.error?.code || null,
          message: item.error?.message || String(item.error),
        }))),
      });
      if (result && typeof result === 'object' && Object.isExtensible(result)) {
        Object.defineProperty(result, 'postCommit', { value: metadata, enumerable: false, configurable: true });
        return result;
      }
      return Object.freeze({ result, committed: true, postCommit: metadata });
    }

    const first = failures[0];
    throw new RawMongoPostCommitError(
      `MongoDB transaction committed, but post-commit callback [${first.name}] failed: ${first.error?.message || first.error}`,
      {
        cause: first.error,
        result,
        failures: failures.map((item) => item.error),
        commandName: 'commitTransaction',
        dbName: 'admin',
        delivery: 'acknowledged',
        committed: true,
        details: {
          txnNumber: this.txnNumber,
          callback: first.name,
          callbackFailures: failures.length,
        },
      },
    );
  }

  _finalizeCommitted(result, empty) {
    this.inTransaction = false;
    this.isStartingTransaction = false;
    this.transactionState = STATES.COMMITTED;
    this._commitResult = result;
    this.unpin();
    this._afterRollback.length = 0;
    safeEmit(this.client, 'transactionCommitted', {
      session: this,
      txnNumber: this.txnNumber,
      empty,
      result,
      committed: true,
    });
  }

  async commitTransaction(options = {}) {
    this.assertUsable();
    if (this._commitPromise) return this._commitPromise;
    if (this.transactionState === STATES.COMMITTED && this._commitResult) return this._commitResult;
    if (!this.inTransaction && this.transactionState !== STATES.COMMIT_UNKNOWN) {
      throw new RawMongoTransactionError('No transaction in progress');
    }

    this._commitPromise = this._commitTransaction(options).finally(() => { this._commitPromise = null; });
    return this._commitPromise;
  }

  async _commitTransaction(options = {}) {
    if (this.transactionEmpty && this.transactionState === STATES.STARTING) {
      const result = { ok: 1, empty: true, acknowledged: true };
      this._finalizeCommitted(result, true);
      return this._completePostCommit(result, options);
    }

    this.transactionState = STATES.COMMITTING;
    this.inTransaction = false;
    this.isStartingTransaction = false;

    const transactionOptions = this.transactionOptions || this.txnOptions || {};
    const retries = Math.max(0, Number(
      options.commitRetries ?? options.retries ?? transactionOptions.commitRetries ?? 1,
    ) | 0);
    const deadline = options.deadline instanceof Deadline
      ? options.deadline
      : Deadline.from({
        timeoutMS: options.timeoutMS ?? transactionOptions.timeoutMS ?? 0,
        signal: options.signal,
      });

    let result;
    try {
      result = await withRetry(({ attempt }) => this.client.executeCommand('admin', {
        commitTransaction: 1,
      }, {
        session: this,
        retry: false,
        ...transactionOptions,
        ...options,
        deadline,
        writeConcern: attempt > 0
          ? { w: 'majority', wtimeout: 10_000, ...(transactionOptions.writeConcern || {}), ...(options.writeConcern || {}) }
          : options.writeConcern || transactionOptions.writeConcern,
      }), {
        retries,
        baseDelayMS: options.baseDelayMS ?? 25,
        maxDelayMS: options.maxDelayMS ?? 1000,
        signal: deadline.signal,
        deadline,
        retryOn: (error) => labels(error).includes('UnknownTransactionCommitResult') || isRetryableMongoError(error),
      });
    } catch (error) {
      const normalized = normalizeMongoError(error, {
        commandName: 'commitTransaction',
        dbName: 'admin',
        retryHistory: error?.retryHistory,
      });
      const unknown = labels(normalized).includes('UnknownTransactionCommitResult') || normalized.delivery === 'outcomeUnknown';
      this.transactionState = unknown ? STATES.COMMIT_UNKNOWN : STATES.COMMIT_FAILED;
      this.unpin();
      safeEmit(this.client, 'transactionCommitFailed', {
        session: this,
        txnNumber: this.txnNumber,
        error: normalized,
        outcomeUnknown: unknown,
      });
      throw normalized;
    }

    // The database outcome becomes authoritative before any callback runs.
    this._finalizeCommitted(result, false);
    return this._completePostCommit(result, options);
  }

  async abortTransaction(options = {}) {
    this.assertUsable();
    if (this._abortPromise) return this._abortPromise;
    if (!this.inTransaction) throw new RawMongoTransactionError('No transaction in progress');
    this._abortPromise = this._abortTransaction(options).finally(() => { this._abortPromise = null; });
    return this._abortPromise;
  }

  async _abortTransaction(options = {}) {
    const empty = this.transactionEmpty;
    this.inTransaction = false;
    this.isStartingTransaction = false;
    this.transactionState = STATES.ABORTING;
    try {
      if (!empty) {
        await this.client.executeCommand('admin', { abortTransaction: 1 }, {
          session: this,
          retry: false,
          ...(this.transactionOptions || {}),
          ...options,
        });
      }
    } catch {
      // Abort is best-effort. The original application error remains primary.
    } finally {
      this.unpin();
      this.transactionState = STATES.ABORTED;
    }
    const result = { ok: 1, empty };
    const policy = normalizePolicy(options.postRollbackPolicy || this.client?.options?.postRollbackPolicy, 'isolate');
    const failures = await this._runCallbacks(this._afterRollback, result, {
      phase: 'transactionPostRollback',
      policy,
      committed: false,
    });
    this._afterCommit.length = 0;
    safeEmit(this.client, 'transactionAborted', { session: this, txnNumber: this.txnNumber, empty, failures: failures.length });
    if (failures.length && policy === 'propagate') {
      const first = failures[0];
      throw new RawMongoTransactionError(`Transaction aborted, but rollback callback [${first.name}] failed.`, {
        cause: first.error,
        code: 'RAWMONGO_POST_ROLLBACK_ERROR',
        retryable: false,
        details: { txnNumber: this.txnNumber, callback: first.name },
      });
    }
    return result;
  }

  async withTransaction(fn, options = {}) {
    if (typeof fn !== 'function') throw new TypeError('withTransaction(fn, options) expects a function.');
    const retries = Math.max(0, Number(options.retries ?? 3) | 0);
    const deadline = Deadline.from({ timeoutMS: options.timeoutMS ?? 0, signal: options.signal });
    let lastError = null;

    for (let attempt = 0; attempt <= retries; attempt++) {
      deadline.throwIfExpired('transaction');
      this.startTransaction({ ...options, deadline });
      try {
        const ambient = getMongoContext() || {};
        const result = await runMongoContext({ ...ambient, session: this, deadline }, () => fn(this, { attempt }));
        await this.commitTransaction({ ...options, deadline });
        return result;
      } catch (error) {
        lastError = error;
        // A post-commit failure represents a committed transaction and must
        // never re-run the transaction callback.
        if (error?.committed === true || this.transactionState === STATES.COMMITTED) throw error;
        if (this.inTransaction) await this.abortTransaction({ deadline }).catch(() => {});
        const errorLabelSet = labels(error);
        if (errorLabelSet.includes('UnknownTransactionCommitResult')) {
          throw normalizeMongoError(error, { commandName: 'commitTransaction' });
        }
        const retryableTransaction = errorLabelSet.includes('TransientTransactionError') || isRetryableMongoError(error);
        if (attempt >= retries || !retryableTransaction) {
          throw normalizeMongoError(error, { commandName: 'transaction' });
        }
      }
    }
    throw normalizeMongoError(lastError, { commandName: 'transaction' });
  }

  async endSession(options = {}) {
    if (this._endPromise) return this._endPromise;
    if (this.hasEnded) return;
    this._endPromise = this._endSession(options).finally(() => { this._endPromise = null; });
    return this._endPromise;
  }

  async _endSession(options = {}) {
    if (this.hasEnded) return;
    if (this.inTransaction) await this.abortTransaction(options).catch(() => {});
    this.hasEnded = true;
    this.unpin();
    this.client?._activeSessions?.delete?.(this);

    const compatCommand = options.command === true
      || (options.command !== false && this.explicit && this.client?.options?.profile === 'compat');
    if (compatCommand && this.client?.connected) {
      this.serverSession.dirty = true;
      this.client?._sessionPool?.discard?.(this.serverSession);
      await this.client.executeCommand('admin', { endSessions: [this.id] }, {
        session: null,
        retry: false,
        timeoutMS: options.timeoutMS,
      }).catch(() => {});
    } else {
      this.client?._sessionPool?.release?.(this.serverSession);
    }
    safeEmit(this.client, 'sessionEnded', { session: this, explicit: this.explicit });
  }

  advanceClusterTime(clusterTime) {
    if (!clusterTime) return;
    if (!this.clusterTime || clusterTime.clusterTime?.greaterThan?.(this.clusterTime.clusterTime)) {
      this.clusterTime = clusterTime;
    }
  }

  advanceOperationTime(operationTime) {
    if (!operationTime) return;
    if (!this.operationTime || operationTime.greaterThan?.(this.operationTime)) this.operationTime = operationTime;
  }

  snapshot() {
    return Object.freeze({
      id: this.id,
      explicit: this.explicit,
      hasEnded: this.hasEnded,
      inTransaction: this.inTransaction,
      transactionState: this.transactionState,
      transactionEmpty: this.transactionEmpty,
      txnNumber: this.txnNumber,
      pinnedServer: this.pinnedServer?.address || null,
      postCommitCallbacks: this._afterCommit.length,
      postRollbackCallbacks: this._afterRollback.length,
      databaseCommitted: this.transactionState === STATES.COMMITTED,
    });
  }

  async [Symbol.asyncDispose]() { await this.endSession(); }
}

export { STATES as TRANSACTION_STATES };
