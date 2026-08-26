# **RawNode Reactive — `resources/assets/js/reactive/libs/cache-observer.js` Documentation**

## **CHAPTER 20 — Final Production Blueprint & Operational Runbook**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **20.1 Purpose of This Chapter**

This chapter gives you a final, production-oriented blueprint for using `cache-observer.js` as part of a real RawNode Reactive application.

It combines the earlier chapters into one operational model:

* how to structure the cache + observer runtime,
* how to choose safe defaults,
* how to wire UI reactivity,
* how to wire diagnostics,
* how to use SWR revalidation safely,
* how to respond to production incidents,
* how to avoid the module’s known sharp edges.

This chapter uses only APIs confirmed by the source:

```js
createCacheObserver(cache, opts)
createObserverBus()

observer.on(...)
observer.observe(...)
observer.select(...)
observer.watch(...)
observer.misses(...)
observer.metrics()
observer.flush()
observer.pause()
observer.resume()
observer.invalidate(...)
observer.revalidate(...)
observer.use(...)
observer.bus
```

---

# **20.2 The Recommended Application Layout**

A clean production integration usually has four layers:

```txt
app/
├─ cache/
│  ├─ cache-instance.js       # creates the actual cache
│  ├─ cache-observer.js       # creates exactly one observer
│  └─ cache-keys.js           # key naming helpers
│
├─ features/
│  ├─ users/
│  │  ├─ users-cache.js       # feature-specific observe/select helpers
│  │  └─ users-view.js
│
└─ diagnostics/
   └─ cache-devtools.js       # optional plugins / metrics overlays
```

The key principle:

> **The cache is the storage primitive. The observer is the reactive instrumentation layer.**

Do not scatter calls to `createCacheObserver(cache)` across the app.

Create one observer once, export it, and share it.

---

# **20.3 Production Bootstrap Example**

## **20.3.1 Cache key helpers**

Use predictable key builders. This prevents accidental key mismatch, miss storms, and unsafe fetcher input.

```js
// cache/cache-keys.js

export const CacheKeys = {
  user(id) {
    return `user:${encodeURIComponent(String(id))}`;
  },

  userSettings(id) {
    return `user:${encodeURIComponent(String(id))}:settings`;
  },

  usersNamespace() {
    return "user:";
  },

  usersGlob() {
    return "user:*";
  },

  session() {
    return "session";
  },

  apiUser(id) {
    return `api:user:${encodeURIComponent(String(id))}`;
  },

  apiUsersGlob() {
    return "api:user:*";
  },
};
```

## **20.3.2 Cache instance**

The observer only requires `get()` and `set()`, but production integrations should usually provide the optional methods too.

```js
// cache/cache-instance.js

function globToRe(glob) {
  const s = String(glob)
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*?");

  return new RegExp("^" + s + "$");
}

export function createAppCache() {
  const _raw = new Map();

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
              : () => false;

      for (const key of keys) {
        if (match(key)) this.del(key);
      }
    },
  };
}

export const cache = createAppCache();
```

> Warning
> If your cache implements its own `invalidate()`, that implementation becomes authoritative. Make sure it calls `this.del(key)` if you want delete behavior to remain compatible with the observer-wrapped cache after instrumentation.

---

## **20.3.3 Observer runtime**

```js
// cache/cache-observer-runtime.js

import { createCacheObserver } from "../libs/cache-observer.js";
import { cache } from "./cache-instance.js";

export const cacheObserver = createCacheObserver(cache, {
  schedule: "raf",
  budgetMs: 8,

  // Recommended production default:
  emitHits: false,

  // Keep optional features off until explicitly needed:
  persist: false,
  crossTab: false,

  // Add a fetcher only when you are ready to support revalidate():
  fetcher: null,

  plugins: [
    {
      onEvent({ ev, payload }) {
        if (ev === "error") {
          console.warn("[cache-observer:error]", payload);
        }
      },
    },
  ],
});
```

This is the safest baseline for most production apps.

It gives you:

* reactive observation,
* invalidation events,
* miss diagnostics,
* metrics,
* scheduler-aware delivery,

without high-volume hit telemetry, LocalStorage persistence, or cross-tab messaging.

---

# **20.4 Feature-Level Integration Pattern**

Feature modules should usually expose small helper functions instead of direct observer calls everywhere.

## **20.4.1 Users feature cache helpers**

```js
// features/users/users-cache.js

import { cache } from "../../cache/cache-instance.js";
import { cacheObserver } from "../../cache/cache-observer-runtime.js";
import { CacheKeys } from "../../cache/cache-keys.js";

export function setCachedUser(id, user, ttl = 60_000) {
  return cache.set(CacheKeys.user(id), {
    ...user,
    __tags: ["users"],
  }, ttl);
}

export function getCachedUser(id) {
  return cache.get(CacheKeys.user(id));
}

export function observeUser(id) {
  return cacheObserver.observe(CacheKeys.user(id));
}

export function observeUsers() {
  return cacheObserver.observe(CacheKeys.usersNamespace());
}

export function invalidateUsers(opts) {
  return cacheObserver.invalidate(CacheKeys.usersGlob(), opts);
}

export function selectUserAndSettings(id) {
  return cacheObserver.select(
    (get) => ({
      user: get(CacheKeys.user(id)),
      settings: get(CacheKeys.userSettings(id)),
    }),
    [CacheKeys.user(id), CacheKeys.userSettings(id)],
    {
      structural: true,
    }
  );
}
```

## **20.4.2 UI usage**

```js
import { effect } from "../../libs/effect-shim.js";
import { observeUser, setCachedUser } from "./users-cache.js";

const userHandle = observeUser(42);

const stop = effect(() => {
  const user = userHandle.value();

  if (!user) {
    console.log("No cached user yet.");
    return;
  }

  console.log("Render user:", user.name);
});

setCachedUser(42, { id: 42, name: "Ada" });

// later, when the view unmounts:
stop();
userHandle.stop();
```

---

# **20.5 Operational Runbook: Common Production Situations**

This section is written as a “what do I do when this happens?” guide.

---

## **20.5.1 Situation: Cache miss storm**

### Symptoms

* `metrics().counts.miss` grows rapidly.
* Your miss logger shows repeated reads for the same keys.
* UI may show repeated loading states.

### Likely causes

* key mismatch (`user:42` vs `users:42`)
* reads happening before boot/hydration data is loaded
* expired TTL returning `undefined`
* cache intentionally storing `null`, which the observer treats as a miss

### Response

Add a miss monitor:

```js
const missCounts = new Map();

const offMisses = cacheObserver.misses(({ key }) => {
  const next = (missCounts.get(key) || 0) + 1;
  missCounts.set(key, next);

  if (next === 10) {
    console.warn("[cache] repeated miss:", key);
  }
});
```

Then inspect:

```js
console.log(cacheObserver.metrics());
```

### Best fix

Centralize keys with helpers:

```js
CacheKeys.user(id)
CacheKeys.usersGlob()
CacheKeys.usersNamespace()
```

Do not hand-type cache keys in many files.

---

## **20.5.2 Situation: UI does not update after cache writes**

### Symptoms

* `cache.set("x", value)` happens.
* `observe("x").value()` does not appear to update.
* Event handler did not fire before test assertion.

### Likely causes

* observer created after writes you expected it to instrument
* test did not call `await observer.flush()`
* observer was paused
* invalidation path bypassed observer-wrapped `del()`
* using dependency-less `select()`

### Response

In tests or debugging:

```js
cache.set("x", 1);
await cacheObserver.flush();

console.log(cacheObserver.observe("x").value());
```

Check pause state in your app flow:

```js
cacheObserver.resume();
await cacheObserver.flush();
```

### Best fix

Use explicit dependencies for selectors:

```js
const value = cacheObserver.select(
  (get) => get("x"),
  ["x"]
);
```

---

## **20.5.3 Situation: Pattern observer contains stale entries**

### Symptoms

A pattern observer still includes a key after the value no longer matches a predicate.

```js
const activeUsers = cacheObserver.observe(({ value }) => value?.active);
```

### Confirmed cause

On `cache.set(k, v)`, the module adds/updates pattern outputs if the matcher returns true, but it does not remove an entry when the matcher becomes false.

### Response

For value-dependent membership, use one of these:

* evict then set,
* recreate the observer,
* use stable key namespaces,
* use stable tags.

Example:

```js
cache.del("user:42");
cache.set("user:42", { id: 42, active: false });
```

### Best fix

Prefer stable key-shape matchers:

```js
const users = cacheObserver.observe("user:");
```

---

## **20.5.4 Situation: Cross-tab invalidation invalidated too much**

### Symptoms

* One tab broadcasts invalidation.
* Other tabs clear a broader set of keys than expected.
* Function matchers behave strangely.

### Likely cause

Cross-tab messages must be serializable. Function matchers are not safe for broadcast.

### Safe pattern

```js
cacheObserver.invalidate("user:*", { broadcast: true });
cacheObserver.invalidate({ tag: "users" }, { broadcast: true });
```

Avoid:

```js
cacheObserver.invalidate((key) => key.startsWith("user:"), {
  broadcast: true,
});
```

### Best fix

Only broadcast strings and simple tag objects.

---

## **20.5.5 Situation: `revalidate()` finished but data is not refreshed yet**

### Symptoms

```js
await cacheObserver.revalidate("api:user:*");
console.log(cache.get("api:user:42")); // still stale
```

### Confirmed cause

`revalidate()` waits for the cooperative launch pass, not for every fetch promise to settle.

### Response

Listen for `"refresh"`:

```js
const refreshed = new Set();

const offRefresh = cacheObserver.on("refresh", ({ key }) => {
  refreshed.add(key);
});

await cacheObserver.revalidate("api:user:*");

// Give started async work a chance to finish in test/demo contexts:
await Promise.resolve();
await cacheObserver.flush();

console.log(refreshed);
```

### Best fix

Create app-level completion tracking if you need deterministic waits.

---

# **20.6 A Production Diagnostics Plugin**

This plugin is safe for production if you keep `emitHits: false`.

It tracks:

* errors,
* miss counts,
* invalidation frequency,
* high event latency.

```js
// diagnostics/cache-diagnostics.js

export function createCacheDiagnosticsPlugin({
  maxMissLog = 10,
  slowEventMs = 16,
} = {}) {
  const misses = new Map();

  return {
    onEvent({ ev, payload }) {
      if (ev === "error") {
        console.warn("[cache:error]", payload);
        return;
      }

      if (ev === "miss") {
        const key = payload && payload.key;
        const next = (misses.get(key) || 0) + 1;
        misses.set(key, next);

        if (next === maxMissLog) {
          console.warn("[cache:miss-storm]", key, "missed", next, "times");
        }

        return;
      }

      if (ev === "invalidate") {
        console.info("[cache:invalidate]", payload.matcher);
      }

      if (ev === "clear") {
        console.info("[cache:clear]");
      }
    },

    onMetric({ ev, dt }) {
      if (dt > slowEventMs) {
        console.warn("[cache:slow-event]", ev, `${dt.toFixed(2)}ms`);
      }
    },

    onError(err) {
      console.error("[cache:internal-error]", err);
    },
  };
}
```

Install it:

```js
import { createCacheDiagnosticsPlugin } from "../diagnostics/cache-diagnostics.js";

const offDiagnostics = cacheObserver.use(
  createCacheDiagnosticsPlugin({
    maxMissLog: 10,
    slowEventMs: 16,
  })
);
```

Cleanup:

```js
offDiagnostics();
```

---

# **20.7 Safe Revalidation Blueprint**

Use `fetcher` carefully. Cache keys should not become arbitrary URLs.

## **20.7.1 Safe fetcher**

```js
import { createCacheObserver } from "../libs/cache-observer.js";
import { cache } from "./cache-instance.js";

export const cacheObserver = createCacheObserver(cache, {
  schedule: "idle",
  budgetMs: 10,
  emitHits: false,

  fetcher: async (key, prev, meta, signal) => {
    const userMatch = String(key).match(/^api:user:(\d+)$/);

    if (userMatch) {
      const id = userMatch[1];

      const res = await fetch(`/api/users/${encodeURIComponent(id)}`, {
        signal,
      });

      if (!res.ok) {
        throw new Error(`User refresh failed: ${res.status}`);
      }

      return res.json();
    }

    // Unknown keys are left unchanged.
    return prev;
  },
});
```

## **20.7.2 Triggering refresh safely**

```js
cacheObserver.revalidate("api:user:*", {
  timeoutMs: 100,
  broadcast: false,
});
```

## **20.7.3 Tracking completion**

```js
export function waitForRefresh(observer, expectedKeys) {
  const remaining = new Set(expectedKeys);

  return new Promise((resolve) => {
    const off = observer.on("refresh", ({ key }) => {
      remaining.delete(key);

      if (remaining.size === 0) {
        off();
        resolve();
      }
    });
  });
}
```

Usage:

```js
const done = waitForRefresh(cacheObserver, ["api:user:1", "api:user:2"]);

cacheObserver.revalidate("api:user:*");

await done;
```

> Warning
> This completion helper only resolves for keys that emit `"refresh"`. If a fetch fails and emits `"error"` instead, you need an error-aware variant.

---

# **20.8 Error-Aware Refresh Barrier**

For deterministic workflows, track both refresh and error events.

```js
export function waitForRevalidateResults(observer, expectedKeys) {
  const pending = new Set(expectedKeys);
  const refreshed = new Set();
  const failed = new Map();

  return new Promise((resolve) => {
    const cleanup = [];

    cleanup.push(
      observer.on("refresh", ({ key }) => {
        if (!pending.has(key)) return;

        pending.delete(key);
        refreshed.add(key);

        if (pending.size === 0) finish();
      })
    );

    cleanup.push(
      observer.on("error", (payload) => {
        if (!payload || payload.where !== "revalidate") return;

        const key = payload.key;
        if (!pending.has(key)) return;

        pending.delete(key);
        failed.set(key, payload.error);

        if (pending.size === 0) finish();
      })
    );

    function finish() {
      for (const off of cleanup) off();

      resolve({
        refreshed: Array.from(refreshed),
        failed: Object.fromEntries(failed),
      });
    }
  });
}
```

Usage:

```js
const expected = ["api:user:1", "api:user:2"];

const resultsPromise = waitForRevalidateResults(cacheObserver, expected);

cacheObserver.revalidate("api:user:*");

const results = await resultsPromise;

console.log(results);
```

---

# **20.9 Final Safety Rules**

These are the rules most likely to prevent production surprises.

## **Rule 1 — Create one observer per cache**

```js
export const cacheObserver = createCacheObserver(cache);
```

Do not wrap the same cache repeatedly.

---

## **Rule 2 — Disable hit telemetry by default**

```js
emitHits: false
```

Hits can be high-volume and include values.

---

## **Rule 3 — Use explicit selector dependencies**

```js
cacheObserver.select(
  (get) => get("a") + get("b"),
  ["a", "b"]
);
```

Do not rely on dependency-less selectors for ordinary key updates.

---

## **Rule 4 — Broadcast only serializable matchers**

Good:

```js
cacheObserver.invalidate("user:*", { broadcast: true });
cacheObserver.invalidate({ tag: "users" }, { broadcast: true });
```

Avoid:

```js
cacheObserver.invalidate((key) => key.startsWith("user:"), {
  broadcast: true,
});
```

---

## **Rule 5 — Treat persistence as optional**

The module’s built-in persistence is not a full storage engine.

Use it only for non-sensitive snapshots, and remember it does not restore by itself.

---

## **Rule 6 — Treat `pause()` as “drop observer work”**

`pause()` does not buffer.

```js
cacheObserver.pause();
cache.set("x", 1); // cache changes, observer work may be dropped
cacheObserver.resume();
```

---

## **Rule 7 — Verify `watch()` before using it**

If your signal runtime does not provide `.subscribe`, prefer:

```js
const h = cacheObserver.observe("x");

const stop = effect(() => {
  console.log(h.value());
});
```

---

# **20.10 Final Production Checklist**

Before shipping:

* [ ] One observer is created per cache instance.
* [ ] Cache exposes `get()` and `set()`.
* [ ] Cache preferably exposes `_raw`, `has`, `del`, `clear`, `info`.
* [ ] `emitHits` is disabled unless needed.
* [ ] Event logs redact `value` and `prev`.
* [ ] Pattern observers are stopped during teardown.
* [ ] Tag usage is stable and low-cardinality.
* [ ] `select()` calls use explicit dependencies.
* [ ] `revalidate()` fetcher validates keys.
* [ ] Cross-tab matchers are serializable.
* [ ] Persistence is not used for sensitive data.
* [ ] Tests call `await observer.flush()`.
* [ ] `watch()` compatibility is verified or avoided.
* [ ] Invalidation behavior is tested against the real cache adapter.
* [ ] Diagnostics are installed only as needed and kept lightweight.

---

# **20.11 Closing Summary**

`cache-observer.js` is strongest when used as a **reactive operational layer** around a well-defined cache.

It gives RawNode Reactive applications:

* cache events,
* reactive key signals,
* pattern snapshots,
* derived selectors,
* cooperative scheduling,
* optional revalidation,
* optional cross-tab coordination,
* lightweight metrics,
* plugin-based diagnostics.

The production rule is simple:

> Keep storage concerns in the cache, keep UI reactivity in the observer, and keep operational diagnostics lightweight, explicit, and disposable.

---

Reply: **“Begin Chapter 21”** to continue.
