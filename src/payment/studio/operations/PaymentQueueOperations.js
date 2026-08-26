'use strict';

import { setTimeout as sleep } from 'node:timers/promises';
import { clone, parseDuration, redact, safeError } from '../support/index.js';

export class PaymentQueueOperations {
  constructor(options = {}) {
    this.manager = options.manager || null;
    this.logger = options.logger || console;
  }

  setManager(manager) {
    this.manager = manager;
    return this;
  }

  queue() {
    return this.manager?.queue || null;
  }

  stats() {
    const queue = this.queue();
    for (const method of ['snapshot', 'stats', 'metrics']) {
      if (typeof queue?.[method] === 'function') {
        try {
          return { ok: true, queue: redact(clone(queue[method]())) };
        } catch (error) {
          return { ok: false, error: safeError(error) };
        }
      }
    }
    return { ok: Boolean(queue), supported: false, reason: queue ? 'queue_stats_unavailable' : 'queue_unavailable' };
  }

  async list(options = {}) {
    const queue = this.queue();
    for (const method of ['list', 'pending', 'jobs']) {
      if (typeof queue?.[method] === 'function') {
        return { ok: true, jobs: redact(clone(await queue[method](options))) };
      }
    }
    return { ok: false, supported: false, reason: 'queue_list_unavailable' };
  }

  async failed(options = {}) {
    const queue = this.queue();
    for (const method of ['failed', 'deadLetters', 'listFailed']) {
      if (typeof queue?.[method] === 'function') {
        return { ok: true, jobs: redact(clone(await queue[method](options))) };
      }
    }
    return { ok: false, supported: false, reason: 'queue_failed_list_unavailable' };
  }

  async retry(id, options = {}) {
    return await this._action(['retry', 'requeue', 'release'], id, options);
  }

  async retryAll(options = {}) {
    const queue = this.queue();
    for (const method of ['retryAll', 'requeueAll']) {
      if (typeof queue?.[method] === 'function') {
        return { ok: true, result: redact(clone(await queue[method](options))) };
      }
    }
    const failed = await this.failed(options);
    if (!failed.ok) return failed;
    const rows = normalizeRows(failed.jobs).slice(0, Math.max(1, Number(options.limit) || 1_000));
    const results = [];
    for (const row of rows) {
      const id = row.id || row.jobId || row.messageId;
      if (!id) continue;
      results.push({ id, result: await this.retry(id, options) });
    }
    return { ok: results.every((entry) => entry.result.ok), count: results.length, results };
  }

  async forget(id, options = {}) {
    return await this._action(['forget', 'remove', 'delete'], id, options);
  }

  async prune(options = {}) {
    const queue = this.queue();
    for (const method of ['prune', 'cleanup']) {
      if (typeof queue?.[method] === 'function') {
        return { ok: true, result: redact(clone(await queue[method](options))) };
      }
    }
    return { ok: false, supported: false, reason: 'queue_prune_unavailable' };
  }

  async once(options = {}) {
    const queue = this.queue();
    const manager = this.manager;
    if (!queue || !manager) return { ok: false, supported: false, reason: 'queue_unavailable' };

    for (const method of ['next', 'reserve', 'dequeue', 'pop']) {
      if (typeof queue[method] !== 'function') continue;
      const job = await queue[method]({ signal: options.signal, timeoutMs: options.timeoutMs ?? 0 });
      if (!job) return { ok: true, processed: 0 };
      try {
        const result = typeof manager.handleQueuedMessage === 'function'
          ? await manager.handleQueuedMessage(job)
          : await this._handleJob(job, options);
        await queue.ack?.(job.id || job.jobId || job);
        return { ok: true, processed: 1, id: job.id || job.jobId || null, result: redact(clone(result)) };
      } catch (error) {
        await queue.fail?.(job, error);
        throw error;
      }
    }

    if (typeof queue.drain === 'function') {
      const result = await queue.drain({ ...options, limit: 1 });
      return { ok: true, processed: Number(result?.processed ?? result?.count ?? 0), result: redact(clone(result)) };
    }
    return { ok: false, supported: false, reason: 'queue_single_receive_unavailable' };
  }

  async drain(options = {}) {
    const limit = Math.max(1, Math.min(1_000_000, Number(options.limit) || 10_000));
    const queue = this.queue();
    if (typeof queue?.drain === 'function') {
      const result = await queue.drain({ ...options, limit });
      return { ok: true, result: redact(clone(result)) };
    }
    let processed = 0;
    while (processed < limit && !options.signal?.aborted) {
      const result = await this.once(options);
      if (result.processed !== 1) break;
      processed += 1;
    }
    return { ok: true, processed, limit };
  }

  async work(options = {}) {
    const queue = this.queue();
    const manager = this.manager;
    if (!queue || !manager) return { ok: false, supported: false, reason: 'queue_unavailable' };
    if (typeof queue.work === 'function') {
      await queue.work(
        (job) => typeof manager.handleQueuedMessage === 'function'
          ? manager.handleQueuedMessage(job)
          : this._handleJob(job, options),
        { signal: options.signal },
      );
      return { ok: true, stopped: true };
    }

    const pollMs = parseDuration(options.pollMs ?? options.poll ?? '1s', 1_000);
    let processed = 0;
    while (!options.signal?.aborted) {
      const result = await this.once({ ...options, timeoutMs: pollMs });
      if (result.processed === 1) processed += 1;
      else await sleep(pollMs, undefined, { signal: options.signal, ref: false }).catch(() => {});
    }
    return { ok: true, stopped: true, processed };
  }

  async _handleJob(job, options) {
    const payload = job?.payload || job?.message || job;
    if (typeof this.manager?.execute === 'function') {
      return await this.manager.execute(
        payload.operation,
        payload.input || payload.payload || {},
        { ...(payload.options || {}), signal: options.signal },
      );
    }
    throw Object.assign(new Error('Payment manager cannot handle queued messages.'), {
      code: 'PAYMENT_QUEUE_HANDLER_UNAVAILABLE',
    });
  }

  async _action(methods, id, options) {
    const queue = this.queue();
    for (const method of methods) {
      if (typeof queue?.[method] === 'function') {
        return { ok: true, result: redact(clone(await queue[method](id, options))) };
      }
    }
    return { ok: false, supported: false, reason: 'queue_action_unavailable', methods };
  }
}

function normalizeRows(value) {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.items)) return value.items;
  if (Array.isArray(value?.jobs)) return value.jobs;
  if (Array.isArray(value?.records)) return value.records;
  return [];
}

export default PaymentQueueOperations;
