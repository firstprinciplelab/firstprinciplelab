# **RawNode Reactive Resource — `resource.js` Documentation**

## **CHAPTER 9 — Debugging & Troubleshooting**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **9.1 Debugging Philosophy: “Observable by Default”**

`resource.js` is intentionally built so that **every important runtime fact is visible** without devtools magic:

* **State is always readable** via signals (`data()`, `error()`, `status()`, `updatedAt()`, …). <!-- :contentReference[oaicite:0]{index=0} -->
* **Lifecycle is traceable** via:

  * a **per-resource event bus** (`resource.on(...)`) <!-- :contentReference[oaicite:1]{index=1} -->
  * a **global plugin bus** (`useResourcePlugin(...)`) <!-- :contentReference[oaicite:2]{index=2} -->
* **Work is intentionally scheduled** (microtask/raf/idle slices), so handlers won’t “randomly block” the UI—even when you attach heavy logging. <!-- :contentReference[oaicite:3]{index=3} -->

> Note
> Most “resource bugs” are actually **key bugs** (unstable keying) or **lifecycle bugs** (resource not disposed / not refreshed / wrong cache instance). This chapter is designed to help you prove which one it is.

---

# **9.2 Live State Inspection: What You Can Read at Any Time**

Every resource instance returns a stable API with signals and helpers. For debugging, these are the ones you’ll reach for constantly:

## **9.2.1 Signals and what they mean**

| Signal                       | Type                                                                   | What it tells you                                    | Debugging tip                                                                                            |               |                                                                                                                        |
| ---------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `data()`                     | `any`                                                                  | Last “good” value held by the resource               | `undefined` means “no value yet” (or cleared before your resource saw it).                               |               |                                                                                                                        |
| `error()`                    | `any` | `null`                                                         | Most recent error assigned                           | Doesn’t auto-clear unless a successful value is seen/produced.                                           |               |                                                                                                                        |
| `status()`                   | `'idle' \| 'loading' \| 'ready' \| 'stale' \| 'error' \| 'refreshing'` | Current lifecycle label                              | Don’t treat as “has data”—you can have data with `idle`. <!-- :contentReference[oaicite:4]{index=4} -->  |               |                                                                                                                        |
| `updatedAt()`                | `number \| null`                                                       | When the resource last updated its “freshness clock” | `null` means “never updated via mirror/success yet”. <!-- :contentReference[oaicite:5]{index=5} -->      |               |                                                                                                                        |
| `isLoading()` / `fetching()` | `boolean`                                                              | `status() === 'loading'                              |                                                                                                          | 'refreshing'` | Useful for spinners—but may be short-lived because work is cooperative. <!-- :contentReference[oaicite:6]{index=6} --> |
| `isStale()`                  | `boolean`                                                              | Stale determination based on `updatedAt()` + TTL/SWR | Won’t be `true` if `ttl <= 0` or `updatedAt()` is `null`. <!-- :contentReference[oaicite:7]{index=7} --> |               |                                                                                                                        |

### Quick “print the whole state” helper

```js
function snapshot(res) {
  return {
    status: res.status(),
    isLoading: res.isLoading(),
    isStale: res.isStale(),
    updatedAt: res.updatedAt(),
    data: res.data(),
    error: res.error(),
  };
}
```

---

## **9.2.2 Cache-level inspection via `peek()`**

Resource exposes:

* `peek()` → reads the cache for the current key **without LRU touch**. <!-- :contentReference[oaicite:8]{index=8} -->
* `get()` → reads the resource value (and can throw in `suspense` mode). <!-- :contentReference[oaicite:9]{index=9} -->

This distinction is crucial when debugging “why did my cache entry disappear?” vs “why does my UI still show data?”.

### Example: Verify “resource shows last-good, but cache is empty”

```js
const vCache = res.peek();
const vRes = res.data();

console.log({ vCache, vRes });
// If vCache is undefined but vRes is non-undefined,
// you are looking at SWR-style "last good value".
```

---

# **9.3 Event Stream Debugging**

There are *two* event systems:

1. **Per-resource events**: `res.on(name, handler)`
2. **Global plugin hooks**: `useResourcePlugin(plugin)`

They solve different debugging problems.

---

## **9.3.1 Per-resource events: `res.on(name, handler)`**

Each resource instance has a small event bus:

* `.on(name, handler)` registers a handler.
* Events are dispatched through a **cooperative queue** (high/normal/low lanes) to avoid long tasks. <!-- :contentReference[oaicite:10]{index=10} -->
* Handlers are **best-effort**: exceptions are swallowed (your app won’t crash because a logger threw). <!-- :contentReference[oaicite:11]{index=11} -->

### Event names you can listen for (confirmed)

These are emitted by `enqueueEvent(...)` in this module:

| Event          | When it fires                                                      | Payload shape                                                      |
| -------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| `"refresh"`    | refresh begins (manual/load/suspense/etc.)                         | `{ key, reason }` <!-- :contentReference[oaicite:12]{index=12} --> |
| `"success"`    | fetch succeeds                                                     | `{ key, value }` <!-- :contentReference[oaicite:13]{index=13} -->  |
| `"error"`      | fetch fails                                                        | `{ key, error }` <!-- :contentReference[oaicite:14]{index=14} -->  |
| `"revalidate"` | after a successful `prefetch()`                                    | `{ key }` <!-- :contentReference[oaicite:15]{index=15} -->         |
| `"cancel"`     | you call `cancel(reason)`                                          | `{ key, reason }` <!-- :contentReference[oaicite:16]{index=16} --> |
| `"mutate"`     | after `mutate()` finishes                                          | `{ key, meta }` <!-- :contentReference[oaicite:17]{index=17} -->   |
| `"stale"`      | when cache indicates stale while serving *and* status is `"ready"` | `{ key }` <!-- :contentReference[oaicite:18]{index=18} -->         |
| `"dispose"`    | resource disposed                                                  | `{ key }` <!-- :contentReference[oaicite:19]{index=19} -->         |

> Warning
> **Local `dispose` listeners won’t run.**
> `dispose()` clears the local event registry *before* emitting `"dispose"`, so per-resource `on("dispose")` handlers have already been removed. <!-- :contentReference[oaicite:20]{index=20} -->
> If you need disposal telemetry, use the **global plugin hook** (`onDispose`) instead. <!-- :contentReference[oaicite:21]{index=21} -->

### Example: Attach a “flight recorder” to one resource

```js
const off = [
  res.on("refresh",  (e) => console.log("[refresh]", e)),
  res.on("success",  (e) => console.log("[success]", e)),
  res.on("error",    (e) => console.warn("[error]", e)),
  res.on("cancel",   (e) => console.log("[cancel]", e)),
  res.on("mutate",   (e) => console.log("[mutate]", e)),
  res.on("revalidate",(e) => console.log("[revalidate]", e)),
];

res.refresh().catch(() => {});

// later
off.forEach((fn) => fn());
```

> Note
> Events are queued (microtask + slicing). If you’re writing tests, you may need to flush at least one microtask tick after calling `refresh()` for handlers to run. <!-- :contentReference[oaicite:22]{index=22} -->

---

## **9.3.2 Global plugin bus: `useResourcePlugin(plugin)`**

For app-wide debugging (especially when you don’t have direct access to each resource instance), use:

```js
import { useResourcePlugin } from "./resource.js";
```

### Confirmed plugin hooks

A plugin is any object that may implement:

| Hook                        | When it fires                 | Payload                                                                   |
| --------------------------- | ----------------------------- | ------------------------------------------------------------------------- |
| `onResourceCreate(payload)` | resource instance created     | `{ key }` <!-- :contentReference[oaicite:23]{index=23} -->                |
| `onRequestStart(payload)`   | request starts                | `{ key, reason }` <!-- :contentReference[oaicite:24]{index=24} -->        |
| `onRequestEnd(payload)`     | request finishes              | `{ key }` <!-- :contentReference[oaicite:25]{index=25} -->                |
| `onResourceEvent(payload)`  | *any* resource event enqueued | `{ name, payload, key }` <!-- :contentReference[oaicite:26]{index=26} --> |
| `onDispose(payload)`        | resource disposed             | `{ key }` <!-- :contentReference[oaicite:27]{index=27} -->                |

Plugins are called in a **never-throw** loop: plugin failures are swallowed. <!-- :contentReference[oaicite:28]{index=28} -->

### Example: A production-safe logger plugin

```js
import { useResourcePlugin } from "./resource.js";

export const uninstall = useResourcePlugin({
  onResourceCreate({ key }) {
    console.debug("[resource:create]", key);
  },
  onRequestStart({ key, reason }) {
    console.debug("[resource:request:start]", { key, reason });
    console.time?.(`resource:${key}`);
  },
  onRequestEnd({ key }) {
    console.debug("[resource:request:end]", key);
    console.timeEnd?.(`resource:${key}`);
  },
  onResourceEvent({ name, payload, key }) {
    console.debug("[resource:event]", { name, key, payload });
  },
  onDispose({ key }) {
    console.debug("[resource:dispose]", key);
  },
});
```

---

# **9.4 Dedupe, Coalescing, and “Why Didn’t My Fetcher Run?”**

If you ever wonder why calling `refresh()` didn’t trigger a new network request, look here first.

## **9.4.1 What happens**

`resource.js` implements a **module-level singleflight map** keyed by the resource’s key string. <!-- :contentReference[oaicite:29]{index=29} -->

When you call `refresh()`:

* It checks `SINGLEFLIGHT.get(key)` and compares timestamps against a **dedupe window**. <!-- :contentReference[oaicite:30]{index=30} -->
* If another refresh happened recently for the same key, it returns the *same Promise* and does **not** start a new fetch. <!-- :contentReference[oaicite:31]{index=31} -->

## **9.4.2 Why this matters in practice**

### Case A — Two resources share the same `key`

```js
const A = resource(fetcherA, { key: "user:42" });
const B = resource(fetcherB, { key: "user:42" });

A.refresh();        // starts fetcherA
B.refresh();        // within dedupe window: returns A's promise (fetcherB not called)
```

This is expected: `SINGLEFLIGHT` is keyed only by the string key. <!-- :contentReference[oaicite:32]{index=32} -->

### Case B — Your key is changing without you noticing

If you rely on the default key function (stable stringify), passing a new object literal each time can create new keys.

To debug key instability:

```js
const res = resource(fetcher);

// In a place where you call load:
await res.load({ page: 1 });   // key includes a stable stringification of args
await res.load({ page: 1 });   // still stable if object shape/order is stable
```

The default stable stringify sorts object keys and tolerates cycles by emitting `$ref` markers. <!-- :contentReference[oaicite:33]{index=33} -->

> Tip
> In enterprise apps: **always set an explicit `key`** for anything that must dedupe/persist reliably.

---

# **9.5 Troubleshooting Matrix**

Use this as a fast “symptom → cause → fix” diagnostic guide.

| Symptom                                                                      | Likely cause (confirmed / probable)                                                                                      | Fix                                                                                                                                                                                                             |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `data()` stays `undefined`, `status()` stays `"idle"`                        | You never called `refresh()`/`load()`, and you didn’t call `get()` in suspense mode                                      | Call `await res.refresh()` or `await res.load(params)` to start fetching. <!-- :contentReference[oaicite:34]{index=34} :contentReference[oaicite:35]{index=35} -->                                              |
| `data()` has a value but `status()` is `"idle"`                              | Cached/seeded data doesn’t necessarily set `"ready"`                                                                     | Treat `status` as lifecycle, not “truth”. Use `data()` / `updatedAt()` to detect value presence. <!-- :contentReference[oaicite:36]{index=36} -->                                                               |
| `prefetch()` “worked” but UI never showed `"ready"`                          | `prefetch()` warms cache and emits `"revalidate"`, but it doesn’t guarantee `status` transitions like a full `refresh()` | If you want `"ready"`, follow `prefetch()` with `refresh()` (or treat `data()` as enough). <!-- :contentReference[oaicite:37]{index=37} -->                                                                     |
| `refresh()` does not start a new request                                     | Dedupe window returns an existing Promise from `SINGLEFLIGHT`                                                            | Wait past the dedupe window or use a different key. (Dedupe is key-based and global within the module.) <!-- :contentReference[oaicite:38]{index=38} :contentReference[oaicite:39]{index=39} -->                |
| Two different resources “fight” and only one fetcher runs                    | Both resources share the same `key` string, so only the first fetcher runs during singleflight                           | Use unique keys per logical request, or ensure both resources share behavior and cache intentionally. <!-- :contentReference[oaicite:40]{index=40} -->                                                          |
| After calling `cancel()`, the resource ends up in `"error"`                  | Aborting the underlying request typically rejects the fetcher; the module treats rejections as errors                    | Treat abort as a cancellation outcome. Listen for `"cancel"` and ignore abort-flavored errors in UI (or in `onError`). <!-- :contentReference[oaicite:41]{index=41} :contentReference[oaicite:42]{index=42} --> |
| You never see your `res.on("dispose", ...)` handler run                      | `dispose()` clears local handlers before emitting `"dispose"`                                                            | Use `useResourcePlugin({ onDispose })` for disposal telemetry instead. <!-- :contentReference[oaicite:43]{index=43} -->                                                                                         |
| `isStale()` is never `true`                                                  | `updatedAt()` is `null` or `ttl <= 0`                                                                                    | Ensure `ttl` is configured and the resource has updated its clock (via cache mirror or successful refresh). <!-- :contentReference[oaicite:44]{index=44} -->                                                    |
| `get()` throws a Promise unexpectedly                                        | `opts.suspense === true` and `data()` is still `undefined` (or status is loading)                                        | Wrap `get()` in a Suspense boundary pattern, or disable suspense, or `await refresh()` before calling `get()`. <!-- :contentReference[oaicite:45]{index=45} -->                                                 |
| `get()` throws an error instead of returning data                            | `status() === "error"` and `error()` is set                                                                              | Catch errors around `get()`, display fallback UI, then call `refresh()` to recover. <!-- :contentReference[oaicite:46]{index=46} :contentReference[oaicite:47]{index=47} -->                                    |
| `revalidateOnFocus` / `revalidateOnReconnect` continues firing after unmount | These global listeners are removed via `onCleanup(...)`, which only runs if a reactive cleanup context is active         | Prefer cache-level focus/online invalidation, or create/dispose resources inside an effect scope that honors `onCleanup`. <!-- :contentReference[oaicite:48]{index=48} -->                                      |
| SSR “dehydrate” snapshot is empty                                            | `dehydrate()` creates a *new* cache and serializes it; the resource doesn’t expose its internal cache                    | Dehydrate using your **app-level cache** (`cache.serialize(...)`) that you passed in `opts.cache`. <!-- :contentReference[oaicite:49]{index=49} -->                                                             |
| You set `transform.serialize/deserialize`, but nothing changes               | `transform` exists in options typing, but is not applied during `refresh()` storage in this module                       | Perform transforms in your fetcher, or at the cache boundary you control. <!-- :contentReference[oaicite:50]{index=50} :contentReference[oaicite:51]{index=51} -->                                              |
| You set `abortable: false`, but requests still abort                         | `abortable` exists in options typing, but abort controllers are created and used regardless                              | Handle abort outcomes in UI / `onError`, or avoid calling `cancel()`/superseding refreshes. <!-- :contentReference[oaicite:52]{index=52} :contentReference[oaicite:53]{index=53} -->                            |

---

# **9.6 Debugging “Scheduling Weirdness” (Microtask / RAF / Idle)**

Resource uses a cooperative queue to dispatch:

* per-resource event handlers
* option callbacks (`onSuccess`, `onError`, `onSettled`)

This queue is:

* **priority-laned** (`high | normal | low`) based on `opts.priority` (mapped to queues) <!-- :contentReference[oaicite:54]{index=54} -->
* **budgeted** by `opts.schedule.sliceMs` (defaults to `7`) <!-- :contentReference[oaicite:55]{index=55} -->
* **yielding** based on `opts.schedule.mode` (`microtask`, `raf`, `idle`) <!-- :contentReference[oaicite:56]{index=56} -->

### Debug tip: prove it’s “just scheduled”

If your event handler didn’t run “immediately”, flush one tick:

```js
res.refresh().catch(() => {});

// Wait one microtask
await Promise.resolve();

console.log("after microtask", snapshot(res));
```

> Note
> There is no public “flush resource queue” API. The intended pattern is “do not block the UI; logging is asynchronous.”

---

# **9.7 Advanced Diagnostics: Inspect the Shared Cache (If You Own It)**

Resources don’t expose their internal cache directly, but **you can** pass your own cache instance in `opts.cache` and inspect it.

From `create-cache.js`, the cache provides:

* `stats` signals like `hits`, `misses`, `inflight`, etc. <!-- :contentReference[oaicite:57]{index=57} -->
* `policy.value()` signal containing `dedupeInterval`, `ttl`, `swr`, scheduling config, etc. <!-- :contentReference[oaicite:58]{index=58} -->

### Example: Hook a resource to a visible cache dashboard

```js
import { createCache } from "./create-cache.js";
import { resource } from "./resource.js";

const cache = createCache({ ttl: 5_000, swr: 10_000, dedupeInterval: 250 });

const users = resource(fetchUsers, { cache, key: "users" });

// Simple “metrics” print
setInterval(() => {
  console.log("cache inflight:", cache.stats.inflight());
  console.log("cache hits:", cache.stats.hits());
  console.log("cache misses:", cache.stats.misses());
}, 1000);
```

> Tip
> When debugging “why am I refetching?”, cache `misses()` rising rapidly is a much stronger signal than watching `status()`.

---

# **9.8 Summary**

In production debugging, you typically want to answer these questions:

1. **What key am I using?** (stable? unique? shared intentionally?)
2. **Is a request running—or deduped?** (singleflight + dedupe window)
3. **Did I seed or cache data?** (`data()` vs `peek()`)
4. **Did I attach telemetry correctly?** (`res.on(...)` vs `useResourcePlugin(...)`)
5. **Did I clean up correctly?** (`dispose()`, plus focus/online hooks via `onCleanup`)

If you treat resources like “SWR with first-class observability,” most issues become simple to isolate.

---

# 🎉 **CHAPTER 9 COMPLETE**

Reply: **“Begin Chapter 10”** to continue.
