'use strict';

import { assertDeadline, assertNotAborted, estimateBytes, nowMs, yieldControl } from './support.mjs';
import { UniversalValidationQueueError } from './errors.mjs';

export class UniversalValidationScheduler {
  constructor(options = {}) {
    this.maxConcurrency = Math.max(1, Math.min(256, Number(options.maxConcurrency || 16)));
    this.maxQueued = Math.max(1, Number(options.maxQueued || 10_000));
    this.maxQueuedBytes = Math.max(1, Number(options.maxQueuedBytes || 32 * 1024 * 1024));
    this.maxTaskBytes = Math.max(1, Number(options.maxTaskBytes || 2 * 1024 * 1024));
    this.cooperativeBudgetMs = Math.max(0, Number(options.cooperativeBudgetMs ?? 6));
    this.cooperativeMaxPerSlice = Math.max(1, Number(options.cooperativeMaxPerSlice || 256));
    this.stats = { runs: 0, tasks: 0, rejected: 0, completed: 0, failed: 0, cancelled: 0, queueHighWater: 0, queuedBytesHighWater: 0 };
  }

  async run(tasks = [], options = {}) {
    const list = Array.from(tasks || []);
    if (list.length > this.maxQueued) { this.stats.rejected++; throw new UniversalValidationQueueError(`Validation task count exceeds ${this.maxQueued}.`, { details: { count: list.length, maximum: this.maxQueued } }); }
    let queuedBytes = 0;
    for (const task of list) {
      const bytes = Number(task.bytes ?? estimateBytes(task.payload ?? task.meta ?? task, { maxDepth: 12 }));
      if (bytes > this.maxTaskBytes) { this.stats.rejected++; throw new UniversalValidationQueueError(`Validation task exceeds ${this.maxTaskBytes} bytes.`, { code: 'VALIDATION_TASK_TOO_LARGE', details: { bytes, maximum: this.maxTaskBytes } }); }
      task.__bytes = bytes; queuedBytes += bytes;
    }
    if (queuedBytes > this.maxQueuedBytes) { this.stats.rejected++; throw new UniversalValidationQueueError(`Validation task queue exceeds ${this.maxQueuedBytes} bytes.`, { details: { queuedBytes, maximum: this.maxQueuedBytes } }); }
    this.stats.runs++; this.stats.tasks += list.length; this.stats.queueHighWater = Math.max(this.stats.queueHighWater, list.length); this.stats.queuedBytesHighWater = Math.max(this.stats.queuedBytesHighWater, queuedBytes);
    const results = new Array(list.length);
    const signal = options.signal;
    const deadline = options.deadlineAt || 0;
    let cursor = 0; let operations = 0; let sliceStarted = nowMs(); let stopped = false;
    const workers = Array.from({ length: Math.min(this.maxConcurrency, Math.max(1, list.length)) }, async () => {
      while (!stopped) {
        assertNotAborted(signal); assertDeadline(deadline);
        const index = cursor++;
        if (index >= list.length) return;
        const task = list[index];
        try {
          results[index] = await task.run({ signal, deadlineAt: deadline, index });
          this.stats.completed++;
        } catch (error) {
          if (signal?.aborted) this.stats.cancelled++; else this.stats.failed++;
          results[index] = { error };
          if (options.failFast === true) { stopped = true; throw error; }
        }
        operations++;
        if (this.cooperativeBudgetMs > 0 && (operations >= this.cooperativeMaxPerSlice || nowMs() - sliceStarted >= this.cooperativeBudgetMs)) { await yieldControl(); operations = 0; sliceStarted = nowMs(); }
      }
    });
    await Promise.all(workers);
    return results;
  }
  snapshot() { return Object.freeze({ maxConcurrency: this.maxConcurrency, maxQueued: this.maxQueued, maxQueuedBytes: this.maxQueuedBytes, maxTaskBytes: this.maxTaskBytes, stats: Object.freeze({ ...this.stats }) }); }
}

export default UniversalValidationScheduler;
