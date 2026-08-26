'use strict';

const { performance } = require('node:perf_hooks');

const DEFAULT_COUNTERS = Object.freeze([
  'encodeDocuments', 'decodeDocuments', 'encodeBytes', 'decodeBytes',
  'ownedCopies', 'copiedBytes', 'zeroCopyBytes', 'directWrites',
  'arenaAllocations', 'arenaReuses', 'arenaGrows',
  'shapeCacheHits', 'shapeCacheMisses', 'shapeDeoptimizations',
  'lazyViews', 'lazyMaterializations', 'workerOffloads',
  'limitRejections', 'utf8Failures', 'errors',
]);

class BsonMetrics {
  constructor(options = {}) {
    this.enabled = options.enabled === true;
    this.prefix = options.prefix || 'rawnode_bson';
    this.slowMs = Number.isFinite(options.slowMs) ? options.slowMs : 25;
    this.createdAt = Date.now();
    this.counters = Object.create(null);
    for (const key of DEFAULT_COUNTERS) this.counters[key] = 0;
    this.timings = {
      encode: { count: 0, totalMs: 0, maxMs: 0, slow: 0 },
      decode: { count: 0, totalMs: 0, maxMs: 0, slow: 0 },
    };
  }

  increment(name, amount = 1) {
    if (!this.enabled) return;
    this.counters[name] = (this.counters[name] || 0) + amount;
  }

  begin() { return this.enabled ? performance.now() : 0; }

  observe(kind, startedAt) {
    if (!this.enabled) return 0;
    const duration = Math.max(0, performance.now() - startedAt);
    const target = this.timings[kind] || (this.timings[kind] = { count: 0, totalMs: 0, maxMs: 0, slow: 0 });
    target.count++;
    target.totalMs += duration;
    target.maxMs = Math.max(target.maxMs, duration);
    if (duration >= this.slowMs) target.slow++;
    return duration;
  }

  snapshot(extra = {}) {
    const timings = {};
    for (const [name, value] of Object.entries(this.timings)) {
      timings[name] = {
        ...value,
        averageMs: value.count ? value.totalMs / value.count : 0,
      };
    }
    return Object.freeze({
      enabled: this.enabled,
      uptimeMs: Date.now() - this.createdAt,
      counters: Object.freeze({ ...this.counters }),
      timings: Object.freeze(timings),
      ...extra,
    });
  }

  prometheus(extra = {}) {
    const snapshot = this.snapshot(extra);
    const lines = [];
    for (const [name, value] of Object.entries(snapshot.counters)) {
      lines.push(`${this.prefix}_${camelToSnake(name)}_total ${Number(value) || 0}`);
    }
    for (const [kind, value] of Object.entries(snapshot.timings)) {
      lines.push(`${this.prefix}_${kind}_duration_milliseconds_count ${value.count}`);
      lines.push(`${this.prefix}_${kind}_duration_milliseconds_sum ${value.totalMs}`);
      lines.push(`${this.prefix}_${kind}_duration_milliseconds_max ${value.maxMs}`);
      lines.push(`${this.prefix}_${kind}_slow_total ${value.slow}`);
    }
    return `${lines.join('\n')}\n`;
  }
}

function camelToSnake(value) {
  return String(value).replace(/[A-Z]/g, (char) => `_${char.toLowerCase()}`);
}

module.exports = { BsonMetrics };
