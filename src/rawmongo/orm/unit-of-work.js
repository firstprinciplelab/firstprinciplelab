'use strict';

import { randomUUID } from 'node:crypto';
import { getMongoContext, runMongoContext } from '../context.js';
import { deepClone, changedPaths, setPath } from '../utils/document.js';
import { canonicalHash } from '../utils/canonical.js';
import { RawMongoTransactionError } from '../errors.js';
import { RawMongoAuditChain, RawMongoAuditLedger } from './audit-chain.js';

function modelKey(model) {
  const ctor = model?.constructor;
  const database = ctor?._resolveDbName?.() || ctor?.database || 'test';
  const collection = ctor?.collectionName || ctor?.name || 'model';
  const id = model?._doc?._id ?? model?._id;
  return id == null ? null : `${database}.${collection}:${String(id)}`;
}

function estimatedBytes(value) {
  try { return Buffer.byteLength(JSON.stringify(value ?? null)); }
  catch { return 1024; }
}

function positiveInteger(value, fallback) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : fallback;
}

export class UnitOfWorkCapacityError extends RawMongoTransactionError {
  constructor(message, details = {}) {
    super(message, { code: 'RAWMONGO_UNIT_OF_WORK_CAPACITY', details });
    this.name = 'UnitOfWorkCapacityError';
  }
}

export class OutboxLeaseLostError extends RawMongoTransactionError {
  constructor(record, details = {}) {
    super('RawMongo outbox lease ownership was lost.', {
      code: 'RAWMONGO_OUTBOX_LEASE_LOST',
      retryable: true,
      details: { id: record?._id ?? null, owner: record?.owner ?? null, fencingToken: record?.fencing_token ?? null, ...details },
    });
    this.name = 'OutboxLeaseLostError';
  }
}

/** Lightweight domain-event envelope suitable for a transactional outbox. */
export class DomainEvent {
  constructor(name, payload = {}, options = {}) {
    if (!name) throw new TypeError('DomainEvent name is required.');
    this.id = options.id || randomUUID();
    this.name = String(name);
    this.version = Number(options.version || 1);
    this.payload = deepClone(payload);
    this.occurredAt = options.occurredAt || new Date();
    this.aggregateType = options.aggregateType || null;
    this.aggregateId = options.aggregateId ?? null;
    this.tenantId = options.tenantId ?? getMongoContext()?.tenantId ?? null;
    this.correlationId = options.correlationId || getMongoContext()?.correlationId || getMongoContext()?.requestId || null;
    this.causationId = options.causationId || null;
    this.metadata = Object.freeze({ ...(options.metadata || {}) });
    Object.freeze(this);
  }

  toJSON() {
    return {
      id: this.id, name: this.name, version: this.version, payload: deepClone(this.payload),
      occurredAt: this.occurredAt, aggregateType: this.aggregateType, aggregateId: this.aggregateId,
      tenantId: this.tenantId, correlationId: this.correlationId, causationId: this.causationId,
      metadata: { ...this.metadata },
    };
  }
}

/**
 * Immutable audit writer for model persistence. Values are omitted by default;
 * the record still contains changed paths and before/after fingerprints. This
 * keeps the audit trail useful without duplicating secrets or personal data.
 */
export class AuditTrail {
  constructor(client, options = {}) {
    if (!client) throw new TypeError('AuditTrail requires a MongoClient.');
    this.client = client;
    this.options = options;
    this.collectionName = options.collection || options.collectionName || 'rawmongo_audit';
    this.dbName = options.dbName || null;
    this.includeValues = options.includeValues === true;
    this.redactFields = new Set((options.redactFields || []).map(String));
    this.chain = options.chain instanceof RawMongoAuditChain
      ? options.chain
      : (options.chain?.secret || options.chain?.key ? new RawMongoAuditChain(options.chain) : null);
    this.ledger = options.ledger instanceof RawMongoAuditLedger
      ? options.ledger
      : (options.ledger ? new RawMongoAuditLedger(client, {
        ...(typeof options.ledger === 'object' ? options.ledger : {}),
        chain: this.chain || options.ledger?.chain,
        dbName: options.dbName,
        collection: this.collectionName,
      }) : null);
    this.records = 0;
  }

  createRecord(model, action, before = null, after = null, options = {}) {
    const context = getMongoContext() || {};
    const ctor = model?.constructor;
    const database = options.dbName || ctor?._resolveDbName?.() || ctor?.database || this.dbName || this.client.s?.defaultDb || 'test';
    const collection = options.collection || ctor?.collectionName || ctor?.name || 'model';
    const identifier = after?._id ?? before?._id ?? model?._doc?._id ?? model?._id ?? null;
    const safeBefore = this._redact(before);
    const safeAfter = this._redact(after);
    const paths = before == null ? Object.keys(after || {}) : (after == null ? Object.keys(before || {}) : changedPaths(before, after));
    const record = {
      _id: options.id || randomUUID(),
      action: String(action),
      model_type: ctor?.name || null,
      model_id: identifier,
      database,
      collection,
      tenant_id: options.tenantId ?? context.tenantId ?? null,
      actor_id: options.actorId ?? context.actorId ?? context.userId ?? null,
      actor_type: options.actorType ?? context.actorType ?? null,
      request_id: options.requestId ?? context.requestId ?? null,
      correlation_id: options.correlationId ?? context.correlationId ?? null,
      trace_id: options.traceId ?? context.traceId ?? null,
      changed_paths: paths,
      before_fingerprint: before == null ? null : canonicalHash(safeBefore),
      after_fingerprint: after == null ? null : canonicalHash(safeAfter),
      metadata: { ...(this.options.metadata || {}), ...(options.metadata || {}) },
      created_at: options.createdAt || new Date(),
    };
    if (this.includeValues || options.includeValues === true) {
      record.before = safeBefore;
      record.after = safeAfter;
    }
    return this.chain && !this.ledger
      ? this.chain.seal(record, { stream: options.stream, advance: true })
      : record;
  }

  async persist(records, options = {}) {
    const list = (Array.isArray(records) ? records : [records]).filter(Boolean);
    if (!list.length) return 0;
    if (this.ledger) {
      const sealed = await this.ledger.append(list, options);
      this.records += sealed.length;
      return sealed.length;
    }
    const dbName = options.dbName || this.dbName || this.client.s?.defaultDb;
    const collection = this.client.db(dbName).collection(options.collection || this.collectionName);
    if (list.length === 1) await collection.insertOne(list[0], { session: options.session });
    else await collection.insertMany(list, { session: options.session, ordered: true });
    this.records += list.length;
    return list.length;
  }

  async record(model, action, before = null, after = null, options = {}) {
    const record = this.createRecord(model, action, before, after, options);
    await this.persist(record, options);
    return record;
  }

  snapshot() {
    return Object.freeze({
      collection: this.collectionName,
      dbName: this.dbName,
      includeValues: this.includeValues,
      redactedFields: Array.from(this.redactFields),
      records: this.records,
      chain: this.chain?.snapshot?.() || null,
      ledger: this.ledger?.snapshot?.() || null,
    });
  }

  _redact(value) {
    if (value == null) return null;
    const output = deepClone(value);
    for (const path of this.redactFields) setPath(output, path, '[redacted]');
    return output;
  }
}

/**
 * Optional identity-map/unit-of-work layer. Direct Model.save()/delete() remain
 * unchanged and fast; applications opt in only where aggregate consistency is
 * valuable.
 */
export class UnitOfWork {
  constructor(client, options = {}) {
    if (!client) throw new TypeError('UnitOfWork requires a MongoClient.');
    this.client = client;
    this.options = options;
    this.session = options.session || null;
    this.newModels = new Set();
    this.dirtyModels = new Set();
    this.deletedModels = new Set();
    this.identityMap = new Map();
    this.events = [];
    this.auditRecords = [];
    this.auditTrail = options.audit instanceof AuditTrail
      ? options.audit
      : (options.audit ? new AuditTrail(client, typeof options.audit === 'object' ? options.audit : {}) : null);
    this.afterCommitCallbacks = [];
    this.afterRollbackCallbacks = [];
    this.maxEntities = positiveInteger(options.maxEntities, 10_000);
    this.maxBytes = positiveInteger(options.maxBytes, 256 * 1024 * 1024);
    this.maxEvents = positiveInteger(options.maxEvents, 100_000);
    this._entitySizes = new WeakMap();
    this._trackedEntities = new Set();
    this.usedBytes = 0;
    this.highWaterBytes = 0;
    this.checkpoints = [];
    this.state = 'idle';
  }

  attach(model) {
    if (!model || typeof model !== 'object') throw new TypeError('UnitOfWork.attach(model) requires a model instance.');
    this._admit(model);
    const key = modelKey(model);
    if (key) {
      const existing = this.identityMap.get(key);
      if (existing && existing !== model && this.options.identityConflict !== 'replace') {
        throw new RawMongoTransactionError(`UnitOfWork identity conflict for [${key}].`, {
          code: 'RAWMONGO_UNIT_OF_WORK_IDENTITY_CONFLICT',
          details: { key },
        });
      }
      this.identityMap.set(key, model);
    }
    return model;
  }

  _admit(model) {
    if (this._trackedEntities.has(model)) return true;
    if (this._trackedEntities.size >= this.maxEntities) {
      throw new UnitOfWorkCapacityError(`UnitOfWork entity limit ${this.maxEntities} exceeded.`, this.snapshot());
    }
    const bytes = Math.max(1, estimatedBytes(model?._doc ?? model));
    if (this.usedBytes + bytes > this.maxBytes) {
      throw new UnitOfWorkCapacityError(`UnitOfWork byte limit ${this.maxBytes} exceeded.`, {
        ...this.snapshot(), requestedBytes: bytes,
      });
    }
    this._trackedEntities.add(model);
    this._entitySizes.set(model, bytes);
    this.usedBytes += bytes;
    this.highWaterBytes = Math.max(this.highWaterBytes, this.usedBytes);
    return true;
  }

  detach(model) {
    if (!model || !this._trackedEntities.has(model)) return false;
    this.newModels.delete(model);
    this.dirtyModels.delete(model);
    this.deletedModels.delete(model);
    const key = modelKey(model);
    if (key && this.identityMap.get(key) === model) this.identityMap.delete(key);
    this.usedBytes = Math.max(0, this.usedBytes - (this._entitySizes.get(model) || 0));
    this._entitySizes.delete(model);
    this._trackedEntities.delete(model);
    return true;
  }

  clear(options = {}) {
    this.newModels.clear();
    this.dirtyModels.clear();
    this.deletedModels.clear();
    this.identityMap.clear();
    this._trackedEntities.clear();
    this._entitySizes = new WeakMap();
    this.usedBytes = 0;
    if (options.events !== false) this.events.length = 0;
    if (options.audit !== false) this.auditRecords.length = 0;
    return this;
  }

  checkpoint(name = null) {
    const value = Object.freeze({
      name: name || `checkpoint-${this.checkpoints.length + 1}`,
      at: Date.now(),
      state: this.state,
      tracked: this._trackedEntities.size,
      usedBytes: this.usedBytes,
      pending: Object.freeze({ new: this.newModels.size, dirty: this.dirtyModels.size, deleted: this.deletedModels.size, events: this.events.length, audit: this.auditRecords.length }),
    });
    this.checkpoints.push(value);
    if (this.checkpoints.length > positiveInteger(this.options.maxCheckpoints, 128)) this.checkpoints.shift();
    return value;
  }

  plan() {
    return Object.freeze({
      inserts: Object.freeze(Array.from(this.newModels, (model) => modelKey(model))),
      updates: Object.freeze(Array.from(this.dirtyModels, (model) => modelKey(model))),
      deletes: Object.freeze(Array.from(this.deletedModels, (model) => modelKey(model))),
      outboxEvents: this.events.length,
      auditRecords: this.auditRecords.length,
      estimatedBytes: this.usedBytes,
    });
  }
  findIdentity(ModelClass, id) {
    const database = ModelClass?._resolveDbName?.() || ModelClass?.database || 'test';
    return this.identityMap.get(`${database}.${ModelClass.collectionName}:${String(id)}`) || null;
  }
  persist(model) {
    this.attach(model);
    this.deletedModels.delete(model);
    if (model?._isNew) this.newModels.add(model);
    else this.dirtyModels.add(model);
    return model;
  }
  remove(model) {
    this.attach(model);
    this.newModels.delete(model);
    this.dirtyModels.delete(model);
    this.deletedModels.add(model);
    return model;
  }
  record(event, payload = {}, options = {}) {
    if (this.events.length >= this.maxEvents) {
      throw new UnitOfWorkCapacityError(`UnitOfWork event limit ${this.maxEvents} exceeded.`, this.snapshot());
    }
    const value = event instanceof DomainEvent ? event : new DomainEvent(event, payload, options);
    this.events.push(value);
    return value;
  }
  afterCommit(callback) { if (typeof callback === 'function') this.afterCommitCallbacks.push(callback); return this; }
  afterRollback(callback) { if (typeof callback === 'function') this.afterRollbackCallbacks.push(callback); return this; }

  async flush(options = {}) {
    if (this.state === 'flushing') throw new RawMongoTransactionError('UnitOfWork.flush() is already running.');
    this.state = 'flushing';
    const session = options.session || this.session || getMongoContext()?.session || null;
    const writeOptions = { ...options, ...(session ? { session } : {}) };
    delete writeOptions.transaction;
    const report = { inserted: 0, updated: 0, deleted: 0, outbox: 0, audit: 0, plan: this.plan() };
    try {
      for (const model of this.newModels) {
        const before = null;
        await model.save(writeOptions);
        report.inserted++;
        this.attach(model);
        this._collectModelEvents(model);
        this._collectAudit(model, 'created', before, model?._doc);
      }
      for (const model of this.dirtyModels) {
        const before = deepClone(model?._original || {});
        if (model.isDirty?.()) {
          await model.save(writeOptions);
          report.updated++;
          this._collectAudit(model, 'updated', before, model?._doc);
        }
        this._collectModelEvents(model);
      }
      for (const model of this.deletedModels) {
        const before = deepClone(model?._doc || model?._original || {});
        await (options.forceDelete ? model.forceDelete(writeOptions) : model.delete(writeOptions));
        report.deleted++;
        this._collectModelEvents(model);
        this._collectAudit(model, options.forceDelete ? 'forceDeleted' : 'deleted', before, options.forceDelete ? null : model?._doc);
      }
      report.outbox = await this._persistOutbox(session, options);
      report.audit = await this._persistAudit(session, options);
      this.newModels.clear(); this.dirtyModels.clear(); this.deletedModels.clear();
      this.state = 'flushed';
      return report;
    } catch (error) {
      this.state = 'failed';
      throw error;
    }
  }

  async transaction(callback, options = {}) {
    if (typeof callback !== 'function') throw new TypeError('UnitOfWork.transaction(callback) expects a function.');
    if (this.session?.inTransaction) return runMongoContext({ ...(getMongoContext() || {}), unitOfWork: this, session: this.session }, () => callback(this));
    return this.client.withTransaction(async (session) => {
      this.session = session;
      session.afterCommit(async () => {
        this.state = 'committed';
        for (const cb of this.afterCommitCallbacks.splice(0)) await cb(this);
        this.afterRollbackCallbacks.length = 0;
      }, { name: 'rawmongo.unit-of-work.commit', policy: options.postCommitPolicy || this.options.postCommitPolicy || 'propagate' });
      session.afterRollback(async () => {
        this.state = 'rolledBack';
        for (const cb of this.afterRollbackCallbacks.splice(0)) await cb(this);
        this.afterCommitCallbacks.length = 0;
      }, { name: 'rawmongo.unit-of-work.rollback', policy: options.postRollbackPolicy || this.options.postRollbackPolicy || 'isolate' });
      return runMongoContext({ ...(getMongoContext() || {}), unitOfWork: this, session }, async () => {
        const result = await callback(this, session);
        await this.flush({ ...options, session });
        return result;
      });
    }, options);
  }

  async run(callback, options = {}) {
    if (options.transaction === true) return this.transaction(callback, options);
    return runMongoContext({ ...(getMongoContext() || {}), unitOfWork: this, session: this.session }, async () => {
      const result = await callback(this);
      if (options.autoFlush !== false) await this.flush(options);
      return result;
    });
  }

  _collectModelEvents(model) {
    const events = model?.releaseEvents?.() || model?.pullDomainEvents?.() || [];
    for (const event of events) this.events.push(event instanceof DomainEvent ? event : new DomainEvent(event.name || event.event, event.payload || event.data, {
      ...event,
      aggregateType: event.aggregateType || model.constructor.name,
      aggregateId: event.aggregateId ?? model._doc?._id,
    }));
  }

  _collectAudit(model, action, before, after) {
    if (!this.auditTrail) return;
    this.auditRecords.push(this.auditTrail.createRecord(
      model,
      action,
      before == null ? null : deepClone(before),
      after == null ? null : deepClone(after),
    ));
  }

  async _persistAudit(session, options) {
    if (!this.auditTrail || !this.auditRecords.length || options.audit === false) return 0;
    const records = this.auditRecords.splice(0);
    return this.auditTrail.persist(records, {
      session,
      dbName: options.auditDbName,
      collection: options.auditCollection,
    });
  }

  async _persistOutbox(session, options) {
    if (!this.events.length || options.outbox === false || this.options.outbox === false) return 0;
    const collectionName = options.outboxCollection || this.options.outboxCollection || 'rawmongo_outbox';
    const dbName = options.dbName || this.options.dbName || this.client.s?.defaultDb;
    const collection = this.client.db(dbName).collection(collectionName);
    const records = this.events.splice(0).map((event) => ({
      _id: event.id,
      event: event.name,
      version: event.version,
      aggregate_type: event.aggregateType,
      aggregate_id: event.aggregateId,
      tenant_id: event.tenantId,
      correlation_id: event.correlationId,
      causation_id: event.causationId,
      payload: deepClone(event.payload),
      metadata: { ...event.metadata },
      occurred_at: event.occurredAt,
      status: 'pending',
      attempts: 0,
      next_attempt_at: new Date(),
      created_at: new Date(),
    }));
    if (records.length === 1) await collection.insertOne(records[0], { session });
    else await collection.insertMany(records, { session, ordered: true });
    return records.length;
  }

  snapshot() {
    return Object.freeze({
      state: this.state,
      new: this.newModels.size,
      dirty: this.dirtyModels.size,
      deleted: this.deletedModels.size,
      identities: this.identityMap.size,
      pendingEvents: this.events.length,
      pendingAuditRecords: this.auditRecords.length,
      capacity: Object.freeze({ entities: this._trackedEntities.size, maxEntities: this.maxEntities, usedBytes: this.usedBytes, highWaterBytes: this.highWaterBytes, maxBytes: this.maxBytes, maxEvents: this.maxEvents }),
      checkpoints: Object.freeze(this.checkpoints.slice()),
      audit: this.auditTrail?.snapshot?.() || null,
    });
  }
}

export function currentUnitOfWork() { return getMongoContext()?.unitOfWork || null; }
export function createUnitOfWork(client, options = {}) { return new UnitOfWork(client, options); }

/** Lease-based, fenced, zero-dependency outbox worker. */
export class OutboxDispatcher {
  constructor(collection, handler, options = {}) {
    if (!collection) throw new TypeError('OutboxDispatcher requires a collection.');
    if (typeof handler !== 'function' && !(handler && typeof handler === 'object')) throw new TypeError('OutboxDispatcher requires a handler or handler registry.');
    this.collection = collection;
    this.handler = handler;
    this.options = options;
    this.owner = options.owner || `${process.pid}:${randomUUID()}`;
    this.leaseMS = Math.max(1_000, Number(options.leaseMS || 30_000));
    this.renewEveryMS = Math.max(250, Math.min(this.leaseMS - 1, Number(options.renewEveryMS || Math.floor(this.leaseMS / 3))));
    this.maxAttempts = Math.max(1, Number(options.maxAttempts || 10));
    this.maxPayloadBytes = positiveInteger(options.maxPayloadBytes, 1024 * 1024);
    this.maxConcurrency = positiveInteger(options.maxConcurrency, 8);
    this.baseDelayMS = Math.max(1, Number(options.baseDelayMS || 250));
    this.maxDelayMS = Math.max(this.baseDelayMS, Number(options.maxDelayMS || 60_000));
    this.stats = { claimed: 0, delivered: 0, retried: 0, deadLettered: 0, leaseLost: 0, renewed: 0, handlerErrors: 0 };
  }

  async claim(options = {}) {
    const now = new Date();
    const result = await this.collection.findOneAndUpdate({
      status: { $in: ['pending', 'retry'] },
      next_attempt_at: { $lte: now },
      $or: [{ lease_expires_at: { $lte: now } }, { lease_expires_at: null }, { lease_expires_at: { $exists: false } }],
    }, {
      $set: { status: 'processing', owner: this.owner, lease_expires_at: new Date(Date.now() + this.leaseMS), updated_at: now },
      $inc: { attempts: 1, fencing_token: 1 },
    }, { sort: { next_attempt_at: 1, created_at: 1 }, returnDocument: 'after', ...options });
    const record = result?.value || result || null;
    if (record) this.stats.claimed++;
    return record;
  }

  _ownershipFilter(record) {
    return { _id: record._id, owner: this.owner, status: 'processing', fencing_token: record.fencing_token };
  }

  async renew(record, options = {}) {
    const result = await this.collection.updateOne(this._ownershipFilter(record), {
      $set: { lease_expires_at: new Date(Date.now() + (options.leaseMS || this.leaseMS)), updated_at: new Date() },
    });
    const matched = Number(result?.matchedCount ?? result?.n ?? result?.modifiedCount ?? 0) > 0;
    if (!matched) { this.stats.leaseLost++; throw new OutboxLeaseLostError(record); }
    this.stats.renewed++;
    return true;
  }

  _resolveHandler(record) {
    if (typeof this.handler === 'function') return this.handler;
    const fn = this.handler?.[record.event] || this.handler?.get?.(record.event) || this.handler?.default;
    if (typeof fn !== 'function') throw new RawMongoTransactionError(`No outbox handler is registered for [${record.event}].`, { code: 'RAWMONGO_OUTBOX_HANDLER_MISSING' });
    return fn;
  }

  _assertPayload(record) {
    const bytes = estimatedBytes(record.payload);
    if (bytes > this.maxPayloadBytes) {
      throw new RawMongoTransactionError(`Outbox payload exceeds ${this.maxPayloadBytes} bytes.`, {
        code: 'RAWMONGO_OUTBOX_PAYLOAD_LIMIT',
        details: { id: record._id, event: record.event, bytes, maxPayloadBytes: this.maxPayloadBytes },
      });
    }
    return bytes;
  }

  _retryDelay(attempts) {
    const exponential = Math.min(this.maxDelayMS, this.baseDelayMS * (2 ** Math.min(20, Math.max(0, attempts - 1))));
    const jitter = Math.floor(Math.random() * Math.max(1, exponential * 0.2));
    return Math.min(this.maxDelayMS, exponential + jitter);
  }

  async workOne(options = {}) {
    const record = await this.claim(options);
    if (!record) return null;
    this._assertPayload(record);
    let leaseLost = false;
    const timer = setInterval(() => {
      void this.renew(record).catch(() => { leaseLost = true; });
    }, this.renewEveryMS);
    timer.unref?.();
    try {
      const handler = this._resolveHandler(record);
      await handler(record, { dispatcher: this, signal: options.signal, fencingToken: record.fencing_token });
      if (leaseLost) throw new OutboxLeaseLostError(record);
      const result = await this.collection.updateOne(this._ownershipFilter(record), {
        $set: { status: 'delivered', delivered_at: new Date(), updated_at: new Date() },
        $unset: { owner: '', lease_expires_at: '', error: '' },
      });
      const matched = Number(result?.matchedCount ?? result?.n ?? result?.modifiedCount ?? 0) > 0;
      if (!matched) { this.stats.leaseLost++; throw new OutboxLeaseLostError(record); }
      this.stats.delivered++;
      return { ok: true, id: record._id, fencingToken: record.fencing_token };
    } catch (error) {
      this.stats.handlerErrors++;
      if (error instanceof OutboxLeaseLostError) throw error;
      const attempts = Number(record.attempts || 1);
      const dead = attempts >= this.maxAttempts;
      const delay = this._retryDelay(attempts);
      const result = await this.collection.updateOne(this._ownershipFilter(record), {
        $set: {
          status: dead ? 'dead-letter' : 'retry',
          next_attempt_at: new Date(Date.now() + delay),
          updated_at: new Date(),
          error: { name: error?.name, message: error?.message || String(error), code: error?.code || null },
        },
        $unset: { owner: '', lease_expires_at: '' },
      });
      const matched = Number(result?.matchedCount ?? result?.n ?? result?.modifiedCount ?? 0) > 0;
      if (!matched) { this.stats.leaseLost++; throw new OutboxLeaseLostError(record, { cause: error?.message }); }
      if (dead) this.stats.deadLettered++; else this.stats.retried++;
      return { ok: false, id: record._id, deadLettered: dead, retryAt: dead ? null : new Date(Date.now() + delay), error };
    } finally {
      clearInterval(timer);
    }
  }

  async run(options = {}) {
    const signal = options.signal;
    const concurrency = Math.max(1, Math.min(this.maxConcurrency, Number(options.concurrency || this.maxConcurrency)));
    const maxItems = Math.max(1, Number(options.maxItems || Number.MAX_SAFE_INTEGER));
    let processed = 0;
    let admitted = 0;
    const results = [];
    const takeSlot = () => {
      if (admitted >= maxItems) return false;
      admitted++;
      return true;
    };
    const worker = async () => {
      while (!signal?.aborted && takeSlot()) {
        const result = await this.workOne(options);
        if (!result) return;
        processed++;
        results.push(result);
      }
    };
    await Promise.all(Array.from({ length: concurrency }, () => worker()));
    return Object.freeze({ processed, results: Object.freeze(results), stats: this.snapshot() });
  }

  snapshot() {
    return Object.freeze({ owner: this.owner, leaseMS: this.leaseMS, renewEveryMS: this.renewEveryMS, maxAttempts: this.maxAttempts, maxPayloadBytes: this.maxPayloadBytes, maxConcurrency: this.maxConcurrency, stats: Object.freeze({ ...this.stats }) });
  }
}
