'use strict';

import { setImmediate as yieldImmediate } from 'node:timers/promises';
import { DurableBackfillJob } from '../../migration/backfill-job.js';

/**
 * Studio facade over the durable RawMongo backfill runtime. A repository/lease
 * activates crash-resumable execution; the compatibility path remains an
 * in-memory cooperative coordinator with the same fetch/apply contract.
 */
export class BackfillCoordinator {
  constructor(options = {}) {
    this.batchSize = Math.max(1, Number(options.batchSize) || 500);
    this.maxBatches = Math.max(1, Number(options.maxBatches) || 1_000_000);
    this.repository = options.repository || null;
    this.lease = options.lease || null;
    this.minimumBatchSize = Math.max(1, Number(options.minimumBatchSize) || 10);
    this.maximumBatchSize = Math.max(this.batchSize, Number(options.maximumBatchSize) || 5_000);
    this.targetBatchMS = Math.max(10, Number(options.targetBatchMS) || 500);
  }

  async run(options = {}) {
    if (typeof options.fetch !== 'function' || typeof options.apply !== 'function') {
      throw new TypeError('BackfillCoordinator requires fetch() and apply().');
    }
    const repository = options.repository || this.repository;
    const lease = options.lease || this.lease;
    if (repository || lease || options.durable === true) {
      const job = options.job instanceof DurableBackfillJob
        ? options.job
        : new DurableBackfillJob({
            id: options.id || options.name,
            repository,
            lease,
            fetch: options.fetch,
            apply: options.apply,
            verify: options.verify,
            batchSize: options.batchSize || this.batchSize,
            minimumBatchSize: options.minimumBatchSize || this.minimumBatchSize,
            maximumBatchSize: options.maximumBatchSize || this.maximumBatchSize,
            targetBatchMS: options.targetBatchMS || this.targetBatchMS,
            maxBatches: options.maxBatches || this.maxBatches,
            maxItems: options.maxItems,
          });
      return job.run(options);
    }
    return this._runCompatibility(options);
  }

  async _runCompatibility(options = {}) {
    const signal = options.signal;
    let checkpoint = options.checkpoint || null;
    let processed = 0;
    let batches = 0;
    let batchSize = Math.max(1, Number(options.batchSize) || this.batchSize);
    const maxBatches = Math.max(1, Number(options.maxBatches) || this.maxBatches);
    const maxItems = Math.max(1, Number(options.maxItems) || Number.MAX_SAFE_INTEGER);
    while (batches < maxBatches && processed < maxItems) {
      signal?.throwIfAborted?.();
      const batch = await options.fetch({ checkpoint, limit: Math.min(batchSize, maxItems - processed), signal });
      if (!batch?.items?.length) break;
      const started = performance.now();
      const result = await options.apply(batch.items, { checkpoint, signal });
      const elapsedMS = performance.now() - started;
      processed += batch.items.length;
      batches += 1;
      checkpoint = result?.checkpoint ?? batch.checkpoint ?? checkpoint;
      await options.onProgress?.({ processed, batches, checkpoint, batchSize, elapsedMS });
      if (options.adaptive !== false) {
        if (elapsedMS < this.targetBatchMS * 0.65) batchSize = Math.min(this.maximumBatchSize, Math.max(batchSize + 1, Math.floor(batchSize * 1.25)));
        else if (elapsedMS > this.targetBatchMS * 1.35) batchSize = Math.max(this.minimumBatchSize, Math.floor(batchSize * 0.7));
      }
      await yieldImmediate();
    }
    const completed = batches < maxBatches && processed < maxItems;
    const verification = completed && typeof options.verify === 'function'
      ? await options.verify({ processed, batches, checkpoint, signal })
      : null;
    return Object.freeze({ ok: true, processed, batches, checkpoint, completed, verification, durable: false });
  }
}

export default BackfillCoordinator;
