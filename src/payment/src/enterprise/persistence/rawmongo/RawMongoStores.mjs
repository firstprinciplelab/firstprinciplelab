'use strict';

import { IdempotencyConflictError } from '../../errors/PaymentError.mjs';
import { sleep } from '../../support/stable.mjs';

function resolveCollection(database, name) {
  if (!database) throw new TypeError(`RawMongo database is required for [${name}].`);
  if (typeof database.collection === 'function') return database.collection(name);
  if (typeof database.getCollection === 'function') return database.getCollection(name);
  if (typeof database.db?.collection === 'function') return database.db.collection(name);
  throw new TypeError(`RawMongo database does not expose collection() for [${name}].`);
}

async function toArray(cursor) {
  if (!cursor) return [];
  if (Array.isArray(cursor)) return cursor;
  if (typeof cursor.toArray === 'function') return cursor.toArray();
  const output = [];
  if (cursor[Symbol.asyncIterator]) for await (const item of cursor) output.push(item);
  return output;
}

function snake(record) {
  if (!record || typeof record !== 'object' || record instanceof Date || Buffer.isBuffer(record)) return record;
  if (Array.isArray(record)) return record.map(snake);
  const output = {};
  for (const [key, value] of Object.entries(record)) output[key.replace(/[A-Z]/g, (char) => `_${char.toLowerCase()}`)] = snake(value);
  return output;
}

function camel(record) {
  if (!record || typeof record !== 'object' || record instanceof Date || Buffer.isBuffer(record)) return record;
  if (Array.isArray(record)) return record.map(camel);
  const output = {};
  for (const [key, value] of Object.entries(record)) output[key.replace(/_([a-z])/g, (_, char) => char.toUpperCase())] = camel(value);
  return output;
}

function mutationMatched(result) {
  return Number(result?.matchedCount ?? result?.modifiedCount ?? result?.nMatched ?? result?.n ?? 0) > 0;
}

export class RawMongoPaymentStore {
  constructor(database, options = {}) { this.collection = resolveCollection(database, options.collection || 'payment_transactions'); }
  async create(record) { return this.put(record); }
  async put(record) {
    const id = record.id || record.operationId;
    if (!id) throw new TypeError('Payment records require id or operationId.');
    const serialized = snake({ id, createdAt: record.createdAt || new Date().toISOString(), ...record });
    await this.collection.updateOne({ id: String(id) }, { $set: serialized, $setOnInsert: { created_at: serialized.created_at } }, { upsert: true });
    return camel(serialized);
  }
  async update(id, changes = {}) {
    await this.collection.updateOne({ id: String(id) }, { $set: snake({ ...changes, updatedAt: changes.updatedAt || new Date().toISOString() }) });
    return this.get(id);
  }
  async get(id) { return camel(await this.collection.findOne({ id: String(id) })); }
  async findByProviderId(provider, providerId, tenantId = null) {
    const filter = { provider, provider_id: providerId };
    if (tenantId != null) filter.tenant_id = tenantId;
    return camel(await this.collection.findOne(filter));
  }
  async list(options = {}) {
    const filter = {};
    if (options.provider) filter.provider = options.provider;
    if (options.tenantId != null) filter.tenant_id = options.tenantId;
    if (options.status) filter.status = options.status;
    if (options.operation) filter.operation = options.operation;
    let cursor = this.collection.find(filter);
    if (cursor?.sort) cursor = cursor.sort({ created_at: -1 });
    if (cursor?.skip && options.offset) cursor = cursor.skip(Number(options.offset));
    if (cursor?.limit) cursor = cursor.limit(Number(options.limit || 100));
    return camel(await toArray(cursor));
  }
  async health() { try { await this.collection.findOne({}, { projection: { _id: 1 } }); return { ok: true, status: 'healthy', ...this.snapshot() }; } catch (error) { return { ok: false, status: 'unhealthy', error: error?.message || String(error), ...this.snapshot() }; } }
  snapshot() { return { driver: 'rawmongo', collection: this.collection.collectionName || 'payment_transactions' }; }
}

export class RawMongoPaymentAttemptStore {
  constructor(database, options = {}) {
    this.collection = resolveCollection(database, options.collection || 'payment_attempts');
  }

  async create(record) { return this.put(record); }
  async put(record = {}) {
    const id = String(record.id || '');
    if (!id) throw new TypeError('Payment attempt records require id.');
    const serialized = snake({
      id,
      status: record.status || 'started',
      createdAt: record.createdAt || new Date().toISOString(),
      ...record,
    });
    await this.collection.updateOne(
      { id },
      { $set: serialized, $setOnInsert: { created_at: serialized.created_at } },
      { upsert: true },
    );
    return camel(serialized);
  }

  async update(id, changes = {}) {
    await this.collection.updateOne(
      { id: String(id) },
      { $set: snake({ ...changes, updatedAt: changes.updatedAt || new Date().toISOString() }) },
    );
    return this.get(id);
  }

  async get(id) { return camel(await this.collection.findOne({ id: String(id) })); }

  async list(options = {}) {
    const filter = {};
    if (options.operationId) filter.operation_id = options.operationId;
    if (options.transactionId) filter.transaction_id = options.transactionId;
    if (options.provider) filter.provider = options.provider;
    if (options.status) filter.status = options.status;
    if (options.tenantId != null) filter.tenant_id = options.tenantId;
    let cursor = this.collection.find(filter);
    if (cursor?.sort) cursor = cursor.sort({ created_at: 1 });
    if (cursor?.skip && options.offset) cursor = cursor.skip(Number(options.offset));
    if (cursor?.limit) cursor = cursor.limit(Number(options.limit || 100));
    return camel(await toArray(cursor));
  }

  async health() {
    try {
      await this.collection.findOne({}, { projection: { _id: 1 } });
      return { ok: true, status: 'healthy', ...this.snapshot() };
    } catch (error) {
      return { ok: false, status: 'unhealthy', error: error?.message || String(error), ...this.snapshot() };
    }
  }

  snapshot() { return { driver: 'rawmongo', collection: this.collection.collectionName || 'payment_attempts' }; }
}

export class RawMongoLedgerStore {
  constructor(database, options = {}) { this.collection = resolveCollection(database, options.collection || 'payment_ledger'); }
  async append(entry) { const value = snake(entry); await this.collection.insertOne(value); return camel(value); }
  async last(options = {}) {
    const filter = {};
    if (options.tenantId != null) filter.tenant_id = options.tenantId;
    if (options.accountId != null) filter.account_id = options.accountId;
    let cursor = this.collection.find(filter);
    if (cursor?.sort) cursor = cursor.sort({ sequence: -1 });
    if (cursor?.limit) cursor = cursor.limit(1);
    return camel((await toArray(cursor))[0] || null);
  }
  async list(options = {}) {
    const filter = {};
    if (options.tenantId != null) filter.tenant_id = options.tenantId;
    if (options.paymentId) filter.payment_id = options.paymentId;
    if (options.operationId) filter.operation_id = options.operationId;
    let cursor = this.collection.find(filter);
    if (cursor?.sort) cursor = cursor.sort({ sequence: 1 });
    if (cursor?.skip && options.offset) cursor = cursor.skip(Number(options.offset));
    if (cursor?.limit && options.limit != null) cursor = cursor.limit(Number(options.limit));
    return camel(await toArray(cursor));
  }
  async health() { try { await this.collection.findOne({}, { projection: { _id: 1 } }); return { ok: true, status: 'healthy', ...this.snapshot() }; } catch (error) { return { ok: false, status: 'unhealthy', error: error?.message || String(error), ...this.snapshot() }; } }
  snapshot() { return { driver: 'rawmongo', collection: this.collection.collectionName || 'payment_ledger' }; }
}

export class RawMongoWebhookInboxStore {
  constructor(database, options = {}) {
    this.collection = resolveCollection(database, options.collection || 'payment_webhook_inbox');
    this.defaultLeaseMs = Math.max(1_000, Number(options.processingLeaseMs ?? 5 * 60_000));
  }
  async put(record = {}) {
    const reserved = await this.reserve(record.provider, record.eventId, record);
    return { inserted: !reserved.duplicate, record: reserved.record };
  }
  async reserve(provider, eventId, record = {}) {
    const key = `${provider}:${eventId}`;
    const value = snake({ key, provider, eventId, status: 'received', receivedAt: new Date().toISOString(), attempts: 0, ...record });
    try { await this.collection.insertOne(value); return { duplicate: false, record: camel(value) }; }
    catch (error) {
      if (error?.code !== 11000 && !/duplicate/i.test(error?.message || '')) throw error;
      return { duplicate: true, record: await this.get(provider, eventId) };
    }
  }
  async claim(provider, eventId, options = {}) {
    const key = `${provider}:${eventId}`;
    const now = Date.now();
    const owner = options.owner || null;
    const leaseExpiresAt = new Date(now + Math.max(1_000, Number(options.leaseMs || this.defaultLeaseMs)));
    const filter = {
      key,
      $or: [
        { status: { $in: ['received', 'queued', 'failed'] } },
        { status: 'processing', processing_lease_expires_at: { $lte: new Date(now) } },
      ],
    };
    const update = {
      $set: snake({
        status: 'processing',
        processingOwner: owner,
        processingAt: new Date(now).toISOString(),
        processingLeaseExpiresAt: leaseExpiresAt,
        updatedAt: new Date(now).toISOString(),
      }),
      $inc: { attempts: 1 },
    };
    const result = await this.collection.updateOne(filter, update);
    if (!mutationMatched(result)) return null;
    return this.get(provider, eventId);
  }
  async finish(provider, eventId, owner, changes = {}) {
    const filter = { key: `${provider}:${eventId}`, status: 'processing' };
    if (owner) filter.processing_owner = owner;
    const result = await this.collection.updateOne(filter, {
      $set: snake({
        ...changes,
        processingOwner: null,
        processingLeaseExpiresAt: null,
        updatedAt: changes.updatedAt || new Date().toISOString(),
      }),
    });
    if (!mutationMatched(result)) return null;
    return this.get(provider, eventId);
  }
  async update(provider, eventId, changes = {}) {
    await this.collection.updateOne({ key: `${provider}:${eventId}` }, { $set: snake({ ...changes, updatedAt: changes.updatedAt || new Date().toISOString() }) });
    return this.get(provider, eventId);
  }
  async get(provider, eventId) { return camel(await this.collection.findOne({ key: `${provider}:${eventId}` })); }
  async list(options = {}) {
    const filter = {};
    if (options.provider) filter.provider = options.provider;
    if (options.status) filter.status = options.status;
    if (options.tenantId != null) filter.tenant_id = options.tenantId;
    let cursor = this.collection.find(filter);
    if (cursor?.sort) cursor = cursor.sort({ received_at: -1 });
    if (cursor?.limit) cursor = cursor.limit(Number(options.limit || 100));
    return camel(await toArray(cursor));
  }
  async health() {
    try {
      await this.collection.findOne({}, { projection: { _id: 1 } });
      return { ok: true, status: 'healthy', ...this.snapshot() };
    } catch (error) {
      return { ok: false, status: 'unhealthy', error: error?.message || String(error), ...this.snapshot() };
    }
  }
  snapshot() { return { driver: 'rawmongo', collection: this.collection.collectionName || 'payment_webhook_inbox', processingLeaseMs: this.defaultLeaseMs }; }
}

export class RawMongoOutboxStore {
  constructor(database, options = {}) {
    this.collection = resolveCollection(database, options.collection || 'payment_outbox');
    this.defaultLeaseMs = Math.max(1_000, Number(options.dispatchLeaseMs ?? 60_000));
  }
  async add(record) { return this.append(record); }
  async append(record) {
    const value = snake({ status: 'pending', attempts: 0, createdAt: new Date().toISOString(), ...record });
    await this.collection.insertOne(value);
    return camel(value);
  }
  async claimPending(limit = 100, options = {}) {
    const now = Number(options.now || Date.now());
    const owner = options.owner || null;
    const leaseMs = Math.max(1_000, Number(options.leaseMs || this.defaultLeaseMs));
    const query = {
      $or: [
        { status: 'pending', $or: [{ next_attempt_at: null }, { next_attempt_at: { $exists: false } }, { next_attempt_at: { $lte: new Date(now).toISOString() } }] },
        { status: 'dispatching', dispatch_lease_expires_at: { $lte: new Date(now).toISOString() } },
      ],
    };
    let cursor = this.collection.find(query);
    if (cursor?.sort) cursor = cursor.sort({ created_at: 1 });
    if (cursor?.limit) cursor = cursor.limit(Math.max(1, Number(limit || 100)) * 4);
    const candidates = await toArray(cursor);
    const output = [];
    for (const candidate of candidates) {
      if (output.length >= Math.max(1, Number(limit || 100))) break;
      const filter = candidate.status === 'dispatching'
        ? { id: candidate.id, status: 'dispatching', dispatch_lease_expires_at: { $lte: new Date(now).toISOString() } }
        : { id: candidate.id, status: 'pending' };
      const result = await this.collection.updateOne(filter, {
        $set: snake({
          status: 'dispatching',
          dispatchOwner: owner,
          dispatchStartedAt: new Date(now).toISOString(),
          dispatchLeaseExpiresAt: new Date(now + leaseMs).toISOString(),
          updatedAt: new Date(now).toISOString(),
        }),
      });
      if (!mutationMatched(result)) continue;
      output.push(camel(await this.collection.findOne({ id: candidate.id })));
    }
    return output;
  }
  async markPublished(id, owner) { return this.markSent(id, owner); }
  async markSent(id, owner = null) {
    const filter = { id };
    if (owner) filter.dispatch_owner = owner;
    const result = await this.collection.updateOne(filter, {
      $set: {
        status: 'published',
        published_at: new Date().toISOString(),
        dispatch_owner: null,
        dispatch_lease_expires_at: null,
      },
    });
    if (!mutationMatched(result)) return null;
    return camel(await this.collection.findOne({ id }));
  }
  async markFailed(id, error, options = {}) {
    const filter = { id };
    if (options.owner) filter.dispatch_owner = options.owner;
    const result = await this.collection.updateOne(filter, {
      $set: {
        status: options.dead ? 'dead' : 'pending',
        updated_at: new Date().toISOString(),
        last_error: error?.message || String(error),
        next_attempt_at: options.nextAttemptAt || null,
        dispatch_owner: null,
        dispatch_lease_expires_at: null,
      },
      $inc: { attempts: 1 },
    });
    if (!mutationMatched(result)) return null;
    return camel(await this.collection.findOne({ id }));
  }
  async update(id, changes = {}) {
    await this.collection.updateOne(
      { id },
      { $set: snake({ ...changes, updatedAt: changes.updatedAt || new Date().toISOString() }) },
    );
    return camel(await this.collection.findOne({ id }));
  }
  async pending(limit = 100) {
    let cursor = this.collection.find({ status: 'pending' });
    if (cursor?.sort) cursor = cursor.sort({ created_at: 1 });
    if (cursor?.limit) cursor = cursor.limit(Number(limit));
    return camel(await toArray(cursor));
  }
  async update(id, changes = {}) {
    const result = await this.collection.updateOne(
      { id },
      { $set: snake({ ...changes, updatedAt: changes.updatedAt || new Date().toISOString() }) },
    );
    if (!mutationMatched(result)) return null;
    return camel(await this.collection.findOne({ id }));
  }
  async get(id) {
    const value = await this.collection.findOne({ id });
    return value ? camel(value) : null;
  }
  async health() {
    try {
      await this.collection.findOne({}, { projection: { _id: 1 } });
      return { ok: true, status: 'healthy', ...this.snapshot() };
    } catch (error) {
      return { ok: false, status: 'unhealthy', error: error?.message || String(error), ...this.snapshot() };
    }
  }
  snapshot() { return { driver: 'rawmongo', collection: this.collection.collectionName || 'payment_outbox', dispatchLeaseMs: this.defaultLeaseMs }; }
}

export class RawMongoIdempotencyStore {
  constructor(database, options = {}) {
    this.collection = resolveCollection(database, options.collection || 'payment_idempotency');
    this.pollMs = Math.max(5, Number(options.pollMs || 25));
  }
  async reserve(key, requestHash, ttlMs, metadata = {}) {
    const now = Date.now();
    const record = snake({
      key,
      requestHash,
      owner: metadata.owner || null,
      status: 'in_progress',
      createdAt: now,
      updatedAt: now,
      expiresAt: new Date(now + ttlMs),
    });
    try {
      await this.collection.insertOne(record);
      return { status: 'reserved', record: camel(record) };
    } catch (error) {
      if (error?.code !== 11000 && !/duplicate/i.test(error?.message || '')) throw error;
      const existing = await this.get(key);
      if (!existing) return this.reserve(key, requestHash, ttlMs, metadata);
      if (existing.requestHash !== requestHash) throw new IdempotencyConflictError(undefined, { details: { key } });
      if (existing.status === 'completed') return { status: 'completed', value: existing.value, record: existing };
      return { status: 'in_progress', record: existing };
    }
  }
  async complete(key, requestHash, value, ttlMs, metadata = {}) {
    const filter = { key, request_hash: requestHash, status: 'in_progress' };
    if (metadata.owner) filter.owner = metadata.owner;
    const result = await this.collection.updateOne(
      filter,
      { $set: snake({ status: 'completed', value, updatedAt: Date.now(), expiresAt: new Date(Date.now() + ttlMs) }) },
    );
    if (result?.matchedCount === 0) {
      throw new IdempotencyConflictError('Idempotency reservation is missing or no longer owned.', {
        details: { key, reason: metadata.owner ? 'owner_mismatch_or_expired' : 'missing_or_expired' },
      });
    }
    return this.get(key);
  }
  async fail(key, requestHash, _error, metadata = {}) {
    const filter = { key, request_hash: requestHash, status: 'in_progress' };
    if (metadata.owner) filter.owner = metadata.owner;
    const result = await this.collection.deleteOne(filter);
    if (metadata.owner && result?.deletedCount === 0) {
      const existing = await this.get(key);
      if (existing && existing.requestHash === requestHash && existing.status === 'in_progress') {
        throw new IdempotencyConflictError('Idempotency reservation is no longer owned by this executor.', {
          details: { key },
        });
      }
    }
    return Number(result?.deletedCount || 0) > 0;
  }
  async wait(key, requestHash, timeoutMs = 60_000, signal) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const record = await this.get(key);
      if (!record) return undefined;
      if (record.requestHash !== requestHash) throw new IdempotencyConflictError(undefined, { details: { key } });
      if (record.status === 'completed') return record.value;
      await sleep(this.pollMs, signal);
    }
    return undefined;
  }
  async get(key) { return camel(await this.collection.findOne({ key })); }
  async delete(key) { return this.collection.deleteOne({ key }); }
  async health() {
    try {
      await this.collection.findOne({}, { projection: { _id: 1 } });
      return { ok: true, status: 'healthy', ...this.snapshot() };
    } catch (error) {
      return { ok: false, status: 'unhealthy', error: error?.message || String(error), ...this.snapshot() };
    }
  }
  snapshot() { return { driver: 'rawmongo', collection: this.collection.collectionName || 'payment_idempotency', ownerProtected: true }; }
}
