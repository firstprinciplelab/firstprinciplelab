'use strict';

function byteLength(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  if (typeof TextEncoder === 'function') return new TextEncoder().encode(text).byteLength;
  return text.length * 2;
}

function safeStorage(storage) {
  if (!storage) return null;
  try {
    const key = '__rn_editor_probe__';
    storage.setItem(key, '1');
    storage.removeItem(key);
    return storage;
  } catch {
    return null;
  }
}

function mergeOperation(current, incoming) {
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

export class OfflineOperationQueue extends EventTarget {
  constructor(options = {}) {
    super();
    this.maxOperations = Math.max(1, Number(options.maxOperations) || 1_000);
    this.maxBytes = Math.max(1_024, Number(options.maxBytes) || 2 * 1024 * 1024);
    this.overflow = options.overflow || 'reject';
    this.persist = options.persist !== false;
    this.storageKey = String(options.storageKey || 'rawnode:editor:pending');
    this.storage = safeStorage(options.storage || (typeof localStorage !== 'undefined' ? localStorage : null));
    this.entries = [];
    this.bytes = 0;
    this._persistScheduled = false;
    if (this.persist) this.restore();
  }

  get length() {
    return this.entries.length;
  }

  snapshot() {
    return {
      length: this.entries.length,
      bytes: this.bytes,
      maxOperations: this.maxOperations,
      maxBytes: this.maxBytes,
      entries: this.entries.map((entry) => ({ ...entry, operation: { ...entry.operation } })),
    };
  }

  list() {
    return this.entries.map((entry) => entry.operation);
  }

  get(operationId) {
    const id = String(operationId || '');
    return this.entries.find((entry) => entry.operation.id === id) || null;
  }

  enqueue(operation, options = {}) {
    if (!operation?.id) throw new TypeError('OfflineOperationQueue requires an operation id.');
    const id = String(operation.id);
    const duplicate = this.get(id);
    if (duplicate) return duplicate;

    const coalesceKey = options.coalesceKey ? String(options.coalesceKey) : null;
    const existing = coalesceKey
      ? this.entries.find((entry) => entry.coalesceKey === coalesceKey && entry.status === 'queued')
      : null;

    if (existing) {
      this.bytes -= existing.bytes;
      existing.operation = mergeOperation(existing.operation, operation);
      existing.operation.id = existing.id;
      existing.bytes = byteLength(existing.operation);
      existing.updatedAt = Date.now();
      this.bytes += existing.bytes;
      this._enforce(existing);
      this._changed('coalesced', existing);
      return existing;
    }

    const entry = {
      id,
      operation: { ...operation },
      coalesceKey,
      status: 'queued',
      attempts: 0,
      queuedAt: Date.now(),
      updatedAt: Date.now(),
      nextAttemptAt: 0,
      error: null,
      bytes: byteLength(operation),
    };

    this.entries.push(entry);
    this.bytes += entry.bytes;
    this._enforce(entry);
    this._changed('enqueued', entry);
    return entry;
  }

  next(now = Date.now()) {
    return this.entries.find((entry) => entry.status === 'queued' && Number(entry.nextAttemptAt || 0) <= now) || null;
  }

  markSending(operationId) {
    const entry = this.get(operationId);
    if (!entry) return null;
    entry.status = 'sending';
    entry.attempts += 1;
    entry.updatedAt = Date.now();
    this._changed('sending', entry);
    return entry;
  }

  markQueued(operationId, options = {}) {
    const entry = this.get(operationId);
    if (!entry) return null;
    entry.status = 'queued';
    entry.nextAttemptAt = Number(options.nextAttemptAt || 0);
    entry.error = options.error ? String(options.error?.message || options.error) : null;
    entry.updatedAt = Date.now();
    this._changed('queued', entry);
    return entry;
  }

  remove(operationId, reason = 'acknowledged') {
    const id = String(operationId || '');
    const index = this.entries.findIndex((entry) => entry.operation.id === id);
    if (index === -1) return null;
    const [entry] = this.entries.splice(index, 1);
    this.bytes = Math.max(0, this.bytes - entry.bytes);
    this._changed(reason, entry);
    return entry;
  }

  replace(operations = []) {
    this.entries = [];
    this.bytes = 0;
    for (const operation of operations) this.enqueue(operation);
    this._changed('replaced', null);
  }

  rebase(documentVersion, documentId = null) {
    let version = Math.max(0, Number(documentVersion) || 0);
    for (const entry of this.entries) {
      entry.operation = {
        ...entry.operation,
        documentId: documentId || entry.operation.documentId,
        baseVersion: version,
      };
      entry.status = 'queued';
      entry.nextAttemptAt = 0;
      entry.bytes = byteLength(entry.operation);
      version += 1;
    }
    this.bytes = this.entries.reduce((total, entry) => total + entry.bytes, 0);
    this._changed('rebased', null);
    return this.list();
  }

  clear(reason = 'cleared') {
    const removed = this.entries.length;
    this.entries.length = 0;
    this.bytes = 0;
    this._changed(reason, null);
    return removed;
  }

  restore() {
    if (!this.storage) return 0;
    try {
      const raw = this.storage.getItem(this.storageKey);
      if (!raw) return 0;
      const parsed = JSON.parse(raw);
      const operations = Array.isArray(parsed?.operations) ? parsed.operations : [];
      this.entries = [];
      this.bytes = 0;
      for (const operation of operations.slice(-this.maxOperations)) {
        const entry = {
          id: String(operation.id),
          operation,
          coalesceKey: null,
          status: 'queued',
          attempts: 0,
          queuedAt: Date.now(),
          updatedAt: Date.now(),
          nextAttemptAt: 0,
          error: null,
          bytes: byteLength(operation),
        };
        if (this.bytes + entry.bytes > this.maxBytes) break;
        this.entries.push(entry);
        this.bytes += entry.bytes;
      }
      return this.entries.length;
    } catch {
      try { this.storage.removeItem(this.storageKey); } catch {}
      return 0;
    }
  }

  persistNow() {
    this._persistScheduled = false;
    if (!this.persist || !this.storage) return false;
    try {
      if (!this.entries.length) this.storage.removeItem(this.storageKey);
      else this.storage.setItem(this.storageKey, JSON.stringify({
        version: 1,
        savedAt: Date.now(),
        operations: this.list(),
      }));
      return true;
    } catch {
      return false;
    }
  }

  _schedulePersist() {
    if (!this.persist || this._persistScheduled) return;
    this._persistScheduled = true;
    queueMicrotask(() => this.persistNow());
  }

  _enforce(latest) {
    const over = () => this.entries.length > this.maxOperations || this.bytes > this.maxBytes;
    if (!over()) return;

    if (this.overflow === 'drop-oldest') {
      while (over() && this.entries.length > 1) {
        const index = this.entries.findIndex((entry) => entry.status !== 'sending');
        if (index === -1) break;
        const [removed] = this.entries.splice(index, 1);
        this.bytes = Math.max(0, this.bytes - removed.bytes);
        this.dispatchEvent(new CustomEvent('overflow', { detail: { policy: 'drop-oldest', removed } }));
      }
      if (!over()) return;
    }

    const index = this.entries.indexOf(latest);
    if (index !== -1) this.entries.splice(index, 1);
    this.bytes = Math.max(0, this.bytes - latest.bytes);
    const error = new Error('Editor pending operation queue is full.');
    error.code = 'EDITOR_CLIENT_QUEUE_FULL';
    error.details = this.snapshot();
    this.dispatchEvent(new CustomEvent('overflow', { detail: { policy: 'reject', error } }));
    throw error;
  }

  _changed(type, entry) {
    this._schedulePersist();
    this.dispatchEvent(new CustomEvent('change', {
      detail: { type, entry, length: this.entries.length, bytes: this.bytes },
    }));
  }
}
