# **RawNode Reactive — RawNode Reactive Cache (`resources/assets/js/reactive/libs/cache.js`) Documentation**

## **CHAPTER 16 — FAQ & Reference Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. FAQ**

### **1.1 “Why does `tag()` / `untag()` reset TTL?”**

✅ **Confirmed**

Because `tag()` and `untag()` are implemented as **read → write-back using `set()`**:

* `tag(keys, tags)` reads the current value (`peek()` when available, otherwise `get()`), then calls `set(key, value, { tags })`.
* `untag(keys)` does the same but writes `tags: []`.

Since the underlying cache stores tags as part of the entry metadata and **does not expose a “mutate tags only” operation**, this module can only apply tags by re-setting the entry—**which restarts TTL timers**.

> Warning
> If you need to preserve remaining TTL, you can’t do that via `tag()`/`untag()` in this facade. The code path explicitly calls `set()`.

---

### **1.2 “I passed `ttl: 0` to `prefetch()`, but it still cached. Why?”**

✅ **Confirmed**

The facade calculates TTL like this:

```js
// inside cache.js (facade)
{ ttl: opts.ttl | 0 || pol.ttl | 0 }
```

That means:

* If `opts.ttl` is `0`, it’s falsy → it falls back to the **current policy TTL**.
* You can’t force `ttl: 0` through the facade’s `prefetch()` wrapper.

**Workarounds (code-truth options):**

1. Set the policy TTL to `0` (global or namespace) before prefetching.
2. Call the underlying cache instance directly:

```js
import { getDefaultCache } from "./cache.js";

const c = getDefaultCache();
// This calls create-cache.js directly, bypassing facade TTL fallback behavior:
await c.prefetch("k", () => Promise.resolve("value"), { ttl: 0, reason: "no-cache" });
```

---

### **1.3 “Can I store `undefined` as a value?”**

✅ **Confirmed (but discouraged)**

Technically, nothing in the facade forbids it. But several behaviors treat `undefined` as “not present”:

* The facade `get(key)` reports `hit: v !== undefined`.
* The underlying cache (`create-cache.js`) also treats `undefined` as “missing” in its `get()` hit path.

> Tip
> If you need “present but empty,” store `null` (or a sentinel object) instead of `undefined`.

---

### **1.4 “My `subscribe(fn, cb)` is behaving weird—why does my predicate run with a `get()` function?”**

✅ **Confirmed**

In this facade, **any time `target` is a function and `cb` is a function**, it is treated as a **selector subscription**:

```js
subscribe(
  selectorFn(get) => derivedValue,
  cb(derivedValue)
)
```

So this:

```js
subscribe((k) => k.startsWith("user:"), (ev) => console.log(ev));
```

…is **not** interpreted as a predicate matcher. It becomes a selector where your function receives `(get)`, not a key.

**If you want predicate/pattern subscriptions**, bypass the facade and call the underlying cache directly:

```js
import { getDefaultCache } from "./cache.js";

const c = getDefaultCache();

// Predicate subscription (create-cache.js semantics)
const off = c.subscribe((key, value) => String(key).startsWith("user:"), (ev) => {
  console.log(ev.type, ev.key);
});
```

> Note
> The facade only treats function-as-predicate **if the internal CacheObserver failed to initialize** (rare) and it falls back to `c.subscribe(target, cb)`.

---

### **1.5 “Does `invalidate("x")` invalidate a key or a tag?”**

✅ **Confirmed**

A **string matcher is ambiguous** in the underlying cache:

* If an entry exists with key `"x"`, `invalidate("x")` will target that key.
* Otherwise the underlying `ReactiveMap` treats `"x"` as a **tag name** (tag index).

> Tip
> Use namespaced key conventions (like `user:42`) that won’t collide with tag names, or use a predicate:
>
> ```js
> invalidate((k) => String(k).startsWith("user:"));
> ```

---

### **1.6 “How do I persist the default cache?”**

✅ **Confirmed — there are *two* persistence layers**

This module supports persistence via:

#### **A) Underlying cache persistence (policy-based)**

Enable `persist` via policy/config. This is delegated to `create-cache.js` → `ReactiveMap` persistence.

```js
import { configureDefaultCache } from "./cache.js";

configureDefaultCache({ persist: true }); // policy.persist = true
```

This uses the underlying persistence system (localStorage or IDB depending on capabilities), keyed by the default cache’s internal `persistKey` (`"rnr-cache:default"`).

#### **B) External “persistence adapter” (snapshot-based)**

Register an adapter and save/load snapshots manually (best-effort):

```js
import { registerPersistenceAdapter, snapshot, hydrate } from "./cache.js";

// Minimal adapter: memory example
const memory = new Map();
registerPersistenceAdapter({
  save(key, snap) { memory.set(key, snap); },
  load(key) { return memory.get(key) || null; }
});

// Save
const snap = snapshot({ persistKey: "my-app-cache" });

// Restore later
await hydrate(null, { persistKey: "my-app-cache" });
```

> Note
> The adapter path only runs when you pass `opts.persistKey` into `snapshot()` or `hydrate()`.

---

### **1.7 “What does `crossTab` actually do here?”**

✅ **Confirmed — multiple layers exist**

There are **three** relevant cross-tab concepts in this file:

1. **Underlying cache broadcast (`policy.crossTab`)**
   The default cache is created with `broadcast: !!policy.crossTab` (delegated down). This uses the underlying stack’s best-effort cross-tab sync.

2. **CacheObserver cross-tab option (internal)**
   When cross-tab is enabled in policy, the module tries to create a `CacheObserver` with `{ channel: "rnr-cache" }`. This is primarily used to make selector-style subscriptions reactive and can optionally participate in cross-tab observer behaviors.

3. **Optional “CrossTabAdapter” (explicit adapter registration)**
   `registerCrossTabAdapter(adapter)` adds an *additional* broadcast layer where this facade publishes invalidations and listens for incoming invalidation messages.

```js
import { registerCrossTabAdapter, invalidate } from "./cache.js";

// Example adapter using BroadcastChannel (best-effort)
const bc = new BroadcastChannel("my-cache");
registerCrossTabAdapter({
  publish(m) { bc.postMessage(m); },
  subscribe(fn) {
    const onMsg = (ev) => fn(ev.data);
    bc.addEventListener("message", onMsg);
    return () => bc.removeEventListener("message", onMsg);
  }
});

invalidate("user:42"); // publishes { kind:"invalidate", matcher:"user:42" }
```

> Warning
> The facade does **not** attach a `_from` field when publishing through your adapter.
> If your adapter delivers messages to the same tab that sent them, you may observe **duplicate invalidation** locally. (No infinite loop occurs because receipt does not re-publish.)

---

### **1.8 “How do I ‘revalidate’ without deleting data?”**

✅ **Confirmed**

This facade does not expose a dedicated `revalidate()` API. The design relies on **SWR** patterns underneath:

* `invalidate(...)` is the primary “nudge” mechanism.
* If fetchers are bound (via underlying mechanisms), invalidation causes background refresh on next access.

If you want to explicitly refetch, use `prefetch(key, fetcher)`:

```js
import { prefetch } from "./cache.js";

await prefetch("user:42", async () => {
  const res = await fetch("/api/user/42");
  return res.json();
});
```

> Note
> The adapter message kind `"revalidate"` is treated as `invalidate()` in this file (“nudge” semantics).

---

### **1.9 “Why does `invalidateMany()` yield sometimes?”**

✅ **Confirmed**

Bulk operations are **cooperatively scheduled** to avoid blocking:

* The facade uses `_SCHED.maxOpsPerTick` to cap work per tick.
* Between chunks, it awaits `yieldOnce()` based on the scheduler mode.

Configure it:

```js
import { configureScheduler, invalidateMany } from "./cache.js";

configureScheduler({ mode: "idle", sliceMs: 10, maxOpsPerTick: 250 });

await invalidateMany({ keys: Array.from({ length: 10_000 }, (_, i) => `k:${i}`) });
```

---

### **1.10 “Is this safe in SSR?”**

✅ **Confirmed (with caveats)**

This file uses environment guards (`globalThis`, `window`, feature checks) and generally avoids hard browser-only calls unless they exist.

However:

* Some behaviors are inherently browser-only when enabled (BroadcastChannel, localStorage, IndexedDB, `addEventListener` hooks in underlying modules).
* In SSR, the default cache can still be created, but persistence/cross-tab will typically degrade to no-ops or memory stubs depending on the underlying layer.

> Tip
> For SSR: use `snapshot()` on the server (to produce data) and `hydrate()` on the client (to restore), and keep persistence/cross-tab off in the SSR runtime.

---

### **1.11 “Does `withNamespace(ns)` isolate tags?”**

✅ **Confirmed**

**No.** Keys are namespaced (`ns::key`), but tags are treated as **global tag names**. That’s why the namespaced API does:

```js
invalidateTag: (tagName) => invalidateTag(String(tagName))
```

If you want per-namespace tags, encode the namespace into your tag strings:

```js
await tag("user:42", ["users", "ns:auth:users"]);
invalidateTag("ns:auth:users");
```

---

### **1.12 “How do I share cache plugins between `resource()` and the default cache?”**

✅ **Confirmed**

`resource()` (re-exported here) does **not** automatically bind to the default cache instance. It creates its own cache unless you pass a cache instance in `opts.cache`.

To share the default cache:

```js
import { resource, getDefaultCache } from "./cache.js";

const cache = getDefaultCache();

const userRes = resource(async (id) => {
  const res = await fetch(`/api/user/${id}`);
  return res.json();
}, { cache, key: () => "user:42", ttl: 30_000 });
```

If you want resource-level plugins, use `useResourcePlugin()` (re-exported from `resource.js`), which is **separate from** `useCachePlugin()`.

---

---

# **2. Reference Appendix**

## **2.1 Glossary**

| Term                       | Meaning in this module                                                                                                                      |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **Default cache**          | A lazily-created singleton created via `_createCache(...)` the first time you call `getDefaultCache()` or any facade op.                    |
| **Facade**                 | This module (`cache.js`) provides thin wrappers over the default cache plus helpers like namespaces, events, plugins, adapters.             |
| **TTL**                    | Time-to-live in ms. `ttl: 0` means “no caching” (entry expires immediately / is not persisted as a cache hit).                              |
| **SWR**                    | Stale-While-Revalidate window (ms). When TTL expires but still within SWR, stale value may be served while background refresh is scheduled. |
| **Dedupe window**          | Coalescing identical in-flight fetches for a short duration.                                                                                |
| **Policy**                 | Effective configuration derived from global policy + namespace policy + per-call overrides.                                                 |
| **Namespace key**          | A string key prefixed as `"<ns>::<key>"` produced by `nsKey(ns, key)`.                                                                      |
| **Matcher**                | A key, tag string, predicate, or spec object used to invalidate or subscribe.                                                               |
| **Cooperative scheduling** | Yielding work across microtasks/RAF/idle slices to avoid long tasks (used in bulk invalidation and tag/untag loops).                        |
| **Persistence adapter**    | Optional external adapter `{ save, load }` used by `snapshot()` / `hydrate()` only when `opts.persistKey` is provided.                      |
| **Cross-tab adapter**      | Optional adapter `{ publish, subscribe }` used to broadcast and receive invalidation messages across tabs.                                  |

---

## **2.2 Event Bus: Names & Payload Shapes**

The facade exposes a tiny event bus:

```js
import { on, off, emit } from "./cache.js";
```

These events are emitted by the facade (default cache scope):

| Event name      | When emitted                                                            | Payload shape                                      |
| --------------- | ----------------------------------------------------------------------- | -------------------------------------------------- |
| `"fetch:start"` | Right before facade `prefetch()` calls underlying `cache.prefetch(...)` | `{ key }`                                          |
| `"fetch:end"`   | When `prefetch()` resolves or rejects                                   | `{ key, ok: true }` or `{ key, ok: false, error }` |
| `"write"`       | After `set(key, ...)`                                                   | `{ key }`                                          |
| `"mutate"`      | After `mutate(key, ...)` completes                                      | `{ key }`                                          |
| `"invalidate"`  | After `invalidate(...)` / `invalidateMany(...)` runs                    | `{ matcher, count }`                               |
| `"hydrate"`     | After `hydrate(payload)` runs                                           | `{ size }`                                         |

**Example: instrument fetches**

```js
import { on, prefetch } from "./cache.js";

const offStart = on("fetch:start", ({ key }) => console.log("fetch start:", key));
const offEnd = on("fetch:end", ({ key, ok }) => console.log("fetch end:", key, ok));

await prefetch("user:42", () => fetch("/api/user/42").then(r => r.json()));

offStart();
offEnd();
```

> Note
> The event bus is local to this module instance. It’s not automatically broadcast across tabs.

---

## **2.3 `useCachePlugin()` Hook Reference**

`useCachePlugin(plugin)` registers **facade plugins** for the default cache.

Supported hooks (as documented in the source comment and used throughout this module):

| Hook                | Called when                                                        | Payload                                                                 |
| ------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| `onInit(ctx)`       | Best-effort when underlying cache initializes (via plugin mapping) | `ctx` (from underlying cache)                                           |
| `onRead(ctx)`       | `get(key)` is called OR underlying cache reports hit/miss          | `{ key, hit: boolean }` (facade) or `ctx`/`{miss:true,...ctx}` (mapped) |
| `onWrite(ctx)`      | `set()` or `mutate()` writes                                       | Usually `{ key }` or `{ key, kind:"mutate" }`                           |
| `onFetchStart(ctx)` | Facade `prefetch()` begins                                         | `{ key }`                                                               |
| `onFetchEnd(ctx)`   | Facade `prefetch()` ends                                           | `{ key, ok: boolean, error? }`                                          |
| `onInvalidate(ctx)` | `invalidate()` / `invalidateMany()` runs                           | `{ matcher, count }`                                                    |
| `onPersist(ctx)`    | `snapshot({ persistKey })` saves through persistence adapter       | `{ size }`                                                              |
| `onHydrate(ctx)`    | Default cache hydrates from snapshot                               | `{ size }`                                                              |
| `onSync(ctx)`       | Cross-tab adapter receives a message                               | `{ from:"adapter", ...msg }`                                            |
| `onError(err, ctx)` | Facade `prefetch()` throws or underlying cache reports error       | `err` + context object                                                  |

**Minimal plugin example**

```js
import { useCachePlugin, set } from "./cache.js";

const dispose = useCachePlugin({
  onWrite({ key }) {
    console.log("[cache] write:", key);
  },
  onInvalidate({ matcher, count }) {
    console.log("[cache] invalidated:", matcher, "count:", count);
  }
});

set("hello", "world");
dispose(); // unregisters and rebuilds default cache binding
```

> Warning
> Adding/removing a cache plugin triggers a **rebuild of the default cache** if it already exists (snapshot is serialized and re-hydrated best-effort). This is intentional so plugins bind into the underlying cache options.

---

## **2.4 Snapshot & Hydration Payload Shapes**

### **2.4.1 Default cache snapshot (`snapshot()` / `dehydrate`)**

The facade calls the underlying cache’s `serialize(opts)` and returns a minimal JSON-serializable snapshot:

```ts
type CacheSnapshot = {
  v: number,
  entries: Array<[primKey: any, value: any, meta: any]>
}
```

A typical entry shape (from the underlying reactive-map snapshot) is:

```js
[
  "user:42",              // primKey (only guaranteed for primitive keys)
  { id: 42, name: "Ada" },
  { h: "s:user:42", ts: 1730000000000, ttl: 60000, swr: 30000, tags: ["user"] }
]
```

> Note
> For non-primitive keys, the snapshot may store `primKey` as `undefined` and rely on `meta.h` (a hash). That affects portability—prefer string keys for SSR snapshots.

### **2.4.2 Hydration (`hydrate(payload)` / `hydrate(null, {persistKey})`)**

Hydration does:

* If `payload` is falsy and a persistence adapter exists, it tries `adapter.load(persistKey)`.
* If a payload exists, it calls the underlying `cache.hydrate(payload)`.

The underlying hydrate path is designed to be **time-sliced** (non-blocking) by the cache implementation.

---

## **2.5 Matcher Semantics (Invalidate + Subscribe)**

### **2.5.1 `invalidate(arg)` matcher types**

`invalidate(arg)` forwards directly to the underlying cache’s invalidation:

✅ Confirmed matcher categories:

* **Key:** any value used as a key (string/number/object/etc.)
* **Tag:** a **string** (but ambiguous with exact key strings)
* **Predicate:** a function `(key) => boolean` (the underlying reactive-map calls it with the **key only**)

> Tip
> If you need the value in your predicate logic, use `subscribe()` on the underlying cache directly and maintain your own index.

### **2.5.2 `invalidateMany(input)` shape**

`invalidateMany()` accepts:

* `input` as an array → treated as `{ keys: input }`
* or `input` object:

```ts
type InvalidateManySpec = {
  keys?: any | any[],
  tags?: any | any[],
  predicate?: (key:any) => boolean
}
```

It invalidates keys first, then tags, then predicate.

### **2.5.3 `subscribe(target, cb, opts)` ambiguity**

✅ Confirmed

* If `target` is a function and `cb` is a function and the internal observer exists, the facade interprets it as:

```ts
subscribe(
  selectorFn: (get:(key:any)=>any)=>any,
  cb:(derived:any)=>void,
  opts?: { deps?: any[]|string, lane?: "high"|"normal"|"low", structural?: boolean }
)
```

* Otherwise it delegates to the underlying cache’s `subscribe(pattern, cb, opts)` which supports:

  * exact key (string without `*`)
  * glob patterns (`*`)
  * predicate pattern `(key, value) => boolean`

---

## **2.6 Namespace Key Format & Key Normalization**

### **2.6.1 The format**

A namespaced key is always a string:

```
<namespace>::<normalizedKey>
```

Examples:

```js
"user"         -> "auth::user"
42             -> "auth::42"
{ id: 1 }      -> 'auth::{"id":1}'
["a", "b"]     -> "auth::[a,b]"
```

### **2.6.2 Normalization caveat: cycles**

✅ **Confirmed**

The normalization used for objects is a minimal stable stringify that **does not support cycles**. Cyclic objects will throw or overflow.

> Warning
> Do not use cyclic objects as keys with `withNamespace()` (or any API path that calls `nsKey()`).

---

## **2.7 Quick Reference: “What emits what?”**

* **Facade event bus** (`on/off/emit`) is separate from:

  * cache change subscriptions (`subscribe(...)`)
  * plugin hooks (`useCachePlugin(...)`)
* **`subscribe(...)`** listens to cache changes; **`on("invalidate")`** listens to facade-level events.
* **`registerPersistenceAdapter(...)`** only affects:

  * `snapshot({ persistKey })`
  * `hydrate(null, { persistKey })`
* **Underlying persistence** (`persist: true`) is separate and handled by the underlying cache stack.

---

## **2.8 Chapter Summary**

In this chapter you now have:

* A precise list of the facade’s real-world “gotchas” (TTL overrides, tagging TTL reset, subscribe ambiguity).
* Canonical payload shapes for:

  * event bus messages
  * plugin hooks
  * snapshots/hydration
* Concrete guidance for avoiding ambiguous behavior (predicate subscribe vs selector subscribe, key vs tag collisions, `undefined` values).

---

🎉 **CHAPTER 16 COMPLETE**

Reply: **“Begin Chapter 17”** to continue.
