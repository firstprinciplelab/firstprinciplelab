'use strict';

// src/cache/observability/health.js

export class CacheHealth {
  static snapshot(cache, options = {}) {
    const stats = cache?.getStats?.() || {};
    const now = Date.now();
    const redisReady = cache?.redis && typeof cache.redis.isReady === 'function'
      ? cache.redis.isReady()
      : !!cache?.useRedis;

    const l2CircuitOpen = Number(cache?._l2CircuitOpenUntil || 0) > now;
    const queueDepth = cache?._l2Queue?.length || 0;
    const maxPending = cache?._l2WritePolicy?.maxPendingWrites || 0;
    const ttlBacklog = cache?._ttlIndex?.size || 0;
    const heapSize = cache?.ttlHeap?.size?.() || 0;

    const warnings = [];
    if (cache?.useRedis && !redisReady) warnings.push('redis_not_ready');
    if (l2CircuitOpen) warnings.push('l2_circuit_open');
    if (maxPending && queueDepth > maxPending * 0.8) warnings.push('l2_write_queue_near_capacity');
    if (heapSize > Math.max(1024, ttlBacklog * 4)) warnings.push('ttl_heap_needs_compaction');
    if ((stats.keys || 0) >= Number(cache?.options?.maxItems || Infinity)) warnings.push('max_items_reached');
    if ((stats.size || 0) >= Number(cache?.options?.maxSize || Infinity)) warnings.push('max_size_reached');

    return {
      ok: warnings.length === 0,
      status: warnings.length === 0 ? 'healthy' : 'degraded',
      warnings,
      redis: {
        enabled: !!cache?.useRedis,
        ready: redisReady,
        circuitOpen: l2CircuitOpen,
      },
      memory: {
        keys: stats.keys || 0,
        bytes: stats.size || 0,
        maxItems: cache?.options?.maxItems ?? null,
        maxSize: cache?.options?.maxSize ?? null,
      },
      ttl: {
        indexSize: ttlBacklog,
        heapSize,
        wheelSize: cache?.ttlWheel?.size?.() ?? null,
      },
      pressure: {
        pendingFetches: cache?.pending?.size || 0,
        l2WriteQueue: queueDepth,
        l2MaxPendingWrites: maxPending,
      },
      stats,
      checkedAt: new Date(now).toISOString(),
      ...options.extra,
    };
  }
}
