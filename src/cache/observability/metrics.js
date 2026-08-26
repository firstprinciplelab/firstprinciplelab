'use strict';

// src/cache/observability/metrics.js

function escapeLabel(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

function labelsToString(labels = {}) {
  const entries = Object.entries(labels).filter(([, v]) => v !== undefined && v !== null);
  if (!entries.length) return '';
  return `{${entries.map(([k, v]) => `${k}="${escapeLabel(v)}"`).join(',')}}`;
}

export class CacheMetrics {
  constructor(options = {}) {
    this.prefix = options.prefix || 'rawnode_cache';
    this.enabled = options.enabled !== false;
    this._latencies = new Map();
  }

  observe(name, value) {
    if (!this.enabled) return;
    const n = Number(value);
    if (!Number.isFinite(n)) return;
    const rec = this._latencies.get(name) || { count: 0, total: 0, max: 0, last: 0 };
    rec.count++;
    rec.total += n;
    rec.max = Math.max(rec.max, n);
    rec.last = n;
    this._latencies.set(name, rec);
  }

  snapshot(cache) {
    const stats = cache?.getStats?.() || {};
    const out = { ...stats, latencies: {} };
    for (const [name, rec] of this._latencies) {
      out.latencies[name] = {
        count: rec.count,
        totalMs: rec.total,
        avgMs: rec.count ? rec.total / rec.count : 0,
        maxMs: rec.max,
        lastMs: rec.last,
      };
    }
    return out;
  }

  prometheus(cache, extraLabels = {}) {
    const prefix = this.prefix;
    const stats = cache?.getStats?.() || {};
    const labels = labelsToString(extraLabels);
    const lines = [];

    const counter = (name, value, help) => {
      const n = Number(value || 0);
      lines.push(`# HELP ${prefix}_${name} ${help}`);
      lines.push(`# TYPE ${prefix}_${name} counter`);
      lines.push(`${prefix}_${name}${labels} ${Number.isFinite(n) ? n : 0}`);
    };

    const gauge = (name, value, help) => {
      const n = Number(value || 0);
      lines.push(`# HELP ${prefix}_${name} ${help}`);
      lines.push(`# TYPE ${prefix}_${name} gauge`);
      lines.push(`${prefix}_${name}${labels} ${Number.isFinite(n) ? n : 0}`);
    };

    counter('l1_hits_total', stats.hits, 'Total L1 cache hits.');
    counter('l1_misses_total', stats.misses, 'Total L1 cache misses.');
    counter('l2_hits_total', stats.l2Hits, 'Total Redis L2 hits.');
    counter('sets_total', stats.sets, 'Total set operations.');
    counter('deletes_total', stats.dels, 'Total delete operations.');
    counter('evictions_total', stats.evictions, 'Total evictions.');
    counter('expirations_total', stats.expirations, 'Total expirations.');
    counter('stale_hits_total', stats.staleHits, 'Total stale-while-revalidate hits.');
    counter('revalidations_total', stats.revalidations, 'Total revalidations.');
    counter('l2_errors_total', stats.l2Errors, 'Total L2 errors.');
    counter('l2_writes_dropped_total', stats.l2WritesDropped, 'Total dropped L2 writes due to backpressure.');

    gauge('memory_keys', stats.keys, 'Current L1 key count.');
    gauge('memory_bytes', stats.size, 'Approximate L1 memory bytes.');
    gauge('pending_fetches', cache?.pending?.size || 0, 'Current pending fetch coalescing entries.');
    gauge('l2_write_queue', cache?._l2Queue?.length || 0, 'Current L2 write queue depth.');
    gauge('ttl_heap_size', cache?.ttlHeap?.size?.() || 0, 'Current TTL heap size.');
    gauge('ttl_index_size', cache?._ttlIndex?.size || 0, 'Current TTL index size.');

    for (const [name, rec] of this._latencies) {
      const safe = String(name).replace(/[^a-zA-Z0-9_]/g, '_');
      gauge(`${safe}_duration_ms_avg`, rec.count ? rec.total / rec.count : 0, `Average ${name} duration in milliseconds.`);
      gauge(`${safe}_duration_ms_max`, rec.max, `Max ${name} duration in milliseconds.`);
    }

    return lines.join('\n') + '\n';
  }
}
