# **RawNode Reactive — `createRouter.js` Documentation**

## **CHAPTER 15 — Reference Appendix: Events, State Shapes, and Terminology**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Appendix Overview**

This appendix is the “hard reference” for **what the router emits, stores, and expects**—with concrete shapes you can rely on when integrating:

* analytics / logging
* SSR → hydration snapshots
* guard composition
* prefetch + SWR-style reuse
* server-driven SPA (“serverSpa”) DOM morph flows
* scroll restoration + history state keys

Everything below is **derived directly from the module source** and its internal dependencies. ✅ Confirmed claims are backed by code citations.

---

# **2. Core Runtime State Shapes**

## **2.1 Route State Object**

The router stores its current navigation result in a single signal (`routeSig`). The initial shape is:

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

✅ Confirmed: initial `routeSig` value includes these fields. 

### **Field Reference**

|            Field | Type                                 | Meaning                                        | Notes                                                                                                                 |   |        |
| ---------------: | ------------------------------------ | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | - | ------ |
|           `path` | `string`                             | Current URL **pathname + hash**                | `path` does **not** include `?query` (query is separate). ✅ Confirmed: pathname is built as `url.pathname + (url.hash |   | "")`.  |
|         `params` | `Record<string,string>`              | Params extracted by matcher (`:id`, `*`, etc.) | For serverSpa / no-match routes, params is `{}`. ✅ Confirmed.                                                         |   |        |
|          `query` | `Record<string, string \| string[]>` | Parsed query string                            | Duplicates become arrays. ✅ Confirmed by `parseQuery()`.                                                              |   |        |
|          `chain` | `RouteRecord[]`                      | Matched record chain from root → leaf          | Empty for serverSpa + no-match. ✅ Confirmed.                                                                          |   |        |
|           `data` | `any[]`                              | Loader results aligned to `chain` indices      | Always same length as `chain` during client-route navigation. ✅ Confirmed: loader loop pushes one entry per record.   |   |        |
| `redirectedFrom` | `string \| null`                     | Reserved field for redirect provenance         | **Not set anywhere** in this module; always `null` in constructed states. ✅ Confirmed.                                |   |        |
|          `state` | `any`                                | History state object                           | Carries `__rnr_key` used for scroll restore. ✅ Confirmed.                                                             |   |        |

---

## **2.2 Query Parsing Shape (`parseQuery`)**

`parseQuery(qs)` builds a plain object using `URLSearchParams`:

* first occurrence: `out[k] = v`
* repeated keys: `out[k]` becomes an array `["a","b"]`

✅ Confirmed behavior. 

Example (copy/paste runnable in-browser):

```js
// given: ?tag=a&tag=b&q=hello
// result:
{
  tag: ["a", "b"],
  q: "hello"
}
```

---

# **3. SSR / Hydration Snapshot Contract**

The module maintains **three module-level globals** for SSR/hydration continuity:

* `_CURRENT_ROUTE`
* `_CURRENT_PARAMS`
* `_CURRENT_QUERY`

They are updated in these situations:

* client route match + mount commit ✅ Confirmed 
* no match (404/empty state) ✅ Confirmed 
* serverSpa apply commit ✅ Confirmed 

---

## **3.1 `getRouterSnapshot()`**

### **Signature**

```js
getRouterSnapshot(): {
  current: any,
  params: object,
  query: object
}
```

✅ Confirmed export + returned keys. 

### **Meaning**

* `current` is the **last committed** route state object (or `null` before any commit).
* `params` / `query` are convenience mirrors of the current route state.

> Note
> This snapshot is **not** the same as the reactive `router.route()` signal. It’s a **plain object** intended for SSR/hydration handoff. ✅ Confirmed by separate global storage + export. 

---

## **3.2 `restoreRouterState(snap)`**

### **Signature**

```js
restoreRouterState(snap: { current, params, query }): void
```

✅ Confirmed export + assignments. 

### **Behavior**

* If `snap` is falsy, it returns immediately.
* Otherwise, it overwrites `_CURRENT_ROUTE/_CURRENT_PARAMS/_CURRENT_QUERY`.

---

# **4. Router Event Bus: Names + Payload Schemas**

The router includes a lightweight event bus:

* `router.on(name, fn)` adds listener
* `router.off(name, fn)` removes listener
* internal `emit(name, payload)` calls listeners and **swallows listener errors**

✅ Confirmed. 

> Tip
> This bus is designed for **observability**, not control flow. It does not support “cancel” from listeners (use guards for cancellation).

---

## **4.1 Event List**

### ✅ Confirmed emitted events (exact strings)

| Event                 | When it fires                                              | Payload                                                          |
| --------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------- |
| `navigate:will-leave` | After guards pass, before loaders/mount/morph              | `{ from }` ✅ Confirmed                                           |
| `navigate:will-enter` | After guards pass, before loaders/mount/morph              | `{ to }` ✅ Confirmed                                             |
| `navigate:commit`     | After route state is committed (client route or serverSpa) | `{ to, from }` ✅ Confirmed                                       |
| `navigate:end`        | End of navigation (including no-match and serverSpa)       | `{ to, from }` (or `{ to }` in one no-match branch) ✅ Confirmed  |

> Warning
> There is one no-match branch that emits `navigate:end` with `{ to: routeSig() }` and **no `from` key**. If you depend on `from`, guard it. ✅ Confirmed. 

---

## **4.2 Subscription Example**

```js
import { createRouter } from "./router/createRouter.js";

const router = createRouter([], { outletId: "__app__" });

router
  .on("navigate:will-enter", ({ to }) => {
    console.log("→ will enter:", to.path);
  })
  .on("navigate:commit", ({ to, from }) => {
    console.log("✓ committed:", { from: from?.path, to: to.path });
  })
  .on("navigate:end", ({ to }) => {
    console.log("• end:", to.path);
  });

router.start();
```

✅ Confirmed: `on()` returns `api` for chaining. 

---

# **5. Guard Return Shapes**

Guards are powered by `createGuards().runGuard(fn, to, from)`.

✅ Confirmed guard interpretation rules. 

## **5.1 What a Guard May Return**

| Guard return                              | Meaning                       | Router effect                                                              |
| ----------------------------------------- | ----------------------------- | -------------------------------------------------------------------------- |
| `false`                                   | Cancel navigation             | Router stops. ✅ Confirmed: `res === false` → `{ ok:false, cancel:true }`.  |
| `"path"`                                  | Redirect                      | Router navigates to that string. ✅ Confirmed.                              |
| `{ redirect: "path", replace?: boolean }` | Redirect (optionally replace) | Router navigates with replace if `replace:true`. ✅ Confirmed.              |
| anything else / `undefined`               | Allow                         | `{ ok:true }`. ✅ Confirmed.                                                |
| throws                                    | Guard error                   | `onError` hook invoked (if set); navigation stops. ✅ Confirmed.            |

---

## **5.2 Popstate Revert Behavior**

When navigation was triggered by a history event (`navKind === "popstate"`) and a guard blocks navigation, the router attempts to revert the URL by pushing the previous `from.path` back into history.

✅ Confirmed in multiple guard failure branches. 

---

# **6. Prefetch Cache: Entry Shape + Results**

The router’s prefetch layer is created via `createPrefetch(...)` and exposed as `router.prefetch(path, opt)` (which delegates to `prefetch.prefetch`). ✅ Confirmed in router implementation. 

✅ Confirmed prefetch module behavior. 

## **6.1 Cache Entry Shape**

Internally, `createPrefetch` stores:

```js
{
  status: "running" | "ready",
  ctrl: AbortController | null,
  expiry: number,        // Date.now() + ttl
  data: any[] | null,    // loader results
  chain: RouteRecord[]   // chain snapshot used for safe reuse
}
```

✅ Confirmed by cache write in `prefetch()`. 

---

## **6.2 Prefetch Result Shapes**

`prefetch(path, opt?)` returns an object such as:

* `{ ok:true, skipped:true }` (poor network, unless `force:true`) ✅ Confirmed 
* `{ ok:true, reused:true }` (fresh cache hit) ✅ Confirmed 
* `{ ok:true, inflight:true }` (already running) ✅ Confirmed 
* `{ ok:false, reason:"no-match" }` (no route match) ✅ Confirmed 
* `{ ok:false, error }` (loader error) ✅ Confirmed 
* `{ ok:true, reused:false }` (successful new prefetch) ✅ Confirmed 

Default TTL is `30_000ms`. ✅ Confirmed. 

---

## **6.3 Loader Reuse on Navigation**

During navigation, loaders call `prefetch.reuseIfFresh(reuseKey, chain)` and reuse data only if:

* cache is `ready`
* not expired
* **chain matches** via `sameChain(chain, e.chain)`

✅ Confirmed reuse rule. 

---

# **7. History State + Scroll Restoration Reference**

## **7.1 The `__rnr_key` History State Field**

The history driver (`createHistory`) generates a key and writes it into `history.state.__rnr_key` (history mode) so the router can associate scroll positions with entries.

✅ Confirmed: `write()` builds `nextState = { ...state, __rnr_key: state.__rnr_key || newKey() }`. 

---

## **7.2 Router `internalNavigate()` State Merge**

Before writing history, the router merges:

* user-provided `navOpts.state`
* a `__rnr_key` copied from the **current** `history.state.__rnr_key` (or `null`)

✅ Confirmed. 

> Note
> The history driver will still ensure a key exists in history mode (it generates one if missing). ✅ Confirmed. 

---

## **7.3 Scroll Store + Restore Rules**

The router keeps an internal `scrollStore: Map<__rnr_key, {x,y}>`:

* `saveScroll(key)` stores current scroll offsets ✅ Confirmed 
* `restoreScroll()`:

  1. If `opts.scrollRestoration` is a function → calls it ✅ Confirmed 
  2. If `"manual"` → does nothing ✅ Confirmed 
  3. If `kind === "popstate"` and `from.state.__rnr_key` exists → restores saved scroll ✅ Confirmed 
  4. Else if URL has `#hash` → scrolls element into view ✅ Confirmed 
  5. Else → scrolls to top ✅ Confirmed (continued in function body) 

---

# **8. Route Matching & Record Terminology**

The router’s matcher supports these patterns:

* static segments (`/about`)
* params (`/:id`)
* optional params (`/:id?`)
* trailing splat (`*`)
* catch-all (`(.*)`)

✅ Confirmed from matcher module description + compiler. 

## **8.1 Matching Result Shape**

`matchOne(path, record)` returns either `null` or:

```js
{ record, params }
```

where `params` values are decoded via `decodeURIComponent(...)`. ✅ Confirmed. 

---

## **8.2 Chain Shape**

`chainFrom(record)` builds a chain from root → leaf via `.parent`. ✅ Confirmed. 

This chain is what `route.chain` stores during a successful client-side match. ✅ Confirmed. 

---

## **8.3 Ranking (Why Some Routes Win)**

Records are sorted by:

1. higher segment score (static > dynamic > optional > splat/catch-all)
2. then longer path length

✅ Confirmed by `segScore()`, `rankPath()`, and `buildRecords().sort(...)`. 

---

# **9. Router Signals Appendix (`signals.js`)**

`createRouter()` installs the route signal into a module-level singleton via `_installRouteSig(routeSig)`. ✅ Confirmed. 

The router also exposes the same signal instance as `router.route`. ✅ Confirmed. 

Separately, `signals.js` exports helpers:

* `useRoute()` → returns `_routeSig`
* `useParams()` → returns a signal that tries to subscribe to route updates
* `useQuery()` → same idea for query

✅ Confirmed exports and behavior. 

> Warning
> `useParams()` / `useQuery()` only update if `_routeSig.subscribe` exists. They check ` _routeSig.subscribe && _routeSig.subscribe(...)`. ✅ Confirmed. 
> In the provided `signal()` implementation, the returned callable signal does **not** define `.subscribe`. That means these helpers may produce a signal that never updates in this code snapshot.
> **Safe alternative:** use the reactive engine directly:
>
> ```js
> import { effect } from "../libs/reactivity.js";
>
> effect(() => {
>   const r = router.route();       // dependency tracked
>   console.log(r.path, r.params);  // reacts on navigation
> });
> ```

---

# **10. ServerSpa Reference: Request/Response Expectations**

This module contains a server-driven SPA mode (`opts.serverSpa`) that fetches HTML and morphs an outlet.

## **10.1 Publicly Exposed “ServerSpa Capability”**

The router API exposes:

* `router.serverSpaEnabled` (boolean)
* `router.serverSpa` (object or `null`) with:

  * `queryParam`
  * `header`
  * `stateId`

✅ Confirmed API exposure. 

---

## **10.2 Request Contract**

When applying serverSpa, the router:

1. Creates a request URL equal to the navigation URL.
2. Adds `serverSpaQueryParam` (default `__raw_spa_mode=1`) **only to the request**.
3. Sends request headers including:

   * `[serverSpaHeader] = "1"` (default header name `X-RawPress-SPA`)
   * `"X-Requested-With": "XMLHttpRequest"`
   * `Accept: "text/html"`
4. Uses `credentials: "same-origin"`.
5. Uses `AbortController` when available.

✅ Confirmed. 

---

## **10.3 Response + State Extraction**

After fetching HTML:

* It parses HTML into `<template>`.
* It optionally applies head updates using a template marker `#__RAWPRESS_SPA_HEAD__`:

  * removes prior `[data-rawpress-spa-head]`
  * updates `<title>` if present
  * moves `<link>` and `<style>` into `<head>`
  * removes the template marker

✅ Confirmed. 

It then extracts JSON state from `#${serverSpaStateId}` (default `#__RAWNODE_STATE__`) and merges:

* `state.ctx` into `globalThis.__RAW_STATE__`
* full state object into `globalThis.__RAWNODE_STATE__`

✅ Confirmed. 

Finally, it strips all `<script>` nodes from the fetched fragment before morphing to prevent execution. ✅ Confirmed. 

---

# **11. Glossary (Router-Specific Terms)**

### **Base (`opts.base`)**

A path prefix used for matching only. Matching strips `base` from the URL before running the matcher. The committed `route.path` still stores the full URL pathname. ✅ Confirmed matching strip logic. 

### **Record**

A compiled route definition with:

* `fullPath`, `component/layout/error`, `load`, `beforeEnter/beforeLeave`, etc. ✅ Confirmed in matcher record builder. 

### **Chain**

An array of records from root → matched leaf. Used for:

* loader execution order
* nested layout rendering
* determining leave/enter guards. ✅ Confirmed chain usage. 

### **Loader**

`record.load({ params, query, signal })` called sequentially for each chain record. ✅ Confirmed signature. 

### **Outlet**

The DOM element where the router mounts the final rendered chain (client routes) or morphs fetched HTML (serverSpa). ✅ Confirmed usage. 

### **serverSpa**

A fallback navigation mode that fetches server-rendered markup and morphs it into the outlet when no client route matches (or when forced). ✅ Confirmed routing behavior. 

---

# **12. Chapter Summary**

In this appendix you now have:

* the **exact route state shape**
* the **SSR snapshot contract**
* the **confirmed emitted event names + payloads**
* the **guard return contract**
* the **prefetch cache + result shapes**
* the **history/scroll key (`__rnr_key`) semantics**
* the **pattern language + chain terminology**
* the **serverSpa request/response expectations**

---

Reply: **“Begin Chapter 16”** to continue.
