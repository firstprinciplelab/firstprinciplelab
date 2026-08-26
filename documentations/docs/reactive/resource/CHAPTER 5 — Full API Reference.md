# **RawNode Reactive — `resources/assets/js/reactive/libs/resource.js` Documentation**

## **CHAPTER 5 — Full API Reference**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What This Chapter Covers**

This chapter is the **exhaustive API reference** for `resource.js`.

You’ll get:

* Every **public export** from the module
* The **full returned API surface** of `resource(fetcher, opts)`
* Exact runtime semantics (dedupe, SWR, scheduling lanes, suspense throws, retries)
* Event + plugin hook names and payload shapes
* Known “declared but unused” options (so you don’t configure ghosts)

> Note
> This chapter is intentionally “reference-dense.” For conceptual usage patterns, see earlier chapters (e.g. Quick Start, Mental Model). For option strategy + presets, Chapter 6 goes deeper.

---

# **2. Module Export Surface**

## **2.1 Export Table**

| Export              | Type                                                                               | Purpose                                                           | Stable?                   |
| ------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------- |
| `useResourcePlugin` | `(plugin: object) => () => void`                                                   | Registers a **global (module-level)** resource plugin hook object | ✅ Confirmed               |
| `resource`          | `(fetcher: Fetcher, opts?: ResourceOptions) => ResourceApi`                        | Creates a **feature-rich SWR resource** with signals + controls   | ✅ Confirmed               |
| `dehydrate`         | `(res: ResourceApi \| ResourceApi[], opts?: {...}) => { v:number, entries:any[] }` | “SSR snapshot” helper **(currently best-effort / limited)**       | 🧪 Experimental / limited |
| `rehydrate`         | `(cache: Cache, snap: Snapshot, opts?: {...}) => void`                             | Hydrates a cache snapshot + optional global revalidate            | ✅ Confirmed               |

---

# **3. `useResourcePlugin(plugin)`**

## **3.1 Signature**

```js
export function useResourcePlugin(plugin): () => void
```

## **3.2 Purpose**

Registers a **global plugin object** into a module-level Set.

* The plugin is **shared across all resources** created from this module instance.
* Plugin hooks are called **best-effort**:

  * Hook calls are wrapped in `try/catch`
  * Plugin errors are swallowed (they won’t break your app)

## **3.3 Parameters**

| Param    | Type     | Required | Meaning                                         |
| -------- | -------- | -------- | ----------------------------------------------- |
| `plugin` | `object` | yes      | Any object; hook functions are detected by name |

If `plugin` is not an object (or is falsy), the function returns a **no-op uninstaller**.

## **3.4 Return Value**

Returns an **unregister function**:

```js
const stop = useResourcePlugin(plugin);
stop(); // removes it
```

## **3.5 Supported Plugin Hooks**

This module calls the following plugin hook names (if present on your plugin object):

| Hook name          | When it fires                                    | Payload shape                                 |
| ------------------ | ------------------------------------------------ | --------------------------------------------- |
| `onResourceCreate` | Immediately after a resource instance is created | `{ key: string }`                             |
| `onRequestStart`   | Immediately before a fetcher call begins         | `{ key: string, reason: string }`             |
| `onRequestEnd`     | After a request finishes (success or error)      | `{ key: string }`                             |
| `onDispose`        | When `resource.dispose()` is called              | `{ key: string }`                             |
| `onResourceEvent`  | Every time a resource emits an internal event    | `{ name: string, payload: any, key: string }` |

> Tip
> If you want “everything,” implement **only** `onResourceEvent` and log/aggregate by `name`. It’s the most general hook.

## **3.6 Example — Minimal Logger Plugin**

```js
import { useResourcePlugin, resource } from "/libs/resource.js";

const uninstall = useResourcePlugin({
  onResourceCreate({ key }) {
    console.log("[resource:create]", key);
  },
  onRequestStart({ key, reason }) {
    console.log("[resource:request:start]", key, reason);
  },
  onRequestEnd({ key }) {
    console.log("[resource:request:end]", key);
  },
  onResourceEvent({ name, payload, key }) {
    console.log("[resource:event]", key, name, payload);
  },
  onDispose({ key }) {
    console.log("[resource:dispose]", key);
  },
});

const user = resource(async (id, { signal }) => {
  const r = await fetch(`/api/users/${id}`, { signal });
  return r.json();
}, { key: () => "user" });

user.load(123);

// Later:
uninstall();
```

## **3.7 Example — Collect Basic Metrics**

```js
import { useResourcePlugin } from "/libs/resource.js";

const metrics = new Map(); // key -> { starts, ends, events }

useResourcePlugin({
  onRequestStart({ key }) {
    const m = metrics.get(key) || { starts: 0, ends: 0, events: 0 };
    m.starts++;
    metrics.set(key, m);
  },
  onRequestEnd({ key }) {
    const m = metrics.get(key) || { starts: 0, ends: 0, events: 0 };
    m.ends++;
    metrics.set(key, m);
  },
  onResourceEvent({ key }) {
    const m = metrics.get(key) || { starts: 0, ends: 0, events: 0 };
    m.events++;
    metrics.set(key, m);
  },
});

// You can inspect `metrics` in devtools at any time.
```

---

# **4. `resource(fetcher, opts)`**

## **4.1 Signature**

```js
export function resource(fetcher, opts = {}): ResourceApi
```

## **4.2 The Fetcher Contract**

### **Fetcher Type**

```js
/**
 * @callback Fetcher
 * @param {any} [params]
 * @param {{ signal: AbortSignal, ctx?: any }} [ctx]
 * @returns {any|Promise<any>}
 */
```

### **How `params` is computed**

* If you never call `.load(...)`, `params` is `undefined`.
* If you call `.load(x)` with a single argument: `params === x`
* If you call `.load(a, b, c)` with multiple arguments: `params === [a, b, c]`

### **How `ctx` is passed**

Your fetcher receives:

* `ctx.signal` — the AbortSignal for cancellation / superseding
* `ctx.ctx` — **whatever you passed** as `opts.fetcherContext`

Example:

```js
const r = resource(async (params, { signal, ctx }) => {
  // ctx === opts.fetcherContext
}, { fetcherContext: { token: "abc" } });
```

> Warning
> `resource.js` always creates an AbortController when available.
> The option `opts.abortable` exists in JSDoc but is **not used** by this module (see §4.4).

---

## **4.3 ResourceOptions (Full Table)**

Below is the complete options contract as implemented by this module.

> Legend
>
> * ✅ Confirmed: directly used by the code
> * ⚠️ Declared but unused: present in JSDoc, ignored at runtime by this module
> * 🧪 Delegated: behavior mostly defined by the underlying cache implementation

| Option                   | Type                                                 |                                                                   Default | Meaning                               | Notes                                                                                                                                                                                             |
| ------------------------ | ---------------------------------------------------- | ------------------------------------------------------------------------: | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `key`                    | `string \| () => string`                             |                                                             default keyFn | Resource key (stable identity)        | ✅ Confirmed. If omitted, key is derived via a stable stringify of load args.                                                                                                                      |
| `cache`                  | `ReturnType<createCache>`                            |                                                              auto-created | Use a shared cache instance           | ✅ Confirmed. Strongly recommended for app-wide dedupe + SSR hydration.                                                                                                                            |
| `ttl`                    | `number`                                             |                                                                       `0` | TTL in ms                             | ✅ Confirmed. `0` disables TTL freshness.                                                                                                                                                          |
| `swr`                    | `boolean \| number`                                  |                                                                  computed | Stale-while-revalidate window         | ✅ Confirmed. See §4.3.1 for computed behavior.                                                                                                                                                    |
| `dedupeWindow`           | `number`                                             |                                                     cache policy or `200` | Coalesce inflight requests (same key) | ✅ Confirmed. Applies across resources via module-level singleflight.                                                                                                                              |
| `gcMaxSize`              | `number`                                             |                                                                    `1000` | Max entries for the default cache     | ✅ Confirmed (only affects auto-created cache).                                                                                                                                                    |
| `revalidateOnFocus`      | `boolean`                                            |                                                                   `false` | Refresh on focus/visibility           | ✅ Confirmed, but cleanup depends on reactive scope (see §4.6).                                                                                                                                    |
| `revalidateOnReconnect`  | `boolean`                                            |                                                                   `false` | Refresh on `online`                   | ✅ Confirmed, but cleanup depends on reactive scope (see §4.6).                                                                                                                                    |
| `revalidateOnVisibility` | `boolean`                                            |                                                                         — | Refetch when tab visible              | ⚠️ Declared but unused by this module.                                                                                                                                                            |
| `initialData`            | `any`                                                |                                                               `undefined` | Seed initial `data()` value           | ✅ Confirmed. Does **not** set `updatedAt` automatically (see §4.6).                                                                                                                               |
| `persist`                | `boolean \| { driver?, keyPrefix? }`                 |                                                                   `false` | Persistence hint                      | ✅ Confirmed partially: this module uses **only truthiness** + optional `keyPrefix` mapping to cache namespace. `driver` is ignored here. 🧪 Real persistence is implemented inside `createCache`. |
| `retry`                  | `{ attempts?, backoff?, baseDelayMs?, maxDelayMs? }` | `{ attempts:1, backoff:'exponential', baseDelayMs:250, maxDelayMs:2000 }` | Retry policy for `refresh()`          | ✅ Confirmed. `refresh()` merges base defaults + `opts.retry` + `userOpts.retry`.                                                                                                                  |
| `priority`               | `'low' \| 'normal' \| 'high'`                        |                                                                `'normal'` | Scheduling lane for callbacks/events  | ✅ Confirmed. Affects internal event queue + `onSuccess/onError/onSettled`.                                                                                                                        |
| `suspense`               | `boolean`                                            |                                                                   `false` | `get()` throws a Promise until ready  | ✅ Confirmed. See `get()` in §5.4.                                                                                                                                                                 |
| `transform`              | `{ serialize?, deserialize? }`                       |                                                                         — | Data transform hooks                  | ⚠️ Declared but unused by this module.                                                                                                                                                            |
| `fetcherContext`         | `any`                                                |                                                               `undefined` | Passed to fetcher as `{ ctx }`        | ✅ Confirmed.                                                                                                                                                                                      |
| `abortable`              | `boolean`                                            |                                                                    `true` | Toggle abort support                  | ⚠️ Declared but unused by this module.                                                                                                                                                            |
| `onSuccess`              | `(data, meta) => void`                               |                                                                         — | Called after successful refresh       | ✅ Confirmed. Runs via internal scheduler queue (async).                                                                                                                                           |
| `onError`                | `(err, meta) => void`                                |                                                                         — | Called after failed refresh           | ✅ Confirmed. Runs via internal scheduler queue (async).                                                                                                                                           |
| `onSettled`              | `(resOrErr, meta) => void`                           |                                                                         — | Called after request finishes         | ✅ Confirmed. Runs via internal scheduler queue (async).                                                                                                                                           |
| `schedule`               | `{ mode?, sliceMs? }`                                |                                         `{ mode:'microtask', sliceMs:7 }` | Cooperative fan-out policy            | ✅ Confirmed. Governs the internal callback/event queue.                                                                                                                                           |

### **4.3.1 How `swr` is computed for the default cache**

When this module auto-creates a cache, it computes `swr` like this:

* If `opts.swr === false` → `swr = 0`
* Else if `ttl > 0`:

  * if `opts.swr === true` → `swr = ttl`
  * else if `opts.swr` is a number → `swr = opts.swr`
  * else → `swr = 0`
* Else (ttl is 0) → `swr = 0`

> Tip
> If you want SWR behavior, you must set `ttl > 0`. With `ttl = 0`, SWR is effectively disabled.

---

# **5. The Returned `ResourceApi` Object**

`resource(fetcher, opts)` returns an object with **signals**, **accessors**, **controls**, **subscriptions**, and **lifecycle** methods.

## **5.1 ResourceApi Surface Table**

| Property     | Type                                       | Category     | Purpose                                            | Stable?                  |         |         |               |   |
| ------------ | ------------------------------------------ | ------------ | -------------------------------------------------- | ------------------------ | ------- | ------- | ------------- | - |
| `data`       | `Signal<any>`                              | signal       | Last known good value                              | ✅                        |         |         |               |   |
| `error`      | `Signal<any>`                              | signal       | Last error (or `null`)                             | ✅                        |         |         |               |   |
| `status`     | `Signal<ResourceStatus>`                   | signal       | `'idle'                                            | 'loading'                | 'ready' | 'error' | 'refreshing'` | ✅ |
| `isLoading`  | `() => boolean`                            | computed     | `true` when loading/refreshing                     | ✅                        |         |         |               |   |
| `isStale`    | `() => boolean`                            | computed     | TTL/SWR-based stale indicator                      | ✅                        |         |         |               |   |
| `updatedAt`  | `Signal<number                             | null>`       | signal                                             | Local “last update time” | ✅       |         |               |   |
| `fetching`   | `() => boolean`                            | computed     | Alias of `isLoading()`                             | ✅                        |         |         |               |   |
| `peek`       | `() => any`                                | accessor     | Reads from cache without LRU touch                 | ✅                        |         |         |               |   |
| `get`        | `() => any` (may throw)                    | accessor     | Reads `data()`, supports suspense + error throwing | ✅                        |         |         |               |   |
| `refresh`    | `(userOpts?) => Promise<any>`              | control      | Fetch now (retry + dedupe + abort)                 | ✅                        |         |         |               |   |
| `prefetch`   | `(userOpts?) => Promise<void>`             | control      | Warm the cache for current key                     | ✅                        |         |         |               |   |
| `mutate`     | `(updaterOrValue, mopts?) => Promise<any>` | control      | Optimistic update via cache                        | ✅                        |         |         |               |   |
| `cancel`     | `(reason?) => void`                        | control      | Abort current request (if any)                     | ✅                        |         |         |               |   |
| `subscribe`  | `(fn) => () => void`                       | subscription | Reactively listen to `{data,error,status}`         | ✅                        |         |         |               |   |
| `select`     | `(selector) => () => any`                  | selector     | Derived getter from `data()`                       | ✅                        |         |         |               |   |
| `on`         | `(name, handler) => () => void`            | events       | Listen to internal resource events                 | ✅                        |         |         |               |   |
| `dispose`    | `() => void`                               | lifecycle    | Tear down effects, cancel fetch, clear handlers    | ✅                        |         |         |               |   |
| `loading`    | `() => boolean`                            | legacy       | Alias of `isLoading`                               | ✅                        |         |         |               |   |
| `load`       | `(...args) => Promise<any>`                | legacy       | Set params + key + refresh                         | ✅                        |         |         |               |   |
| `invalidate` | `(match?) => any`                          | legacy       | Delegates to cache.invalidate                      | ✅                        |         |         |               |   |
| `revalidate` | `() => Promise<any>`                       | legacy       | Alias of refresh with reason `"revalidate"`        | ✅                        |         |         |               |   |

---

## **5.2 Signals**

### **`data: Signal<any>`**

* Holds the last successful value (or `initialData`).
* Updated from:

  * successful `refresh()`
  * cache writes (`prefetch()`, `mutate()`, any cache update for the same key)

```js
const value = res.data();
res.data.set(nextValue);
```

### **`error: Signal<any>`**

* `null` on success
* set to the thrown error object on failure

### **`status: Signal<ResourceStatus>`**

Possible values:

* `'idle'`
* `'loading'`
* `'refreshing'`
* `'ready'`
* `'error'`
* `'stale'` *(declared, but not actively set by this module)*

> Note
> This module emits a `"stale"` **event**, and exposes `isStale()`, but it does **not** set `status()` to `'stale'` in current code. Treat `'stale'` as reserved.

### **`updatedAt: Signal<number|null>`**

* Starts as `null`
* Set to `Date.now()` after a successful refresh or a cache-driven data mirror update

> Warning
> `initialData` does not automatically set `updatedAt`. TTL freshness begins once something actually updates the resource value through its mirror/refresh path.

---

## **5.3 Accessors**

### **`peek(): any`**

Reads from the underlying cache **without touching LRU recency**.

* Returns cached value or `undefined`
* Does not throw
* Does not trigger refresh

```js
const v = res.peek();
```

### **`get(): any` (may throw)**

`get()` is the “strict read” accessor.

Behavior:

1. If `opts.suspense === true` and:

   * `status() === "loading"` **OR**
   * `data() === undefined`
     → it **throws a Promise** from `refresh({ reason: "suspense" })`

2. If `status() === "error"` and `error()` is truthy
   → it **throws the error**

3. Otherwise
   → returns `data()`

#### Example — Suspense-style Consumption

```js
const user = resource(fetchUser, { suspense: true, key: () => "user:123" });

try {
  const u = user.get(); // may throw Promise or Error
  console.log("User:", u);
} catch (thrown) {
  if (thrown && typeof thrown.then === "function") {
    // Promise: show loading UI and retry later
    thrown.then(() => console.log("Now ready"));
  } else {
    console.error("Hard error:", thrown);
  }
}
```

#### Example — Non-suspense Consumption

```js
const user = resource(fetchUser, { key: () => "user:123" });

const u = user.get();       // returns undefined until ready
const st = user.status();   // 'idle' or 'loading' etc.
```

> Warning
> If you call `cancel()` during a running request, your fetcher may reject with an AbortError, which can put the resource into `status() === "error"` depending on fetcher behavior.

---

## **5.4 Controls**

### **`refresh(userOpts?): Promise<any>`**

Fetches now using:

* module-level dedupe (`dedupeWindow`)
* abort superseding (resource-local AbortController)
* retry loop (`opts.retry` merged with `userOpts.retry`)

#### `userOpts` shape (supported by current code)

| Field    | Type     | Meaning                                |
| -------- | -------- | -------------------------------------- |
| `reason` | `string` | Reason label emitted in events/plugins |
| `retry`  | `object` | Overrides retry policy for this call   |

Retry policy fields:

* `attempts` (number, default `1`)
* `backoff` (`'exponential'|'jitter'|'fixed'`)
* `baseDelayMs` (default `250`)
* `maxDelayMs` (default `2000`)

#### Example — Refresh with a Custom Retry Policy

```js
await res.refresh({
  reason: "user-click",
  retry: { attempts: 3, backoff: "jitter", baseDelayMs: 200, maxDelayMs: 1500 }
});
```

#### Example — Refresh + Observe Status

```js
res.on("refresh", ({ reason }) => console.log("Refreshing:", reason));
res.on("success", ({ value }) => console.log("New value:", value));
res.on("error", ({ error }) => console.log("Failed:", error));

res.refresh();
```

> Note
> `onSuccess`, `onError`, and `onSettled` are scheduled through the internal cooperative queue. They are **async** relative to the Promise resolution.

---

### **`prefetch(userOpts?): Promise<void>`**

Warms the cache using the underlying cache’s `prefetch` mechanism.

* Uses the current `_keyStr`
* Uses the current `_params`
* Emits `"revalidate"` event on success (best-effort)

Supported `userOpts`:

| Field    | Type     | Meaning                                    |
| -------- | -------- | ------------------------------------------ |
| `reason` | `string` | Recorded in cache prefetch reason + events |

#### Example — Prefetch Before Navigation

```js
await res.prefetch({ reason: "hover-intent" });
// Data may become available afterwards via cache update mirroring.
```

> Note
> `prefetch()` does not explicitly set `status()` to `"loading"`. If data arrives via cache mirroring, you may see `data()` update while `status()` remains `"idle"` depending on how the underlying cache signals status.

---

### **`mutate(updaterOrValue, mopts?): Promise<any>`**

Delegates to the underlying cache:

```js
await cache.mutate(key, updaterOrValue, mopts)
```

* Supports optimistic updates (value or updater function)
* Advanced behavior (remote sync / rollback / conflict strategy) is implemented by the cache layer (see `create-cache.js`)

#### Example — Simple Optimistic Patch

```js
await res.mutate(prev => ({ ...prev, liked: true }));
```

#### Example — Remote Sync + Rollback (Delegated to Cache)

```js
await res.mutate(
  prev => ({ ...prev, liked: true }),
  {
    remote: async (optimistic, prev) => {
      const r = await fetch("/api/like", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: optimistic.id }),
      });
      return r.json();
    },
    rollbackOnError: true,
    conflict: "server-wins", // cache-level policy
  }
);
```

---

### **`cancel(reason?): void`**

Aborts the current in-flight request (if any):

* Calls `AbortController.abort()`
* Emits `"cancel"` event `{ key, reason }`

```js
res.cancel("user-navigated-away");
```

> Warning
> Cancel does not guarantee a “clean” state transition. If the aborted fetch rejects, the resource can enter `status() === "error"`.

---

## **5.5 Subscriptions, Selectors, and Events**

### **`subscribe(fn): () => void`**

Creates a reactive effect that calls your function with:

```js
{ data: any, error: any, status: ResourceStatus }
```

Returns an unsubscribe disposer.

#### Example — Subscribe for UI Updates

```js
const stop = res.subscribe(({ data, error, status }) => {
  console.log("status:", status, "data:", data, "error:", error);
});

// later:
stop();
```

#### Example — Subscribe + Filter Only “Ready”

```js
res.subscribe(({ data, status }) => {
  if (status === "ready") {
    console.log("Ready:", data);
  }
});
```

---

### **`select(selectorFn): () => any`**

Creates a computed getter derived from `data()`:

```js
const name = res.select(d => d?.name ?? "anonymous");
console.log(name());
```

#### Example — Derived Getter for a Single Field

```js
const title = res.select(post => post?.title);
```

#### Example — Derived Getter with Defaulting

```js
const itemCount = res.select(list => Array.isArray(list) ? list.length : 0);
```

> Tip
> `select()` does not do structural equality checks. If your selector returns a new object each time, consumers will see it as “changed” every time.

---

### **`on(name, handler): () => void`**

Registers a handler for internal resource events.

* Handlers run **best-effort** (errors swallowed)
* Handlers are scheduled via the internal cooperative queue (priority lane)

#### Supported Event Names (Emitted by this module)

| Event          | When it fires                                                    | Payload           |
| -------------- | ---------------------------------------------------------------- | ----------------- |
| `"refresh"`    | When a refresh begins                                            | `{ key, reason }` |
| `"success"`    | When refresh resolves successfully                               | `{ key, value }`  |
| `"error"`      | When refresh fails                                               | `{ key, error }`  |
| `"cancel"`     | When `cancel()` is called                                        | `{ key, reason }` |
| `"mutate"`     | After `mutate()` completes                                       | `{ key, meta }`   |
| `"revalidate"` | After a successful `prefetch()`                                  | `{ key }`         |
| `"stale"`      | When cache/meta indicates staleness while `status() === "ready"` | `{ key }`         |
| `"dispose"`    | When `dispose()` is called                                       | `{ key }`         |

#### Example — React to Stale Data

```js
res.on("stale", ({ key }) => {
  console.log("Stale while serving:", key);
  // Optionally:
  res.refresh({ reason: "stale" }).catch(() => {});
});
```

---

## **5.6 Lifecycle**

### **`dispose(): void`**

Tears down internal tracking:

* Stops cache mirroring effects
* Cancels cache handle (if supported)
* Aborts the current request
* Clears local event handlers
* Emits `"dispose"` event
* Fires plugin hook `onDispose`

```js
res.dispose();
```

> Warning
> DOM event listeners registered by `revalidateOnFocus` / `revalidateOnReconnect` are registered via `onCleanup(...)`, which only works inside an active reactive scope. If `onCleanup` is a no-op (common outside effects), those listeners may not be removed automatically. See §6.2.

---

# **6. SSR Helpers: `dehydrate()` and `rehydrate()`**

## **6.1 `dehydrate(res, opts)` (Best-effort / Limited)**

### Signature

```js
export function dehydrate(res, opts = {}): { v:number, entries:any[] }
```

### What it *claims* to do

“Dehydrate one or many resources into a compact snapshot (SSR).”

### What it actually does in current code

It creates a **fresh cache instance** and returns `cache.serialize(...)`.

Because the resource instance **does not expose its internal cache**, this helper cannot currently read your actual resource entries.

> Warning
> Treat `dehydrate()` as a **shape helper** (snapshot format) rather than a real serializer of existing resource instances. For real SSR snapshots, serialize your app-level shared cache directly (recommended below).

### Recommended SSR approach (real snapshot)

```js
import { createCache } from "/libs/create-cache.js";
import { resource } from "/libs/resource.js";

// SERVER:
const cache = createCache({ ttl: 10_000, swr: 10_000 });

const user = resource(fetchUser, { cache, key: () => "user:123" });
await user.refresh({ reason: "ssr" });

const snap = cache.serialize(); // ✅ real snapshot
// embed `snap` in HTML
```

---

## **6.2 `rehydrate(cache, snap, opts)`**

### Signature

```js
export function rehydrate(cache, snap, opts = {}): void
```

### Behavior

* If `cache` is missing or has no `hydrate()` function → no-op
* Otherwise:

  1. Calls `cache.hydrate(snap)`
  2. If `opts.revalidateOnHydrate === true`, schedules a microtask to:

     * `cache.invalidate(() => true)` (global invalidate)

#### Options

| Option                | Type      | Default | Meaning                                                            |
| --------------------- | --------- | ------: | ------------------------------------------------------------------ |
| `revalidateOnHydrate` | `boolean` | `false` | After hydration, mark all cache keys invalid to nudge revalidation |

#### Example — Client Hydration

```js
import { createCache } from "/libs/create-cache.js";
import { rehydrate, resource } from "/libs/resource.js";

const cache = createCache({ ttl: 10_000, swr: 10_000 });

// snap comes from server HTML (window.__SNAP__)
rehydrate(cache, window.__SNAP__, { revalidateOnHydrate: true });

const user = resource(fetchUser, { cache, key: () => "user:123" });

// user.data() can now read from hydrated cache (depending on key match).
// user.refresh() can revalidate if needed.
```

---

# **7. Edge Cases & Gotchas (API-Relevant)**

## **7.1 Options That Are Declared But Ignored**

These exist in JSDoc but are **not referenced** by this module’s runtime logic:

* `revalidateOnVisibility` (ignored)
* `abortable` (ignored)
* `transform.serialize / transform.deserialize` (ignored)
* `persist.driver` (ignored; persistence driver selection is delegated to the cache layer)

If you need these behaviors, implement them via:

* a custom `cache` instance, or
* higher-level app orchestration (router/view layer)

---

## **7.2 `revalidateOnFocus` / `revalidateOnReconnect` Cleanup Depends on Reactive Scope**

This module registers DOM event listeners and then calls `onCleanup(() => removeEventListener(...))`.

In the underlying reactive core, `onCleanup(fn)` only registers when called inside an active effect/computed scope. If not, it no-ops.

Practical consequences:

* If you create resources at module scope (common), **those listeners may persist**
* `dispose()` does **not** explicitly remove these DOM listeners

**Best practice:** Prefer cache-level invalidation triggers (which are already built into the cache), or create resources within a lifecycle-managed reactive scope if your framework provides one.

---

## **7.3 `status()` May Not Reflect “Hydrated but Ready”**

Because of how status mirroring works:

* Cache writes/hydration can update `data()`
* But `status()` may remain `"idle"` until a refresh path sets `"ready"`

**Best practice:** treat `data() !== undefined` as the true “ready-to-render” gate if you hydrate/seed data.

---

## **7.4 Default Key Format Includes Quotes**

If you don’t pass `opts.key`, the default key is based on a stable stringify of load args.

* With **no args**, the default is a stable stringify of `"default"` which yields a string containing quotes.

This is totally valid, but it means:

* Keys may look like JSON fragments (by design)
* It’s often better to provide a readable `key: () => "users:list"` for debugging clarity

---

# **8. Chapter Summary**

In this chapter you now have the complete API reference for `resource.js`:

* Public exports (`useResourcePlugin`, `resource`, `dehydrate`, `rehydrate`)
* Full returned `ResourceApi` shape
* Exact semantics for `get()` suspense throws, dedupe, retry, scheduling lanes, events
* Explicit callouts for **declared-but-unused** options and SSR helper limitations

---

Reply: **“Begin Chapter 6”** to continue.
