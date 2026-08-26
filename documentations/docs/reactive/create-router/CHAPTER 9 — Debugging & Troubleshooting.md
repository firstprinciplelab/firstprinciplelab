# **RawNode Reactive — resources/assets/js/reactive/router/createRouter.js Documentation**

## **CHAPTER 9 — Debugging & Troubleshooting**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Debugging Model: What the Router Actually Does (So You Know Where to Look)**

When a navigation occurs, `createRouter()` runs a fairly consistent pipeline:

1. **Parse URL** → `new URL(...)`
2. **Compute “pathname” used for matching** → `url.pathname + (url.hash || "")` (hash is included)
3. **Resolve route** → `resolve(pathname)`
4. **If no match**:

   * If `serverSpa` is enabled: fetch + morph server HTML (Server-SPA mode)
   * Else: unmount and set an “empty/404 route state” (chain empty), emit `navigate:end`
5. **If match** (Client route mode):

   * Run **global guards** (`beforeEach`, `beforeResolve`) and **per-record guards** (`beforeLeave`, `beforeEnter`) with redirect/cancel handling
   * Emit `navigate:will-leave`, `navigate:will-enter`
   * Run **loaders** (with AbortSignal + cooperative scheduling)
   * Render chain (with optional per-record error boundary)
   * Mount into outlet, commit route state, emit `navigate:commit` then `navigate:end`
6. **Restore scroll** after commit (policy-driven)

If you’re unsure where a bug lives, classify it first:

* **“Resolve bug”** (route doesn’t match, wrong record)
* **“Guard bug”** (navigation canceled/redirected)
* **“Loader bug”** (data never arrives / stale / aborted)
* **“Render/mount bug”** (component error, outlet missing)
* **“Server-SPA bug”** (fetch/morph/afterApply problems)
* **“Scroll bug”** (restoration not happening / wrong position)

---

# **2. Observability Built In: Events, Hooks, and Profiling**

## **2.1 Navigation events (`on/off`)**

`createRouter()` includes a small observer bus with:

* `router.on(eventName, handler)`
* `router.off(eventName, handler)`

Events you can reliably hook:

* `navigate:will-leave` → `{ from }`
* `navigate:will-enter` → `{ to }`
* `navigate:commit` → `{ to, from }`
* `navigate:end` → `{ to, from }` (or `{ to }` in the 404/empty case)

### Minimal “navigation trace” logger

```js
router
  .on("navigate:will-leave", ({ from }) => console.log("[router] will-leave", from?.path))
  .on("navigate:will-enter", ({ to }) => console.log("[router] will-enter", to?.path))
  .on("navigate:commit", ({ to, from }) => console.log("[router] commit", from?.path, "→", to?.path))
  .on("navigate:end", ({ to }) => console.log("[router] end", to?.path));
```

This is the fastest way to determine whether you’re in:

* **Client-route flow** (you’ll see will-leave/will-enter/commit/end)
* **404/empty flow** (you’ll only see `navigate:end` and the route chain will be empty)

## **2.2 Guard error reporting (`onError`)**

Guard execution is centralized in `guards.runGuard()`:

* Returning `false` cancels
* Returning a string redirects
* Returning `{ redirect, replace }` redirects (optionally replace)

If a guard throws, `runGuard()` calls `onError(err, {to, from})` (if set) and returns `{ ok:false, error }`.

Router exposes:

```js
router.onError((err, ctx) => {
  console.error("[router guard error]", err, ctx);
});
```

(That is implemented as `guards.set({ onError: fn })`.)

## **2.3 Profiling / marks you can look for**

The router attempts to create a navigation span:

* `__prof.span("router:navigate", { kind: navKind })`

The history driver adds diagnostic marks:

* `router:navigate:event` with `kind: "popstate"` or `kind: "hashchange"`
* `router:history:pop` (indicates pop/hash source)
* `router:history:write` (push/replace)

And the global helper `navigate()` marks requests too.

**Why this matters:** `createRouter()` always calls its handler with `"popstate"` as `navKind`, even if the browser event was actually `hashchange` (history driver preserves API stability by always passing `"popstate"` to `onChange`). If you need the real event source, look at profiling marks instead.

---

# **3. High-Signal Checks: The 60-Second Debug Checklist**

When “routing is broken,” check these in order:

1. **What does `router.route()` say right now?**

   * If `chain.length === 0`, you’re either unmatched (404/empty) or in Server-SPA mode. (Unmatched explicitly sets `chain: []`.)

2. **Is matching failing because of `#hash`?**

   * Matching uses `url.pathname + url.hash`.
   * Cross-route navigation to `/page#section` can fail to match routes like `/page` because the `#section` is part of the matched string.

3. **Did a guard cancel your navigation (especially on back/forward)?**

   * On `popstate`, cancel causes a “history push back to from.path” to effectively undo the back navigation.

4. **Did a loader abort?**

   * Real navigations abort in-flight work; prefetch must not cancel active navigations.

5. **Is the outlet missing?**

   * Client routing mounts only if the outlet exists.
   * Server-SPA also needs an outlet element; if missing, it can hard reload (if enabled).

---

# **4. Troubleshooting Matrix (Symptom → Cause → Fix)**

| Symptom                                                        | Likely Cause                                                                                                                    | Fix                                                                                                                                                                   |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Blank screen / nothing renders**                             | `outlet` not found, so mount never happens                                                                                      | Ensure `opts.outlet` is a real element or `opts.outletId` exists (default `__app__`).                                                                                 |
| **Route “doesn’t match” only when URL includes `#...`**        | Router matches against `pathname + hash`                                                                                        | Avoid cross-route hash in SPA navigation. Navigate to `/page` first, then set `location.hash`. Or mark the link as `data-no-spa` so the browser handles it.           |
| **Back button “bounces” and won’t leave page**                 | Guard canceled a `popstate`, router pushes state back to the previous path                                                      | In guards, return a redirect instead of `false`, or allow the navigation. If redirecting, consider `{ redirect: "/login", replace: true }` to avoid stacking history. |
| **Guard redirect “works” but adds extra history entries**      | Redirect uses `internalNavigate()`; replace is only used if your guard return includes `replace:true`                           | Return `{ redirect: "/target", replace: true }` from the guard.                                                                                                       |
| **Navigation works, but loaders never rerun**                  | Router can reuse loader data when navigating to the same URL key (path + search) via prefetch reuse and/or internal reuse logic | Change querystring when you need a distinct “URL key”, or don’t rely on “same URL” navigations to refresh.                                                            |
| **Loader requests get canceled unexpectedly**                  | Real navigations abort previous navigation’s `AbortController`                                                                  | In loaders, pass `signal` into `fetch(..., { signal })` and handle abort as a normal outcome.                                                                         |
| **`router.prefetch()` returns `{ ok:true, skipped:true }`**    | Prefetch refuses on poor network unless `force:true`                                                                            | Call `router.prefetch(path, { force: true })`, or accept the skip (it’s intentional).                                                                                 |
| **Server-SPA mode always hard reloads**                        | Server fetch failed or returned non-OK; router falls back to `location.href = url.href` when enabled                            | Check network, headers, and that the server responds OK to `?__raw_spa_mode=1` (or your configured param).                                                            |
| **Server-SPA mode morphing fails / content disappears**        | Morph adapter couldn’t load or morph threw; router logs warnings and falls back to `replaceChildren(...)`                       | Ensure `../libs/dom.js` and `../libs/liveDomAdapter.js` are present/compatible, or rely on replaceChildren fallback and investigate adapter errors.                   |
| **Scripts don’t run after Server-SPA nav**                     | Server-SPA strips all `<script>` tags from the fetched template                                                                 | Move necessary JS into your main bundle, or reinitialize in `serverSpa.afterApply(...)`.                                                                              |
| **CSS/head tags don’t update as expected**                     | Head updates rely on a `<template id="__RAWPRESS_SPA_HEAD__">` and moves link/style from it into `<head>`                       | Ensure server returns the head template in Server-SPA responses.                                                                                                      |
| **No client route rendering, but Server-SPA also not running** | `serverSpa` not enabled and route didn’t resolve, so router sets empty route state and unmounts                                 | Enable `serverSpa` or add a matching client route.                                                                                                                    |

---

# **5. Debug Recipes You’ll Actually Use**

## **5.1 Catch loader/component failures during navigation**

`router.navigate()` returns a Promise (because it returns `apply(...)`). If a loader throws (uncaught) or a component throws without an `error` boundary, navigation can reject.

```js
try {
  await router.navigate("/somewhere");
} catch (err) {
  console.error("Navigation failed:", err);
  // Optionally: show an error UI or hard reload
}
```

Also consider adding per-route `error` components: the renderer will use `rec.error` as a boundary if a component throws.

## **5.2 Debug guard logic (redirect vs cancel vs error)**

Remember the guard contract:

* `return false` → cancel
* `return "/login"` → redirect
* `return { redirect: "/login", replace: true }` → redirect + replace

When a cancel happens on back/forward, router actively “undoes” it via `history.pushState(..., from.path)`—so it will look like the browser back button “did nothing.” That’s expected behavior.

## **5.3 Instrument Server-SPA rehydration with `afterApply`**

If you use Server-SPA, `afterApply` is the right place to:

* re-bind controllers
* re-hydrate SSR bindings
* re-run page-level JS that would normally run on full load

```js
const router = createRouter(routes, {
  serverSpa: {
    afterApply: async ({ to, from, url, navKind, outlet, state }) => {
      console.log("[serverSpa.afterApply]", { from: from?.path, to: to?.path, navKind, url: String(url) });
      // reinitialize page code here
    },
  },
});
```

If that hook throws, router logs `"[RawNode Router] serverSpa.afterApply error:"`.

---

# **6. Inspecting Runtime State Without Guesswork**

## **6.1 `router.route()` is your ground truth**

`router.route` is the internal signal holding the full route state.

Key fields you’ll inspect most often:

* `path` (includes hash if present)
* `params`
* `query`
* `chain` (empty means unmatched/server-mode)
* `data` (parallel to chain)
* `state` (history state object)

A quick console helper:

```js
const r = router.route();
console.log({
  path: r?.path,
  params: r?.params,
  query: r?.query,
  chain: (r?.chain || []).map(x => x.fullPath),
  data: r?.data,
});
```

## **6.2 Global snapshot (useful for SSR/hydration + debugging)**

The module maintains “safe globals”:

* `_CURRENT_ROUTE`, `_CURRENT_PARAMS`, `_CURRENT_QUERY`

They are updated on success and also on 404/empty state, and exposed as:

* `getRouterSnapshot()`
* `restoreRouterState(snapshot)`

This is handy if you want a lightweight way to inspect what the router thinks is current, even outside component context.

---

# **7. Common Gotchas Specific to This Implementation**

## **7.1 Hash is part of the matched path**

This is the single highest-impact “why doesn’t it match?” gotcha:

* `pathname = url.pathname + (url.hash || "")`

If you must support `/page#section` as a *cross-route* navigation, you typically want to:

1. navigate to `/page`
2. then set `location.hash = "#section"`

Also note: Server-SPA link capture navigates with `u.pathname + u.search + u.hash` as well.

## **7.2 Prefetch skipping is intentional on poor network**

Prefetch treats `navigator.connection.saveData`, `effectiveType === "2g" | "slow-2g"` as “poor network” and returns `{ ok:true, skipped:true }` unless `force:true`.

## **7.3 Abort behavior differs between navigation vs prefetch**

* Real navigation aborts prior in-flight work.
* Prefetch passes an external controller and must *not* cancel navigations.

If you see data “randomly missing,” confirm whether your loader is honoring the abort signal.

---

# **8. What to Look for in the Console (Server-SPA mode)**

These messages are strong indicators of what broke:

* Adapter couldn’t load: `"[RawNode Router] serverSpa: failed to load dom/liveDomAdapter"`
* Morph failed: `"[RawNode Router] serverSpa: morph failed, falling back to replaceChildren"`
* afterApply hook threw: `"[RawNode Router] serverSpa.afterApply error:"`

---

# **9. Chapter Summary**

If you only remember a few things:

* **Attach event listeners** (`navigate:*`) and you’ll instantly see *where* the pipeline stops.
* **Hash is part of matching**; cross-route `#...` is a common mismatch source.
* **Back button bounce** usually means “guard canceled popstate and router restored the old URL”.
* **Prefetch skip** is intentional on poor network unless forced.
* **Server-SPA issues** are typically: fetch/response, outlet resolution, or morph adapter availability.

---

✅ Reply: **“Begin Chapter 10”** to continue.
