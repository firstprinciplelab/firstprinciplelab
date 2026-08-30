'use strict';

import WorkflowRepository from './WorkflowRepository.js';
import { clone } from '../Support/canonical.js';
import {
  WorkflowConflictError,
  WorkflowConfigurationError,
  WorkflowNotFoundError,
  WorkflowPersistenceError,
} from '../Errors/WorkflowErrors.js';

const DEFAULT_COLLECTIONS = Object.freeze({
  definitions: 'workflow_definitions',
  instances: 'workflow_instances',
  transitions: 'workflow_transitions',
  tasks: 'workflow_tasks',
  reviews: 'workflow_reviews',
  decisions: 'workflow_decisions',
  approvals: 'workflow_approvals',
  audit: 'workflow_audit',
  outbox: 'workflow_outbox',
  projections: 'workflow_public_projections',
  idempotency: 'workflow_idempotency',
});

export class RawMongoWorkflowRepository extends WorkflowRepository {
  constructor(database, options = {}) {
    super();
    if (!database) {
      throw new WorkflowConfigurationError(
        'RawMongoWorkflowRepository requires the First Principle Lab database connection.',
        { code: 'WORKFLOW_RAWMONGO_DATABASE_REQUIRED' },
      );
    }
    this.name = 'rawmongo';
    this.database = database;
    this.collections = Object.freeze({
      ...DEFAULT_COLLECTIONS,
      ...(options.collections || {}),
    });
    this.requireTransactions = options.requireTransactions !== false;
    this.session = options.session || null;
  }

  async withTransaction(operation) {
    if (typeof operation !== 'function') throw new TypeError('Workflow transaction requires an operation.');

    if (this.session) return await operation(this);

    if (typeof this.database.withTransaction === 'function') {
      return await this.database.withTransaction(async (session) => (
        await operation(this._bound(session))
      ));
    }

    if (typeof this.database.startSession === 'function') {
      const session = await this.database.startSession();
      try {
        if (typeof session.withTransaction === 'function') {
          let result;
          await session.withTransaction(async () => {
            result = await operation(this._bound(session));
          });
          return result;
        }
        if (this.requireTransactions) {
          throw new WorkflowPersistenceError(
            'The RawMongo session does not expose withTransaction().',
            { code: 'WORKFLOW_RAWMONGO_TRANSACTIONS_UNAVAILABLE' },
          );
        }
        return await operation(this._bound(session));
      } finally {
        await session.endSession?.();
      }
    }

    if (this.requireTransactions) {
      throw new WorkflowPersistenceError(
        'RawMongo transactions are required for workflow mutations.',
        { code: 'WORKFLOW_RAWMONGO_TRANSACTIONS_UNAVAILABLE' },
      );
    }

    return await operation(this);
  }

  async saveDefinition(definition) {
    const value = plain(definition);
    const collection = this._collection('definitions');
    const key = { id: value.id, version: value.version };
    const existing = await collection.findOne(key, this._options());
    if (existing && existing.fingerprint !== value.fingerprint) {
      throw new WorkflowConflictError(
        `Workflow definition '${value.id}@${value.version}' has a different stored fingerprint.`,
        { code: 'WORKFLOW_DEFINITION_FINGERPRINT_CONFLICT' },
      );
    }
    if (!existing) await collection.insertOne(value, this._options());
    return value;
  }

  async createInstance(instance) {
    const value = plain(instance);
    try {
      await this._collection('instances').insertOne(value, this._options());
      return value;
    } catch (error) {
      if (duplicate(error)) {
        throw new WorkflowConflictError(
          `Workflow instance '${value.id}' already exists.`,
          { code: 'WORKFLOW_INSTANCE_ALREADY_EXISTS', cause: error },
        );
      }
      throw wrap(error, 'Failed to create workflow instance.');
    }
  }

  async getInstance(id) {
    const value = await this._collection('instances').findOne(
      { id: String(id) },
      this._options(),
    );
    return value ? clean(value) : null;
  }

  async findInstanceBySubject(subjectType, subjectId) {
    const value = await this._collection('instances').findOne(
      { subjectType: String(subjectType), subjectId: String(subjectId) },
      this._options(),
    );
    return value ? clean(value) : null;
  }

  async compareAndSetInstance(id, expectedVersion, next) {
    const value = plain(next);
    const collection = this._collection('instances');
    const result = await collection.findOneAndUpdate(
      { id: String(id), version: Number(expectedVersion) },
      { $set: value },
      { ...this._options(), returnDocument: 'after' },
    );
    const updated = result?.value || result;
    if (updated && (updated.id || updated._id)) return clean(updated);

    const current = await this.getInstance(id);
    if (!current) throw new WorkflowNotFoundError(`Workflow instance '${id}' was not found.`);
    throw new WorkflowConflictError(
      `Workflow instance '${id}' changed before the transition committed.`,
      { details: { expectedVersion, actualVersion: current.version } },
    );
  }

  appendTransition(value) { return this._append('transitions', value); }
  appendTask(value) { return this._append('tasks', value); }
  appendReview(value) { return this._append('reviews', value); }
  appendDecision(value) { return this._append('decisions', value); }
  appendApproval(value) { return this._append('approvals', value); }
  appendAudit(value) { return this._append('audit', value); }
  appendOutbox(value) { return this._append('outbox', value); }

  async claimOutbox(options = {}) {
    const owner = String(options.owner || '').trim();
    if (!owner) throw new WorkflowPersistenceError('Workflow outbox claim requires an owner.');
    const limit = Math.max(1, Math.min(10_000, Number(options.limit) || 50));
    const now = String(options.now || new Date().toISOString());
    const leaseExpiresAt = new Date(Date.parse(now) + Math.max(1_000, Number(options.leaseMs) || 30_000)).toISOString();
    const claimed = [];
    for (let index = 0; index < limit; index++) {
      const result = await this._collection('outbox').findOneAndUpdate(
        {
          $and: [
            { $or: [
              { status: { $in: ['pending', 'retry'] } },
              { status: 'processing', leaseExpiresAt: { $lte: now } },
            ] },
            { $or: [
              { nextAttemptAt: { $exists: false } },
              { nextAttemptAt: null },
              { nextAttemptAt: { $lte: now } },
            ] },
          ],
        },
        {
          $set: { status: 'processing', owner, claimedAt: now, leaseExpiresAt, updatedAt: now },
          $inc: { fence: 1 },
        },
        { ...this._options(), returnDocument: 'after', sort: { nextAttemptAt: 1, createdAt: 1 } },
      );
      const document = result?.value || result;
      if (!document || (!document.id && !document._id)) break;
      claimed.push(clean(document));
    }
    return claimed;
  }

  async renewOutboxLease(id, options = {}) {
    const now = String(options.now || new Date().toISOString());
    return this._updateOutboxLease(id, options, {
      $set: { leaseExpiresAt: new Date(Date.parse(now) + Math.max(1_000, Number(options.leaseMs) || 30_000)).toISOString(), updatedAt: now },
    });
  }

  async completeOutbox(id, options = {}) {
    const deliveredAt = String(options.deliveredAt || new Date().toISOString());
    return this._updateOutboxLease(id, options, {
      $set: { status: 'delivered', deliveredAt, deliveryResult: plain(options.result || null), updatedAt: deliveredAt, owner: null, leaseExpiresAt: null },
    });
  }

  async retryOutbox(id, options = {}) {
    const updatedAt = String(options.updatedAt || new Date().toISOString());
    return this._updateOutboxLease(id, options, {
      $set: {
        status: 'retry', attempts: Math.max(0, Number(options.attempts) || 0),
        nextAttemptAt: options.nextAttemptAt, lastError: plain(options.error || null),
        updatedAt, owner: null, leaseExpiresAt: null,
      },
    });
  }

  async deadLetterOutbox(id, options = {}) {
    const deadLetteredAt = String(options.deadLetteredAt || new Date().toISOString());
    return this._updateOutboxLease(id, options, {
      $set: {
        status: 'dead-letter', attempts: Math.max(0, Number(options.attempts) || 0),
        lastError: plain(options.error || null), deadLetteredAt, updatedAt: deadLetteredAt,
        owner: null, leaseExpiresAt: null,
      },
    });
  }

  async getOutbox(id) {
    const value = await this._collection('outbox').findOne({ id: String(id) }, this._options());
    return value ? clean(value) : null;
  }

  async listOutbox(query = {}) {
    const filter = {};
    const statuses = normalizeStatuses(query.status, query.statuses);
    if (statuses.length === 1) filter.status = statuses[0];
    else if (statuses.length > 1) filter.status = { $in: statuses };
    if (query.before || query.after) {
      filter.updatedAt = {};
      if (query.before) filter.updatedAt.$lt = String(query.before);
      if (query.after) filter.updatedAt.$gt = String(query.after);
    }
    if (query.leaseExpired === true) {
      filter.status = 'processing';
      filter.leaseExpiresAt = { $lte: String(query.now || new Date().toISOString()) };
    }
    const cursor = this._collection('outbox').find(filter, this._options()).sort({ createdAt: query.newest === true ? -1 : 1 });
    const limited = typeof cursor.limit === 'function' ? cursor.limit(Math.max(1, Math.min(10_000, Number(query.limit) || 100))) : cursor;
    return (await limited.toArray()).map(clean);
  }

  async replayOutbox(id, options = {}) {
    const replayedAt = String(options.replayedAt || new Date().toISOString());
    const filter = { id: String(id), status: 'dead-letter' };
    if (options.expectedUpdatedAt) filter.updatedAt = String(options.expectedUpdatedAt);
    const existing = await this._collection('outbox').findOne(filter, this._options());
    if (!existing) {
      const current = await this.getOutbox(id);
      if (!current) throw new WorkflowNotFoundError(`Workflow outbox record '${id}' was not found.`);
      throw new WorkflowConflictError('The workflow outbox record is not replayable or changed before replay.', { code: 'WORKFLOW_OUTBOX_REPLAY_CONFLICT' });
    }
    const result = await this._collection('outbox').findOneAndUpdate(
      filter,
      {
        $set: {
          status: 'retry', attempts: 0, nextAttemptAt: replayedAt,
          owner: null, leaseExpiresAt: null, claimedAt: null,
          replayedAt, replayedBy: String(options.actorId || ''),
          replayReason: String(options.reason || '').slice(0, 4_096),
          previousDeadLetter: plain({ at: existing.deadLetteredAt || existing.updatedAt || null, error: existing.lastError || null, attempts: existing.attempts || 0 }),
          deadLetteredAt: null, updatedAt: replayedAt,
        },
        $inc: { replayCount: 1 },
      },
      { ...this._options(), returnDocument: 'after' },
    );
    const document = result?.value || result;
    if (!document || (!document.id && !document._id)) throw new WorkflowConflictError('The workflow outbox record changed during replay.', { code: 'WORKFLOW_OUTBOX_REPLAY_CONFLICT' });
    return clean(document);
  }

  async purgeOutbox(options = {}) {
    const status = String(options.status || '').trim();
    const before = String(options.before || '');
    const limit = Math.max(1, Math.min(100_000, Number(options.limit) || 1_000));
    const timestampField = status === 'delivered' ? 'deliveredAt' : status === 'dead-letter' ? 'deadLetteredAt' : 'updatedAt';
    const filter = compact({ status });
    if (before) filter[timestampField] = { $lt: before };
    const cursor = this._collection('outbox').find(filter, this._options()).sort({ [timestampField]: 1 }).limit(limit);
    const records = await cursor.toArray();
    const ids = records.map((entry) => entry.id).filter(Boolean);
    if (options.dryRun === true || !ids.length) return { matched: ids.length, deleted: 0, dryRun: options.dryRun === true };
    const result = await this._collection('outbox').deleteMany({ id: { $in: ids } }, this._options());
    return { matched: ids.length, deleted: Number(result?.deletedCount || 0), dryRun: false };
  }

  async outboxDiagnostics(options = {}) {
    const statuses = ['pending', 'processing', 'retry', 'delivered', 'dead-letter'];
    const now = String(options.now || new Date().toISOString());
    const collection = this._collection('outbox');
    const [counts, due, expiredLeases, oldestPending, oldestDead] = await Promise.all([
      Promise.all(statuses.map((status) => collection.countDocuments({ status }, this._options()))),
      collection.countDocuments({ status: { $in: ['pending', 'retry'] }, $or: [{ nextAttemptAt: { $exists: false } }, { nextAttemptAt: null }, { nextAttemptAt: { $lte: now } }] }, this._options()),
      collection.countDocuments({ status: 'processing', leaseExpiresAt: { $lte: now } }, this._options()),
      collection.find({ status: { $in: ['pending', 'retry'] } }, this._options()).sort({ createdAt: 1 }).limit(1).toArray(),
      collection.find({ status: 'dead-letter' }, this._options()).sort({ deadLetteredAt: 1, createdAt: 1 }).limit(1).toArray(),
    ]);
    const oldestPendingAt = oldestPending[0]?.createdAt || oldestPending[0]?.updatedAt || null;
    const oldestDeadLetterAt = oldestDead[0]?.deadLetteredAt || oldestDead[0]?.createdAt || null;
    const nowMs = Date.parse(now);
    return {
      driver: this.name,
      total: counts.reduce((sum, value) => sum + Number(value || 0), 0),
      states: Object.fromEntries(statuses.map((status, index) => [status, Number(counts[index] || 0)])),
      due: Number(due || 0),
      expiredLeases: Number(expiredLeases || 0),
      oldestPendingAt,
      oldestPendingAgeMs: oldestPendingAt ? Math.max(0, nowMs - Date.parse(oldestPendingAt)) : 0,
      oldestDeadLetterAt,
      oldestDeadLetterAgeMs: oldestDeadLetterAt ? Math.max(0, nowMs - Date.parse(oldestDeadLetterAt)) : 0,
    };
  }

  async completeOpenTasks(instanceId, completedAt, completedBy) {
    const result = await this._collection('tasks').updateMany(
      { instanceId: String(instanceId), status: 'open' },
      {
        $set: {
          status: 'completed',
          completedAt,
          completedBy,
          updatedAt: completedAt,
        },
      },
      this._options(),
    );
    return Number(result?.modifiedCount ?? result?.nModified ?? 0);
  }

  async saveProjection(value) {
    const entry = plain(value);
    await this._collection('projections').updateOne(
      { id: entry.id },
      { $set: entry },
      { ...this._options(), upsert: true },
    );
    return entry;
  }

  async getProjection(id) {
    const value = await this._collection('projections').findOne(
      { id: String(id) },
      this._options(),
    );
    return value ? clean(value) : null;
  }

  async getIdempotency(instanceId, key) {
    const value = await this._collection('idempotency').findOne(
      { instanceId: String(instanceId), idempotencyKey: String(key) },
      this._options(),
    );
    return value ? clean(value) : null;
  }

  async saveIdempotency(entry) {
    try {
      return await this._append('idempotency', entry);
    } catch (error) {
      if (!duplicate(error)) throw error;
      const existing = await this.getIdempotency(entry.instanceId, entry.idempotencyKey);
      if (existing) return existing;
      throw error;
    }
  }

  async snapshot(instanceId) {
    const instance = await this.getInstance(instanceId);
    if (!instance) throw new WorkflowNotFoundError(`Workflow instance '${instanceId}' was not found.`);
    const [transitions, tasks, reviews, decisions, approvals, audit, outbox, projections] =
      await Promise.all([
        this._findMany('transitions', { instanceId }, { sequence: 1 }),
        this._findMany('tasks', { instanceId }, { createdAt: 1 }),
        this._findMany('reviews', { instanceId }, { createdAt: 1 }),
        this._findMany('decisions', { instanceId }, { createdAt: 1 }),
        this._findMany('approvals', { instanceId }, { createdAt: 1 }),
        this._findMany('audit', { instanceId }, { sequence: 1 }),
        this._findMany('outbox', { instanceId }, { createdAt: 1 }),
        this._findMany('projections', { workflowInstanceId: instanceId }, { publishedAt: 1 }),
      ]);

    return { instance, transitions, tasks, reviews, decisions, approvals, audit, outbox, projections };
  }

  async listInstances(query = {}) {
    return await this._findMany('instances', compact(query), { updatedAt: -1 });
  }

  async listTasks(query = {}) {
    const filter = compact({
      status: query.status,
      instanceId: query.instanceId,
      organizationId: query.organizationId,
    });
    const actor = query.actor || null;
    if (actor) {
      filter.$or = [
        { assigneeId: actor.id },
        { assigneeId: null, role: { $in: [...actor.roles] } },
      ];
    }
    return await this._findMany('tasks', filter, { createdAt: 1 });
  }

  async _updateOutboxLease(id, options, update) {
    const result = await this._collection('outbox').findOneAndUpdate(
      { id: String(id), status: 'processing', owner: String(options.owner || ''), fence: Number(options.fence) },
      update,
      { ...this._options(), returnDocument: 'after' },
    );
    const document = result?.value || result;
    if (document && (document.id || document._id)) return clean(document);
    throw new WorkflowConflictError('The workflow outbox lease is no longer owned by this worker.', { code: 'WORKFLOW_OUTBOX_LEASE_LOST', details: { id, owner: options.owner, fence: options.fence } });
  }

  async _append(table, input) {
    const value = plain(input);
    try {
      await this._collection(table).insertOne(value, this._options());
      return value;
    } catch (error) {
      if (duplicate(error)) {
        throw new WorkflowConflictError(
          `Workflow ${table} record '${value.id || value.idempotencyKey}' already exists.`,
          { code: 'WORKFLOW_APPEND_DUPLICATE', cause: error },
        );
      }
      throw wrap(error, `Failed to append workflow ${table} record.`);
    }
  }

  async _findMany(table, filter, sort) {
    const cursor = this._collection(table).find(filter, this._options());
    const sorted = typeof cursor?.sort === 'function' ? cursor.sort(sort) : cursor;
    const values = typeof sorted?.toArray === 'function' ? await sorted.toArray() : await sorted;
    return (values || []).map(clean);
  }

  _collection(key) {
    const name = this.collections[key];
    const database = this.database?.db || this.database;
    const collection =
      database?.collection?.(name)
      || this.database?.getCollection?.(name)
      || this.database?.table?.(name);
    if (!collection) {
      throw new WorkflowPersistenceError(
        `RawMongo collection '${name}' could not be resolved.`,
        { code: 'WORKFLOW_RAWMONGO_COLLECTION_UNAVAILABLE', details: { name } },
      );
    }
    return collection;
  }

  _options(extra = {}) {
    return this.session ? { ...extra, session: this.session } : extra;
  }

  _bound(session) {
    return new RawMongoWorkflowRepository(this.database, {
      collections: this.collections,
      requireTransactions: this.requireTransactions,
      session,
    });
  }
}


function normalizeStatuses(status, statuses) {
  return [...new Set((Array.isArray(statuses) ? statuses : status ? [status] : []).map((value) => String(value)))];
}

function plain(value) {
  return clone(value?.toJSON?.() || value);
}

function clean(value) {
  const result = clone(value);
  delete result._id;
  return result;
}

function compact(input) {
  return Object.fromEntries(
    Object.entries(input || {}).filter(([, value]) => value !== undefined && value !== null),
  );
}

function duplicate(error) {
  return Number(error?.code) === 11000 || /duplicate key/i.test(String(error?.message || ''));
}

function wrap(error, message) {
  return error instanceof WorkflowPersistenceError
    ? error
    : new WorkflowPersistenceError(message, { cause: error });
}

export default RawMongoWorkflowRepository;
