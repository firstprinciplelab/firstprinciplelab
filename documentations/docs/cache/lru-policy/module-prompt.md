````md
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

**Module name:** `Rawnode Cache LRU Policy`

**Module path:** `src/cache/store/lru.js`

**Source code:**

```js
'use strict';

// src/cache/store/lru.js
/**
 * Zero-Dependency LRU (Least Recently Used) Eviction Policy.
 * Implements a Doubly Linked List with a Map for O(1) access and updates.
 * Includes object recycling to minimize GC overhead.
 */
export class LRUPolicy {
  /**
   * @param {number} maxSize - Maximum number of items to track (optional hint, though usually managed by Facade).
   */
  constructor(maxSize = 1000) {
    this.map = new Map(); // Key -> Node
    this.head = null; // Most Recently Used (MRU)
    this.tail = null; // Least Recently Used (LRU)
    
    // Object Recycling Pool
    // Pre-allocating a small buffer helps warm up the cache
    this.freeStack = [];
    this._prefillPool(100);
  }

  /**
   * Records an access to a key (Get or Set).
   * Moves the key's node to the Head (MRU).
   * @param {string|any} key
   */
  touch(key) {
    const node = this.map.get(key);
    if (node) {
      this._detach(node);
      this._attachToHead(node);
    } else {
      this.add(key);
    }
  }

  /**
   * Adds a new key to the tracker at the Head.
   * @param {string|any} key
   */
  add(key) {
    if (this.map.has(key)) {
      this.touch(key);
      return;
    }

    const node = this._acquireNode(key);
    this.map.set(key, node);
    this._attachToHead(node);
  }

  /**
   * Removes a specific key from the tracker (e.g., on manual delete).
   * @param {string|any} key
   */
  remove(key) {
    const node = this.map.get(key);
    if (node) {
      this._detach(node);
      this.map.delete(key);
      this._releaseNode(node);
    }
  }

  /**
   * Identifies and removes the Least Recently Used item.
   * @returns {string|any|null} The key that was evicted, or null if empty.
   */
  evict() {
    if (!this.tail) return null;

    const key = this.tail.key;
    this.remove(key); // This handles detach, map delete, and recycling
    return key;
  }

  /**
   * Clears all tracking data and recycles nodes.
   */
  clear() {
    // Fast recycle: push all current nodes to freeStack
    // Iterate map values (Nodes) is faster than traversing the list
    for (const node of this.map.values()) {
      this._releaseNode(node);
    }
    this.map.clear();
    this.head = null;
    this.tail = null;
  }

  // =========================================================================
  // Private: Linked List Manipulation (O(1))
  // =========================================================================

  /**
   * Attaches a node to the Head of the list.
   * @param {object} node
   */
  _attachToHead(node) {
    if (!this.head) {
      this.head = node;
      this.tail = node;
      node.next = null;
      node.prev = null;
    } else {
      node.next = this.head;
      node.prev = null;
      this.head.prev = node;
      this.head = node;
    }
  }

  /**
   * Detaches a node from its current position.
   * @param {object} node
   */
  _detach(node) {
    if (node.prev) {
      node.prev.next = node.next;
    } else {
      // Node is head
      this.head = node.next;
    }

    if (node.next) {
      node.next.prev = node.prev;
    } else {
      // Node is tail
      this.tail = node.prev;
    }

    node.next = null;
    node.prev = null;
  }

  // =========================================================================
  // Private: Object Recycling (Memory Optimization)
  // =========================================================================

  /**
   * Gets a fresh node from pool or creates a new one.
   * @param {string|any} key 
   */
  _acquireNode(key) {
    const node = this.freeStack.pop() || { key: null, prev: null, next: null };
    node.key = key;
    return node;
  }

  /**
   * Resets a node and returns it to the pool.
   * @param {object} node 
   */
  _releaseNode(node) {
    node.key = null;
    node.prev = null;
    node.next = null;
    this.freeStack.push(node);
  }

  _prefillPool(count) {
    for (let i = 0; i < count; i++) {
      this.freeStack.push({ key: null, prev: null, next: null });
    }
  }
}
```

Optional supporting files may be provided to resolve imports. Use them only for integration accuracy. Do not expand scope into full-package documentation unless the target module requires a narrow integration explanation.
````
