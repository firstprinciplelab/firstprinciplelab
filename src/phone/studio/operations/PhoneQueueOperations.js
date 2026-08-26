'use strict';

import { onceAbort, parseDuration, redact } from '../support/index.js';

export class PhoneQueueOperations {
  constructor(queue = null, options = {}) { this.queue = queue; this.runtime = options.runtime || null; this.pollMs = Number(options.pollMs) || 250; }
  setQueue(queue) { this.queue = queue; return this; }
  setRuntime(runtime) { this.runtime = runtime; return this; }
  _require() { const queue = this.queue || this.runtime?.manager?.()?.queue || this.runtime?.managerInstance?.queue; if (!queue) throw new Error('RawNode Phone queue is not configured.'); return queue; }
  stats() { const q = this._require(); return q.snapshot?.() || q.stats?.() || null; }
  async list(options = {}) { const q = this._require(); if (typeof q.listJobs === 'function') return redact(await q.listJobs(options)); if (typeof q.list === 'function') return redact(await q.list(options)); if (typeof q.store?.list === 'function') return redact(await q.store.list(options)); return fallbackList(q, options); }
  async failed(options = {}) { const q = this._require(); if (typeof q.failedJobs === 'function') return redact(await q.failedJobs(options)); return await this.list({ ...options, state: 'dead' }); }
  async retry(id, options = {}) { const q = this._require(); for (const method of ['retryJob', 'retry', 'requeue']) if (typeof q[method] === 'function') return redact(await q[method](id, options)); throw new Error('Phone queue does not expose a retry operation.'); }
  async retryAll(options = {}) { const q = this._require(); if (typeof q.retryAll === 'function') return redact(await q.retryAll(options)); const failed = await this.failed({ ...options, limit: options.limit || 10_000 }); const results = []; for (const job of failed.jobs || failed) results.push(await this.retry(job.id, options)); return { ok: true, count: results.length, results }; }
  async forget(id, options = {}) { const q = this._require(); for (const method of ['forgetJob', 'forget', 'remove']) if (typeof q[method] === 'function') return await q[method](id, options); throw new Error('Phone queue does not expose a forget operation.'); }
  async prune(options = {}) { const q = this._require(); const olderThanMs = parseDuration(options.olderThan ?? options.olderThanMs, 30 * 86_400_000); for (const method of ['pruneJobs', 'prune']) if (typeof q[method] === 'function') return await q[method]({ ...options, olderThanMs }); throw new Error('Phone queue does not expose a prune operation.'); }
  async once(options = {}) { if (this.runtime?.startWorkers) { const workers = await this.runtime.startWorkers(); await sleep(options.durationMs || 250); await this.runtime.stopWorkers(options); return { ok: true, workers: workers.length, stats: this.stats() }; } const q = this._require(); if (typeof q.runOnce === 'function') return await q.runOnce(options); throw new Error('Phone queue does not expose runOnce() and no provider runtime is available.'); }
  async drain(options = {}) { const q = this._require(); if (typeof q.drain === 'function') return await q.drain(options); if (this.runtime?.drain) return await this.runtime.drain(options); return this.stats(); }
  async work(options = {}) { if (this.runtime?.startWorkers) { await this.runtime.startWorkers(); await onceAbort(options.signal); await this.runtime.stopWorkers(options); return this.stats(); } const q = this._require(); if (typeof q.work === 'function') return await q.work(options); throw new Error('Phone queue worker runtime is unavailable.'); }
}
function fallbackList(queue, options = {}) { let jobs = Array.from(queue?.store?._jobs?.values?.() || queue?._store?._jobs?.values?.() || []); if (options.state) jobs = jobs.filter((job) => String(job.state || job.status) === String(options.state)); jobs.sort((a,b)=>Number(b.updatedAt||b.createdAt||0)-Number(a.updatedAt||a.createdAt||0)); const offset=Math.max(0,Number(options.offset)||0); const limit=Math.max(1,Math.min(10_000,Number(options.limit)||100)); return { total: jobs.length, offset, limit, jobs: redact(jobs.slice(offset,offset+limit)) }; }
function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
export default PhoneQueueOperations;
