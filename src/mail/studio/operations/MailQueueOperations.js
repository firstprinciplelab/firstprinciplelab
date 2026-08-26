'use strict';

const { parseDuration, onceAbort } = require('../support');

class MailQueueOperations {
  constructor(queue = null, options = {}) { this.queue = queue; this.pollMs = Number(options.pollMs) || 250; }
  setQueue(queue) { this.queue = queue; return this; }
  _require() { if (!this.queue) throw new Error('RawNode Mail queue is not configured.'); return this.queue; }
  stats() { const queue = this._require(); return typeof queue.stats === 'function' ? queue.stats() : null; }
  async list(options = {}) { const queue = this._require(); if (typeof queue.listJobs === 'function') return queue.listJobs(options); return fallbackList(queue, options); }
  async failed(options = {}) { const queue = this._require(); if (typeof queue.failedJobs === 'function') return queue.failedJobs(options); return fallbackList(queue, { ...options, state: 'dead' }); }
  async get(id) { const queue = this._require(); if (typeof queue.getJob === 'function') return queue.getJob(id); return queue._store?._jobs?.get?.(String(id)) || null; }
  async retry(id, options = {}) { const queue = this._require(); if (typeof queue.retryJob === 'function') return queue.retryJob(id, options); throw new Error('Installed MailJobQueue does not expose retryJob(); apply the Mail Studio queue upgrade.'); }
  async retryAll(options = {}) { const queue = this._require(); if (typeof queue.retryAll === 'function') return queue.retryAll(options); throw new Error('Installed MailJobQueue does not expose retryAll(); apply the Mail Studio queue upgrade.'); }
  async forget(id, options = {}) { const queue = this._require(); if (typeof queue.forgetJob === 'function') return queue.forgetJob(id, options); throw new Error('Installed MailJobQueue does not expose forgetJob(); apply the Mail Studio queue upgrade.'); }
  async prune(options = {}) { const queue = this._require(); const olderThanMs = parseDuration(options.olderThan ?? options.olderThanMs, 30 * 86_400_000); if (typeof queue.pruneJobs === 'function') return queue.pruneJobs({ ...options, olderThanMs }); throw new Error('Installed MailJobQueue does not expose pruneJobs(); apply the Mail Studio queue upgrade.'); }
  async drain(options = {}) { const queue = this._require(); if (typeof queue.drain !== 'function') return null; return await deadline(queue.drain(), options.timeoutMs || 0, 'Mail queue drain'); }
  async once(options = {}) { const queue = this._require(); if (typeof queue.runOnce === 'function') return await queue.runOnce(options); queue.resume?.(); await this.drain(options); queue.pause?.('mail:queue:once complete'); return this.stats(); }
  async work(options = {}) {
    const queue = this._require();
    if (typeof queue.work === 'function') return await queue.work(options);
    queue.resume?.();
    await onceAbort(options.signal);
    queue.pause?.('mail:queue:work stopped');
    return this.stats();
  }
}

function fallbackList(queue, options = {}) {
  let jobs = Array.from(queue?._store?._jobs?.values?.() || []);
  if (options.state) jobs = jobs.filter((job) => String(job.state) === String(options.state));
  if (options.tenant) jobs = jobs.filter((job) => String(job.tenant) === String(options.tenant));
  jobs.sort((a, b) => Number(b.updatedAt || b.createdAt || 0) - Number(a.updatedAt || a.createdAt || 0));
  const offset = Math.max(0, Number(options.offset) || 0);
  const limit = Math.max(1, Math.min(10_000, Number(options.limit) || 100));
  return { total: jobs.length, offset, limit, jobs: jobs.slice(offset, offset + limit).map(sanitizeJob) };
}
function sanitizeJob(job) { return { id: job.id, key: job.key, state: job.state, tenant: job.tenant, runAt: job.runAt, attempts: job.attempts, createdAt: job.createdAt, updatedAt: job.updatedAt, reason: job.reason || null, provider: job.route?.failover?.[job.route?.ix] || job.route?.primary || null }; }
function deadline(promise, ms, label) { if (!ms) return promise; let timer; return Promise.race([Promise.resolve(promise).finally(() => clearTimeout(timer)), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms.`)), ms); })]); }

module.exports = MailQueueOperations;
module.exports.MailQueueOperations = MailQueueOperations;
