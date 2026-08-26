'use strict';

import { setImmediate as yieldImmediate, setTimeout as sleep } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { canonicalize } from '../utils/canonical.js';
import { RawMongoMigrationError } from '../errors.js';

function duplicateKey(error) { return Number(error?.mongoCode ?? error?.code) === 11000 || /E11000|duplicate key/i.test(String(error?.message || '')); }
function publicError(error) { return { name: error?.name || 'Error', code: error?.code || null, message: error?.message || String(error), phase: error?.phase || null }; }
function positive(value, fallback) { const number = Number(value); return Number.isSafeInteger(number) && number > 0 ? number : fallback; }
function normalizedState(value = {}, checkpoint = null) {
  value = value && typeof value === 'object' ? value : {};
  return {
    checkpoint: value.checkpoint ?? checkpoint,
    processed: Math.max(0, Number(value.processed || 0)),
    batches: Math.max(0, Number(value.batches || 0)),
    state: value.state || 'planned',
    batch_size: value.batch_size,
    ...value,
  };
}

/** Durable, resumable, adaptive, lease/fence-aware online data backfill. */
export class DurableBackfillJob {
  constructor(options = {}) {
    if (typeof options.fetch !== 'function' || typeof options.apply !== 'function') {
      throw new TypeError('DurableBackfillJob requires fetch() and apply().');
    }
    this.id = String(options.id || randomUUID());
    this.repository = options.repository || null;
    this.fetch = options.fetch;
    this.apply = options.apply;
    this.verify = options.verify || null;
    this.lease = options.lease || null;
    this.owner = options.owner || this.lease?.owner || `${process.pid}:${randomUUID()}`;
    this.batchSize = positive(options.batchSize, 500);
    this.minimumBatchSize = positive(options.minimumBatchSize, 10);
    this.maximumBatchSize = Math.max(this.batchSize, positive(options.maximumBatchSize, 5_000));
    this.targetBatchMS = Math.max(10, Number(options.targetBatchMS || 500));
    this.maxBatches = positive(options.maxBatches, 1_000_000);
    this.maxItems = positive(options.maxItems, Number.MAX_SAFE_INTEGER);
    this.requireCheckpointProgress = options.requireCheckpointProgress === true;
    this.throttleMS = Math.max(0, Number(options.throttleMS || 0));
  }

  async run(options = {}) {
    const lease = options.lease || this.lease;
    let state = normalizedState(await this._load(), options.checkpoint || null);
    if (state.state === 'completed' && options.replay !== true) return this._public(state);
    if (state.state === 'paused' && options.resume !== true) {
      throw new RawMongoMigrationError(`Backfill [${this.id}] is paused. Resume it explicitly.`, {
        code: 'RAWMONGO_BACKFILL_PAUSED', phase: 'backfill', details: { id: this.id, reason: state.pause_reason || null },
      });
    }

    let batchSize = Math.max(
      this.minimumBatchSize,
      Math.min(this.maximumBatchSize, positive(state.batch_size || options.batchSize, this.batchSize)),
    );
    state = normalizedState(await this._save({
      ...state,
      state: 'running',
      owner: lease?.owner || this.owner,
      fence: lease?.fence ?? state.fence ?? null,
      started_at: state.started_at || new Date(),
      resumed_at: ['paused', 'failed'].includes(state.state) ? new Date() : state.resumed_at,
      error: null,
    }, lease), state.checkpoint);

    try {
      while (state.batches < this.maxBatches && state.processed < this.maxItems) {
        options.signal?.throwIfAborted?.();
        lease?.assert?.();
        const limit = Math.min(batchSize, this.maxItems - state.processed);
        const started = performance.now();
        const batch = await this.fetch({
          checkpoint: state.checkpoint,
          limit,
          signal: options.signal,
          fence: lease?.fence ?? null,
          owner: lease?.owner || this.owner,
          job: this,
        });
        if (!batch?.items?.length) {
          state = { ...state, state: 'completed', completed_at: new Date(), updated_at: new Date() };
          break;
        }

        const checkpointBefore = state.checkpoint;
        const result = await this.apply(batch.items, {
          checkpoint: checkpointBefore,
          signal: options.signal,
          fence: lease?.fence ?? null,
          owner: lease?.owner || this.owner,
          job: this,
        });
        lease?.assert?.();
        const checkpoint = result?.checkpoint ?? batch.checkpoint ?? checkpointBefore;
        if (this.requireCheckpointProgress && canonicalize(checkpoint) === canonicalize(checkpointBefore)) {
          throw new RawMongoMigrationError(`Backfill [${this.id}] checkpoint did not advance.`, {
            code: 'RAWMONGO_BACKFILL_CHECKPOINT_STALLED', phase: 'backfillCheckpoint', details: { id: this.id, checkpoint },
          });
        }
        const elapsedMS = performance.now() - started;
        const processedItems = Math.max(0, Number(result?.processed ?? batch.items.length));
        state = normalizedState(await this._save({
          ...state,
          checkpoint,
          processed: state.processed + processedItems,
          batches: state.batches + 1,
          batch_size: batchSize,
          last_batch_items: batch.items.length,
          last_batch_processed: processedItems,
          last_batch_ms: elapsedMS,
          state: 'running',
          owner: lease?.owner || this.owner,
          fence: lease?.fence ?? state.fence ?? null,
          updated_at: new Date(),
        }, lease), checkpoint);
        await options.onProgress?.(this._public(state));

        if (options.adaptive !== false) {
          if (elapsedMS < this.targetBatchMS * 0.65) batchSize = Math.min(this.maximumBatchSize, Math.max(batchSize + 1, Math.floor(batchSize * 1.25)));
          else if (elapsedMS > this.targetBatchMS * 1.35) batchSize = Math.max(this.minimumBatchSize, Math.floor(batchSize * 0.7));
        }
        const delay = Math.max(0, Number(await options.throttle?.(this._public(state)) ?? options.throttleMS ?? this.throttleMS));
        if (delay > 0) await sleep(delay, undefined, { signal: options.signal });
        else await yieldImmediate();
      }

      if (state.state !== 'completed' && (state.batches >= this.maxBatches || state.processed >= this.maxItems)) {
        state = { ...state, state: 'paused', pause_reason: 'execution-limit', paused_at: new Date(), updated_at: new Date() };
      }
      if (state.state === 'completed' && this.verify) {
        const verification = await this.verify({ ...state, signal: options.signal, fence: lease?.fence ?? null, job: this });
        if (verification?.ok === false && options.allowVerificationFailure !== true) {
          throw new RawMongoMigrationError(`Backfill [${this.id}] verification failed.`, {
            code: 'RAWMONGO_BACKFILL_VERIFICATION_FAILED', phase: 'backfillVerify', details: { id: this.id, verification },
          });
        }
        state = { ...state, verification, verified_at: new Date() };
      }
      state = normalizedState(await this._save(state, lease), state.checkpoint);
      return this._public(state);
    } catch (error) {
      await this._save({
        ...state,
        state: 'failed',
        error: publicError(error),
        failed_at: new Date(),
      }, lease).catch(() => {});
      if (error instanceof RawMongoMigrationError) throw error;
      throw new RawMongoMigrationError(`Backfill [${this.id}] failed: ${error?.message || error}`, {
        cause: error,
        code: 'RAWMONGO_BACKFILL_FAILED',
        phase: 'backfill',
        details: { id: this.id, checkpoint: state.checkpoint, processed: state.processed, batches: state.batches },
      });
    }
  }

  async pause(reason = null, options = {}) {
    const state = normalizedState(await this._load());
    return this._public(await this._save({ ...state, state: 'paused', pause_reason: reason, paused_at: new Date() }, options.lease || this.lease));
  }
  async inspect() { const state = await this._load(); return state ? this._public(normalizedState(state)) : null; }
  async _load() { return this.repository?.findOne ? this.repository.findOne({ backfill_id: this.id }) : null; }

  async _save(values, lease = this.lease) {
    const next = {
      backfill_id: this.id,
      ...values,
      owner: lease?.owner || values.owner || this.owner,
      fence: lease?.fence ?? values.fence ?? null,
      updated_at: new Date(),
    };
    if (!this.repository?.updateOne) return next;
    const filter = { backfill_id: this.id };
    if (lease?.fence != null) filter.$or = [{ fence: lease.fence }, { fence: null }, { fence: { $exists: false } }];
    try {
      const result = await this.repository.updateOne(filter, { $set: next, $setOnInsert: { created_at: new Date() } }, { upsert: true });
      const affected = Number(result?.matchedCount || 0) + Number(result?.upsertedCount || 0);
      if (affected < 1) throw new RawMongoMigrationError(`Backfill [${this.id}] fencing token is stale.`, {
        code: 'RAWMONGO_BACKFILL_FENCE_STALE', phase: 'backfillFence', details: { id: this.id, fence: lease?.fence ?? null },
      });
    } catch (error) {
      if (lease?.fence != null && duplicateKey(error)) {
        throw new RawMongoMigrationError(`Backfill [${this.id}] is owned by a newer fencing token.`, {
          cause: error, code: 'RAWMONGO_BACKFILL_FENCE_STALE', phase: 'backfillFence', details: { id: this.id, fence: lease.fence },
        });
      }
      throw error;
    }
    return await this._load() || next;
  }

  _public(state) { return Object.freeze({ ...state, id: this.id, durable: !!this.repository }); }
}

export default DurableBackfillJob;
