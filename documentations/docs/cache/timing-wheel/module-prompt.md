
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

**Module name:** `Rawnode Cache Timing Wheel`

**Module path:** `src/cache/ttl/timing-wheel.js`

**Source code:**

```js
'use strict';

// src/cache/ttl/timing-wheel.js
//
// Two-level timing wheel:
// - Level 0 (near wheel): tickMs resolution, wheelSize slots  => span0 = tickMs * wheelSize
// - Level 1 (overflow):   span0 resolution, overflowSize slots => span1 = span0 * overflowSize
//
// schedule() is O(1) and returns:
// - true  => tracked by wheel (or immediately enqueued for expiry)
// - false => TTL is beyond span1 (caller can fall back to heap)
//
// Drain is budgeted (budgetMs + maxPerTick) and yields via setImmediate.

import { performance } from 'node:perf_hooks';

function isFiniteNumber(n) {
  return typeof n === 'number' && Number.isFinite(n);
}

function clampInt(v, def, min, max) {
  if (!isFiniteNumber(v)) return def;
  const n = Math.trunc(v);
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

export class TimingWheelTTL {
  /**
   * @param {Object} options
   * @param {number} [options.tickMs=100] - tick resolution (expiry can be up to ~tickMs late)
   * @param {number} [options.wheelSize=1024] - near wheel slots
   * @param {number} [options.overflowSize=4096] - overflow wheel slots
   * @param {number} [options.budgetMs=4] - max ms per drain batch (prevents event-loop blocking)
   * 
   * 
   * @param {number} [options.maxPerTick=1000] - max nodes processed per drain batch
   * @param {number} [options.poolMax=16384] - object pool cap (GC pressure reduction)
   * @param {number} [options.poolPrealloc=0] - preallocate pool nodes (startup alloc, fewer runtime allocations)
   * @param {number} [options.cascadeBurst=64] - max nodes to cascade per drain burst (overflow -> near)
   * @param {number} [options.expireBurst=32] - max nodes to expire per drain burst (near slot)

   * @param {(key:any, expectedExpiryMs:number)=>void} [options.onExpire]

   * @param {(err:Error, key:any)=>void} [options.onError]
   */
  constructor(options = {}) {
    this.tickMs = clampInt(options.tickMs, 100, 1, 60_000);

    // keep wheel sizes sane (avoid accidental huge allocations)
    this.wheelSize = clampInt(options.wheelSize ?? options.slots ?? options.nearSlots, 1024, 32, 262_144);
    this.overflowSize = clampInt(options.overflowSize ?? options.farSlots ?? options.overflowSlots, 4096, 32, 262_144);

    this.budgetMs = clampInt(options.budgetMs, 4, 1, 100);
    this.maxPerTick = clampInt(options.maxPerTick, 1000, 1, 10_000_000);

    // burst limits (higher throughput under massive fan-in without blowing the drain budget)
    this.cascadeBurst = clampInt(
      options.cascadeBurst ?? options.burstCascade ?? options.drainBurst ?? options.burst,
      64,
      1,
      1_000_000
    );
    this.expireBurst = clampInt(
      options.expireBurst ?? options.burstExpire ?? options.drainBurst ?? options.burst,
      32,
      1,
      1_000_000
    );


        this.poolMax = clampInt(options.poolMax, 16_384, 0, 1_000_000);
    this.poolPrealloc = clampInt(options.poolPrealloc ?? options.prealloc ?? 0, 0, 0, this.poolMax);

    this.onExpire = (typeof options.onExpire === 'function') ? options.onExpire : null;
    this.onError = (typeof options.onError === 'function') ? options.onError : null;

    this.span0 = this.tickMs * this.wheelSize;
    this.span1 = this.span0 * this.overflowSize;

    // slot lists (doubly linked) for O(1) attach/detach
    this._h0 = new Array(this.wheelSize).fill(null);
    this._t0 = new Array(this.wheelSize).fill(null);

    this._h1 = new Array(this.overflowSize).fill(null);
    this._t1 = new Array(this.overflowSize).fill(null);

    // unified lookup (removes level-branching in hot path)
    this._H = [this._h0, this._h1];
    this._T = [this._t0, this._t1];

    // power-of-two modulo fast path (safe: indices stay < 2^31 here)
    this._mask0 = ((this.wheelSize & (this.wheelSize - 1)) === 0) ? (this.wheelSize - 1) : 0;
    this._mask1 = ((this.overflowSize & (this.overflowSize - 1)) === 0) ? (this.overflowSize - 1) : 0;

    // key -> node
    this._nodes = new Map();

    // recycled nodes: intrusive freelist (node.free -> next)
    this._free = null;
    this._poolSize = 0;

    if (this.poolPrealloc > 0) {
      for (let i = 0; i < this.poolPrealloc; i++) {
        const n = this._newNode();
        n.free = this._free;
        this._free = n;
      }
      this._poolSize = this.poolPrealloc;
    }

    // cursors
    this._c0 = 0;
    this._c1 = 0;

    // timer + drain state
    this._running = false;
    this._draining = false;
    this._timer = null;
    this._nextAt = 0;

    this._drainSlot0 = -1;
    this._drainSlot1 = -1;

    // avoid per-yield/per-tick allocations
    this._drainScheduled = false;
    this._timerCb = () => {
      this._timer = null;
      this._onTick();
    };
    this._drainCb = () => {
      this._drainScheduled = false;
      this._drain();
    };

    // tiny stats (optional introspection)
    this._stats = {
      ticks: 0,
      scheduled: 0,
      rescheduled: 0,
      expired: 0,
      removed: 0,
      overflows: 0,
      cascades: 0,

      yields: 0,
      poolHits: 0,
      poolMisses: 0,
    };

  }

  maxDelayMs() {
    return this.span1;
  }

  size() {
    return this._nodes.size;
  }

     stats() {
    return {
      ...this._stats,
      size: this._nodes.size,
      poolSize: this._poolSize,
      tickMs: this.tickMs,
      wheelSize: this.wheelSize,
      overflowSize: this.overflowSize,
      span0: this.span0,
      span1: this.span1,
      cascadeBurst: this.cascadeBurst,
      expireBurst: this.expireBurst,
    };
  }



  /**
   * Schedule (or reschedule) a key for expiry.
   * @returns {boolean} true => tracked by wheel, false => beyond wheel horizon (caller should fallback)
   */
  schedule(key, expiryMs) {
    if (!expiryMs || expiryMs <= 0) return true;

    const now = Date.now();

    // Already due: don't track; expire in microtask to keep scheduling non-blocking.
    if (expiryMs <= now) {
      this.unschedule(key);
      if (this.onExpire) {
        queueMicrotask(() => {
          try { this.onExpire(key, expiryMs); }
          catch (err) { this._handleError(err, key); }
        });
      }
      return true;
    }

    // Reschedule: detach existing node
    let node = this._nodes.get(key);
    if (node) {
      this._detach(node);
      this._stats.rescheduled++;
    } else {
      node = this._acquireNode(key);
    }

    node.key = key;
    node.expiry = expiryMs;

    const placed = this._place(node, now);
    if (!placed) {
      // beyond span1: caller falls back to heap
      this._nodes.delete(key);
      this._releaseNode(node);
      this._stats.overflows++;
      this._maybeStop();
      return false;
    }

    this._nodes.set(key, node);
    this._stats.scheduled++;

    this._ensureRunning();
    return true;
  }

  unschedule(key) {
    const node = this._nodes.get(key);
    if (!node) return false;

    this._detach(node);
    this._nodes.delete(key);
    this._releaseNode(node);
    this._stats.removed++;

    this._maybeStop();
    return true;
  }

  clear() {
    this.stop();

    // detach all nodes quickly (iterate map, no slot scanning)
       for (const node of this._nodes.values()) {
      this._releaseNode(node);
    }

    this._nodes.clear();

    // reset slot heads/tails (O(n), only on explicit clear)
    this._h0.fill(null); this._t0.fill(null);
    this._h1.fill(null); this._t1.fill(null);

    this._c0 = 0;
    this._c1 = 0;
    this._drainSlot0 = -1;
    this._drainSlot1 = -1;
  }

   stop() {
    this._running = false;
    this._draining = false;
    this._drainScheduled = false;

    if (this._timer) {
      clearTimeout(this._timer);
      this._timer = null;
    }
  }


  close() {
    this.clear();
  }

  // ===========================================================================
  // Internals
  // ===========================================================================

   _newNode() {
    // keep a stable shape for V8 (and for pool reuse)
    return {
      key: null,
      expiry: 0,
      level: 0,
      slot: 0,
      prev: null,
      next: null,
      free: null, // freelist pointer
    };
  }

  _acquireNode(key) {
    let node = this._free;

    if (node) {
      this._free = node.free;
      node.free = null;
      this._poolSize--;
      this._stats.poolHits++;
    } else {
      node = this._newNode();
      this._stats.poolMisses++;
    }

    node.key = key;
    node.expiry = 0;
    node.level = 0;
    node.slot = 0;
    node.prev = null;
    node.next = null;
    return node;
  }

  _releaseNode(node) {
    if (this.poolMax === 0) return;
    if (this._poolSize >= this.poolMax) return;

    node.key = null;
    node.expiry = 0;
    node.level = 0;
    node.slot = 0;
    node.prev = null;
    node.next = null;

    node.free = this._free;
    this._free = node;
    this._poolSize++;
  }


  _handleError(err, key) {
    try {
      if (this.onError) this.onError(err, key);
    } catch {
      // never throw from scheduler
    }
  }

  _ensureRunning() {
    if (this._running) return;
    this._running = true;
    this._nextAt = performance.now() + this.tickMs;
    this._armTimer(this.tickMs);
  }

  _maybeStop() {
    if (this._nodes.size === 0 && this._running && !this._draining) {
      this.stop();
    }
  }

   _armTimer(delayMs) {
    if (!this._running) return;
    if (this._timer) return;

    this._timer = setTimeout(this._timerCb, delayMs);

    if (this._timer.unref) this._timer.unref();
  }


  _scheduleNextTick() {
    if (!this._running) return;
    if (this._timer) return;

    this._nextAt += this.tickMs;
    const delay = Math.max(0, this._nextAt - performance.now());
    this._armTimer(delay);
  }

  _onTick() {
    if (!this._running) return;

    // If nothing to do, stop (keeps process idle when cache empty)
    if (this._nodes.size === 0) {
      this.stop();
      return;
    }

    this._stats.ticks++;

    // advance near wheel
      // advance near wheel
    this._c0 = this._mask0 ? ((this._c0 + 1) & this._mask0) : ((this._c0 + 1) % this.wheelSize);
    this._drainSlot0 = this._c0;

    // cascade once per full near rotation
    if (this._c0 === 0) {
      this._c1 = this._mask1 ? ((this._c1 + 1) & this._mask1) : ((this._c1 + 1) % this.overflowSize);
      this._drainSlot1 = this._c1;
    } else {
      this._drainSlot1 = -1;
    }


    this._draining = true;
    this._drain();
  }

  _drain() {
    if (!this._running) {
      this._draining = false;
      return;
    }

    const deadline = performance.now() + this.budgetMs;
    let processed = 0;

    // hot locals (cuts repeated property lookups in the tight loops)
    const H0 = this._H[0];
    const T0 = this._T[0];
    const H1 = this._H[1];
    const T1 = this._T[1];
    const nodes = this._nodes;
    const stats = this._stats;
    const onExpire = this.onExpire;

    while (processed < this.maxPerTick && performance.now() < deadline) {
      const now = Date.now();

      // 1) cascade (overflow -> near) in cache-friendly bursts
      if (this._drainSlot1 >= 0) {
        const slot = this._drainSlot1;
        const head = H1[slot];

        if (!head) {
          // cascade slot drained
          this._drainSlot1 = -1;
          continue;
        }

        // Detach a short chain from the head (single head update), then drain it locally.
        let chainHead = head;
        let chainTail = head;
        let count = 1;

        const limit = Math.min(this.cascadeBurst, this.maxPerTick - processed);
        while (count < limit && chainTail.next) {
          chainTail = chainTail.next;
          count++;
        }

        const rest = chainTail.next;
        H1[slot] = rest;
        if (rest) rest.prev = null;
        else T1[slot] = null;
        chainTail.next = null;

        // Drain chain
        let node = chainHead;
        while (node) {
          const next = node.next;

          stats.cascades++;
          const placed = this._place(node, now);
          if (!placed) {
            // Should be rare; keep it in the same overflow slot so it isn't lost.
            // (Typically only if wheel config changes at runtime.)
            this._attach(1, slot, node);
          }

          node = next;
        }

        processed += count;
        continue;
      }

      // 2) expire near slot (also burst-drained to reduce pointer chasing)
      if (this._drainSlot0 >= 0) {
        const slot = this._drainSlot0;
        const head = H0[slot];

        if (!head) {
          // expire slot drained
          this._drainSlot0 = -1;
          break;
        }

        let chainHead = head;
        let chainTail = head;
        let count = 1;

        const limit = Math.min(this.expireBurst, this.maxPerTick - processed);
        while (count < limit && chainTail.next) {
          chainTail = chainTail.next;
          count++;
        }

        const rest = chainTail.next;
        H0[slot] = rest;
        if (rest) rest.prev = null;
        else T0[slot] = null;
        chainTail.next = null;

        let node = chainHead;
        while (node) {
          const next = node.next;
          const key = node.key;
          const expiry = node.expiry;

          if (expiry <= now) {
            nodes.delete(key);
            this._releaseNode(node);

            stats.expired++;
            if (onExpire) {
              try { onExpire(key, expiry); }
              catch (err) { this._handleError(err, key); }
            }
          } else {
            // Not due (rare); push forward.
            const placed = this._place(node, now);
            if (!placed) {
              // beyond horizon: drop from wheel so caller can re-schedule via heap on next touch
              nodes.delete(key);
              this._releaseNode(node);
              stats.overflows++;
            }
          }

          node = next;
        }

        processed += count;
        continue;
      }

      break;
    }

    const hasCascadeWork = (this._drainSlot1 >= 0 && H1[this._drainSlot1]);
    const hasExpireWork = (this._drainSlot0 >= 0 && H0[this._drainSlot0]);

    if (hasCascadeWork || hasExpireWork) {
      if (!this._drainScheduled) {
        this._drainScheduled = true;
        stats.yields++;
        setImmediate(this._drainCb);
      }
      return;
    }

    // done with this tick
    this._draining = false;

    if (nodes.size === 0) {
      this.stop();
      return;
    }

    this._scheduleNextTick();
  }

  _place(node, now) {
    const delta = node.expiry - now;

    if (delta <= 0) {
      // Due: place into "next near slot" to avoid tight loops.
      const slot = this._mask0
        ? ((this._c0 + 1) & this._mask0)
        : ((this._c0 + 1) % this.wheelSize);

      node.level = 0;
      node.slot = slot;
      this._attach(0, slot, node);
      return true;
    }

    if (delta < this.span0) {
      const ticks = Math.ceil(delta / this.tickMs); // >= 1
      const slot = this._mask0
        ? ((this._c0 + ticks) & this._mask0)
        : ((this._c0 + ticks) % this.wheelSize);

      node.level = 0;
      node.slot = slot;
      this._attach(0, slot, node);
      return true;
    }

    if (delta < this.span1) {
      const ticks = Math.ceil(delta / this.span0); // >= 1
      const slot = this._mask1
        ? ((this._c1 + ticks) & this._mask1)
        : ((this._c1 + ticks) % this.overflowSize);

      node.level = 1;
      node.slot = slot;
      this._attach(1, slot, node);
      return true;
    }

    return false;
  }

  _attach(level, slot, node) {
    const H = this._H[level];
    const T = this._T[level];

    const tail = T[slot];
    node.prev = tail;
    node.next = null;

    if (tail) tail.next = node;
    else H[slot] = node;

    T[slot] = node;
  }

  _shift(level, slot) {
    const H = this._H[level];
    const T = this._T[level];

    const head = H[slot];
    if (!head) return null;

    const next = head.next;

    H[slot] = next;
    if (next) next.prev = null;
    else T[slot] = null;

    // no pointer clearing here: either _place() overwrites prev/next, or _releaseNode() zeros them
    return head;
  }

  _detach(node) {
    const level = node.level;
    const slot = node.slot;

    const prev = node.prev;
    const next = node.next;

    const H = this._H[level];
    const T = this._T[level];

    if (prev) prev.next = next;
    else H[slot] = next;

    if (next) next.prev = prev;
    else T[slot] = prev;

    // no pointer clearing here: _attach() overwrites, _releaseNode() zeros
  }

}

```

Optional supporting files may be provided to resolve imports. Use them only for integration accuracy. Do not expand scope into full-package documentation unless the target module requires a narrow integration explanation.
````
