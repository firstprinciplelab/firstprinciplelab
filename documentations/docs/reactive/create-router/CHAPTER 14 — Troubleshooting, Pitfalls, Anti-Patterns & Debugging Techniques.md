# **RawNode Reactive — createRouter.js Documentation**

## **CHAPTER 14 — Troubleshooting, Pitfalls, Anti-Patterns & Debugging Techniques**

*(Production-Grade, Enterprise-Level Documentation)*

---

RawNode Reactive’s `createRouter()` is designed to be **minimal, predictable, and “DOM-first”**: it matches a route, runs guards, runs loaders, mounts a Node tree into an outlet, and emits lifecycle events. But because it’s also:

* **async** (loaders/components can be async),
* **History API driven** (including hash fallback),
* **capable of server-driven SPA morphing** (`serverSpa`),
* and **built around cooperative scheduling** (`schedule`, `budgetMs`),

…there are a few common ways things can “feel broken” unless you know exactly what the code is doing.

This chapter is a production-focused troubleshooting playbook: **Symptom → Cause → Fix**, plus a set of **confirmed gotchas** and **debug instrumentation patterns** you can copy/paste.



---

# **14.1 How This Router Actually Updates State & UI (Debug Mental Model)**

Understanding what *must* happen during a navigation makes 90% of bugs obvious.

### ✅ Confirmed navigation pipeline (client routes)

When `apply()` runs for a matching client route, the internal flow is:

1. Parse the URL (`pathname` includes `hash`, query parsed separately)
2. `resolve(pathname)` against compiled records
3. Run global guards (`beforeEach`, plus route-level `beforeLeave` / `beforeEnter`, then `beforeResolve`)
4. Emit `"navigate:will-leave"` / `"navigate:will-enter"`
5. Run `load()` for each record in the chain (yielding once per loader)
6. Render the chain (`component` / `layout`, with optional `error` boundary per record)
7. `mount()` into the outlet (unmounting previous mount)
8. Commit route signal + global snapshot
9. Emit `"navigate:commit"` then `"navigate:end"`
10. Restore scroll based on policy



### ✅ Confirmed serverSpa fallback pipeline (when no client route matches)

If no client route matches **and** `serverSpaEnabled` is true:

1. Run global guards (`beforeEach`, `beforeResolve`)
2. Fetch the same URL **with** `__raw_spa_mode=1` (configurable query param) and `X-RawPress-SPA: 1` (configurable header)
3. Parse returned HTML into a `<template>`
4. Optionally apply head updates from `#__RAWPRESS_SPA_HEAD__` template
5. Parse JSON state from `#__RAWNODE_STATE__` element (configurable ID)
6. Strip **all** `<script>` tags from the returned fragment
7. Morph outlet via `liveDomAdapter` if available, else `replaceChildren()`
8. Commit route signal + global snapshot (empty chain/data)
9. Emit `"navigate:commit"` then `"navigate:end"`
10. Restore scroll



> **Note**
> In server-driven mode, the router commits an “empty chain” route state (`chain: []`, `data: []`). That’s intentional: the DOM comes from the server response, not from route components. 

---

# **14.2 Troubleshooting Matrix (Symptom → Cause → Fix)**

Use this as your first stop.

| Symptom                                                       | Likely Cause                                                                                      | Fix                                                                                                                          |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Nothing renders on initial load                               | You didn’t call `router.start()` so no initial `apply()` ran                                      | Call `await router.start()` once at boot                                                                                     |
| Nothing mounts even though `start()` runs                     | Outlet missing: `opts.outlet` is null and `#__app__` (default) doesn’t exist                      | Pass `outlet` or ensure `id="__app__"` exists (or set `outletId`)                                                            |
| `router.route().path` doesn’t include `?query=...`            | By design: `path` is `pathname + hash`, query is separate object                                  | Read `router.route().query` (parsed via `URLSearchParams`)                                                                   |
| Route doesn’t match when URL has `#hash`                      | Matching is performed on `pathname + hash` (not on plain pathname)                                | Define routes that tolerate hashes, or avoid using hash in route-matched URLs; hashes are primarily used for scroll targets  |
| Optional param route `:id?` doesn’t match base path           | The matcher compiles `:param?` in a way that still expects the segment slash                      | Define both `/users` and `/users/:id?`, or ensure your URLs include the trailing slash for optional segments                 |
| Navigation silently “does nothing”                            | A guard canceled navigation (`return false`) or redirected                                        | Add logging to guards and to router events (`navigate:*`)                                                                    |
| Back/forward returns to wrong URL after guard cancel          | On popstate, router tries to pushState back to `from.path` on cancel                              | Verify guards are deterministic and don’t cancel popstate unintentionally                                                    |
| Prefetch crashes with `ReferenceError: __prof is not defined` | **Bug in `prefetch.js`:** profiler import is commented but `__prof` is referenced                 | Fix by importing `../libs/profile.js` or removing profiler taps in `prefetch.js`                                             |
| Prefetch returns `{ ok:true, skipped:true }` unexpectedly     | Network “save data” / 2g detected (`navigator.connection`)                                        | Pass `{ force: true }` to prefetch in critical cases                                                                         |
| Server SPA navigation hard reloads instead of morphing        | Fetch failed, non-OK response, outlet not found, or morph adapter load failed                     | Inspect network; ensure outlet exists; set `fallbackHardReload:false` only if you provide your own fallback                  |
| Server SPA response “lost scripts”                            | Router explicitly strips all `<script>` nodes from fetched fragment                               | Move scripts to the main layout, or load scripts through your app bundling pipeline                                          |
| `useParams()` / `useQuery()` never update                     | Those helpers rely on `routeSig.subscribe`, but `signal()` doesn’t expose `.subscribe()`          | Use `router.route()` directly with `computed()` / `effect()` instead                                                         |
| Scroll restoration doesn’t work as expected                   | Scroll restore only uses stored positions on `popstate`, keyed by `from.state.__rnr_key`          | Ensure you’re in history mode and inspect whether keys differ across entries (see §14.6)                                     |
| Rapid navigations resolve out of order                        | ⚠️ Potential race: router aborts in-flight work, but doesn’t enforce “latest only” at commit time | Ensure loaders respect `AbortController.signal` and reject/stop when aborted                                                 |

---

# **14.3 “Nothing Renders” Checklist (Outlet, Start, and Return Types)**

### ✅ Confirmed: `start()` is the only “initial resolve”

`createRouter()` constructs the route signal with `path: ""` and `chain: []`. It does not auto-resolve; `start()` kicks off `apply(location.href, "start", ...)`. 

**Fix:**

```js
import { createRouter } from "./router/createRouter.js";

const router = createRouter(routes, { outletId: "__app__" });
await router.start();
```



### ✅ Confirmed: outlet selection logic

The mount path uses:

```js
const outlet = opts.outlet || document.getElementById(opts.outletId || "__app__");
```

So if you pass neither `outlet` nor an element with that ID exists, you’ll get a route commit but no DOM mount. 

### ✅ Confirmed: “component output must be a Node”

In `renderChain()`, if your component returns a non-Node (like a string), it becomes `document.createTextNode("")` (empty). 

**Fix:** Always return DOM Nodes (or async that resolves to a Node).

---

# **14.4 Debugging Guards (beforeEach / beforeEnter / beforeLeave / beforeResolve)**

### ✅ Confirmed guard return semantics

Guards are executed through `guards.runGuard(fn, to, from)`:

* `return false` → cancel
* `return "/path"` → redirect
* `return { redirect:"/path", replace:true }` → redirect + replace
* throwing → `onError(err, {to, from})` if provided

### Recommended debugging pattern: tag each decision

```js
router.addGuards({
  beforeEach: async (to, from) => {
    console.log("[beforeEach]", { from: from?.path, to: to.path });

    // Example: cancel
    // return false;

    // Example: redirect
    // return { redirect: "/login", replace: true };

    return true;
  },
  beforeResolve: (to, from) => {
    console.log("[beforeResolve]", { to: to.path });
    return true;
  },
  afterEach: (to, from, meta) => {
    console.log("[afterEach]", { to: to.path, meta });
  },
  onError: (err, ctx) => {
    console.error("[guard error]", err, ctx);
  }
});
```

### Anti-pattern: “non-deterministic popstate guards”

On popstate cancellation, the router tries to revert history by pushing `from.path` back into the URL. This can feel like “the back button is broken” if your guards are canceling sporadically.

**Fix:** Avoid canceling `popstate` unless you have a very strong reason; prefer redirecting to a stable URL. 

---

# **14.5 Debugging Loaders (Stalls, Errors, and Abort Semantics)**

### ✅ Confirmed: per-loader cooperative yielding

Before each `rec.load(...)`, the router yields once via `scheduleSlice(schedule, budgetMs, ...)`. 

If you see “navigation stalls”, it’s usually because:

* a loader is slow,
* the loader ignores aborts,
* or the loader never resolves.

### ✅ Confirmed: abort is “best effort”

Router aborts the previous navigation’s controller (`AbortController.abort()`), then passes `signal` to loaders. But **it does not check** `signal.aborted` between loaders.

So loader correctness matters.

**Fix: ensure your loaders respect `signal`:**

```js
{
  path: "/users",
  load: async ({ signal }) => {
    const res = await fetch("/api/users", { signal });
    if (!res.ok) throw new Error("Failed to load users");
    return res.json();
  }
}
```



### ✅ Confirmed: loader errors bubble (no router-level catch)

Unlike component render errors (which can use `record.error`), loader errors will reject the navigation promise.

**Fix options:**

* Catch inside loader and return a safe object
* Or `await router.navigate(...).catch(...)`
* Or move error handling into `record.error` by throwing from component instead of loader (pattern choice)

---

# **14.6 Scroll Restoration Issues (Why It “Sometimes Works”)**

### ✅ Confirmed behavior

Scroll restoration is:

* skipped if `scrollRestoration === "manual"`
* otherwise:

  * on `popstate`: restore from stored `{x,y}` using `from.state.__rnr_key`
  * else: try hash anchor scroll
  * else: scroll to top



### Common issue: keys don’t differ between pushes

Internally, navigation state is built like:

* `internalNavigate()` injects `__rnr_key` from `history.state.__rnr_key` (or null)
* `history.write()` generates a new key only if the provided key is falsy

This can result in entries sharing a key in some flows, which means scroll positions overwrite each other.

**Debug it quickly:**

```js
router.on("navigate:commit", ({ to }) => {
  console.log("commit", to.path, to.state && to.state.__rnr_key);
});
```

> **Tip**
> If you rely heavily on scroll restoration, test history entries across multiple navigations and verify keys differ the way you expect. The code makes key propagation explicit and therefore easy to reason about once you log it.

---

# **14.7 Server SPA Mode Debugging (Fetch, Morph, Head, State)**

### ✅ Confirmed: how to know serverSpa is being used

Server SPA applies when:

* `serverSpaEnabled` is true **and** no client route matches, OR
* you pass `{ forceServerSpa: true }` to `navigate()` (internal option)



### Checklist: “serverSpa isn’t morphing”

1. **Is the router configured?**

   * `serverSpa: { enabled: true }` (or enabled by default if object exists)

2. **Is there an outlet?**

   * `serverSpa.outlet` OR `opts.outlet` OR `opts.outletId` resolution must succeed

3. **Does the server response return HTML?**

   * router expects `text/html`

4. **Is morph adapter available?**

   * router tries to dynamically import `../libs/dom.js` and `../libs/liveDomAdapter.js`
   * if adapter missing, it falls back to `replaceChildren()`



### ✅ Confirmed: scripts are always stripped

The router removes all `<script>` nodes in the fetched fragment.

If you expected inline scripts to run, they will not.

**Fix:** Move behavior into:

* your main app JS bundle, or
* a `serverSpa.afterApply(...)` hook that runs JS after DOM morph.



### ✅ Confirmed: head updates are supported (optional template)

If your server returns:

```html
<template id="__RAWPRESS_SPA_HEAD__">
  <title>New title</title>
  <link rel="stylesheet" href="/assets/page.css">
</template>
```

The router will:

* remove old `[data-rawpress-spa-head]` nodes,
* set `document.title`,
* move `link, style` nodes into `<head>`.



---

# **14.8 Inspecting Router State in Real Time**

### 1) Read the route signal directly

The router exposes the signal as `router.route`.

```js
const r = router.route();
console.log(r.path, r.params, r.query, r.chain.length);
```



### 2) Use the navigation event bus (best for diagnostics)

The router emits a small set of lifecycle events:

* `"navigate:will-leave"` `{ from }`
* `"navigate:will-enter"` `{ to }`
* `"navigate:commit"` `{ to, from }`
* `"navigate:end"` `{ to, from }`

```js
router
  .on("navigate:will-enter", ({ to }) => console.log("→ entering", to.path))
  .on("navigate:commit", ({ to }) => console.log("✓ committed", to.path))
  .on("navigate:end", ({ to }) => console.log("🏁 end", to.path));
```



### 3) SSR/Hydration snapshot globals

The module maintains module-level globals and exposes:

* `getRouterSnapshot()`
* `restoreRouterState(snap)`

These are updated on:

* successful client navigation,
* serverSpa navigation,
* and “no-match / 404” navigation.



---

# **14.9 Profiling Navigation (Router + History Instrumentation)**

### ✅ Confirmed: router adds a profiling span for navigations

At the start of `apply()`, the router does:

```js
const __hNav = __prof.span && __prof.span("router:navigate", { kind: navKind });
```

If profiling is disabled, this is a no-op.

### ✅ Confirmed: history driver emits marks

The history driver emits marks like:

* `"router:history:write"`
* `"router:navigate:public"`
* `"router:history:pop"`

### Turn it on (recommended in dev)

```js
import { startProfiling } from "../libs/profile.js";

startProfiling({ overlay: true, sampleIntervalMs: 250 });
```

Now you can:

* watch navigation cost,
* see long-task counters,
* and correlate router spans with user actions.



---

# **14.10 Known Confirmed Gotchas (Read Before Shipping)**

## **Gotcha 1 — `prefetch.js` references `__prof` without importing it**

✅ Confirmed: the provided `prefetch.js` has the profiler import commented out but still references `__prof.span`. This will throw if `router.prefetch()` is executed. 

**Production fix:** restore the import or remove the profiler span lines.

---

## **Gotcha 2 — `useParams()` / `useQuery()` depend on `.subscribe()`**

✅ Confirmed: those helpers call `_routeSig.subscribe(...)` if available, but `signal()` does not provide `subscribe` in the provided reactivity engine. Result: params/query signals never update. 

**Safe pattern today:** derive params/query from `router.route()` with `computed()` or `effect()`.

---

## **Gotcha 3 — Optional params (`:id?`) behave like “optional value but required slash”**

✅ Confirmed from matcher compilation: optional segments still require the segment separator, so matching `/users` against `/users/:id?` can fail. 

**Fix:** define an explicit `/users` route (recommended).

---

## **Gotcha 4 — Server SPA strips all scripts**

✅ Confirmed: `_stripAllScripts()` removes all `<script>` nodes from server SPA response. 

**Fix:** use `serverSpa.afterApply()` for page-level JS re-init, or consolidate scripts.

---

# **14.11 Summary**

If you take only a few rules from this chapter:

* Call `router.start()` once; don’t expect automatic resolution. 
* Treat navigation as async; await `router.navigate()` if you need deterministic ordering. 
* Instrument using router events (`navigate:*`) before guessing. 
* Ensure loaders respect `AbortController.signal`, or you risk race conditions. 
* If using `serverSpa`, remember: scripts are stripped and morphing may fall back to `replaceChildren()`. 
* Fix the **confirmed prefetch profiler import bug** before relying on prefetch in production. 

---

Reply: **“Begin Chapter 15”** to continue.
