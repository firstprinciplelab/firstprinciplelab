'use strict';
import { Semaphore } from '../../flow/Semaphore.js';

export class CompressionBudget {
  constructor(options = {}) {
    this.semaphore = new Semaphore({ name: 'tcp-compression', max: options.maxConcurrent || 4, maxQueued: options.maxQueued || 256 });
    this.timeoutMs = Number(options.timeoutMs) || 10_000;
    this.unrefTimers = options.unrefTimers === true;
  }
  async run(fn, options = {}) {
    const release = await this.semaphore.acquire({ timeoutMs: options.timeoutMs ?? this.timeoutMs, signal: options.signal, unrefTimers: this.unrefTimers });
    try { return await fn(); } finally { release(); }
  }
  snapshot() { return this.semaphore.snapshot(); }
}
export default CompressionBudget;
