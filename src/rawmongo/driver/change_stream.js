'use strict';

import { EventEmitter } from 'node:events';
import { AggregationCursor } from './cursor.js';
import { abortableSleep, Deadline } from '../core/deadline.js';
import { deepClone } from '../utils/document.js';
import { isRetryableMongoError } from '../retry.js';
import { RawMongoChangeStreamError, normalizeMongoError } from '../errors.js';

const RESUMABLE_CODES = new Set([
  6, 7, 43, 63, 89, 91, 133, 150, 189, 234, 262, 9001,
  10107, 11600, 11601, 11602, 13435, 13436,
]);
const HISTORY_LOST_CODES = new Set([136, 237, 280, 286]);

function isCollection(parent) {
  return !!(parent && parent.collectionName && parent.db && parent.db.client);
}
function isDb(parent) {
  return !!(parent && parent.databaseName && parent.client);
}
function isClient(parent) {
  return !!(parent && typeof parent.executeCommand === 'function' && typeof parent.db === 'function');
}
function isResumableChangeStreamError(error) {
  if (!error) return false;
  if (HISTORY_LOST_CODES.has(Number(error.code))) return false;
  if (error.hasErrorLabel?.('ResumableChangeStreamError')) return true;
  if (Array.isArray(error.errorLabels) && error.errorLabels.includes('ResumableChangeStreamError')) return true;
  return RESUMABLE_CODES.has(Number(error.code)) || isRetryableMongoError(error);
}
function cloneToken(token) {
  return token == null ? null : deepClone(token);
}
function checkpointAdapter(store) {
  if (!store) return null;
  const get = store.get?.bind(store) || store.read?.bind(store) || store.load?.bind(store);
  const set = store.set?.bind(store) || store.write?.bind(store) || store.save?.bind(store);
  const del = store.delete?.bind(store) || store.del?.bind(store) || store.remove?.bind(store);
  return { get, set, delete: del };
}

/**
 * Durable, resumable MongoDB change stream.
 *
 * Compatibility is preserved for `cursor`, `isClosed`, `resumeToken`, `next()`,
 * `hasNext()`, event-emitter consumption, and async iteration. New behavior is
 * additive: bounded automatic resume, `tryNext()`, checkpoint stores, resume
 * token events, deterministic disposal, and postBatchResumeToken handling.
 */
export class ChangeStream extends EventEmitter {
  constructor(parent, pipeline = [], options = {}) {
    super();
    this.parent = parent;
    this.pipeline = Array.isArray(pipeline) ? deepClone(pipeline) : [];
    this.options = { ...(options || {}) };
    this.cursor = null;
    this.isClosed = false;
    this.resumeToken = cloneToken(options.resumeAfter || options.startAfter || null);
    this.startAfter = cloneToken(options.startAfter || null);
    this.startAtOperationTime = options.startAtOperationTime || null;
    this._initialResumeAfter = cloneToken(options.resumeAfter || null);
    this._checkpoint = checkpointAdapter(options.checkpointStore);
    this._checkpointKey = String(options.checkpointKey || this._defaultCheckpointKey());
    this._checkpointLoaded = false;
    this._streamPromise = null;
    this._initPromise = null;
    this._closePromise = null;
    this._resumePromise = null;
    this._resumeAttempts = 0;
    this._maxResumeAttempts = Math.max(0, Number(options.maxResumeAttempts ?? options.resumeAttempts ?? this._client()?.options?.changeStreamMaxResumeAttempts ?? 1) | 0);
    this._resumeDelayMS = Math.max(0, Number(options.resumeDelayMS ?? 25) || 0);
    this._lastError = null;
    this._invalidated = false;
    this._invalidatedToken = null;
    this._deadline = Deadline.from(options, options.timeoutMS || this._client()?.options?.timeoutMS || 0);
    this._consumeChain = Promise.resolve();
    this._consuming = false;

    this.on('newListener', (event) => {
      if (event === 'change' && !this.isClosed && !this._streamPromise) {
        queueMicrotask(() => {
          if (this.listenerCount('change') > 0 && !this._streamPromise && !this.isClosed) {
            this._streamPromise = this._streamEvents().finally(() => { this._streamPromise = null; });
          }
        });
      }
    });
  }

  _defaultCheckpointKey() {
    if (isCollection(this.parent)) return `rawmongo:change-stream:${this.parent.db.databaseName}:${this.parent.collectionName}`;
    if (isDb(this.parent)) return `rawmongo:change-stream:${this.parent.databaseName}:*`;
    return 'rawmongo:change-stream:cluster';
  }

  _client() {
    if (isCollection(this.parent)) return this.parent.db.client;
    if (isDb(this.parent)) return this.parent.client;
    return this.parent;
  }

  _emitClient(event, payload = {}) {
    const client = this._client();
    client?.emit?.(event, { changeStream: this, checkpointKey: this._checkpointKey, ...payload });
  }

  async _loadCheckpoint() {
    if (this._checkpointLoaded) return;
    this._checkpointLoaded = true;
    if (!this.resumeToken && typeof this._checkpoint?.get === 'function') {
      try {
        const token = await this._checkpoint.get(this._checkpointKey);
        if (token != null) {
          this.resumeToken = cloneToken(token);
          this.emit('resumeTokenChanged', { token: cloneToken(token), source: 'checkpoint' });
        }
      } catch (error) {
        this.emit('checkpointError', normalizeMongoError(error, { phase: 'changeStreamCheckpointLoad' }));
      }
    }
  }

  _changeStreamStage({ resuming = false } = {}) {
    const stage = {};
    for (const key of [
      'fullDocument', 'fullDocumentBeforeChange', 'showExpandedEvents',
      'allChangesForCluster',
    ]) {
      if (this.options[key] !== undefined) stage[key] = this.options[key];
    }
    if (stage.fullDocument === undefined) stage.fullDocument = 'default';

    if (resuming && this.resumeToken) {
      // `startAfter` is the only resume option permitted after an invalidate
      // token; all ordinary resumptions use the latest token as resumeAfter.
      if (this._invalidatedToken && this.options.resumeAfterInvalidate === true) stage.startAfter = cloneToken(this.resumeToken);
      else stage.resumeAfter = cloneToken(this.resumeToken);
    } else if (this.startAfter) {
      stage.startAfter = cloneToken(this.startAfter);
    } else if (this._initialResumeAfter) {
      stage.resumeAfter = cloneToken(this._initialResumeAfter);
    } else if (this.startAtOperationTime) {
      stage.startAtOperationTime = this.startAtOperationTime;
    }

    if (isClient(this.parent) && !isDb(this.parent) && !isCollection(this.parent)) {
      stage.allChangesForCluster = true;
    }
    return stage;
  }

  _cursorOptions() {
    const options = { ...this.options };
    for (const key of [
      'checkpointStore', 'checkpointKey', 'maxResumeAttempts', 'resumeAttempts',
      'resumeDelayMS', 'resumeAfter', 'startAfter', 'startAtOperationTime',
    ]) delete options[key];
    if (options.readPreference === undefined && this.parent?.options?.readPreference !== undefined) {
      options.readPreference = this.parent.options.readPreference;
    }
    if (options.batchSize === undefined) options.batchSize = 1000;
    if (options.maxAwaitTimeMS === undefined) options.maxAwaitTimeMS = 1000;
    options.closeOnFinish = false;
    options.deadline = this._deadline;
    options.signal = this._deadline.signal;
    return options;
  }

  async _initCursor({ resuming = false } = {}) {
    if (this.cursor && !this.cursor.isClosedState?.()) return this.cursor;
    if (this._initPromise) return this._initPromise;

    this._initPromise = (async () => {
      this._deadline.throwIfExpired('changeStreamInitialize');
      if (this.isClosed) throw new RawMongoChangeStreamError('Change stream is closed.', { phase: 'changeStreamInitialize' });
      await this._loadCheckpoint();

      const pipeline = [{ $changeStream: this._changeStreamStage({ resuming }) }, ...deepClone(this.pipeline)];
      const options = this._cursorOptions();

      let cursor;
      if (isCollection(this.parent)) {
        cursor = this.parent.aggregate(pipeline, options);
      } else if (isDb(this.parent)) {
        cursor = new AggregationCursor(
          this.parent.client,
          `${this.parent.databaseName}.1`,
          pipeline,
          { ...options, aggregate: 1 },
        );
      } else if (isClient(this.parent)) {
        cursor = new AggregationCursor(
          this.parent,
          'admin.1',
          pipeline,
          { ...options, aggregate: 1 },
        );
      } else {
        throw new RawMongoChangeStreamError('Unsupported change stream parent.', { phase: 'changeStreamInitialize' });
      }

      this.cursor = cursor;
      const initPayload = { resuming, resumeToken: cloneToken(this.resumeToken) };
      this.emit('init', initPayload);
      this._emitClient('changeStreamInitialized', initPayload);
      return cursor;
    })();

    try { return await this._initPromise; }
    finally { this._initPromise = null; }
  }

  async _setResumeToken(token, source = 'change') {
    if (token == null) return;
    this.resumeToken = cloneToken(token);
    this.emit('resumeTokenChanged', { token: cloneToken(this.resumeToken), source });
    if (typeof this._checkpoint?.set === 'function') {
      try { await this._checkpoint.set(this._checkpointKey, cloneToken(this.resumeToken)); }
      catch (error) { this.emit('checkpointError', normalizeMongoError(error, { phase: 'changeStreamCheckpointSave' })); }
    }
  }

  async _captureToken(change = null) {
    const token = change?._id ?? this.cursor?.postBatchResumeToken ?? this.cursor?.getResumeToken?.();
    if (token != null) await this._setResumeToken(token, change?._id ? 'change' : 'postBatch');
  }

  async _resume(error) {
    if (this.isClosed || (this._invalidated && this.options.resumeAfterInvalidate !== true) || !isResumableChangeStreamError(error)) throw error;
    if (this._resumePromise) return this._resumePromise;
    if (this._resumeAttempts >= this._maxResumeAttempts) throw error;

    this._resumePromise = (async () => {
      this._resumeAttempts += 1;
      const attempt = this._resumeAttempts;
      const attemptPayload = { attempt, error, resumeToken: cloneToken(this.resumeToken) };
      this.emit('resumeAttempt', attemptPayload);
      this._emitClient('changeStreamResumeAttempt', attemptPayload);
      const previous = this.cursor;
      this.cursor = null;
      await previous?.close?.().catch(() => {});
      if (this._resumeDelayMS > 0) {
        await abortableSleep(this._resumeDelayMS, { deadline: this._deadline, signal: this._deadline.signal, phase: 'changeStreamResumeBackoff' });
      }
      await this._initCursor({ resuming: true });
      if (this._invalidated && this.options.resumeAfterInvalidate === true) this._invalidated = false;
      const resumePayload = { attempt, resumeToken: cloneToken(this.resumeToken) };
      this.emit('resume', resumePayload);
      this._emitClient('changeStreamResume', resumePayload);
      return this.cursor;
    })();

    try { return await this._resumePromise; }
    finally { this._resumePromise = null; }
  }

  async _resumeOrReport(error) {
    try { return await this._resume(error); }
    catch (resumeError) {
      this._emitClient('changeStreamResumeFailed', {
        error: resumeError,
        resumeToken: cloneToken(this.resumeToken),
        attempts: this._resumeAttempts,
      });
      throw resumeError;
    }
  }

  async next() {
    return this._enqueueConsume(() => this._nextInternal(false));
  }

  async tryNext() {
    return this._enqueueConsume(() => this._nextInternal(true));
  }

  _enqueueConsume(operation) {
    const execute = async () => operation();
    const pending = this._consumeChain.then(execute, execute);
    this._consumeChain = pending.catch(() => {});
    return pending;
  }

  async _nextInternal(tryOnly = false) {
    this._deadline.throwIfExpired(tryOnly ? 'changeStreamTryNext' : 'changeStreamNext');
    if (this.isClosed) return null;
    let cursor = await this._initCursor();
    for (;;) {
      try {
        const change = tryOnly ? await cursor.tryNext() : await cursor.next();
        await this._captureToken(change);
        if (change?.operationType === 'invalidate') {
          this._invalidated = true;
          this._invalidatedToken = cloneToken(change._id || this.resumeToken);
          this.emit('invalidate', change);
        }
        this._resumeAttempts = 0;
        return change;
      } catch (error) {
        const normalized = normalizeMongoError(error, { phase: tryOnly ? 'changeStreamTryNext' : 'changeStreamNext', resumeToken: this.resumeToken });
        this._lastError = normalized;
        if (HISTORY_LOST_CODES.has(Number(normalized.mongoCode ?? normalized.code))) {
          throw new RawMongoChangeStreamError('Change stream history is no longer available for the stored resume token.', {
            cause: normalized, phase: 'changeStreamResume', delivery: normalized.delivery,
            details: { resumeToken: cloneToken(this.resumeToken), historyLost: true },
          });
        }
        cursor = await this._resumeOrReport(normalized);
      }
    }
  }

  async hasNext() {
    return this._enqueueConsume(() => this._hasNextInternal());
  }

  async _hasNextInternal() {
    this._deadline.throwIfExpired('changeStreamHasNext');
    if (this.isClosed) return false;
    const cursor = await this._initCursor();
    try {
      const available = await cursor.hasNext();
      await this._captureToken(null);
      return available;
    } catch (error) {
      const normalized = normalizeMongoError(error, { phase: 'changeStreamHasNext', resumeToken: this.resumeToken });
      this._lastError = normalized;
      await this._resumeOrReport(normalized);
      return this._hasNextInternal();
    }
  }

  getResumeToken() { return cloneToken(this.resumeToken); }

  async *[Symbol.asyncIterator]() {
    try {
      while (!this.isClosed) {
        const change = await this.next();
        if (change == null) break;
        yield change;
        if (change.operationType === 'invalidate') break;
      }
    } finally {
      if (this.options.closeOnFinish !== false) await this.close().catch(() => {});
    }
  }

  async _streamEvents() {
    if (this._consuming || this.isClosed) return;
    this._consuming = true;
    try {
      for await (const change of this) {
        if (this.isClosed) break;
        this.emit('change', change);
      }
    } catch (error) {
      if (!this.isClosed) {
        this._lastError = error;
        if (this.listenerCount('error') > 0) this.emit('error', error);
        else this.emit('streamError', error);
      }
    } finally {
      this._consuming = false;
    }
  }

  async clearCheckpoint() {
    this.resumeToken = null;
    this._invalidatedToken = null;
    this._invalidated = false;
    this.startAfter = null;
    this._initialResumeAfter = null;
    if (typeof this._checkpoint?.delete === 'function') await this._checkpoint.delete(this._checkpointKey);
  }

  async close() {
    if (this._closePromise) return this._closePromise;
    this._closePromise = (async () => {
      if (this.isClosed) return;
      this.isClosed = true;
      const cursor = this.cursor;
      this.cursor = null;
      await cursor?.close?.().catch(() => {});
      this.emit('close');
      this._emitClient('changeStreamClosed', { resumeToken: cloneToken(this.resumeToken), lastError: this._lastError });
    })();
    return this._closePromise;
  }

  get closed() { return this.isClosed === true; }
  get lastError() { return this._lastError; }
  async [Symbol.asyncDispose]() { await this.close(); }
}

export { isResumableChangeStreamError };
