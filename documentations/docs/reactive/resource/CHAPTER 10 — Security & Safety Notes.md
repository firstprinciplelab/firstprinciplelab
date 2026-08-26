# **RawNode Reactive — `resource.js` Documentation**

## **CHAPTER 10 — Security & Safety Notes**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What This Chapter Covers (and What It Doesn’t)**

`resource.js` is primarily a **data orchestration + caching** module:

* It runs your `fetcher(params, { signal, ctx })`.
* It stores results in a shared cache (`create-cache.js`), optionally persisted.
* It exposes reactive signals (`data`, `error`, `status`) and control methods (`refresh`, `mutate`, `prefetch`, etc.).
* It broadcasts lifecycle events to **resource-local listeners** (`on(...)`) and to **global plugins** (`useResourcePlugin(...)`).

**It does not:**

* Sanitize or validate server responses.
* Perform DOM updates or HTML injection.
* Enforce authentication, CSRF, CORS, or any transport-level security.

So the security posture of a `resource()` is largely determined by:

1. Your **fetcher** (what it requests, how it authenticates, how it handles aborts),
2. Your **key strategy** (collision-free, non-sensitive),
3. Whether you enable **persistence** and how you **hydrate**,
4. What you do with **events/errors** (logging and plugins).

---

# **2. Key Safety (Correctness + Privacy)**

## **2.1 Key collisions can become data leaks (within your app)** ✅ Confirmed

The module uses a **cache key string** (`_keyStr`) to:

* Deduplicate in-flight requests across all resources (module-level `SINGLEFLIGHT`).
* Read/write values into the shared cache.
* Decide which resource instance sees which data.

If two “different” logical resources share the same key, they can:

* **Coalesce requests** unexpectedly (dedupe),
* **Overwrite each other’s cached data**,
* Make one part of the UI show data meant for another.

> Warning
> Key collisions don’t leak across users/origins by themselves, but they *can* cause “wrong user / wrong record” bugs inside a single app session—especially with persistence enabled.

## **2.2 Default keying may encode sensitive params** ✅ Confirmed

If you don’t provide `opts.key`, the resource generates a key by **stable-stringifying the arguments** you pass to `load(...)`.

That’s convenient, but it also means:

* Passing a large params object can produce a **huge key**.
* Passing secrets (tokens, emails, session identifiers) can put those values into:

  * the cache key string,
  * `SINGLEFLIGHT` keys,
  * logs/plugins if you record keys.

### Safe pattern: explicitly define a stable, minimal key

```js
import { resource } from "/reactive/libs/resource.js";
import { signal } from "/reactive/libs/effect-shim.js";

const userId = signal(42);

const userRes = resource(
  async (id, { signal }) => {
    const r = await fetch(`/api/users/${id}`, { signal, credentials: "same-origin" });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  },
  {
    // ✅ stable, minimal, collision-resistant (for your domain)
    key: () => `user:${userId()}`,
  }
);

// fetch + cache under "user:42"
await userRes.load(userId());
```

### Unsafe pattern: key ignores params (collision)

```js
const userRes = resource(fetchUser, { key: "user" }); // ❌ every user shares same cache slot
await userRes.load(1);
await userRes.load(2); // overwrites same key; other parts of UI may see the wrong user
```

> Tip
> If your resource is param-driven, your key must be param-driven too—either by `opts.key(...args)` **or** by reading reactive inputs inside `opts.key()`.

---

# **3. Persistence Safety (localStorage/IndexedDB)**

## **3.1 Persistence makes cached data readable to any JS running on your origin** ✅ Confirmed (by design)

When `opts.persist` is truthy and you’re using the default cache, `resource()` creates a cache with `persist: true`.

That means cached values may end up in browser storage (implementation delegated to the cache layer).

> Warning
> Browser persistence is **not encryption**. If an attacker achieves XSS on your origin, they can usually read localStorage/IndexedDB and exfiltrate cached values.

### Recommended rule

* **Never persist secrets** (tokens, session material, private user payloads).
* Prefer persisting **non-sensitive**, “public-ish” data (feature flags, catalog lists, static reference data).

## **3.2 `persist.driver` is not enforced by `resource()`** ✅ Confirmed

`ResourceOptions.persist` is documented as:

* `boolean | { driver?: 'idb'|'localStorage', keyPrefix?: string }`

In the current code, `resource()` only uses:

* `!!opts.persist` (boolean on/off)
* `opts.persist.keyPrefix` → mapped to cache `persistKey`

It does **not** route a driver selection into the cache factory.

So treat `driver` as:

* 🧪 Experimental / optional: **currently ignored by this module**.

### Safer approach: pass an app-level cache explicitly

If you want strict control over persistence, create a cache once and pass it in:

```js
import { createCache } from "/reactive/libs/create-cache.js";
import { resource } from "/reactive/libs/resource.js";

const cache = createCache({
  persist: false,   // ✅ hard off
  broadcast: false, // ✅ reduce cross-tab leakage
  ttl: 60_000,
  swr: 30_000,
});

export const profile = resource(fetchProfile, { cache, key: "profile" });
```

## **3.3 Logout / account switching must clear persisted caches** ✅ Confirmed

If you persist user-specific cached data and the user logs out (or switches accounts), you **must clear** the cache yourself.

Because the `resource()` instance does not expose its internal cache directly, the safest pattern is:

* Create a shared cache in your app,
* Pass it into all resources,
* Clear it on logout.

```js
import { createCache } from "/reactive/libs/create-cache.js";

export const appCache = createCache({ persist: true, persistKey: "myapp-cache" });

// On logout:
appCache.clear("all"); // ✅ remove all cached entries
```

> Note
> `resource().invalidate(...)` exists, but it calls `cache.invalidate(...)` on *its internal cache*. If you used the default cache per-resource, clearing everything globally becomes harder—another reason to use an app-level cache when persistence matters.

---

# **4. SSR / Hydration Safety**

## **4.1 Treat hydration snapshots as a trust boundary** ✅ Confirmed

`rehydrate(cache, snap)` injects `snap.entries` into your cache.

If an attacker can tamper with `snap` (via injection, corrupted HTML, or compromised server output), they can:

* Insert fake values into your cache,
* Influence what your UI renders,
* Potentially trigger XSS **if your UI later renders data unsafely**.

### Hardening guidance

* Only hydrate snapshots generated by your own server.
* Keep snapshots **JSON**, not executable code.
* Escape JSON when embedding into HTML.

**Safer HTML embedding pattern:**

```html
<script type="application/json" id="__RNR_CACHE__">
{"v":1,"entries":[]}
</script>

<script type="module">
  import { createCache } from "/reactive/libs/create-cache.js";
  import { rehydrate } from "/reactive/libs/resource.js";

  const cache = createCache({ persist: false });
  const raw = document.getElementById("__RNR_CACHE__").textContent;
  const snap = JSON.parse(raw);

  rehydrate(cache, snap, { revalidateOnHydrate: true });
</script>
```

> Tip
> If your server renders the JSON string, make sure it escapes `<` as `\u003c` to prevent breaking out of the script tag in edge cases.

## **4.2 `dehydrate(...)` in this module is best-effort (not a true resource snapshot)** ✅ Confirmed

The current `dehydrate(res)` implementation creates a **new cache** and serializes it, which will typically produce an **empty snapshot**.

So for real SSR dehydration:

* ✅ Use `cache.serialize(...)` from the **same cache instance** you passed to your resources.

Example dehydration (server-side or SSR boundary):

```js
// Pseudocode (runs where your cache lives)
const snap = appCache.serialize({
  filter: (key, value /*, meta */) => !String(key).startsWith("secret:")
});
```

Then hydrate in browser with `rehydrate(appCache, snap)`.

---

# **5. Abort, Cancellation, and Race Safety**

## **5.1 Aborts are best-effort—your fetcher must respect `ctx.signal`** ✅ Confirmed

`resource()` uses `AbortController` when available and will abort “superseded” requests when a new refresh begins.

However:

* If your fetcher ignores `signal`, it may still resolve later.
* The module does not check `signal.aborted` before committing results.
* A late response can overwrite newer data (classic race).

### Safe fetcher: pass the signal into `fetch`

```js
const fetchProfile = async (_params, { signal }) => {
  const r = await fetch("/api/profile", { signal, credentials: "same-origin" });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
};
```

> Warning
> If your fetcher triggers side effects (writes, mutations), aborting the request won’t necessarily abort the side effect unless the underlying API supports it.

## **5.2 `abortable` option is currently unused here** ✅ Confirmed

`ResourceOptions.abortable` is declared, but the current implementation always creates an abort controller when available.

So treat `abortable` as:

* 🧪 Experimental / optional: **declared but not enforced** in this file.

---

# **6. Plugins and Events as a Data-Exposure Surface**

## **6.1 Global plugin hooks see keys + event payloads** ✅ Confirmed

`useResourcePlugin(plugin)` registers a plugin object into a module-level set.

Plugins may receive:

* `onResourceCreate({ key })`
* `onRequestStart({ key, reason })`
* `onRequestEnd({ key })`
* `onDispose({ key })`
* `onResourceEvent({ name, payload, key })`

Event payloads can include:

* success value (`{ value }`)
* error object (`{ error }`)
* mutation meta (`{ meta }`)

> Warning
> Treat plugins as **trusted code**. Do not install untrusted plugins in production. Plugins are an easy place to accidentally log sensitive payloads.

## **6.2 Resource-local `on(...)` listeners are async and swallow errors** ✅ Confirmed

Handlers registered via `res.on(name, handler)`:

* run later via the internal scheduler queues,
* are wrapped in `try/catch` (errors are swallowed),
* will not crash the app.

**Security implication:** if you rely on handlers for auditing/alerts, make sure your handler code is robust and has its own reporting.

---

# **7. Cleanup Safety (Dispose + Event Listeners)**

## **7.1 `dispose()` cancels work and clears listeners** ✅ Confirmed

Calling `res.dispose()` will (best-effort):

* Unsubscribe internal cache mirroring effects,
* Cancel the cache resource handle (if supported),
* Abort the in-flight request controller,
* Clear the resource-local event map,
* Emit `dispose` event and plugin hook.

This is safe and recommended when you create short-lived resources.

## **7.2 Focus/online auto-revalidation listeners may not be removed unless created inside a reactive scope** ✅ Confirmed

When you enable:

* `revalidateOnFocus`
* `revalidateOnReconnect`

`resource()` registers DOM event listeners (`visibilitychange`, `focus`, `online`) and attempts to unregister them using `onCleanup(...)`.

However, `onCleanup(...)` only registers cleanup **when called inside an active reactive computation/effect**. If you create resources at “plain top-level” (most common), those listeners may remain for the lifetime of the page.

> Warning
> This is a classic “safety leak”: disposed resources may still trigger refresh attempts on focus/online if listeners were never cleaned up.

### Safe patterns

#### **Pattern A (recommended): rely on cache-level focus/online invalidation**

The underlying cache already supports focus/online staleness triggers (at the cache layer). Prefer that when possible.

#### **Pattern B: create the resource inside an effect and dispose on cleanup**

```js
import { effect } from "/reactive/libs/effect-shim.js";
import { resource } from "/reactive/libs/resource.js";

effect((onCleanup) => {
  const res = resource(fetchProfile, { revalidateOnFocus: true });

  onCleanup(() => {
    res.dispose();
  });
});
```

> Note
> This pattern works because the resource is created while an effect is “current”, allowing `onCleanup(...)` inside `resource()` to attach cleanup to that effect.

---

# **8. Security Hardening Checklist (Production)**

Use this as a quick pre-flight for production apps.

### **Keys**

* ✅ Use a deterministic `opts.key` that uniquely identifies the resource.
* ✅ Keep keys small and non-sensitive (no tokens/emails in key strings).
* ✅ Avoid constant keys for param-driven data.

### **Persistence**

* ✅ Default to `persist: false` unless you have a clear reason.
* ✅ If you persist, clear cache on logout/account changes.
* ✅ Never persist secrets.

### **SSR**

* ✅ Hydrate only trusted snapshots.
* ✅ Embed snapshots as JSON (not executable JS).
* ✅ Prefer `cache.serialize()` / `rehydrate(cache, snap)` over `dehydrate(...)` here.

### **Fetcher**

* ✅ Pass `signal` into `fetch()` (or your client) to prevent races.
* ✅ Avoid side effects in fetchers, or make them idempotent.

### **Plugins & Logging**

* ✅ Treat plugins as trusted.
* ✅ Don’t log full payloads (especially errors that may include sensitive info).

---

# **9. Summary**

`resource.js` is “safe by default” in the sense that it does **not** touch the DOM or interpret HTML—but it *does* create a powerful data pipeline:

* **Keys** control correctness and request coalescing.
* **Persistence** expands your threat surface (browser storage).
* **Hydration** is a trust boundary.
* **Abort/cancel** is only as strong as your fetcher’s respect for `signal`.
* **Plugins/events** can leak sensitive payloads if misused.

If you treat the resource key as an identifier (not a dump of params), keep persistence intentional, and hydrate safely, `resource()` is a production-friendly foundation.

---

Reply: **“Begin Chapter 11”** to continue.
