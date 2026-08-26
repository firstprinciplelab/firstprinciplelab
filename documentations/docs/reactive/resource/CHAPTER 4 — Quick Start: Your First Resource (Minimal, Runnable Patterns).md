# **RawNode Reactive — `resources/assets/js/reactive/libs/resource.js` Documentation**

## **CHAPTER 4 — Quick Start: Your First Resource (Minimal, Runnable Patterns)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What You’ll Build in This Chapter**

By the end of this chapter you’ll have a working **SWR-style “resource”** that:

* fetches data via your `fetcher(params, { signal, ctx })`
* exposes reactive read access via signals:

  * `data()`, `error()`, `status()`, `isLoading()`, `isStale()`, `updatedAt()`
* supports imperative lifecycle controls:

  * `refresh()`, `prefetch()`, `cancel()`, `mutate()`, `dispose()`
* optionally supports Suspense-style consumption via `get()` *(throw promise / throw error)*

✅ Confirmed: everything below is derived from the exported behavior in `resource.js` (no invented APIs).

---

# **2. Minimal “Hello Resource” (Browser ESM, Copy/Paste Runnable)**

This is the smallest useful setup: create a resource, call `refresh()`, and bind UI updates via `effect()` from `effect-shim.js`.

> Note
> `resource()` returns **signals** (functions) for `data`, `status`, etc. You read them by **calling them**: `res.data()`.

### **2.1 Example: Fetch JSON and Render to the Page**

```html
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>RawNode Resource Quick Start</title>
    <style>
      pre { padding: 12px; border: 1px solid #ddd; border-radius: 8px; }
      .row { display: flex; gap: 12px; align-items: center; margin-bottom: 12px; }
      .pill { padding: 2px 8px; border: 1px solid #ddd; border-radius: 999px; }
    </style>
  </head>
  <body>
    <div class="row">
      <button id="refresh">Refresh</button>
      <span class="pill">status: <b id="status">idle</b></span>
      <span class="pill">loading: <b id="loading">false</b></span>
      <span class="pill">stale: <b id="stale">false</b></span>
    </div>

    <pre id="out">(no data yet)</pre>

    <script type="module">
      import { resource } from "/resources/assets/js/reactive/libs/resource.js";
      import { effect } from "/resources/assets/js/reactive/libs/effect-shim.js";

      const posts = resource(
        async (_params, { signal }) => {
          const res = await fetch("/api/posts", { signal });

          if (!res.ok) {
            throw new Error("Failed to fetch /api/posts: " + res.status);
          }

          return res.json();
        },
        {
          key: "posts",     // stable cache key
          ttl: 30_000,      // data is "fresh" for 30s
          swr: true         // stale window = ttl (30s) after it expires
        }
      );

      // Kick off the first load.
      posts.refresh().catch((err) => {
        console.warn("Initial load failed:", err);
      });

      // Reactive UI binding.
      effect(() => {
        document.querySelector("#status").textContent = posts.status();
        document.querySelector("#loading").textContent = String(posts.isLoading());
        document.querySelector("#stale").textContent = String(posts.isStale());

        const v = posts.data();
        document.querySelector("#out").textContent =
          v === undefined ? "(no data yet)" : JSON.stringify(v, null, 2);
      });

      // Manual refresh.
      document.querySelector("#refresh").addEventListener("click", () => {
        posts.refresh({ reason: "button" }).catch((err) => {
          console.warn("Refresh failed:", err);
        });
      });
    </script>
  </body>
</html>
```

### **2.2 Expected Behavior (What You Should See)**

* On page load:

  * `status()` transitions to `"loading"` (first request) and then `"ready"` on success.
* On refresh button:

  * `status()` transitions to `"refreshing"` (because there is already data) and then `"ready"`.
* If the fetch throws/rejects:

  * `status()` becomes `"error"`
  * `error()` becomes the thrown error object

> Tip
> Prefer reading `isLoading()` for “show spinner” logic, and `isStale()` for “show outdated badge” logic.
> In this module, **staleness is primarily a flag** (and an event), not a separate `status` state.

---

# **3. Minimal Parameterized Resource (Using `load(...)`)**

Use `load(...args)` when your resource is driven by runtime parameters (route params, selected IDs, filters, etc.).

✅ Confirmed: `load(...args)` stores `_params`, recomputes the key via `opts.key(...)`, rebinds the resource to the new key if needed, and then calls `refresh({ reason: "load" })`.

### **3.1 Example: Cache Each User by ID**

```js
import { resource } from "/resources/assets/js/reactive/libs/resource.js";
import { effect } from "/resources/assets/js/reactive/libs/effect-shim.js";

const user = resource(
  async (userId, { signal }) => {
    const res = await fetch(`/api/users/${userId}`, { signal });
    if (!res.ok) throw new Error("User fetch failed: " + res.status);
    return res.json();
  },
  {
    // Key function receives the same args you pass to load(...)
    key: (userId) => `user:${userId}`,
    ttl: 10_000,
    swr: true
  }
);

// Load user 42 (sets params AND sets cache key user:42)
user.load(42).catch(console.warn);

effect(() => {
  console.log("status:", user.status());
  console.log("data:", user.data());
});
```

### **3.2 Switching IDs**

```js
await user.load(42);
await user.load(99); // rebinds to key "user:99", cancels previous handle if supported
```

> Warning
> `load()` is the only API in this module that updates both:
>
> * the **request params** (`_params`)
> * the **cache key** (`_keyStr`)
>
> Calling `refresh()` alone does **not** change the key.

---

# **4. Sharing a Cache Across Many Resources (Recommended App Pattern)**

By default, `resource()` will create its own internal cache instance if you don’t provide one. For real apps, you often want **one shared cache** so that:

* multiple resources share storage
* you can `serialize()` / `hydrate()` from the cache directly
* you can configure persistence once
* you can inspect cache stats/policy centrally

✅ Confirmed: you can pass `opts.cache` to `resource()`.

### **4.1 Example: One App Cache + Multiple Resources**

```js
import { createCache } from "/resources/assets/js/reactive/libs/create-cache.js";
import { resource } from "/resources/assets/js/reactive/libs/resource.js";

const cache = createCache({
  ttl: 30_000,
  swr: 30_000,
  maxSize: 1000,
  persist: true,
  persistKey: "my-app-cache"
});

const posts = resource(
  (_p, { signal }) => fetch("/api/posts", { signal }).then(r => r.json()),
  { cache, key: "posts", ttl: 30_000, swr: true }
);

const profile = resource(
  (_p, { signal }) => fetch("/api/me", { signal }).then(r => r.json()),
  { cache, key: "me", ttl: 5_000, swr: true }
);
```

> Note
> The resource instance does **not** expose its internal cache reference directly.
> If you care about SSR/hydration snapshots, keep your own `cache` variable like above.

---

# **5. Minimal Prefetch vs Refresh (What’s the Practical Difference?)**

Both `prefetch()` and `refresh()` fetch data, but they differ in **visible lifecycle state**.

✅ Confirmed from code:

* `refresh()` sets `status` to `"loading"` or `"refreshing"` and updates `updatedAt` on success.
* `prefetch()` delegates to `cache.prefetch()` and intentionally avoids the “loading/refreshing” status transitions.

### **5.1 Example: Prefetch Before Navigation**

```js
// Warm cache. Does not force "loading" / "refreshing" state transitions.
await posts.prefetch({ reason: "hover" });

// Later (e.g., on click), do a real refresh for correctness / UI state:
await posts.refresh({ reason: "navigate" });
```

> Gotcha
> Prefetching may populate `data()` via the cache pipeline, but `status()` may remain `"idle"` if you never called `refresh()` yet.
> This is by design: prefetch is a “warm the cache” primitive.

---

# **6. Minimal Cancellation (Avoid Late Writes After Navigation)**

✅ Confirmed: `cancel(reason)` aborts the current AbortController (if any), and emits a `"cancel"` event.

```js
const res = resource(fetcher, { key: "x" });

// start request
res.refresh().catch(() => {});

// cancel it (e.g., route changed)
res.cancel("route-change");
```

> Note
> Cancellation is “best effort”:
>
> * If `AbortController` exists, the underlying fetch can abort.
> * Your fetcher must actually pass `signal` to the network API for real cancellation.

---

# **7. Minimal Retry (One Line, No Framework Needed)**

✅ Confirmed: `refresh({ retry })` merges defaults with `opts.retry` and retries up to `attempts`.

```js
await posts.refresh({
  reason: "manual",
  retry: {
    attempts: 3,
    backoff: "exponential",   // "fixed" | "jitter" | "exponential"
    baseDelayMs: 250,
    maxDelayMs: 2000
  }
});
```

> Tip
> Use retry for flaky endpoints, not for validation errors (4xx). Your `fetcher` should throw intentionally for errors you do *not* want retried.

---

# **8. Minimal “Suspense-Style” Read with `get()`**

✅ Confirmed behavior:

* If `opts.suspense === true` and the resource is still loading / has no data:

  * `get()` throws the Promise returned by `refresh({ reason: "suspense" })`
* If `status() === "error"` and `error()` exists:

  * `get()` throws the error
* Otherwise:

  * `get()` returns `data()`

### **8.1 Example: Manual Suspense Boundary (Plain JS)**

```js
import { resource } from "/resources/assets/js/reactive/libs/resource.js";

const posts = resource(fetchPosts, { key: "posts", suspense: true });

function render() {
  try {
    const data = posts.get();
    console.log("render posts:", data);
  } catch (thrown) {
    // Promise = still loading
    if (thrown && typeof thrown.then === "function") {
      thrown.then(render).catch((e) => {
        console.warn("Load failed:", e);
        render();
      });
      console.log("render fallback (loading...)");
      return;
    }

    // Error = failed
    console.error("render error boundary:", thrown);
    return;
  }
}

render();
```

> Warning
> Suspense-style throwing only makes sense if you have a boundary system (manual like above, or framework-managed).
> If you don’t, prefer checking `isLoading()` / `status()` / `error()` instead.

---

# **9. Summary (Quick Start Rules of Thumb)**

* Use `resource(fetcher, { key })` for a stable, cache-backed data source.
* Call `refresh()` for “real” lifecycle transitions (`loading → ready`, `refreshing → ready`).
* Use `load(...)` when the resource’s **params and key** should change together.
* Prefer a **shared cache** for apps; keep a reference to it for SSR/hydration.
* Use `cancel()` on navigation to avoid late-arriving results.
* Enable `suspense: true` only when you have a boundary pattern.

---

Reply: **“Begin Chapter 5”** to continue.
