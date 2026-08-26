# **RawNode Reactive — createRouter.js Documentation**

## **CHAPTER 5 — API Reference**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What This Chapter Covers**

This chapter is the definitive reference for the **public API** exposed by:

* `resources/assets/js/reactive/router/createRouter.js`

It documents:

* Every **export** from the module
* The full **router instance API** returned by `createRouter(...)`
* **Runtime behavior** (side effects, error behavior, browser assumptions)
* Copy/paste examples you can run in a browser ES module context

> Note
> This router is written as a **browser-first module** (`/* eslint-env browser */`) and directly uses `window`, `document`, `history`, `location`, `fetch`, and `URL`. You can still *integrate* it into SSR/hydration flows, but `createRouter()` itself is not “server-safe” by default.

---

# **2. Export Surface (Complete List)**

The module exports exactly three named exports:

| Export               | Type       | Purpose                                                                                                   | Stable?                                        |
| -------------------- | ---------- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `createRouter`       | `function` | Creates a router instance (matching, guards, loaders, mount/render, optional server-driven SPA fallback). | ✅ Confirmed                                    |
| `getRouterSnapshot`  | `function` | Reads a module-level snapshot of the current route/params/query for SSR/hydration interop and debugging.  | 🧪 Experimental (explicit “SSR/Hydration fix”) |
| `restoreRouterState` | `function` | Restores the module-level snapshot (does **not** navigate or update `router.route`).                      | 🧪 Experimental (explicit “SSR/Hydration fix”) |

---

# **3. `createRouter(userRoutes, opts?)`**

## **3.1 Signature**

```js
export function createRouter(userRoutes, opts = {}) => Router
```

## **3.2 Parameters**

### **`userRoutes`**

**Type:** `Array<RouteDef>`
**Default:** `[]` (internally `userRoutes || []`)
**Required:** No

A route definition list compiled by `matcher.js` into flattened, ranked records.

#### Route definition shape (supported keys)

| Key           | Type         | Default | Meaning                                       | Notes                                                                                 |   |          |
| ------------- | ------------ | ------- | --------------------------------------------- | ------------------------------------------------------------------------------------- | - | -------- |
| `path`        | `string`     | `""`    | Route path pattern.                           | Supports static segments, `:param`, `:param?`, `*`, `(.*)` (see matcher notes below). |   |          |
| `component`   | `function`   | `null`  | View function for this record.                | Must return a DOM `Node` (or a `Promise<Node>`).                                      |   |          |
| `layout`      | `function`   | `null`  | Alias/alternate to `component`.               | The router uses `component                                                            |   | layout`. |
| `error`       | `function`   | `null`  | Error boundary component for render failures. | Receives `{ params, query, cause, children:null }`.                                   |   |          |
| `load`        | `function`   | `null`  | Data loader for this record.                  | Called as `await load({ params, query, signal })`.                                    |   |          |
| `beforeEnter` | `function`   | `null`  | Per-record “enter” guard.                     | Runs if record is newly entered in the chain.                                         |   |          |
| `beforeLeave` | `function`   | `null`  | Per-record “leave” guard.                     | Runs if record is removed from the chain.                                             |   |          |
| `children`    | `RouteDef[]` | `null`  | Nested routes.                                | Nested `children` are flattened; parent pointers build the chain.                     |   |          |

#### Matcher notes (important)

✅ Confirmed behavior from `matcher.js`:

* A record’s `fullPath` is computed by joining parent + child (unless child starts with `/`).
* Patterns support:

  * `:id` (required param)
  * `:id?` (optional param)
  * trailing `*` (splat, trailing only)
  * trailing `(.*)` (catch-all)
* Params are `decodeURIComponent(...)`’d during match.

---

### **`opts`**

**Type:** `object`
**Default:** `{}`
**Required:** No

This configures:

* history mode (`history` vs `hash`)
* base path stripping
* mounting outlet
* cooperative scheduling for loaders
* scroll restoration
* optional “server-driven SPA” fallback (RawPress/RawNode View integration)

#### Options reference table (complete keys used by this module)

| Option              | Type                               |                              Default | Meaning                                                       | Notes                                                      |                                                    |
| ------------------- | ---------------------------------- | -----------------------------------: | ------------------------------------------------------------- | ---------------------------------------------------------- | -------------------------------------------------- |
| `base`              | `string`                           |                                 `""` | Base path prefix to strip before matching.                    | Normalized by `normalizeBase()` (trailing slash removed).  |                                                    |
| `mode`              | `"history"` | `"hash"`             |                          `"history"` | History driver mode.                                          | Passed to `createHistory(...)`.                            |                                                    |
| `hashFallback`      | `boolean`                          |                               `true` | If History API missing, fall back to hash routing.            | Router passes `opts.hashFallback !== false`.               |                                                    |
| `outlet`            | `Element \| string \| null`        | `document.getElementById("__app__")` | Where route content mounts.                                   | String works because `mount()` accepts a selector string.  |                                                    |
| `outletId`          | `string`                           |                          `"__app__"` | Fallback outlet DOM id.                                       | Used when `opts.outlet` isn’t provided.                    |                                                    |
| `schedule`          | `"microtask"` | `"raf"` | `"idle"` |                        `"microtask"` | Cooperative scheduling mode for loaders and morph scheduling. | Used by `scheduleSlice(...)` and server SPA morph adapter. |                                                    |
| `budgetMs`          | `number`                           |                                  `7` | Time budget used for cooperative slicing.                     | Coerced to int via `                                       | 0`. Also influences `requestIdleCallback` timeout. |
| `scrollRestoration` | `"auto"` | `"manual"` | `function` |                             `"auto"` | Scroll restoration policy after navigation.                   | If function, called as `policy(to, from, { kind })`.       |                                                    |
| `serverSpa`         | `object \| null`                   |                               `null` | Enables server-driven SPA fallback mode.                      | See §3.4. This is optional but powerful.                   |                                                    |

---

## **3.3 Return Value**

`createRouter(...)` returns a **router instance object**:

```js
const router = createRouter(routes, opts);

// router has:
// - start(), navigate(), prefetch(), destroy()
// - addGuards(), useGuard(), on(), off(), onError(), use()
// - route (signal)
// - serverSpaEnabled, serverSpa (summary config)
```

Full router instance API is documented in **§4**.

---

## **3.4 Side Effects (Global Installations)**

Calling `createRouter(...)` has **global wiring effects** by design:

### **1) Installs the current route signal into `router/signals.js`**

✅ Confirmed: `createRouter` calls `_installRouteSig(routeSig)`.

* This means other parts of the app can call `useRoute()` (from `signals.js`) and read the same route signal.

> Warning
> This is “singleton-like” behavior. If you create multiple routers, the **last created router wins** for `useRoute()`.

### **2) Installs global navigation delegates into `router/history.js`**

✅ Confirmed: `createRouter` calls `_installNav({ navigate: internalNavigate, preload })`.

* After this, `history.js`’s exported `navigate(...)` and `preload(...)` functions will delegate into this router instance.

> Warning
> This is also singleton-like: whichever router calls `_installNav(...)` last becomes the global delegate.

---

## **3.5 Errors / Throws**

`createRouter(...)` itself generally does **not** throw during construction unless:

* you pass an invalid `outlet` selector string and navigation later tries to mount (then `mount()` can throw), or
* your route `component/layout/error` functions throw and you do **not** provide an `error` boundary (then the navigation promise rejects).

In practice:

* Most operational failures happen during `router.start()` / `router.navigate()` (both return Promises).

---

## **3.6 Runtime Environment**

✅ Confirmed browser requirements (direct usage in module):

* `window`, `document`, `location`, `history`
* `URL`, `URLSearchParams`
* `fetch` (if server SPA mode is enabled and used)
* `AbortController` (optional; router checks for existence)
* `requestAnimationFrame` / `requestIdleCallback` (optional; depends on `opts.schedule`)

---

## **3.7 Minimal Example (Copy/Paste)**

```html
<div id="__app__"></div>

<script type="module">
  import { createRouter } from "/resources/assets/js/reactive/router/createRouter.js";
  import { h } from "/resources/assets/js/reactive/libs/core.js";

  const routes = [
    { path: "/", component: () => h("div", null, "Home") },
    { path: "/about", component: () => h("div", null, "About") },
  ];

  const router = createRouter(routes, { outletId: "__app__" });

  // Start resolves the initial location and mounts into #__app__
  router.start();

  // Example: programmatic navigation
  window.goAbout = () => router.navigate("/about");
</script>
```

Expected behavior:

* Initial load mounts either `Home` or `About` depending on the URL.
* Calling `goAbout()` navigates and mounts the `/about` component.

---

## **3.8 Realistic Example (Nested Layout + Loader + Error Boundary)**

```html
<div id="__app__"></div>

<script type="module">
  import { createRouter } from "/resources/assets/js/reactive/router/createRouter.js";
  import { h } from "/resources/assets/js/reactive/libs/core.js";

  const AppLayout = ({ children }) =>
    h("div", null,
      h("nav", null,
        h("a", { href: "/" }, "Home"), " · ",
        h("a", { href: "/posts/42" }, "Post 42")
      ),
      h("main", null, children)
    );

  const PostError = ({ cause }) =>
    h("div", { class: { error: true } }, "Failed to render post: " + String(cause));

  const routes = [
    {
      path: "/",
      layout: AppLayout,
      children: [
        { path: "", component: () => h("h1", null, "Home") },
        {
          path: "posts/:id",
          load: async ({ params, signal }) => {
            const res = await fetch(`/api/posts/${params.id}`, { signal });
            if (!res.ok) throw new Error("Bad response: " + res.status);
            return res.json();
          },
          component: ({ params, data }) =>
            h("div", null,
              h("h1", null, "Post " + params.id),
              h("pre", null, JSON.stringify(data, null, 2))
            ),
          error: PostError,
        }
      ],
    },
  ];

  const router = createRouter(routes, { outletId: "__app__" });
  router.start();
</script>
```

What this demonstrates:

* The router builds a **chain**: `AppLayout -> leaf route`
* The leaf route runs `load(...)` before mount
* `component(...)` receives `data` for that record index
* If render throws, `error(...)` renders instead (and the navigation promise does not crash the whole app)

---

# **4. Router Instance API (Returned by `createRouter`)**

## **4.1 Router API Surface Table**

| Member             | Type                                | Purpose                                                          | Notes                                                        |
| ------------------ | ----------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------ |
| `start`            | `() => Promise<void>`               | Resolve + mount the current URL.                                 | Also installs server SPA link capture (if enabled).          |
| `destroy`          | `() => void`                        | Tear down listeners, abort in-flight nav, unmount current route. | Safe to call multiple times.                                 |
| `navigate`         | `(path, navOpts?) => Promise<void>` | Programmatic navigation (push/replace + apply).                  | Updates history then resolves route.                         |
| `prefetch`         | `(path, opt?) => Promise<object>`   | Prefetch loader results into an SWR cache.                       | ⚠️ Depends on `prefetch.js` correctness (see §4.6).          |
| `addGuards`        | `(guards) => Router`                | Set global guards (`beforeEach`, etc).                           | Chainable (`returns router`).                                |
| `useGuard`         | `(guards) => Router`                | Alias for `addGuards`.                                           | Chainable.                                                   |
| `on`               | `(eventName, fn) => Router`         | Subscribe to router events.                                      | Chainable.                                                   |
| `off`              | `(eventName, fn) => Router`         | Unsubscribe.                                                     | Chainable.                                                   |
| `onError`          | `(fn) => GuardsApi`                 | Set guard error handler.                                         | ⚠️ Returns the **guards API**, not the router.               |
| `use`              | `(pluginFn) => Router`              | Plugin hook: called as `pluginFn(router)`.                       | Errors in plugin are **not** caught.                         |
| `route`            | `Signal<RouteState>`                | Reactive signal containing the current route state.              | Callable: `router.route()`. Updated on navigation.           |
| `serverSpaEnabled` | `boolean`                           | Whether server-driven SPA mode is enabled.                       | `true` when `opts.serverSpa` exists and `enabled !== false`. |
| `serverSpa`        | `object \| null`                    | Summary of server SPA transport config.                          | `{ queryParam, header, stateId }` or `null`.                 |

---

## **4.2 `router.start()`**

### Signature

```js
router.start() => Promise<void>
```

### Behavior

✅ Confirmed:

* Calls the internal navigation pipeline for the current `location.href` with `navKind = "start"`.
* If server SPA mode is enabled **and** link capture is enabled, it installs a capturing click handler for SPA navigation.

### Side effects

* Updates `router.route` (signal)
* Mounts the route chain into the configured outlet (if a client route matches)
* May morph/replace the outlet with server markup (if server SPA fallback runs)

### Example

```js
const router = createRouter(routes, { outletId: "__app__" });
await router.start();
console.log("Initial route:", router.route().path);
```

---

## **4.3 `router.navigate(path, navOpts?)`**

### Signature

```js
router.navigate(path, navOpts = {}) => Promise<void>
```

### Parameters

| Param                    | Type      | Default | Meaning                                               |
| ------------------------ | --------- | ------: | ----------------------------------------------------- |
| `path`                   | `string`  |       — | Target URL path (can include `?query` and `#hash`).   |
| `navOpts.replace`        | `boolean` | `false` | Replace the current history entry instead of pushing. |
| `navOpts.state`          | `object`  |    `{}` | History state object merged into the entry state.     |
| `navOpts.forceServerSpa` | `boolean` | `false` | Force server SPA mode even if a client route matches. |

✅ Confirmed:

* `navigate()` calls `hist.write(...)` then runs the internal `apply(...)`.
* The history state is merged and always includes a `__rnr_key` (used by scroll storage).

> Warning
> The router includes a **`forceServerSpa`** override. This is intentionally powerful: it allows server-driven navigation even when the client router *could* match the route.

### Example: push navigation

```js
await router.navigate("/about");
```

### Example: replace navigation + custom state

```js
await router.navigate("/login", {
  replace: true,
  state: { reason: "session-expired" },
});
```

---

## **4.4 `router.addGuards(...)` / `router.useGuard(...)`**

### Signature

```js
router.addGuards({
  beforeEach?: (to, from) => GuardResult,
  beforeResolve?: (to, from) => GuardResult,
  afterEach?: (to, from, info) => void,
  onError?: (err, ctx) => void,
}) => router
```

Guard result semantics (✅ Confirmed via `guards.js`):

* return `true` / `undefined` → allow
* return `false` → cancel navigation
* return a `string` → redirect to that path
* return `{ redirect: string, replace?: boolean }` → redirect with optional replace

### Example: auth gate

```js
router.addGuards({
  beforeEach(to) {
    const isLoggedIn = !!localStorage.getItem("token");
    if (!isLoggedIn && to.path.startsWith("/admin")) {
      return { redirect: "/login", replace: true };
    }
  },
});
```

### Example: analytics after navigation

```js
router.addGuards({
  afterEach(to, from, info) {
    console.log("navigated:", from?.path, "→", to.path, info);
  },
});
```

---

## **4.5 `router.on(eventName, fn)` / `router.off(eventName, fn)`**

### Signature

```js
router.on(name, fn)  => router
router.off(name, fn) => router
```

### Events emitted

✅ Confirmed event names used by this module:

| Event                 | When it fires                                                                        | Payload shape                         |
| --------------------- | ------------------------------------------------------------------------------------ | ------------------------------------- |
| `navigate:will-leave` | After guards pass, before loaders/mount (client) or before fetch/morph (server SPA). | `{ from }`                            |
| `navigate:will-enter` | Same moment as `will-leave`, but for the destination.                                | `{ to }`                              |
| `navigate:commit`     | After route state is committed.                                                      | `{ to, from }`                        |
| `navigate:end`        | Final event after commit + hooks + scroll restoration.                               | Usually `{ to, from }` (but see note) |

> Note
> On “no match” (empty/404 state), the router emits `navigate:end` as `{ to: routeSig() }` **without** a `from` field.

### Example: log navigation lifecycle

```js
router
  .on("navigate:will-enter", ({ to }) => console.log("[enter]", to.path))
  .on("navigate:commit", ({ to }) => console.log("[commit]", to.path))
  .on("navigate:end", ({ to }) => console.log("[end]", to.path));
```

---

## **4.6 `router.prefetch(path, opt?)`**

### Signature

```js
router.prefetch(path, opt?) => Promise<PrefetchResult>
```

This delegates to `prefetch.prefetch(...)` from `prefetch.js`.

Expected result shape from `prefetch.js` (✅ Confirmed in that module):

* `{ ok:true, skipped:true }` if it skipped due to poor network (unless `force:true`)
* `{ ok:true, reused:true }` if cache hit
* `{ ok:true, inflight:true }` if prefetch already running
* `{ ok:false, reason:"no-match" }` if no route matched
* `{ ok:false, error }` on loader failure

> Warning — ⚠️ Needs verification
> In the provided `prefetch.js` source, the profiler import is commented out, but `__prof.span` is still referenced inside `prefetch()`. If shipped exactly as shown, calling `router.prefetch()` will throw `ReferenceError: __prof is not defined`.
> If you hit that error, the fix is in `prefetch.js` (either restore the import or guard the reference).

### Example: prefetch a route before a user clicks

```js
// Prefetch "/posts/42" loader results into the SWR cache
router.prefetch("/posts/42", { ttl: 60_000 }).catch(console.error);
```

### Example: force prefetch even on poor network

```js
router.prefetch("/posts/42", { force: true }).catch(console.error);
```

---

## **4.7 `router.route` (Reactive Signal)**

### What it is

✅ Confirmed: `router.route` is a RawNode Reactive **signal** created by `signal(...)`.

* It is callable: `router.route()`
* It is writable (has `.set(...)`) — but **you typically should not set it manually**
* It updates on every navigation commit (including server SPA commits)

### Route state shape

```ts
type RouteState = {
  path: string;                 // url.pathname + url.hash (hash appended)
  params: Record<string,string>;
  query: Record<string,string | string[]>;
  chain: Array<RouteRecord>;    // matched chain (root -> leaf), or []
  data: any[];                  // loader results aligned to chain indices
  redirectedFrom: any | null;   // always null in this implementation
  state: any | null;            // history state object
};
```

> Note
> `query` values become arrays when the same query key repeats. Example: `?tag=a&tag=b` → `{ tag: ["a","b"] }`.

### Example: react to route changes

```js
import { effect } from "/resources/assets/js/reactive/libs/reactivity.js";

effect(() => {
  const r = router.route();
  console.log("Route changed →", r.path, r.params, r.query);
});
```

---

## **4.8 `router.use(pluginFn)`**

### Signature

```js
router.use((router) => void) => router
```

✅ Confirmed behavior:

* If `pluginFn` is a function, it is called immediately as `pluginFn(router)`.
* The router does **not** catch plugin errors — exceptions will propagate.

### Example: plugin that wires logging

```js
router.use((r) => {
  r.on("navigate:end", ({ to }) => console.log("[router]", to.path));
});
```

---

## **4.9 `router.destroy()`**

### Signature

```js
router.destroy() => void
```

✅ Confirmed behavior:

* Removes the server SPA click capture listener (if installed).
* Aborts any in-flight navigation work (if an AbortController exists).
* Unmounts the currently mounted route component tree (if mounted).

### Example

```js
router.destroy();
// After this, the router no longer intercepts links,
// and the outlet will be unmounted.
```

---

# **5. `getRouterSnapshot()`**

## **5.1 Signature**

```js
export function getRouterSnapshot() => {
  current: any,
  params: object,
  query: object
}
```

## **5.2 What it returns**

✅ Confirmed: It returns a **module-level** snapshot:

* `current`: last committed “route-like” object assigned to `_CURRENT_ROUTE` (or `null`)
* `params`: last committed params object
* `query`: last committed query object

These values are updated in three cases:

1. successful client route navigation commit
2. server SPA navigation commit
3. “no match” navigation (empty chain) commit

> Important
> This snapshot is **not reactive** and is **not** the same as `router.route()` — it’s a parallel, module-level state intended for SSR/hydration interop and debugging.

## **5.3 Example: capture snapshot for hydration**

```js
import { getRouterSnapshot } from "/resources/assets/js/reactive/router/createRouter.js";

const snap = getRouterSnapshot();
console.log("Snapshot:", snap);
```

---

# **6. `restoreRouterState(snapshot)`**

## **6.1 Signature**

```js
export function restoreRouterState(snap) => void
```

## **6.2 Behavior**

✅ Confirmed:

* If `snap` is falsy, it does nothing.
* Otherwise it assigns:

  * `_CURRENT_ROUTE = snap.current`
  * `_CURRENT_PARAMS = snap.params`
  * `_CURRENT_QUERY = snap.query`

> Warning
> `restoreRouterState()` does **not**:
>
> * update `router.route` (the signal)
> * mount anything
> * navigate
> * run guards or loaders
>
> It only restores the module-level snapshot state.

## **6.3 Example: restore before app boot**

```js
import { restoreRouterState } from "/resources/assets/js/reactive/router/createRouter.js";

// Example: snapshot embedded by the server into the page
restoreRouterState(window.__ROUTER_SNAPSHOT__);

// Later, you still create the router and call start()
const router = createRouter(routes, { outletId: "__app__" });
router.start();
```

---

# **7. API-Level Gotchas (Read This Once)**

## **7.1 Hash in `path` affects matching**

✅ Confirmed:

* The router sets `pathname` as: `url.pathname + (url.hash || "")`
* That same value is passed to route matching.

This means:

* Navigating to `/about#team` may **fail to match** a route defined as `/about`.

**Best practice:** treat hash navigation as *scroll behavior*, not route identity:

```js
await router.navigate("/about");
location.hash = "#team";
```

## **7.2 Singleton-style global installs**

✅ Confirmed:

* `createRouter()` installs global navigation delegates (`_installNav(...)`)
* and installs the route signal into `signals.js`

If you build multiple routers, the last one created becomes the global target for those helpers.

## **7.3 `router.onError(fn)` is not chainable**

✅ Confirmed:

`router.onError(fn)` returns `guards.set(...)`, which returns the **guards API**, not the router API.

So this will **not** work the way you might expect:

```js
// ❌ not chainable with router API
router.onError(() => {}).on("navigate:end", () => {});
```

Do this instead:

```js
router.on("navigate:end", () => {});
router.onError((err) => console.error(err));
```

## **7.4 `useParams()` / `useQuery()` mismatch**

⚠️ Needs verification (integration detail):

* `signals.js` checks for `_routeSig.subscribe`
* the provided `signal()` implementation does not expose `.subscribe`

So `useParams()` / `useQuery()` may not update automatically in this snapshot of the codebase.

**Safe pattern (confirmed):** derive params/query reactively from `router.route()` using `effect()` or `computed()`.

---

# **8. Performance Notes (API-Level)**

✅ Confirmed characteristics:

* **Route matching** is a linear scan across compiled records: `O(#records)` per navigation.
* **Loader execution** is sequential across the matched chain (root → leaf), with a cooperative yield before each loader when `load` exists.
* **Rendering** walks the chain **backwards** (leaf → root) to nest layouts: `O(chain length)`.

Practical guidance:

* Keep the number of flattened routes reasonable (or group by base prefixes if you grow very large).
* Use loaders for the routes that need them; loaders are awaited sequentially.
* Consider prefetch (once the `prefetch.js` profiler reference is correct) to warm the cache for likely next routes.

---

# **9. Security & Safety Notes (API-Level)**

## **Server SPA mode**

✅ Confirmed:

* Server SPA fetches HTML and inserts it into a `<template>`.
* It strips **all `<script>` tags** from the fetched fragment before applying markup.
* It optionally extracts and applies styles/title via the `#__RAWPRESS_SPA_HEAD__` template convention.

> Warning
> Stripping `<script>` prevents *direct* execution from the fetched HTML, but you still must treat server-returned markup as trusted. DOM injection risks are primarily controlled server-side.

---

# **10. Chapter Summary**

You now have the complete API reference for:

* `createRouter(...)` (inputs, outputs, side effects)
* every router instance method/property
* SSR/hydration snapshot helpers:

  * `getRouterSnapshot()`
  * `restoreRouterState(...)`

This chapter is the “contract” layer: if you build integrations, tooling, MVC controllers, or SSR bridges on top of this router, these are the behaviors you can rely on.

---

# 🎉 **CHAPTER 5 COMPLETE**

Reply: “Begin Chapter 6” to continue.
