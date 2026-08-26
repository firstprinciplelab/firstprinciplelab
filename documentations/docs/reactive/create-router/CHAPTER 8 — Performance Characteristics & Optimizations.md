# **RawNode Reactive — `resources/assets/js/reactive/router/createRouter.js` Documentation**

## **CHAPTER 8 — Performance Characteristics & Optimizations**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Performance Overview**

`createRouter()` is designed to keep navigation **predictable** and **responsive** under real-world conditions by combining:

* A **ranked, precompiled route matcher** (fast “first hit” scanning) ✅ Confirmed
* **Cooperative loader scheduling** (microtask / rAF / idle slicing between loader steps) ✅ Confirmed
* A **prefetch + reuse cache** that can eliminate loader work during navigation (SWR-ish) ✅ Confirmed
* Optional **server-driven SPA fallback** that swaps/morphs server markup when no client route matches ✅ Confirmed

This chapter tells you where time is actually spent, what scales with route count vs DOM size, and how to tune it without guessing.

---

# **2. Big-O & Hot Paths (What Actually Scales)**

Below is how router work scales in *real terms*.

## **2.1 Complexity table**

| Operation                        | Where it happens                                            |                           Complexity | What it scales with                                                           |             |
| -------------------------------- | ----------------------------------------------------------- | -----------------------------------: | ----------------------------------------------------------------------------- | ----------- |
| Route table build + ranking sort | `buildRecords(userRoutes)`                                  |                       **O(R log R)** | R = total flattened routes (including nested children) ✅ Confirmed            |             |
| Route match (resolve)            | `resolve(pathname)` loops records                           |                         **O(R · M)** | R records × regex match cost M (roughly path length) ✅ Confirmed              |             |
| Params decode                    | `matchOne()`                                                |                             **O(P)** | P = number of params in the matched pattern ✅ Confirmed                       |             |
| Chain build                      | `chainFrom(record)`                                         |                             **O(D)** | D = nesting depth of the route ✅ Confirmed                                    |             |
| Guard execution                  | `beforeEach`, `beforeEnter`, `beforeLeave`, `beforeResolve` |                             **O(G)** | G = number of guard functions you defined and/or per-record hooks ✅ Confirmed |             |
| Loader execution                 | `runLoaders(chain)`                                         |               **O(D + Σ load time)** | One loader per chain entry (if present) ✅ Confirmed                           |             |
| Component render composition     | `renderChain(chain)`                                        |               **O(D + render cost)** | Nested layout/component calls + DOM creation cost ✅ Confirmed                 |             |
| Client mount/unmount             | `mount(RouteView, outlet)`                                  |                     **~O(DOM size)** | Size of rendered subtree + directive compile cost ✅ Confirmed                 |             |
| Scroll restore                   | `restoreScroll(...)`                                        | **O(1)** typical; can trigger layout | Depends on hash lookup + scrollIntoView                                       | ✅ Confirmed |
| Server SPA fallback              | fetch + parse + morph/replace                               |            **~O(bytes + DOM nodes)** | HTML size + nodes diffed/replaced                                             | ✅ Confirmed |

> Note: For server SPA morphing, the *exact* diff complexity depends on the adapter implementation (external module). The router falls back to `replaceChildren()` if morphing fails. ✅ Confirmed fallback behavior
> ⚠️ Needs verification: The internal complexity of `adapter.morph(...)` (it’s not defined in this file).

---

## **2.2 Where your time usually goes**

In production, slow navigations tend to come from one of these buckets:

1. **Loader work** (`rec.load`)

   * Network + JSON parsing + caching strategy decisions.
2. **DOM cost**

   * Client route navigation remounts the outlet subtree (unmount → render → mount). ✅ Confirmed
3. **Server SPA fallback** (if enabled)

   * HTML response size + `<template>.innerHTML` parse + DOM morph/replace. ✅ Confirmed
4. **Too many routes** (large route table)

   * Matching is a scan across ranked records. ✅ Confirmed

---

# **3. Cooperative Scheduling (Loaders) — `schedule` + `budgetMs`**

One of the most important performance levers in this router is **how it yields between loader steps**.

## **3.1 What the router does**

Before calling each route record’s `load()` function, `runLoaders()` yields using `scheduleSlice()` ✅ Confirmed.

`scheduleSlice(mode, budgetMs, fn)` chooses:

* `"raf"` → `requestAnimationFrame(fn)`
* `"idle"` → `requestIdleCallback(fn, { timeout: clamp(4..50, budgetMs) })`
* anything else → microtask (`Promise.resolve().then(fn)`) ✅ Confirmed

Defaults:

* `opts.schedule` default: `"microtask"`
* `opts.budgetMs` default: `7` (forced to int via `| 0`) ✅ Confirmed

## **3.2 Practical guidance**

### **Use `"microtask"` when:**

* You want the *fastest possible* loader chain execution.
* Your loaders are already fast and you don’t need UI breathing room.

### **Use `"raf"` when:**

* Your loaders are fast-ish, but your UI has expensive paints/animations and you want yields aligned to frames.

### **Use `"idle"` when:**

* You have heavy loaders (CPU parsing / transformation) and want to reduce long tasks.
* You can tolerate slightly later data resolution in exchange for responsiveness.

> Tip: `"idle"` is most valuable on pages where loaders do significant CPU work. For network-heavy loaders, the main benefit is yielding between steps so paint/input stays responsive.

## **3.3 Recommended presets**

### **Production preset (balanced)**

```js
import { createRouter } from "./router/createRouter.js";

const router = createRouter(routes, {
  schedule: "idle",
  budgetMs: 12,
});
router.start();
```

### **Performance-first preset (fastest resolution)**

```js
const router = createRouter(routes, {
  schedule: "microtask", // default
  budgetMs: 7,           // mostly irrelevant in microtask mode
});
router.start();
```

### **Animation-friendly preset**

```js
const router = createRouter(routes, {
  schedule: "raf",
});
router.start();
```

---

# **4. Prefetch & Data Reuse (SWR-Style)**

If your app “feels slow”, the most impactful optimization is usually **making navigation reuse prefetched loader data**.

## **4.1 What’s cached**

`createPrefetch()` keeps a `Map` cache keyed by:

* `url.pathname + url.search` ✅ Confirmed

Each entry stores:

* `status: "running" | "ready"`
* `expiry: now + ttl`
* `data`
* `chain`
* `ctrl` (AbortController) ✅ Confirmed

Default TTL: `30_000 ms` ✅ Confirmed

## **4.2 When reuse happens**

During a real navigation, `runLoaders()` calls:

* `prefetch.reuseIfFresh(reuseKey, chain)` ✅ Confirmed

Reuse requires:

* cache entry exists,
* is `ready`,
* not expired,
* and `sameChain(chain, entry.chain)` is true ✅ Confirmed

If reuse hits, loader results return immediately with `{ reused: true }`. ✅ Confirmed

## **4.3 Prefetch won’t cancel real navigation**

A subtle but important detail:

* Prefetch passes an external AbortController into `runLoaders(...)`
* `runLoaders()` only aborts the current navigation when **no external controller** is provided ✅ Confirmed

That means:

✅ Prefetching does **not** cancel an in-flight navigation.

## **4.4 Performance strategy for prefetch**

### **Best targets to prefetch**

* Pages whose loader data is expensive to fetch or compute.
* Pages that are likely next (hover / viewport / predictive).

### **Avoid prefetching**

* URLs with **unbounded query keys** (search pages, filters, tracking params)
  Because the cache key includes `pathname + search`, you can accidentally generate huge numbers of unique cache entries. ✅ Confirmed keying logic

> Warning: The prefetch cache is a plain `Map` and does not automatically purge expired entries (it relies on expiry checks on reuse). Over-prefetching unique URLs can grow memory over long sessions. ✅ Confirmed Map-based cache + expiry checks

---

# **5. Client Route Rendering Performance (Mount/Unmount)**

When a client route matches, navigation does:

1. Run loaders
2. Build DOM node via `renderChain()`
3. Unmount previous mount
4. `mount(RouteView, outlet)` ✅ Confirmed

## **5.1 Cost drivers**

### **(A) DOM subtree size**

The bigger your rendered output, the more time you spend creating nodes and attaching them.

### **(B) Directive compilation**

`mount()` calls `compileAll(node, ctx, router)` when `autoCompile` is enabled (default). ✅ Confirmed

If your templates use lots of directives/bindings, compilation time can dominate.

### **(C) Always-remount behavior**

This router’s navigation path **unmounts and mounts** the route view rather than incrementally updating it (at least at the router level). ✅ Confirmed unmount + mount sequence

> Tip: This is why prefetch is so valuable—remounting a view is expensive, but eliminating loader latency still makes the UX feel “instant”.

---

# **6. Server SPA Fallback Performance (Fetch + Morph)**

When `serverSpa` is enabled and **no client route matches**, the router can:

* Fetch the URL with `__raw_spa_mode=1` (configurable query param)
* Parse returned HTML into a `<template>`
* Strip `<script>` tags
* Optionally merge JSON state from a `<script type="application/json" id="...">`
* Morph/replace outlet contents ✅ Confirmed

## **6.1 Key performance costs**

### **(A) HTML parsing**

`tpl.innerHTML = html` is proportional to HTML size. ✅ Confirmed

### **(B) Outlet extraction / wrapping**

It attempts to find the relevant outlet fragment in the returned markup and moves nodes into a wrapper. ✅ Confirmed

### **(C) Morph engine cost**

If the Live DOM adapter is present, it calls:

```js
await adapter.morph(outletEl, wrap, { schedule, ctx, morph: { childrenOnly: true } })
```

✅ Confirmed

If morph fails or adapter is missing, it falls back to:

```js
outletEl.replaceChildren(...Array.from(wrap.childNodes))
```

✅ Confirmed

## **6.2 Tuning server SPA for speed**

### **Prefer “partial” payloads**

If your server returns only the outlet partial (not full `<html>`), you reduce parse + extraction work. The router supports both cases, but partials are cheaper. ✅ Confirmed partial vs full extraction logic

### **Keep per-page `<head>` changes minimal**

`_applySpaHeadFromTemplate()` can remove/reinsert head nodes and set title. This can be expensive if you inject many tags per navigation. ✅ Confirmed head template handling exists

### **Use `serverSpa.afterApply` intentionally**

After morph commit, the router can call `serverSpa.afterApply(...)` (user hook). ✅ Confirmed

If you do heavy hydration in `afterApply`, that becomes part of your navigation cost.

> Warning: Treat `afterApply` like a critical-path lifecycle. Keep it short, defer non-critical work, and avoid full-document rescans if you can.

---

# **7. Scroll Restoration Costs & Controls**

Scroll restoration is “cheap” in CPU terms, but it can cause **layout/paint work** if you scroll large pages or call `scrollIntoView()`.

## **7.1 What the router does**

* Saves scroll position keyed by `history.state.__rnr_key` ✅ Confirmed
* On popstate, restores the saved x/y if available ✅ Confirmed
* Else, if there is a hash, tries:

  * `getElementById(decodeURIComponent(hash))`
  * or `[name="..."]`
  * then `scrollIntoView()` ✅ Confirmed
* Else scrolls to `(0, 0)` ✅ Confirmed

## **7.2 Optimization options**

### **Disable built-in scroll restoration**

```js
const router = createRouter(routes, {
  scrollRestoration: "manual",
});
```

✅ Confirmed manual disables the internal behavior

### **Provide a custom scroll policy**

```js
const router = createRouter(routes, {
  scrollRestoration(to, from, { kind }) {
    // Your own logic (can be async-safe; router ignores return)
    if (kind === "popstate") return;
    window.scrollTo(0, 0);
  },
});
```

✅ Confirmed: function policy is called and router returns immediately

> Note: A custom function is also your escape hatch if you want to implement a bounded scroll cache (to prevent unbounded growth of internal `scrollStore` over extremely long sessions).

---

# **8. “Avoid This” List (Real Performance Footguns)**

These are patterns that frequently produce slow navigations with this router’s architecture.

## **8.1 Unbounded route lists**

Because matching scans `records[]`, 1,000+ routes (especially dynamic ones) can measurably slow every navigation. ✅ Confirmed scanning resolve loop

**Better:**

* Keep route lists reasonably sized.
* Avoid “one route per item” patterns (use params instead).
* Use nested layouts to reduce duplication.

## **8.2 Loaders that do heavy CPU work without yielding**

The router yields *before each loader*, but inside your loader you can still block the thread.

**Better:**

* Split heavy parsing into chunks.
* Use Web Workers for large transforms.
* Consider `schedule: "idle"` if loader CPU is unavoidable. ✅ Confirmed schedule system

## **8.3 Prefetching “infinite URL space”**

Prefetch cache keys include query strings. Prefetching search pages with lots of distinct queries can balloon memory. ✅ Confirmed cache keying

**Better:**

* Prefetch only stable, high-likelihood targets.
* Normalize/strip irrelevant query params before prefetching (in your own call sites).

## **8.4 Huge server SPA payloads**

If server SPA is enabled, fetching full documents and morphing large DOM trees is expensive. ✅ Confirmed fetch + template parse + morph/replace flow

**Better:**

* Return outlet partials where possible.
* Keep the outlet subtree stable so morphing is cheaper.
* Keep `afterApply` light. ✅ Confirmed hook location

---

# **9. Performance Checklist (Production Defaults That Usually Win)**

Use this as a practical “ship it” baseline:

* ✅ Use **prefetch-on-intent** (hover/touchstart) for key routes.
* ✅ Use `schedule: "idle"` if you have multi-step loader chains or CPU-heavy loaders. ✅ Confirmed scheduling modes
* ✅ Keep route definitions mostly **static** and let ranked matching do its job. ✅ Confirmed ranking + sorting exists
* ✅ Keep directive compilation reasonable (large templates → higher mount cost). ✅ Confirmed `mount()` compiles by default
* ✅ If you rely on server SPA fallback, prefer **partial payloads**, minimize head churn, and treat `afterApply` as critical path. ✅ Confirmed server SPA flow + hook
* ✅ Use `scrollRestoration: "manual"` on pages where scrollIntoView triggers costly layout. ✅ Confirmed manual policy

---

# **10. Summary**

Performance in `createRouter()` is dominated by:

* **Route matching scan** (scales with total routes) ✅ Confirmed
* **Loader work** (network + CPU)
* **DOM work** (client remount + directive compilation) ✅ Confirmed
* **Server SPA fallback** (HTML parse + morph/replace) ✅ Confirmed

The highest-ROI optimizations are:

1. **Prefetch** + reuse loader data ✅ Confirmed
2. Tune **`schedule`** for responsiveness ✅ Confirmed
3. Keep route tables and payloads **bounded** ✅ Confirmed matcher sort + scan design

---

### **Implementation references (source of truth)**

* Router scheduling + options: `createRouter.js` ✅
* Loader slicing + reuse: `createRouter.js` ✅
* Ranked matcher + record sort: `matcher.js` ✅
* Prefetch cache + TTL + reuse semantics: `prefetch.js` ✅
* Client mount behavior + directive compilation: `core.js` ✅
* History state key (`__rnr_key`) + write behavior: `history.js` ✅

---

Reply: **“Begin Chapter 9”** to continue.
