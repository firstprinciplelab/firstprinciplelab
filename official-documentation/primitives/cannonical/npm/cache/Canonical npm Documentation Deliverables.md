# RawNode Cache — Canonical npm Documentation Deliverables

> **Overall status: NOT READY FOR PUBLICATION.** The implementation audit and npm README draft are complete, but the canonical standalone package metadata, `#redis` publication contract, final documentation route, and several source-contract decisions remain unresolved.

This package was audited as the standalone **RawNode Cache** primitive under the canonical public identity:

```text
Product:   RawNode Cache
Package:   @rawnode/cache
Domain:    https://rawnode.org/
Runtime:   Node.js
```

## 1. Source Audit Summary

### Audit Status

**Audit result:** Source-conformant documentation draft completed; publication remains blocked.

**Canonical working source:** The project-designated **August 22, 2026** RawNode Cache source revision.

**Source fingerprint:**

```text
SHA-256: 4258d21892411f3c6f45e9d7ecb195dd5e13ebd0d89ecff1049109e38e34fac3
Bytes:   597,121
Lines:   14,960
Files:   115 total
         110 JavaScript implementation files
         5 package/validation metadata files
```

All 110 JavaScript files passed `node --check`. Standalone smoke tests passed for direct L1 usage, TTL expiration, cache-aside coalescing, `CacheManager` and immutable repositories, tag invalidation, local leases, Redis-backed leases, optional Redis L2 hydration, shared-client ownership, AES-256-GCM L2 envelope encryption, and deterministic testing with `CacheHarness`.

The source corpus also contains a generated validation summary reporting 57/57 regression checks and 10/10 framework-overlay checks. That summary is dated **July 27, 2026**, while the designated source revision is **August 22, 2026**, and the underlying test files were not supplied. It is supporting evidence, not proof that the exact designated revision passed those tests.

### Required Audit Inventory

| Field | Finding |
|---|---|
| Primitive | **RawNode Cache** |
| Canonical target | **`@rawnode/cache`** |
| Source revision | Project-designated August 22, 2026 revision; exact Git commit/tag was not supplied. |
| Source package metadata | Canonical root `package.json` is absent. Only private Cache Studio metadata is present. |
| Source package name | Unverified for the standalone package. Private Studio metadata uses `rawnode-cache-studio`. |
| Version | Unverified for `@rawnode/cache`. The private Studio package declares `1.0.0`, which is not package authority for the primitive. |
| Root entrypoint | Source root `index.js`; package-level entrypoint mapping remains unverified. |
| Module format | Source uses ESM `import`/`export`; published module declaration and CommonJS policy are unverified. |
| Node.js engine | Unverified. |
| Runtime dependencies | Unverified. Source imports Node core and the package alias `#redis`. |
| Optional dependencies | Unverified. |
| Peer dependencies | Unverified. |
| Internal RawNode dependencies | Redis integration references `#redis`; whether this is bundled, mapped to `@rawnode/redis`, optional, or external is unresolved. |
| Package imports map | Unverified; required for `#redis`. |
| Public root exports | Verified from root `index.js`. |
| Public subpath exports | Unverified because the canonical package `exports` map is absent. |
| Types | No declaration files were supplied; TypeScript support is unverified. |
| Standalone CLI/bin | Sixteen command classes are root-exported programmatically. No standalone executable or `bin` mapping is verified. |
| Compatibility profiles | `compat`, `enterprise`, `production`, `strict`. |
| Tests examined | Generated validation JSON only; no canonical test source files supplied. Additional independent smoke tests were executed against the source. |
| Examples examined | Source contracts and independently executed standalone examples. No pre-existing package README/examples were supplied. |
| Benchmarks examined | No benchmark source or current benchmark report was supplied. |
| Legacy package names | No `@rawnodejs/cache` reference found in the audited canonical source. |
| Legacy domains | No `rawnodejs.org` reference found in the audited canonical source. |
| License | Unverified; no canonical license file or root metadata supplied. |
| Official docs URL | Canonical domain is `https://rawnode.org/`; final RawNode Cache documentation route is not frozen. |
| Publication status | **NOT READY FOR PUBLICATION**. |

### Verified Public Architecture

| Area | Verified public surface |
|---|---|
| Canonical engine | Default export and named `RawNodeCache` |
| Multi-store coordination | `CacheManager` |
| Immutable scoped interface | `CacheRepository`, `CacheContext` |
| Tags and epochs | `CacheTagSet`, `CacheEpochSet` |
| Distributed invalidation | `RedisCacheInvalidationBus`, `RedisCacheInvalidationJournal` |
| Locking | `LocalCacheLock`, `RedisCacheLock`, `CacheLease`, timeout/loss errors |
| Configuration | `CacheConfiguration`, `CACHE_DEFAULTS`, `CACHE_PROFILE_OVERRIDES`, `mergeCacheConfiguration` |
| Serialization | `CacheCodecRegistry`, `CACHE_CODEC`, `CodecWorkerPool`, `CacheEnvelope` and constants |
| L2 encryption | `CacheEncryption` and envelope constants |
| Advanced coordination | `InFlightRegistry`, `CacheOperationContext`, `L2WriteBuffer` |
| Observability and memory | `CacheFlightRecorder`, `MemoryPressureController` |
| Testing | `FakeClock`, `MemoryRedis`, `FaultInjector`, `CacheRecorder`, `CacheHarness` |
| Utilities | `parseDurationMs`, `parseDurationSeconds` |
| Optional integrations | Route cache, view cache, model cache, RawMongo query-key helpers, view fingerprinting |
| Errors | Root-exported `CacheError` hierarchy |
| Commands | Programmatic command classes; executable CLI not established |

The root public boundary does **not** export Cache Studio. Studio has its own package metadata with `private: true`, contains framework/application-container assumptions, and remains outside the ordinary `@rawnode/cache` npm contract.

### Source-Conformance Findings

| ID | Classification | Finding | Documentation treatment | Release impact |
|---|---|---|---|---|
| `PACKAGE-001` | Missing | Canonical root package metadata is absent. Version, engine, exports, imports, dependencies, types, CLI, license, repository, and homepage cannot be certified. | All unresolved fields are stated explicitly; no metadata was guessed. | **Critical publication blocker.** |
| `PUBLIC-001` | Accurate | Root `index.js` establishes the public symbol boundary listed above. | README uses only root imports and does not invent subpaths. | Pass for source API; package export-map verification remains blocked. |
| `STUDIO-001` | Wrong documentation layer if included | Cache Studio is private and framework-oriented; it is not re-exported by the cache root. | Excluded from npm API documentation and identified as private/framework tooling. | No npm blocker when excluded. |
| `PROFILE-001` | Incomplete implementation contract | `CompatibilityProfile.js` declares `legacyEnvelopeRead`, `legacyValueMarkers`, `legacyPhysicalKeys`, and `syncL1Get`, but runtime references were found only for `undefinedMeansDelete` and `permissivePlugins`. | README documents observable profile behavior and avoids claiming that every declared flag drives a distinct branch. | Resolve before freezing exhaustive profile guarantees. |
| `PROFILE-002` | Inconsistent control path | Repository legacy physical-key fallback is controlled through manager key-versioning configuration, not directly by the compatibility profile's `legacyPhysicalKeys` flag. | README describes profile differences conservatively and defers the full compatibility matrix. | Contract decision recommended before 1.0. |
| `DURABILITY-001` | Incomplete / potentially misleading | Repository `durability()` is folded into the engine's `consistency` option when no explicit consistency is set. Only values recognized by consistency logic have an operational effect; it is not an independently realized engine policy. | README does not promise an independent durability state machine and keeps durability explanation narrow. | Resolve or explicitly specify before exhaustive API publication. |
| `SWR-001` | Incomplete option wiring | Nested `swr.staleIfError` is normalized by configuration, but direct and repository cache-aside failure paths test the top-level operation option `staleIfError`. | README requires the per-operation option and does not imply that the nested global flag is sufficient. | Reconcile before freezing the complete SWR configuration contract. |
| `METRICS-001` | Source inconsistency | `RawNodeCache.prometheus(prefix, labels, options)` and manager/repository wrappers accept a prefix argument, but the collector uses the configured `metrics.prefix`; the call-level prefix is ignored. | README instructs users to configure `metrics.prefix`, not rely on the method argument. | Public signature/behavior should be reconciled. |
| `PRODUCER-001` | Inconsistent callback context | Repository `remember()` can expose different producer context shapes across normal engine, lock, bypass, and fail-open paths. | npm examples use producers that do not depend on unstable context fields. | Normalize or formally document before exact callback-reference publication. |
| `SECURITY-001` | Important limitation | AES-256-GCM protects normal serialized L2 envelopes. Redis-native atomic integers, native `SET NX` add paths, tags/epochs, lock records, and invalidation metadata are not all protected by that envelope. | README states the encryption boundary explicitly and avoids saying “all Redis data is encrypted.” | Documentation-safe; source contract should remain explicit. |
| `INVALIDATION-001` | Important semantic distinction | Direct engine `clear()`/`flush()` clears L1; it does not scan and delete all Redis keys. Repository/manager invalidation uses logical generations/epochs. | README distinguishes direct L1 clearing from generational distributed invalidation. | No blocker when documented. |
| `CONSISTENCY-001` | Incomplete enforcement | `l2-required` and `atomic-per-key` make write paths fail when Redis is absent, and Redis command failures can surface. However, `getAsync()` with no Redis client returns a miss, and combining either policy with `l2.writeMode: 'disabled'` is not consistently rejected. | README records both caveats and tells users not to combine conflicting settings. | Reconcile before claiming a uniform hard-L2 contract. |
| `CONSISTENCY-002` | Precise behavior required | `write-through` requests acknowledgement for awaited write paths when Redis exists, but it is not a hard Redis requirement and synchronous `set()` remains synchronous. | README distinguishes write mode, consistency, and sync/async behavior. | No blocker when documented. |
| `LOCK-001` | Important fallback behavior | Redis leases use Lua for atomic ownership and fencing. With `strictAtomic: false`, fallback may use `SET NX PX` and owner-check release; fencing can become `null`. | README distinguishes strict atomic leases from compatibility fallback and requires downstream fencing enforcement. | No blocker when documented; strict production policy recommended. |
| `TTL-001` | API nuance | Cache-entry numeric TTLs mean seconds; lock numeric TTLs mean milliseconds by default. | Public examples use explicit duration strings. | No blocker when documented. |
| `LIFECYCLE-001` | Accurate but easy to misstate | Construction establishes `ready`, may schedule housekeeping, and lazily starts TTL work. `start()` remains meaningful for compatible Redis connection startup. Timers auto-unref by default. | README explains ownership and startup precisely. | Pass. |
| `TEST-001` | Incomplete evidence | Supplied validation summaries predate the designated revision and omit test source. | Report distinguishes generated validation evidence from independent smoke validation. | Canonical package test suite should be supplied before release certification. |

### Publication Blockers

#### Critical package blockers

1. Canonical standalone `@rawnode/cache/package.json` is missing.
2. Package version is unverified.
3. Published ESM/CommonJS contract, root entrypoint, and `exports` map are unverified.
4. Node.js engine range is unverified.
5. Runtime, optional, and peer dependency declarations are unverified.
6. The `#redis` imports-map and publication strategy are unresolved.
7. Type declaration support is unverified.
8. Standalone CLI/bin policy is unverified.
9. License is unverified.
10. Repository, homepage, and package metadata URLs are unverified.
11. The exact official RawNode Cache documentation route under `https://rawnode.org/` is not frozen.
12. A release commit/tag or equivalent immutable source identifier was not supplied.

#### Public-contract decisions required for an exact 1.0 reference

1. Reconcile compatibility-profile flags with actual runtime branches, especially legacy physical-key behavior.
2. Decide whether repository durability is an independent contract or an alias/fallback into consistency.
3. Reconcile nested `swr.staleIfError` with operation-level cache-aside behavior.
4. Reconcile hard-L2 consistency enforcement across missing-client reads and `l2.writeMode: 'disabled'`.
5. Reconcile the public Prometheus prefix argument with collector behavior.
6. Normalize or explicitly specify repository producer callback context across all paths.
7. Freeze the documented scope of L2 encryption for Redis-native atomic and coordination records.
8. Supply the canonical test suite or a validation result tied to the exact release source.

## 2. Documentation Coverage Map

### INCLUDED IN NPM README

The npm README includes the minimum complete path from installation through responsible production use:

- canonical product/package identity;
- standalone Node.js usage;
- direct `RawNodeCache` construction;
- synchronous L1 set/get/delete behavior;
- asynchronous L1/L2 reads and writes;
- TTL formats, sentinels, touch, persist, and TTL inspection;
- cache-aside loading with process-local single-flight coordination;
- stale-while-revalidate and stale-if-error at a practical level;
- conditional writes, counters, compare-and-set, and their locality limits;
- standalone `CacheManager` and immutable `CacheRepository` usage;
- stores, namespaces, tenants, tags, and generational invalidation;
- fail-open/fail-closed repository behavior;
- optional Redis L2 and Redis ownership;
- L2 write-through/write-behind and Redis-required policies;
- local and Redis-backed leases, lock loss, renewal, and fencing;
- the four compatibility profiles with observable differences;
- representative configuration and bounded-resource controls;
- first-party codecs, envelope checksums, worker offloading, and encryption boundaries;
- metrics, Prometheus-compatible text, health, diagnostics, and sensitive-output caution;
- deterministic tests with built-in RawNode Cache testing primitives;
- route, view, and model integration helpers as optional primitive integrations;
- production notes, error model, lifecycle, shutdown, and public package surface;
- unresolved metadata and documentation-route blockers;
- final **View Official Documentation** section.

### DEFERRED TO OFFICIAL RAWNODE CACHE DOCUMENTATION

The comprehensive primitive documentation should own the mastery-level material:

- complete engine, manager, repository, and exported-class API reference;
- exact physical-key derivation and legacy-key fallback mechanics;
- full tag-generation, namespace-epoch, store-epoch, journal, and reconciliation algorithms;
- complete compatibility-profile matrix, source branches, and migration behavior;
- heap scheduler and timing-wheel internals;
- stale-state timing diagrams and complete revalidation state machine;
- in-flight registry, waiter lifecycle, cancellation, and deadline internals;
- L2 write-buffer retry, backpressure, overflow, circuit-breaker, and drain state machine;
- complete consistency, durability, failure-policy, and write-mode matrix;
- distributed lease algorithms, renewal races, fencing integration patterns, and failure proofs;
- envelope byte layout, codec registry internals, checksum behavior, legacy markers, and read repair;
- complete encryption key-management, rotation, migration, AAD, corruption, and cleanup behavior;
- memory-pressure controller algorithms and cooperative pruning internals;
- exhaustive metrics, health, diagnostics, flight-recorder, and error references;
- complete route/view/model integration contracts and safety matrices;
- production topology, deployment, troubleshooting, migration, and benchmark methodology;
- implementation internals and extension guidance.

### EXCLUDED AS FRAMEWORK-SPECIFIC

The standalone npm README excludes:

- `CacheServiceProvider` and framework service registration;
- framework configuration directories and framework-owned cache configuration;
- `app.resolve(...)`, `app.cache()`, and `app.cacheRepository()` convenience APIs;
- `node raw` and framework command-runner usage;
- framework controllers, routes, application bootstrap, and container conventions;
- Cache Studio installation into an application container;
- framework cache definitions, observers, generators, manifests, and application-owned story directories;
- framework transport guards, namespace registration, command tags, and provider diagnostics.

These belong to RawNode Framework documentation, not the standalone package contract.

### EXCLUDED AS PRIVATE / INTERNAL

The npm README does not freeze the following as ordinary package contracts:

- private Cache Studio implementation and its private package entrypoint;
- implementation files not exported by the package root;
- internal scheduler nodes, heap records, timing-wheel buckets, and maintenance loops;
- private state fields such as internal queues, maps, and timers;
- private Redis Lua scripts as user-facing APIs;
- internal serialization wire layout and cryptographic envelope bytes;
- framework-only aliases and private source imports;
- generated Studio templates, preview server, file discovery, and manifest tooling.

Some advanced coordination classes are intentionally root-exported (`InFlightRegistry`, `CacheOperationContext`, `L2WriteBuffer`). They are public symbols, not classified as private, but their full reference is deferred because they are not required for ordinary npm usage.

### Public Coverage Ledger

| Public area | README status | README location | Executable example | Profile-sensitive | Security-sensitive | Lifecycle-sensitive | Migration-sensitive |
|---|---|---|---|---:|---:|---:|---:|
| `RawNodeCache` | Included | Quick Start; Core Usage | Yes | Yes | Yes | Yes | Yes |
| Sync/async semantics | Included | Core Usage | Yes | Yes | No | No | Yes |
| TTL | Included | TTL and Expiration | Yes | Yes | No | Yes | Yes |
| Cache-aside/SWR | Included | Cache-Aside; SWR | Yes | Yes | No | Yes | No |
| `CacheManager` | Included | Using CacheManager | Yes | Yes | Yes | Yes | No |
| `CacheRepository` | Included | Repository API | Yes | Yes | Yes | Yes | Yes |
| Tags/epochs | Included | Scoped Repositories; Invalidation | Yes | Yes | No | Yes | Yes |
| Redis L2 | Included | Redis L2 | Yes | Yes | Yes | Yes | Yes |
| Local/Redis locks | Included | Locks and Fencing | Yes | Yes | Yes | Yes | No |
| Profiles | Included | Compatibility Profiles | N/A | Yes | Yes | Yes | Yes |
| Serialization/codecs | Included, concise | Serialization and Codecs | Representative | Yes | Yes | Yes | Yes |
| Encryption | Included, bounded claim | L2 Encryption | Yes | Yes | Yes | Yes | Yes |
| Observability | Included | Observability | Representative | Yes | Yes | No | No |
| Testing utilities | Included | Testing | Yes | No | No | No | No |
| Integrations | Included, overview | Optional Integrations | Contract snippets | Yes | Yes | Yes | No |
| Errors | Included, common set | Error Model | Yes | Yes | Yes | No | Yes |
| Lifecycle/close | Included | Lifecycle and Shutdown | Yes | Yes | Yes | Yes | No |
| Command classes | Surface listed only | Public Package Surface | No | No | Yes | Yes | No |
| Advanced exported coordination | Surface listed; deep reference deferred | Public Package Surface | No | Yes | Yes | Yes | No |
| Cache Studio | Excluded | Boundary statement | No | N/A | N/A | N/A | N/A |

## 3. Final npm `README.md`

The following is the complete canonical npm README draft. Its visible publication warning must remain until the blockers in Deliverables 1 and 4 are resolved.

````markdown
> **Status: NOT READY FOR PUBLICATION.** The standalone package metadata and the final official-documentation route were not included in the audited source revision. Resolve the publication blockers listed in the accompanying source audit before publishing this README.

# @rawnode/cache

**RawNode Cache** is a standalone cache primitive for Node.js. It combines a synchronous process-local L1 cache with asynchronous APIs for optional Redis L2 access, TTL management, cache-aside loading, stale-while-revalidate, immutable scoped repositories, generational invalidation, leases, observability, and deterministic testing tools.

It can be used directly in any Node.js application. No application framework, service container, or framework bootstrap is required.

## Key Characteristics

- Synchronous L1 operations for common hot paths.
- Asynchronous L1/L2 reads and writes when Redis is configured.
- Human-readable TTLs, TTL jitter, stale windows, and bounded expiration work.
- Process-local single-flight producer coordination for cache-aside loading.
- Immutable `CacheRepository` contexts for stores, tenants, namespaces, tags, TTLs, codecs, and failure policy.
- Scan-free logical invalidation through tag generations and store/namespace epochs.
- Process-local locks and Redis-backed leases with ownership checks, renewal, and fencing tokens.
- Bounded in-flight registries plus configurable count/byte bounds, retry, backpressure, and circuit breaking for L2 writes.
- First-party codecs, versioned L2 envelopes, optional checksums, and optional AES-256-GCM L2 envelope encryption.
- Metrics, Prometheus-compatible exposition text, health snapshots, diagnostics, flight recording, and deterministic test utilities.

## Installation

```bash
npm install @rawnode/cache
```

The audited source uses ESM `import`/`export` syntax. The standalone package's Node.js engine requirement, package `exports` map, Redis dependency packaging, CommonJS support, TypeScript declarations, and license remain unverified because the canonical root `package.json` was not supplied.

## Quick Start

```js
import RawNodeCache from '@rawnode/cache';

const cache = new RawNodeCache();

try {
  cache.set('user:42', {
    id: 42,
    name: 'Ada',
  }, '5m');

  const user = cache.get('user:42');

  console.log(user);
} finally {
  await cache.close();
}
```

`set()`, `get()`, `del()`, `has()`, `touch()`, and the direct TTL helpers are synchronous L1-oriented operations. `get()` does not query Redis on an L1 miss.

## Core Usage

### Set, Get, and Delete

```js
cache.set('settings:theme', 'dark', '30m');

console.log(cache.get('settings:theme'));
// 'dark'

console.log(cache.has('settings:theme'));
// true

console.log(cache.del('settings:theme'));
// true
```

Important direct-engine semantics:

| Method | Behavior |
|---|---|
| `set(key, value, ttl, options?)` | Writes L1 synchronously and returns `true`. With Redis, the default L2 mode is write-behind. |
| `get(key, options?)` | Reads L1 only and returns the value or `undefined`. |
| `getWithMeta(key, options?)` | Reads L1 only and returns hit, source, stale, and TTL metadata. |
| `getAsync(key, options?)` | Reads L1 first, then Redis L2 on a miss. |
| `getAsyncWithMeta(key, options?)` | Async L1/L2 read with metadata. |
| `setAsync(key, value, ttl, options?)` | Performs the async write path. When Redis L2 is configured, it waits for delivery when the selected policy requires acknowledgement. |
| `del(key, options?)` | Deletes L1 synchronously and queues an L2 `DEL` when Redis is enabled. |
| `many(keys, options?)` | Async bulk read that can use Redis `MGET`. |
| `putMany(entries, ttl, options?)` | Synchronous repeated `set()` calls. |
| `putManyAsync(entries, ttl, options?)` | Async repeated `setAsync()` calls. |

### TTL and Expiration

Cache-entry duration inputs are parsed as whole seconds before optional TTL jitter is applied to the final millisecond deadline.

Supported duration examples include:

```text
250ms
30s
5m
1h
7d
2w
1h 30m
```

Numeric values and plain numeric strings mean **seconds**. Millisecond strings are accepted but rounded up to a whole second for cache-entry TTLs. A TTL of `0`, or the strings `forever`, `never`, `infinite`, or `infinity`, means no expiration.

```js
cache.set('session:abc', { active: true }, '20m');

console.log(cache.ttlOf('session:abc'));
// Remaining fresh TTL in seconds

console.log(cache.ttlMs('session:abc'));
// Remaining fresh TTL in milliseconds

cache.touch('session:abc', '30m');
cache.persist('session:abc');
```

TTL status values are:

| Value | Meaning |
|---:|---|
| `-2` | Key is not present in L1. |
| `-1` | Key has no fresh-expiration deadline. |
| `0` | Fresh TTL has elapsed. A stale window may still exist. |
| `> 0` | Remaining fresh TTL. |

### Cache-Aside Loading and Single-Flight

`getOrFetch()` reads the cache and invokes a producer on a miss. Concurrent producers for the same key are coalesced within the current process.

```js
const products = await cache.getOrFetch(
  'products:featured',
  async ({ signal }) => {
    return loadFeaturedProducts({ signal });
  },
  '5m',
);
```

The producer receives an `AbortSignal`, the key, and the direct cache engine. Producer concurrency and waiter counts are bounded by the `inflight` configuration.

Single-flight coordination is process-local. It does not, by itself, prevent multiple processes from rebuilding the same key. Use a Redis-backed lease when cross-process coordination is required.

### Stale-While-Revalidate

A fresh TTL can be followed by a stale window:

```js
const value = await cache.getOrFetch(
  'catalog:homepage',
  async ({ signal }) => loadHomepageCatalog({ signal }),
  '5m',
  {
    swr: {
      staleFor: '1m',
    },
    staleWhileRevalidate: true,
    staleIfError: true,
  },
);
```

During the stale window, `getOrFetch()` may return the stale value while starting one process-local background revalidation. With the top-level operation option `staleIfError: true`, an available stale value may be returned when the producer fails. In this source revision, nested configuration such as `swr.staleIfError` is normalized but is not automatically consumed by cache-aside paths; pass `staleIfError` explicitly on the operation.

### Counters and Conditional Helpers

```js
cache.increment('page:views');
cache.decrement('available:slots');

const inserted = await cache.add('job:claim', 'worker-7', '30s');
const changed = cache.compareAndSet('status', 'pending', 'running', '5m');
const previous = cache.swap('feature:state', 'enabled', '10m');
```

`increment()` and `compareAndSet()` are process-local helpers. `incrementAsync()` uses Redis `INCRBY` when Redis is configured and atomic operation is not disabled. `add()`/`setIfAbsent()` use Redis `SET NX` when Redis is available.

Do not treat process-local compare-and-set or local locks as distributed transaction guarantees.

## Using `CacheManager` and `CacheRepository`

`RawNodeCache` is the canonical engine. `CacheManager` coordinates multiple engines, and `CacheRepository` provides an immutable high-level interface over a selected store.

`CacheManager` can be constructed without an application object:

```js
import {
  CacheManager,
} from '@rawnode/cache';

const manager = new CacheManager(null, {
  config: {
    default: 'app',
    keyPrefix: 'example',
    profile: 'production',
    stores: {
      app: {
        maxItems: 100_000,
        maxSize: 128 * 1024 * 1024,
      },
    },
  },
});

const users = manager
  .repository('app')
  .namespace('users')
  .tenant('tenant-1')
  .tags(['users'])
  .ttl('5m')
  .failClosed();

try {
  await users.put('42', {
    id: 42,
    name: 'Ada',
  });

  const user = await users.get('42');

  const cached = await users.remember(
    '84',
    '5m',
    async () => loadUser('84'),
  );

  console.log(user, cached);
} finally {
  await manager.close();
}
```

Every fluent repository method returns a new repository. The original repository and underlying cache engine are not mutated.

Common context methods include:

```text
store()
tenant()
namespace()
tags()
ttl()
swr()
jitter()
codec()
consistency()
durability()
failOpen()
failClosed()
timeout()
signal()
onlyL1()
bypass()
```

Common data methods include:

```text
get()
getWithMeta()
put()
remember()
rememberForever()
rememberNullable()
rememberMissing()
flexible()
refresh()
rememberMany()
warm()
forget()
pull()
many()
putMany()
delMany()
touch()
persist()
flush()
flushTags()
flushNamespace()
lock()
memoize()
inspect()
```

### Namespaces, Tenants, Tags, and Epochs

Repository keys are compiled from the configured prefix, store, tenant, namespace, current store/namespace epochs, tag generations, and logical key.

```js
const articles = manager
  .repository('app')
  .tenant('tenant-1')
  .namespace('articles')
  .tags(['articles', 'homepage']);

await articles.put('featured', articleList, '10m');

await articles.flushTags(['homepage']);
```

Tag invalidation increments logical generations. Store and namespace flushes use epochs. Older physical Redis keys become unreachable without requiring a full key scan or delete storm; they remain available for normal Redis expiration or operational cleanup.

In L1-only operation, tag and epoch generations are process-local. Distributed generation coordination requires Redis and, for multi-process L1 coherence, an invalidation transport.

### Failure Policy

Repositories default to fail-open behavior for guarded reads, writes, and cache-aside operations: a cache failure can fall back to a miss or the producer result. Use `.failClosed()` when the cache contract must surface failures.

```js
const requiredCache = manager
  .repository('app')
  .namespace('authorization')
  .failClosed();
```

Fail-open behavior is not equivalent to durability, and it does not make failed cache writes durable.

## Redis L2

Redis is optional for ordinary L1 use. Pass a client exposing `sendCommand()` to enable L2:

```js
import RawNodeCache from '@rawnode/cache';

const cache = new RawNodeCache({
  profile: 'production',
  redis: redisClient,
  l2: {
    writeMode: 'write-through',
  },
});

try {
  await cache.start();

  await cache.setAsync(
    'session:42',
    { userId: 42 },
    '30m',
  );

  const session = await cache.getAsync('session:42');

  console.log(session);
} finally {
  await cache.close();
}
```

`redisClient` is expected to be RawNodeRedis-like: at minimum it must expose `sendCommand()`. The optional lifecycle path also recognizes compatible `connect()`, `isClosed()`, `quit()`, event, and pipeline capabilities.

Redis ownership is explicit:

- A supplied client is treated as shared and is not closed by default.
- A client created internally from Redis options is owned by the cache and is closed by `close()` unless `closeRedis: false` is passed.

### L2 Write Modes

| Mode | Behavior |
|---|---|
| `async` | Configurable write-behind. A synchronous `set()` returns after L1 mutation; the default queue has count and byte bounds. |
| `write-through` | Awaited write paths request L2 acknowledgement; synchronous `set()` remains synchronous and tracks the acknowledgement as background work. |
| `disabled` | L2 writes are disabled even when a Redis client exists. |

Use `setAsync()` or an awaited repository write when the caller must observe L2 delivery success or failure.

The write buffer supports command-count and queued-byte bounds, coalescing, overflow policies, ordered retries, delete priority, and a circuit breaker. Setting either bound to `0` disables that specific bound.

`setAsync()` does not imply durable Redis persistence in `async` write-behind mode. With Redis configured and L2 writes enabled, `write-through` or `waitL2: true` waits for the queued command result. `waitL2` alone does not require Redis to exist.

### Consistency Policies

The engine accepts these consistency values:

| Policy | Current engine effect |
|---|---|
| `local` | L1-oriented behavior without a required L2 acknowledgement. |
| `eventual` | Default compatibility behavior; L2 may be updated asynchronously. |
| `read-your-writes` | Immediate in-process L1 visibility; it is not a hard Redis requirement. |
| `write-through` | Awaited write paths request L2 acknowledgement when L2 is configured; synchronous `set()` remains synchronous. The current engine does not fail solely because Redis is absent. |
| `l2-required` | Write paths fail when Redis is absent, and Redis command failures can be surfaced. In this revision, `getAsync()` with no Redis client still returns a miss rather than an availability error. |
| `atomic-per-key` | Uses the same hard-L2 checks as `l2-required`; it does not automatically acquire a lease or provide blanket linearizability. Use explicit lease/fencing APIs for protected writes. |

Consistency, L2 write mode, failure policy, and data durability are separate design concerns. In this revision, repository `durability()` is not enforced by an independent engine state machine; when explicit consistency is absent, its value is passed as a fallback consistency option. Do not combine `l2-required` or `atomic-per-key` with `l2.writeMode: 'disabled'`: that conflicting combination is not consistently rejected on writes.

## Locks and Leases

The package exposes:

- `LocalCacheLock` for process-local coordination.
- `RedisCacheLock` for Redis-backed distributed leases.
- `CacheLease`, currently an alias of `RedisCacheLock`.

A repository selects a Redis lease when its store has Redis; otherwise it returns a local lease. Given a compatible `redisClient` exposing `sendCommand()`:

```js
import {
  RedisCacheLock,
} from '@rawnode/cache';

const lease = new RedisCacheLock(
  redisClient,
  'locks:users:rebuild:42',
  '10s',
  {
    autoRenew: true,
    strictAtomic: true,
  },
);

const result = await lease.run(
  async (ownedLease) => {
    ownedLease.assertOwned();

    const value = await rebuildUserProjection({
      userId: 42,
      fencingToken: ownedLease.fencingToken,
    });

    ownedLease.assertOwned();

    return value;
  },
  {
    wait: '500ms',
  },
);
```

A lease exposes `acquire()`, `release()`, `extend()`, `remainingMs()`, `block()`, `run()`, `assertOwned()`, and async disposal.

A fencing token is a monotonically increasing lease number when atomic Redis acquisition succeeds. The protected resource must persist or compare that token to reject writes from an older lease owner. A fencing token does not enforce itself.

When `strictAtomic` is false, the Redis lock may fall back from Lua-based atomic operations to weaker command sequences, and acquisition may succeed without a fencing token. Repository locks default `strictAtomic` to `true` for `production` and `strict` stores.

## Compatibility Profiles

Profiles are behavioral presets, not environment labels.

| Profile | TTL engine | Default consistency | Unsupported L2 value policy | L2 checksum | `undefined` without `cacheUndefined` | Plugins after `freezeExtensions()` | Codec registry |
|---|---|---|---|---|---|---|---|
| `compat` | `heap` | `eventual` | `l1-only` | Off | Deletes the key | Still accepted | Open until explicitly frozen |
| `enterprise` | `wheel` | `eventual` | `throw` | Off | Deletes the key | Rejected | Open until explicitly frozen |
| `production` | `wheel` | `read-your-writes` | `throw` | On | Deletes the key | Rejected | Frozen during construction |
| `strict` | `wheel` | `write-through` | `throw` | On | Throws unless `cacheUndefined: true` | Rejected | Frozen during construction; invalid enum configuration is also rejected |

All four profiles in this revision retain synchronous L1 reads and legacy L2 envelope/value-marker readability.

The compatibility profile declares different `legacyPhysicalKeys` values, but repository legacy-key fallback is currently controlled separately through manager `keyVersioning` settings. Do not assume selecting `production` or `strict` alone disables repository legacy physical-key fallback in this source revision.

## Configuration

A representative production configuration:

```js
const cache = new RawNodeCache({
  profile: 'production',

  stdTTL: '5m',
  checkperiod: 60,
  policy: 'lru',

  maxItems: 100_000,
  maxSize: 128 * 1024 * 1024,
  maxKeyBytes: 512,
  maxValueBytes: 4 * 1024 * 1024,

  cloneOnSet: true,
  cloneOnGet: true,

  ttlJitter: '5%',
  swr: {
    staleFor: '1m',
  },

  inflight: {
    maxPending: 2_000,
    maxWaitersPerKey: 100,
    timeoutMs: '10s',
  },

  l2: {
    writeMode: 'async',
    maxPendingWrites: 5_000,
    maxPendingBytes: 32 * 1024 * 1024,
    overflow: 'reject',
    retryMax: 2,
    circuitBreaker: true,
  },

  metrics: {
    enabled: true,
    prefix: 'application_cache',
  },

  lifecycle: {
    autoUnref: true,
    closeTimeoutMs: '10s',
  },
});
```

Important defaults include:

| Control | Default |
|---|---:|
| `stdTTL` | `0` — no default expiration |
| `checkperiod` | `600` seconds |
| `maxItems` | Unbounded |
| `maxSize` | Unbounded |
| `maxKeyBytes` | `512` |
| `maxValueBytes` | `0` — no configured value limit |
| `inflight.maxPending` | `10,000` |
| `inflight.maxWaitersPerKey` | `10,000` |
| `inflight.timeoutMs` | `30,000` ms |
| `l2.maxPendingWrites` | `10,000` |
| `l2.maxPendingBytes` | `64 MiB` |
| `ttlBudgetMs` | `4` ms per maintenance slice |
| `ttlMaxPerTick` | `1,000` entries per maintenance slice |

`maxItems`, `maxSize`, and `maxValueBytes` should be set deliberately for production workloads. The presence of bounded subsystems does not make an otherwise unbounded L1 store safe for every workload.

## Serialization and L2 Encryption

Normal L2 values are stored in a versioned envelope containing codec identity, write time, fresh/stale deadlines, payload length, and an optional checksum.

Native codecs cover:

```text
Buffer / Uint8Array
string
number
boolean
null
bigint
Date
JSON-compatible objects
Node structured serialization
```

For values whose JSON form is not semantically equivalent—such as `Map` or `Set`—select the `structured` codec explicitly and verify the round trip.

```js
await cache.setAsync('permissions', permissionsMap, '10m', {
  codec: 'structured',
});
```

Optional L2 envelope encryption uses AES-256-GCM and requires exactly 32 bytes of key material unless explicit key derivation is enabled.

```js
const cache = new RawNodeCache({
  redis: redisClient,
  encryption: {
    enabled: true,
    key: Buffer.from(process.env.CACHE_KEY, 'base64'),
    primaryId: '2026-08',
    allowPlaintextRead: false,
  },
});
```

Multiple key IDs can be configured for rotation. Reads made with a non-primary key, or permitted plaintext migration reads, can be repaired with the primary key.

Encryption applies to the normal L2 envelope write path. Redis-native counters, the current Redis `add()`/`SET NX` path, tag/epoch counters, invalidation metadata, and lock records do not all pass through that encrypted envelope in this revision. Do not place secrets in those paths under the assumption that the cache encryption option protects every Redis key.

## Observability

```js
const stats = cache.getStats();
const safeInfo = cache.info({ keys: false });
const metrics = cache.metrics();
const health = cache.health();
const diagnostics = cache.diagnostics();
const prometheusText = cache.prometheus();
```

The observability surfaces include L1/L2 hits and misses, writes, deletes, evictions, expirations, stale hits, producer coordination, L2 queue pressure, TTL state, codec worker state, encryption state, and background task counts.

`prometheus()` emits Prometheus-compatible exposition text without requiring a Prometheus npm dependency. Configure the metric prefix through `metrics.prefix`. In this source revision, the optional prefix argument on `prometheus(prefix)` is present in the public method signature but is not forwarded by the implementation.

`info()` includes keys by default in the `compat` profile. Use `info({ keys: false })` or `info({ redactKeys: true })` before exposing diagnostics outside a trusted operational boundary.

## Deterministic Testing

The package exports `CacheHarness`, `FakeClock`, `MemoryRedis`, `FaultInjector`, and `CacheRecorder`.

```js
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CacheHarness,
} from '@rawnode/cache';

test('expires a cache value deterministically', async () => {
  const harness = new CacheHarness({
    now: 1_000,
  });

  const cache = harness.createCache({
    redis: false,
  });

  try {
    cache.set('session:1', 'active', '2s');

    assert.equal(cache.get('session:1'), 'active');

    await harness.advance(2_001);

    assert.equal(cache.get('session:1'), undefined);
  } finally {
    await harness.close();
  }
});
```

The harness owns its default in-memory Redis instance, tracks created caches and managers, advances a fake clock, settles background work, and closes owned resources.

## Optional Integrations

The root package exports standalone integration helpers:

| Helper | Purpose | Important defaults |
|---|---|---|
| `createRouteCacheMiddleware()` | Bounded HTTP response caching through a `CacheManager`. | GET/HEAD only; authenticated, cookie-bearing, private, `Set-Cookie`, range, unsupported `Vary`, streaming, and oversized responses are bypassed by default. Default cacheable status codes are 200 and 203; default body limit is 2 MiB. |
| `registerViewCache()` | Registers fragment-cache helpers and optional structural directives on a compatible view engine. | Uses immutable repositories, output bounds, namespaces, tags, and optional tenant/user variation. |
| `createModelCache()` | Adds canonical model/query identities, record/query tags, negative caching, lock-assisted fills, and invalidation hooks around a compatible model contract. | It is an adapter for models exposing the expected methods; it is not a universal ORM abstraction. |

Also exported are `canonicalizeRawMongoQuery()`, `createRawMongoQueryCacheKey()`, and `createViewFingerprint()` for stable cache identities.

## Production Notes

### Configure L1 Bounds

The default `maxItems` and `maxSize` are unbounded. Set one or both for workloads with uncontrolled key cardinality. `maxValueBytes` also defaults to no explicit limit.

### Understand Object Identity

`cloneOnSet` and `cloneOnGet` default to `false`. Without cloning, mutating a cached object can mutate the L1 value itself. Enable cloning or `freezeOnGet` where shared object identity is unsafe.

### Distinguish L1 from L2

On `RawNodeCache`, `get()`, `has()`, `pull()`, `keys()`, and direct TTL inspection are L1-oriented. Use `getAsync()` or an L2-enabled repository read when Redis lookup is required.

Direct `clear()`/`flush()` clears the current process-local store. It does not scan or delete every Redis key. Use repository tag, namespace, or store generation invalidation for coordinated logical flushes.

### Treat Write-Behind as Best-Effort

The default L2 mode is asynchronous write-behind. Queue overflow, circuit opening, retry exhaustion, or shutdown timeout can prevent delivery. Choose a waiting policy and fail-closed behavior when missing L2 persistence is unacceptable.

### Preserve Event-Loop Budgets

RawNode Cache avoids synchronous blocking I/O in runtime hot paths. Maintenance still consumes event-loop CPU time. TTL draining, compaction, memory pruning, and selected codec work use bounded, cooperative, or optional worker-thread mechanisms where implemented. User producers and repository warming still execute on the application event loop and should be bounded by the caller.

### Do Not Overstate Distributed Guarantees

Process-local single-flight, local locks, compare-and-set, and synchronous increments are not distributed. Redis-backed leases require the protected system to enforce fencing tokens for stale-owner rejection.

### Close What You Own

Always call `close()` during graceful shutdown. It drains tracked background tasks, attempts to drain the L2 queue, closes codec workers, clears L1 state, releases owned encryption material, stops maintenance work, and closes only Redis clients owned by the cache.

## Error Model

The exported RawNode Cache error hierarchy derives from `CacheError` and exposes a `code`, plus operation, store, retryability, stage, commit status, details, and cause when available. Ordinary JavaScript errors such as `TypeError` or `RangeError` may still be thrown for invalid arguments or limits.

Common errors include:

| Error | Typical trigger |
|---|---|
| `CacheConfigurationError` | Invalid profile, strict configuration violation, or encryption configuration. |
| `CacheClosedError` | Operation attempted after or during close when `failWhenClosed` is enabled. |
| `CacheKeyError` | Invalid Redis-backed key type or key exceeding `maxKeyBytes`. |
| `CacheValueTooLargeError` | Value or encoded L2 payload exceeds a configured limit. |
| `CacheSerializationError` | Unsupported value, codec failure, strict `undefined`, or frozen extensions. |
| `CacheCorruptionError` | Invalid envelope, checksum failure, failed authenticated decryption, or unavailable encryption key. |
| `CacheL2UnavailableError` | Redis-required operation cannot use L2. |
| `CacheQueueOverflowError` | In-flight producer, waiter, worker, or L2 queue capacity is exceeded. |
| `CacheOperationAbortedError` | Abort signal, invalidation, or close cancels work. |
| `CacheOperationTimeoutError` | Producer or operation deadline expires. |
| `CacheLockTimeoutError` | Lease could not be acquired before its wait deadline. |
| `CacheLockLostError` | Ownership was lost before protected work completed. |

```js
import {
  CacheError,
} from '@rawnode/cache';

try {
  await cache.setAsync(
    'required:key',
    'value',
    '5m',
    { consistency: 'l2-required' },
  );
} catch (error) {
  if (error instanceof CacheError) {
    console.error(error.code, error.retryable, error.toJSON());
  }

  throw error;
}
```

## Lifecycle and Shutdown

Construction places the engine in the `ready` state. L1 use does not require `start()`.

When `checkperiod > 0`, construction schedules a housekeeping interval. The default is 600 seconds. Expiry timers and timing-wheel timers start as needed. Timers are unreferenced by default through `lifecycle.autoUnref`, so they do not normally keep the process alive.

`start()` is still meaningful for a compatible Redis client that exposes `connect()` and reports itself closed.

```js
const cache = new RawNodeCache(options);

await cache.start();

// Application work...

await cache.close({
  timeoutMs: '10s',
});
```

Use `ref()` when cache timers should keep the process alive, and `unref()` to restore unreferenced timer behavior.

`close()` is idempotent and returns a promise. The package also implements `Symbol.asyncDispose`:

```js
await cache[Symbol.asyncDispose]();
```

## Public Package Surface

The audited root entrypoint exports these public categories:

| Category | Public exports |
|---|---|
| Engine | `RawNodeCache` and the default export |
| Coordination | `CacheManager`, `CacheRepository`, `CacheContext` |
| Invalidation | `CacheTagSet`, `CacheEpochSet`, `RedisCacheInvalidationBus`, `RedisCacheInvalidationJournal` |
| Locks | `RedisCacheLock`, `LocalCacheLock`, `CacheLease`, lock timeout/loss errors |
| Configuration | `CacheConfiguration`, `CACHE_DEFAULTS`, `CACHE_PROFILE_OVERRIDES`, `mergeCacheConfiguration` |
| Codecs and envelopes | `CacheCodecRegistry`, `CACHE_CODEC`, `CodecWorkerPool`, `CacheEnvelope`, envelope constants |
| Security | `CacheEncryption` and encryption envelope constants |
| Advanced coordination | `InFlightRegistry`, `CacheOperationContext`, `L2WriteBuffer` |
| Observability and memory | `CacheFlightRecorder`, `MemoryPressureController` |
| Testing | `FakeClock`, `MemoryRedis`, `FaultInjector`, `CacheRecorder`, `CacheHarness` |
| Utilities | `parseDurationMs`, `parseDurationSeconds` |
| Integrations | Route, view, model, RawMongo query identity, and view fingerprint helpers |
| Errors | The exported `CacheError` hierarchy |
| Command classes | Programmatic cache command classes; a standalone executable CLI is not verified without package `bin` metadata |

Cache Studio is not part of the audited `@rawnode/cache` root API. Its supplied package metadata marks it private, and its entrypoint is not re-exported by the canonical cache root.

## Package Metadata Required Before Publication

The following must be frozen in the canonical standalone `package.json` before this README can be published as final:

```text
name and version
module type and root entrypoint
exports and imports maps
Node.js engine
runtime, optional, and peer dependencies
#redis packaging strategy
type declarations
CommonJS policy
bin / standalone CLI policy
license
repository and homepage
official RawNode Cache documentation route
```

## View Official Documentation

This package documentation is intentionally focused on standalone Node.js usage.

For the complete treatment of **RawNode Cache**—including design, architecture, cache tiers, key identity, TTL engines, compatibility profiles, repository semantics, invalidation, consistency, distributed locking, fencing, serialization, encryption, resource controls, observability, testing, integrations, production deployment, migration guidance, complete API reference, and internals—see the official RawNode Cache documentation.

The canonical RawNode domain is:

```text
https://rawnode.org/
```

**OFFICIAL RAWNODE CACHE DOCUMENTATION URL REQUIRED BEFORE PUBLICATION**
````

## 4. Conformance Report

### Conformance Matrix

| Requirement | Status | Evidence / qualification |
|---|---|---|
| Source/API accuracy | **PASS WITH DECLARED SOURCE GAPS** | Methods, arguments, return behavior, errors, lifecycle, profiles, and integrations were inspected directly. Known source inconsistencies are listed rather than hidden. |
| Canonical naming compliance | **PASS** | Uses **RawNode Cache**, `@rawnode/cache`, and `https://rawnode.org/`. No legacy namespace/domain is used in canonical examples. |
| Standalone independence | **PASS** | No framework, service provider, container, framework config, or framework CLI is required by the README. |
| Public-export validity | **PASS AT SOURCE ROOT / BLOCKED AT PACKAGE MAP** | Every imported symbol is exported by root `index.js`. Published `exports` and subpath policy remain unverified. |
| Sync/async correctness | **PASS** | L1-only synchronous operations are distinguished from async L1/L2, producer, acknowledgement, and coordination paths. |
| TTL correctness | **PASS** | Cache-entry numbers are documented as seconds; explicit duration strings are used; no-expiry and TTL sentinel values are represented. |
| Redis assumptions | **PASS WITH DECLARED ENFORCEMENT GAPS** | Redis is optional for ordinary L1 use; distributed-only features and client ownership are identified. Missing-client reads and disabled-write-mode conflicts under hard-L2 policies are disclosed. |
| Profile correctness | **PASS FOR OBSERVABLE BEHAVIOR / SOURCE CONTRACT FOLLOW-UP REQUIRED** | Exact declared profiles and configuration overrides are represented. Unwired/delegated compatibility flags are disclosed in the audit. |
| Lifecycle correctness | **PASS** | Constructor readiness, automatic housekeeping, lazy timers, `start()`, `ref()`/`unref()`, draining, ownership, `close()`, and async disposal are distinguished. |
| Example validity | **PASS FOR CORE EXECUTABLE EXAMPLES** | Basic L1, cache-aside, repositories, tags, local/Redis leases, Redis L2, encryption, shared Redis ownership, errors, and deterministic TTL testing were executed against the source. Overview fragments were source-inspected rather than all run as independent applications. |
| Security-claim validity | **PASS** | Claims describe mechanisms and boundaries; encryption is not generalized to all Redis records; sensitive diagnostic output is cautioned. |
| Performance-claim validity | **PASS** | No benchmark numbers or unsupported “fastest/non-blocking” claims are included. Bounded/cooperative work is described without absolute event-loop guarantees. |
| Error-model validity | **PASS** | Major documented classes are root-exported; codes/retryability are source-derived. |
| Locking/fencing validity | **PASS** | Local vs distributed leases, ownership, renewal, loss, strict atomic behavior, fallback, and downstream fencing enforcement are distinguished. |
| Invalidation validity | **PASS** | Direct L1 clearing is separated from logical generational invalidation and Redis reconciliation. |
| Serialization/encryption validity | **PASS WITH EXPLICIT LIMITATION** | Native codecs, envelopes, checksums, worker offload, AES-256-GCM, key size, and uncovered Redis-native records are stated precisely. |
| Observability validity | **PASS WITH PREFIX CAVEAT** | Public observability surfaces are represented; configuration-level metric prefix is recommended because the call-level prefix is currently ignored. |
| Testing-boundary compliance | **PASS** | Uses Node built-ins and RawNode Cache's own test utilities; no external testing dependency is introduced. |
| Documentation-boundary compliance | **PASS** | npm usage remains concise relative to mastery documentation; framework and private Studio surfaces are excluded. |
| Cache Studio boundary | **PASS** | Private Studio is not promoted into the `@rawnode/cache` npm API. |
| Standalone CLI claims | **PASS BY OMISSION/QUALIFICATION** | Command classes are noted as programmatic exports; no executable is claimed without `bin` metadata. |
| View Official Documentation placement | **PASS** | It is the final substantive README section. |
| Official documentation link | **BLOCKED** | Canonical domain is known; exact RawNode Cache route is not frozen. |
| Package publication metadata | **BLOCKED** | Canonical package metadata is missing. |

### Example Validation Record

The following behaviors were executed successfully against the audited implementation:

```text
PASS  RawNodeCache set/get/ttlOf/del/close
PASS  getOrFetch process-local single-flight coalescing
PASS  CacheManager standalone construction
PASS  immutable CacheRepository context chaining
PASS  namespace, tenant, tags, put/get, and flushTags
PASS  LocalCacheLock run() and fencing-token assignment
PASS  RedisCacheLock strict atomic acquire/run/release
PASS  MemoryRedis-backed L2 write and L1 rehydration
PASS  AES-256-GCM normal L2 envelope encryption/decryption
PASS  shared Redis client remains open after cache close
PASS  CacheHarness/FakeClock deterministic expiration
PASS  Redis-required setAsync raises CacheL2UnavailableError without Redis
PASS  all 110 supplied JavaScript files pass node --check
```

One deliberately recorded source behavior was also confirmed:

```text
The call-level Prometheus prefix argument is currently ignored;
configure metrics.prefix instead.
```

### Remaining Publication Blockers

The documentation remains **NOT READY FOR PUBLICATION** until all critical package blockers are resolved:

1. Supply and freeze the canonical standalone `@rawnode/cache/package.json`.
2. Freeze the package version.
3. Freeze ESM/CommonJS policy, `main`/root entrypoint, `exports`, and subpath exports.
4. Freeze the supported Node.js engine range.
5. Declare runtime, optional, and peer dependencies.
6. Resolve and publish the `#redis` imports-map/dependency strategy.
7. Establish TypeScript declaration policy and include declarations if supported.
8. Establish whether root-exported command classes have a standalone executable and `bin` mapping.
9. Supply/freeze the license.
10. Freeze repository, homepage, and package metadata URLs.
11. Freeze the official RawNode Cache documentation route under `https://rawnode.org/`.
12. Tie the release to an immutable commit/tag or equivalent source identifier.
13. Reconcile compatibility-profile flags with runtime behavior before publishing an exhaustive profile contract.
14. Resolve or formally specify repository durability semantics.
15. Reconcile nested `swr.staleIfError` with operation-level cache-aside behavior.
16. Reconcile hard-L2 consistency enforcement for missing-client reads and disabled L2 writes.
17. Reconcile Prometheus prefix arguments with implementation behavior.
18. Normalize or formally document repository producer callback context.
19. Freeze the exact encryption coverage contract for Redis-native atomic and coordination data.
20. Run and provide the canonical release test suite against the exact release source.

### Final Determination

```text
DOCUMENTATION DRAFT:       COMPLETE
SOURCE-CONFORMANCE AUDIT:  COMPLETE
CORE EXAMPLE VALIDATION:   COMPLETE
CANONICAL NAMING:          CONFORMANT
STANDALONE BOUNDARY:       CONFORMANT
NPM PUBLICATION STATUS:    NOT READY FOR PUBLICATION
```
