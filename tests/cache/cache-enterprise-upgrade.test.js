'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { performance } from 'node:perf_hooks';
import {
  RawNodeCache,
  CacheManager,
  CacheConfiguration,
  CacheTagSet,
  CacheEnvelope,
  CacheEncryption,
  CACHE_ENCRYPTION_MAGIC,
  CacheHarness,
  MemoryRedis,
  FaultInjector,
  L2WriteBuffer,
  RedisCacheInvalidationBus,
  RedisCacheInvalidationJournal,
  RedisCacheLock,
  createRouteCacheMiddleware,
  createModelCache,
  registerViewCache,
} from '../../src/cache/index.js';
import { MemoryStore } from '../../src/cache/store/index.js';
import { TimingWheelTTL } from '../../src/cache/ttl/timing-wheel.js';
import { stableStringify } from '../../src/cache/support/key.js';
import { FakeRedis } from './fixtures/redis-module.js';

const immediate = () => new Promise((resolve) => setImmediate(resolve));

function managerWithRedis(redis, overrides = {}) {
  const app = {
    resolve(key) {
      if (key === 'redis' || key === 'redis.client') return redis;
      if (key === 'logger') return { warn() {}, error() {}, info() {} };
      return null;
    },
  };
  return new CacheManager(app, {
    config: {
      default: 'app',
      profile: 'enterprise',
      redis: { enabled: true, reuse: true, binding: 'redis' },
      invalidation: { enabled: false },
      keyVersioning: { enabled: true, legacyFallback: true, readRepair: true },
      stores: { app: { checkperiod: 0, ttlEngine: 'heap', redis: { enabled: true, reuse: true, binding: 'redis' } } },
      ...overrides,
    },
  });
}

class MockResponse extends EventEmitter {
  constructor() {
    super();
    this.statusCode = 200;
    this.headers = new Map();
    this.chunks = [];
    this.headersSent = false;
    this.destroyed = false;
    this.ended = false;
  }
  setHeader(name, value) { this.headers.set(String(name).toLowerCase(), value); }
  getHeader(name) { return this.headers.get(String(name).toLowerCase()); }
  getHeaders() { return Object.fromEntries(this.headers); }
  write(chunk, encoding, callback) {
    this.headersSent = true;
    if (chunk != null) this.chunks.push(Buffer.isBuffer(chunk) ? Buffer.from(chunk) : Buffer.from(String(chunk), typeof encoding === 'string' ? encoding : undefined));
    if (typeof encoding === 'function') encoding();
    else callback?.();
    return true;
  }
  end(chunk, encoding, callback) {
    if (chunk != null) this.write(chunk, encoding);
    this.headersSent = true;
    this.ended = true;
    if (typeof encoding === 'function') encoding();
    else callback?.();
    this.emit('finish');
  }
  body() { return Buffer.concat(this.chunks); }
}

class MockRequest extends EventEmitter {
  constructor(overrides = {}) {
    super();
    Object.assign(this, { method: 'GET', url: '/binary', originalUrl: '/binary', headers: {}, query: {}, params: {} }, overrides);
  }
}

test('configuration deep-normalizes durations without losing nested L2 defaults', () => {
  const configuration = new CacheConfiguration({ stdTTL: '10m', checkperiod: '2m', l2: { batchSize: 7 } });
  assert.equal(configuration.value.stdTTL, 600);
  assert.equal(configuration.value.checkperiod, 120);
  assert.equal(configuration.value.l2.batchSize, 7);
  assert.equal(configuration.value.l2.writeMode, 'async');
  assert.equal(configuration.value.l2.maxPendingWrites, 10_000);
  assert.equal(Object.isFrozen(configuration.value.l2), true);
});

test('stable key serialization is deterministic and bounded for cycles/getters', () => {
  const one = { b: 2, a: 1 };
  const two = { a: 1, b: 2 };
  assert.equal(stableStringify(one), stableStringify(two));
  const cyclic = { name: 'rawnode' };
  cyclic.self = cyclic;
  assert.match(stableStringify(cyclic), /\[Circular\]/);
  let accessed = false;
  const getter = {};
  Object.defineProperty(getter, 'secret', { enumerable: true, get() { accessed = true; return 'no'; } });
  assert.match(stableStringify(getter), /\[Getter\]/);
  assert.equal(accessed, false);
});

test('LFU and memory bounds remain valid after removals and frequency changes', () => {
  const store = new MemoryStore({ policy: 'lfu', maxItems: 2, maxSize: 256, sizeCalculation: 'estimate', lfu: { maxFrequency: 8 } });
  store.set('a', { value: 'a' });
  store.set('b', { value: 'b' });
  for (let index = 0; index < 20; index++) store.get('a');
  store.delete('b');
  store.set('c', { value: 'c' });
  store.set('d', { value: 'd' });
  assert.equal(store.map.size <= 2, true);
  assert.equal(store.assertInvariants(), true);
});

test('timing-wheel due entries can be unscheduled before their budgeted drain', () => {
  const clock = { now: () => 1_000 };
  const wheel = new TimingWheelTTL({ clock, tickMs: 10, wheelSize: 32, overflowSize: 32 });
  try {
    assert.equal(wheel.schedule('due-now', 1_000), true);
    assert.equal(wheel.size(), 1);
    assert.equal(wheel.unschedule('due-now'), true);
    assert.equal(wheel.size(), 0);
  } finally { wheel.close(); }
});

test('timing-wheel event-loop catch-up is capped per scheduler turn', () => {
  const clock = { now: () => 10_000 };
  const wheel = new TimingWheelTTL({
    clock,
    tickMs: 1,
    wheelSize: 32,
    overflowSize: 32,
    catchUpMaxTicks: 3,
    budgetMs: 100,
    maxPerTick: 10_000,
  });
  try {
    wheel.schedule('future', 10_020);
    if (wheel._timer) clearTimeout(wheel._timer);
    wheel._timer = null;
    wheel._nextAt = performance.now() - 1_000;
    wheel._onTick();
    assert.equal(wheel.stats().maxCatchUpTicks, 3);
    assert.ok(wheel.stats().catchUpTicks <= 2);
  } finally { wheel.close(); }
});

test('Redis tag initialization makes the first flush advance generation to two', async () => {
  const redis = new FakeRedis();
  const cache = new RawNodeCache({ redis, checkperiod: 0, ttlEngine: 'heap' });
  try {
    const tags = new CacheTagSet(cache, { localTtlMs: 0 });
    assert.deepEqual(await tags.versions(['users']), [1]);
    const versions = await tags.flush(['users']);
    assert.equal(versions.users, 2);
    assert.deepEqual(await tags.versions(['users']), [2]);
  } finally { await cache.close({ closeRedis: false }); }
});

test('store epochs prevent old Redis values from resurrecting after a logical clear', async () => {
  const redis = new FakeRedis();
  const manager = managerWithRedis(redis);
  try {
    const repository = manager.repository().namespace('products');
    await repository.put('featured', ['one']);
    await manager.store()._flushL2Queue(true);
    const oldPhysical = await repository.key('featured');
    assert.ok(await redis.sendCommand(['GET', manager.store()._l2Key(oldPhysical)]));

    await manager.flushStore('app');
    const newPhysical = await repository.key('featured');
    assert.notEqual(newPhysical, oldPhysical);
    assert.equal(await repository.get('featured'), undefined);
    assert.ok(await redis.sendCommand(['GET', manager.store()._l2Key(oldPhysical)]), 'old value may expire naturally but is unreachable');
  } finally { await manager.close(); }
});

test('versioned repository keys can read and repair legacy physical keys', async () => {
  const redis = new FakeRedis();
  const manager = managerWithRedis(redis);
  try {
    const repository = manager.repository().namespace('legacy');
    const legacy = await repository.legacyKey('answer');
    const primary = await repository.key('answer');
    assert.notEqual(primary, legacy);
    await manager.store().setAsync(legacy, 42, '1m', { waitL2: true });
    assert.equal(await repository.get('answer'), 42);
    await immediate();
    assert.equal(manager.store().get(primary), 42);
  } finally { await manager.close(); }
});

test('L2 envelope preserves a stale window across process-local L1 caches', async () => {
  const clock = { value: 100_000, now() { return this.value; } };
  const redis = new FakeRedis();
  const first = new RawNodeCache({ redis, clock, checkperiod: 0, ttlEngine: 'heap' });
  const second = new RawNodeCache({ redis: redis.share(), clock, checkperiod: 0, ttlEngine: 'heap' });
  try {
    await first.setAsync('shared', { version: 1 }, '1s', { swr: { staleFor: '5s' }, waitL2: true });
    clock.value += 1_500;
    const meta = await second.getAsyncWithMeta('shared', { allowStale: true });
    assert.equal(meta.hit, true);
    assert.equal(meta.stale, true);
    assert.deepEqual(meta.value, { version: 1 });
  } finally {
    await first.close({ closeRedis: false });
    await second.close({ closeRedis: false });
  }
});

test('versioned envelope detects checksum corruption and decodes legacy envelopes', () => {
  const envelope = CacheEnvelope.encode({ payload: Buffer.from('safe'), codecId: 2, checksum: true, writtenAt: 1, freshUntil: 2, staleUntil: 3 });
  const corrupted = Buffer.from(envelope);
  corrupted[corrupted.length - 1] ^= 0xff;
  assert.throws(() => CacheEnvelope.decode(corrupted), /checksum/i);
  const legacy = CacheEnvelope.encodeLegacy(Buffer.from('legacy'), Date.now() + 1000);
  const decoded = CacheEnvelope.decode(legacy);
  assert.equal(decoded.legacy, true);
  assert.equal(decoded.payload.toString(), 'legacy');
});

test('L2 write buffer coalesces same-key mutations and preserves final delete', async () => {
  const redis = new FakeRedis();
  const writer = new L2WriteBuffer(redis, { maxPendingWrites: 100, maxPendingBytes: 1024 * 1024, batchSize: 10, coalesce: true });
  writer.enqueue(['SET', 'key', 'value'], { key: 'key', kind: 'SET' });
  const completed = writer.enqueue(['DEL', 'key'], { key: 'key', kind: 'DEL', wait: true });
  await completed;
  assert.equal(await redis.sendCommand(['GET', 'key']), null);
  assert.equal(writer.snapshot().stats.coalesced, 1);
  await writer.close();
});

test('producer invalidation aborts and prevents a late cache resurrection', async () => {
  const cache = new RawNodeCache({ checkperiod: 0, ttlEngine: 'heap', inflight: { timeoutMs: 1000 } });
  try {
    const pending = cache.getOrFetch('slow', ({ signal }) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => resolve('late'), 100);
      signal.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
    }), '1m');
    await immediate();
    cache.del('slow', { l2: false });
    await assert.rejects(pending, /invalidated|aborted/i);
    assert.equal(cache.has('slow'), false);
  } finally { await cache.close(); }
});

test('distributed leases expose fencing, renewal, ownership and safe release', async () => {
  const redis = new FakeRedis();
  const first = new RedisCacheLock(redis, 'lock:order', '1s');
  const second = new RedisCacheLock(redis.share(), 'lock:order', '1s');
  assert.equal(await first.acquire(), true);
  const firstFence = first.fencingToken;
  assert.equal(await second.acquire(), false);
  assert.equal(await first.extend('2s'), true);
  first.assertOwned();
  assert.equal(await first.release(), true);
  assert.equal(await second.acquire(), true);
  assert.ok(second.fencingToken > firstFence);
  await second.release();
});

test('external Redis clients remain caller-owned during cache shutdown', async () => {
  const redis = new FakeRedis();
  const cache = new RawNodeCache({ redis, checkperiod: 0, ttlEngine: 'heap' });
  await cache.close();
  assert.equal(redis.closed, false);
});

test('route cache captures and replays binary bodies without delaying response completion', async () => {
  const manager = new CacheManager(null, { config: { default: 'app', keyVersioning: { enabled: true }, stores: { app: { checkperiod: 0, redis: false } } } });
  try {
    const middleware = createRouteCacheMiddleware(manager, { ttl: '1m', maxBodyBytes: 1024, vary: [] });
    const bytes = Buffer.from([0, 1, 2, 255, 128]);
    const firstReq = new MockRequest();
    const firstRes = new MockResponse();
    let firstNext = 0;
    await middleware(firstReq, firstRes, () => {
      firstNext++;
      firstRes.setHeader('content-type', 'application/octet-stream');
      firstRes.end(bytes);
    });
    assert.equal(firstNext, 1);
    assert.deepEqual(firstRes.body(), bytes);
    assert.equal(firstRes.getHeader('x-rawnode-cache'), 'MISS');
    await immediate(); await immediate();

    const secondReq = new MockRequest();
    const secondRes = new MockResponse();
    let secondNext = 0;
    await middleware(secondReq, secondRes, () => { secondNext++; });
    assert.equal(secondNext, 0);
    assert.deepEqual(secondRes.body(), bytes);
    assert.equal(secondRes.getHeader('x-rawnode-cache'), 'HIT');
  } finally { await manager.close(); }
});

test('route cache bypasses cookie-bearing requests by default', async () => {
  const manager = new CacheManager(null, { config: { default: 'app', stores: { app: { checkperiod: 0, redis: false } } } });
  try {
    const middleware = createRouteCacheMiddleware(manager, { ttl: '1m' });
    let calls = 0;
    for (let index = 0; index < 2; index++) {
      const req = new MockRequest({ headers: { cookie: 'sid=private' } });
      const res = new MockResponse();
      await middleware(req, res, () => { calls++; res.end('private'); });
    }
    assert.equal(calls, 2);
  } finally { await manager.close(); }
});

test('a HEAD miss cannot poison the corresponding GET response cache', async () => {
  const manager = new CacheManager(null, { config: { default: 'app', stores: { app: { checkperiod: 0, redis: false } } } });
  try {
    const middleware = createRouteCacheMiddleware(manager, { ttl: '1m', vary: [] });
    let calls = 0;
    const headReq = new MockRequest({ method: 'HEAD', url: '/head', originalUrl: '/head' });
    const headRes = new MockResponse();
    await middleware(headReq, headRes, () => { calls++; headRes.end(); });
    await immediate(); await immediate();

    const getReq = new MockRequest({ method: 'GET', url: '/head', originalUrl: '/head' });
    const getRes = new MockResponse();
    await middleware(getReq, getRes, () => { calls++; getRes.end('full-get-body'); });
    assert.equal(calls, 2);
    assert.equal(getRes.body().toString(), 'full-get-body');
  } finally { await manager.close(); }
});

test('route-cache hits honor conditional ETag requests with a bodyless 304', async () => {
  const manager = new CacheManager(null, { config: { default: 'app', stores: { app: { checkperiod: 0, redis: false } } } });
  try {
    const middleware = createRouteCacheMiddleware(manager, { ttl: '1m', vary: [] });
    const firstReq = new MockRequest({ url: '/etag', originalUrl: '/etag' });
    const firstRes = new MockResponse();
    await middleware(firstReq, firstRes, () => {
      firstRes.setHeader('etag', '"rawnode-v1"');
      firstRes.end('cacheable');
    });
    await immediate(); await immediate();

    const secondReq = new MockRequest({
      url: '/etag',
      originalUrl: '/etag',
      headers: { 'if-none-match': '"rawnode-v1"' },
    });
    const secondRes = new MockResponse();
    let nextCalls = 0;
    await middleware(secondReq, secondRes, () => { nextCalls++; });
    assert.equal(nextCalls, 0);
    assert.equal(secondRes.statusCode, 304);
    assert.equal(secondRes.body().length, 0);
    assert.equal(secondRes.getHeader('x-rawnode-cache'), 'HIT');
  } finally { await manager.close(); }
});

test('route cache rejects response Vary fields that are absent from the cache key', async () => {
  const manager = new CacheManager(null, { config: { default: 'app', stores: { app: { checkperiod: 0, redis: false } } } });
  try {
    const middleware = createRouteCacheMiddleware(manager, { ttl: '1m', vary: [] });
    let calls = 0;
    for (let index = 0; index < 2; index++) {
      const req = new MockRequest({ url: '/vary', originalUrl: '/vary', headers: { 'user-agent': `agent-${index}` } });
      const res = new MockResponse();
      await middleware(req, res, () => {
        calls++;
        res.setHeader('vary', 'User-Agent');
        res.end(`body-${index}`);
      });
      await immediate();
    }
    assert.equal(calls, 2);
  } finally { await manager.close(); }
});

test('model adapter caches positive and missing records and invalidates record generations', async () => {
  const manager = new CacheManager(null, { config: { default: 'app', stores: { app: { checkperiod: 0, redis: false } } } });
  let calls = 0;
  class User {
    static collection = 'users';
    static async find(id) { calls++; return id === 'missing' ? null : { _id: id, name: 'Ada' }; }
  }
  try {
    const cache = createModelCache(User, manager.repository(), { negativeTtl: '1m' });
    assert.deepEqual(await cache.find('1'), { _id: '1', name: 'Ada' });
    assert.deepEqual(await cache.find('1'), { _id: '1', name: 'Ada' });
    assert.equal(await cache.find('missing'), undefined);
    assert.equal(await cache.find('missing'), undefined);
    assert.equal(calls, 2);
    await cache.invalidate('1');
    await cache.find('1');
    assert.equal(calls, 3);
  } finally { await manager.close(); }
});

test('view integration registers executable fragment helpers and structural directives', async () => {
  const manager = new CacheManager(null, { config: { default: 'app', stores: { app: { checkperiod: 0, redis: false } } } });
  const helpers = {}; const directives = {};
  const view = {
    helper(name, fn) { helpers[name] = fn; return this; },
    directive(name, fn) { directives[name] = fn; return this; },
  };
  try {
    assert.equal(registerViewCache(view, manager), true);
    let renders = 0;
    assert.equal(await helpers.cache_fragment('hero', '1m', async () => { renders++; return '<h1>RawNode</h1>'; }), '<h1>RawNode</h1>');
    assert.equal(await helpers.cache_fragment('hero', '1m', async () => { renders++; return 'wrong'; }), '<h1>RawNode</h1>');
    assert.equal(renders, 1);
    assert.match(directives.cache("'hero', '1m'"), /__rnCacheFragmentStart/);
    assert.match(directives.endcache(), /__rnCacheFragmentEnd/);
  } finally { await manager.close(); }
});

test('AsyncLocalStorage cache context scopes tenants without mutating the base repository', async () => {
  const manager = new CacheManager(null, {
    config: { default: 'app', stores: { app: { profile: 'compat', checkperiod: 0, redis: false } } },
  });
  try {
    const base = manager.repository().namespace('profiles');
    await manager.runWithContext({ tenant: 'acme', requestId: 'r1', tags: ['request'] }, async () => {
      const current = base.forCurrentContext();
      assert.equal(current.context.tenant, 'acme');
      assert.deepEqual(current.context.tags, ['request']);
      await current.put('user', { id: 1 });
      assert.deepEqual(await manager.forCurrentContext().namespace('profiles').get('user'), { id: 1 });
    });
    assert.equal(base.context.tenant, null);
    assert.equal(await base.get('user'), undefined);
  } finally {
    await manager.close();
  }
});

test('memory-pressure trimming is cooperative, bounded and never invokes forced GC', async () => {
  let samples = 0;
  const cache = new RawNodeCache({
    profile: 'enterprise',
    checkperiod: 0,
    maxItems: 100,
    maxSize: 1024 * 1024,
    memoryPressure: {
      enabled: true,
      heapUsedHighBytes: 1,
      targetRatio: 0.5,
      minEntries: 0,
      maxPerSlice: 2,
      budgetMs: 1,
      cooldownMs: 0,
      sampleEveryWrites: 1000,
      memoryUsage: () => ({ rss: 10_000, heapUsed: 10_000, heapTotal: 20_000, external: 0, arrayBuffers: 0, samples: ++samples }),
    },
  });
  try {
    for (let index = 0; index < 10; index++) cache.set(`pressure:${index}`, { index }, '1m');
    const result = await cache.trimMemory();
    assert.equal(result.pressured, true);
    assert.equal(result.evicted, 5);
    assert.equal(cache.store.map.size, 5);
    assert.equal(cache.getStats().memoryPressureEvictions, 5);
    assert.ok(samples >= 2);
  } finally {
    await cache.close();
  }
});

test('codec worker pool offloads large async L2 encode/decode with bounded lifecycle', async () => {
  const redis = new FakeRedis({ sharedKey: 'codec-workers' });
  const options = {
    profile: 'enterprise',
    checkperiod: 0,
    redis,
    l2Prefix: 'worker:',
    codecWorkers: { enabled: true, size: 1, thresholdBytes: 0, maxQueued: 4, maxQueuedBytes: 1024 * 1024 },
    l2: { writeMode: 'write-through', maxPendingWrites: 8, maxPendingBytes: 1024 * 1024 },
  };
  const writer = new RawNodeCache(options);
  const reader = new RawNodeCache(options);
  try {
    const value = { name: 'RawNode', values: Array.from({ length: 100 }, (_, index) => index) };
    await writer.setAsync('worker-key', value, '1m', { codec: 'json', waitL2: true });
    assert.ok(writer.codecWorkers.snapshot().stats.completed >= 1);
    const loaded = await reader.getAsync('worker-key');
    assert.deepEqual(loaded, value);
    assert.ok(reader.codecWorkers.snapshot().stats.completed >= 1);
  } finally {
    await writer.close({ closeRedis: false });
    await reader.close({ closeRedis: false });
    await redis.quit();
  }
});

test('L2 encryption authenticates envelopes and never stores plaintext values', async () => {
  const redis = new FakeRedis({ sharedKey: 'encrypted-l2' });
  const key = `base64:${Buffer.alloc(32, 7).toString('base64')}`;
  const options = {
    profile: 'enterprise',
    checkperiod: 0,
    redis,
    storeName: 'secrets',
    l2Prefix: 'encrypted:',
    encryption: { enabled: true, key, primaryId: '2026-07', allowPlaintextRead: false },
    l2: { writeMode: 'write-through', maxPendingWrites: 8, maxPendingBytes: 1024 * 1024 },
  };
  const writer = new RawNodeCache(options);
  const reader = new RawNodeCache(options);
  try {
    const value = { token: 'highly-sensitive-value', roles: ['admin'] };
    await writer.setAsync('account', value, '1m', { waitL2: true });
    const raw = await redis.sendCommand(['GET', 'encrypted:account']);
    assert.ok(Buffer.isBuffer(raw));
    assert.deepEqual(raw.subarray(0, CACHE_ENCRYPTION_MAGIC.length), CACHE_ENCRYPTION_MAGIC);
    assert.equal(raw.includes(Buffer.from('highly-sensitive-value')), false);
    assert.deepEqual(await reader.getAsync('account'), value);
    assert.ok(reader.encryption.snapshot().stats.decrypted >= 1);
  } finally {
    await writer.close({ closeRedis: false });
    await reader.close({ closeRedis: false });
    await redis.quit();
  }
});

test('L2 encryption supports key rotation and read-repairs with the primary key', async () => {
  const redis = new FakeRedis({ sharedKey: 'encrypted-rotation' });
  const oldKey = `base64:${Buffer.alloc(32, 3).toString('base64')}`;
  const newKey = `base64:${Buffer.alloc(32, 9).toString('base64')}`;
  const common = {
    profile: 'enterprise',
    checkperiod: 0,
    redis,
    storeName: 'rotating',
    l2Prefix: 'rotate:',
    l2: { writeMode: 'write-through', maxPendingWrites: 8, maxPendingBytes: 1024 * 1024 },
  };
  const oldWriter = new RawNodeCache({
    ...common,
    encryption: { enabled: true, key: oldKey, primaryId: 'old' },
  });
  const rotatedReader = new RawNodeCache({
    ...common,
    encryption: {
      enabled: true,
      primaryId: 'new',
      keys: [
        { id: 'old', key: oldKey },
        { id: 'new', key: newKey, primary: true },
      ],
      readRepair: true,
    },
  });
  try {
    await oldWriter.setAsync('profile', { version: 1 }, '1m', { waitL2: true });
    const before = Buffer.from(await redis.sendCommand(['GET', 'rotate:profile']));
    const beforeIdLength = before[5];
    assert.equal(before.subarray(6, 6 + beforeIdLength).toString(), 'old');

    assert.deepEqual(await rotatedReader.getAsync('profile'), { version: 1 });
    await rotatedReader.drainBackground();
    await rotatedReader._flushL2Queue(true);

    const after = Buffer.from(await redis.sendCommand(['GET', 'rotate:profile']));
    const afterIdLength = after[5];
    assert.equal(after.subarray(6, 6 + afterIdLength).toString(), 'new');
    assert.equal(rotatedReader.getStats().l2EncryptionRepairs, 1);
  } finally {
    await oldWriter.close({ closeRedis: false });
    await rotatedReader.close({ closeRedis: false });
    await redis.quit();
  }
});

test('L2 encryption migrates plaintext entries and preserves entries when a rotation key is unavailable', async () => {
  const redis = new FakeRedis({ sharedKey: 'encrypted-migration' });
  const key = `base64:${Buffer.alloc(32, 5).toString('base64')}`;
  const plain = new RawNodeCache({
    profile: 'enterprise', checkperiod: 0, redis, storeName: 'migration', l2Prefix: 'migration:',
    l2: { writeMode: 'write-through', maxPendingWrites: 8, maxPendingBytes: 1024 * 1024 },
  });
  const encrypted = new RawNodeCache({
    profile: 'enterprise', checkperiod: 0, redis, storeName: 'migration', l2Prefix: 'migration:',
    encryption: { enabled: true, key, primaryId: 'current', allowPlaintextRead: true, readRepair: true },
    l2: { writeMode: 'write-through', maxPendingWrites: 8, maxPendingBytes: 1024 * 1024 },
  });
  try {
    await plain.setAsync('legacy', { migrated: true }, '1m', { waitL2: true });
    assert.deepEqual(await encrypted.getAsync('legacy'), { migrated: true });
    await encrypted.drainBackground();
    await encrypted._flushL2Queue(true);
    const repaired = Buffer.from(await redis.sendCommand(['GET', 'migration:legacy']));
    assert.deepEqual(repaired.subarray(0, CACHE_ENCRYPTION_MAGIC.length), CACHE_ENCRYPTION_MAGIC);

    const unavailable = new CacheEncryption({
      enabled: true,
      key: `base64:${Buffer.alloc(32, 11).toString('base64')}`,
      primaryId: 'other',
      deleteUnreadable: false,
    });
    const cannotRead = new RawNodeCache({
      profile: 'enterprise', checkperiod: 0, redis, storeName: 'migration', l2Prefix: 'migration:',
      encryption: unavailable,
      l2: { writeMode: 'write-through', maxPendingWrites: 8, maxPendingBytes: 1024 * 1024 },
    });
    try {
      const before = Buffer.from(await redis.sendCommand(['GET', 'migration:legacy']));
      assert.equal(await cannotRead.getAsync('legacy'), undefined);
      const after = Buffer.from(await redis.sendCommand(['GET', 'migration:legacy']));
      assert.deepEqual(after, before);
    } finally {
      await cannotRead.close({ closeRedis: false });
      unavailable.close();
    }
  } finally {
    await plain.close({ closeRedis: false });
    await encrypted.close({ closeRedis: false });
    await redis.quit();
  }
});

test('manager propagates encryption, worker and memory policies without freezing secret buffers', async () => {
  const redis = new FakeRedis({ sharedKey: 'manager-encryption' });
  const key = Buffer.alloc(32, 13);
  const manager = managerWithRedis(redis, {
    encryption: { enabled: true, key, primaryId: 'manager' },
    codecWorkers: { enabled: false, thresholdBytes: 1234 },
    memoryPressure: { enabled: false, sampleEveryWrites: 77 },
  });
  try {
    const cache = manager.store('app');
    assert.equal(cache.encryption.enabled, true);
    assert.equal(cache.encryption.primaryId, 'manager');
    assert.equal(cache.options.codecWorkers.thresholdBytes, 1234);
    assert.equal(cache.options.memoryPressure.sampleEveryWrites, 77);
    await cache.setAsync('managed', { secure: true }, '1m', { waitL2: true });
    const raw = Buffer.from(await redis.sendCommand(['GET', cache._l2Key('managed')]));
    assert.deepEqual(raw.subarray(0, CACHE_ENCRYPTION_MAGIC.length), CACHE_ENCRYPTION_MAGIC);
  } finally {
    await manager.close();
    await redis.quit();
  }
});

test('configuration redacts key material and store policy toggles can disable inherited enterprise services', async () => {
  const secret = Buffer.alloc(32, 21);
  const configuration = new CacheConfiguration({
    encryption: { enabled: true, key: secret, primaryId: 'redacted' },
  });
  const json = configuration.toJSON();
  assert.equal(json.encryption.key, '[redacted]');
  assert.equal(JSON.stringify(json).includes(secret.toString('hex')), false);

  const manager = new CacheManager(null, {
    config: {
      default: 'plain',
      encryption: { enabled: true, key: secret, primaryId: 'global' },
      codecWorkers: { enabled: true, thresholdBytes: 0 },
      memoryPressure: { enabled: true, heapUsedHighBytes: Number.MAX_SAFE_INTEGER },
      stores: {
        plain: { checkperiod: 0, redis: false, encryption: false, codecWorkers: false, memoryPressure: false },
      },
    },
  });
  try {
    const cache = manager.store('plain');
    assert.equal(cache.encryption.enabled, false);
    assert.equal(cache.codecWorkers.enabled, false);
    assert.equal(cache.memoryPressure.enabled, false);
  } finally {
    await manager.close();
  }
});

test('encryption rejects duplicate rotation key identities', () => {
  const key = Buffer.alloc(32, 1);
  assert.throws(() => new CacheEncryption({
    enabled: true,
    primaryId: 'same',
    keys: [{ id: 'same', key }, { id: 'same', key: Buffer.alloc(32, 2) }],
  }), /duplicate cache encryption key id/i);
});

test('first-party cache harness advances deterministic TTLs and records lifecycle events', async () => {
  const harness = new CacheHarness({ now: 1_000 });
  const cache = harness.createCache({ redis: false, checkperiod: 0, ttlEngine: 'heap' });
  const recorder = harness.recorder(cache);
  try {
    cache.set('short', 'value', '1s');
    assert.equal(cache.get('short'), 'value');
    await harness.advance(1_001);
    assert.equal(cache.get('short'), undefined);
    assert.equal(recorder.count('set'), 1);
    assert.equal(recorder.count('expired'), 1);
  } finally {
    await harness.close();
  }
});

test('fault injector preserves synchronous dependency methods and injects bounded command failures', async () => {
  const redis = new MemoryRedis();
  const injector = new FaultInjector({ maxRules: 4 }).failNext('GET', Object.assign(new Error('planned outage'), { code: 'PLANNED' }));
  const wrapped = injector.wrap(redis);
  try {
    assert.equal(wrapped.isReady(), true);
    await wrapped.sendCommand(['SET', 'key', 'value']);
    await assert.rejects(wrapped.sendCommand(['GET', 'key']), (error) => error?.code === 'PLANNED');
    assert.equal(await wrapped.sendCommand(['GET', 'key']), 'value');
    assert.deepEqual(injector.snapshot().stats, { matched: 1, failed: 1, delayed: 0, returned: 0, exhausted: 1 });
  } finally {
    await redis.close();
  }
});

test('L2 write-buffer rejection preserves the older coalesced mutation', async () => {
  const redis = new MemoryRedis();
  const buffer = new L2WriteBuffer(redis, {
    maxPendingWrites: 4,
    maxPendingBytes: 128,
    overflow: 'drop-new',
    coalesce: true,
    autoUnref: true,
  });
  try {
    // Hold the queue behind an open circuit so both admissions can be inspected
    // deterministically before the worker flushes them.
    buffer.circuitState = 'open';
    buffer.circuitOpenUntil = Date.now() + 60_000;
    assert.equal(buffer.enqueue(['SET', 'same', 'old']), true);
    const prior = buffer.pendingByKey.get('s:same');
    assert.ok(prior);

    const accepted = buffer.enqueue(['SET', 'same', Buffer.alloc(1_024)]);
    assert.equal(accepted, false);
    assert.equal(prior.cancelled, false);
    assert.equal(buffer.pendingByKey.get('s:same'), prior);
    assert.equal(buffer.length, 1);

    buffer.circuitState = 'closed';
    buffer.circuitOpenUntil = 0;
    await buffer.flush({ drainAll: true });
    assert.equal(await redis.sendCommand(['GET', 'same']), 'old');
  } finally {
    await buffer.close();
    await redis.close();
  }
});

test('L2 open-circuit scheduling uses a delayed timer instead of an immediate spin loop', async () => {
  const redis = new MemoryRedis();
  const buffer = new L2WriteBuffer(redis, {
    maxPendingWrites: 8,
    maxPendingBytes: 8_192,
    circuitOpenMs: 5_000,
    autoUnref: true,
  });
  try {
    buffer.circuitState = 'open';
    buffer.circuitOpenUntil = Date.now() + 5_000;
    buffer.enqueue(['SET', 'delayed', 'value']);
    assert.equal(buffer.scheduled, true);
    assert.equal(buffer._scheduleKind, 'timeout');
    assert.equal(buffer.length, 1);
  } finally {
    await buffer.close();
    await redis.close();
  }
});

test('CacheManager shutdown drains registered background work before closing stores', async () => {
  const manager = new CacheManager(null, { config: { default: 'app', lifecycle: { closeTimeoutMs: 1_000 }, stores: { app: { checkperiod: 0, redis: false } } } });
  manager.store();
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  manager.trackBackground(gate, 'test-gate');
  const closing = manager.close();
  await immediate();
  assert.equal(manager.state, 'closing');
  assert.equal(manager._stores.size, 1);
  release();
  await closing;
  assert.equal(manager.state, 'closed');
  assert.equal(manager._stores.size, 0);
});


test('invalidation envelopes protect reserved transport identity fields from payload spoofing', async () => {
  const root = new MemoryRedis();
  const publisher = root.share();
  const subscriber = root.share();
  const receiverPublisher = root.share();
  const receiverSubscriber = root.share();
  const namespace = 'cache-test:reserved-fields';
  const sender = new RedisCacheInvalidationBus({
    publisher,
    subscriber,
    namespace,
    nodeId: 'sender-node',
  });
  const receiver = new RedisCacheInvalidationBus({
    publisher: receiverPublisher,
    subscriber: receiverSubscriber,
    namespace,
    nodeId: 'receiver-node',
  });

  try {
    await sender.start();
    await receiver.start();
    let delivered = null;
    receiver.onMessage((message) => { delivered = message; });

    await sender.publish('cache:key', {
      schemaVersion: 99,
      id: 'spoofed-id',
      sequence: -1,
      namespace: 'spoofed-namespace',
      type: 'spoofed:type',
      nodeId: 'receiver-node',
      createdAt: 0,
      expiresAt: 1,
      store: 'app',
      key: 'users:1',
    });
    await receiver._receiveChain;

    assert.ok(delivered);
    assert.equal(delivered.schemaVersion, 1);
    assert.notEqual(delivered.id, 'spoofed-id');
    assert.equal(delivered.sequence, 1);
    assert.equal(delivered.namespace, namespace);
    assert.equal(delivered.type, 'cache:key');
    assert.equal(delivered.nodeId, 'sender-node');
    assert.ok(delivered.createdAt > 0);
    assert.ok(delivered.expiresAt > delivered.createdAt);
    assert.equal(delivered.store, 'app');
    assert.equal(delivered.key, 'users:1');
  } finally {
    await Promise.allSettled([sender.stop(), receiver.stop()]);
    assert.equal(publisher.closed, false);
    assert.equal(subscriber.closed, false);
    assert.equal(receiverPublisher.closed, false);
    assert.equal(receiverSubscriber.closed, false);
  }
});

test('invalidation receive backlog is bounded and serial handlers are isolated', async () => {
  const redis = new MemoryRedis();
  const bus = new RedisCacheInvalidationBus({
    publisher: redis.share(),
    subscriber: redis.share(),
    namespace: 'cache-test:bounded-invalidation',
    nodeId: 'local-node',
    maxPendingMessages: 1,
  });
  let release;
  const blocked = new Promise((resolve) => { release = resolve; });
  let handled = 0;

  bus.onMessage(async () => {
    handled++;
    await blocked;
  });

  const envelope = (id) => JSON.stringify({
    schemaVersion: 1,
    id,
    sequence: Number(id.slice(1)),
    namespace: bus.namespace,
    type: 'cache:key',
    nodeId: 'remote-node',
    createdAt: Date.now(),
    expiresAt: Date.now() + 60_000,
    store: 'app',
    key: id,
  });

  bus._handleMessage(envelope('m1'));
  bus._handleMessage(envelope('m2'));
  assert.equal(bus.snapshot().pendingMessages, 1);
  assert.equal(bus.snapshot().stats.rejected, 1);

  release();
  await bus._receiveChain;
  assert.equal(handled, 1);
  assert.equal(bus.snapshot().pendingMessages, 0);
  await bus.stop();
});

test('explicit L1 pruning is cooperative, preserves invariants, and does not require memory-pressure mode', async () => {
  const cache = new RawNodeCache({
    profile: 'enterprise',
    checkperiod: 0,
    ttlEngine: 'heap',
    redis: false,
    maxItems: 1_000,
    maxSize: 8 * 1024 * 1024,
    memoryPressure: false,
  });
  try {
    for (let index = 0; index < 200; index++) cache.set(`prune:${index}`, { index, payload: 'x'.repeat(64) }, '1m');
    const result = await cache.prune({ targetItems: 80, budgetMs: 1, maxPerSlice: 7 });
    assert.equal(result.l2Preserved, true);
    assert.equal(result.before.items, 200);
    assert.equal(result.after.items, 80);
    assert.equal(result.evicted, 120);
    assert.ok(result.yields > 0);
    assert.equal(cache.store.assertInvariants(), true);
    assert.equal(cache._ttlIndex.size, 80);
  } finally {
    await cache.close();
  }
});


test('durable invalidation journal replays the latest bounded window in chronological order', async () => {
  const redis = new MemoryRedis();
  const journal = new RedisCacheInvalidationJournal(redis, {
    stream: 'cache-test:journal-latest',
    maxLength: 100,
  });
  const now = Date.now();
  for (let index = 1; index <= 4; index++) {
    await journal.append({
      schemaVersion: 1,
      id: `event-${index}`,
      sequence: index,
      namespace: 'cache-test:journal',
      type: 'cache:key',
      nodeId: 'remote',
      createdAt: now + index,
      expiresAt: now + 60_000,
      store: 'app',
      key: `k${index}`,
    });
  }

  const entries = await journal.replay({ latest: true, count: 2 });
  assert.deepEqual(entries.map((entry) => entry.envelope.id), ['event-3', 'event-4']);
  assert.equal(journal.snapshot().stats.replayed, 2);
});

test('CacheManager can reconcile recent durable invalidations during bus startup', async () => {
  const root = new MemoryRedis();
  const stream = 'cache-test:manager-replay';
  const namespace = 'cache-test:manager-replay-namespace';
  const journal = new RedisCacheInvalidationJournal(root.share(), { stream, maxLength: 100 });
  const now = Date.now();
  await journal.append({
    schemaVersion: 1,
    id: 'remote-store-generation-7',
    sequence: 1,
    namespace,
    type: 'cache:store',
    nodeId: 'remote-node',
    createdAt: now,
    expiresAt: now + 60_000,
    store: 'app',
    version: 7,
  });

  const app = {
    resolve(key) {
      if (key === 'redis' || key === 'redis.client') return root;
      if (key === 'logger') return { warn() {}, error() {}, info() {} };
      return null;
    },
  };
  const manager = new CacheManager(app, {
    config: {
      profile: 'enterprise',
      default: 'app',
      redis: { enabled: false },
      stores: { app: { checkperiod: 0, ttlEngine: 'heap', redis: false } },
      invalidation: {
        enabled: true,
        namespace,
        nodeId: 'local-node',
        publisher: root.share(),
        subscriber: root.share(),
        journal: {
          enabled: true,
          redis: root.share(),
          stream,
          replayOnStart: true,
          replayLatest: true,
          replayCount: 10,
        },
      },
    },
  });

  try {
    await manager.startInvalidationBus();
    const versions = await manager.epochSet('app').versions('app');
    assert.equal(versions.store, 7);
    assert.equal(manager._bus.snapshot().journal.stats.replayed, 1);
  } finally {
    await manager.close();
  }
});
