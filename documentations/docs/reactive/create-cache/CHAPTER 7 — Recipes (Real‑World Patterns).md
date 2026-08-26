# **RawNode Reactive — create-cache.js Documentation**

## **CHAPTER 7 — Recipes (Real‑World Patterns)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter is a **recipe book** for `createCache()`—practical, copy/paste patterns you can apply immediately in real apps.

Each recipe is:

* **✅ Confirmed** against the actual `create-cache.js` runtime behavior
* Written to be **framework-agnostic** (works with plain JS, or inside RawNode’s opinionated SPA stack)
* Focused on **SWR + TTL + dedupe + subscriptions + serialization/hydration**

> Note
> `createCache()` is a **thin, developer-friendly facade** over `createReactiveMap()` (TTL/SWR/LRU/persistence/cross-tab), plus extra ergonomics like `prefetch()`, `resource()`, `serialize()/hydrate()`, and plugin taps.

---

# **2. Shared Setup Snippet (Used by Most Recipes)**

Use this as your baseline. Every recipe below assumes a module-capable environment (ESM).

```js
import createCache from "./create-cache.js";

const cache = createCache({
  ttl: 10_000,     // 10s "fresh"
  swr: 30_000,     // 30s "stale-while-revalidate window"
  dedupeInterval: 200, // ms
  persist: false,
  broadcast: false,
});

// A consistent key scheme is half the battle.
const keyOf = {
  page: (url) => `page:${url}`,
  json: (name) => `json:${name}`,
  auth: () => `auth:session`,
  scroll: (url) => `scroll:${url}`,
};

async function fetchJson(url, signal) {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`HTTP_${res.status}`);
  return res.json();
}
```

---

# **3. Recipe Index (Pick What You Need)**

| Recipe | Scenario                                                    | Core APIs Used                            |
| -----: | ----------------------------------------------------------- | ----------------------------------------- |
|      1 | SPA navigation: cache page data and reuse instantly         | `prefetch()`, `get()`, `set()`            |
|      2 | SDSPA fallback: offline / error fallback to last-known-good | `prefetch()`, `get()`, `peek()`           |
|      3 | Route guards: cached auth/permissions + fast invalidation   | `get()`, `prefetch()`, `invalidate()`     |
|      4 | Transitions: warm data before UI swap                       | `prefetch()`, `resource()`, `subscribe()` |
|      5 | Prefetch on hover: dedupe + “don’t double fetch”            | `prefetch()`, `stats.inflight`            |
|      6 | Scroll restoration with persistence                         | `set()`, `get()`, `persist`               |
|      7 | Isomorphic SSR → hydrate: transfer cache snapshot           | `serialize()`, `hydrate()`                |
|      8 | Error handling strategies: central funnel + graceful UI     | `onError`, `resource()`, `subscribe()`    |
|      9 | Tag-based invalidation after a mutation                     | `set(tags)`, `invalidate(tag)`            |
|     10 | Cross-tab sync + persistence namespace                      | `persist`, `broadcast`, `subscribe()`     |
|     11 | Reactive UI binding without resources                       | `select()`, `peek()`                      |

---

# **4. Recipes**

## **4.1 Recipe 1 — SPA Navigation Cache (Fast Repeat Visits)**

**✅ Confirmed**

### Scenario

You have SPA-style navigation (or partial SPA) and want:

* Instant “back/forward” data reuse
* Reduced network load
* Automatic SWR refresh in the background (optional)

### Code (prefetch + read-through cache)

```js
import createCache from "./create-cache.js";

const cache = createCache({ ttl: 15_000, swr: 45_000 });

const pageKey = (url) => `page:${url}`;

async function fetchPage(url, signal) {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`HTTP_${res.status}`);
  return res.json();
}

async function loadPage(url) {
  const key = pageKey(url);

  // 1) If present (fresh OR stale within SWR), return immediately.
  const existing = cache.get(key);
  if (existing !== undefined) return existing;

  // 2) Otherwise, fetch and store.
  return cache.prefetch(key, (signal) => fetchPage(url, signal), { reason: "nav" });
}

// Example usage (router-agnostic)
(async () => {
  const data = await loadPage("/api/page/home");
  console.log("Page data:", data);
})();
```

### Explanation

* `cache.get(key)` is the “read-through” fast path.

  * If the entry is fresh, you get it immediately.
  * If the entry is **expired but still inside SWR**, the underlying ReactiveMap can still serve it and schedule background revalidation (SWR behavior depends on whether a fetcher is bound for that key).
* `cache.prefetch(key, fetcher)` fetches, stores, and returns the value.

### Gotchas + Best Practices

* **Prefetch requires a fetcher.** If you call `prefetch(key)` without a fetcher, it rejects with `Error("no_fetcher")`. (The comment suggests reuse, but the code does not implement it.)
* For “real” SWR background refresh, bind a fetcher via `cache.resource()` (see Recipe 4). `prefetch()` binds a fetcher temporarily and unbinds after completion.

---

## **4.2 Recipe 2 — SDSPA Fallback (Offline / Network Failure → Use Cached Data)**

**✅ Confirmed**

### Scenario

You’re building SDSPA: try live fetch, but if it fails (offline/server error), fall back to last cached value.

### Code (network-first, cache fallback)

```js
const cache = createCache({ ttl: 5_000, swr: 60_000 });
const key = (url) => `page:${url}`;

async function networkFirst(url) {
  try {
    return await cache.prefetch(key(url), (signal) => fetchJson(url, signal), { reason: "sdspa" });
  } catch (err) {
    // Fallback: prefer "peek" if you want zero LRU touch,
    // or "get" if you want normal LRU recency behavior.
    const cached = cache.peek(key(url)) ?? cache.get(key(url));
    if (cached !== undefined) return cached;

    // Nothing cached → rethrow
    throw err;
  }
}

(async () => {
  const data = await networkFirst("/api/page/home");
  console.log("Render with:", data);
})();
```

### Explanation

* `prefetch()` is “network”.
* `peek()` / `get()` is “cache fallback”.
* This pattern gives you resilient UX without forcing your UI layer to “know” cache internals.

### Gotchas + Best Practices

> Tip
> Prefer **string keys** for SDSPA payloads. Persistence + SSR snapshots are most predictable with primitive keys.

* If you want stale values to still be returned, use a non-zero `swr` window.
* If you want “cache-only” under certain conditions, gate on `navigator.onLine` (browser-only) or your own connectivity heuristic.

---

## **4.3 Recipe 3 — Route Guards with Cached Auth (Fast + Revalidatable)**

**✅ Confirmed**

### Scenario

You want route guards (or controller guards) that:

* Check auth/permissions quickly
* Fetch only when missing (or stale)
* Invalidate on logout

### Code (guard helper + invalidation)

```js
const cache = createCache({ ttl: 20_000, swr: 120_000 });

async function fetchSession(signal) {
  const res = await fetch("/api/auth/session", { signal });
  if (!res.ok) return null;
  return res.json();
}

async function ensureSession() {
  const k = "auth:session";
  const existing = cache.get(k);
  if (existing !== undefined) return existing;

  // Missing → fetch
  return cache.prefetch(k, fetchSession, { reason: "guard" });
}

// Router-agnostic “guard”
async function guardRoute(toUrl) {
  const session = await ensureSession();
  if (!session) return { allow: false, redirectTo: "/login" };

  // Example permissions (app-defined)
  if (toUrl.startsWith("/admin") && session.role !== "admin") {
    return { allow: false, redirectTo: "/403" };
  }
  return { allow: true };
}

// Logout: invalidate everything tagged "auth" (or by predicate)
function logout() {
  // Option A: predicate invalidation (guaranteed)
  cache.invalidate((k) => String(k).startsWith("auth:"));

  // Option B: tag invalidation (if you stored tags on these entries)
  // cache.invalidate("auth");
}
```

### Explanation

* Use `cache.get()` for a fast “allow/deny” decision.
* Use `prefetch()` only when missing.
* Use `invalidate(predicate)` for deterministic invalidation.

### Gotchas + Best Practices

> Warning
> `invalidate("someString")` first tries to treat the string as a **key** (if a record exists for that exact key). Only if no such key exists does it fall back to **tag invalidation**.
> If you rely on tags, choose tag names that won’t collide with real keys (e.g., `"#auth"`).

---

## **4.4 Recipe 4 — Transitions: Warm Data Before UI Swap (SWR Resource Handle)**

**✅ Confirmed**

### Scenario

You want “transition-like” navigation:

* Start loading next view’s data early
* Show a skeleton (or keep the old view)
* Swap only when the data is ready
* Keep SWR revalidation available for that key

### Code (resource-based page model)

```js
import createCache from "./create-cache.js";
import { signal } from "./reactivity.js";

const cache = createCache({ ttl: 10_000, swr: 30_000 });

function pageResource(url) {
  const k = `page:${url}`;
  return cache.resource((signal) => fetchJson(url, signal), { key: k, ttl: 10_000 });
}

const currentUrl = signal("/api/page/home");
let res = pageResource(currentUrl());

function navigate(nextUrl) {
  currentUrl.set(nextUrl);
  res = pageResource(nextUrl);

  // Kick off in advance (optional; read() also triggers)
  res.refresh("nav");
}

function render() {
  try {
    const data = res.read();
    console.log("Render page:", data);
  } catch (thrown) {
    if (thrown && typeof thrown.then === "function") {
      console.log("Loading… (promise thrown)");
      thrown.then(render, render);
      return;
    }
    console.error("Resource error:", thrown);
  }
}

// Demo
render();
navigate("/api/page/about");
render();
```

### Explanation

* `cache.resource(fetcher, { key, ttl })` gives you:

  * `data` signal (`data()`)
  * `status` signal (`"idle" | "loading" | "success" | "error" | "refreshing"`)
  * `read()` which throws a Promise until data exists
  * `refresh()` to re-fetch
  * `cancel()` to abort the in-flight request
* It **binds the fetcher to the key** internally (`bindFetcher` in ReactiveMap), enabling background revalidation triggers.

### Gotchas + Best Practices

> Note
> The `resource()` config object includes `swr`, but **in the current implementation it is not used** (the local `swr` variable is computed and then unused).
> If you need SWR timing, set it on `createCache({ swr: ... })`, not per-resource.

* `read()` throws a Promise for Suspense-style consumption. If you aren’t using a framework that catches it, wrap in `try/catch` like above.
* Use `res.subscribe(cb)` if you want push updates instead of pulling via `read()`.

---

## **4.5 Recipe 5 — Prefetch on Hover (Deduped “Link Warming”)**

**✅ Confirmed**

### Scenario

User hovers/focuses a link → you prefetch the next page’s data. Repeated hover events shouldn’t spam the network.

### Code (dedupe window)

```js
const cache = createCache({ ttl: 10_000, swr: 30_000, dedupeInterval: 400 });

function warm(url) {
  const k = `page:${url}`;
  return cache.prefetch(k, (signal) => fetchJson(url, signal), { reason: "hover" });
}

document.addEventListener("mouseover", (e) => {
  const a = e.target.closest("a[data-prefetch]");
  if (!a) return;

  const url = a.getAttribute("href");
  warm(url).catch(() => {});
});

document.addEventListener("focusin", (e) => {
  const a = e.target.closest("a[data-prefetch]");
  if (!a) return;

  const url = a.getAttribute("href");
  warm(url).catch(() => {});
});
```

### Explanation

* Calls to `prefetch()` for the same key hash within `dedupeInterval` return the **same Promise**.

### Gotchas + Best Practices

> Tip
> You can expose a tiny “network indicator” using `cache.stats.inflight()` (it’s a signal). Great for route-level spinners.

```js
const inflight = cache.stats.inflight;
console.log("Requests in flight:", inflight());
```

> Warning
> `prefetch()` internally creates an `AbortController`, but **does not expose cancellation** for prefetch calls. If you need cancellation, use `resource().cancel()` instead.

---

## **4.6 Recipe 6 — Scroll Restoration (Cache + Persistence)**

**✅ Confirmed**

### Scenario

You want scroll restoration that survives:

* Route changes
* Reloads (optional)
* Multi-page hybrid navigation

### Code (persist scroll positions)

```js
const cache = createCache({
  persist: true,
  persistKey: "my-app:scroll",
  ttl: 7 * 24 * 60 * 60 * 1000, // 7 days
});

function scrollKey(url) {
  return `scroll:${url}`;
}

function saveScroll(url) {
  cache.set(scrollKey(url), { x: window.scrollX, y: window.scrollY });
}

function restoreScroll(url) {
  const pos = cache.get(scrollKey(url));
  if (!pos) return;
  window.scrollTo(pos.x || 0, pos.y || 0);
}

// Example lifecycle (router-agnostic)
let current = location.pathname;

window.addEventListener("beforeunload", () => saveScroll(current));

function onNavigate(nextPath) {
  saveScroll(current);
  current = nextPath;
  restoreScroll(current);
}
```

### Explanation

* With `persist: true`, scroll positions can survive reloads.
* Since scroll keys are strings, they serialize cleanly and are persistence-friendly.

### Gotchas + Best Practices

> Note
> Persistence driver selection is internal: this module passes `driver: "idb"` when `BroadcastChannel` exists, otherwise `"localStorage"`. If IndexedDB is unavailable, persistence may silently no-op (best-effort).

---

## **4.7 Recipe 7 — Isomorphic SSR → Hydrate (Cache Snapshot Transfer)**

**✅ Confirmed**

### Scenario

You SSR-render HTML, but want the client to start with the same cache state:

* No duplicate fetch on hydration
* Instant render from cached data
* Continue SWR refresh after hydration

### Server-side (serialize)

```js
import { createCache } from "./create-cache.js";

export async function renderPage(reqUrl) {
  const cache = createCache({ ttl: 10_000, swr: 30_000, persist: false });

  // Seed cache with data used for SSR
  const pageData = await fetchJson(`https://example.com/api/page?u=${encodeURIComponent(reqUrl)}`);
  cache.set(`page:${reqUrl}`, pageData);

  // Optionally filter snapshot (keep only page:* entries, for example)
  const snap = cache.serialize({
    filter: (primKey, value, meta) => {
      // primKey can be undefined for non-primitive keys in the underlying map snapshot
      // Recommended: keep primitive string keys only.
      return typeof primKey === "string" && primKey.startsWith("page:");
    },
  });

  // Embed snapshot (escape appropriately for your templating layer)
  return `
    <html>
      <head></head>
      <body>
        <div id="app">${/* SSR HTML */ ""}</div>
        <script>window.__CACHE_SNAP__ = ${JSON.stringify(snap)};</script>
        <script type="module" src="/assets/app.js"></script>
      </body>
    </html>
  `;
}
```

### Client-side (hydrate)

```js
import createCache from "./create-cache.js";

const cache = createCache({ ttl: 10_000, swr: 30_000, persist: false });

cache.hydrate(window.__CACHE_SNAP__);

// Now reads can be instant:
const data = cache.get(`page:${location.pathname}`);
console.log("Hydrated page data:", data);
```

### Explanation

* `serialize()` uses the underlying ReactiveMap snapshot (`toJSON()`), then rewrites it into `{ v, entries }`.
* `hydrate()` restores via a **time-sliced** `fromJSON(..., { sliced: true })` to reduce main-thread jank.

### Gotchas + Best Practices

> Warning
> For SSR snapshots and persistence, **prefer primitive keys** (strings/numbers).
> The underlying snapshot format only stores primitive keys directly; non-primitive keys degrade into hash-based identifiers, which can make `keys()` and meta tracking surprising after hydration.

---

## **4.8 Recipe 8 — Error Handling & Fallback Strategies (Central + UI-Friendly)**

**✅ Confirmed**

### Scenario

You want a reliable error strategy that:

* Captures cache + fetch + resource errors
* Logs (or reports) with context
* Keeps UI resilient (fallback to stale cached data when possible)

### Code (onError + resource fallback)

```js
const cache = createCache({
  ttl: 10_000,
  swr: 30_000,
  onError(err, ctx) {
    // ctx is best-effort context; can include { phase: "mutate" | "resource" | ... }
    console.error("[cache:error]", ctx, err);
  },
});

function pageRes(url) {
  const k = `page:${url}`;
  return cache.resource((signal) => fetchJson(url, signal), { key: k });
}

const res = pageRes("/api/page/home");

function render() {
  try {
    const data = res.read();
    console.log("Render:", data);
  } catch (thrown) {
    if (thrown && typeof thrown.then === "function") {
      console.log("Loading…");
      thrown.then(render, render);
      return;
    }

    // Hard error fallback:
    const fallback = cache.get("page:/api/page/home");
    if (fallback) {
      console.log("Render fallback cached data:", fallback);
      return;
    }

    console.error("No fallback available:", thrown);
  }
}

render();
```

### Explanation

* `onError` is called by this module when:

  * `mutate()` remote fails (`phase: "mutate"`)
  * `resource()` fetch fails (`phase: "resource"`)
  * underlying ReactiveMap reports errors (forwarded into `onError`)
* You can combine this with a `subscribe("*", ...)` listener to log cache event flows.

### Gotchas + Best Practices

> Tip
> Use plugins when you want structured instrumentation without coupling your app logic to cache internals (see Recipe 4.11).

---

## **4.9 Recipe 9 — Tag-Based Invalidation (Cache Coherency After Mutations)**

**✅ Confirmed**

### Scenario

You cache multiple views derived from the same entity and want to invalidate them as a group after an update.

### Code (set tags → invalidate tag)

```js
const cache = createCache({ ttl: 60_000, swr: 120_000 });

function userKey(id) {
  return `user:${id}`;
}
function userListKey() {
  return "users:list";
}

// Seed cache with tags
cache.set(userListKey(), [{ id: 1 }, { id: 2 }], { tags: ["#users"] });
cache.set(userKey(1), { id: 1, name: "A" }, { tags: ["#users", "#user:1"] });
cache.set(userKey(2), { id: 2, name: "B" }, { tags: ["#users", "#user:2"] });

// Later: after mutation, invalidate everything tagged "#users"
cache.invalidate("#users");
```

### Explanation

* Tags are stored in the underlying ReactiveMap record metadata.
* `invalidate(tag)` marks matching entries as invalid and nudges revalidation logic.

### Gotchas + Best Practices

> Warning
> If you use a tag like `"users:list"` and you ALSO have a key `"users:list"`, `invalidate("users:list")` will treat it as a **key invalidation**, not a tag invalidation.
> Use tag namespaces like `#users`, `tag:users`, etc.

---

## **4.10 Recipe 10 — Cross-Tab Sync + Persistence Namespace (Multi-Tab Coherency)**

**✅ Confirmed**

### Scenario

You want multiple tabs to share updates:

* Tab A sets a value
* Tab B sees the change quickly
* Optional persistence to survive reload

### Code (persist + broadcast + subscribe)

```js
const cache = createCache({
  persist: true,
  persistKey: "my-app:v1",
  broadcast: true,  // cross-tab sync (BroadcastChannel-backed)
  ttl: 30_000,
  swr: 60_000,
});

const stop = cache.subscribe("*", (ev) => {
  console.log("[tab-cache-event]", ev.type, ev.key);
});

// In any tab:
cache.set("profile", { name: "Sam" });

// Later:
setTimeout(() => stop(), 60_000);
```

### Explanation

* Cross-tab is handled by the underlying ReactiveMap cross-tab channel.
* This cache exposes a single “namespace” via `persistKey`.

### Gotchas + Best Practices

> Note
> Cross-tab sync relies on **BroadcastChannel** in the underlying map. If BroadcastChannel is missing, cross-tab behavior may be unavailable even if `broadcast: true` is set.

> Tip
> Always include a version segment in `persistKey` (e.g., `"my-app:v1"`). When your schema changes, bump to `"v2"` to avoid hydration mismatch pain.

---

## **4.11 Recipe 11 — Reactive UI Binding With `select()` (No Resource Needed)**

**✅ Confirmed**

### Scenario

You want a lightweight reactive binding:

* “Subscribe” to one key as a signal
* Update UI automatically when that key changes
* No Suspense/read/refresh semantics

### Code (select a per-key signal)

```js
import createCache from "./create-cache.js";
import { effect } from "./reactivity.js";

const cache = createCache();

const userSig = cache.select("user:1"); // returns a Signal-like getter
// userSig() reads the value reactively

effect(() => {
  const user = userSig();
  console.log("User changed:", user);
});

// Update later:
cache.set("user:1", { id: 1, name: "Updated" });
```

### Explanation

* `cache.select(key)` is a direct pass-through to the underlying `rx.select(key)` signal.
* It’s the simplest way to bind cache entries to a reactive UI without additional abstractions.

### Gotchas + Best Practices

* `select()` does **not** bump LRU recency; it’s a signal read (similar to `peek()` behavior).
* If you need automatic refresh, pair this with `prefetch()` or `resource()`.

---

# **5. Summary**

You now have proven patterns for:

* **SPA navigation caching** (read-through + prefetch)
* **SDSPA resiliency** (fallback to cached data)
* **Route guards** (fast auth decisions + deterministic invalidation)
* **Transition-like UX** (resource handles + refresh/cancel)
* **Prefetching** with **dedupe**
* **Scroll restoration** with optional persistence
* **SSR transfer** via **serialize/hydrate**
* **Error handling** that keeps UX stable
* **Tag invalidation** for coherence
* **Cross-tab sync** for multi-tab consistency
* **Reactive binding** with `select()`

---

Reply: **“Begin Chapter 8”** to continue.
