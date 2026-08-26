'use strict';

import {
  applyClientOperationDetailed,
  createClientId,
  normalizeClientOperation,
} from './operations.js';

function clone(value) {
  if (typeof structuredClone === 'function') {
    try { return structuredClone(value); } catch {}
  }
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function mergeCoalescedOperation(current, incoming) {
  if (current.type === 'update_block' && incoming.type === 'update_block' && current.blockId === incoming.blockId) {
    return {
      ...current,
      patch: { ...(current.patch || {}), ...(incoming.patch || {}) },
      timestamp: incoming.timestamp || Date.now(),
    };
  }

  if (current.type === 'set_meta' && incoming.type === 'set_meta') {
    return {
      ...current,
      meta: { ...(current.meta || {}), ...(incoming.meta || {}) },
      timestamp: incoming.timestamp || Date.now(),
    };
  }

  if (current.type === 'set_title' && incoming.type === 'set_title') {
    return { ...current, title: incoming.title, timestamp: incoming.timestamp || Date.now() };
  }

  return incoming;
}

export class RawEditorState {
  constructor(document = null, options = {}) {
    this.baseDocument = document ? clone(document) : null;
    this.document = document ? clone(document) : null;
    this.subscribers = new Set();
    this.pending = [];
    this.historyLimit = Math.max(1, Number(options.historyLimit) || 100);
    this.undoStack = [];
    this.redoStack = [];
    this.seenOperationIds = new Map();
    this.seenLimit = Math.max(100, Number(options.seenLimit) || 5_000);
    this.status = {
      phase: document ? 'ready' : 'idle',
      online: typeof navigator === 'undefined' ? true : navigator.onLine !== false,
      pending: 0,
      error: null,
      conflict: null,
      lastSavedAt: null,
      lastLoadedAt: document ? Date.now() : null,
    };
  }

  get() {
    return this.document;
  }

  getBase() {
    return this.baseDocument;
  }

  serverVersion() {
    return Number(this.baseDocument?.version || 0);
  }

  pendingOperations() {
    return this.pending.map((entry) => entry.operation);
  }

  pendingEntry(operationId) {
    return this.pending.find((entry) => entry.operation.id === String(operationId || '')) || null;
  }

  snapshot() {
    return {
      document: this.document,
      baseDocument: this.baseDocument,
      pending: this.pending.map((entry) => ({
        operation: entry.operation,
        coalesceKey: entry.coalesceKey,
        status: entry.status,
        queuedAt: entry.queuedAt,
        attempts: entry.attempts,
      })),
      status: { ...this.status },
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
    };
  }

  set(document, options = {}) {
    this.baseDocument = document ? clone(document) : null;
    if (!options.preservePending) this.pending.length = 0;
    this._recompute();
    this.status.phase = document ? 'ready' : 'idle';
    this.status.error = null;
    this.status.conflict = null;
    this.status.lastLoadedAt = document ? Date.now() : this.status.lastLoadedAt;
    this._syncPendingStatus();
    this.emit();
    return this.document;
  }

  setBase(document, options = {}) {
    return this.set(document, { ...options, preservePending: options.preservePending !== false });
  }

  update(fn, options = {}) {
    if (typeof fn !== 'function') return this.document;
    const next = fn(this.document);
    if (options.base === true) return this.set(next, { preservePending: false });
    this.document = next;
    this.emit();
    return next;
  }

  setStatus(patch = {}, options = {}) {
    this.status = { ...this.status, ...patch };
    this._syncPendingStatus();
    if (options.emit !== false) this.emit();
    return this.status;
  }

  setOnline(online) {
    const value = online !== false;
    this.status.online = value;
    if (!value && this.status.phase !== 'loading') this.status.phase = 'offline';
    else if (value && this.status.phase === 'offline') this.status.phase = this.pending.length ? 'saving' : 'ready';
    this.emit();
  }

  enqueue(input, options = {}) {
    if (!this.baseDocument) throw new Error('Cannot enqueue an editor operation before a document is loaded.');

    const coalesceKey = options.coalesceKey ? String(options.coalesceKey) : null;
    const existing = coalesceKey
      ? this.pending.find((entry) => entry.coalesceKey === coalesceKey && entry.status === 'queued')
      : null;

    if (existing) {
      existing.operation = mergeCoalescedOperation(existing.operation, normalizeClientOperation(input));
      existing.operation.id = existing.id;
      existing.operation.baseVersion = existing.baseVersion;
      existing.queuedAt = Date.now();
      if (existing.historyRecord) existing.historyRecord.redo = clone(existing.operation);
      this._recompute();
      this.status.phase = this.status.online ? 'saving' : 'offline';
      this._syncPendingStatus();
      this.emit();
      return existing.operation;
    }

    const operation = normalizeClientOperation(input, {
      documentId: this.baseDocument.id,
      baseVersion: this.serverVersion() + this.pending.length,
    });
    operation.baseVersion = this.serverVersion() + this.pending.length;

    const before = this.document;
    const applied = applyClientOperationDetailed(before, operation);
    const entry = {
      id: operation.id,
      operation,
      inverse: applied.inverse,
      coalesceKey,
      status: 'queued',
      queuedAt: Date.now(),
      attempts: 0,
      baseVersion: operation.baseVersion,
      historyRecord: null,
    };

    this.pending.push(entry);
    this.document = applied.document;

    if (options.recordHistory !== false && applied.inverse) {
      const historyRecord = {
        operationId: operation.id,
        undo: clone(applied.inverse),
        redo: clone(operation),
      };
      entry.historyRecord = historyRecord;
      this.undoStack.push(historyRecord);
      if (this.undoStack.length > this.historyLimit) this.undoStack.shift();
      this.redoStack.length = 0;
    }

    this.status.phase = this.status.online ? 'saving' : 'offline';
    this.status.error = null;
    this._syncPendingStatus();
    this.emit();
    return operation;
  }

  markSending(operationId) {
    const entry = this.pendingEntry(operationId);
    if (!entry) return null;
    entry.status = 'sending';
    entry.attempts += 1;
    entry.sentAt = Date.now();
    this.status.phase = 'saving';
    this._syncPendingStatus();
    this.emit();
    return entry;
  }

  markQueued(operationId) {
    const entry = this.pendingEntry(operationId);
    if (!entry) return null;
    entry.status = 'queued';
    this._syncPendingStatus();
    this.emit();
    return entry;
  }

  acknowledge(operationId, payload = {}) {
    const id = String(operationId || payload.operation?.id || '');
    const index = this.pending.findIndex((entry) => entry.operation.id === id);
    if (index === -1) {
      if (id) this._remember(id, payload.version);
      return false;
    }

    const entry = this.pending[index];
    this.pending.splice(index, 1);

    if (payload.document) {
      this.baseDocument = clone(payload.document);
    } else if (this.baseDocument) {
      const committedVersion = Number.isFinite(Number(payload.version))
        ? Number(payload.version)
        : (Number(this.baseDocument.version || 0) + 1);
      this.baseDocument = applyClientOperationDetailed(
        this.baseDocument,
        { ...entry.operation, baseVersion: null },
        committedVersion,
      ).document;
    }

    this._remember(id, this.baseDocument?.version);
    this._recompute();
    this.status.error = null;
    this.status.conflict = null;
    this.status.lastSavedAt = Date.now();
    this.status.phase = this.pending.length ? 'saving' : 'saved';
    this._syncPendingStatus();
    this.emit();
    return true;
  }

  reject(operationId, error, options = {}) {
    const entry = this.pendingEntry(operationId);
    if (entry) entry.status = options.retry === false ? 'failed' : 'queued';
    this.status.error = error || null;
    if (options.conflict) {
      this.status.phase = 'conflict';
      this.status.conflict = options.conflict;
    } else {
      this.status.phase = this.status.online ? 'error' : 'offline';
    }
    this._syncPendingStatus();
    this.emit();
    return entry;
  }

  discard(operationId) {
    const id = String(operationId || '');
    const index = this.pending.findIndex((entry) => entry.operation.id === id);
    if (index === -1) return false;
    this.pending.splice(index, 1);
    this._recompute();
    this.status.phase = this.pending.length ? 'saving' : 'ready';
    this._syncPendingStatus();
    this.emit();
    return true;
  }

  replacePending(operations = []) {
    this.pending = (Array.isArray(operations) ? operations : []).map((input, index) => {
      const operation = normalizeClientOperation(input, {
        documentId: this.baseDocument?.id,
        baseVersion: this.serverVersion() + index,
      });
      operation.baseVersion = this.serverVersion() + index;
      return {
        id: operation.id,
        operation,
        inverse: null,
        coalesceKey: null,
        status: 'queued',
        queuedAt: Date.now(),
        attempts: 0,
        baseVersion: operation.baseVersion,
        historyRecord: null,
      };
    });
    this._recompute();
    this._syncPendingStatus();
    this.emit();
  }

  applyRemote(input, version = null) {
    const operation = normalizeClientOperation(input);
    if (this.hasSeen(operation.id)) return { duplicate: true, document: this.document };

    const pending = this.pendingEntry(operation.id);
    if (pending) {
      this.acknowledge(operation.id, { operation, version });
      return { acknowledged: true, document: this.document };
    }

    if (!this.baseDocument) return { ignored: true, document: this.document };
    const expected = Number(this.baseDocument.version || 0) + 1;
    const received = Number.isFinite(Number(version)) ? Number(version) : expected;
    if (received > expected) return { gap: true, expected, received, document: this.document };
    if (received < expected) {
      this._remember(operation.id, received);
      return { duplicate: true, document: this.document };
    }

    this.baseDocument = applyClientOperationDetailed(
      this.baseDocument,
      { ...operation, baseVersion: null },
      received,
    ).document;
    this._remember(operation.id, received);
    this._recompute();
    this.emit();
    return { applied: true, document: this.document };
  }

  rebase(document, options = {}) {
    const failedOperation = options.includeOperation || null;
    const current = this.pending.map((entry) => entry.operation);
    if (failedOperation && !current.some((operation) => operation.id === failedOperation.id)) current.unshift(failedOperation);
    this.baseDocument = clone(document);
    this.pending = [];

    for (const input of current) {
      try {
        const operation = normalizeClientOperation(input, {
          documentId: this.baseDocument.id,
          baseVersion: this.serverVersion() + this.pending.length,
        });
        operation.baseVersion = this.serverVersion() + this.pending.length;
        this.pending.push({
          id: operation.id,
          operation,
          inverse: null,
          coalesceKey: null,
          status: 'queued',
          queuedAt: Date.now(),
          attempts: 0,
          baseVersion: operation.baseVersion,
          historyRecord: null,
        });
      } catch (error) {
        options.onDrop?.(input, error);
      }
    }

    this._recompute();
    this.status.phase = this.pending.length ? 'saving' : 'ready';
    this.status.conflict = null;
    this.status.error = null;
    this._syncPendingStatus();
    this.emit();
    return this.document;
  }

  createUndoOperation() {
    const record = this.undoStack.pop();
    if (!record?.undo) return null;
    this.redoStack.push(record);
    const operation = normalizeClientOperation({
      ...clone(record.undo),
      id: createClientId('op'),
      documentId: this.document?.id,
      baseVersion: this.document?.version,
      timestamp: Date.now(),
    });
    this.emit();
    return operation;
  }

  createRedoOperation() {
    const record = this.redoStack.pop();
    if (!record?.redo) return null;
    this.undoStack.push(record);
    const operation = normalizeClientOperation({
      ...clone(record.redo),
      id: createClientId('op'),
      documentId: this.document?.id,
      baseVersion: this.document?.version,
      timestamp: Date.now(),
    });
    this.emit();
    return operation;
  }

  subscribe(fn) {
    if (typeof fn !== 'function') return () => {};
    this.subscribers.add(fn);
    fn(this.document, this.snapshot());
    return () => this.subscribers.delete(fn);
  }

  emit() {
    const snapshot = this.snapshot();
    for (const fn of this.subscribers) {
      try { fn(this.document, snapshot); }
      catch (error) { console.error('[RawEditorState] subscriber error', error); }
    }
  }

  block(blockId) {
    return this.document?.blocks?.find((block) => String(block.id) === String(blockId)) || null;
  }

  replaceBlock(blockId, nextBlock, options = {}) {
    if (!this.document) return;
    const nextDocument = {
      ...this.document,
      blocks: this.document.blocks.map((block) => String(block.id) === String(blockId) ? nextBlock : block),
    };
    this.document = nextDocument;
    if (options.base === true) this.baseDocument = clone(nextDocument);
    if (options.emit !== false) this.emit();
  }

  hasSeen(operationId) {
    return this.seenOperationIds.has(String(operationId || ''));
  }

  _remember(operationId, version = null) {
    const id = String(operationId || '');
    if (!id) return;
    this.seenOperationIds.delete(id);
    this.seenOperationIds.set(id, { version, at: Date.now() });
    while (this.seenOperationIds.size > this.seenLimit) {
      const oldest = this.seenOperationIds.keys().next().value;
      this.seenOperationIds.delete(oldest);
    }
  }

  _recompute() {
    if (!this.baseDocument) {
      this.document = null;
      return;
    }

    let current = clone(this.baseDocument);
    const valid = [];
    for (let index = 0; index < this.pending.length; index++) {
      const entry = this.pending[index];
      try {
        entry.operation = {
          ...entry.operation,
          documentId: current.id,
          baseVersion: Number(current.version || 0),
        };
        entry.baseVersion = entry.operation.baseVersion;
        const applied = applyClientOperationDetailed(current, entry.operation);
        if (!entry.inverse) entry.inverse = applied.inverse;
        current = applied.document;
        valid.push(entry);
      } catch (error) {
        entry.status = 'failed';
        entry.error = error;
      }
    }
    this.pending = valid;
    this.document = current;
  }

  _syncPendingStatus() {
    this.status.pending = this.pending.length;
  }
}
