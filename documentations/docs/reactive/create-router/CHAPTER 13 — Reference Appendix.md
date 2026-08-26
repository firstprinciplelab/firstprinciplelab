# **RawNode Reactive — `createRouter.js` Documentation**

## **CHAPTER 13 — Reference Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What This Appendix Contains**

This appendix is a **compact reference** for the “shared language” of `createRouter.js`: event names, state shapes, guard return contracts, server-driven SPA conventions, and a few “internal keys” you’ll see in history/state and DOM. Everything here is based on the module’s runtime behavior and the zero-dependency internal modules it calls into. 

> Note
> This appendix intentionally focuses on **reference material** (things you look up while building). It does **not** re-teach routing. Use earlier chapters for mental model, API, and recipes.

---

# **2. Glossary**

### **Route Record**

A compiled route definition produced from your `userRoutes`. Records are built and ranked by `buildRecords()` and matched by `matchOne()`. A record includes `fullPath`, `load`, `component/layout`, `beforeEnter/beforeLeave`, etc. 

### **Match**

A match result returned by the matcher: `{ record, params }`. `params` values are **decoded strings**. 

### **Chain**

An ordered list of route records from root → leaf, created by `chainFrom(hit.record)`. This is what the router renders (nested layouts) and loads (per-record `load()`). 

### **`routeSig` / `router.route`**

A reactive signal holding the “current navigation result” shape (path/params/query/chain/data/state). It’s installed globally for `useRoute()` via `_installRouteSig(routeSig)`. 

### **Outlet**

The DOM element where the router mounts the rendered chain (client routes), or where server-driven navigation morphs content (serverSpa). Default lookup is `opts.outlet` or `document.getElementById(opts.outletId || "__app__")`. 

### **Navigation Kind (`navKind`)**

A string describing why navigation is happening:

* `"start"` — initial router start (first resolve)
* `"navigate"` — programmatic navigation via router
* `"popstate"` — back/forward navigation via history driver
  These are passed into `apply()` and influence scroll restoration + serverSpa initial behavior. 

### **Server-Driven SPA (`serverSpa`)**

An optional mode where **unmatched client routes** (or forced navigations) are resolved by fetching markup from the server (with a special header/query param) and morphing the outlet. 

### **History Key (`__rnr_key`)**

A state key used by scroll restoration to remember scroll positions. In `history.js`, it’s generated if absent: `__rnr_key: (state && state.__rnr_key) || newKey()`. 

---

# **3. Canonical State Shapes**

## **3.1 Route State (`router.route()`)**

The route signal is initialized with this shape (before `start()` resolves): 

```js
{
  path: "",
  params: {},
  query: {},
  chain: [],
  data: [],
  redirectedFrom: null,
  state: null,
}
```

After a navigation, the router commits a *new* object with the same keys (with values filled based on match/load/mount). In the “no match” client-router case, it commits an “empty chain” state: `{ chain: [], data: [], params: {} }`. 

### **Field meanings**

| Field            | Type                                 | Meaning                                                                                                                  |   |               |   |                                   |
| ---------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ | - | ------------- | - | --------------------------------- |
| `path`           | `string`                             | `url.pathname + url.hash` (hash kept as part of “path” for matching + anchor behavior).                                  |   |               |   |                                   |
| `params`         | `Record<string,string>`              | Decoded path params from matcher.                                                                                        |   |               |   |                                   |
| `query`          | `Record<string, string \| string[]>` | Query parsed via `URLSearchParams`. Duplicate keys accumulate into arrays.                                               |   |               |   |                                   |
| `chain`          | `Array<RouteRecord>`                 | Root→leaf chain (layouts + leaf route). Empty for serverSpa or no-match state.                                           |   |               |   |                                   |
| `data`           | `any[]`                              | Loader results aligned with `chain` indexes. Empty for serverSpa or no-match state.                                      |   |               |   |                                   |
| `redirectedFrom` | `null`                               | Present in state shape, but this module currently only sets `null`. (✅ Confirmed behavior: always `null` in this file.)  |   |               |   |                                   |
| `state`          | `object \| null`                     | History state object: `navState                                                                                          |   | history.state |   | {}`. Often includes `__rnr_key`.  |

> Tip
> Because `path` includes `hash`, **`#section` changes** can be part of route matching and also drive scroll-to-anchor behavior.

---

## **3.2 Router Snapshot (`getRouterSnapshot()` / `restoreRouterState()`)**

The module maintains SSR/hydration-friendly globals:

* `_CURRENT_ROUTE`
* `_CURRENT_PARAMS`
* `_CURRENT_QUERY` 

### `getRouterSnapshot()`

```js
import { getRouterSnapshot } from "./router/createRouter.js";

const snap = getRouterSnapshot();
// { current, params, query }
```

Returned shape: 

```js
{
  current: _CURRENT_ROUTE,   // object | null
  params: _CURRENT_PARAMS,   // object
  query: _CURRENT_QUERY,     // object
}
```

### `restoreRouterState(snap)`

```js
import { restoreRouterState } from "./router/createRouter.js";

restoreRouterState(snap);
```

Behavior: best-effort assignment only; if `snap` is falsy it no-ops. 

> Note
> These globals are updated on:
>
> * successful client-route commits (after mount) 
> * no-match commits (404/empty chain) 
> * serverSpa commits (including start-without-fetch) 

---

# **4. Router Events Reference**

`createRouter()` contains a minimal event bus:

* `router.on(name, fn)`
* `router.off(name, fn)`
* internal `emit(name, payload)` (swallows listener errors) 

## **4.1 Event Names (✅ Confirmed)**

The module emits the following string event names:

1. `navigate:will-leave`
2. `navigate:will-enter`
3. `navigate:commit`
4. `navigate:end` 

## **4.2 Payload Shapes**

### `navigate:will-leave`

Emitted after guards pass but **before** loader/mount (client routes) or **before** fetch/morph (serverSpa). 

Payload:

```js
{ from }
```

### `navigate:will-enter`

Emitted at the same phase as `will-leave`, with “to”. 

Payload:

```js
{ to }
```

> Note
> In serverSpa, `to` is the “nextState” with `chain: []` and `params: {}`. 

### `navigate:commit`

Emitted after commit:

* client routes: after mount + `routeSig.set(next)` 
* serverSpa: after morph + `routeSig.set(nextState)` 

Payload:

```js
{ to, from }
```

### `navigate:end`

Emitted at the end of navigation:

* client routes: after `afterEach` + scroll restore call scheduling 
* serverSpa: after `afterEach` + scroll restore call scheduling 

Payload (common case):

```js
{ to, from }
```

**Important edge case (✅ Confirmed):** the “no client match + serverSpa disabled” branch emits `navigate:end` with `{ to: routeSig() }` **without `from`**. 

---

## **4.3 Minimal Event Logger (copy/paste)**

```js
import { createRouter } from "./router/createRouter.js";

const router = createRouter([], { outletId: "__app__" });

router
  .on("navigate:will-leave", ({ from }) => console.log("will-leave", from))
  .on("navigate:will-enter", ({ to }) => console.log("will-enter", to))
  .on("navigate:commit", ({ to, from }) => console.log("commit", { to, from }))
  .on("navigate:end", (p) => console.log("end", p));

router.start();
```

---

# **5. Guard Contract Reference**

Guards are powered by `createGuards().runGuard(fn, to, from)`. The contract is simple and intentionally “string-friendly”. 

## **5.1 Supported Return Values (✅ Confirmed)**

A guard may:

| Guard return                                    | Meaning                        | Router behavior                                                |
| ----------------------------------------------- | ------------------------------ | -------------------------------------------------------------- |
| `true` / `undefined` / any non-special value    | allow navigation               | continues                                                      |
| `false`                                         | cancel navigation              | router stops navigation (and in popstate tries to revert URL)  |
| `"/somewhere"`                                  | redirect (string)              | router navigates to that string path                           |
| `{ redirect: "/somewhere", replace?: boolean }` | redirect with optional replace | router navigates, optionally replacing history                 |
| throws                                          | error path                     | `onError(err, {to, from})` if installed; navigation cancels    |

## **5.2 Where Guards Run (routing phases)**

### Global guards

* `beforeEach`
* `beforeResolve`
* `afterEach` (runs after commit) 

### Per-route guards

* `beforeLeave` — called on route records that are in `from.chain` but not in `to.chain` 
* `beforeEnter` — called on route records newly entering `to.chain` 

---

# **6. Server-Driven SPA Reference**

This section is the “wire contract”: what the router sends/reads/patches when `serverSpa` is enabled.

## **6.1 Default Identifiers (✅ Confirmed)**

When `opts.serverSpa` is present (and `enabled !== false`), the router uses defaults unless overridden: 

| Key                    |               Default | Used for                                               |
| ---------------------- | --------------------: | ------------------------------------------------------ |
| `serverSpa.header`     |    `"X-RawPress-SPA"` | Request header set to `"1"` for serverSpa fetches      |
| `serverSpa.queryParam` |    `"__raw_spa_mode"` | Added to the *request URL* (not the browser URL)       |
| `serverSpa.stateId`    | `"__RAWNODE_STATE__"` | ID of `<script type="application/json">` for SSR state |

## **6.2 Fetch Conventions (request side)**

ServerSpa fetch:

* Adds query param `__raw_spa_mode=1` to the request URL
* Sends headers:

  * `[serverSpaHeader]: "1"`
  * `"X-Requested-With": "XMLHttpRequest"`
  * `Accept: "text/html"`
* Uses `credentials: "same-origin"`
* Uses `AbortController` when available 

Failure behavior:

* On fetch error or non-OK response, it optionally falls back to `location.href = url.href` if `fallbackHardReload !== false` (default is true). 

## **6.3 State Extraction (response side)**

If fetched HTML contains an element matching `#${serverSpaStateId}` (default `#__RAWNODE_STATE__`) with JSON content, the router parses it and merges into globals:

* `globalThis.__RAW_STATE__` merges `state.ctx`
* `globalThis.__RAWNODE_STATE__` merges whole payload 

> Warning
> The router swallows JSON parse errors for this state blob (best-effort). If you rely on SSR payload, validate your JSON generation.

## **6.4 Script Stripping (XSS hardening + “markup-only” expectation)**

After parsing state, the router removes all `<script>` elements from the fetched fragment before morphing/patching. 

## **6.5 Optional Head Injection (`#__RAWPRESS_SPA_HEAD__`)**

If the fetched markup contains a template section with id `__RAWPRESS_SPA_HEAD__`, the router:

* removes old head nodes with `[data-rawpress-spa-head]`
* updates `document.title` if a `<title>` is present
* moves `<link>` and `<style>` from that template into `<head>` and marks them `data-rawpress-spa-head="1"`
  (✅ Confirmed behavior; implemented in-file.) 

## **6.6 Link Capture Rules (serverSpa “drive”)**

When `serverSpa.captureLinks !== false` (default true) and serverSpa is enabled, `start()` installs a capture-phase click listener on:

* `serverSpa.driveRoot` (selector or element), else `document` 

It intercepts links only when:

* primary click (button 0), no modifier keys
* closest `a[href]` exists
* not `download`
* `target` is absent or `_self`
* no `data-no-spa` and no `data-no-reactive`
* same origin
* not `/wp-admin*` and not `/wp-login*`
* not “hash-only navigation” on same path+search (lets browser scroll) 

When intercepted, it calls:

```js
internalNavigate(u.pathname + u.search + u.hash);
```



## **6.7 `afterApply` Hook Payload**

If `serverSpa.afterApply` is a function, it is awaited after commit in:

* serverSpa morph flow
* client-route flow (yes, it runs there too if `serverSpa` exists) 

ServerSpa flow payload includes:

```js
{
  outlet: outletEl,
  ctx: globalThis.__RAW_STATE__ || {},
  state: globalThis.__RAWNODE_STATE__ || null,
  to: nextState,
  from,
  url,
  pathname,
  query: toQuery,
  navKind,
}
```



Client-route flow payload is equivalent but uses `outlet` variable (the mount target) and `to: next`. 

---

# **7. Scheduling Reference**

This router uses **cooperative scheduling** for loaders (and passes scheduling into serverSpa morph adapter).

## **7.1 `opts.schedule` Modes (✅ Confirmed)**

`scheduleSlice(mode, budgetMs, fn)` behavior: 

| `opts.schedule`                       | Behavior                                                                                   |
| ------------------------------------- | ------------------------------------------------------------------------------------------ |
| `"raf"`                               | Uses `requestAnimationFrame(() => fn())` when available                                    |
| `"idle"`                              | Uses `requestIdleCallback(() => fn(), { timeout: clamp(4..50, budgetMs) })` when available |
| anything else (default `"microtask"`) | Uses `Promise.resolve().then(fn)`                                                          |

## **7.2 `opts.budgetMs` (✅ Confirmed)**

`budgetMs` default is `7` (integer), and is only directly used to compute idle timeout clamp. 

> Tip
> The loader loop yields **before each loader** (`await new Promise(res => scheduleSlice(...))`), so “microtask” still yields between loaders (it just yields to the microtask queue). This is a good default for responsiveness.

---

# **8. Internal Keys & Globals Cheat Sheet**

## **8.1 DOM attributes / ids used by serverSpa**

| Identifier                         | Where           | Meaning                                               |
| ---------------------------------- | --------------- | ----------------------------------------------------- |
| `#__RAWPRESS_SPA_HEAD__`           | fetched HTML    | template container for per-page head nodes (optional) |
| `[data-rawpress-spa-head]`         | document head   | marker for nodes injected from SPA head template      |
| `data-no-spa` / `data-no-reactive` | anchor elements | opt-out of link capture                               |
| `#__RAWNODE_STATE__` (default)     | fetched HTML    | JSON script id for SSR state extraction               |

(Defaults and link capture conditions are defined in `createRouter.js`.) 

## **8.2 Request markers**

| Identifier |                 Default | Where                           |
| ---------- | ----------------------: | ------------------------------- |
| header     | `"X-RawPress-SPA": "1"` | serverSpa fetch request headers |
| query      |      `__raw_spa_mode=1` | added to request URL only       |



## **8.3 Global state targets**

| Global                         | Written by         | Purpose                                |
| ------------------------------ | ------------------ | -------------------------------------- |
| `globalThis.__RAW_STATE__`     | `_mergeSpaState()` | merges `state.ctx` from server payload |
| `globalThis.__RAWNODE_STATE__` | `_mergeSpaState()` | merges entire server payload           |



## **8.4 History state key**

* Generated in `history.js` when writing history entries (history-mode) 
* Seeded in `createRouter` navigation state: `__rnr_key: (history.state && history.state.__rnr_key) || null` 

> Note
> In hash mode, `history.state` is not updated on hash writes (commented in `history.js`), so `__rnr_key` may not be present in `router.route().state` unless you manage it yourself. 

---

# **9. Summary**

You now have a single place to look up:

* the router’s **canonical route state shape** and snapshot globals 
* **event names + payloads** for integration hooks 
* **guard return semantics** (cancel/redirect/replace/error) 
* the serverSpa **wire contract** (headers/query/state id, link capture rules, `afterApply` payload) 
* scheduling modes and what they actually do at runtime 

---

Reply: **“Begin Chapter 14”** to continue.
