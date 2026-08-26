'use strict';

/**
 * Durable, bounded application outbox.
 *
 * RawSocketClient owns the wire connection and acknowledgement correlation.
 * This queue owns chat-level idempotency, optimistic UI state, reload recovery,
 * and multi-tab lease coordination through localStorage.
 */
export default class MessageQueue {
  constructor(store, options = {}) {
    this.store = store;
    this.storageKey = String(options.storageKey || 'rawnode.chat.outbox.v2');
    this.maximumItems = bounded(options.maximumItems, 256, 1, 5_000);
    this.maximumBytes = bounded(
      options.maximumBytes,
      2 * 1024 * 1024,
      16 * 1024,
      64 * 1024 * 1024,
    );
    this.retentionMs = bounded(
      options.retentionMs,
      7 * 24 * 60 * 60 * 1_000,
      60_000,
      90 * 24 * 60 * 60 * 1_000,
    );
    this.maximumAttempts = bounded(options.maximumAttempts, 8, 1, 100);
    this.leaseMs = bounded(options.leaseMs, 15_000, 1_000, 120_000);
    this.retryBaseMs = bounded(options.retryBaseMs, 750, 100, 60_000);
    this.retryMaximumMs = bounded(
      options.retryMaximumMs,
      30_000,
      1_000,
      10 * 60_000,
    );
    this.storage = options.storage || safeStorage();
    this.tabId = String(options.tabId || identifier('tab'));
    this.updatedAt = 0;
    this.destroyed = false;
    this.storageListener = null;

    const recovered = this.recover();
    this.store.patchDiagnostics?.({ recoveredOutbox: recovered.length });
    this._listen();
  }

  create(room, text, user) {
    const idempotencyKey = identifier('idem');
    const clientTempId = identifier('temp');
    const createdAt = new Date().toISOString();
    const record = {
      idempotencyKey,
      clientTempId,
      room,
      text,
      attempts: 0,
      status: 'pending',
      createdAt,
      updatedAt: Date.now(),
      nextAttemptAt: Date.now(),
      leaseOwner: null,
      leaseUntil: 0,
      error: null,
      message: {
        id: null,
        clientTempId,
        idempotencyKey,
        room,
        text,
        sender: user,
        deleted: false,
        edited: false,
        createdAt,
        clientCreatedAt: Date.now(),
        delivery: 'pending',
      },
    };

    this.store.addPending(record);
    this._persist();
    return record;
  }

  begin(input) {
    const current = this.store.pendingMessages().get(input.idempotencyKey) || input;
    const now = Date.now();

    if (
      current.leaseOwner
      && current.leaseOwner !== this.tabId
      && Number(current.leaseUntil) > now
    ) {
      throw createError(
        'CHAT_OUTBOX_LEASED',
        'Another browser tab is currently delivering this message.',
        { retryable: true },
      );
    }

    const attempts = (Number(current.attempts) || 0) + 1;
    if (attempts > this.maximumAttempts) {
      const error = createError(
        'CHAT_RETRY_LIMIT',
        'Message retry limit exceeded.',
        { retryable: false },
      );
      this.fail(current, error);
      throw error;
    }

    const next = this.store.patchPending(current.idempotencyKey, {
      attempts,
      status: 'sending',
      updatedAt: now,
      leaseOwner: this.tabId,
      leaseUntil: now + this.leaseMs,
      error: null,
      message: { ...current.message, delivery: 'pending' },
    });
    this._persist();
    return next;
  }

  acknowledge(record, acknowledgement) {
    if (!acknowledgement?.message) return false;
    this.store.reconcilePending(record.idempotencyKey, {
      ...acknowledgement.message,
      clientTempId: acknowledgement.message.clientTempId || record.clientTempId,
      delivery: 'acknowledged',
    });
    this._persist();
    return true;
  }

  defer(record, error) {
    const attempts = Number(record.attempts) || 0;
    const delay = Math.min(
      this.retryMaximumMs,
      this.retryBaseMs * (2 ** Math.max(0, attempts - 1)),
    );
    const current = this.store.patchPending(record.idempotencyKey, {
      status: 'pending',
      updatedAt: Date.now(),
      nextAttemptAt: Date.now() + delay,
      leaseOwner: null,
      leaseUntil: 0,
      error: serializeError(error),
      message: { ...record.message, delivery: 'pending' },
    });
    this._persist();
    return current;
  }

  fail(record, error) {
    const current = this.store.patchPending(record.idempotencyKey, {
      status: 'failed',
      updatedAt: Date.now(),
      nextAttemptAt: 0,
      leaseOwner: null,
      leaseUntil: 0,
      error: serializeError(error),
      message: { ...record.message, delivery: 'failed' },
    });
    this._persist();
    return current;
  }

  pending(options = {}) {
    const now = Date.now();
    return Array.from(this.store.pendingMessages().values())
      .filter((record) => {
        if (record.status === 'acknowledged') return false;
        if (options.ready !== true) return true;
        if (record.status === 'failed' && options.includeFailed !== true) return false;
        if (Number(record.nextAttemptAt) > now) return false;
        return !record.leaseOwner
          || record.leaseOwner === this.tabId
          || Number(record.leaseUntil) <= now;
      })
      .sort((a, b) => Date.parse(a.createdAt || '') - Date.parse(b.createdAt || ''));
  }

  retry(idempotencyKey) {
    const record = this.store.pendingMessages().get(idempotencyKey);
    if (!record) return null;
    const next = this.store.patchPending(idempotencyKey, {
      status: 'pending',
      nextAttemptAt: Date.now(),
      leaseOwner: null,
      leaseUntil: 0,
      error: null,
      message: { ...record.message, delivery: 'pending' },
    });
    this._persist();
    return next;
  }

  recover() {
    const envelope = this._read();
    const now = Date.now();
    const records = (envelope.records || [])
      .filter((record) => (
        record?.idempotencyKey
        && record?.room
        && record?.text
        && now - Date.parse(record.createdAt || 0) <= this.retentionMs
      ))
      .map((record) => ({
        ...record,
        status: record.status === 'sending' ? 'pending' : record.status || 'pending',
        leaseOwner: Number(record.leaseUntil) > now ? record.leaseOwner : null,
        leaseUntil: Number(record.leaseUntil) > now ? Number(record.leaseUntil) : 0,
        nextAttemptAt: Math.min(Number(record.nextAttemptAt) || now, now),
        message: {
          ...record.message,
          delivery: record.status === 'failed' ? 'failed' : 'pending',
        },
      }));

    this.updatedAt = Number(envelope.updatedAt) || 0;
    this.store.hydratePending(records);
    if (records.length !== (envelope.records || []).length) this._persist();
    return records;
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.storageListener && globalThis.removeEventListener) {
      globalThis.removeEventListener('storage', this.storageListener);
    }
    this.storageListener = null;
  }

  _listen() {
    if (!globalThis.addEventListener || !this.storage) return;
    this.storageListener = (event) => {
      if (event.key !== this.storageKey || !event.newValue) return;
      let envelope;
      try {
        envelope = JSON.parse(event.newValue);
      } catch {
        return;
      }
      if (Number(envelope?.updatedAt) <= this.updatedAt) return;
      this.updatedAt = Number(envelope.updatedAt) || Date.now();
      this._applyExternal(envelope.records || []);
    };
    globalThis.addEventListener('storage', this.storageListener);
  }

  _applyExternal(records) {
    const incoming = new Map(
      records
        .filter((record) => record?.idempotencyKey)
        .map((record) => [record.idempotencyKey, record]),
    );

    for (const key of this.store.pendingMessages().keys()) {
      if (!incoming.has(key)) this.store.removePending(key);
    }
    for (const record of incoming.values()) this.store.addPending(record);
  }

  _read() {
    if (!this.storage) return { version: 2, updatedAt: 0, records: [] };
    try {
      const value = JSON.parse(this.storage.getItem(this.storageKey) || 'null');
      return value && value.version === 2
        ? value
        : { version: 2, updatedAt: 0, records: [] };
    } catch {
      return { version: 2, updatedAt: 0, records: [] };
    }
  }

  _persist() {
    if (!this.storage || this.destroyed) return false;

    const now = Date.now();
    let records = Array.from(this.store.pendingMessages().values())
      .filter((record) => now - Date.parse(record.createdAt || 0) <= this.retentionMs)
      .sort((a, b) => Date.parse(a.createdAt || '') - Date.parse(b.createdAt || ''));

    if (records.length > this.maximumItems) {
      records = records.slice(records.length - this.maximumItems);
    }

    let envelope = {
      version: 2,
      updatedAt: now,
      records,
    };
    let serialized = JSON.stringify(envelope);

    while (records.length > 1 && estimateBytes(serialized) > this.maximumBytes) {
      records.shift();
      envelope = { ...envelope, records };
      serialized = JSON.stringify(envelope);
    }

    if (estimateBytes(serialized) > this.maximumBytes) return false;

    try {
      this.storage.setItem(this.storageKey, serialized);
      this.updatedAt = now;
      return true;
    } catch {
      return false;
    }
  }
}

function serializeError(error) {
  return {
    code: error?.code || null,
    message: error?.message || String(error),
    retryable: error?.retryable === true,
    at: Date.now(),
  };
}

function identifier(prefix) {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return `${prefix}:${uuid}`;

  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    const value = Array.from(
      bytes,
      (byte) => byte.toString(16).padStart(2, '0'),
    ).join('');
    return `${prefix}:${value}`;
  }

  return `${prefix}:${Date.now()}:${Math.random().toString(16).slice(2)}`;
}

function safeStorage() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

function estimateBytes(value) {
  try {
    return new TextEncoder().encode(String(value)).byteLength;
  } catch {
    return String(value).length * 2;
  }
}

function bounded(value, fallback, minimum, maximum) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(minimum, Math.min(maximum, Math.trunc(number)));
}

function createError(code, message, options = {}) {
  return Object.assign(new Error(message), {
    code,
    retryable: options.retryable === true,
  });
}
