# **RawNode Reactive — createRouter.js Documentation**

## **CHAPTER 14 — Production Readiness, Diagnostics & Edge Cases**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What “production-ready” means for this router**

This router is designed to run in two distinct “page delivery” modes:

1. **Client-route mode** (a route *matches* → run loaders → render components → mount into an outlet).
2. **Server SPA mode** (no route match *or* forced → fetch HTML partial → strip scripts → morph/replace outlet).  

Going to production is mostly about:

* Picking the right **history mode + base path** handling,
* Hardening **server SPA link capture** so you don’t break normal navigation,
* Making **loader performance** predictable (scheduling + caching),
* Setting up **observability** (events + profiling marks),
* Knowing the “gotchas” that only show up in real traffic.  

---

# **2. Production configuration template**

## **2.1 Baseline “safe defaults” config**

```js
import { createRouter } from "./router/createRouter.js";

const router = createRouter(routes, {
  // History / URLs
  mode: "history",          // "history" | "hash"
  hashFallback: true,       // fallback to hash if needed

  // IMPORTANT: "base" is used for matching, NOT automatically prefixed onto navigate()/prefetch() writes.
  base: "",                 // e.g. "/app" if mounted under a subpath

  // Outlet
  outletId: "__app__",      // defaults to "__app__" if omitted

  // Loader scheduling
  schedule: "microtask",    // "microtask" | "raf" | "idle"
  budgetMs: 7,              // used for requestIdleCallback timeout clamping

  // Scroll restoration
  scrollRestoration: "auto", // "auto" | "manual" | (to, from, meta) => void

  // Optional: server-driven SPA integration (RawPress View)
  serverSpa: {
    enabled: true,
    // These defaults match the router's internal defaults:
    header: "X-RawPress-SPA",
    queryParam: "__raw_spa_mode",
    stateId: "__RAWNODE_STATE__",

    fetchOnStart: false,       // if false: initial load will NOT fetch/morph in serverSpa mode
    captureLinks: true,        // click interception (installed on start())
    fallbackHardReload: true,  // hard reload on fetch failures / missing outlet

    // Optional knobs:
    // outlet: "#__app__" OR element,
    // extract: "#__app__" (selector in fetched HTML to pull children from)
    // driveRoot: document OR selector,
    // afterApply: async ({ outlet, ctx, state, to, from, url, pathname, query, navKind }) => {}
  },
});

// Guard error hook (captures errors thrown in guards/hook functions)
router.onError((err, info) => {
  console.error("Router guard error:", err, info);
});

router.start();
```

Key facts this template matches:

* `schedule` defaults to `"microtask"` and `budgetMs` defaults to `7` if omitted. 
* The outlet is `opts.outlet` **or** `document.getElementById(opts.outletId || "__app__")`. If it can’t find an outlet in server SPA mode, it may hard-reload.  
* Server SPA defaults: header `"X-RawPress-SPA"`, query param `"__raw_spa_mode"`, state id `"__RAWNODE_STATE__"`, captureLinks `true`, fallbackHardReload `true`. 

---

## **2.2 “Base path” deployment warning (subdirectory apps)**

The router **does** use `base` while *resolving/matching* routes (it strips the base prefix before attempting `matchOne`). However, `navigate(path)` and `prefetch(path)` ultimately write the URL you provide—**they do not automatically prefix `base`**.  

Practical implication:

* If your app lives at `/app`, calling `router.navigate("/settings")` will navigate to `/settings` (outside the subdir).
* In that deployment, pass full paths: `router.navigate("/app/settings")`.

A small helper you can keep in your app:

```js
const withBase = (base, path) => {
  if (!base) return path;
  if (path.startsWith(base + "/") || path === base) return path;
  if (!path.startsWith("/")) return base + "/" + path;
  return base + path;
};

// usage:
router.navigate(withBase("/app", "/settings"));
router.prefetch(withBase("/app", "/settings"));
```

This matches how `base` is applied in the router’s resolver/prefetch resolver, and the fact that history writes don’t show base-prefixing behavior.  

---

# **3. Server SPA mode in production**

Server SPA mode (“RawPress View integration”) is the router’s **HTML-fetch + morph** fallback path. It is entered when:

* No client route matches **and** `serverSpa.enabled !== false`, or
* You explicitly force it via `router.navigate(url, { forceServerSpa: true })`. 

## **3.1 How link capture behaves (what will and won’t be intercepted)**

If server SPA is enabled and `captureLinks !== false`, `router.start()` installs a click handler (on `serverSpa.driveRoot` or `document`). That handler ignores clicks that look like “normal browser navigation” or “special links”, including:

* Non-left clicks, modified clicks (meta/ctrl/shift/alt),
* `<a download>`,
* `target` not `"_self"`,
* `data-no-spa` or `data-no-reactive` on the link,
* External origins,
* `mailto:`, `tel:`, `javascript:` schemes,
* `/wp-admin` and `/wp-login` (explicit WordPress safety exclusions),
* Same-page hash-only navigation (lets the browser handle anchor scrolling). 

Everything else (same-origin normal links) is intercepted → `internalNavigate()` → router navigation.  

**Production tip:** use `data-no-spa` on links that must perform full page loads (file downloads, admin pages, special redirects).

---

## **3.2 Fetch contract and failure mode**

When server SPA is applied, the router fetches the same URL **but only adds the SPA query param to the request**, not the browser URL:

* `req.searchParams.set(serverSpaQueryParam, "1")`
* sends headers:

  * `[serverSpaHeader]: "1"`
  * `"X-Requested-With": "XMLHttpRequest"`
  * `Accept: "text/html"`
* uses `credentials: "same-origin"`. 

If the fetch throws or the response is not OK:

* and `fallbackHardReload !== false` (default), the router hard navigates: `location.href = url.href`. 

This is a good production default: it guarantees the user can still navigate even if the partial endpoint is down.

---

## **3.3 DOM application: head update, state merge, script stripping, morph**

After receiving HTML:

1. Parses it into a `<template>`.
2. Updates `<head>` **only** through a dedicated `<template id="__RAWPRESS_SPA_HEAD__">` block:

   * removes previously injected head nodes `[data-rawpress-spa-head]`
   * updates `<title>` if present
   * moves `link` and `style` nodes into the real document head and tags them with `data-rawpress-spa-head="1"`. 
3. Reads JSON state from an element `#${serverSpaStateId}` (default `#__RAWNODE_STATE__`) and merges:

   * `state.ctx` → `globalThis.__RAW_STATE__`
   * entire payload → `globalThis.__RAWNODE_STATE__`.  
4. Strips all `<script>` elements from the fetched fragment before inserting into the page.  
5. Morph strategy:

   * tries to load a Live DOM adapter dynamically (`../libs/dom.js`, `../libs/liveDomAdapter.js`) and call `adapter.morph(...)`,
   * otherwise falls back to `outletEl.replaceChildren(...)`.  

**Security note (practical):** scripts are removed, but you should still treat fetched markup as trusted same-origin HTML—don’t serve untrusted user HTML into the outlet unless you’re already sanitizing server-side.

---

## **3.4 The “fetchOnStart” edge case**

If `serverSpa.fetchOnStart` is **false** (default), then on the initial navigation (`navKind === "start"`) server SPA does **not** fetch or morph. It only commits route state and returns. In that early-return path, it also does not run guards or `afterEach` for server SPA, and it does not call `serverSpa.afterApply`. 

If you need DOM rehydration on the initial page load in server SPA contexts, you must do it from your bootstrap code (or enable `fetchOnStart: true` if that matches your system).

---

# **4. Prefetch + loader scheduling in real-world traffic**

## **4.1 What `router.prefetch()` actually does**

`router.prefetch(path, opt)` runs loader work ahead of time and caches results keyed by:

* `key = url.pathname + url.search` (hash excluded). 

It will skip prefetch on poor connections unless `opt.force === true`:

* detects `navigator.connection.saveData`
* detects `effectiveType` `"2g"` or `"slow-2g"`. 

Default cache TTL is `30_000` ms unless overridden by `opt.ttl`. 

---

## **4.2 How navigations reuse prefetched loader data**

During a real navigation, the router builds `urlKey = url.pathname + url.search`, and will reuse prefetched data if:

* the prefetched entry is still fresh, and
* the target chain is the same (`sameChain(chain, entry.chain)`).  

This is why it’s valuable (in production) to keep your route chains stable: if the chain changes due to different matching, reuse won’t happen even if the URL is identical.

---

## **4.3 Scheduling knobs that matter under load**

Between loader steps, the router can yield using `scheduleSlice(mode, budgetMs, fn)`:

* `"raf"` → `requestAnimationFrame`
* `"idle"` → `requestIdleCallback` with timeout clamped to `[4..50]` ms
* otherwise → microtask (`Promise.resolve().then(fn)`). 

Practical guidance:

* If your loaders are *small* but frequent, `"microtask"` is fine.
* If loaders may do heavy work (parsing, large JSON transforms), consider `"idle"` so rendering stays responsive.

---

# **5. Scroll restoration behavior (and how to take control)**

## **5.1 What “auto” scroll restoration does here**

When `scrollRestoration` is `"auto"` (default), the router:

1. **Before** navigation work, stores current scroll position under `from.state.__rnr_key` (if present). 
2. After commit:

   * If there’s a hash (like `#section`), it scrolls that element into view.
   * Else if `navKind === "popstate"`, it tries to restore a stored position.
   * Else it scrolls to top. 

The scroll key is `__rnr_key`, written into `history.state` by the history driver (`newKey()` generated if missing). 

## **5.2 Edge case: key propagation and popstate restoration**

Two implementation details can affect “perfect back/forward restoration”:

* `internalNavigate()` copies the current `history.state.__rnr_key` into the next write (instead of forcing a new key). 
* The popstate branch in restore logic restores based on the “from” key it’s tracking in that call. 

If you need strict, browser-like scroll behavior, the router supports replacing the policy:

* `scrollRestoration: "manual"` (you do it yourself), or
* `scrollRestoration: (to, from, { kind }) => { ... }`. 

## **5.3 A practical “manual” pattern**

```js
const scrollMap = new Map(); // key -> {x,y}

const router = createRouter(routes, {
  scrollRestoration(to, from, { kind }) {
    // restore AFTER commit
    const toKey = to?.state?.__rnr_key;
    if (kind === "popstate" && toKey && scrollMap.has(toKey)) {
      const { x, y } = scrollMap.get(toKey);
      window.scrollTo(x, y);
      return;
    }

    // anchor links still matter
    const hash = (to?.path || "").split("#")[1];
    if (hash) {
      const el = document.getElementById(hash);
      if (el) el.scrollIntoView();
      return;
    }

    window.scrollTo(0, 0);
  },
});

// capture “leaving” scroll early
router.on("navigate:will-leave", ({ from }) => {
  const k = from?.state?.__rnr_key;
  if (!k) return;
  scrollMap.set(k, { x: window.scrollX, y: window.scrollY });
});

router.start();
```

This uses only public surfaces: the navigation event bus + the `scrollRestoration` hook.  

---

# **6. Observability and debugging**

## **6.1 Router event bus (safe to use in production)**

The router exposes:

* `router.on(eventName, fn)`
* `router.off(eventName, fn)`

Events emitted by the router include:

* `"navigate:will-leave"` with `{ from }`
* `"navigate:will-enter"` with `{ to }`
* `"navigate:commit"` with `{ to, from }`
* `"navigate:end"` with `{ to, from }`  

Errors in event listeners are caught and do not break navigation (the router wraps listeners in `try/catch`). 

**Example: a lightweight navigation logger**

```js
router.on("navigate:commit", ({ to, from }) => {
  console.log("[nav]", from?.path, "→", to?.path, { serverSpa: to?.chain?.length === 0 });
});
router.on("navigate:end", ({ to }) => {
  console.log("[nav:end]", to?.path);
});
```

---

## **6.2 Profiling marks/spans already wired in**

The router and history driver emit profiling marks/spans when the profiler module supports them:

* `__prof.span("router:navigate", { kind })` around each navigation. 
* History marks: `"router:navigate:event"`, `"router:history:pop"`, `"router:navigate:public"`, `"router:preload"`, etc. 
* Prefetch span: `"router:prefetch"`. 

Profiling is gated behind `startProfiling(opts)` (it’s effectively no-op unless enabled). 

---

## **6.3 Error handling boundaries (what is caught vs what will reject navigation)**

Captured (can be routed to `router.onError(fn)`):

* Exceptions inside guard functions passed through `guards.runGuard(...)`. 

Not automatically captured:

* Loader exceptions (`rec.load`) will reject the navigation promise (because loader execution isn’t wrapped in `try/catch` at the router level). 
* Component render exceptions *can* be handled per-record using `rec.error` (error component), otherwise the error is rethrown. 

Production recommendation:

* Use `rec.error` on routes that render complex components.
* Ensure loaders either do not throw, or throw errors you handle in your calling code (or wrap loaders).

---

# **7. Safe teardown and lifecycle**

## **7.1 What `router.destroy()` cleans up**

`destroy()` will:

* remove the server SPA drive click listener (if installed),
* abort any in-flight navigation abort controller,
* unmount the current mounted route view (if mounted). 

## **7.2 What it does *not* remove**

The history driver installs `hashchange` or `popstate` listeners at `createHistory(...)` time, and there is no corresponding “remove listeners” API shown in the driver. This usually doesn’t matter in a normal app lifetime, but can matter in:

* hot module reload dev setups,
* embedding multiple routers over time. 

If you’re in that situation, treat the router as a singleton in the page lifecycle.

---

# **8. Final production checklist**

* ✅ Confirm your outlet exists (`#__app__` by default), for both client routes and server SPA morphs. 
* ✅ If deploying under a subpath, ensure you pass base-prefixed paths to `navigate()`/`prefetch()` (or add a helper). 
* ✅ If enabling server SPA link capture, add `data-no-spa` to “must-be-native” links and verify WP admin/login exclusions match your needs. 
* ✅ Decide whether you want server SPA `fetchOnStart` (default is off—no initial fetch/morph). 
* ✅ Tune `schedule` (`microtask` vs `idle`) if loaders can block. 
* ✅ If scroll restoration must be exact, replace `"auto"` with a custom function and manage state yourself. 
* ✅ Wire up observability: router events + optional profiling marks/spans.  

---

✅ **Reply: “Begin Chapter 15”** to continue.
