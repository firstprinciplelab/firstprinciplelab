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
