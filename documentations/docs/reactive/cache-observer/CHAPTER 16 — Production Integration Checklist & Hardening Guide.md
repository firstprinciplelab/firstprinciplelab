# **RawNode Reactive — `resources/assets/js/reactive/libs/cache-observer.js` Documentation**

## **CHAPTER 16 — Production Integration Checklist & Hardening Guide**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **16.1 Purpose of This Chapter**

This chapter turns the previous reference material into a **practical production checklist**.

Use it when you are ready to integrate `cache-observer.js` into a real RawNode Reactive application and want to avoid:

* accidental double-wrapping
* noisy event streams
* stale pattern/tag observers
* unsafe persistence
* cross-tab matcher issues
* `watch()` compatibility problems
* revalidation expectations that do not match runtime behavior

This chapter does **not** introduce new APIs. It is a consolidation of confirmed behavior from the module source.

---

# **16.2 The Recommended Production Shape**

In most applications, you should create **one observer per cache instance** and share it.

```js
// cache-runtime.js
import { createCacheObserver } from "./libs/cache-observer.js";
import { cache } from "./cache-instance.js";

export const cacheObserver = createCacheObserver(cache, {
  schedule: "raf",
  budgetMs: 8,
  emitHits: false,
  persist: false,
  crossTab: false,
  fetcher: null,
  plugins: [],
});
```

Then import the shared observer wherever you need reactive cache behavior:

```js
import { cacheObserver } from "./cache-runtime.js";
import { cache } from "./cache-instance.js";

const user = cacheObserver.observe("user:42");

cache.set("user:42", { id: 42, name: "Ada" });
```

## Why this shape is recommended

`createCacheObserver(cache)` **patches the cache object in-place**.

Creating multiple observers around the same cache can stack wrappers and multiply:

* scheduled events
* plugin calls
* pattern observer scans
* metrics counters
* cross-tab listeners

> Warning
> Avoid calling `createCacheObserver(cache)` repeatedly for the same cache instance. Treat the observer as a singleton-like runtime companion to the cache.

---

# **16.3 Production Configuration Presets**

The module does not ship named presets, but the following configurations map cleanly onto its actual options.

---

## **16.3.1 General UI Production Preset**

Use this when cache activity feeds UI but you do not need hit-level telemetry.

```js
const observer = createCacheObserver(cache, {
  schedule: "raf",
  budgetMs: 8,
  emitHits: false,
  persist: false,
  crossTab: false,
});
```

### Why

* `schedule: "raf"` aligns cache observer work with rendering frames.
* `budgetMs: 8` keeps work slices moderate.
* `emitHits: false` avoids value-heavy read telemetry.
* Optional features remain off unless explicitly needed.

---

## **16.3.2 Developer Diagnostics Preset**

Use this temporarily while diagnosing cache behavior.

```js
const observer = createCacheObserver(cache, {
  schedule: "microtask",
  budgetMs: 7,
  emitHits: true,
  debug: true,
  plugins: [
    {
      onEvent({ ev, payload }) {
        console.log("[cache]", ev, payload);
      },
      onError(err) {
        console.error("[cache observer error]", err);
      },
    },
  ],
});
```

### Confirmed caveat

`debug: true` exists in the options object, but this module does not branch on it. The actual debugging behavior comes from the plugin.

---

## **16.3.3 Cross-Tab Application Preset**

Use this when multiple tabs should coordinate invalidation.

```js
const observer = createCacheObserver(cache, {
  schedule: "raf",
  budgetMs: 8,
  emitHits: false,
  crossTab: { channel: "my-app-cache" },
});
```

Broadcast only serializable matchers:

```js
observer.invalidate("session:*", { broadcast: true });
observer.invalidate({ tag: "auth" }, { broadcast: true });
```

Avoid broadcasting functions:

```js
// Avoid this with { broadcast: true }
observer.invalidate((key) => key.startsWith("session:"), { broadcast: true });
```

> Warning
> In the `localStorage` fallback path, non-serializable matchers can be lost during `JSON.stringify`, which can turn a matcher into `undefined`. The invalidation wrapper treats nullish matchers as “match all”.

---

## **16.3.4 SWR Revalidation Preset**

Use this when cached values should refresh in the background.

```js
const observer = createCacheObserver(cache, {
  schedule: "idle",
  budgetMs: 10,
  emitHits: false,

  fetcher: async (key, prev, meta, signal) => {
    if (!/^api:/.test(key)) return prev;

    const url = `/api/cache/${encodeURIComponent(key)}`;
    const res = await fetch(url, { signal });

    if (!res.ok) throw new Error(`Refresh failed: ${res.status}`);

    return res.json();
  },
});
```

Trigger refresh:

```js
observer.revalidate("api:*");
```

> Warning
> `await observer.revalidate(...)` waits for the revalidation launch loop, not for every network request to finish. Listen for `"refresh"` events if you need completion tracking.

---

# **16.4 Production Cache Adapter Checklist**

Before attaching Cache Observer, verify your cache implementation.

## **16.4.1 Minimum required**

```js
const cache = {
  get(key) {},
  set(key, value, ttl = 0, swr = 0) {},
};
```

If either `get` or `set` is missing, the observer throws:

```txt
[cache-observer] cache with get/set required
```

---

## **16.4.2 Strongly recommended**

```js
const cache = {
  _raw: new Map(),

  get(key) {},
  set(key, value, ttl = 0, swr = 0) {},
  has(key) {},
  del(key) {},
  clear() {},
  info(key) {},
  invalidate(matcher) {},
};
```

| Cache member          | Production benefit                                                        |
| --------------------- | ------------------------------------------------------------------------- |
| `_raw: Map`           | Enables scans, size metrics, revalidation key discovery, persistence dump |
| `has(key)`            | Accurate `set` vs `update` classification                                 |
| `del(key)`            | Enables eviction flow                                                     |
| `clear()`             | Enables full signal/pattern reset                                         |
| `info(key)`           | Enables expire detection and metadata for fetcher                         |
| `invalidate(matcher)` | Lets you control invalidation semantics safely                            |

---

# **16.5 A Safe Cache Adapter Example**

The following adapter is intentionally small but production-friendly enough for demos, tests, and internal tooling.

```js
export function createObservedMemoryCache() {
  const _raw = new Map();

  function globToRe(glob) {
    const s = String(glob)
      .replace(/[.+^${}()|[\]\\]/g, "\\$&")
      .replace(/\*/g, ".*?");
    return new RegExp("^" + s + "$");
  }

  return {
    _raw,

    get(key) {
      const rec = _raw.get(String(key));
      if (!rec) return undefined;

      if (rec.ttl > 0 && Date.now() - rec.t0 >= rec.ttl) {
        return undefined;
      }

      return rec.v;
    },

    set(key, value, ttl = 0, swr = 0) {
      _raw.set(String(key), {
        v: value,
        ttl: ttl | 0,
        swr: swr | 0,
        t0: Date.now(),
      });

      return value;
    },

    has(key) {
      return _raw.has(String(key));
    },

    del(key) {
      return _raw.delete(String(key));
    },

    clear() {
      _raw.clear();
    },

    info(key) {
      const rec = _raw.get(String(key));
      if (!rec) return null;

      return {
        ttl: rec.ttl,
        swr: rec.swr,
        age: Date.now() - rec.t0,
      };
    },

    invalidate(matcher) {
      const keys = Array.from(_raw.keys());

      const match =
        matcher == null
          ? () => true
          : typeof matcher === "function"
            ? matcher
            : typeof matcher === "string"
              ? (key) => globToRe(matcher).test(key)
              : matcher && typeof matcher.tag === "string"
                ? () => false
                : () => false;

      for (const key of keys) {
        if (match(key)) this.del(key);
      }
    },
  };
}
```

## Important note about `{ tag }` in custom `invalidate()`

The observer has its own internal `tagIndex`, but your cache adapter does not automatically have access to it.

If your cache provides a custom `invalidate(matcher)`, and you want `{ tag }` invalidation to work through the observer’s tag index, you need to either:

* let the observer fallback invalidation handle tags, or
* implement tag tracking inside your cache as well.

> Warning
> If your cache defines `invalidate()`, the observer delegates to it. That means your cache’s invalidate behavior becomes authoritative.

---

# **16.6 Lifecycle Checklist**

Use this order for predictable setup.

## **16.6.1 Recommended boot order**

```js
import { createCacheObserver } from "./libs/cache-observer.js";
import { effect } from "./libs/effect-shim.js";

const cache = createObservedMemoryCache();

const observer = createCacheObserver(cache, {
  schedule: "raf",
  budgetMs: 8,
  emitHits: false,
});

// 1. Install important event handlers/plugins.
const offError = observer.on("error", (err) => {
  console.warn("[cache error]", err);
});

// 2. Create observers/selectors.
const profile = observer.observe("profile");

// 3. Bind reactive UI/effects.
const stopEffect = effect(() => {
  console.log("profile:", profile.value());
});

// 4. Use the cache normally.
cache.set("profile", { name: "Ada" });

// 5. Dispose when app section unmounts.
profile.stop();
stopEffect();
offError();
```

## **16.6.2 Teardown rules**

Always clean up:

* `observer.on(...)` disposers
* `observer.misses(...)` disposers
* `observer.observe(...).stop()`
* external `effect(...)` disposers
* plugin uninstallers from `observer.use(...)`

Example:

```js
const offMiss = observer.misses(console.log);
const users = observer.observe("user:");
const offPlugin = observer.use({ onEvent() {} });

function destroy() {
  offMiss();
  users.stop();
  offPlugin();
}
```

> Note
> Exact-key `observe().stop()` decrements the listener count, but it does not remove the internal key signal from `keySignals`.

---

# **16.7 Event Hygiene Checklist**

Cache events can be frequent and may include values.

## **16.7.1 Disable read-hit telemetry unless needed**

```js
const observer = createCacheObserver(cache, {
  emitHits: false,
});
```

This prevents `"hit"` events from including `{ key, value }`.

## **16.7.2 Redact values before logging**

```js
observer.use({
  onEvent({ ev, payload }) {
    if (!payload || typeof payload !== "object") {
      console.log("[cache]", ev, payload);
      return;
    }

    const safe = { ...payload };

    if ("value" in safe) safe.value = "[REDACTED]";
    if ("prev" in safe) safe.prev = "[REDACTED]";

    console.log("[cache]", ev, safe);
  },
});
```

## **16.7.3 Keep plugin hooks lightweight**

Plugin hooks run during observer event processing.

Avoid:

* heavy JSON serialization
* large DOM updates
* synchronous storage writes
* recursive cache reads without guards

Prefer:

```js
observer.use({
  onEvent(event) {
    queueMicrotask(() => {
      // perform heavier work later
      console.log(event);
    });
  },
});
```

---

# **16.8 Pattern Observer Checklist**

Pattern observers are powerful, but they carry scaling costs.

## **16.8.1 Prefer prefix over glob where possible**

```js
// Prefer:
const users = observer.observe("user:");

// Instead of:
const usersGlob = observer.observe("user:*");
```

Prefix matching uses `startsWith`, while glob matching uses a generated `RegExp`.

## **16.8.2 Avoid value-dependent predicates for “live membership”**

Predicate observers add matching keys, but do not remove keys that later stop matching after an update.

```js
const activeUsers = observer.observe(({ value }) => value?.active);
```

If a user changes from active to inactive, that key may remain in the output until eviction or clear.

Production alternatives:

* use explicit key namespaces
* use tags with stable membership
* evict + reset values when membership changes
* recreate the pattern observer when needed

---

# **16.9 Tag Safety Checklist**

Tags are read from stored values:

```js
cache.set("post:1", {
  id: 1,
  title: "Hello",
  __tags: ["posts", "public"],
});
```

## Confirmed tag behavior

* tags are added on `cache.set()`
* keys are removed from all tag sets on `cache.del()`
* all tag sets are cleared on `cache.clear()`
* old tag memberships are not diffed away on update

## Recommended tag policy

Use tags as **stable classifications**, not dynamic state.

Good:

```js
{ __tags: ["posts"] }
{ __tags: ["session"] }
{ __tags: ["catalog"] }
```

Risky:

```js
{ __tags: ["hovered"] }
{ __tags: ["currently-visible"] }
{ __tags: [`request:${id}`] }
```

> Warning
> High-cardinality dynamic tags can grow the internal tag index and increase cleanup cost.

---

# **16.10 Revalidation Checklist**

Use `revalidate()` when you have a real fetcher.

```js
const observer = createCacheObserver(cache, {
  fetcher: async (key, prev, meta, signal) => {
    const res = await fetch(`/api/cache/${encodeURIComponent(key)}`, { signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  },
});
```

## Verify these assumptions

| Question                                                                    | Recommended answer                                |
| --------------------------------------------------------------------------- | ------------------------------------------------- |
| Can every key passed to `fetcher` be safely converted into a URL?           | Validate keys first                               |
| Do you expect `await revalidate()` to mean “all network requests finished”? | Do not; listen for `refresh`                      |
| Do you rely on timeout to abort requests?                                   | Do not; `timeoutMs` stops launching new work only |
| Do you need per-key concurrency limits?                                     | Add them in your fetcher/app layer                |
| Can revalidation be broadcast cross-tab?                                    | Only with serializable matchers                   |

---

# **16.11 Testing Checklist**

Because observer work is scheduled, tests should explicitly flush.

## **16.11.1 Event test**

```js
const seen = [];

const off = observer.on("set", (p) => {
  seen.push(p.key);
});

cache.set("a", 1);

await observer.flush();

console.assert(seen.includes("a"));

off();
```

## **16.11.2 Exact observe test**

```js
const handle = observer.observe("a");

cache.set("a", 1);
await observer.flush();

console.assert(handle.value() === 1);

handle.stop();
```

## **16.11.3 Miss test**

```js
let missed = null;

const off = observer.misses(({ key }) => {
  missed = key;
});

cache.get("missing");

await observer.flush();

console.assert(missed === "missing");

off();
```

## **16.11.4 Revalidate test**

```js
const refreshed = [];

const observer = createCacheObserver(cache, {
  fetcher: async (key) => ({ key, ok: true }),
});

observer.on("refresh", ({ key }) => {
  refreshed.push(key);
});

cache.set("api:user:1", { stale: true });

await observer.revalidate("api:*");

// revalidate() launches fetches but does not guarantee all fetches completed.
// Allow the async fetcher microtasks to continue, then flush observer events.
await Promise.resolve();
await observer.flush();

console.assert(refreshed.includes("api:user:1"));
```

---

# **16.12 Final Production Readiness Matrix**

| Area               | Ready when...                                                       |
| ------------------ | ------------------------------------------------------------------- |
| Cache contract     | `get` and `set` exist; recommended optional methods are implemented |
| Observer lifecycle | One observer per cache instance; no accidental double wrapping      |
| Scheduling         | `schedule` and `budgetMs` match your UI workload                    |
| Hit telemetry      | `emitHits` disabled unless specifically needed                      |
| Pattern observers  | Prefix/glob/tag observers are bounded and cleaned up                |
| Tags               | Tags are stable and not high-cardinality                            |
| Revalidation       | `fetcher` validates keys and handles errors                         |
| Persistence        | Disabled for sensitive data; enabled only for safe snapshots        |
| Cross-tab          | Uses serializable matchers and a namespaced channel                 |
| Debugging          | Plugins/onEvent/onMetric installed only when needed                 |
| Tests              | `await observer.flush()` used before assertions                     |

---

# **16.13 Summary**

A production-ready Cache Observer integration should be:

* **single-instance** per cache
* **low-noise** by default (`emitHits: false`)
* **careful with optional features** (`persist`, `crossTab`, `fetcher`)
* **explicit about matchers**
* **disciplined about cleanup**
* **tested with `flush()`**

The core principle is simple:

> Treat `cache-observer.js` as a reactive instrumentation layer around your cache — not as the cache itself, not as a persistence engine, and not as a cross-tab security boundary.

---

Reply: **“Begin Chapter 17”** to continue.
# **RawNode Reactive — `resources/assets/js/reactive/libs/cache-observer.js` Documentation**

## **CHAPTER 16 — Production Integration Checklist & Hardening Guide**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **16.1 Purpose of This Chapter**

This chapter turns the previous reference material into a **practical production checklist**.

Use it when you are ready to integrate `cache-observer.js` into a real RawNode Reactive application and want to avoid:

* accidental double-wrapping
* noisy event streams
* stale pattern/tag observers
* unsafe persistence
* cross-tab matcher issues
* `watch()` compatibility problems
* revalidation expectations that do not match runtime behavior

This chapter does **not** introduce new APIs. It is a consolidation of confirmed behavior from the module source.

---

# **16.2 The Recommended Production Shape**

In most applications, you should create **one observer per cache instance** and share it.

```js
// cache-runtime.js
import { createCacheObserver } from "./libs/cache-observer.js";
import { cache } from "./cache-instance.js";

export const cacheObserver = createCacheObserver(cache, {
  schedule: "raf",
  budgetMs: 8,
  emitHits: false,
  persist: false,
  crossTab: false,
  fetcher: null,
  plugins: [],
});
```

Then import the shared observer wherever you need reactive cache behavior:

```js
import { cacheObserver } from "./cache-runtime.js";
import { cache } from "./cache-instance.js";

const user = cacheObserver.observe("user:42");

cache.set("user:42", { id: 42, name: "Ada" });
```

## Why this shape is recommended

`createCacheObserver(cache)` **patches the cache object in-place**.

Creating multiple observers around the same cache can stack wrappers and multiply:

* scheduled events
* plugin calls
* pattern observer scans
* metrics counters
* cross-tab listeners

> Warning
> Avoid calling `createCacheObserver(cache)` repeatedly for the same cache instance. Treat the observer as a singleton-like runtime companion to the cache.

---

# **16.3 Production Configuration Presets**

The module does not ship named presets, but the following configurations map cleanly onto its actual options.

---

## **16.3.1 General UI Production Preset**

Use this when cache activity feeds UI but you do not need hit-level telemetry.

```js
const observer = createCacheObserver(cache, {
  schedule: "raf",
  budgetMs: 8,
  emitHits: false,
  persist: false,
  crossTab: false,
});
```

### Why

* `schedule: "raf"` aligns cache observer work with rendering frames.
* `budgetMs: 8` keeps work slices moderate.
* `emitHits: false` avoids value-heavy read telemetry.
* Optional features remain off unless explicitly needed.

---

## **16.3.2 Developer Diagnostics Preset**

Use this temporarily while diagnosing cache behavior.

```js
const observer = createCacheObserver(cache, {
  schedule: "microtask",
  budgetMs: 7,
  emitHits: true,
  debug: true,
  plugins: [
    {
      onEvent({ ev, payload }) {
        console.log("[cache]", ev, payload);
      },
      onError(err) {
        console.error("[cache observer error]", err);
      },
    },
  ],
});
```

### Confirmed caveat

`debug: true` exists in the options object, but this module does not branch on it. The actual debugging behavior comes from the plugin.

---

## **16.3.3 Cross-Tab Application Preset**

Use this when multiple tabs should coordinate invalidation.

```js
const observer = createCacheObserver(cache, {
  schedule: "raf",
  budgetMs: 8,
  emitHits: false,
  crossTab: { channel: "my-app-cache" },
});
```

Broadcast only serializable matchers:

```js
observer.invalidate("session:*", { broadcast: true });
observer.invalidate({ tag: "auth" }, { broadcast: true });
```

Avoid broadcasting functions:

```js
// Avoid this with { broadcast: true }
observer.invalidate((key) => key.startsWith("session:"), { broadcast: true });
```

> Warning
> In the `localStorage` fallback path, non-serializable matchers can be lost during `JSON.stringify`, which can turn a matcher into `undefined`. The invalidation wrapper treats nullish matchers as “match all”.

---

## **16.3.4 SWR Revalidation Preset**

Use this when cached values should refresh in the background.

```js
const observer = createCacheObserver(cache, {
  schedule: "idle",
  budgetMs: 10,
  emitHits: false,

  fetcher: async (key, prev, meta, signal) => {
    if (!/^api:/.test(key)) return prev;

    const url = `/api/cache/${encodeURIComponent(key)}`;
    const res = await fetch(url, { signal });

    if (!res.ok) throw new Error(`Refresh failed: ${res.status}`);

    return res.json();
  },
});
```

Trigger refresh:

```js
observer.revalidate("api:*");
```

> Warning
> `await observer.revalidate(...)` waits for the revalidation launch loop, not for every network request to finish. Listen for `"refresh"` events if you need completion tracking.

---

# **16.4 Production Cache Adapter Checklist**

Before attaching Cache Observer, verify your cache implementation.

## **16.4.1 Minimum required**

```js
const cache = {
  get(key) {},
  set(key, value, ttl = 0, swr = 0) {},
};
```

If either `get` or `set` is missing, the observer throws:

```txt
[cache-observer] cache with get/set required
```

---

## **16.4.2 Strongly recommended**

```js
const cache = {
  _raw: new Map(),

  get(key) {},
  set(key, value, ttl = 0, swr = 0) {},
  has(key) {},
  del(key) {},
  clear() {},
  info(key) {},
  invalidate(matcher) {},
};
```

| Cache member          | Production benefit                                                        |
| --------------------- | ------------------------------------------------------------------------- |
| `_raw: Map`           | Enables scans, size metrics, revalidation key discovery, persistence dump |
| `has(key)`            | Accurate `set` vs `update` classification                                 |
| `del(key)`            | Enables eviction flow                                                     |
| `clear()`             | Enables full signal/pattern reset                                         |
| `info(key)`           | Enables expire detection and metadata for fetcher                         |
| `invalidate(matcher)` | Lets you control invalidation semantics safely                            |

---

# **16.5 A Safe Cache Adapter Example**

The following adapter is intentionally small but production-friendly enough for demos, tests, and internal tooling.

```js
export function createObservedMemoryCache() {
  const _raw = new Map();

  function globToRe(glob) {
    const s = String(glob)
      .replace(/[.+^${}()|[\]\\]/g, "\\$&")
      .replace(/\*/g, ".*?");
    return new RegExp("^" + s + "$");
  }

  return {
    _raw,

    get(key) {
      const rec = _raw.get(String(key));
      if (!rec) return undefined;

      if (rec.ttl > 0 && Date.now() - rec.t0 >= rec.ttl) {
        return undefined;
      }

      return rec.v;
    },

    set(key, value, ttl = 0, swr = 0) {
      _raw.set(String(key), {
        v: value,
        ttl: ttl | 0,
        swr: swr | 0,
        t0: Date.now(),
      });

      return value;
    },

    has(key) {
      return _raw.has(String(key));
    },

    del(key) {
      return _raw.delete(String(key));
    },

    clear() {
      _raw.clear();
    },

    info(key) {
      const rec = _raw.get(String(key));
      if (!rec) return null;

      return {
        ttl: rec.ttl,
        swr: rec.swr,
        age: Date.now() - rec.t0,
      };
    },

    invalidate(matcher) {
      const keys = Array.from(_raw.keys());

      const match =
        matcher == null
          ? () => true
          : typeof matcher === "function"
            ? matcher
            : typeof matcher === "string"
              ? (key) => globToRe(matcher).test(key)
              : matcher && typeof matcher.tag === "string"
                ? () => false
                : () => false;

      for (const key of keys) {
        if (match(key)) this.del(key);
      }
    },
  };
}
```

## Important note about `{ tag }` in custom `invalidate()`

The observer has its own internal `tagIndex`, but your cache adapter does not automatically have access to it.

If your cache provides a custom `invalidate(matcher)`, and you want `{ tag }` invalidation to work through the observer’s tag index, you need to either:

* let the observer fallback invalidation handle tags, or
* implement tag tracking inside your cache as well.

> Warning
> If your cache defines `invalidate()`, the observer delegates to it. That means your cache’s invalidate behavior becomes authoritative.

---

# **16.6 Lifecycle Checklist**

Use this order for predictable setup.

## **16.6.1 Recommended boot order**

```js
import { createCacheObserver } from "./libs/cache-observer.js";
import { effect } from "./libs/effect-shim.js";

const cache = createObservedMemoryCache();

const observer = createCacheObserver(cache, {
  schedule: "raf",
  budgetMs: 8,
  emitHits: false,
});

// 1. Install important event handlers/plugins.
const offError = observer.on("error", (err) => {
  console.warn("[cache error]", err);
});

// 2. Create observers/selectors.
const profile = observer.observe("profile");

// 3. Bind reactive UI/effects.
const stopEffect = effect(() => {
  console.log("profile:", profile.value());
});

// 4. Use the cache normally.
cache.set("profile", { name: "Ada" });

// 5. Dispose when app section unmounts.
profile.stop();
stopEffect();
offError();
```

## **16.6.2 Teardown rules**

Always clean up:

* `observer.on(...)` disposers
* `observer.misses(...)` disposers
* `observer.observe(...).stop()`
* external `effect(...)` disposers
* plugin uninstallers from `observer.use(...)`

Example:

```js
const offMiss = observer.misses(console.log);
const users = observer.observe("user:");
const offPlugin = observer.use({ onEvent() {} });

function destroy() {
  offMiss();
  users.stop();
  offPlugin();
}
```

> Note
> Exact-key `observe().stop()` decrements the listener count, but it does not remove the internal key signal from `keySignals`.

---

# **16.7 Event Hygiene Checklist**

Cache events can be frequent and may include values.

## **16.7.1 Disable read-hit telemetry unless needed**

```js
const observer = createCacheObserver(cache, {
  emitHits: false,
});
```

This prevents `"hit"` events from including `{ key, value }`.

## **16.7.2 Redact values before logging**

```js
observer.use({
  onEvent({ ev, payload }) {
    if (!payload || typeof payload !== "object") {
      console.log("[cache]", ev, payload);
      return;
    }

    const safe = { ...payload };

    if ("value" in safe) safe.value = "[REDACTED]";
    if ("prev" in safe) safe.prev = "[REDACTED]";

    console.log("[cache]", ev, safe);
  },
});
```

## **16.7.3 Keep plugin hooks lightweight**

Plugin hooks run during observer event processing.

Avoid:

* heavy JSON serialization
* large DOM updates
* synchronous storage writes
* recursive cache reads without guards

Prefer:

```js
observer.use({
  onEvent(event) {
    queueMicrotask(() => {
      // perform heavier work later
      console.log(event);
    });
  },
});
```

---

# **16.8 Pattern Observer Checklist**

Pattern observers are powerful, but they carry scaling costs.

## **16.8.1 Prefer prefix over glob where possible**

```js
// Prefer:
const users = observer.observe("user:");

// Instead of:
const usersGlob = observer.observe("user:*");
```

Prefix matching uses `startsWith`, while glob matching uses a generated `RegExp`.

## **16.8.2 Avoid value-dependent predicates for “live membership”**

Predicate observers add matching keys, but do not remove keys that later stop matching after an update.

```js
const activeUsers = observer.observe(({ value }) => value?.active);
```

If a user changes from active to inactive, that key may remain in the output until eviction or clear.

Production alternatives:

* use explicit key namespaces
* use tags with stable membership
* evict + reset values when membership changes
* recreate the pattern observer when needed

---

# **16.9 Tag Safety Checklist**

Tags are read from stored values:

```js
cache.set("post:1", {
  id: 1,
  title: "Hello",
  __tags: ["posts", "public"],
});
```

## Confirmed tag behavior

* tags are added on `cache.set()`
* keys are removed from all tag sets on `cache.del()`
* all tag sets are cleared on `cache.clear()`
* old tag memberships are not diffed away on update

## Recommended tag policy

Use tags as **stable classifications**, not dynamic state.

Good:

```js
{ __tags: ["posts"] }
{ __tags: ["session"] }
{ __tags: ["catalog"] }
```

Risky:

```js
{ __tags: ["hovered"] }
{ __tags: ["currently-visible"] }
{ __tags: [`request:${id}`] }
```

> Warning
> High-cardinality dynamic tags can grow the internal tag index and increase cleanup cost.

---

# **16.10 Revalidation Checklist**

Use `revalidate()` when you have a real fetcher.

```js
const observer = createCacheObserver(cache, {
  fetcher: async (key, prev, meta, signal) => {
    const res = await fetch(`/api/cache/${encodeURIComponent(key)}`, { signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  },
});
```

## Verify these assumptions

| Question                                                                    | Recommended answer                                |
| --------------------------------------------------------------------------- | ------------------------------------------------- |
| Can every key passed to `fetcher` be safely converted into a URL?           | Validate keys first                               |
| Do you expect `await revalidate()` to mean “all network requests finished”? | Do not; listen for `refresh`                      |
| Do you rely on timeout to abort requests?                                   | Do not; `timeoutMs` stops launching new work only |
| Do you need per-key concurrency limits?                                     | Add them in your fetcher/app layer                |
| Can revalidation be broadcast cross-tab?                                    | Only with serializable matchers                   |

---

# **16.11 Testing Checklist**

Because observer work is scheduled, tests should explicitly flush.

## **16.11.1 Event test**

```js
const seen = [];

const off = observer.on("set", (p) => {
  seen.push(p.key);
});

cache.set("a", 1);

await observer.flush();

console.assert(seen.includes("a"));

off();
```

## **16.11.2 Exact observe test**

```js
const handle = observer.observe("a");

cache.set("a", 1);
await observer.flush();

console.assert(handle.value() === 1);

handle.stop();
```

## **16.11.3 Miss test**

```js
let missed = null;

const off = observer.misses(({ key }) => {
  missed = key;
});

cache.get("missing");

await observer.flush();

console.assert(missed === "missing");

off();
```

## **16.11.4 Revalidate test**

```js
const refreshed = [];

const observer = createCacheObserver(cache, {
  fetcher: async (key) => ({ key, ok: true }),
});

observer.on("refresh", ({ key }) => {
  refreshed.push(key);
});

cache.set("api:user:1", { stale: true });

await observer.revalidate("api:*");

// revalidate() launches fetches but does not guarantee all fetches completed.
// Allow the async fetcher microtasks to continue, then flush observer events.
await Promise.resolve();
await observer.flush();

console.assert(refreshed.includes("api:user:1"));
```

---

# **16.12 Final Production Readiness Matrix**

| Area               | Ready when...                                                       |
| ------------------ | ------------------------------------------------------------------- |
| Cache contract     | `get` and `set` exist; recommended optional methods are implemented |
| Observer lifecycle | One observer per cache instance; no accidental double wrapping      |
| Scheduling         | `schedule` and `budgetMs` match your UI workload                    |
| Hit telemetry      | `emitHits` disabled unless specifically needed                      |
| Pattern observers  | Prefix/glob/tag observers are bounded and cleaned up                |
| Tags               | Tags are stable and not high-cardinality                            |
| Revalidation       | `fetcher` validates keys and handles errors                         |
| Persistence        | Disabled for sensitive data; enabled only for safe snapshots        |
| Cross-tab          | Uses serializable matchers and a namespaced channel                 |
| Debugging          | Plugins/onEvent/onMetric installed only when needed                 |
| Tests              | `await observer.flush()` used before assertions                     |

---

# **16.13 Summary**

A production-ready Cache Observer integration should be:

* **single-instance** per cache
* **low-noise** by default (`emitHits: false`)
* **careful with optional features** (`persist`, `crossTab`, `fetcher`)
* **explicit about matchers**
* **disciplined about cleanup**
* **tested with `flush()`**

The core principle is simple:

> Treat `cache-observer.js` as a reactive instrumentation layer around your cache — not as the cache itself, not as a persistence engine, and not as a cross-tab security boundary.

---

Reply: **“Begin Chapter 17”** to continue.
