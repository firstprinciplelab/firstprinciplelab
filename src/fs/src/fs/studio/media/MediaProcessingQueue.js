'use strict';

import { randomId, safeError } from '../support/index.js';
import { StorageStudioUnsupportedError } from '../errors/StorageStudioError.js';

export class MediaProcessingQueue {
  constructor(options = {}) {
    this.processorResolver = options.processorResolver || (() => options.processor || null);
    this.events = options.events || null;
    this.maxPending = Math.max(1, Number(options.maxPending) || 10_000);
    this.pending = [];
    this.failed = [];
    this.stats = { submitted: 0, completed: 0, failed: 0 };
  }
  submit(input = {}) {
    if (this.pending.length >= this.maxPending) throw new StorageStudioUnsupportedError('Storage media processing queue is full.', { code: 'STORAGE_MEDIA_QUEUE_FULL', status: 503 });
    const job = Object.freeze({ id: randomId('variant'), status: 'pending', createdAt: new Date().toISOString(), ...input });
    this.pending.push(job); this.stats.submitted += 1; return job;
  }
  list(options = {}) { return this.pending.slice(0, options.limit || 100); }
  failures(options = {}) { return this.failed.slice(0, options.limit || 100); }
  async once(options = {}) {
    const job = this.pending.shift();
    if (!job) return { ok: true, processed: 0 };
    const processor = this.processorResolver(job.processor);
    if (!processor || typeof processor.process !== 'function') {
      const error = new StorageStudioUnsupportedError(`Storage media processor [${job.processor || 'default'}] is unavailable.`, { code: 'STORAGE_MEDIA_PROCESSOR_UNAVAILABLE' });
      this.failed.unshift({ ...job, status: 'failed', failedAt: new Date().toISOString(), error: safeError(error) }); this.stats.failed += 1; throw error;
    }
    try {
      const result = await processor.process(job, options);
      this.stats.completed += 1;
      await this.events?.dispatch?.('storage:variant:completed', { jobId: job.id, assetId: job.assetId || null, variant: job.variant || null }).catch?.(() => {});
      return { ok: true, processed: 1, job, result };
    } catch (error) {
      this.failed.unshift({ ...job, status: 'failed', failedAt: new Date().toISOString(), error: safeError(error) }); this.stats.failed += 1;
      await this.events?.dispatch?.('storage:variant:failed', { jobId: job.id, error: safeError(error) }).catch?.(() => {});
      throw error;
    }
  }
  async drain(options = {}) { const results = []; const limit = Math.max(1, Number(options.limit) || this.pending.length || 1); while (this.pending.length && results.length < limit) { try { results.push(await this.once(options)); } catch (error) { results.push({ ok: false, error: safeError(error) }); if (options.failFast) throw error; } } return { ok: results.every((item) => item.ok !== false), processed: results.length, results }; }
  async work(options = {}) { const signal = options.signal; const pollMs = Math.max(25, Number(options.pollMs) || 1000); while (!signal?.aborted) { if (this.pending.length) { try { await this.once(options); } catch {} } else await new Promise((resolve) => { const timer = setTimeout(resolve, pollMs); timer.unref?.(); signal?.addEventListener?.('abort', () => { clearTimeout(timer); resolve(); }, { once: true }); }); } return { ok: true, stopped: true }; }
  snapshot() { return { pending: this.pending.length, failed: this.failed.length, stats: { ...this.stats } }; }
}
export default MediaProcessingQueue;
