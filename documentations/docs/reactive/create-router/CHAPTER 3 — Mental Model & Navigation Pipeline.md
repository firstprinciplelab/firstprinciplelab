# **RawNode Reactive — `createRouter.js` Documentation**

## **CHAPTER 3 — Mental Model & Navigation Pipeline**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter gives you a **developer-accurate mental model** for how `createRouter()` actually works internally:

* how routes are compiled and ranked
* what “route state” really is (and when it updates)
* the full navigation lifecycle (guards → loaders → mount → events)
* how **server-driven SPA fallback** (`serverSpa`) plugs into the same pipeline

Everything here is derived from the real implementation. ✅ Confirmed 

---

# **2. The Router’s Core Idea (One Sentence)**

`createRouter()` is a **coordinator**: it ties together a **matcher**, a **history driver**, a **guard runner**, a **prefetch/SWR cache**, and a **DOM mounting strategy**—and exposes one reactive truth: `router.route` (a signal) that represents the current navigation state. ✅ Confirmed    

---

# **3. Key Data Structures You Should Know**

## **3.1 Route Records (compiled routes)**

Your `userRoutes` are compiled into a **flat, ranked list of route records**.

### **RouteRecord shape (as built by `matcher.js`)**

```js
{
  path: string,           // as declared
  fullPath: string,       // normalized absolute path
  component: Function|null,
  layout: Function|null,
  error: Function|null,   // error boundary for this record
  load: Function|null,    // loader for this record
  children: Array|null,   // only used while building
  beforeEnter: Function|null,
  beforeLeave: Function|null,
  parent: RouteRecord|null,

  // internal matcher state:
  _compiled: { re: RegExp, keys: string[] },
  _rank: { len: number, score: number }
}
```

✅ Confirmed 

> Note
> “Nested routes” in your declaration become a **parent chain** (`parent` pointers), but matching is still done against a **flattened list**. That’s why a match can quickly produce a “chain” later. ✅ Confirmed 

---

## **3.2 Route Matching Output**

A successful match yields:

```js
{
  record: RouteRecord,
  params: { [key: string]: string }
}
```

Params are **decoded** with `decodeURIComponent()` and missing values become `""` (empty string). ✅ Confirmed 

---

## **3.3 Route Chain (layouts → page)**

Once a record matches, the router converts it to a **route chain**:

* Root-most record first
* Leaf (most specific) record last

This chain is created by walking `record.parent` pointers. ✅ Confirmed 

---

## **3.4 Route State (the “truth” signal)**

Internally, `createRouter()` creates a `routeSig` signal with this shape:

```js
{
  path: string,                 // current path (see note below)
  params: object,               // match params
  query: object,                // parsed query (string|string[])
  chain: RouteRecord[],         // matched route chain
  data: any[],                  // loader results aligned with chain
  redirectedFrom: string|null,  // currently always null in this module
  state: any                    // history.state snapshot used for this navigation
}
```

✅ Confirmed  

> Warning
> `path` is derived from `url.pathname + (url.hash || "")`. That means hashes like `#section` are literally appended to the match input and the stored route path. This is **exactly what the code does**. ✅ Confirmed 
>
> Practical implication: `router.navigate("/docs#intro")` may not match a route declared as `/docs` (because the matcher expects end-of-string). If you need anchor scrolling on client routes, prefer navigating to `/docs` and then setting `location.hash = "#intro"` separately.

---

## **3.5 Query Object Semantics**

The router parses query strings with `URLSearchParams()` and merges repeated keys into arrays:

* `?tag=a` → `{ tag: "a" }`
* `?tag=a&tag=b` → `{ tag: ["a","b"] }`

✅ Confirmed 

---

# **4. Route Ranking: Why the “Best” Route Wins**

Matching checks routes in ranked order.

Ranking rules (per segment):

| Segment kind   |  Example | Score contribution |
| -------------- | -------: | -----------------: |
| Static         | `/users` |               `+2` |
| Dynamic        |   `/:id` |               `+1` |
| Optional param |  `/:id?` |               `+0` |
| Catch-all      |  `/(.*)` |               `-9` |
| Trailing splat |     `/*` |              `-10` |

Total score is the sum across segments; ties break by **longer length** first. ✅ Confirmed 

This means:

* `/users/settings` outranks `/users/:id`
* `/users/:id` outranks `/users/*`
* catch-alls should be declared, but they will naturally lose to anything more specific

---

# **5. The Navigation Lifecycle (End-to-End)**

This is the lifecycle for **client-routed navigation** (i.e., a route match exists).

## **5.1 ASCII Flow Diagram**

```txt
           ┌─────────────────────────────┐
           │ router.start() / navigate() │
           └──────────────┬──────────────┘
                          │
                          v
                 ┌────────────────┐
                 │ apply(url,kind)│
                 └───────┬────────┘
                         │
                         v
              ┌───────────────────────┐
              │ resolve(path) => match │
              └───────┬───────────────┘
              hit? yes │                 no hit?
                         │                 │
                         v                 v
          ┌────────────────────────┐  ┌─────────────────────────┐
          │ build chain + params   │  │ serverSpaEnabled ?       │
          └──────────┬─────────────┘  │   _applyServerSpa()      │
                     │                │ else: commit empty state │
                     v                └─────────────────────────┘
          ┌──────────────────────────────┐
          │ GUARDS                         │
          │ beforeEach                     │
          │ record.beforeLeave (leaving)   │
          │ record.beforeEnter (entering)  │
          │ beforeResolve                  │
          └──────────┬────────────────────┘
                     │
                     v
          ┌──────────────────────────────┐
          │ LOADERS (chain.load)          │
          │ - cooperative slice before    │
          │   each loader                 │
          │ - abort previous nav work     │
          │ - reuse prefetch data if fresh│
          └──────────┬────────────────────┘
                     │
                     v
          ┌──────────────────────────────┐
          │ RENDER CHAIN                  │
          │ leaf -> root composition      │
          │ error boundary per record     │
          └──────────┬────────────────────┘
                     │
                     v
          ┌──────────────────────────────┐
          │ MOUNT                         │
          │ - unmount previous mount      │
          │ - mount RouteView into outlet │
          └──────────┬────────────────────┘
                     │
                     v
          ┌──────────────────────────────┐
          │ COMMIT                        │
          │ routeSig.set(next)            │
          │ globals snapshot updated       │
          │ events emitted                 │
          │ afterEach + scroll restore     │
          └──────────────────────────────┘
```

✅ Confirmed   

---

## **5.2 Step 1 — Resolve + Build “to” State**

* Router constructs a `URL` from `locationLike` (string or Location-like object).
* It parses:

  * `pathname = url.pathname + (url.hash || "")`
  * `query = parseQuery(url.search)`
* It calls `resolve(pathname)` → loops through ranked records until `matchOne()` returns a hit. ✅ Confirmed   

Then:

* `toChain = chainFrom(hit.record)`
* `toParams = hit.params`
* `to = { path, params, query, chain, data: [], redirectedFrom: null, state: historyState }` ✅ Confirmed 

---

## **5.3 Step 2 — Guards (global + per-record)**

Guards are evaluated in a strict order:

1. **Global** `beforeEach(to, from)`
2. **Per-record** `beforeLeave(to, from)` for records in `from.chain` that will be left
3. **Per-record** `beforeEnter(to, from)` for records in `to.chain` that are newly entered
4. **Global** `beforeResolve(to, from)`

✅ Confirmed  

### **Guard return semantics**

The guard runner interprets return values like this:

* `false` → cancel navigation
* `"some/path"` → redirect to that path
* `{ redirect: "some/path", replace: true|false }` → redirect with replace option
* anything else → allow

✅ Confirmed 

### **Redirect behavior**

On redirect, the router calls `internalNavigate(redirect, { replace })`, which writes history and re-enters `apply()`. ✅ Confirmed  

### **Popstate cancel behavior**

When a guard cancels during a `"popstate"` navigation, the router tries to push history back to the previous `from.path`. ✅ Confirmed 

> Note
> This is a best-effort reversal. In environments using hash navigation, the underlying history semantics differ. If you need full control, use custom guards + a manual history strategy. ✅ Confirmed (behavior is in code; cross-environment outcome depends on browser)  

---

## **5.4 Step 3 — Loaders (with cooperative scheduling + aborting)**

If navigation is allowed, the router runs `runLoaders(chain, params, query, key)`.

### **Loader execution order**

Loaders run **from root → leaf** (`chain[0]` to `chain[n]`). ✅ Confirmed 

### **Cooperative yield before each loader**

Before each loader call, the router yields using `scheduleSlice(schedule, budgetMs, ...)`:

* `schedule: "raf"` → uses `requestAnimationFrame` when available
* `schedule: "idle"` → uses `requestIdleCallback` when available (with a bounded timeout)
* otherwise → microtask (`Promise.resolve().then(...)`)

✅ Confirmed 

### **Abort semantics**

* A “real navigation” (no external controller) aborts any previous navigation’s controller.
* A prefetch passes an `externalCtrl` so it **does not cancel active navigation**. ✅ Confirmed 

---

## **5.5 Step 4 — Render the chain (layouts compose)**

The router renders from **leaf → root** and wraps child output into parent layouts/components.

For each record:

* `Comp = rec.component || rec.layout || null`
* `Comp({ params, query, data: data[i], children: prev })`
* If the result is a Promise, it is awaited.
* If the output is not a DOM Node, it becomes `document.createTextNode("")`.

✅ Confirmed 

### **Error boundaries**

If a record’s component/layout throws, and `rec.error` exists:

* `Err({ params, query, cause: err, children: null })` is rendered instead.

If no `rec.error` exists, the error is rethrown. ✅ Confirmed 

---

## **5.6 Step 5 — Mount**

If an outlet exists:

* unmount previous route mount
* `mount(RouteView, outlet, {})` where `RouteView()` returns the rendered Node

✅ Confirmed 

> Tip
> Mounting uses RawNode Reactive’s `mount()` engine. That engine can optionally “compile” directives and can patch with a morph engine if present, but the router itself only calls `mount()` / `unmount()`. ✅ Confirmed 

---

## **5.7 Step 6 — Commit + Events + Scroll**

Commit is where the navigation becomes “real”:

* `routeSig.set(next)`
* global snapshot variables update (`_CURRENT_ROUTE`, `_CURRENT_PARAMS`, `_CURRENT_QUERY`)
* emits:

  * `navigate:commit`
  * `navigate:end`
* calls `guards.afterEach(next, from, { reused })` in a try/catch
* calls `restoreScroll(...)`

✅ Confirmed  

---

# **6. Server-Driven SPA Fallback (`serverSpa`) in the Same Model**

When no client route matches:

* If `serverSpaEnabled` is true, the router runs `_applyServerSpa(...)`.
* If disabled, it commits an “empty chain” route state (essentially a client 404 / unknown route state). ✅ Confirmed 

## **6.1 When serverSpa runs**

✅ Confirmed triggers:

* No client match (`hit == null`) AND `serverSpaEnabled` true ✅ Confirmed 
* A caller forces it: `navigate(..., { forceServerSpa: true })` ✅ Confirmed 

## **6.2 What serverSpa commits**

The committed route state is:

```js
{
  path: pathname,
  params: {},
  query: toQuery,
  chain: [],
  data: [],
  redirectedFrom: null,
  state: historyState
}
```

So: server-driven mode intentionally does **not** pretend it matched a client route chain. ✅ Confirmed 

## **6.3 serverSpa still honors guards**

Before fetching, `_applyServerSpa()` runs:

* `beforeEach`
* `beforeResolve`

And it obeys the same redirect/cancel semantics. ✅ Confirmed  

## **6.4 Fetch model**

The router:

* clones the URL
* adds `serverSpaQueryParam=1` **only to the request**
* sends headers:

  * `[serverSpaHeader]: "1"`
  * `X-Requested-With: XMLHttpRequest`
  * `Accept: text/html`
* uses `credentials: "same-origin"`
* uses `AbortController` when available ✅ Confirmed 

If fetch fails (or non-OK response) and `fallbackHardReload` is true, it hard-navigates with `location.href = url.href`. ✅ Confirmed 

## **6.5 Markup handling + script stripping**

The response HTML is parsed into a `<template>`, and:

* a JSON state `<script type="application/json" id="serverSpaStateId">...</script>` is parsed (if present) and merged into globals
* all `<script>` tags are removed from the fragment before DOM application ✅ Confirmed 

> Note
> The router intentionally treats serverSpa responses as **markup-only**. State is extracted from a non-executing JSON script; executable scripts are stripped. ✅ Confirmed 

## **6.6 DOM morphing**

The router tries to load a Live DOM adapter dynamically, then calls:

```js
await adapter.morph(outletEl, wrap, {
  schedule,
  ctx,
  morph: { childrenOnly: true }
});
```

If no adapter exists (or morph throws), it falls back to:

```js
outletEl.replaceChildren(...Array.from(wrap.childNodes));
```

✅ Confirmed 

> Note
> The Live DOM adapter is an external dependency from this module’s perspective (it is dynamically imported). This doc only describes what `createRouter()` requires: a `createLiveDomAdapter()` that yields an object with `morph(...)`. ✅ Confirmed 

## **6.7 Optional post-apply hook**

After serverSpa commits DOM, the router calls:

```js
await serverSpa.afterApply({
  outlet,
  ctx,
  state,
  to,
  from,
  url,
  pathname,
  query,
  navKind
})
```

This hook is also called after *client-route* commits (when `serverSpa` exists), enabling a unified “rehydrate after navigation” integration point. ✅ Confirmed 

---

# **7. Prefetch + Reuse: Why Some Navigations Feel Instant**

Prefetch is implemented as a small SWR-style cache:

* key: `url.pathname + url.search`
* entry: `{ status, expiry, data, ctrl, chain }`
* default TTL: `30_000ms` (30 seconds)
* reuse only happens when:

  * entry is `ready`
  * entry not expired
  * `sameChain(chain, entry.chain)` is true ✅ Confirmed  

`runLoaders()` checks reuse first and skips real loader calls if reuse is valid. ✅ Confirmed 

> Tip
> Loader outputs are stored aligned by index with the route chain, so your layouts and pages can each “own” their own data slice: `data[i]` belongs to `chain[i]`. ✅ Confirmed 

---

# **8. Events: The Router’s Internal Hook Bus**

The router includes a minimal event bus:

* `router.on(name, fn)`
* `router.off(name, fn)`
* internal `emit(name, payload)`

✅ Confirmed 

The router emits the following events:

| Event name            | When it fires                                      | Payload         |
| --------------------- | -------------------------------------------------- | --------------- |
| `navigate:will-leave` | after guards pass, before work begins              | `{ from }`      |
| `navigate:will-enter` | after guards pass, before work begins              | `{ to }`        |
| `navigate:commit`     | after DOM commit (client mount or serverSpa morph) | `{ to, from }`  |
| `navigate:end`        | end of navigation (even on no-match commit)        | `{ to, from? }` |

✅ Confirmed   

> Note
> The module intentionally swallows listener errors (`try/catch` around callbacks). A bad listener will not break routing. ✅ Confirmed 

---

# **9. Scroll Restoration: What It Does (and How to Take Control)**

Scroll restoration is implemented via:

* `saveScroll(key)` → records scroll position keyed by `__rnr_key`
* `restoreScroll(policy, to, from, kind)` → restores based on:

  * a custom function policy, **or**
  * `"manual"` (do nothing), **or**
  * `"auto"` (default behavior)

✅ Confirmed 

Default `"auto"` attempts, in order:

1. for `kind === "popstate"`: restore from `scrollStore.get(from.state.__rnr_key)` if present
2. else if the route has a hash: `#id` or `[name="id"]` → `scrollIntoView()`
3. else: `scrollTo(0, 0)` ✅ Confirmed 

> Tip
> If your app has sophisticated transitions or nested scroll containers, set `scrollRestoration: "manual"` and implement your own restoration policy function. ✅ Confirmed (option is used) 

---

# **10. SSR / Hydration Snapshot: What It Actually Provides**

This module keeps three **module-level globals** updated on navigation:

* `_CURRENT_ROUTE`
* `_CURRENT_PARAMS`
* `_CURRENT_QUERY`

And exports snapshot helpers:

* `getRouterSnapshot()` → returns `{ current, params, query }`
* `restoreRouterState(snap)` → assigns those globals back

✅ Confirmed 

> Note
> This is not a full router “rehydration” system. It is a small bridge for code that needs to read a stable snapshot of the last committed route state (especially when integrating with SSR/hydration workflows). ✅ Confirmed (scope is exactly what’s implemented) 

---

# **11. Worked Example: Visualizing Chain + Data Alignment**

This example shows how a parent layout and a leaf page receive aligned loader data.

```js
import { createRouter } from "./router/createRouter.js";
import { h } from "./libs/core.js";

// parent layout
function AppLayout({ children, data }) {
  // data belongs to THIS record's loader result
  return h("div", null,
    h("header", null, "Layout data: ", JSON.stringify(data)),
    h("main", null, children)
  );
}

// leaf page
function UserPage({ params, data }) {
  return h("div", null,
    h("h1", null, "User ", params.id),
    h("pre", null, JSON.stringify(data, null, 2))
  );
}

const routes = [
  {
    path: "/users",
    layout: AppLayout,
    load: async ({ signal }) => {
      // pretend "layout data" (navigation chrome, feature flags, etc.)
      return { layoutLoadedAt: Date.now() };
    },
    children: [
      {
        path: ":id",
        component: UserPage,
        load: async ({ params, signal }) => {
          // pretend page data
          return { userId: params.id, loadedAt: Date.now() };
        }
      }
    ]
  }
];

const router = createRouter(routes, { outletId: "__app__" });
router.start();
```

What happens internally:

* `/users/:id` matches leaf record
* `chainFrom(leaf)` produces `[ "/users" record, "/users/:id" record ]`
* `runLoaders()` produces `data[0]` for the layout record, and `data[1]` for the page record
* `renderChain()` composes leaf → root, passing `children` upward ✅ Confirmed behavior  

---

# **12. Chapter Summary**

You now have the correct internal model:

* **Matcher compiles + ranks** routes into records, then resolves by scanning best-first.
* A match becomes a **chain**, which is the backbone for:

  * per-record guards (enter/leave)
  * per-record loaders (data aligned by chain index)
  * nested layout composition (leaf → root)
* `routeSig` is the reactive truth; commit happens after mount/morph.
* `serverSpa` is a **fallback navigation engine** that still respects guards and commits route state, but does not synthesize a chain.
* Prefetch is SWR-like and only reuses data when chain identity matches and TTL is valid.

✅ Confirmed overall model    

---

# 🎉 **CHAPTER 3 COMPLETE**

Reply: **“Begin Chapter 4”** to continue.
