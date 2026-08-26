'use strict';

import v8 from 'node:v8';
import { performance } from 'node:perf_hooks';

function finite(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : fallback;
}

function immediate() { return new Promise((resolve) => setImmediate(resolve)); }

/**
 * Cooperative memory-pressure trimmer. It samples Node memory counters and
 * evicts in bounded slices; it never calls global.gc() and never performs an
 * unbounded trim from the cache mutation hot path.
 */
export class MemoryPressureController {
  constructor(options = {}) {
    this.options = {
      enabled: options.enabled === true,
      rssHighBytes: finite(options.rssHighBytes, 0),
      heapUsedHighBytes: finite(options.heapUsedHighBytes, 0),
      heapUsedRatio: Math.min(0.99, Math.max(0.1, finite(options.heapUsedRatio, 0.85))),
      targetRatio: Math.min(0.99, Math.max(0.1, finite(options.targetRatio, 0.75))),
      budgetMs: Math.max(1, Math.trunc(finite(options.budgetMs, 4))),
      maxPerSlice: Math.max(1, Math.trunc(finite(options.maxPerSlice, 256))),
      cooldownMs: Math.max(0, Math.trunc(finite(options.cooldownMs, 1_000))),
      minEntries: Math.max(0, Math.trunc(finite(options.minEntries, 128))),
      sampleEveryWrites: Math.max(1, Math.trunc(finite(options.sampleEveryWrites, 1_024))),
      memoryUsage: typeof options.memoryUsage === 'function' ? options.memoryUsage : process.memoryUsage,
      heapLimit: finite(options.heapLimit, v8.getHeapStatistics().heap_size_limit),
      onEvent: typeof options.onEvent === 'function' ? options.onEvent : null,
    };
    this.enabled = this.options.enabled;
    this._trimPromise = null;
    this._lastTrimAt = 0;
    this.stats = {
      samples: 0,
      pressureEvents: 0,
      trims: 0,
      evictions: 0,
      yields: 0,
      trimMs: 0,
      lastReason: null,
      lastSample: null,
    };
  }

  thresholds() {
    return {
      rss: this.options.rssHighBytes,
      heapUsed: this.options.heapUsedHighBytes || Math.trunc(this.options.heapLimit * this.options.heapUsedRatio),
    };
  }

  sample(store, options = {}) {
    if (!this.enabled || !store) return Promise.resolve({ pressured: false, evicted: 0, disabled: true });
    if (this._trimPromise) return this._trimPromise;
    const memory = this.options.memoryUsage();
    const thresholds = this.thresholds();
    this.stats.samples++;
    this.stats.lastSample = { at: Date.now(), rss: memory.rss, heapUsed: memory.heapUsed, external: memory.external };
    const reasons = [];
    if (thresholds.rss > 0 && memory.rss >= thresholds.rss) reasons.push('rss');
    if (thresholds.heapUsed > 0 && memory.heapUsed >= thresholds.heapUsed) reasons.push('heapUsed');
    if (!reasons.length || store.map?.size < this.options.minEntries) return Promise.resolve({ pressured: false, evicted: 0, memory, thresholds });
    const now = Date.now();
    if (!options.force && this.options.cooldownMs > 0 && now - this._lastTrimAt < this.options.cooldownMs) {
      return Promise.resolve({ pressured: true, evicted: 0, cooldown: true, memory, thresholds, reasons });
    }
    this.stats.pressureEvents++;
    this.stats.lastReason = reasons.join(',');
    this._trimPromise = this._trim(store, { memory, thresholds, reasons, onEvict: options.onEvict })
      .finally(() => { this._trimPromise = null; });
    return this._trimPromise;
  }

  async _trim(store, context) {
    const started = performance.now();
    this._lastTrimAt = Date.now();
    const targetEntries = Math.max(0, Math.floor(store.map.size * this.options.targetRatio));
    const targetBytes = Number.isFinite(store.currentSize)
      ? Math.max(0, Math.floor(store.currentSize * this.options.targetRatio))
      : Infinity;
    let evicted = 0;
    while (store.map.size > targetEntries || store.currentSize > targetBytes) {
      const sliceStarted = performance.now();
      let slice = 0;
      while ((store.map.size > targetEntries || store.currentSize > targetBytes)
        && slice < this.options.maxPerSlice
        && performance.now() - sliceStarted < this.options.budgetMs) {
        const result = store.evictOne?.();
        if (!result) break;
        evicted++;
        slice++;
        try { context.onEvict?.(result.key, result.record); } catch {}
      }
      if (store.map.size <= targetEntries && store.currentSize <= targetBytes) break;
      if (slice === 0) break;
      this.stats.yields++;
      await immediate();
    }
    this.stats.trims++;
    this.stats.evictions += evicted;
    const durationMs = performance.now() - started;
    this.stats.trimMs += durationMs;
    const result = {
      pressured: true,
      evicted,
      durationMs,
      reasons: context.reasons,
      before: context.memory,
      thresholds: context.thresholds,
      after: this.options.memoryUsage(),
      targetEntries,
      targetBytes,
    };
    try { this.options.onEvent?.('trim', result); } catch {}
    return result;
  }

  snapshot() { return { enabled: this.enabled, options: { ...this.options, memoryUsage: '[function]', onEvent: !!this.options.onEvent }, stats: { ...this.stats } }; }
  close() { this.enabled = false; }
}

export default MemoryPressureController;
