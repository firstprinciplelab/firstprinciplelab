'use strict';

import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import BSON from '#bson';
import { deepClone } from '../utils/document.js';
import { pickExecutionOptions, stripExecutionOptions } from '../operations/options.js';
import { getOperationMetadata } from '../operations/metadata.js';
import { RawMongoCursorError, normalizeMongoError } from '../errors.js';
import { Deadline } from '../core/deadline.js';

function alive(id) { return id != null && String(id) !== '0'; }
function splitNamespace(namespace) { const index = namespace.indexOf('.'); return { dbName: namespace.slice(0, index), collectionName: namespace.slice(index + 1) }; }
function safeEmit(target, event, payload) { try { target?.emit?.(event, payload); } catch {} }

export const CURSOR_STATES = Object.freeze({
  IDLE: 'idle',
  INITIALIZING: 'initializing',
  OPEN: 'open',
  GETTING_MORE: 'gettingMore',
  EXHAUSTED: 'exhausted',
  CLOSING: 'closing',
  CLOSED: 'closed',
  FAILED: 'failed',
});

export class AbstractCursor extends EventEmitter {
  constructor(client, namespace, command, options = {}) {
    super();
    this.client = client;
    this.namespace = namespace;
    this.initCommand = command;
    this.options = { ...(options || {}) };
    this.createdAt = Date.now();
    this.id = null;
    this._documents = [];
    this._batchIndex = 0;
    this._closed = false;
    this.executed = false;
    this._transform = null;
    this._bsonSlab = null;
    this._bsonSlabOffset = 0;
    this._returned = 0;
    this._ownerServer = options.server || null;
    this.postBatchResumeToken = null;
    this._closePromise = null;
    this._registered = false;
    this._state = CURSOR_STATES.IDLE;
    this._operationTail = Promise.resolve();
    this._queuedOperations = 0;
    this._maxQueuedOperations = Math.max(1, Number(options.maxQueuedOperations ?? client?.options?.cursorMaxQueuedOperations ?? 1024) || 1024);
    this._prefetchEnabled = Number(options.prefetchBatches ?? client?.options?.cursorPrefetchBatches ?? 0) > 0;
    this._prefetchPromise = null;
    this._prefetchError = null;
    this._idleTimeoutMS = Math.max(0, Number(options.idleTimeoutMS ?? client?.options?.cursorIdleTimeoutMS ?? 0) || 0);
    this._idleTimer = null;
    this._maxDocuments = Math.max(0, Number(options.maxDocuments ?? client?.options?.cursorMaxDocuments ?? 0) || 0);
    this._closeEventEmitted = false;
    this._deadline = Deadline.from(options, options.timeoutMS || client?.options?.timeoutMS || 0);
    this._maxBatchBytes = Math.max(0, Number(options.maxBatchBytes ?? client?.options?.cursorMaxBatchBytes ?? 0) || 0);
    this._maxBytes = Math.max(0, Number(options.maxBytes ?? client?.options?.cursorMaxBytes ?? 0) || 0);
    this._consumedBytes = 0;
    if (!client._openCursors) client._openCursors = new Set();
    client._openCursors.add(this);
    this._registered = true;
    safeEmit(client, 'cursorCreated', { namespace, cursor: this });
    this._touchIdle();
  }

  _touchIdle() {
    if (this._idleTimer) clearTimeout(this._idleTimer);
    this._idleTimer = null;
    if (this._closed || this._idleTimeoutMS <= 0) return;
    this._idleTimer = setTimeout(() => {
      this._idleTimer = null;
      safeEmit(this.client, 'cursorIdleExpired', { namespace: this.namespace, cursorId: this.id, idleTimeoutMS: this._idleTimeoutMS });
      void this.close().catch((error) => safeEmit(this.client, 'cursorIdleCloseFailed', { namespace: this.namespace, error }));
    }, this._idleTimeoutMS);
    this._idleTimer.unref?.();
  }

  _clearIdle() {
    if (this._idleTimer) clearTimeout(this._idleTimer);
    this._idleTimer = null;
  }

  _throwPrefetchError() {
    if (!this._prefetchError) return;
    const error = this._prefetchError;
    this._prefetchError = null;
    throw error;
  }

  _schedulePrefetch() {
    if (!this._prefetchEnabled || this._prefetchPromise || this._closed || !alive(this.id)) return;
    if (this._batchIndex < this._documents.length) return;
    this._prefetchPromise = this._serialize('cursorPrefetch', async () => {
      if (!this._closed && alive(this.id) && this._batchIndex >= this._documents.length) {
        await this._getMoreUnlocked({ prefetch: true });
      }
      return true;
    }).catch((error) => {
      this._prefetchError = error;
      safeEmit(this.client, 'cursorPrefetchFailed', { namespace: this.namespace, cursorId: this.id, error });
      return false;
    }).finally(() => { this._prefetchPromise = null; });
  }

  _serialize(name, callback) {
    if (this._queuedOperations >= this._maxQueuedOperations) {
      return Promise.reject(new RawMongoCursorError(`Cursor operation queue exceeded ${this._maxQueuedOperations} waiters.`, {
        code: 'RAWMONGO_CURSOR_QUEUE_FULL',
        phase: name,
        details: { namespace: this.namespace, queued: this._queuedOperations, maxQueued: this._maxQueuedOperations },
      }));
    }
    this._queuedOperations++;
    const previous = this._operationTail;
    let release;
    this._operationTail = new Promise((resolve) => { release = resolve; });
    return previous
      .catch(() => {})
      .then(() => callback())
      .finally(() => {
        this._queuedOperations = Math.max(0, this._queuedOperations - 1);
        release();
        this._touchIdle();
      });
  }

  async *[Symbol.asyncIterator]() {
    let completed = false;
    try {
      while (await this.hasNext()) {
        const value = await this.next();
        if (value === null) break;
        yield value;
      }
      completed = true;
    } finally {
      if (!completed || this.options.closeOnFinish !== false) await this.close().catch(() => {});
    }
  }

  async toArray() { const results = []; for await (const document of this) results.push(document); return results; }
  async forEach(fn) { if (typeof fn !== 'function') throw new TypeError('Cursor.forEach(fn) expects a function.'); for await (const document of this) await fn(document); }
  map(fn) { if (typeof fn !== 'function') throw new TypeError('Cursor.map(fn) expects a function.'); this._transform = fn; return this; }
  async toArraySafe(options = {}) {
    const configured = options.max ?? options.limit ?? this.options.maxDocuments ?? this._maxDocuments;
    const max = Math.max(1, Number(configured || 10_000) || 10_000);
    const results = [];
    for await (const document of this) {
      results.push(document);
      if (results.length > max) throw new RawMongoCursorError(`Cursor.toArraySafe exceeded max ${max} documents. Iterate the cursor or raise the limit.`, { details: { namespace: this.namespace, max } });
    }
    return results;
  }
  async *batch(size = 1000) { const count = Math.max(1, Number(size) | 0); let rows = []; for await (const document of this) { rows.push(document); if (rows.length >= count) { yield rows; rows = []; } } if (rows.length) yield rows; }
  take(n) { this.options.limit = Math.max(0, Number(n) | 0); return this; }
  timeout(ms) { this.options.timeoutMS = Math.max(0, Number(ms) | 0); this._deadline = Deadline.from({ timeoutMS: this.options.timeoutMS, signal: this.options.signal }); return this; }
  abort(signal) { this.options.signal = signal; this._deadline = new Deadline({ deadlineAt: this._deadline.deadlineAt, startedAt: this._deadline.startedAt, signal }); return this; }
  stream(options = {}) { return Readable.from(this, { objectMode: true, highWaterMark: options.highWaterMark || 16, signal: options.signal || this.options.signal }); }
  readable(options = {}) { return this.stream(options); }
  closeOnFinish(enable = true) { this.options.closeOnFinish = enable !== false; return this; }

  next() {
    return this._serialize('cursorNext', async () => {
      this._throwPrefetchError();
      const value = await this._nextUnlocked();
      this._schedulePrefetch();
      return value;
    });
  }

  async _nextUnlocked() {
    if (!this.executed) await this._initializeUnlocked();
    const limit = Number(this.options.limit || 0);
    if (limit > 0 && this._returned >= limit) { await this._closeUnlocked(); return null; }
    while (this._batchIndex >= this._documents.length) {
      if (this._closed) return null;
      if (!alive(this.id)) { await this._markClosed(); return null; }
      await this._getMoreUnlocked();
      if (this._batchIndex >= this._documents.length && !alive(this.id)) { await this._markClosed(); return null; }
    }
    let document = this._documents[this._batchIndex++];
    this._returned++;
    if (this._batchIndex >= this._documents.length) { this._documents = []; this._batchIndex = 0; }
    const documentBytes = this._documentBytes(document);
    this._consumedBytes += documentBytes;
    if (this._maxBytes > 0 && this._consumedBytes > this._maxBytes) {
      await this._closeUnlocked().catch(() => {});
      throw new RawMongoCursorError(`Cursor exceeded maxBytes ${this._maxBytes}.`, { details: { namespace: this.namespace, maxBytes: this._maxBytes, consumedBytes: this._consumedBytes } });
    }
    if (Buffer.isBuffer(document)) document = BSON.deserialize(document);
    else if (document?.__iovec === 1) document = BSON.deserialize(this._coalesceIovec(document));
    return this._transform ? await this._transform(document) : document;
  }

  tryNext() { return this._serialize('cursorTryNext', () => { this._throwPrefetchError(); return this._tryNextUnlocked(); }); }

  async _tryNextUnlocked() {
    if (!this.executed) await this._initializeUnlocked();
    if (this._batchIndex < this._documents.length) return this._nextUnlocked();
    if (!alive(this.id) || this._closed) return null;
    await this._getMoreUnlocked({ tryNext: true });
    return this._batchIndex < this._documents.length ? this._nextUnlocked() : null;
  }

  _documentBytes(document) {
    if (Buffer.isBuffer(document) || document instanceof Uint8Array) return document.byteLength;
    if (document?.__iovec === 1) return Number(document.length) || document.parts?.reduce?.((sum, part) => sum + part.length, 0) || 0;
    if (this._maxBytes <= 0 && this._maxBatchBytes <= 0) return 0;
    try { return BSON.serialize(document).length; } catch { return 0; }
  }

  _assertBatchBudget(documents, phase) {
    if (this._maxBatchBytes <= 0) return;
    let bytes = 0;
    for (const document of documents || []) bytes += this._documentBytes(document);
    if (bytes > this._maxBatchBytes) {
      throw new RawMongoCursorError(`Cursor batch exceeded maxBatchBytes ${this._maxBatchBytes}.`, {
        phase, details: { namespace: this.namespace, maxBatchBytes: this._maxBatchBytes, batchBytes: bytes },
      });
    }
  }

  _coalesceIovec(iovec) {
    const size = Number(iovec.length) >>> 0;
    if (!size) return Buffer.allocUnsafe(0);
    if (size > 256 * 1024) { const output = Buffer.allocUnsafe(size); let offset = 0; for (const part of iovec.parts) { part.copy(output, offset); offset += part.length; } return output; }
    let slab = this._bsonSlab;
    let offset = this._bsonSlabOffset | 0;
    if (!slab || offset + size > slab.length) { slab = Buffer.allocUnsafe(Math.max(size, 64 * 1024)); this._bsonSlab = slab; offset = 0; }
    const output = slab.subarray(offset, offset + size);
    this._bsonSlabOffset = offset + size;
    let cursor = 0;
    for (const part of iovec.parts) { part.copy(output, cursor); cursor += part.length; }
    return output;
  }

  hasNext() { return this._serialize('cursorHasNext', () => { this._throwPrefetchError(); return this._hasNextUnlocked(); }); }

  async _hasNextUnlocked() {
    if (!this.executed) await this._initializeUnlocked();
    if (this._batchIndex < this._documents.length) return true;
    if (!this._closed && alive(this.id)) {
      await this._getMoreUnlocked();
      return this._batchIndex < this._documents.length;
    }
    return false;
  }

  _initialize() { return this._serialize('cursorInitialize', () => this._initializeUnlocked()); }

  async _initializeUnlocked() {
    if (this.executed) return;
    if (this._closed) throw new RawMongoCursorError('Cursor is closed');
    this.executed = true;
    this._state = CURSOR_STATES.INITIALIZING;
    const { dbName } = splitNamespace(this.namespace);
    let command = this.initCommand;
    if (this instanceof FindCursor) command = this._buildFindCommand();
    else if (this instanceof AggregationCursor) command = this._buildAggCommand();
    try {
      this._deadline.throwIfExpired('cursorInitialize');
      const response = await this.client.executeCommand(dbName, command, { ...pickExecutionOptions(this.options), ...this.options, deadline: this._deadline, signal: this._deadline.signal, lazyDocuments: true, server: this._ownerServer });
      const cursor = response?.cursor;
      if (!cursor) throw new RawMongoCursorError('MongoDB cursor response is missing cursor data.', { details: response });
      this.id = cursor.id;
      this._documents = cursor.firstBatch || [];
      this._assertBatchBudget(this._documents, 'cursorInitialize');
      this._batchIndex = 0;
      this.postBatchResumeToken = cursor.postBatchResumeToken || null;
      const metadata = getOperationMetadata(response);
      if (metadata?.server) this._ownerServer = metadata.server;
      this._state = alive(this.id) ? CURSOR_STATES.OPEN : CURSOR_STATES.EXHAUSTED;
      safeEmit(this.client, 'cursorInitialized', { namespace: this.namespace, cursorId: this.id, server: this._ownerServer, batchSize: this._documents.length });
      if (!alive(this.id) && this._documents.length === 0) await this._markClosed(false);
    } catch (error) {
      this.executed = false;
      this._state = CURSOR_STATES.FAILED;
      throw normalizeMongoError(error, { collectionName: splitNamespace(this.namespace).collectionName, dbName, server: this._ownerServer });
    }
  }

  _getMore(options = {}) { return this._serialize('cursorGetMore', () => this._getMoreUnlocked(options)); }

  async _getMoreUnlocked(options = {}) {
    if (this._closed || !alive(this.id)) return;
    this._state = CURSOR_STATES.GETTING_MORE;
    const { dbName, collectionName } = splitNamespace(this.namespace);
    const command = { getMore: this.id, collection: collectionName, batchSize: this.options.batchSize || 1000 };
    if (this.options.maxAwaitTimeMS !== undefined) command.maxTimeMS = this.options.maxAwaitTimeMS;
    if (this.options.comment !== undefined) command.comment = this.options.comment;
    this._deadline.throwIfExpired('cursorGetMore');
    const getMoreDeadline = options.tryNext && this.options.maxAwaitTimeMS
      ? this._deadline.cap(this.options.maxAwaitTimeMS)
      : this._deadline;
    try {
      const response = await this.client.executeCommand(dbName, command, { ...pickExecutionOptions(this.options), deadline: getMoreDeadline, signal: getMoreDeadline.signal, lazyDocuments: true, server: this._ownerServer });
      const cursor = response?.cursor;
      if (!cursor) throw new RawMongoCursorError('MongoDB getMore response is missing cursor data.', { dbName, collectionName, server: this._ownerServer });
      this.id = cursor.id;
      this._documents = cursor.nextBatch || [];
      this._assertBatchBudget(this._documents, 'cursorGetMore');
      this._batchIndex = 0;
      this.postBatchResumeToken = cursor.postBatchResumeToken || this.postBatchResumeToken;
      this._state = alive(this.id) ? CURSOR_STATES.OPEN : CURSOR_STATES.EXHAUSTED;
      safeEmit(this.client, 'cursorGetMore', { namespace: this.namespace, cursorId: this.id, server: this._ownerServer, batchSize: this._documents.length });
      if (!alive(this.id) && this._documents.length === 0) await this._markClosed(false);
    } catch (error) {
      this._state = CURSOR_STATES.FAILED;
      throw normalizeMongoError(error, { commandName: 'getMore', dbName, collectionName, server: this._ownerServer });
    }
  }

  close() {
    this._clearIdle();
    if (this._closePromise) return this._closePromise;
    this._closePromise = this._serialize('cursorClose', () => this._closeUnlocked());
    return this._closePromise;
  }

  async _closeUnlocked() {
    if (this._closed) return this;
    this._state = CURSOR_STATES.CLOSING;
    const cursorId = this.id;
    const { dbName, collectionName } = splitNamespace(this.namespace);
    this._closed = true;
    this.id = null;
    this._documents = [];
    this._batchIndex = 0;
    if (alive(cursorId)) {
      try {
        await this.client.executeCommand(dbName, { killCursors: collectionName, cursors: [cursorId] }, {
          ...pickExecutionOptions(this.options),
          server: this._ownerServer,
          retry: false,
          timeoutMS: this.options.closeTimeoutMS || 2_000,
        });
      } catch {}
    }
    await this._markClosed(false, cursorId);
    return this;
  }

  async _markClosed(emit = true, cursorId = this.id) {
    this._clearIdle();
    this._closed = true;
    this._state = CURSOR_STATES.CLOSED;
    if (this._registered) { this.client._openCursors?.delete(this); this._registered = false; }
    if (emit && !this._closeEventEmitted) { this._closeEventEmitted = true; safeEmit(this, 'close'); }
    safeEmit(this.client, 'cursorClosed', { namespace: this.namespace, cursorId, server: this._ownerServer });
  }

  rewind() {
    if (this._closed) throw new RawMongoCursorError('Cursor is closed');
    if (this._queuedOperations > 0) throw new RawMongoCursorError('Cannot rewind while cursor operations are queued.', { code: 'RAWMONGO_CURSOR_BUSY' });

    const cursorId = this.id;
    const ownerServer = this._ownerServer;
    if (alive(cursorId)) {
      const { dbName, collectionName } = splitNamespace(this.namespace);
      void this.client.executeCommand(
        dbName,
        { killCursors: collectionName, cursors: [cursorId] },
        { ...pickExecutionOptions(this.options), server: ownerServer, retry: false },
      ).catch(() => {});
    }

    this.executed = false;
    this.id = null;
    this._documents = [];
    this._batchIndex = 0;
    this._returned = 0;
    this._consumedBytes = 0;
    this.postBatchResumeToken = null;
    this._closePromise = null;
    this._prefetchPromise = null;
    this._prefetchError = null;
    this._state = CURSOR_STATES.IDLE;
    this._touchIdle();
    return this;
  }

  batchSize(n) { this.options.batchSize = n; return this; }
  maxTimeMS(ms) { this.options.maxTimeMS = ms; return this; }
  maxAwaitTimeMS(ms) { this.options.maxAwaitTimeMS = ms; return this; }
  comment(text) { this.options.comment = text; return this; }
  collation(spec) { this.options.collation = spec; return this; }
  hint(spec) { this.options.hint = spec; return this; }
  readConcern(level) { this.options.readConcern = typeof level === 'string' ? { level } : level; return this; }
  readPref(mode, tags) { this.options.readPreference = { mode, tags }; return this; }
  isClosed() { return this._closed === true; }
  isClosedState() { return this._closed === true; }
  get closed() { return this._closed === true; }
  get state() { return this._state; }
  get queuedOperations() { return this._queuedOperations; }
  get currentBatch() { return this._documents; }
  isExhausted() { return (this._state === CURSOR_STATES.EXHAUSTED || this._closed) && this._documents.length - this._batchIndex === 0; }
  objsLeftInBatch() { return this._documents.length - this._batchIndex; }
  getResumeToken() { return this.postBatchResumeToken || null; }
  snapshot() {
    return Object.freeze({
      namespace: this.namespace,
      cursorId: this.id,
      state: this._state,
      closed: this._closed,
      executed: this.executed,
      ownerServer: this._ownerServer,
      returned: this._returned,
      batchRemaining: this.objsLeftInBatch(),
      consumedBytes: this._consumedBytes,
      queuedOperations: this._queuedOperations,
      prefetchEnabled: this._prefetchEnabled,
      prefetchActive: this._prefetchPromise != null,
      idleTimeoutMS: this._idleTimeoutMS,
      createdAt: this.createdAt,
    });
  }
  async itcount() { let count = 0; while (await this.next()) count++; return count; }
  async [Symbol.asyncDispose]() { await this.close(); }
}

export class FindCursor extends AbstractCursor {
  constructor(client, namespace, filter, options = {}) { super(client, namespace, null, options); this.filter = filter; this.modifiers = {}; }
  clone() { const clone = new FindCursor(this.client, this.namespace, deepClone(this.filter), deepClone(this.options)); clone.modifiers = deepClone(this.modifiers); return clone; }
  limit(num) { this.modifiers.limit = num; return this; }
  sort(spec) { this.modifiers.sort = spec; return this; }
  skip(num) { this.modifiers.skip = num; return this; }
  project(spec) { this.modifiers.projection = spec; return this; }
  allowDiskUse(bool) { this.modifiers.allowDiskUse = bool; return this; }
  min(bounds) { this.modifiers.min = bounds; return this; }
  max(bounds) { this.modifiers.max = bounds; return this; }
  returnKey(bool = true) { this.modifiers.returnKey = bool; return this; }
  showRecordId(bool = true) { this.modifiers.showRecordId = bool; return this; }
  tailable(awaitData = true) { this.options.tailable = true; if (awaitData) this.options.awaitData = true; return this; }
  async count(applySkipLimit = false) {
    const { dbName, collectionName } = splitNamespace(this.namespace);
    const command = { count: collectionName, query: this.filter, ...stripExecutionOptions(this.options) };
    if (applySkipLimit) { if (this.modifiers.limit) command.limit = this.modifiers.limit; if (this.modifiers.skip) command.skip = this.modifiers.skip; }
    const result = await this.client.executeCommand(dbName, command, { ...pickExecutionOptions(this.options), server: this._ownerServer });
    return result.n ?? 0;
  }
  async size() { return this.count(true); }
  _buildFindCommand() {
    const { collectionName } = splitNamespace(this.namespace);
    return { find: collectionName, filter: this.filter, ...this.modifiers, ...stripExecutionOptions(this.options) };
  }
}

export class AggregationCursor extends AbstractCursor {
  constructor(client, namespace, pipeline = [], options = {}) { super(client, namespace, null, options); this.pipeline = pipeline; }
  clone() { return new AggregationCursor(this.client, this.namespace, deepClone(this.pipeline), deepClone(this.options)); }
  allowDiskUse(bool) { this.options.allowDiskUse = bool; return this; }
  _buildAggCommand() {
    const { collectionName } = splitNamespace(this.namespace);
    const commandOptions = stripExecutionOptions(this.options);
    const aggregate = commandOptions.aggregate ?? (collectionName === '1' ? 1 : collectionName);
    delete commandOptions.aggregate;
    const batchSize = commandOptions.batchSize || 1000;
    delete commandOptions.batchSize;
    return { aggregate, pipeline: this.pipeline, cursor: { batchSize }, ...commandOptions };
  }
}
