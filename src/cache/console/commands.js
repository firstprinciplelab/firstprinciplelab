'use strict';

// src/cache/console/commands.js

import { performance } from 'node:perf_hooks';
import { keyPreview, hashKey } from '../support/key.js';
import { LocalCacheLock } from '../locks/redis-lock.js';

function write(output, value, options = {}) {
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, options.compact ? 0 : 2);
  if (output && typeof output.write === 'function') output.write(`${text}\n`);
  else process.stdout.write(`${text}\n`);
}
function positional(args, index, name = null) {
  if (name && args?.[name] !== undefined) return args[name];
  if (Array.isArray(args)) return args[index];
  return args?.[index] ?? args?._?.[index];
}
function option(args, name, fallback = undefined) {
  return args?.[name] ?? args?.[`--${name}`] ?? fallback;
}
function bool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (value == null) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}
function redactKey(key, reveal = false) {
  const value = String(key ?? '');
  return reveal ? value : `${keyPreview(value, 32)}#${hashKey(value, 8)}`;
}

export class CacheDoctorCommand {
  constructor(manager) {
    this.manager = manager;
    this.signature = 'cache:doctor {store?} {--deep} {--json}';
    this.description = 'Inspect cache health, Redis L2, TTL scheduling, pressure, coherence, and production safety.';
  }
  async handle(args = {}, output = null) {
    const storeName = option(args, 'store', positional(args, 0)) || null;
    const names = storeName ? [storeName] : this.manager.configuredStores();
    const stores = {};
    let ok = true;
    for (const name of names) {
      const cache = this.manager.store(name);
      const health = cache.health();
      ok &&= health.ok !== false;
      stores[name] = {
        health,
        diagnostics: bool(option(args, 'deep')) ? cache.diagnostics() : undefined,
        recommendations: recommendationsFor(cache, health),
      };
    }
    const result = {
      ok,
      state: this.manager.state,
      defaultStore: this.manager.defaultStore,
      invalidation: this.manager._bus?.snapshot?.() || { enabled: false },
      stores,
    };
    write(output, result);
    return result.ok ? 0 : 1;
  }
}

export class CacheStatsCommand {
  constructor(manager) { this.manager = manager; this.signature = 'cache:stats {store?}'; this.description = 'Print bounded RawNode cache statistics.'; }
  async handle(args = {}, output = null) {
    const store = option(args, 'store', positional(args, 0)) || null;
    const result = store ? this.manager.store(store).getStats() : this.manager.stats();
    write(output, result); return 0;
  }
}

export class CacheClearCommand {
  constructor(manager) { this.manager = manager; this.signature = 'cache:clear {store?} {--namespace=}'; this.description = 'Logically clear a store or namespace with scan-free epoch invalidation.'; }
  async handle(args = {}, output = null) {
    const store = option(args, 'store', positional(args, 0)) || null;
    const namespace = option(args, 'namespace');
    const result = namespace
      ? await this.manager.flushNamespace(store, namespace)
      : await this.manager.flushStore(store);
    write(output, { ok: true, ...result }); return 0;
  }
}

export class CacheForgetCommand {
  constructor(manager) { this.manager = manager; this.signature = 'cache:forget {key} {--store=} {--reveal}'; this.description = 'Forget one logical cache key.'; }
  async handle(args = {}, output = null) {
    const key = positional(args, 0, 'key');
    if (key == null || key === '') throw new Error('cache:forget requires a key.');
    const store = option(args, 'store') || null;
    const deleted = await this.manager.repository(store).forget(key, { reason: 'console' });
    write(output, { ok: true, deleted, key: redactKey(key, bool(option(args, 'reveal'))), store: store || this.manager.defaultStore });
    return 0;
  }
}

export class CacheTagsFlushCommand {
  constructor(manager) { this.manager = manager; this.signature = 'cache:tags:flush {tag*} {--store=}'; this.description = 'Flush cache tags with atomic generational invalidation.'; }
  async handle(args = {}, output = null) {
    const tags = args.tags || args.tag || args._ || [];
    const list = (Array.isArray(tags) ? tags : [tags]).map(String).filter(Boolean);
    if (!list.length) throw new Error('cache:tags:flush requires at least one tag.');
    const store = option(args, 'store') || null;
    const versions = await this.manager.repository(store).flushTags(list);
    write(output, { ok: true, tags: list, versions, store: store || this.manager.defaultStore });
    return 0;
  }
}

export class CacheStoresCommand {
  constructor(manager) { this.manager = manager; this.signature = 'cache:stores {--boot}'; this.description = 'List configured and instantiated cache stores.'; }
  async handle(args = {}, output = null) {
    const boot = bool(option(args, 'boot'));
    if (boot) for (const name of this.manager.configuredStores()) this.manager.store(name);
    const result = this.manager.stores().map((entry) => {
      const cache = this.manager._stores.get(entry.name);
      return {
        ...entry,
        profile: cache?.options?.profile || this.manager.configSnapshot.cacheConfig.stores?.[entry.name]?.profile || this.manager.configSnapshot.cacheConfig.profile || 'compat',
        redis: cache ? cache.useRedis : undefined,
        health: cache?.health?.(),
      };
    });
    write(output, result); return 0;
  }
}

export class CacheInspectCommand {
  constructor(manager) { this.manager = manager; this.signature = 'cache:inspect {key} {--store=} {--tenant=} {--namespace=} {--tag=*} {--reveal}'; this.description = 'Inspect one logical key without printing its cached value.'; }
  async handle(args = {}, output = null) {
    const key = positional(args, 0, 'key');
    if (key == null || key === '') throw new Error('cache:inspect requires a key.');
    let repository = this.manager.repository(option(args, 'store') || null);
    if (option(args, 'tenant') != null) repository = repository.tenant(option(args, 'tenant'));
    if (option(args, 'namespace') != null) repository = repository.namespace(option(args, 'namespace'));
    const tags = option(args, 'tag');
    if (tags) repository = repository.tags(Array.isArray(tags) ? tags : [tags]);
    const result = await repository.inspect(key);
    const reveal = bool(option(args, 'reveal'));
    result.logicalKey = redactKey(result.logicalKey, reveal);
    result.physicalKey = redactKey(result.physicalKey, reveal);
    if (result.legacyKey) result.legacyKey = redactKey(result.legacyKey, reveal);
    if (result.meta) result.meta = { ...result.meta, value: result.meta.hit ? `[${result.meta.negative ? 'negative' : typeof result.meta.value}]` : undefined };
    write(output, result); return 0;
  }
}

export class CacheWarmCommand {
  constructor(manager) { this.manager = manager; this.signature = 'cache:warm {name?} {--store=} {--fail-fast}'; this.description = 'Run registered cache warmers.'; }
  async handle(args = {}, output = null) {
    const name = positional(args, 0, 'name') || null;
    const entries = name ? [[name, this.manager.warmer(name)]] : Array.from(this.manager.warmers());
    if (!entries.length || entries.some(([, warmer]) => typeof warmer !== 'function')) {
      const result = { ok: false, warmed: [], failed: [{ name, message: name ? `Unknown cache warmer [${name}].` : 'No cache warmers are registered.' }] };
      write(output, result); return 1;
    }
    const warmed = []; const failed = [];
    for (const [warmerName, warmer] of entries) {
      try { warmed.push({ name: warmerName, result: await warmer(this.manager.repository(option(args, 'store') || null), this.manager) }); }
      catch (error) {
        failed.push({ name: warmerName, code: error?.code || null, message: error?.message || String(error) });
        if (bool(option(args, 'fail-fast'))) throw error;
      }
    }
    const result = { ok: failed.length === 0, warmed, failed };
    write(output, result); return result.ok ? 0 : 1;
  }
}

export class CacheInvalidationStatusCommand {
  constructor(manager) { this.manager = manager; this.signature = 'cache:invalidation:status {--reconcile}'; this.description = 'Inspect or reconcile the distributed invalidation transport.'; }
  async handle(args = {}, output = null) {
    if (bool(option(args, 'reconcile'))) await this.manager._bus?.replay?.();
    const result = {
      enabled: this.manager.invalidationEnabled,
      transport: this.manager._bus?.snapshot?.() || null,
      tags: Object.fromEntries(Array.from(this.manager._tagSets, ([name, set]) => [name, set.snapshot()])),
      epochs: Object.fromEntries(Array.from(this.manager._epochSets, ([name, set]) => [name, set.snapshot()])),
    };
    write(output, result); return result.enabled ? 0 : 1;
  }
}

export class CacheConfigCommand {
  constructor(manager) { this.manager = manager; this.signature = 'cache:config {store?} {--explain}'; this.description = 'Print redacted, normalized cache configuration and profile decisions.'; }
  async handle(args = {}, output = null) {
    const storeName = option(args, 'store', positional(args, 0)) || null;
    const result = storeName
      ? {
          store: storeName,
          configuration: this.manager.store(storeName).configuration.toJSON(),
          explanation: bool(option(args, 'explain')) ? this.manager.store(storeName).configuration.explain() : undefined,
        }
      : this.manager.safeConfiguration();
    write(output, result); return 0;
  }
}

export class CacheMetricsCommand {
  constructor(manager) { this.manager = manager; this.signature = 'cache:metrics {store?} {--prometheus} {--prefix=}'; this.description = 'Print cache metrics as JSON or Prometheus exposition.'; }
  async handle(args = {}, output = null) {
    const storeName = option(args, 'store', positional(args, 0)) || null;
    if (bool(option(args, 'prometheus'))) {
      const prefix = option(args, 'prefix', 'rawnode_cache');
      const text = storeName
        ? this.manager.store(storeName).prometheus(prefix, { store: storeName })
        : this.manager.prometheus(prefix);
      write(output, text.trimEnd()); return 0;
    }
    const result = storeName
      ? this.manager.store(storeName).metrics()
      : Object.fromEntries(Array.from(this.manager._stores, ([name, cache]) => [name, cache.metrics()]));
    write(output, result); return 0;
  }
}

export class CacheLocksCommand {
  constructor(manager) { this.manager = manager; this.signature = 'cache:locks {--prune} {--limit=}'; this.description = 'Inspect and prune the bounded process-local cache lease registry.'; }
  async handle(args = {}, output = null) {
    const limit = Math.max(1, Math.min(1_000_000, Number(option(args, 'limit', 1_000)) || 1_000));
    const pruned = bool(option(args, 'prune')) ? LocalCacheLock.prune(Date.now(), limit) : 0;
    const result = {
      local: {
        active: LocalCacheLock.locks.size,
        fencingKeys: LocalCacheLock.fences.size,
        pruned,
      },
      distributed: this.manager.invalidationEnabled || Array.from(this.manager._stores.values()).some((cache) => cache.useRedis),
      note: 'Distributed lease ownership is intentionally not enumerated; inspect Redis with authorized operational tooling when necessary.',
    };
    write(output, result); return 0;
  }
}

export class CachePruneCommand {
  constructor(manager) { this.manager = manager; this.signature = 'cache:prune {store?} {--ratio=} {--target-items=} {--locks}'; this.description = 'Cooperatively trim L1 stores and optionally prune expired local leases.'; }
  async handle(args = {}, output = null) {
    const storeName = option(args, 'store', positional(args, 0)) || null;
    const names = storeName ? [storeName] : this.manager.instantiatedStores();
    const ratio = Number(option(args, 'ratio', 0.75));
    const targetItemsRaw = option(args, 'target-items');
    const stores = {};
    for (const name of names) {
      stores[name] = await this.manager.store(name).prune({
        targetRatio: Number.isFinite(ratio) ? ratio : 0.75,
        targetItems: targetItemsRaw == null ? undefined : Number(targetItemsRaw),
      });
    }
    const locks = bool(option(args, 'locks')) ? LocalCacheLock.prune(Date.now(), 100_000) : 0;
    write(output, { ok: true, stores, localLocksPruned: locks }); return 0;
  }
}

export class CacheRefreshCommand extends CacheWarmCommand {
  constructor(manager) { super(manager); this.signature = 'cache:refresh {name?} {--store=} {--fail-fast}'; this.description = 'Force registered cache warmers to rebuild their entries.'; }
}

export class CacheInvalidationReconcileCommand {
  constructor(manager) { this.manager = manager; this.signature = 'cache:invalidation:reconcile {--after=} {--count=}'; this.description = 'Replay the durable invalidation journal and reconcile local generations.'; }
  async handle(args = {}, output = null) {
    const bus = this.manager._bus;
    if (!bus?.journal) { write(output, { ok: false, replayed: 0, reason: 'journal-disabled' }); return 1; }
    const entries = await bus.replay({
      afterId: option(args, 'after'),
      latest: option(args, 'after') == null,
      count: Math.max(1, Number(option(args, 'count', 1_000)) || 1_000),
    });
    write(output, { ok: true, replayed: entries.length, transport: bus.snapshot() }); return 0;
  }
}

export class CacheBenchmarkCommand {
  constructor(manager) { this.manager = manager; this.signature = 'cache:benchmark {--store=} {--iterations=}'; this.description = 'Run the built-in L1 compatibility microbenchmark without external dependencies.'; }
  async handle(args = {}, output = null) {
    const cache = this.manager.store(option(args, 'store') || null);
    const iterations = Math.max(1_000, Math.min(10_000_000, Number(option(args, 'iterations', 100_000)) || 100_000));
    const prefix = `__cache_bench:${process.pid}:${Date.now()}:`;
    const startedSet = performance.now();
    for (let index = 0; index < iterations; index++) cache.set(`${prefix}${index & 1023}`, index, 60, { l2: false, emit: false });
    const setMs = performance.now() - startedSet;
    const startedGet = performance.now();
    let checksum = 0;
    for (let index = 0; index < iterations; index++) checksum += Number(cache.get(`${prefix}${index & 1023}`, { quiet: true }) || 0);
    const getMs = performance.now() - startedGet;
    for (let index = 0; index < 1024; index++) cache.del(`${prefix}${index}`, { l2: false });
    const result = {
      iterations,
      set: { ms: Number(setMs.toFixed(3)), opsPerSecond: Math.round(iterations / (setMs / 1000)) },
      get: { ms: Number(getMs.toFixed(3)), opsPerSecond: Math.round(iterations / (getMs / 1000)) },
      checksum,
      note: 'Microbenchmark only; use the RawNode test/load tools for end-to-end validation.',
    };
    write(output, result); return 0;
  }
}

function recommendationsFor(cache, health) {
  const output = [];
  if (cache.options.ttlEngine !== 'wheel') output.push('Use ttlEngine="wheel" for high-churn TTL workloads.');
  if (cache.useRedis && !health.redis?.ready) output.push('Redis L2 is enabled but not ready; inspect CACHE_REDIS_* and ACL/TLS settings.');
  if (!cache.useRedis) output.push('Enable Redis L2 for cross-process refill, atomic tags, distributed locks, and invalidation.');
  if (!cache.options.cloneOnGet && !cache.options.useBuffer) output.push('Enable cloneOnGet for mutable security-sensitive values.');
  if (!cache.options.ttlJitter) output.push('Set ttlJitter to reduce synchronized expiration waves.');
  if (!cache.options.l2?.maxPendingWrites || !cache.options.l2?.maxPendingBytes) output.push('Bound both L2 command count and queued bytes.');
  if (cache.options.profile === 'compat') output.push('Use the enterprise or production profile after compatibility tests pass.');
  return output;
}

export default {
  CacheDoctorCommand,
  CacheStatsCommand,
  CacheClearCommand,
  CacheForgetCommand,
  CacheTagsFlushCommand,
  CacheStoresCommand,
  CacheInspectCommand,
  CacheWarmCommand,
  CacheInvalidationStatusCommand,
  CacheInvalidationReconcileCommand,
  CacheConfigCommand,
  CacheMetricsCommand,
  CacheLocksCommand,
  CachePruneCommand,
  CacheRefreshCommand,
  CacheBenchmarkCommand,
};
