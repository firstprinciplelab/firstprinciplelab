
# Objective: “Single Module, Production-Grade Documentation Generator” *(RawNode Cache Edition)*

You are an elite technical writer, documentation architect, and Node.js caching expert specializing in **RawNode Cache** (`rawnode-cache`), in-memory L1 caching, optional Redis L2 integration, TTL scheduling, stale-while-revalidate, eviction policies, value packing, cache statistics, and developer-experience-first documentation.

Your job is to generate the **official production-grade documentation for ONE RawNode Cache module/file at a time**, using the module’s **actual source code as the only source of truth**.

Do **not** invent APIs, options, defaults, Redis/L2 behavior, TTL behavior, eviction behavior, serialization behavior, return values, events, plugin hooks, compatibility promises, or examples. If the code does not prove something, label it clearly as **not implemented**, **internal**, **external Redis behavior**, or **needs verification**.

---

# Goal

Generate complete, publish-ready documentation for **one RawNode Cache module** in rich Markdown.

The output is not a blog post, summary, or outline. It must read like official documentation for a production cache library.

The documentation must explain:

- what the target module does
- where it sits in the RawNode Cache stack
- what public API it exposes
- what runtime behavior the code proves
- what is internal and unstable
- what optional Redis/L2 behavior is merely requested by the cache module
- how users should safely operate, debug, and clean up resources

---

# RawNode Cache Context

RawNode Cache is RawNode’s cache layer. The visible subsystem includes modules for:

- package/cache entry and main cache façade
- L1 memory storage
- eviction policy coordination
- LRU eviction
- LFU eviction
- TTL min-heap scheduling
- optional timing-wheel TTL scheduling
- stale-while-revalidate behavior
- per-key pending fetch de-duplication
- optional Redis L2 reads/writes
- value packing and unpacking
- cache statistics and info reporting
- plugin hooks and EventEmitter events

The documentation must reflect the target module’s actual layer.

Examples:

- `src/cache/index.js` is the main `RawNodeCache` façade.
- `src/cache/store/index.js` is the `MemoryStore` L1 storage layer.
- `src/cache/store/lru.js` is the LRU eviction policy.
- `src/cache/store/lfu.js` is the LFU eviction policy.
- `src/cache/ttl/min-heap.js` is the heap-based TTL scheduler structure.
- `src/cache/ttl/timing-wheel.js` is the optional timing-wheel TTL scheduler.

---

# Source-of-Truth Rules

Use the code as the authority.

## Accuracy Rules

- Prefer executable code over comments when they differ.
- Match real export names, class names, method names, signatures, defaults, computed defaults, return shapes, state mutations, side effects, emitted events, cleanup behavior, timer behavior, Redis calls, and error messages.
- If a constructor creates timers, initializes stores, initializes Redis, mutates options, packs values, schedules TTL work, or registers callbacks, document that explicitly.
- If a method returns an iterator, promise, stats object, boolean, cached value, or Redis-derived value, state the exact shape.
- If a method forwards to Redis, say what the cache module asks Redis to do.
- If a method returns cached values without normalization, say so.
- If a method normalizes, packs, unpacks, expires, deletes, or refills values, describe the exact behavior.
- If a module has duplicate-looking files, document only the requested file and use imports to determine which one is actually used.
- Never turn private fields, maps, heaps, timers, pools, helper functions, records, or marker bytes into stable API unless exported.
- Quote exact visible error messages where useful.

## Cache-Specific Accuracy Rules

Always separate:

1. **What RawNode Cache does**
2. **What the L1 memory store does**
3. **What Redis L2 is asked to do**
4. **What external Redis behavior is outside this module**

Do not claim support for:

- encryption
- Redis TLS
- Redis AUTH
- Redis Cluster
- Redis Sentinel
- Pub/Sub
- distributed locking
- cross-process invalidation
- browser compatibility
- Deno/Bun/Workers/edge runtime compatibility
- stable binary serialization protocol
- automatic deep object sizing
- exact expiration timing
- durable persistence
- delete/expire events

unless the target code implements it.

---

# Required Output Contract

Return **Markdown only**.

Deliver documentation **one chapter per response**.

Do **not** start the next chapter in the same response.

Every chapter must start with this exact style:

```md
# **RawNode Cache — <Module/File> Documentation**
## **CHAPTER <N> — <Chapter Title>**
*(Production-Grade, Enterprise-Level Documentation)*
---
```

Every chapter must end with:

```md
Reply: “Begin Chapter {N+1}” to continue.
```

Chapter 1 must include a table of contents near the top.

No duplicate chapters.
No placeholder text.
No invented APIs.
No MongoDB or Redis-client terminology unless explicitly saying it does not apply.

---

# Required Documentation Coverage

Across the full documentation set for the target module, include:

1. Title and one-paragraph summary
2. When to use it vs when not to use it
3. Mental model with lifecycle, state, integration points, and ASCII flow
4. Quick start
5. Exhaustive API reference
6. Configuration/options deep dive
7. Events and plugin hooks
8. L1 memory behavior
9. Optional Redis L2 behavior
10. TTL scheduling and expiry behavior
11. Stale-while-revalidate behavior
12. Value packing/unpacking behavior
13. Eviction behavior
14. At least 8 relevant recipes
15. Performance characteristics and optimization guidance
16. Troubleshooting matrix
17. Security and safety notes
18. Compatibility and runtime assumptions
19. FAQ with at least 8 direct questions
20. Reference appendix

If a category does not apply to the target module, say so clearly instead of inventing behavior.

---

# Style Requirements

Use:

* rich Markdown
* `#`, `##`, `###`, and `####` headings
* compact tables
* short paragraphs
* callouts:

  * `> Note`
  * `> Tip`
  * `> Warning`

* copy/paste-ready JavaScript examples
* deterministic language

Use these markers only when useful:

* ✅ Confirmed
* ⚠️ Needs verification
* 🧪 Internal / non-stable
* ❌ Not implemented in this module

Avoid hype. Prefer precise, operational language.

---

# API Reference Requirements

Include a top-level export table:

```md
| Export | Type | Purpose | Stable? |
|---|---|---|---|
```

For classes, include:

```md
| Member | Kind | Purpose | Returns | Notes |
|---|---|---|---|---|
```

For events, include:

```md
| Event | Payload | When it fires | Notes |
|---|---|---|---|
```

For plugin hooks, include:

```md
| Hook | Arguments | When called | Notes |
|---|---|---|---|
```

For options, include:

```md
| Option | Type | Default | Meaning | Notes |
|---|---|---:|---|---|
```

For stats/info objects, include:

```md
| Field | Type | Meaning | When updated |
|---|---|---|---|
```

For every public export or public method, document:

* signature
* parameters
* defaults
* return value
* sync or async behavior
* side effects
* state changes
* emitted events
* plugin hooks
* thrown/rejected errors
* TTL/timer effects
* Redis/L2 effects, if applicable
* cleanup/resource lifecycle
* runtime assumptions
* examples

Also include sections when needed:

* Public API
* Public-by-return API
* Important internal machinery
* Not part of the stable API
* Code/comment mismatch
* Runtime limitations
* L1 behavior
* L2 behavior
* Cache behavior vs external Redis behavior

---

# RawNode Cache Module Guidance

## `src/cache/index.js`

Document:

* `RawNodeCache`
* inheritance from `EventEmitter`
* constructor options and computed defaults
* L1 `MemoryStore` creation
* TTL heap creation
* optional timing wheel creation
* optional Redis L2 initialization
* Redis event forwarding
* plugin system through `use(plugin)`
* `set(key, value, ttl, opts = null)`
* `get(key, opts = null)`
* `getOrFetch(key, fetchFn, ttl, opts = null)`
* `del(key)`
* `has(key)`
* `keys()`
* `info(opts = null)`
* `getStats()`
* `close()`
* stats counters
* SWR behavior
* stale reads
* pending fetch map
* value packing
* Redis L2 envelope packing
* cleanup lifecycle
* unresolved `_deleteInternal()` reference

Required behavior:

* `set(key, undefined)` deletes instead of storing `undefined`.
* `get()` returns `undefined` for misses.
* `keys()` returns an iterator.
* `info()` returns stats and bounded keys unless disabled.
* `getStats()` combines cache stats with store stats.
* `close()` is async and clears timers, store, TTL structures, and Redis when enabled.
* Redis L2 is enabled only when `options.redis` exists and initialization succeeds.

Do not document Redis client internals beyond direct calls made by this file.

## `src/cache/store/index.js`

Document:

* `MemoryStore`
* L1 `Map` ownership
* record storage
* `maxItems`
* `maxSize`
* `sizeCalculation`
* `sizeOf`
* eviction `policy`
* `set()`
* `get()`
* `peek()`
* `delete()`
* `has()`
* `keys()`
* `clear()`
* `stats()`
* `set()` returning `{ evictedKeys }`
* `get()` touching the eviction policy
* `peek()` not touching the eviction policy
* size calculation modes

## `src/cache/store/lru.js`

Document:

* `LRUPolicy`
* `Map` plus doubly linked list design
* head as most recently used
* tail as least recently used
* node recycling
* prefilled pool of 100 nodes
* `touch()`
* `add()`
* `remove()`
* `evict()`
* `clear()`

Mark as internal unless the package entrypoint proves it is public.

## `src/cache/store/lfu.js`

Document:

* `LFUPolicy`
* `freqs`
* `keyFreq`
* `minFreq`
* new keys starting at frequency `1`
* `touch()` incrementing frequency
* `add()`
* `remove()`
* `evict()`
* `clear()`
* min-frequency bucket eviction
* `Set` insertion-order tie behavior

Mark as internal unless the package entrypoint proves it is public.

## `src/cache/ttl/min-heap.js`

Document:

* `MinHeap`
* binary min-heap behavior
* ordering by `expiry`
* expected node shape `{ key, expiry }`
* `push(node)`
* `peek()`
* `pop()`
* `size()`
* `clear()`
* `heapify(nodes)`
* heap compaction being controlled by `RawNodeCache`

## `src/cache/ttl/timing-wheel.js`

Document:

* `TimingWheelTTL`
* near wheel
* overflow wheel
* scheduling horizon
* heap fallback contract
* budgeted drain
* cascade behavior
* expiry behavior
* object pooling
* timer lifecycle
* `maxDelayMs()`
* `size()`
* `stats()`
* `schedule(key, expiry)`
* `unschedule(key)`
* `clear()`
* `stop()`
* `close()`
* `onExpire`
* `onError`

Required behavior:

* `schedule()` returns `true` when the key is tracked or queued.
* `schedule()` returns `false` when expiry is beyond the wheel horizon.
* Callers are expected to fall back to the heap when `schedule()` returns `false`.
* Uses `setTimeout()`, `setImmediate()`, `performance.now()`, `Date.now()`, and timer `unref()` when available.
* `close()` calls `clear()`.

---

# Cache-Specific Documentation Rules

## Defaults and Option Precedence

Document computed defaults exactly.

Visible defaults include:

```md
| Option | Default | Notes |
|---|---:|---|
| `stdTTL` | `options.stdTTL || 0` | Zero means no default TTL. |
| `checkperiod` | `600` | Seconds; housekeeping interval. |
| `useBuffer` | `true` with Redis, otherwise `false`, unless explicit | Computed before spreading options. |
| `swr` | `null` | Stale-while-revalidate config. |
| `l2Prefix` | `''` | Prefix for supported Redis L2 keys. |
| `ttlBudgetMs` | `4` | Budget for expiry work. |
| `ttlMaxPerTick` | `1000` | Max expiry nodes per tick/batch. |
| `ttlCompactFactor` | `3` | Heap compaction heuristic factor. |
| `ttlEngine` | `'wheel'` when `ttlWheel` exists, otherwise `'heap'`, unless explicit | Computed default. |
| `ttlWheel` | `null` | Timing wheel options. |
```

Explain that `...options` is spread after computed defaults, so explicit option properties can override computed values where names overlap.

## TTL and Expiry

For cache modules, state:

* public TTL inputs are seconds
* internal expiry timestamps are absolute milliseconds
* `set()` uses per-call `ttl` if provided, otherwise `stdTTL`
* `ttl <= 0` means no expiry scheduling
* normal expiry is stored as `expiry`
* SWR grace expiry is stored as `staleUntil`
* final removal schedules `staleUntil` when SWR exists, otherwise `expiry`
* `has()` treats stale entries as absent
* `get()` returns stale only with `{ allowStale: true }`
* TTL cleanup uses a min heap by default
* timing wheel mode can fall back to heap beyond its horizon
* `checkperiod` controls housekeeping
* timers use `unref()` when available

## Stale-While-Revalidate

For `RawNodeCache`, document:

* `options.swr` may contain `{ staleFor: seconds }`
* `set()` stores `staleUntil = expiry + staleFor * 1000` only when normal expiry and valid `staleFor` exist
* `get(key)` returns `undefined` after normal expiry, even during the stale window
* `get(key, { allowStale: true })` may return stale data
* `getOrFetch()` checks fresh L1, optional stale/SWR, optional L2, then `fetchFn`
* SWR can return stale data immediately and start revalidation
* revalidation uses the per-key `pending` map
* pending entries are removed in `finally`

## Pending Fetch Map

Document:

* `pending` is a `Map`
* it is keyed by cache key
* it stores in-flight promises for `getOrFetch()`
* duplicate `getOrFetch()` calls reuse the same promise
* entries are deleted in `finally`
* SWR revalidation also uses `pending` to avoid duplicate refreshes

## L1 Store and Eviction

For `MemoryStore`, document:

* owns an L1 `Map`
* supports `maxItems`
* supports `maxSize`
* supports `sizeCalculation`
* supports `sizeOf`
* supports `policy`
* `set()` returns `{ evictedKeys }`
* `get()` touches policy
* `peek()` does not touch policy
* `keys()` returns an iterator
* `stats()` returns `{ keys, size }`

Size calculation rules:

* `false` or `'none'` disables size tracking
* `'estimate'` uses approximate sizing
* `true` or `'precise'` uses `v8.serialize(record).length + keyBytes(key)` when possible
* finite `maxSize` without explicit size mode defaults to `'estimate'`
* generic object estimate is approximate, not deep traversal
* custom `sizeOf(key, record)` is used when provided and returns a finite number

## Redis L2

Document Redis only as optional L2 behavior inside RawNode Cache.

Required behavior:

* Redis L2 initializes only when `options.redis` exists
* initialization uses `createClient(redisOpts)`
* on init failure, logs `Failed to initialize L2 Redis:` and disables L2
* Redis `error` forwards to cache `error`
* Redis `ready` forwards to `redis:ready`
* Redis `reconnecting` forwards to `redis:reconnecting`
* L2 keys are generated only for string and Buffer keys
* unsupported key types skip L2
* `l2Prefix` prepends to supported keys
* `set()` writes L2 when Redis exists and `opts?.l2 !== false`
* L2 writes are async and not awaited by `set()`
* L2 values use an expiry envelope
* Redis `SET` is used for writes
* Redis `PX` is used when expiry exists
* already-expired L2 TTLs are skipped
* `getOrFetch()` reads L2 with Redis `GET`
* expired L2 envelope values are cleaned up with best-effort Redis `DEL`
* `del()` deletes L2 keys with best-effort Redis `DEL`
* `close()` awaits `redis.quit()` when Redis is enabled

## Value Packing

Document packing as internal unless the package exposes it.

Required behavior:

* `useBuffer` controls L1 packing
* L2 forces Buffer packing where possible
* Buffers, strings, numbers, booleans, null, bigint, and Date have fast-path encodings
* objects fall back to JSON when serialization succeeds
* failed JSON serialization returns the original value
* do not present marker bytes as a stable protocol

## Events and Plugin Hooks

Document only visible events and hooks.

Visible cache events:

```md
| Event | Payload | When it fires | Notes |
|---|---|---|---|
| `set` | `(key, value)` | After successful `set()` when emit is enabled | Visible in `set()`. |
| `evicted` | `(key)` | For each key evicted by `MemoryStore.set()` when emit is enabled | Visible in `set()`. |
| `error` | `(err)` | Forwarded from Redis client `error` | Redis only. |
| `redis:ready` | none visible | Forwarded from Redis client `ready` | Redis only. |
| `redis:reconnecting` | none visible | Forwarded from Redis client `reconnecting` | Redis only. |
```

Visible plugin hooks:

```md
| Hook | Arguments | When called | Notes |
|---|---|---|---|
| `onSet` | `(key, value)` | After successful `set()` when emit is enabled | Hook errors are swallowed when visible. |
| `onEvict` | `(key)` | For each evicted key during `set()` | Hook errors are swallowed when visible. |
| `onDel` | `(key)` | During `del()` after delete attempt | Hook errors are swallowed when visible. |
| `onHitStale` | `(key)` | When stale data is served | Hook errors are swallowed when visible. |
| `onRevalidate` | `(key)` | When SWR revalidation starts | Hook errors are swallowed when visible. |
| `onL2Error` | `(err)` | On L2 read/write errors | Hook errors are swallowed when visible. |
| `onTTLError` | `({ err, key })` | When timing wheel `onError` fires | Hook errors are swallowed when visible. |
```

Do not invent expiration hooks or delete events unless visible code proves them.

## Stats

Document visible stats fields and visible mutation sites.

Visible fields:

* `hits`
* `misses`
* `l2Hits`
* `sets`
* `dels`
* `evictions`
* `expirations`
* `staleHits`
* `revalidations`

Store stats:

* `keys`
* `size`

If `expirations` depends on unresolved `_deleteInternal()`, say so.

---

# Recipes

Choose recipes that fit the target module. Relevant RawNode Cache recipes include:

* basic in-memory cache
* default TTL
* per-key TTL override
* store forever with `stdTTL: 0`
* manual delete
* check existence with `has()`
* iterate keys safely
* inspect `info({ limit })`
* disable key list with `info({ keys: false })`
* LRU cache with `maxItems`
* LFU cache with `policy: 'lfu'`
* byte-bound cache with `maxSize`
* estimated size tracking
* precise size tracking
* custom `sizeOf()`
* stale-while-revalidate with `getOrFetch()`
* stampede protection with concurrent `getOrFetch()`
* Redis L2 with `redis` and `l2Prefix`
* avoiding L2 for non-string/non-Buffer keys
* timing wheel TTL mode
* heap TTL mode
* plugin hooks for observability
* graceful shutdown with `close()`

Each recipe must include:

* scenario
* code
* explanation
* gotchas
* best practices

Do not include MongoDB recipes, Redis command recipes, Pub/Sub recipes, stream recipes, cluster recipes, Sentinel recipes, Lua recipes, or unrelated RawNode modules unless the target source file implements them.

---

# Troubleshooting

Include this matrix when relevant:

```md
| Symptom | Likely cause | How to confirm | Fix |
|---|---|---|---|
```

Cover relevant issues such as:

* `get()` returns `undefined` after storing `undefined`
* `set(key, undefined)` deletes instead of stores
* `has()` returns `false` during SWR stale window
* stale values only appear with `allowStale` or SWR `getOrFetch()`
* `keys()` is an iterator, not an array
* `info()` includes keys unless disabled or bounded
* L2 is skipped for object/function/symbol keys
* Redis initialization failure disables L2
* L2 writes are not awaited by `set()`
* L2 errors surface only through visible hooks/events
* packing changes internal stored representation
* failed JSON packing may return original values
* size estimates are approximate
* precise sizing can be slower
* TTL wheel overflow falls back to heap
* expiry cleanup may be delayed by budget limits
* expiration behavior depends partly on unresolved `_deleteInternal()`
* process/resource cleanup requires awaiting `close()`

---

# Security and Safety

Document only what the code proves.

Relevant safety topics:

* cached values are stored in process memory
* Redis L2 sends supported keys and values to Redis
* Redis key prefixing is optional
* serialization is not validation
* no encryption is implemented by this module unless source proves it
* no Redis TLS/AUTH behavior is documented unless source proves it
* plugin hook errors may be swallowed
* best-effort Redis deletes may not be awaited in visible call sites
* `set()` does not await L2 writes
* timers may be unref’d when available
* object serialization can fail
* cached mutable objects may be returned by reference unless packing/unpacking proves otherwise
* call `close()` to clear timers, local state, TTL structures, and Redis resources

---

# Compatibility and Runtime Assumptions

Document Node built-ins actually used by the target module, such as:

* `node:events`
* `node:perf_hooks`
* `v8`
* `Buffer`
* `Map`
* `Set`
* `setTimeout`
* `clearTimeout`
* `setInterval`
* `clearInterval`
* `setImmediate`
* `queueMicrotask`
* timer `unref()`
* ES modules
* optional Redis client integration

If the exact minimum Node.js version is not declared, say:

> The exact minimum Node.js version is not declared in this module. Verify compatibility against package metadata or the deployment environment.

State clearly when a module is Node/server-only and not browser-compatible.

Do not claim Deno, Bun, Cloudflare Workers, edge runtime, or service worker compatibility unless package metadata or source proves it.

---

# Terminology

Use cache terminology:

* RawNode Cache
* `rawnode-cache`
* cache instance
* L1 cache
* L2 cache
* Redis L2
* memory store
* record
* key
* value
* packed value
* envelope
* expiry timestamp
* TTL
* stale window
* stale-while-revalidate
* revalidation
* pending fetch
* stampede protection
* eviction policy
* LRU
* LFU
* TTL index
* min heap
* timing wheel
* heap fallback
* housekeeping
* plugin hook
* stats

Avoid unrelated terms such as:

* MongoDB
* collection
* document database
* RESP parser
* Pub/Sub
* stream consumer
* Lua script
* Redis Cluster
* Redis Sentinel
* transaction
* pipeline

Use Redis terminology only when describing optional L2 integration.

---

# Final Quality Gate

Before finishing the full documentation set, verify that the total set includes:

* table of contents
* quick start
* mental model
* lifecycle explanation
* full API reference
* options tables
* event tables
* hook tables
* return value details
* cleanup/resource lifecycle
* L1 behavior
* L2 behavior
* TTL behavior
* SWR behavior
* eviction behavior
* value packing behavior
* at least 8 relevant recipes
* troubleshooting matrix
* performance section
* security/safety notes
* compatibility assumptions
* FAQ with at least 8 direct questions
* reference appendix

If the target module is too small for some categories, explain that directly instead of inventing content.

---

# Now Generate Docs For This Module

**Module name:** `Rawnode Cache`

**Module path:** `src/cache/index.js`

**Source code:**

```js
'use strict';

// src/cache/index.js 

import { EventEmitter } from 'events';
import { performance } from 'node:perf_hooks';
import { MemoryStore } from './store/index.js';
import { MinHeap } from './ttl/min-heap.js';
import { TimingWheelTTL } from './ttl/timing-wheel.js';
import { createClient } from '../redis/index.js';


// Value markers (extend legacy 0x00/0x01 without breaking them)
const M_BUF = 0x00;   // raw buffer payload
const M_JSON = 0x01;  // JSON string payload
const M_STR = 0x02;   // utf8 string payload
const M_NUM = 0x03;   // float64 BE payload
const M_BOOL = 0x04;  // 0/1 payload
const M_NULL = 0x05;  // no payload
const M_BIGINT = 0x07; // bigint as utf8 string
const M_DATE = 0x08;  // date as float64 ms

// L2 envelope marker
const M_ENV = 0xEE;

/**
 * RawNodeCache: ultra-fast L1 (memory) + optional L2 (redis).
 * - Non-blocking TTL: adaptive timer + budgeted sweep + heap compaction
 * - L2 correctness: store expiry in value envelope => refill L1 w/ remaining TTL
 * - Fast encoding: primitives avoid JSON
 * - Optional SWR: serve stale while revalidating
 */
export class RawNodeCache extends EventEmitter {
  constructor(options = {}) {
    super();

    const hasRedis = !!options.redis;
    const useBuffer = ('useBuffer' in options) ? !!options.useBuffer : hasRedis;

    this.options = {
      stdTTL: options.stdTTL || 0,
      checkperiod: (options.checkperiod ?? 600), // housekeeping (seconds). TTL itself is adaptive now.
      useBuffer,

      // SWR (stale-while-revalidate): { staleFor: seconds }
      swr: options.swr || null,

      // L2 key prefix (prevents cross-app collisions in shared redis)
      l2Prefix: options.l2Prefix || '',

           // TTL sweep controls (protect event loop)
      ttlBudgetMs: (options.ttlBudgetMs ?? 4),
      ttlMaxPerTick: (options.ttlMaxPerTick ?? 1000),
      ttlCompactFactor: (options.ttlCompactFactor ?? 3),

      // TTL engine:
      // - 'heap'  (default): current behavior
      // - 'wheel' (optional): O(1) scheduling for near expirations, heap fallback beyond wheel horizon
      ttlEngine: options.ttlEngine || (options.ttlWheel ? 'wheel' : 'heap'),

      // Timing wheel config (only used when ttlEngine === 'wheel')
      // { tickMs, wheelSize, overflowSize, poolMax }
      ttlWheel: options.ttlWheel || null,

      ...options,
    };


    // L1 store
    // this.store = new MemoryStore(this.options);
    // this.ttlHeap = new MinHeap();

    // // TTL index to suppress stale heap nodes + enable compaction
    // this._ttlIndex = new Map(); // key -> scheduledExpiryMs
    // this._expiryTimer = null;
    // this._sweepScheduled = false;
    // this._housekeepingInterval = null;


        // L1 store
    this.store = new MemoryStore(this.options);

    // TTL engines
    // - Timing wheel (optional): O(1) schedule for near expirations + budgeted drain
    // - Min-heap (always present): fallback for very long expirations (or when wheel disabled)
    this.ttlWheel = (this.options.ttlEngine === 'wheel')
      ? new TimingWheelTTL({
          ...(this.options.ttlWheel || {}),
          budgetMs: this.options.ttlBudgetMs,
          maxPerTick: this.options.ttlMaxPerTick,
          onExpire: (key, expectedExpiryMs) => this._expireFromWheel(key, expectedExpiryMs),
          onError: (err, key) => this._hook('onTTLError', { err, key }),
        })
      : null;

    this.ttlHeap = new MinHeap();

    // TTL index: authoritative expiry for ALL keys (wheel + heap)
    this._ttlIndex = new Map(); // key -> scheduledExpiryMs

    // Track ONLY keys currently scheduled in the heap (for correct compaction heuristics)
    this._ttlHeapKeys = new Set();

    this._expiryTimer = null;
    this._sweepScheduled = false;
    this._housekeepingInterval = null;


        // cached callbacks (avoid per-sweep allocations under extreme churn)
    this._expiryTimerCb = () => {
      this._expiryTimer = null;
      this._checkExpiryBudgeted();
      this._armExpiryTimer();
    };

    this._sweepImmediateCb = () => {
      this._sweepScheduled = false;
      this._checkExpiryBudgeted();
      this._armExpiryTimer();
    };



    // L2
    this.redis = null;
    this.useRedis = false;
    if (options.redis) this._initRedis(options.redis);

    // Stampede protection
    this.pending = new Map();

    // Ultra-light stats
    this.stats = {
      hits: 0,
      misses: 0,
      l2Hits: 0,
      sets: 0,
      dels: 0,
      evictions: 0,
      expirations: 0,
      staleHits: 0,
      revalidations: 0,
    };

    // Plugin hooks (zero overhead when null)
    this._plugins = null;

    // Housekeeping loop (optional)
    if (this.options.checkperiod > 0) {
      this._startHousekeeping();
    }
  }

  // ---------------------------------------------------------------------------
  // Plugins / Observers
  // ---------------------------------------------------------------------------

  /**
   * Lightweight hook system (zero cost when unused).
   * Example:
   * cache.use({ onSet:(k)=>{}, onEvict:(k)=>{}, onRevalidate:(k)=>{} })
   */
  use(plugin) {
    if (!plugin) return this;
    if (!this._plugins) this._plugins = [];
    this._plugins.push(plugin);
    return this;
  }

  _hook(name, ...args) {
    const list = this._plugins;
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
      const fn = list[i]?.[name];
      if (typeof fn === 'function') {
        try { fn(...args); } catch {}
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Redis init
  // ---------------------------------------------------------------------------

  _initRedis(redisOpts) {
    try {
      this.redis = createClient(redisOpts);
      this.useRedis = true;

      this.redis.on('error', (err) => this.emit('error', err));
      this.redis.on('ready', () => this.emit('redis:ready'));
      this.redis.on('reconnecting', () => this.emit('redis:reconnecting'));
    } catch (err) {
      console.error('Failed to initialize L2 Redis:', err);
      this.useRedis = false;
    }
  }

  _l2Key(key) {
    // Redis keys must be string or Buffer; we keep it fast and safe.
    if (typeof key === 'string') return this.options.l2Prefix ? (this.options.l2Prefix + key) : key;
    if (Buffer.isBuffer(key)) {
      if (!this.options.l2Prefix) return key;
      const p = Buffer.from(this.options.l2Prefix);
      const out = Buffer.allocUnsafe(p.length + key.length);
      p.copy(out, 0);
      key.copy(out, p.length);
      return out;
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // Core API
  // ---------------------------------------------------------------------------

  /**
   * Set (L1 + optional L2).
   * @param {any} key
   * @param {any} value
   * @param {number} [ttl] seconds
   * @param {object} [opts] internal flags: { l2?:boolean, emit?:boolean }
   */
  set(key, value, ttl, opts = null) {
    if (value === undefined) {
      // undefined is ambiguous with "miss" (get() returns undefined)
      // treat as delete to avoid foot-guns
      this.del(key);
      return true;
    }

    const writeL2 = opts?.l2 !== false;
    const doEmit = opts?.emit !== false;

    const appliedTTL = (ttl !== undefined) ? ttl : this.options.stdTTL;
    const now = Date.now();
    const expiry = (appliedTTL > 0) ? (now + (appliedTTL * 1000)) : 0;

    // Optional SWR (keep stale record for a grace window)
    let staleUntil = 0;
    const swrFor = this.options.swr?.staleFor;
    if (expiry > 0 && swrFor && swrFor > 0) {
      staleUntil = expiry + (swrFor * 1000);
    }

    // Pack only if configured; otherwise store raw for max speed.
    const packed = this._pack(value);

    // L1 write
    const { evictedKeys } = this.store.set(key, { value: packed, expiry, staleUntil });

    // Unschedule evicted keys
    if (evictedKeys && evictedKeys.length) {
      this.stats.evictions += evictedKeys.length;
      for (let i = 0; i < evictedKeys.length; i++) {
        this._unschedule(evictedKeys[i]);
        doEmit && this.emit('evicted', evictedKeys[i]);
        this._hook('onEvict', evictedKeys[i]);
      }
    }

    // Schedule TTL removal at final expiry (staleUntil if enabled, else expiry)
    const finalExpiry = staleUntil || expiry;
    if (finalExpiry > 0) this._schedule(key, finalExpiry);
    else this._unschedule(key);

    // L2 write (enveloped so we can recover remaining TTL)
    if (this.useRedis && writeL2) {
      const l2Key = this._l2Key(key);
      if (l2Key) {
        // ensure Buffer payload for redis (even if useBuffer=false for L1)
        const payload = Buffer.isBuffer(packed) ? packed : this._pack(value, true);
        this._writeL2(l2Key, payload, expiry);
      }
    }

    this.stats.sets++;
    if (doEmit) {
      this.emit('set', key, value);
      this._hook('onSet', key, value);
    }

    // Arm next expiry timer
    this._armExpiryTimer();

    return true;
  }

  /**
   * Get from L1 (fast).
   * @param {any} key
   * @param {{allowStale?:boolean, quiet?:boolean}} [opts]
   */
  get(key, opts = null) {
    const quiet = !!opts?.quiet;
    const allowStale = !!opts?.allowStale;

    const rec = this.store.get(key);
    if (!rec) {
      if (!quiet) this.stats.misses++;
      return undefined;
    }

    const now = Date.now();

    // Fully expired?
    const expiry = rec.expiry || 0;
    const staleUntil = rec.staleUntil || 0;

    if (expiry > 0 && now > expiry) {
      // SWR: stale-but-available
      if (allowStale && staleUntil > 0 && now <= staleUntil) {
        if (!quiet) this.stats.staleHits++;
        return this._unpack(rec.value);
      }

      // If stale window exists and we've not passed it yet, keep record
      if (staleUntil > 0 && now <= staleUntil) {
        if (!quiet) this.stats.misses++;
        return undefined;
      }

      // Fully expired: delete now
      this._deleteInternal(key, 'expired');
      if (!quiet) this.stats.misses++;
      return undefined;
    }

    if (!quiet) this.stats.hits++;
    return this._unpack(rec.value);
  }

  /**
   * Multi-tier get with stampede protection.
   * L1 -> (optional) stale -> L2 -> fetchFn
   *
   * @param {any} key
   * @param {Function} fetchFn async function returning value
   * @param {number} [ttl] seconds
   * @param {{staleWhileRevalidate?:boolean}} [opts]
   */
  async getOrFetch(key, fetchFn, ttl, opts = null) {
    // 1) L1 fresh
    const l1 = this.get(key);
    if (l1 !== undefined) return l1;

    // 2) Optional SWR: return stale immediately, refresh in background
    const swrEnabled = !!(opts?.staleWhileRevalidate) || !!this.options.swr;
    if (swrEnabled) {
      const stale = this.get(key, { allowStale: true, quiet: true });
      if (stale !== undefined) {
        this.stats.staleHits++;
        this._hook('onHitStale', key);

        if (!this.pending.has(key)) {
          this.stats.revalidations++;
          this._hook('onRevalidate', key);

          const p = (async () => {
            try {
              const v = await fetchFn();
              this.set(key, v, ttl);
              return v;
            } finally {
              this.pending.delete(key);
            }
          })();

          this.pending.set(key, p);
        }

        return stale;
      }
    }

    // 3) In-flight per-key fetch
    if (this.pending.has(key)) {
      return this.pending.get(key);
    }

    // 4) Resolve (L2 then fetch)
    const promise = (async () => {
      try {
        // A) L2 redis read
        if (this.useRedis) {
          const l2Key = this._l2Key(key);
          if (l2Key) {
            try {
              const raw = await this.redis.sendCommand(['GET', l2Key]);
              if (raw != null) {
                const now = Date.now();

                // Envelope-aware
                const env = this._unpackEnvelope(raw);
                let payload = raw;
                let expiryMs = 0;

                if (env) {
                  payload = env.payload;
                  expiryMs = env.expiryMs;
                  if (expiryMs > 0 && now > expiryMs) {
                    // Expired in L2 (best effort cleanup)
                    this.redis.sendCommand(['DEL', l2Key]).catch(() => {});
                    payload = null;
                  }
                }

                if (payload) {
                  this.stats.l2Hits++;
                  const value = this._unpack(payload);

                  // Refill L1 with remaining TTL if known
                  if (expiryMs > 0) {
                    const remaining = Math.max(0, Math.ceil((expiryMs - now) / 1000));
                    // Store packed L1 directly if buffering, else normal set
                    if (this.options.useBuffer) {
                      const staleUntil = 0;
                      this.store.set(key, { value: payload, expiry: expiryMs, staleUntil });
                      this._schedule(key, expiryMs);
                      this._armExpiryTimer();
                    } else if (remaining > 0) {
                      this.set(key, value, remaining, { l2: false, emit: false });
                    }
                  } else {
                    // Unknown TTL => fall back to provided ttl/stdTTL
                    this.set(key, value, ttl, { l2: false, emit: false });
                  }

                  return value;
                }
              }
            } catch (err) {
              // fall through to fetch
              this._hook('onL2Error', err);
            }
          }
        }

        // B) Fetch from source
        const v = await fetchFn();
        this.set(key, v, ttl);
        return v;
      } finally {
        this.pending.delete(key);
      }
    })();

    this.pending.set(key, promise);
    return promise;
  }

  del(key) {
    this.stats.dels++;

    // L1 delete + unschedule
    const deleted = this._deleteInternal(key, 'del');

    // L2 delete
    if (this.useRedis) {
      const l2Key = this._l2Key(key);
      if (l2Key) this.redis.sendCommand(['DEL', l2Key]).catch(() => {});
    }

    this._hook('onDel', key);
    return deleted;
  }

  has(key) {
    const rec = this.store.peek(key);
    if (!rec) return false;

    const now = Date.now();
    if (rec.expiry > 0 && now > rec.expiry) {
      // treat stale as not-present for has()
      const staleUntil = rec.staleUntil || 0;
      if (staleUntil > 0 && now <= staleUntil) return false;

      this._deleteInternal(key, 'expired');
      return false;
    }
    return true;
  }

  keys() {
    // iterator
    return this.store.keys();
  }

  info(opts = null) {
    const limit = (opts && typeof opts.limit === 'number') ? opts.limit : 10000;
    const out = { ...this.getStats() };

    // Optional (dev only): include key list (bounded)
    if (!opts || opts.keys !== false) {
      const ks = [];
      let i = 0;
      for (const k of this.store.keys()) {
        ks.push(k);
        if (++i >= limit) break;
      }
      out.keys = ks;
    }

    return out;
  }

  getStats() {
    return {
      ...this.stats,
      ...this.store.stats(),
    };
  }

   async close() {
    if (this._expiryTimer) clearTimeout(this._expiryTimer);
    if (this._housekeepingInterval) clearInterval(this._housekeepingInterval);

    if (this.ttlWheel) this.ttlWheel.close();

    this.store.clear();
    this.ttlHeap.clear();
    this._ttlIndex.clear();
    this._ttlHeapKeys.clear();

    if (this.useRedis && this.redis) {
      await this.redis.quit();
    }
  }


  // ---------------------------------------------------------------------------
  // Internal: delete / TTL scheduling
  // ---------------------------------------------------------------------------

    _expireFromWheel(key, expectedExpiryMs) {
    // Ignore if rescheduled (or deleted) since it was enqueued
    const scheduled = this._ttlIndex.get(key);
    if (scheduled !== expectedExpiryMs) return;

    // Confirm record exists and is truly due (handles SWR staleUntil)
    const rec = this.store.peek(key);
    if (rec) {
      const now = Date.now();
      const finalExpiry = (rec.staleUntil || rec.expiry || 0);
      if (finalExpiry > 0 && finalExpiry <= now) {
        this._deleteInternal(key, 'expired');
      }
    } else {
      this._unschedule(key);
    }
  }


   _schedule(key, expiryMs) {
    if (!expiryMs || expiryMs <= 0) return;

    this._ttlIndex.set(key, expiryMs);

    // Timing wheel fast-path (O(1)) for near expirations.
    // Returns false when TTL is beyond wheel horizon => fall back to heap.
    if (this.ttlWheel) {
      const placed = this.ttlWheel.schedule(key, expiryMs);
      if (placed) {
        this._ttlHeapKeys.delete(key);
        return;
      }
      // overflow => heap fallback
    }

    this._ttlHeapKeys.add(key);
    this.ttlHeap.push({ key, expiry: expiryMs });

    // compaction heuristic: many stale nodes => rebuild heap
    this._maybeCompact();

    // Timer will be armed by caller (or by set)
  }


  _unschedule(key) {
    this._ttlIndex.delete(key);
    this._ttlHeapKeys.delete(key);
    if (this.ttlWheel) this.ttlWheel.unschedule(key);
  }


   _maybeCompact(force = false) {
    const live = this._ttlHeapKeys.size;   // ONLY heap-live keys
    const heapSize = this.ttlHeap.size();

    const factor = this.options.ttlCompactFactor;
    if (!force && (heapSize < 256 || heapSize <= (live * factor))) return;

    // rebuild heap from heap-live keys only (O(n))
    const nodes = new Array(live);
    let i = 0;

    for (const k of this._ttlHeapKeys) {
      const ex = this._ttlIndex.get(k);
      if (ex) nodes[i++] = { key: k, expiry: ex };
    }

    nodes.length = i;

    if (typeof this.ttlHeap.heapify === 'function') this.ttlHeap.heapify(nodes);
    else {
      this.ttlHeap.clear();
      for (let j = 0; j < nodes.length; j++) this.ttlHeap.push(nodes[j]);
    }
  }


  _startHousekeeping() {
    this._housekeepingInterval = setInterval(() => {
      // budgeted sweep + optional forced compaction over time
      this._checkExpiryBudgeted();
      this._maybeCompact(false);
    }, this.options.checkperiod * 1000);

    if (this._housekeepingInterval.unref) this._housekeepingInterval.unref();
  }

  _armExpiryTimer() {
    if (this._expiryTimer) return;

    const next = this.ttlHeap.peek();
    if (!next) return;

    const now = Date.now();
    const delay = Math.max(0, next.expiry - now);

        this._expiryTimer = setTimeout(this._expiryTimerCb, delay);


    if (this._expiryTimer.unref) this._expiryTimer.unref();
  }

  _scheduleImmediateSweep() {
    if (this._sweepScheduled) return;
    this._sweepScheduled = true;

    setImmediate(this._sweepImmediateCb);

  }

  _checkExpiryBudgeted() {
    const budgetMs = this.options.ttlBudgetMs;
    const maxPerTick = this.options.ttlMaxPerTick;

    const start = performance.now();
    const now = Date.now();

    let processed = 0;
    let node = this.ttlHeap.peek();

    while (node && node.expiry <= now) {
      this.ttlHeap.pop();

      // Ignore stale heap nodes
      const scheduled = this._ttlIndex.get(node.key);
      if (scheduled !== node.expiry) {
        node = this.ttlHeap.peek();
        continue;
      }

      // Confirm record exists and is truly due
      const rec = this.store.peek(node.key);
      if (rec) {
        const finalExpiry = (rec.staleUntil || rec.expiry || 0);
        if (finalExpiry > 0 && finalExpiry <= now) {
          this._deleteInternal(node.key, 'expired');
        }
      } else {
        this._unschedule(node.key);
      }

      processed++;
      if (processed >= maxPerTick) break;
      if ((performance.now() - start) >= budgetMs) break;

      node = this.ttlHeap.peek();
    }

    // If more expired remain, yield and continue (prevents event-loop blocking)
    const next = this.ttlHeap.peek();
    if (next && next.expiry <= Date.now()) {
      this._scheduleImmediateSweep();
    }
  }

  // ---------------------------------------------------------------------------
  // Internal: L2 write (expiry envelope)
  // ---------------------------------------------------------------------------

  async _writeL2(l2Key, payloadBuf, expiryMs) {
    try {
      // Envelope: [M_ENV][flags][expiryMs u64][payload...]
      const env = this._packEnvelope(payloadBuf, expiryMs);

      const args = ['SET', l2Key, env];

      // Use PX for broad Redis compatibility
      if (expiryMs > 0) {
        const ttlMs = expiryMs - Date.now();
        if (ttlMs > 0) {
          args.push('PX', ttlMs);
        } else {
          // already expired; don't write
          return;
        }
      }

      await this.redis.sendCommand(args);
    } catch (err) {
      this._hook('onL2Error', err);
    }
  }

  _packEnvelope(payloadBuf, expiryMs) {
    const payload = Buffer.isBuffer(payloadBuf) ? payloadBuf : Buffer.from(String(payloadBuf));
    const out = Buffer.allocUnsafe(1 + 1 + 8 + payload.length);

    out[0] = M_ENV;
    out[1] = 0x00; // flags (reserved)
    const ex = BigInt(expiryMs || 0);
    out.writeBigUInt64BE(ex, 2);

    payload.copy(out, 1 + 1 + 8);
    return out;
  }

  _unpackEnvelope(buf) {
    if (!Buffer.isBuffer(buf) || buf.length < (1 + 1 + 8)) return null;
    if (buf[0] !== M_ENV) return null;

    const expiryMs = Number(buf.readBigUInt64BE(2));
    const payload = buf.subarray(1 + 1 + 8);
    return { expiryMs, payload };
  }

  // ---------------------------------------------------------------------------
  // Internal: pack/unpack (fast primitives + legacy)
  // ---------------------------------------------------------------------------

  _pack(value, forceBuffer = false) {
    const useBuf = forceBuffer || this.options.useBuffer;
    if (!useBuf) return value;

    // Buffer fast path
    if (Buffer.isBuffer(value)) {
      const out = Buffer.allocUnsafe(1 + value.length);
      out[0] = M_BUF;
      value.copy(out, 1);
      return out;
    }

    // Primitive fast paths (avoid JSON)
    if (value === null) return Buffer.from([M_NULL]);

    const t = typeof value;

    if (t === 'string') {
      const len = Buffer.byteLength(value);
      const out = Buffer.allocUnsafe(1 + len);
      out[0] = M_STR;
      out.write(value, 1, 'utf8');
      return out;
    }

    if (t === 'number') {
      const out = Buffer.allocUnsafe(1 + 8);
      out[0] = M_NUM;
      out.writeDoubleBE(value, 1);
      return out;
    }

    if (t === 'boolean') {
      const out = Buffer.allocUnsafe(2);
      out[0] = M_BOOL;
      out[1] = value ? 1 : 0;
      return out;
    }

    if (t === 'bigint') {
      const s = value.toString();
      const len = Buffer.byteLength(s);
      const out = Buffer.allocUnsafe(1 + len);
      out[0] = M_BIGINT;
      out.write(s, 1, 'utf8');
      return out;
    }

    if (value instanceof Date) {
      const out = Buffer.allocUnsafe(1 + 8);
      out[0] = M_DATE;
      out.writeDoubleBE(value.getTime(), 1);
      return out;
    }

    // Object => JSON (legacy marker retained)
    try {
      const str = JSON.stringify(value);
      const len = Buffer.byteLength(str);
      const out = Buffer.allocUnsafe(1 + len);
      out[0] = M_JSON;
      out.write(str, 1, 'utf8');
      return out;
    } catch {
      // last resort: store as-is (may be non-redis-safe)
      return value;
    }
  }

  _unpack(value) {
    if (!this.options.useBuffer || !Buffer.isBuffer(value) || value.length === 0) return value;

    const marker = value[0];
    const data = value.subarray(1);

    if (marker === M_BUF) return data;

    if (marker === M_JSON) {
      try { return JSON.parse(data.toString('utf8')); } catch { return value; }
    }

    if (marker === M_STR) return data.toString('utf8');

    if (marker === M_NUM) {
      if (data.length >= 8) return data.readDoubleBE(0);
      return NaN;
    }

    if (marker === M_BOOL) return data[0] === 1;

    if (marker === M_NULL) return null;

    if (marker === M_BIGINT) {
      try { return BigInt(data.toString('utf8')); } catch { return value; }
    }

    if (marker === M_DATE) {
      if (data.length >= 8) return new Date(data.readDoubleBE(0));
      return new Date(NaN);
    }

    return value;
  }
}

```

Optional supporting files may be provided to resolve imports. Use them only for integration accuracy. Do not expand scope into full-package documentation unless the target module requires a narrow integration explanation.
````
