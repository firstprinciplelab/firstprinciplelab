# **RawNode Reactive — `resource.js` Documentation**

## **CHAPTER 2 — When to Use `resource()` vs When Not To**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What This Chapter Does**

This chapter helps you make a practical architecture decision:

> Should this async data be a **first-class reactive “resource”** (cached, deduped, SWR-aware, observable)…
> or should it just be a plain `fetch()` / one-off async call?

RawNode Reactive’s `resource()` is designed to represent a **keyed, async-backed value** that can be:

* **Read reactively** via signals (`data()`, `status()`, `error()`)
* **Refreshed** with retry/backoff
* **Deduped** (including cross-instance singleflight)
* **Cached** (TTL/SWR/LRU/persistence delegated to `createCache()`)
* **Observed** (events + plugin hooks)

All of the above is confirmed by the module’s public shape and its cache binding design. 

---

# **2. What Problem `resource()` Solves (in One Sentence)**

`resource()` gives you a stable, reactive handle to async data **without refetching unnecessarily**, by combining:

* **Keyed caching** (via `createCache`)
* **Stale-while-revalidate semantics** (via cache + status mapping)
* **Request deduplication** (module-level `SINGLEFLIGHT`)
* **Non-blocking fan-out** (cooperative event queue)

✅ Confirmed in code: it binds to `cache.resource(...)` for storage/SWR/meta, mirrors into stable signals, and uses a module-level map to coalesce inflight requests by key. 

---

# **3. When You *Should* Use `resource()`**

## **3.1 Shared remote data used in multiple places**

Use `resource()` when the **same “thing”** (user profile, settings, feature flags, cart, inbox counts) is read by multiple widgets/views and you want:

* one canonical cached value per key
* predictable refresh behavior
* reactive propagation

`resource()` exposes a stable set of reactive signals + controls (`data`, `status`, `error`, `refresh`, `prefetch`, `mutate`, etc.). 

**Example — “user profile resource” shared across UI:**

```js
import { resource } from "/assets/js/reactive/libs/resource.js";
import { effect } from "/assets/js/reactive/libs/effect-shim.js";

const user = resource(
  async (id, { signal }) => {
    const r = await fetch(`/api/users/${id}`, { signal });
    if (!r.ok) throw new Error("Failed to load user");
    return r.json();
  },
  {
    // Best practice: key function that handles "unset"
    key: (id) => (id == null ? "user:__unset__" : `user:${id}`),
    ttl: 30_000,
    swr: true,
  }
);

// Later (or immediately):
user.load(123);

// Reactive consumption:
effect(() => {
  console.log("status:", user.status());
  console.log("loading:", user.isLoading());
  console.log("data:", user.data());
});
```

✅ Confirmed: `load(...args)` updates `_params`, recomputes the key, rebinds cache handle if key changes, then calls `refresh({ reason: "load" })`. 

---

## **3.2 You want SWR-style UX (show last good data while refreshing)**

This module is intentionally SWR-shaped:

* `data` is explicitly treated as the “last good value” (it is *not* cleared on refresh). 
* When mirroring from cache, it only writes to `data` if the cache handle’s `data()` is not `undefined`. 

That means your UI can keep rendering *something* while background refresh happens.

> Tip
> If your UX wants “blank while loading new params”, `resource()` is usually the wrong abstraction (or you must implement an explicit “clear” policy yourself, e.g. via `mutate(...)` before `load()`).

---

## **3.3 You want to warm caches ahead of navigation (“prefetch”)**

If you need “hover prefetch”, “route prefetch”, or “anticipatory data loading”, `resource()` supports `prefetch()` which warms the underlying cache without changing the visible signals. 

This is exactly the scenario where a resource abstraction is worth it: you can keep UI and networking decoupled, and still converge on one cached value per key.

---

## **3.4 You need optimistic updates (with offline/rollback support delegated to cache)**

If your data can be updated optimistically (like toggles, “like” buttons, cart quantities), `resource().mutate()` delegates to `cache.mutate(...)`. 

And the cache’s mutation layer is explicitly designed to support:

* optimistic writes
* optional server reconciliation
* rollback on error (unless disabled)
* optional offline queue behavior (if enabled in cache) 

So if you need optimistic UI, `resource()` is a strong fit.

---

## **3.5 You want observability hooks for debugging and instrumentation**

There are two observability layers:

1. **Per-resource events** via `on(name, handler)` (internal map of listeners) exposed on the API object. 
2. **Global plugin bus** via `useResourcePlugin(plugin)` for devtools/instrumentation. 

✅ Confirmed: plugin hooks are best-effort and never throw (errors swallowed). 

---

# **4. When You *Should Not* Use `resource()` (Anti-Patterns)**

## **4.1 One-off actions that should not be cached**

Don’t use a `resource()` for:

* “submit form”
* “logout”
* “send message”
* “fire-and-forget webhook”
* analytics beacons

These are not “resources” (stable keyed values). Use direct async calls.

**Example — correct (no resource):**

```js
async function submitForm(payload) {
  const r = await fetch("/api/form", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!r.ok) throw new Error("Submit failed");
  return r.json();
}
```

---

## **4.2 Values that must be isolated per consumer (no dedupe, no shared inflight)**

✅ Confirmed: the module uses a **module-level** `SINGLEFLIGHT` map keyed by `_keyStr` to dedupe inflight requests across resources sharing the same key. 

So if you truly need “each instance must always fetch independently”, `resource()` is the wrong tool.

> Warning
> Because `SINGLEFLIGHT` is module-level, identical `_keyStr` values can dedupe even if you’re using different resource instances (and potentially different caches). If you need strict isolation, use distinct key namespaces.

---

## **4.3 Very short-lived “create and discard” resources (lifecycle/cleanup concerns)**

If your usage pattern is:

* create a resource inside a transient UI instance
* never reuse it
* mount/unmount frequently

…then `resource()` can become a net negative unless you manage lifecycle carefully.

✅ Confirmed: `resource()` creates internal effects to mirror cache signals; those effects are only stopped when rebinding to a new key or when `dispose()` is called. 

> Tip
> Prefer one of these patterns:
>
> * create resources at module/app scope and reuse them
> * or create inside a managed reactive scope (see §5.3)
> * or explicitly call `dispose()` when you’re done

---

## **4.4 You can’t tolerate “stale value while loading new params”**

As covered in §3.2, `data` is last-known-good and is not cleared automatically. 

If correctness requires “no previous data can be shown after params change”, then you probably want:

* a more explicit state machine
* or separate resource keys + explicit clearing policy before switching views

---

# **5. Choosing Between `resource()` vs `createCache().resource()` vs “Just Fetch”**

## **5.1 What `resource()` adds on top of the cache layer**

✅ Confirmed: internally, `resource()` binds to `cache.resource(...)` and mirrors cache signals into stable “public signals”. 

On top of the cache’s SWR resource handle, this wrapper adds:

* **Stable signal identity** for `data/error/status` even when key changes (mirroring avoids “identity churn”). 
* **Naming alignment**: cache `status: "success"` becomes resource `status: "ready"`. 
* **Cross-instance singleflight dedupe** (module-level). 
* **Event fan-out queue** with priority lanes and cooperative slicing. 

---

## **5.2 When to prefer using a shared cache explicitly**

If you create multiple resources and you want them to share:

* persistence namespace
* LRU capacity
* dedupe intervals
* cross-tab behavior (if enabled in cache)
* SSR hydrate/dehydrate strategy

…you should build an app-level cache and pass it into every resource.

✅ Confirmed: `resource()` uses `opts.cache` if provided; otherwise it creates a new cache instance with TTL/SWR/maxSize/schedule/persistKey. 

**Example — shared cache (recommended for apps):**

```js
import { createCache } from "/assets/js/reactive/libs/create-cache.js";
import { resource } from "/assets/js/reactive/libs/resource.js";

const cache = createCache({
  ttl: 60_000,
  swr: 30_000,
  maxSize: 2000,
  persist: true,
  persistKey: "my-app",
});

export const users = resource(fetchUsers, { cache, key: (page) => `users:${page}` });
export const posts = resource(fetchPosts, { cache, key: (page) => `posts:${page}` });
```

---

## **5.3 Lifecycle note: reactive scopes vs manual disposal**

RawNode’s reactivity core supports effect scopes.

✅ Confirmed: `effect(...)` registers its disposer into the current scope when one exists (`CURRENT_SCOPE.effects.add(disposer)`). 

However:

> Warning
> The `resource()` instance itself is not automatically disposed just because a scope ends — it only stops the internal mirroring effects if those effects were registered in that scope. `resource().dispose()` is still the only place that also aborts inflight requests and clears event listeners it tracks. 

In other words:

* scopes can help prevent effect leaks
* `dispose()` is still the “authoritative teardown” for a resource instance

---

## **5.4 Extra-critical caveat: per-resource focus/reconnect listeners may not clean up**

If you enable:

* `revalidateOnFocus`
* `revalidateOnReconnect`

…`resource()` attaches global listeners and *attempts* to register cleanup via `onCleanup(...)`. 

But `onCleanup(fn)` only registers when there is a currently running reactive consumer (`CURRENT`), otherwise it returns early. 

✅ Confirmed consequence:

* if you create many resources with these flags outside a running `effect/computed`, listeners can accumulate.

> Tip
> Prefer cache-level “stale on focus / reconnect” (single global listener on the shared cache) instead of enabling focus/reconnect per-resource. The cache factory already invalidates on focus/online when enabled. 

---

# **6. Decision Matrix**

| Your scenario                         | Recommended approach                                   | Why                                              |
| ------------------------------------- | ------------------------------------------------------ | ------------------------------------------------ |
| One-off POST/submit/logout            | **Direct async call**                                  | Not a stable keyed value; caching is harmful     |
| Same data used in many widgets        | **`resource()` with shared cache**                     | Stable signals + cache + dedupe                  |
| Want SWR UX (stale while refresh)     | **`resource()`**                                       | Keeps last good `data`, refreshes in background  |
| Need optimistic updates               | **`resource().mutate()`**                              | Delegates to cache mutation layer                |
| Need strict independence per instance | **Don’t use `resource()`**                             | Module-level singleflight dedupes by key         |
| Need prefetch warming                 | **`resource().prefetch()`**                            | Warms cache without touching visible signals     |
| Many short-lived instances            | **Use shared/global resources** or **ensure disposal** | Internal effects persist unless disposed         |
| Want focus/online revalidation        | **Prefer cache-level triggers**                        | Cache already invalidates on focus/online        |

---

# **7. Summary (What You Should Remember)**

* `resource()` is best when async data is a **stable keyed value** you want to **reuse, cache, and observe**. 
* It is SWR-shaped: **data is “last good value”** and does not clear automatically. 
* It dedupes inflight requests **across instances** via module-level `SINGLEFLIGHT`. 
* For real apps, prefer a **shared cache instance** passed into all resources. 
* Be cautious with per-resource focus/reconnect listeners; cache-level triggers are usually safer for global behavior. 

---

## Reply: “Begin Chapter 3” to continue.
