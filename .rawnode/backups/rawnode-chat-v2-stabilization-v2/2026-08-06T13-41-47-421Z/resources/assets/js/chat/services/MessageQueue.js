'use strict';

export default class MessageQueue {
  constructor(store, options = {}) {
    this.store = store;
    this.maximumAttempts = Math.max(1, Number(options.maximumAttempts) || 5);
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
    return record;
  }

  begin(record) {
    const attempts = (record.attempts || 0) + 1;
    if (attempts > this.maximumAttempts) {
      const error = Object.assign(new Error('Message retry limit exceeded.'), { code: 'CHAT_RETRY_LIMIT' });
      this.store.failPending(record.idempotencyKey, error);
      throw error;
    }
    return this.store.patchPending(record.idempotencyKey, {
      attempts,
      status: 'sending',
      message: { ...record.message, delivery: 'pending' },
    });
  }

  acknowledge(record, acknowledgement) {
    if (!acknowledgement?.message) return;
    this.store.reconcilePending(record.idempotencyKey, {
      ...acknowledgement.message,
      clientTempId: acknowledgement.message.clientTempId || record.clientTempId,
      delivery: 'acknowledged',
    });
  }

  fail(record, error) {
    this.store.failPending(record.idempotencyKey, error);
  }

  pending() {
    return Array.from(this.store.pendingMessages().values());
  }
}

function identifier(prefix) {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return `${prefix}:${uuid}`;

  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    const value = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return `${prefix}:${value}`;
  }

  return `${prefix}:${Date.now()}:${Math.random().toString(16).slice(2)}`;
}
