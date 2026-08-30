'use strict';

import WorkflowRepository from './WorkflowRepository.js';
import { clone } from '../Support/canonical.js';
import {
  WorkflowConflictError,
  WorkflowNotFoundError,
  WorkflowPersistenceError,
} from '../Errors/WorkflowErrors.js';

const TABLES = Object.freeze([
  'definitions',
  'instances',
  'transitions',
  'tasks',
  'reviews',
  'decisions',
  'approvals',
  'audit',
  'outbox',
  'projections',
  'idempotency',
]);

export class MemoryWorkflowRepository extends WorkflowRepository {
  constructor(options = {}) {
    super();
    this.name = 'memory';
    this.clock = options.clock || (() => new Date());
    this._maps = Object.fromEntries(TABLES.map((name) => [name, new Map()]));
    this._transactionTail = Promise.resolve();
  }

  async withTransaction(operation) {
    if (typeof operation !== 'function') {
      throw new TypeError('MemoryWorkflowRepository.withTransaction() requires an operation.');
    }

    const predecessor = this._transactionTail;
    let release;
    this._transactionTail = new Promise((resolve) => { release = resolve; });
    await predecessor;

    const before = this._cloneMaps();
    try {
      return await operation(this);
    } catch (error) {
      this._maps = before;
      throw error;
    } finally {
      release();
    }
  }

  async saveDefinition(definition) {
    const value = definition?.toJSON?.() || definition;
    const key = `${value.id}@${value.version}`;
    const existing = this._maps.definitions.get(key);
    if (existing && existing.fingerprint !== value.fingerprint) {
      throw new WorkflowPersistenceError(
        `Workflow definition '${key}' already exists with a different fingerprint.`,
        { code: 'WORKFLOW_DEFINITION_FINGERPRINT_CONFLICT' },
      );
    }
    this._maps.definitions.set(key, clone(value));
    return clone(value);
  }

  async createInstance(instance) {
    const value = plain(instance);
    if (this._maps.instances.has(value.id)) {
      throw new WorkflowConflictError(
        `Workflow instance '${value.id}' already exists.`,
        { code: 'WORKFLOW_INSTANCE_ALREADY_EXISTS' },
      );
    }
    this._maps.instances.set(value.id, clone(value));
    return clone(value);
  }

  async getInstance(id) {
    const value = this._maps.instances.get(String(id));
    return value ? clone(value) : null;
  }

  async requireInstance(id) {
    const value = await this.getInstance(id);
    if (!value) throw new WorkflowNotFoundError(`Workflow instance '${id}' was not found.`);
    return value;
  }

  async findInstanceBySubject(subjectType, subjectId) {
    for (const value of this._maps.instances.values()) {
      if (
        value.subjectType === String(subjectType)
        && value.subjectId === String(subjectId)
      ) return clone(value);
    }
    return null;
  }

  async compareAndSetInstance(id, expectedVersion, next) {
    const key = String(id);
    const existing = this._maps.instances.get(key);
    if (!existing) throw new WorkflowNotFoundError(`Workflow instance '${id}' was not found.`);
    if (Number(existing.version) !== Number(expectedVersion)) {
      throw new WorkflowConflictError(
        `Workflow instance '${id}' changed from version ${expectedVersion} to ${existing.version}.`,
        { details: { expectedVersion, actualVersion: existing.version } },
      );
    }
    const value = plain(next);
    this._maps.instances.set(key, clone(value));
    return clone(value);
  }

  async appendTransition(value) {
    return this._insert('transitions', value);
  }

  async appendTask(value) {
    return this._insert('tasks', value);
  }

  async completeOpenTasks(instanceId, completedAt, completedBy) {
    let count = 0;
    for (const [id, task] of this._maps.tasks) {
      if (task.instanceId !== String(instanceId) || task.status !== 'open') continue;
      this._maps.tasks.set(id, {
        ...task,
        status: 'completed',
        completedAt,
        completedBy,
        updatedAt: completedAt,
      });
      count++;
    }
    return count;
  }

  async appendReview(value) {
    return this._insert('reviews', value);
  }

  async appendDecision(value) {
    return this._insert('decisions', value);
  }

  async appendApproval(value) {
    return this._insert('approvals', value);
  }

  async appendAudit(value) {
    return this._insert('audit', value);
  }

  async appendOutbox(value) {
    return this._insert('outbox', value);
  }

  async claimOutbox(options = {}) {
    const owner = String(options.owner || '').trim();
    if (!owner) throw new WorkflowPersistenceError('Workflow outbox claim requires an owner.');
    const limit = Math.max(1, Math.min(10_000, Number(options.limit) || 50));
    const now = String(options.now || new Date().toISOString());
    const leaseExpiresAt = new Date(Date.parse(now) + Math.max(1_000, Number(options.leaseMs) || 30_000)).toISOString();
    return this.withTransaction(async () => {
      const eligible = [...this._maps.outbox.values()]
        .filter((entry) => outboxEligible(entry, now))
        .sort((left, right) => String(left.nextAttemptAt || left.createdAt).localeCompare(String(right.nextAttemptAt || right.createdAt)))
        .slice(0, limit);
      return eligible.map((entry) => {
        const next = {
          ...entry,
          status: 'processing',
          owner,
          fence: Math.max(0, Number(entry.fence) || 0) + 1,
          claimedAt: now,
          leaseExpiresAt,
          updatedAt: now,
        };
        this._maps.outbox.set(entry.id, next);
        return clone(next);
      });
    });
  }

  async renewOutboxLease(id, options = {}) {
    return this.withTransaction(async () => {
      const current = this._requireOutboxLease(id, options);
      const now = String(options.now || new Date().toISOString());
      const next = { ...current, leaseExpiresAt: new Date(Date.parse(now) + Math.max(1_000, Number(options.leaseMs) || 30_000)).toISOString(), updatedAt: now };
      this._maps.outbox.set(current.id, next);
      return clone(next);
    });
  }

  async completeOutbox(id, options = {}) {
    return this.withTransaction(async () => {
      const current = this._requireOutboxLease(id, options);
      const deliveredAt = String(options.deliveredAt || new Date().toISOString());
      const next = {
        ...current, status: 'delivered', deliveredAt, deliveryResult: clone(options.result || null),
        updatedAt: deliveredAt, owner: null, leaseExpiresAt: null,
      };
      this._maps.outbox.set(current.id, next);
      return clone(next);
    });
  }

  async retryOutbox(id, options = {}) {
    return this.withTransaction(async () => {
      const current = this._requireOutboxLease(id, options);
      const updatedAt = String(options.updatedAt || new Date().toISOString());
      const next = {
        ...current, status: 'retry', attempts: Math.max(0, Number(options.attempts) || 0),
        nextAttemptAt: options.nextAttemptAt, lastError: clone(options.error || null), updatedAt,
        owner: null, leaseExpiresAt: null,
      };
      this._maps.outbox.set(current.id, next);
      return clone(next);
    });
  }

  async deadLetterOutbox(id, options = {}) {
    return this.withTransaction(async () => {
      const current = this._requireOutboxLease(id, options);
      const deadLetteredAt = String(options.deadLetteredAt || new Date().toISOString());
      const next = {
        ...current, status: 'dead-letter', attempts: Math.max(0, Number(options.attempts) || 0),
        lastError: clone(options.error || null), deadLetteredAt, updatedAt: deadLetteredAt,
        owner: null, leaseExpiresAt: null,
      };
      this._maps.outbox.set(current.id, next);
      return clone(next);
    });
  }

  async getOutbox(id) {
    const value = this._maps.outbox.get(String(id));
    return value ? clone(value) : null;
  }

  async listOutbox(query = {}) {
    const limit = Math.max(1, Math.min(10_000, Number(query.limit) || 100));
    const statuses = normalizeStatuses(query.status, query.statuses);
    const now = Date.parse(String(query.now || new Date().toISOString()));
    return [...this._maps.outbox.values()]
      .filter((entry) => {
        if (statuses.length && !statuses.includes(String(entry.status))) return false;
        if (query.before && recordTimestamp(entry) >= Date.parse(String(query.before))) return false;
        if (query.after && recordTimestamp(entry) <= Date.parse(String(query.after))) return false;
        if (query.leaseExpired === true && !(entry.status === 'processing' && Date.parse(entry.leaseExpiresAt || 0) <= now)) return false;
        return true;
      })
      .sort((left, right) => query.newest === true
        ? recordTimestamp(right) - recordTimestamp(left)
        : recordTimestamp(left) - recordTimestamp(right))
      .slice(0, limit)
      .map(clone);
  }

  async replayOutbox(id, options = {}) {
    return this.withTransaction(async () => {
      const current = this._maps.outbox.get(String(id));
      if (!current) throw new WorkflowNotFoundError(`Workflow outbox record '${id}' was not found.`);
      if (current.status !== 'dead-letter') {
        throw new WorkflowConflictError('Only dead-letter workflow outbox records may be replayed.', { code: 'WORKFLOW_OUTBOX_REPLAY_STATUS_INVALID' });
      }
      if (options.expectedUpdatedAt && String(current.updatedAt || '') !== String(options.expectedUpdatedAt)) {
        throw new WorkflowConflictError('The workflow outbox record changed before replay.', { code: 'WORKFLOW_OUTBOX_REPLAY_STALE' });
      }
      const replayedAt = String(options.replayedAt || new Date().toISOString());
      const next = {
        ...current,
        status: 'retry',
        attempts: 0,
        nextAttemptAt: replayedAt,
        owner: null,
        leaseExpiresAt: null,
        claimedAt: null,
        replayCount: Math.max(0, Number(current.replayCount) || 0) + 1,
        replayedAt,
        replayedBy: String(options.actorId || ''),
        replayReason: String(options.reason || '').slice(0, 4_096),
        previousDeadLetter: clone({ at: current.deadLetteredAt || current.updatedAt || null, error: current.lastError || null, attempts: current.attempts || 0 }),
        deadLetteredAt: null,
        updatedAt: replayedAt,
      };
      this._maps.outbox.set(current.id, next);
      return clone(next);
    });
  }

  async purgeOutbox(options = {}) {
    const status = String(options.status || '').trim();
    const before = Date.parse(String(options.before || ''));
    const limit = Math.max(1, Math.min(100_000, Number(options.limit) || 1_000));
    const matches = [...this._maps.outbox.values()]
      .filter((entry) => (!status || entry.status === status) && Number.isFinite(before) && recordTimestamp(entry) < before)
      .sort((left, right) => recordTimestamp(left) - recordTimestamp(right))
      .slice(0, limit);
    if (options.dryRun !== true) for (const entry of matches) this._maps.outbox.delete(entry.id);
    return { matched: matches.length, deleted: options.dryRun === true ? 0 : matches.length, dryRun: options.dryRun === true };
  }

  async outboxDiagnostics(options = {}) {
    const states = {};
    const values = [...this._maps.outbox.values()];
    for (const entry of values) states[entry.status] = (states[entry.status] || 0) + 1;
    const now = Date.parse(String(options.now || new Date().toISOString()));
    const pending = values.filter((entry) => ['pending', 'retry'].includes(entry.status));
    const dead = values.filter((entry) => entry.status === 'dead-letter');
    const due = pending.filter((entry) => !entry.nextAttemptAt || Date.parse(entry.nextAttemptAt) <= now).length;
    const expiredLeases = values.filter((entry) => entry.status === 'processing' && Date.parse(entry.leaseExpiresAt || 0) <= now).length;
    const oldestPendingAt = oldestTimestamp(pending);
    const oldestDeadLetterAt = oldestTimestamp(dead);
    return {
      driver: this.name,
      total: values.length,
      states,
      due,
      expiredLeases,
      oldestPendingAt,
      oldestPendingAgeMs: oldestPendingAt ? Math.max(0, now - Date.parse(oldestPendingAt)) : 0,
      oldestDeadLetterAt,
      oldestDeadLetterAgeMs: oldestDeadLetterAt ? Math.max(0, now - Date.parse(oldestDeadLetterAt)) : 0,
    };
  }

  async saveProjection(value) {
    return this._insert('projections', value, value.id, { replace: true });
  }

  async getProjection(id) {
    const value = this._maps.projections.get(String(id));
    return value ? clone(value) : null;
  }

  async getIdempotency(instanceId, key) {
    const value = this._maps.idempotency.get(`${instanceId}:${key}`);
    return value ? clone(value) : null;
  }

  async saveIdempotency(entry) {
    return this._insert(
      'idempotency',
      entry,
      `${entry.instanceId}:${entry.idempotencyKey}`,
      { replace: false },
    );
  }

  async snapshot(instanceId) {
    const instance = await this.requireInstance(instanceId);
    return {
      instance,
      transitions: this._forInstance('transitions', instanceId, 'sequence'),
      tasks: this._forInstance('tasks', instanceId, 'createdAt'),
      reviews: this._forInstance('reviews', instanceId, 'createdAt'),
      decisions: this._forInstance('decisions', instanceId, 'createdAt'),
      approvals: this._forInstance('approvals', instanceId, 'createdAt'),
      audit: this._forInstance('audit', instanceId, 'sequence'),
      outbox: this._forInstance('outbox', instanceId, 'createdAt'),
      projections: [...this._maps.projections.values()]
        .filter((entry) => entry.workflowInstanceId === String(instanceId))
        .map(clone),
    };
  }

  async listInstances(query = {}) {
    return [...this._maps.instances.values()]
      .filter((entry) => match(entry, query))
      .sort((left, right) => String(right.updatedAt).localeCompare(String(left.updatedAt)))
      .map(clone);
  }

  async listTasks(query = {}) {
    const actor = query.actor || null;
    return [...this._maps.tasks.values()]
      .filter((entry) => {
        if (query.status && entry.status !== query.status) return false;
        if (query.instanceId && entry.instanceId !== String(query.instanceId)) return false;
        if (query.organizationId && entry.organizationId !== query.organizationId) return false;
        if (!actor) return true;
        if (entry.assigneeId && entry.assigneeId === actor.id) return true;
        return !entry.assigneeId && actor.hasRole?.(entry.role);
      })
      .sort((left, right) => String(left.createdAt).localeCompare(String(right.createdAt)))
      .map(clone);
  }

  async unsafeReplaceInstance(value) {
    const input = plain(value);
    this._maps.instances.set(input.id, clone(input));
    return clone(input);
  }

  snapshotAll() {
    return Object.freeze(Object.fromEntries(
      TABLES.map((name) => [name, [...this._maps[name].values()].map(clone)]),
    ));
  }

  _requireOutboxLease(id, options = {}) {
    const current = this._maps.outbox.get(String(id));
    if (!current) throw new WorkflowNotFoundError(`Workflow outbox record '${id}' was not found.`);
    if (current.status !== 'processing' || current.owner !== String(options.owner || '') || Number(current.fence) !== Number(options.fence)) {
      throw new WorkflowConflictError('The workflow outbox lease is no longer owned by this worker.', { code: 'WORKFLOW_OUTBOX_LEASE_LOST', details: { id, owner: options.owner, fence: options.fence } });
    }
    return current;
  }

  _insert(table, input, suppliedKey = null, options = {}) {
    const value = plain(input);
    const key = String(suppliedKey || value.id || '');
    if (!key) throw new WorkflowPersistenceError(`Workflow ${table} record requires an id.`);
    if (this._maps[table].has(key) && options.replace !== true) {
      throw new WorkflowConflictError(
        `Workflow ${table} record '${key}' already exists.`,
        { code: 'WORKFLOW_APPEND_DUPLICATE' },
      );
    }
    this._maps[table].set(key, clone(value));
    return clone(value);
  }

  _forInstance(table, instanceId, orderKey) {
    return [...this._maps[table].values()]
      .filter((entry) => entry.instanceId === String(instanceId))
      .sort((left, right) => compare(left?.[orderKey], right?.[orderKey]))
      .map(clone);
  }

  _cloneMaps() {
    return Object.fromEntries(TABLES.map((name) => [
      name,
      new Map([...this._maps[name]].map(([key, value]) => [key, clone(value)])),
    ]));
  }
}

function plain(value) {
  return clone(value?.toJSON?.() || value);
}

function compare(left, right) {
  if (typeof left === 'number' && typeof right === 'number') return left - right;
  return String(left ?? '').localeCompare(String(right ?? ''));
}

function match(entry, query) {
  for (const [key, expected] of Object.entries(query || {})) {
    if (expected == null || key === 'actor') continue;
    if (entry[key] !== expected) return false;
  }
  return true;
}

function normalizeStatuses(status, statuses) {
  return [...new Set((Array.isArray(statuses) ? statuses : status ? [status] : []).map((value) => String(value)))];
}

function recordTimestamp(entry) {
  const value = entry.deliveredAt || entry.deadLetteredAt || entry.updatedAt || entry.createdAt || 0;
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? parsed : 0;
}

function oldestTimestamp(entries) {
  const values = entries.map((entry) => entry.createdAt || entry.updatedAt).filter(Boolean).sort();
  return values[0] || null;
}

function outboxEligible(entry, now) {
  const status = String(entry.status || '').toLowerCase();
  const pending = status === 'pending' || status === 'retry';
  const stale = status === 'processing' && entry.leaseExpiresAt && Date.parse(entry.leaseExpiresAt) <= Date.parse(now);
  const due = !entry.nextAttemptAt || Date.parse(entry.nextAttemptAt) <= Date.parse(now);
  return due && (pending || stale);
}

export default MemoryWorkflowRepository;
