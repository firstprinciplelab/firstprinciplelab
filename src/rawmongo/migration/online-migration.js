'use strict';

import { randomUUID } from 'node:crypto';
import { RawMongoMigrationError } from '../errors.js';

export const OnlineMigrationPhase = Object.freeze({
  PLANNED: 'planned',
  PREFLIGHTED: 'preflighted',
  EXPANDED: 'expanded',
  BACKFILLING: 'backfilling',
  BACKFILLED: 'backfilled',
  VERIFIED: 'verified',
  ACTIVATED: 'activated',
  CONTRACTING: 'contracting',
  COMPLETED: 'completed',
  PAUSED: 'paused',
  FAILED: 'failed',
  ROLLED_BACK: 'rolledBack',
});

const ORDER = Object.freeze(['preflight', 'expand', 'backfill', 'verify', 'activate', 'contract', 'complete']);
const STATE_BEFORE = Object.freeze({
  preflight: OnlineMigrationPhase.PLANNED,
  expand: OnlineMigrationPhase.PREFLIGHTED,
  backfill: OnlineMigrationPhase.BACKFILLING,
  verify: OnlineMigrationPhase.BACKFILLED,
  activate: OnlineMigrationPhase.VERIFIED,
  contract: OnlineMigrationPhase.CONTRACTING,
  complete: OnlineMigrationPhase.ACTIVATED,
});
const STATE_AFTER = Object.freeze({
  preflight: OnlineMigrationPhase.PREFLIGHTED,
  expand: OnlineMigrationPhase.EXPANDED,
  backfill: OnlineMigrationPhase.BACKFILLED,
  verify: OnlineMigrationPhase.VERIFIED,
  activate: OnlineMigrationPhase.ACTIVATED,
  contract: OnlineMigrationPhase.ACTIVATED,
  complete: OnlineMigrationPhase.COMPLETED,
});

function publicError(error) {
  return { name: error?.name || 'Error', code: error?.code || null, message: error?.message || String(error), phase: error?.phase || null };
}
function duplicateKey(error) { return Number(error?.mongoCode ?? error?.code) === 11000 || /E11000|duplicate key/i.test(String(error?.message || '')); }

/** Durable, idempotent, lease/fence-aware expand/backfill/verify/activate/contract orchestrator. */
export class OnlineMigrationCoordinator {
  constructor(options = {}) {
    this.repository = options.repository || null;
    this.barrier = options.barrier || null;
    this.logger = options.logger || console;
    this.owner = options.owner || `${process.pid}:${randomUUID()}`;
    this.lease = options.lease || null;
  }

  async run(definition, context = {}, options = {}) {
    if (!definition || typeof definition !== 'object') throw new TypeError('OnlineMigrationCoordinator.run() requires a migration definition.');
    const id = String(options.id || definition.id || definition.name || definition.constructor?.name || randomUUID());
    const lease = options.lease || context.lock || this.lease || null;
    let record = await this._load(id) || {
      migration_id: id,
      state: OnlineMigrationPhase.PLANNED,
      completed_phases: [],
      created_at: new Date(),
    };
    if (record.state === OnlineMigrationPhase.COMPLETED && options.replay !== true) return this._public(record);
    if (record.state === OnlineMigrationPhase.PAUSED && options.resume !== true) {
      throw new RawMongoMigrationError(`Online migration [${id}] is paused. Resume it explicitly.`, {
        code: 'RAWMONGO_ONLINE_MIGRATION_PAUSED',
        phase: 'onlineMigration',
        details: { id, pauseReason: record.pause_reason || null },
      });
    }

    const completed = new Set(record.completed_phases || []);
    const targetSchema = Number(options.targetSchema ?? definition.targetSchema ?? context.targetSchema ?? 0);
    if (this.barrier && targetSchema) await this.barrier.assertCompatible(targetSchema, options.barrier || {});

    for (const phase of ORDER) {
      if (completed.has(phase)) continue;
      if (options.until && ORDER.indexOf(phase) > ORDER.indexOf(String(options.until))) break;
      context.signal?.throwIfAborted?.();
      lease?.assert?.();
      const handler = definition?.[phase];
      const beforeState = STATE_BEFORE[phase] || record.state;
      record = await this._save(id, {
        state: beforeState,
        current_phase: phase,
        owner: lease?.owner || this.owner,
        fence: lease?.fence ?? record.fence ?? null,
        started_at: record.started_at || new Date(),
        resumed_at: record.state === OnlineMigrationPhase.PAUSED ? new Date() : record.resumed_at,
      }, lease);

      try {
        const result = typeof handler === 'function'
          ? await handler.call(definition, Object.freeze({
              ...context,
              phase,
              coordinator: this,
              migrationId: id,
              targetSchema,
              owner: lease?.owner || this.owner,
              fence: lease?.fence ?? null,
            }))
          : null;
        lease?.assert?.();
        completed.add(phase);
        record = await this._save(id, {
          state: STATE_AFTER[phase],
          current_phase: null,
          completed_phases: [...completed],
          [`${phase}_result`]: result ?? null,
          [`${phase}_completed_at`]: new Date(),
          error: null,
        }, lease);
        this.logger?.info?.(`RawMongo online migration [${id}] completed phase [${phase}].`);
      } catch (error) {
        record = await this._save(id, {
          state: OnlineMigrationPhase.FAILED,
          current_phase: phase,
          error: publicError(error),
          failed_at: new Date(),
        }, lease).catch(() => ({ ...record, state: OnlineMigrationPhase.FAILED }));
        throw new RawMongoMigrationError(`Online migration [${id}] failed during [${phase}]: ${error?.message || error}`, {
          cause: error,
          code: 'RAWMONGO_ONLINE_MIGRATION_FAILED',
          phase: `onlineMigration:${phase}`,
          details: { id, phase, state: record.state, completedPhases: [...completed] },
        });
      }
    }

    if (completed.size === ORDER.length && record.state !== OnlineMigrationPhase.COMPLETED) {
      record = await this._save(id, { state: OnlineMigrationPhase.COMPLETED, current_phase: null, completed_at: new Date(), completed_phases: [...completed] }, lease);
    }
    return this._public(record);
  }

  async pause(id, reason = null, options = {}) {
    return this._public(await this._save(String(id), {
      state: OnlineMigrationPhase.PAUSED,
      pause_reason: reason,
      paused_at: new Date(),
    }, options.lease || this.lease));
  }

  async rollback(id, definition, context = {}, options = {}) {
    const lease = options.lease || context.lock || this.lease || null;
    lease?.assert?.();
    const record = await this._load(String(id));
    if (!record) throw new RawMongoMigrationError(`Online migration [${id}] was not found.`, { code: 'RAWMONGO_ONLINE_MIGRATION_NOT_FOUND' });
    if (typeof definition?.rollback !== 'function') {
      throw new RawMongoMigrationError(`Online migration [${id}] does not define rollback().`, { code: 'RAWMONGO_ONLINE_MIGRATION_ROLLBACK_UNAVAILABLE' });
    }
    const result = await definition.rollback(Object.freeze({ ...context, coordinator: this, migrationId: String(id), record: this._public(record) }));
    return this._public(await this._save(String(id), { state: OnlineMigrationPhase.ROLLED_BACK, rollback_result: result ?? null, rolled_back_at: new Date() }, lease));
  }

  async inspect(id) { const value = await this._load(String(id)); return value ? this._public(value) : null; }
  async _load(id) { return this.repository?.findOne ? this.repository.findOne({ migration_id: id }) : null; }

  async _save(id, values, lease = null) {
    const next = { migration_id: id, ...values, owner: lease?.owner || values.owner || this.owner, fence: lease?.fence ?? values.fence ?? null, updated_at: new Date() };
    if (!this.repository?.updateOne) return next;
    const filter = { migration_id: id };
    if (lease?.fence != null) filter.$or = [{ fence: lease.fence }, { fence: null }, { fence: { $exists: false } }];
    try {
      const result = await this.repository.updateOne(filter, { $set: next, $setOnInsert: { created_at: new Date() } }, { upsert: true });
      const affected = Number(result?.matchedCount || 0) + Number(result?.upsertedCount || 0);
      if (affected < 1) throw new RawMongoMigrationError(`Online migration [${id}] fencing token is stale.`, {
        code: 'RAWMONGO_ONLINE_MIGRATION_FENCE_STALE', phase: 'onlineMigrationFence', details: { id, fence: lease?.fence ?? null },
      });
    } catch (error) {
      if (lease?.fence != null && duplicateKey(error)) {
        throw new RawMongoMigrationError(`Online migration [${id}] is owned by a newer fencing token.`, {
          cause: error, code: 'RAWMONGO_ONLINE_MIGRATION_FENCE_STALE', phase: 'onlineMigrationFence', details: { id, fence: lease.fence },
        });
      }
      throw error;
    }
    return await this._load(id) || next;
  }

  _public(record) { return Object.freeze({ ...record, completed_phases: Object.freeze([...(record.completed_phases || [])]) }); }
}

export default OnlineMigrationCoordinator;
