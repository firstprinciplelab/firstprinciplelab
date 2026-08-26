# **RawNode Reactive — `cache.js` Documentation**

## **CHAPTER 7 — Recipes (Real-World Patterns)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Chapter Purpose**

This chapter is a **pattern library** for `resources/assets/js/reactive/libs/cache.js` (“RawNode Reactive Cache”).

You’ll see **real application recipes** using the **default cache facade** (the module-level singleton) and its helpers:

* `prefetch()`, `get()`, `set()`, `mutate()`
* `invalidate()`, `invalidateMany()`, `tag()`, `untag()`
* `snapshot()` / `hydrate()` (SSR + persistence-adapter workflows)
* `subscribe()` (pattern subscriptions + selector subscriptions when observer is available)
* `withNamespace()` (safe key prefixing + namespace policy)

> Note
> These are **module-level recipes**. When a recipe integrates with a router, view layer, or SSR runtime, those parts are shown as **minimal stubs** so the examples stay copy/paste-friendly and do not invent framework APIs.

---

# **2. Recipe Index**

1. **SPA navigation data cache** (prefetch on hover → instant navigation)
2. **SDSPA / offline fallback** (persist snapshot + hydrate on boot)
3. **Route guard backed by cache** (session/auth caching + invalidation)
4. **Transition-friendly SWR “resource”** (background refresh without jank)
5. **Scroll restoration** (URL → scroll state stored in cache)
6. **Prefetching at scale** (IntersectionObserver + TTL discipline)
7. **Optimistic UI with server reconciliation** (cache.mutate + your own offline queue)
8. **Cross-tab invalidation** (built-in broadcast + optional custom adapter)
9. **Bulk retag + invalidateMany** (cooperative slicing for large datasets)

---

# **3. Recipe 1 — SPA Navigation Data Cache (Prefetch on Hover → Instant Render)**

### **Scenario**

You have a client-side navigation system (any router or custom link handler). You want pages to feel “instant” by **prefetching route data** before navigation, then reusing it immediately on click.

✅ Confirmed by code:

* `withNamespace(ns)` prefixes keys using `ns::key` (string-safe normalization).
* `prefetch(key, fetcher, { ttl, reason })` uses the default cache’s internal dedupe window and emits plugin/bus hooks.

### **Code**

```js
// Adjust the import path to your project layout
import { withNamespace, prefetch, get, set } from "./cache.js";

const routeCache = withNamespace("route");

/** Fetch route payload (JSON) — fetcher receives AbortSignal in prefetch() */
async function fetchRoutePayload(url, signal) {
  const res = await fetch(url, {
    headers: { "Accept": "application/json" },
    signal,
    credentials: "same-origin",
  });
  if (!res.ok) throw new Error(`route_fetch_${res.status}`);
  return res.json();
}

// Prefetch on hover / focus (works for mouse + keyboard)
document.addEventListener("mouseover", (e) => {
  const a = e.target.closest?.("a[data-prefetch]");
  if (!a) return;

  const url = a.href;

  // Keep TTL small for route payloads unless you know they're stable.
  routeCache.prefetch(url, (signal) => fetchRoutePayload(url, signal), {
    ttl: 10_000,
    reason: "link-hover",
  }).catch(() => {});
});

document.addEventListener("focusin", (e) => {
  const a = e.target.closest?.("a[data-prefetch]");
  if (!a) return;

  const url = a.href;
  routeCache.prefetch(url, (signal) => fetchRoutePayload(url, signal), {
    ttl: 10_000,
    reason: "link-focus",
  }).catch(() => {});
});

// Navigation handler (stub)
async function navigateTo(url) {
  // 1) read cache first
  const cached = routeCache.get(url);
  if (cached !== undefined) {
    renderPage(cached);
    return;
  }

  // 2) fallback: fetch and store
  const payload = await fetchRoutePayload(url);
  routeCache.set(url, payload, { tags: ["route"] });
  renderPage(payload);
}

function renderPage(payload) {
  // Your app renders here
  console.log("Render page:", payload);
}
```

### **Explanation**

* A namespaced facade avoids key collisions: `route::https://...`
* `prefetch()` is ideal because it uses underlying cache dedupe and TTL.
* On navigation you use `get()` first, so you can render instantly.

### **Gotchas + Best Practices**

* **Do not prefetch everything.** Prefer `data-prefetch` on important links.
* Keep route TTL short (10–30s) unless the content is truly static.
* If route payloads share invalidation needs, tag them (`tags: ["route"]`) so you can invalidate by tag later.

---

# **4. Recipe 2 — SDSPA / Offline Fallback (Persist Snapshot + Hydrate on Boot)**

### **Scenario**

You want a “semi-SPA” that still works when network requests fail:

* On boot, load a persisted snapshot if available.
* Serve cached data immediately.
* Revalidate in the background when online.

✅ Confirmed by code:

* `snapshot({ persistKey })` will call `PersistenceAdapter.save(persistKey, snap)` if you registered one.
* `hydrate(payload, { persistKey })` will load via adapter when `payload` is missing.

### **Code (using the legacy IDB adapter from `storage.js`)**

```js
import {
  registerPersistenceAdapter,
  createIDBDriver,
  hydrate,
  snapshot,
  configureDefaultCache,
  withNamespace,
  prefetch,
  get,
} from "./cache.js";

// 1) Register a persistence adapter (save/load)
//    createIDBDriver() returns { save(key,value), load(key) } — matches adapter shape.
const idb = createIDBDriver({ dbName: "rnr-cache", storeName: "snapshots" });
registerPersistenceAdapter(idb);

// 2) Configure default cache for reasonable UI caching
configureDefaultCache({
  ttl: 30_000,
  // broadcast/persist here affect the *underlying default cache instance*
  // (snapshot/hydrate persistence adapter is separate and explicit)
  broadcast: true,
});

// 3) Namespaced store for pages
const pages = withNamespace("page");

async function boot() {
  // Load persisted snapshot (if any)
  await hydrate(null, { persistKey: "app:snapshot:v1" });

  // Now reads can hit immediately
  const home = pages.get("/home");
  if (home !== undefined) {
    render(home);
  }

  // Revalidate in background
  pages.prefetch("/home", (signal) => fetchJson("/api/page/home", signal), {
    ttl: 30_000,
    reason: "boot",
  }).then(render).catch(() => {
    // Offline / failure → keep stale content if we had it
  });

  // Periodically persist a snapshot (or on navigation)
  setInterval(() => {
    snapshot({ persistKey: "app:snapshot:v1" });
  }, 15_000);
}

async function fetchJson(url, signal) {
  const res = await fetch(url, { signal, headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`fetch_${res.status}`);
  return res.json();
}

function render(payload) {
  console.log("Render:", payload);
}

boot();
```

### **Explanation**

* The persistence adapter here is only used by the **facade-level** `snapshot()/hydrate()` calls.
* This is a clean SDSPA pattern: **restore fast**, then **revalidate softly**.

### **Gotchas + Best Practices**

* **Version your persistKey** (`app:snapshot:v1`). If your snapshot shape changes, bump the key.
* Snapshots are “coarse” by design: keep them **reasonably sized**. Prefer storing only what you need for first paint.
* If you also enable default-cache internal persistence (`configureDefaultCache({ persist:true })`), treat it as **separate** from snapshot/hydrate adapter persistence.

---

# **5. Recipe 3 — Route Guard Backed by Cache (Session/Auth Cache + Invalidate)**

### **Scenario**

Before allowing navigation to protected routes, you need a session check:

* Cache the session payload for a short TTL.
* Invalidate immediately on logout.

✅ Confirmed by code:

* `prefetch()` and `get()` operate on the same default cache instance.
* `invalidate(matcher)` supports key, tag, or predicate (forwarded to underlying cache).

### **Code**

```js
import { withNamespace, prefetch, get, invalidate, set } from "./cache.js";

const auth = withNamespace("auth");

async function fetchSession(signal) {
  const res = await fetch("/api/session", { signal, credentials: "same-origin" });
  if (!res.ok) throw new Error(`session_${res.status}`);
  return res.json();
}

// Guard stub (works with any router)
export async function canNavigateTo(url) {
  // Use cached session if present
  const session = auth.get("session");
  if (session !== undefined) {
    return session.user != null; // decide your rule
  }

  // Otherwise prefetch (deduped + TTL)
  const sess = await auth.prefetch("session", fetchSession, { ttl: 5_000, reason: "route-guard" });
  return sess.user != null;
}

export function logout() {
  // Tell server...
  fetch("/api/logout", { method: "POST", credentials: "same-origin" }).catch(() => {});

  // Immediately invalidate cached session and anything tagged as auth-related
  auth.invalidate("session");
  invalidate((k) => String(k).startsWith("auth::")); // namespace-wide
}
```

### **Explanation**

* Session checks become cheap and consistent.
* Predicate invalidation lets you wipe all `auth::...` keys.

### **Gotchas + Best Practices**

* Keep guard TTL short (1–5s) unless session is extremely stable.
* Use a single canonical key (`auth::session`) so multiple systems don’t diverge.
* On logout, invalidate aggressively; don’t wait for TTL.

---

# **6. Recipe 4 — Transition-Friendly SWR Resource (Background Refresh Without Jank)**

### **Scenario**

You want SWR semantics for view data:

* Show last good value immediately (if present).
* Refresh in the background.
* Subscribe to status.

✅ Confirmed by code:

* `cache.js` exports `resource` (alias `createResource`) from `resource.js`.
* That `resource()` creates an SWR resource backed by an internal cache and exposes signals like `data`, `status`, and methods like `refresh()`, `prefetch()`, `mutate()`, `dispose()`.

### **Code**

```js
import { resource as createResource } from "./cache.js";

// A resource fetcher signature is: (params, { signal, ctx }) => any|Promise<any>
const userRes = createResource(
  async (_params, { signal }) => {
    const res = await fetch("/api/me", { signal, credentials: "same-origin" });
    if (!res.ok) throw new Error(`me_${res.status}`);
    return res.json();
  },
  {
    key: "user:me",
    ttl: 15_000,
    swr: true,           // ✅ Confirmed: boolean enables SWR (implemented in resource.js)
    dedupeWindow: 200,   // coalesce inflight
    suspense: false,     // if true, .get() can throw a promise (when loading)
  }
);

// Minimal UI loop (no framework required)
function render() {
  const st = userRes.status();
  const data = userRes.data();

  console.log("status =", st, "data =", data);

  if (st === "idle") userRes.refresh({ reason: "first-paint" }).catch(() => {});
}

// Subscribe to updates
const stop = userRes.subscribe(({ data, status, error }) => {
  console.log("resource update:", { status, data, error });
});

// Start
render();

// Cleanup when leaving page/component
// stop(); userRes.dispose();
```

### **Explanation**

* This is a **transition-safe** pattern: you always have `data()` if it exists, and refresh doesn’t block UI.
* Use resource instances for “view model” data that benefits from **status tracking**.

### **Gotchas + Best Practices**

* Always call `dispose()` when a resource is truly no longer needed (route changes, widget teardown).
* If you enable `suspense: true`, be prepared to catch a thrown Promise in your view runtime.
* Keep keys stable. Use deterministic strings (`user:me`, `post:42`).

---

# **7. Recipe 5 — Scroll Restoration (URL → Scroll State Stored in Cache)**

### **Scenario**

When navigating between pages, you want scroll restoration:

* Store scroll position keyed by URL.
* Restore on navigation.

✅ Confirmed by code:

* Namespaces normalize keys to strings.
* `set()` accepts a third meta param (forwarded to underlying cache); you can tag records for group invalidation.

### **Code**

```js
import { withNamespace } from "./cache.js";

const scroll = withNamespace("scroll");

function keyForUrl(url) {
  // normalize to pathname for most SPAs
  const u = new URL(url, location.origin);
  return u.pathname + u.search;
}

export function saveScroll(url) {
  scroll.set(keyForUrl(url), { x: window.scrollX, y: window.scrollY }, { tags: ["scroll"] });
}

export function restoreScroll(url) {
  const pos = scroll.get(keyForUrl(url));
  if (!pos) return;
  window.scrollTo(pos.x || 0, pos.y || 0);
}

// Example navigation wiring (stub)
window.addEventListener("beforeunload", () => saveScroll(location.href));

// If you have a router, call saveScroll(prevUrl) before navigating,
// and restoreScroll(nextUrl) after render.
```

### **Explanation**

* Scroll state is “ephemeral UI data”, perfect for a small cache.
* Namespacing prevents collisions with other keys.

### **Gotchas + Best Practices**

* Consider invalidating scroll data on major layout changes.
* For long sessions, you may want to cap size via policy (`maxSize`) or invalidate by tag.

---

# **8. Recipe 6 — Prefetching at Scale (IntersectionObserver + TTL Discipline)**

### **Scenario**

You have a list/grid (products, posts). As items become visible, you want to prefetch their detail payloads so clicks are instant.

✅ Confirmed by code:

* `prefetch()` supports `{ ttl, reason }`.
* `configureScheduler()` controls **bulk-op slicing** used by some facade utilities (invalidateMany/tag/untag), not prefetch itself—but it’s still good practice to align your app’s cooperative scheduling choices.

### **Code**

```js
import { withNamespace, prefetch } from "./cache.js";

const product = withNamespace("product");

async function fetchProduct(id, signal) {
  const res = await fetch(`/api/products/${id}`, { signal });
  if (!res.ok) throw new Error(`product_${res.status}`);
  return res.json();
}

const io = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    const el = e.target;
    const id = el.getAttribute("data-product-id");
    if (!id) continue;

    product.prefetch(id, (signal) => fetchProduct(id, signal), {
      ttl: 60_000,
      reason: "io-visible",
    }).catch(() => {});

    io.unobserve(el);
  }
}, { rootMargin: "200px" });

// attach to cards
document.querySelectorAll("[data-product-id]").forEach((el) => io.observe(el));
```

### **Explanation**

* IO-based prefetching can be remarkably effective for perceived performance.
* TTL prevents stale data from living forever.

### **Gotchas + Best Practices**

* Keep IO rootMargin reasonable; don’t prefetch hundreds of items at once.
* Use namespaced keys (`product::123`) so invalidation and debugging are easy.
* Prefer shorter TTLs when server data changes frequently.

---

# **9. Recipe 7 — Optimistic UI With Server Reconciliation (cache.mutate + Your Own Offline Queue)**

### **Scenario**

You want “instant UI” for actions (like/unlike, add-to-cart), and you want retry/backoff when the network is flaky.

✅ Confirmed by code:

* The facade `mutate(key, updaterOrValue, meta)` forwards `meta` to the underlying cache’s mutate implementation.
* The module re-exports `createOfflineQueue` so you can build reliable retry pipelines.

> Warning
> The cache’s internal offline queue (inside the underlying cache factory) is not exposed through this facade. If you need **full control** (dispatchers, retries, delivery guarantees), create your own queue via `createOfflineQueue()` and reconcile updates into the cache explicitly.

### **Code**

```js
import { withNamespace, mutate, set, get, createOfflineQueue } from "./cache.js";

const cart = withNamespace("cart");

// 1) A queue that actually dispatches HTTP jobs (you control retries/backoff)
const q = createOfflineQueue({
  namespace: "cart-actions",
  storage: "indexeddb",
  http: {
    dispatcher: async (item) => {
      const { url, body } = item.payload;
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        credentials: "same-origin",
      });
      if (res.status >= 200 && res.status < 300) return { ok: true, acked: true };
      // retry on 429/5xx (queue will apply backoff)
      if (res.status === 429 || res.status >= 500) return { ok: false, error: `http_${res.status}` };
      // treat 4xx as terminal failure
      return { ok: false, error: `http_${res.status}` };
    }
  }
});

// 2) Optimistic add-to-cart
export async function addToCart(productId) {
  // optimistic update: patch local cart immediately
  await cart.mutate("state", (prev) => {
    const state = prev || { items: [] };
    return { ...state, items: state.items.concat([{ id: productId, qty: 1 }]) };
  });

  // enqueue server write (idempotent / deduped)
  await q.enqueue({
    kind: "http",
    payload: {
      url: "/api/cart/add",
      body: { productId, qty: 1 },
    },
    meta: {
      priority: "high",
      dedupeKey: JSON.stringify(["cart:add", productId]),
      // optional: expiresAt to drop if too old
      expiresAt: Date.now() + 60_000,
    }
  });

  // flush opportunistically (non-blocking; respects slices)
  q.flush({ untilIdle: false }).catch(() => {});
}

// 3) Optional: listen for queue errors and reconcile/notify
q.on("error", ({ err, item }) => {
  console.warn("Cart action failed:", err, item);
});
```

### **Explanation**

* `cart.mutate()` gives instant UI.
* The queue owns reliability (retry, backoff, persistence).
* Your UI can listen to queue state (`q.signals`) for “syncing…” badges.

### **Gotchas + Best Practices**

* Make server writes idempotent where possible; set an idempotency key in your API layer if needed.
* Decide on failure policy:

  * keep optimistic state and show “retrying…”
  * or rollback on terminal failure (you can implement rollback explicitly by writing previous state)
* Use `dedupeKey` to prevent spam clicks from flooding your server.

---

# **10. Recipe 8 — Cross-Tab Invalidation (Built-In Broadcast + Optional Custom Adapter)**

### **Scenario**

If a user logs out in one tab, other tabs must drop stale cache state.

✅ Confirmed by code:

* `configureDefaultCache({ broadcast: true })` maps to policy `crossTab` and rebuilds the default cache.
* `invalidate()` publishes to a registered cross-tab adapter (if you provided one) **and** the underlying cache can also broadcast internally depending on its own config.

### **Code A: Simple built-in broadcast**

```js
import { configureDefaultCache, invalidate, withNamespace } from "./cache.js";

configureDefaultCache({
  broadcast: true,
  ttl: 30_000,
});

const auth = withNamespace("auth");

// call this on logout
export function logoutEverywhere() {
  auth.invalidate((k) => String(k).startsWith("auth::"));
  invalidate("session"); // any other key/tag you use
}
```

### **Code B: Custom cross-tab adapter (if you already have your own messaging layer)**

```js
import { registerCrossTabAdapter, invalidate } from "./cache.js";

// Minimal adapter contract:
// { publish(m:any):void, subscribe(fn):(unsubscribe)=>void }
const adapter = {
  publish(msg) {
    // Example: localStorage-based channel (best-effort)
    localStorage.setItem("__my_bus__", JSON.stringify({ ...msg, t: Date.now() }));
  },
  subscribe(fn) {
    const onStorage = (e) => {
      if (e.key !== "__my_bus__" || !e.newValue) return;
      try { fn(JSON.parse(e.newValue)); } catch {}
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }
};

registerCrossTabAdapter(adapter);

// Now invalidate() will publish { kind:"invalidate", matcher: ... } best-effort.
invalidate("session");
```

### **Explanation**

* Built-in broadcast is easy: flip `broadcast: true`.
* A custom adapter is useful when you already have:

  * a WebSocket bus
  * a service worker message channel
  * a shared worker

### **Gotchas + Best Practices**

* **Avoid infinite loops**: the facade already tags adapter messages with `_from` internally when subscribing, but your adapter should not “echo” to itself via the same transport.
* Use **coarse invalidation** events (invalidate keys/tags), not full payload replication, unless you really need it.

---

# **11. Recipe 9 — Bulk Retag + `invalidateMany()` (Cooperative Slicing for Large Datasets)**

### **Scenario**

You have thousands of keys to invalidate or retag after a major state change (e.g., “user switched workspace”).

✅ Confirmed by code:

* `configureScheduler({ mode, sliceMs, maxOpsPerTick })` controls how `invalidateMany()`, `tag()`, and `untag()` yield cooperatively.
* `invalidateMany({ keys, tags, predicate })` yields after `maxOpsPerTick` operations.
* `tag()` / `untag()` operate in time slices (`sliceMs`) and yield between slices.

### **Code**

```js
import {
  configureScheduler,
  invalidateMany,
  tag,
  untag,
} from "./cache.js";

// Keep the UI responsive during huge ops
configureScheduler({
  mode: "idle",      // 'microtask' | 'raf' | 'idle'
  sliceMs: 7,
  maxOpsPerTick: 512,
});

// Invalidate many keys + tags
await invalidateMany({
  keys: Array.from({ length: 5000 }, (_, i) => `product::${i}`),
  tags: ["route", "auth"],
  predicate: (k) => String(k).startsWith("workspace::"),
});

// Retag keys (note: tag() resets TTL due to implementation constraints)
await tag(["a", "b", "c"], ["fresh", "ui"]);
await untag(["a", "b", "c"]);
```

### **Explanation**

* This is your “big red button” toolset for bulk cache maintenance.
* Cooperative yielding prevents long tasks that freeze the main thread.

### **Gotchas + Best Practices**

* **Tagging resets TTL** (implementation note in module): it rewrites entries via `set()`.
* Use `invalidateMany()` for bulk invalidation instead of looping yourself—its yielding is already designed for scale.

---

# **12. Chapter Summary**

In practice, the `cache.js` facade becomes a **shared performance and consistency layer** across your app:

* Prefetch + namespace = **fast navigation** and predictable keys
* Snapshot/hydrate + adapter = **SDSPA/offline resilience**
* Resource wrapper = **SWR status + smooth transitions**
* Invalidation + tags = **correctness under change**
* Cooperative bulk ops = **no UI freezes**
* Optional cross-tab sync = **multi-tab correctness**

---

Reply: “Begin Chapter 8” to continue.
