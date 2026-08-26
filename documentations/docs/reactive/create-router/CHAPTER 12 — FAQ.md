# **RawNode Reactive — `resources/assets/js/reactive/router/createRouter.js` Documentation**

## **CHAPTER 12 — FAQ**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. FAQ Overview**

This chapter answers the “real questions” that come up when you wire `createRouter()` into an app:

* How the router state actually flows (`routeSig`, loaders, mount/unmount)
* What “server-driven SPA fallback” (`serverSpa`) does and does **not** do
* How guards, prefetching, and scroll restoration behave in practice
* SSR/hydration snapshot expectations and limitations

Everything here is grounded in the actual implementation.


---

# **2. Frequently Asked Questions**

## **2.1 What does `createRouter()` return?**

✅ **Confirmed**

`createRouter(userRoutes, opts)` returns a plain API object with:

* `start()` — resolves the initial URL, mounts/morphs the outlet, and optionally installs serverSpa link-capture.
* `destroy()` — aborts in-flight work, unmounts the current mount, and removes serverSpa click interception (if installed).
* `navigate(path, navOpts?)` — performs programmatic navigation.
* `prefetch(path, opt?)` — prefetches loader data into an internal cache (SWR-style).
* `addGuards(guardsObj)` / `useGuard(guardsObj)` — installs global guard hooks.
* `on(name, fn)` / `off(name, fn)` — subscribes to router lifecycle events.
* `onError(fn)` — installs a guard error handler (`guards.set({ onError: fn })`).
* `use(pluginFn)` — plugin hook: calls `pluginFn(api)` if provided.
* `route` — the live route signal (callable signal getter).

It also exposes:

* `serverSpaEnabled` (boolean)
* `serverSpa` (object with `{ queryParam, header, stateId }` or `null`)



---

## **2.2 How do I read the “current route”? Is `router.route` reactive?**

✅ **Confirmed**

Yes: `router.route` is a **signal** holding an object like:

```js
{
  path: string,
  params: object,
  query: object,
  chain: Array<RouteRecord>,
  data: Array<any>,
  redirectedFrom: string | null,
  state: any
}
```

You read it by calling it:

```js
const r = router.route();
console.log(r.path, r.params, r.query);
```

To react to route changes, **use the reactive engine** (`effect`, `computed`, etc.) and read `router.route()` inside the reactive scope:

```js
import { effect } from "../libs/reactivity.js";

effect(() => {
  const r = router.route();
  console.log("Route changed:", r.path);
});
```

> Note
> `signals.js` contains `useParams()` / `useQuery()` helpers that attempt to use `_routeSig.subscribe(...)`. In the provided `reactivity.js`, the base `signal()` API is fine-grained and does **not** define `.subscribe`—so those helpers are effectively “optional / adapter-dependent.” The router itself does **not** rely on `.subscribe`; it relies on fine-grained dependency tracking via `signal()` reads.
>  

---

## **2.3 Why do repeated query parameters sometimes become arrays?**

✅ **Confirmed**

The router’s internal `parseQuery()` uses `URLSearchParams` and **collects duplicate keys** into arrays.

Example:

* `?tag=a&tag=b` becomes `{ tag: ["a", "b"] }`
* `?q=hello` becomes `{ q: "hello" }`

So your route/component code should treat `query[key]` as possibly `string | string[]`.


---

## **2.4 What’s the difference between `mode: "history"` and `mode: "hash"`?**

✅ **Confirmed**

`opts.mode` is passed into `createHistory({ mode })`.

* `"history"` uses `history.pushState/replaceState` when supported.
* `"hash"` uses `location.hash` (and listens to `hashchange`).
* If History API isn’t available and `hashFallback !== false`, it will fall back to hash mode automatically.

This behavior is implemented inside `createHistory()` and is independent from route matching logic.
 

---

## **2.5 How does route matching work, and what’s a “chain”?**

✅ **Confirmed**

RawNode Reactive router compiles and ranks route records:

* `buildRecords(routes)` flattens nested routes into a ranked list.
* `matchOne(path, record)` matches a URL path against a compiled route regex.
* `chainFrom(record)` builds the parent→child chain (layouts → page component).

A “chain” is the ordered array of records from root layout to leaf route.

Example: if you have a layout route with a child page route, the chain might be:

```
[LayoutRecord, PageRecord]
```

That chain drives:

* per-record guards (`beforeEnter`, `beforeLeave`)
* loader execution order
* render composition (`children` nesting)

 

---

## **2.6 How does rendering work with layouts and `children`?**

✅ **Confirmed**

Rendering is performed by `renderChain(chain, params, query, data)`:

* The router walks the chain from leaf → root.
* For each record, it chooses:

  * `rec.component` (preferred)
  * otherwise `rec.layout`
* It calls the component as:
  `Comp({ params, query, data: data[i], children: prev })`
* The returned value may be a Node **or a Promise of a Node** (async components are supported).
* Errors inside a component are caught:

  * if the record defines `rec.error`, it’s invoked as an error boundary:
    `Err({ params, query, cause: err, children: null })`
  * otherwise the error is rethrown.

Finally, the router mounts a tiny wrapper `RouteView()` into `opts.outlet` (or `#__app__`).


---

## **2.7 How do loaders run, and how do I cancel them?**

✅ **Confirmed**

A route record can define `load(ctx)` where `ctx` is:

```js
{ params, query, signal }
```

Loaders run in chain order:

* For each record in `chain`, if `rec.load` is a function:

  * the router yields via `scheduleSlice(schedule, budgetMs, ...)`
  * then awaits the loader result
* Results are collected into `data[]` aligned by chain index.

Cancellation:

* On navigation, the router creates an `AbortController` (if supported) and stores it as `currentAbort`.
* Starting a new **real navigation** aborts the previous controller.
* Prefetch passes an **external** controller, and the router intentionally does **not** abort live navigations when running prefetch work.

Loader example (fetch respects `signal`):

```js
const routes = [
  {
    path: "/users/:id",
    async load({ params, signal }) {
      const res = await fetch(`/api/users/${params.id}`, { signal });
      return res.json();
    },
    component({ data }) {
      const user = data;
      return document.createTextNode(user.name);
    }
  }
];
```



---

## **2.8 What does `router.prefetch()` actually cache? When is it reused?**

✅ **Confirmed**

Prefetch caches the **loader results** keyed by:

* `key = url.pathname + url.search`

Cache entry includes:

* `expiry = Date.now() + ttl` (default TTL = 30 seconds)
* `data` (array aligned with chain)
* `chain` (to ensure the match structure is the same)

Reuse rules:

* If you later navigate to the same key *and* `sameChain(chain, cached.chain)` is true,
  the router can reuse prefetched `data` without rerunning loaders.

Also:

* On poor networks (`navigator.connection.saveData` or effectiveType 2g/slow-2g), prefetch is skipped unless `opt.force === true`.

  

---

## **2.9 Why does `prefetch()` throw `ReferenceError: __prof is not defined` in my build?**

✅ **Confirmed (as written in the provided dependency file)**

In the provided `prefetch.js`, the profiler import is commented out:

```js
///import * as __prof from '../libs/profile.js';
```

…but the implementation still references `__prof.span`:

```js
const __h = __prof.span && __prof.span('router:prefetch');
```

That can throw at runtime if `__prof` is not defined in scope.

**Fix options (choose one):**

1. Restore the import:

```js
import * as __prof from "../libs/profile.js";
```

2. Or remove/guard the profiler usage consistently.

This is a dependency-file consistency issue, not a `createRouter()` issue, but it affects router prefetch because `createRouter()` instantiates `createPrefetch(...)`.
 

---

## **2.10 How do navigation guards work? What can they return?**

✅ **Confirmed**

There are two categories:

### Global guards (installed via `addGuards()` / `useGuard()`)

* `beforeEach(to, from)`
* `beforeResolve(to, from)`
* `afterEach(to, from, meta)`
* `onError(err, { to, from })`

### Per-route guards (declared on route records)

* `beforeEnter(to, from)` — runs for records newly entering the chain
* `beforeLeave(to, from)` — runs for records leaving the chain

Return contract (enforced by `runGuard()`):

* `false` → cancel navigation
* `"some/path"` → redirect
* `{ redirect: "some/path", replace: boolean }` → redirect with replace
* anything else → allow

Example:

```js
router.addGuards({
  beforeEach(to) {
    if (to.path.startsWith("/admin")) return "/login";
  },
  onError(err, ctx) {
    console.error("Guard error:", err, ctx);
  }
});
```

 

---

## **2.11 What navigation events can I listen to, and what order do they fire?**

✅ **Confirmed**

The router includes a small event bus:

* `router.on(name, fn)`
* `router.off(name, fn)`

Events emitted by navigations:

* `navigate:will-leave` — `{ from }`
* `navigate:will-enter` — `{ to }`
* `navigate:commit` — `{ to, from }` (after state is committed / outlet updated)
* `navigate:end` — `{ to, from }` (final “done” event)

Notes:

* In “no match” (404 / empty chain) cases, it still sets the route signal and emits `navigate:end`.
* Listener errors are swallowed (they won’t break navigation).

Example:

```js
router
  .on("navigate:will-enter", ({ to }) => console.log("Entering:", to.path))
  .on("navigate:end", ({ to }) => console.log("Done:", to.path));
```



---

## **2.12 What is `serverSpa`, and when does it run?**

✅ **Confirmed (core behavior), 🧪 Adapter details are external**

`serverSpa` is an **optional server-driven SPA fallback**:

* If enabled, and **no client route matches**, the router will fetch the URL as a “SPA partial” and update the outlet with the returned markup.
* You can also force it even when a client route matches by calling:
  `router.navigate(path, { forceServerSpa: true })`

What the router sends:

* Adds a request-only query param (default: `__raw_spa_mode=1`)
* Adds a header (default: `X-RawPress-SPA: 1`)
* Uses `credentials: "same-origin"` and `Accept: "text/html"`

What it does with the response:

* Parses the HTML into a `<template>`
* Extracts JSON state from a `<script type="application/json" id="__RAWNODE_STATE__">...`
* Strips all `<script>` elements from the fragment before applying (markup-only morph)
* Optionally applies `<head>` updates via a special template `#__RAWPRESS_SPA_HEAD__`
* Uses a Live DOM morph adapter if available (`../libs/liveDomAdapter.js`), otherwise falls back to `replaceChildren(...)`

After applying, it can call:

* `serverSpa.afterApply(payload)` if provided (hook for re-hydration / controller mounting)

Link interception:

* If `serverSpa.captureLinks !== false`, `start()` installs a document click listener that intercepts same-origin `<a href>` navigations (excluding downloads, new tabs, admin/auth pages, and elements marked `data-no-spa` or `data-no-reactive`).



---

## **2.13 How does scroll restoration work? How do I customize it?**

✅ **Confirmed**

`opts.scrollRestoration` controls behavior:

* `"auto"` (default)
  Attempts to restore scroll on popstate (using an internal key map), otherwise:

  * scroll to hash target if present
  * else scroll to top
* `"manual"` disables all router scroll handling
* A function `(to, from, { kind }) => void` fully overrides behavior

The router maintains an internal `scrollStore` keyed by `state.__rnr_key` and calls:

* `saveScroll(from.state.__rnr_key)` before navigation (when available)
* `restoreScroll(...)` after navigation

> Tip
> If you need exact “browser-native” restoration semantics, use a function-based policy and decide whether to restore based on `to.state` / `history.state` yourself. The built-in behavior is intentionally small and conservative.
>  

---

## **2.14 What are `getRouterSnapshot()` and `restoreRouterState()` for?**

✅ **Confirmed**

These exports provide a **simple global snapshot** for SSR/hydration or “external access” patterns:

* `getRouterSnapshot()` returns:

  ```js
  { current, params, query }
  ```
* `restoreRouterState(snap)` sets those global variables back.

Those globals are updated by the router when:

* a navigation successfully commits a matched route
* a navigation results in a “no match” state
* a serverSpa navigation commits

Important: this snapshot is **not** the same as the reactive `router.route` signal—think of it as “safe state extraction” for bridging environments.
 

---

# **3. Summary**

* `createRouter()` is a minimal, signal-driven router with:

  * ranked matching + nested chains
  * guard pipeline (global + per-record)
  * async loaders with cooperative scheduling + aborting
  * SWR-style prefetch caching
  * optional server-driven SPA fallback with link interception + morph/replace
  * a small event bus for lifecycle hooks
* For “reactivity,” treat `router.route` as the authoritative reactive source.
  Snapshot helpers are for bridging SSR/hydration/external reads.
   

---

Reply: **“Begin Chapter 13”** to continue.
