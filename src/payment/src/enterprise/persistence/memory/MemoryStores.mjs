'use strict';

function copy(value) {
  try { return structuredClone(value); }
  catch { return JSON.parse(JSON.stringify(value)); }
}

export class MemoryPaymentStore {
  constructor(options = {}) {
    this.maxEntries = Math.max(1, Number(options.maxEntries ?? 100_000));
    this.records = new Map();
  }

  async create(record) { return this.put(record); }
  async put(record) {
    const id = String(record.id || record.operationId || '');
    if (!id) throw new TypeError('Payment records require id or operationId.');
    if (!this.records.has(id) && this.records.size >= this.maxEntries) this.records.delete(this.records.keys().next().value);
    const value = copy({ id, createdAt: record.createdAt || new Date().toISOString(), ...record });
    this.records.set(id, value);
    return copy(value);
  }
  async update(id, changes = {}) {
    const current = this.records.get(String(id));
    if (!current) return null;
    const value = copy({ ...current, ...changes, updatedAt: changes.updatedAt || new Date().toISOString() });
    this.records.set(String(id), value);
    return copy(value);
  }
  async get(id) { const value = this.records.get(String(id)); return value ? copy(value) : null; }
  async findByProviderId(provider, providerId, tenantId = null) {
    for (const value of this.records.values()) {
      if (value.provider === provider && value.providerId === providerId && (tenantId == null || value.tenantId === tenantId)) return copy(value);
    }
    return null;
  }
  async list(options = {}) {
    let values = Array.from(this.records.values());
    if (options.provider) values = values.filter((item) => item.provider === options.provider);
    if (options.tenantId != null) values = values.filter((item) => item.tenantId === options.tenantId);
    if (options.status) values = values.filter((item) => item.status === options.status);
    if (options.operation) values = values.filter((item) => item.operation === options.operation);
    values.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    const offset = Math.max(0, Number(options.offset || 0));
    return copy(values.slice(offset, offset + Math.max(1, Number(options.limit || 100))));
  }
  async health() { return { ok: true, status: 'healthy', ...this.snapshot() }; }
  snapshot() { return { driver: 'memory', size: this.records.size, maxEntries: this.maxEntries }; }
}

export class MemoryPaymentAttemptStore {
  constructor(options = {}) {
    this.maxEntries = Math.max(1, Number(options.maxEntries ?? 500_000));
    this.records = new Map();
  }

  async create(record) { return this.put(record); }
  async put(record = {}) {
    const id = String(record.id || '');
    if (!id) throw new TypeError('Payment attempt records require id.');
    if (!this.records.has(id) && this.records.size >= this.maxEntries) {
      this.records.delete(this.records.keys().next().value);
    }
    const value = copy({
      id,
      status: record.status || 'started',
      createdAt: record.createdAt || new Date().toISOString(),
      ...record,
    });
    this.records.set(id, value);
    return copy(value);
  }

  async update(id, changes = {}) {
    const key = String(id);
    const current = this.records.get(key);
    if (!current) return null;
    const value = copy({ ...current, ...changes, updatedAt: changes.updatedAt || new Date().toISOString() });
    this.records.set(key, value);
    return copy(value);
  }

  async get(id) {
    const value = this.records.get(String(id));
    return value ? copy(value) : null;
  }

  async list(options = {}) {
    let values = Array.from(this.records.values());
    if (options.operationId) values = values.filter((item) => item.operationId === options.operationId);
    if (options.transactionId) values = values.filter((item) => item.transactionId === options.transactionId);
    if (options.provider) values = values.filter((item) => item.provider === options.provider);
    if (options.status) values = values.filter((item) => item.status === options.status);
    if (options.tenantId != null) values = values.filter((item) => item.tenantId === options.tenantId);
    values.sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
    const offset = Math.max(0, Number(options.offset || 0));
    const limit = Math.max(1, Number(options.limit || 100));
    return copy(values.slice(offset, offset + limit));
  }

  async health() { return { ok: true, status: 'healthy', ...this.snapshot() }; }
  snapshot() { return { driver: 'memory', size: this.records.size, maxEntries: this.maxEntries }; }
}

export class MemoryLedgerStore {
  constructor(options = {}) {
    this.maxEntries = Math.max(1, Number(options.maxEntries ?? 1_000_000));
    this.entries = [];
  }
  async append(entry) {
    if (this.entries.length >= this.maxEntries) throw new Error('Memory payment ledger reached its configured capacity.');
    const value = copy(entry);
    this.entries.push(value);
    return copy(value);
  }
  async last(options = {}) {
    for (let index = this.entries.length - 1; index >= 0; index--) {
      const entry = this.entries[index];
      if (options.tenantId != null && entry.tenantId !== options.tenantId) continue;
      if (options.accountId != null && entry.accountId !== options.accountId) continue;
      return copy(entry);
    }
    return null;
  }
  async list(options = {}) {
    let values = this.entries;
    if (options.tenantId != null) values = values.filter((entry) => entry.tenantId === options.tenantId);
    if (options.paymentId) values = values.filter((entry) => entry.paymentId === options.paymentId);
    if (options.operationId) values = values.filter((entry) => entry.operationId === options.operationId);
    const offset = Math.max(0, Number(options.offset || 0));
    const limit = options.limit == null ? values.length : Math.max(1, Number(options.limit));
    return copy(values.slice(offset, offset + limit));
  }
  async health() { return { ok: true, status: 'healthy', ...this.snapshot() }; }
  snapshot() { return { driver: 'memory', size: this.entries.length, maxEntries: this.maxEntries }; }
}

export class MemoryWebhookInboxStore {
  constructor(options = {}) {
    this.maxEntries = Math.max(1, Number(options.maxEntries ?? 100_000));
    this.defaultLeaseMs = Math.max(1_000, Number(options.processingLeaseMs ?? 5 * 60_000));
    this.records = new Map();
  }
  async put(record = {}) {
    const reserved = await this.reserve(record.provider, record.eventId, record);
    return { inserted: !reserved.duplicate, record: reserved.record };
  }
  async reserve(provider, eventId, record = {}) {
    const key = `${provider}:${eventId}`;
    if (this.records.has(key)) return { duplicate: true, record: copy(this.records.get(key)) };
    if (this.records.size >= this.maxEntries) this.#evictCompleted();
    if (this.records.size >= this.maxEntries) throw new Error('Memory webhook inbox reached capacity.');
    const value = copy({ key, provider, eventId, status: 'received', receivedAt: record.receivedAt || new Date().toISOString(), attempts: 0, ...record });
    this.records.set(key, value);
    return { duplicate: false, record: copy(value) };
  }
  async claim(provider, eventId, options = {}) {
    const key = `${provider}:${eventId}`;
    const current = this.records.get(key);
    if (!current || ['processed', 'stale', 'dead'].includes(current.status)) return null;
    const now = Date.now();
    const leaseExpiresAt = current.processingLeaseExpiresAt ? Date.parse(current.processingLeaseExpiresAt) : 0;
    if (current.status === 'processing' && leaseExpiresAt > now && current.processingOwner !== options.owner) return null;
    const value = copy({
      ...current,
      status: 'processing',
      attempts: Number(current.attempts || 0) + 1,
      processingOwner: options.owner || null,
      processingAt: new Date(now).toISOString(),
      processingLeaseExpiresAt: new Date(now + Math.max(1_000, Number(options.leaseMs || this.defaultLeaseMs))).toISOString(),
      updatedAt: new Date(now).toISOString(),
    });
    this.records.set(key, value);
    return copy(value);
  }
  async finish(provider, eventId, owner, changes = {}) {
    const key = `${provider}:${eventId}`;
    const current = this.records.get(key);
    if (!current) return null;
    if (owner && current.processingOwner && current.processingOwner !== owner) return null;
    const value = copy({
      ...current,
      ...changes,
      processingOwner: null,
      processingLeaseExpiresAt: null,
      updatedAt: changes.updatedAt || new Date().toISOString(),
    });
    this.records.set(key, value);
    return copy(value);
  }
  async update(provider, eventId, changes = {}) {
    const key = `${provider}:${eventId}`;
    const current = this.records.get(key);
    if (!current) return null;
    const value = copy({ ...current, ...changes, updatedAt: changes.updatedAt || new Date().toISOString() });
    this.records.set(key, value);
    return copy(value);
  }
  async get(provider, eventId) { const value = this.records.get(`${provider}:${eventId}`); return value ? copy(value) : null; }
  async list(options = {}) {
    let values = Array.from(this.records.values());
    if (options.status) values = values.filter((item) => item.status === options.status);
    if (options.provider) values = values.filter((item) => item.provider === options.provider);
    if (options.tenantId != null) values = values.filter((item) => item.tenantId === options.tenantId);
    values.sort((a, b) => String(b.receivedAt || '').localeCompare(String(a.receivedAt || '')));
    return copy(values.slice(0, Math.max(1, Number(options.limit || 100))));
  }
  async health() { return { ok: true, status: 'healthy', ...this.snapshot() }; }
  snapshot() { return { driver: 'memory', size: this.records.size, maxEntries: this.maxEntries, processingLeaseMs: this.defaultLeaseMs }; }
  #evictCompleted() {
    for (const [key, record] of this.records) {
      if (['processed', 'stale', 'dead'].includes(record.status)) { this.records.delete(key); return; }
    }
  }
}

export class MemoryOutboxStore {
  constructor(options = {}) {
    this.maxEntries = Math.max(1, Number(options.maxEntries ?? 100_000));
    this.defaultLeaseMs = Math.max(1_000, Number(options.dispatchLeaseMs ?? 60_000));
    this.records = new Map();
  }
  async add(record) { return this.append(record); }
  async append(record) {
    const id = String(record.id || record.eventId || '');
    if (!id) throw new TypeError('Outbox records require id.');
    if (!this.records.has(id) && this.records.size >= this.maxEntries) throw new Error('Memory payment outbox reached its configured capacity.');
    const value = copy({ id, status: 'pending', attempts: 0, createdAt: new Date().toISOString(), ...record });
    this.records.set(id, value);
    return copy(value);
  }
  async claimPending(limit = 100, options = {}) {
    const now = Number(options.now || Date.now());
    const owner = options.owner || null;
    const leaseMs = Math.max(1_000, Number(options.leaseMs || this.defaultLeaseMs));
    const candidates = Array.from(this.records.values())
      .filter((item) => isOutboxClaimable(item, now))
      .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')))
      .slice(0, Math.max(1, Number(limit || 100)));
    const claimed = [];
    for (const item of candidates) {
      const current = this.records.get(String(item.id));
      if (!current || !isOutboxClaimable(current, now)) continue;
      const value = copy({
        ...current,
        status: 'dispatching',
        dispatchOwner: owner,
        dispatchStartedAt: new Date(now).toISOString(),
        dispatchLeaseExpiresAt: new Date(now + leaseMs).toISOString(),
        updatedAt: new Date(now).toISOString(),
      });
      this.records.set(String(item.id), value);
      claimed.push(copy(value));
    }
    return claimed;
  }
  async markPublished(id, owner) { return this.markSent(id, owner); }
  async markSent(id, owner = null) {
    const current = this.records.get(String(id));
    if (!current) return null;
    if (owner && current.dispatchOwner && current.dispatchOwner !== owner) return null;
    const value = copy({
      ...current,
      status: 'published',
      dispatchOwner: null,
      dispatchLeaseExpiresAt: null,
      publishedAt: new Date().toISOString(),
    });
    this.records.set(String(id), value);
    return copy(value);
  }
  async markFailed(id, error, options = {}) {
    const current = this.records.get(String(id));
    if (!current) return null;
    if (options.owner && current.dispatchOwner && current.dispatchOwner !== options.owner) return null;
    const value = copy({
      ...current,
      status: options.dead ? 'dead' : 'pending',
      attempts: Number(current.attempts || 0) + 1,
      lastError: error?.message || String(error),
      nextAttemptAt: options.nextAttemptAt || null,
      dispatchOwner: null,
      dispatchLeaseExpiresAt: null,
      updatedAt: new Date().toISOString(),
    });
    this.records.set(String(id), value);
    return copy(value);
  }
  async update(id, changes = {}) {
    const current = this.records.get(String(id));
    if (!current) return null;
    const value = copy({ ...current, ...changes, updatedAt: changes.updatedAt || new Date().toISOString() });
    this.records.set(String(id), value);
    return copy(value);
  }
  async pending(limit = 100) {
    return copy(Array.from(this.records.values())
      .filter((item) => item.status === 'pending')
      .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')))
      .slice(0, limit));
  }
  async update(id, changes = {}) {
    const current = this.records.get(String(id));
    if (!current) return null;
    const value = copy({ ...current, ...changes, updatedAt: changes.updatedAt || new Date().toISOString() });
    this.records.set(String(id), value);
    return copy(value);
  }
  async get(id) { const value = this.records.get(String(id)); return value ? copy(value) : null; }
  async health() { return { ok: true, status: 'healthy', ...this.snapshot() }; }
  snapshot() {
    let pending = 0; let dead = 0; let dispatching = 0;
    for (const value of this.records.values()) {
      if (value.status === 'pending') pending++;
      if (value.status === 'dead') dead++;
      if (value.status === 'dispatching') dispatching++;
    }
    return { driver: 'memory', size: this.records.size, pending, dispatching, dead, maxEntries: this.maxEntries, dispatchLeaseMs: this.defaultLeaseMs };
  }
}

function isOutboxClaimable(record, now) {
  if (record.status === 'pending') {
    const next = record.nextAttemptAt ? Date.parse(record.nextAttemptAt) : 0;
    return !next || next <= now;
  }
  if (record.status === 'dispatching') {
    const expires = record.dispatchLeaseExpiresAt ? Date.parse(record.dispatchLeaseExpiresAt) : 0;
    return !expires || expires <= now;
  }
  return false;
}
