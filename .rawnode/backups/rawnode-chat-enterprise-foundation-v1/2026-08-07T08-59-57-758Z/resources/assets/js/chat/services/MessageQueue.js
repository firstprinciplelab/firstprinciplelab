'use strict';

import ChatDeliveryJournal from '../storage/ChatDeliveryJournal.js';
import ChatTabCoordinator from '../tabs/ChatTabCoordinator.js';

export default class MessageQueue {
  constructor(store, options = {}) {
    this.store = store;
    this.maximumAttempts = Math.max(1, Number(options.maximumAttempts) || 8);
    this.leaseMs = Math.max(1_000, Number(options.leaseMs) || 15_000);
    this.tab = new ChatTabCoordinator({ name: `${options.key || 'rawnode.chat.enterprise.outbox.v1'}.tabs` });
    this.journal = new ChatDeliveryJournal(options);
    this.unsubscribe = this.tab.on((event) => {
      if (event.type === 'outbox:changed') this.restore();
    });
    this.restore();
  }

  create(room, text, user) {
    const idempotencyKey = identifier('idem');
    const clientTempId = identifier('temp');
    const now = Date.now();
    const createdAt = new Date(now).toISOString();
    const record = {
      idempotencyKey, clientTempId, room, text, attempts: 0, status: 'pending',
      createdAt: now, updatedAt: now, nextAttemptAt: now, leaseOwner: null, leaseUntil: 0,
      message: {
        id: null, clientTempId, idempotencyKey, room, text, sender: user,
        deleted: false, edited: false, createdAt, clientCreatedAt: now, delivery: 'pending',
      },
    };
    this.store.addPending(record);
    this._persist();
    return record;
  }

  begin(record) {
    const current = this.store.pendingMessages().get(record.idempotencyKey) || record;
    const now = Date.now();
    if (current.leaseOwner && current.leaseOwner !== this.tab.tabId && Number(current.leaseUntil || 0) > now) {
      const error = Object.assign(new Error('Another browser tab currently owns this pending Chat delivery.'), { code: 'CHAT_DELIVERY_LEASED' });
      throw error;
    }
    const attempts = (current.attempts || 0) + 1;
    if (attempts > this.maximumAttempts) {
      const error = Object.assign(new Error('Message retry limit exceeded.'), { code: 'CHAT_RETRY_LIMIT' });
      this.store.failPending(current.idempotencyKey, error);
      this._persist();
      throw error;
    }
    const next = this.store.patchPending(current.idempotencyKey, {
      attempts,
      status: 'sending',
      updatedAt: now,
      leaseOwner: this.tab.tabId,
      leaseUntil: now + this.leaseMs,
      message: { ...current.message, delivery: 'pending' },
    });
    this._persist();
    return next;
  }

  acknowledge(record, acknowledgement) {
    if (!acknowledgement?.message) return;
    this.store.reconcilePending(record.idempotencyKey, {
      ...acknowledgement.message,
      clientTempId: acknowledgement.message.clientTempId || record.clientTempId,
      delivery: 'acknowledged',
    });
    this._persist();
  }

  fail(record, error) {
    const attempts = Number(record.attempts || 1);
    const delay = Math.min(30_000, 750 * (2 ** Math.max(0, attempts - 1)));
    this.store.failPending(record.idempotencyKey, error);
    this.store.patchPending(record.idempotencyKey, {
      status: 'failed',
      updatedAt: Date.now(),
      nextAttemptAt: Date.now() + delay,
      leaseOwner: null,
      leaseUntil: 0,
    });
    this._persist();
  }

  pending() {
    const now = Date.now();
    return Array.from(this.store.pendingMessages().values()).filter((record) => {
      if (record.status === 'acknowledged') return false;
      if (Number(record.nextAttemptAt || 0) > now) return false;
      return !record.leaseOwner || record.leaseOwner === this.tab.tabId || Number(record.leaseUntil || 0) <= now;
    });
  }

  restore() {
    const existing = this.store.pendingMessages();
    for (const record of this.journal.read()) {
      if (!record?.idempotencyKey || existing.has(record.idempotencyKey)) continue;
      this.store.addPending({ ...record, status: record.status === 'sending' ? 'pending' : record.status, leaseOwner: null, leaseUntil: 0 });
    }
  }

  destroy() { this.unsubscribe?.(); this.tab.close(); }

  _persist() {
    this.journal.write(this.store.pendingMessages().values());
    this.tab.publish('outbox:changed', { count: this.store.pendingMessages().size });
  }
}

function identifier(prefix) {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return `${prefix}:${uuid}`;
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = new Uint8Array(16); globalThis.crypto.getRandomValues(bytes);
    return `${prefix}:${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
  }
  return `${prefix}:${Date.now()}:${Math.random().toString(16).slice(2)}`;
}
