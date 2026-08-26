# **RawNode Reactive — `createRouter.js` Documentation**

## **CHAPTER 20 — Final Production Checklist, Invariants & Acceptance Tests**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Chapter Purpose**

This chapter is the final **production acceptance guide** for `createRouter.js`.

It gives you:

* A practical “ship checklist”
* Runtime invariants the router is expected to maintain
* Acceptance tests you can run in a browser-like environment
* Red flags that should block release
* A concise review template for future maintainers

This chapter does **not** introduce new APIs. It consolidates the confirmed behavior of the router into a final operational guide.

---

# **2. Core Production Invariants**

These are the behaviors your application can treat as the router’s core contract.

## **2.1 Router creation invariant**

Calling:

```js
const router = createRouter(routes, opts);
```

creates a router API object with:

```js
{
  start,
  destroy,
  navigate,
  prefetch,
  addGuards,
  useGuard,
  on,
  off,
  onError,
  use,
  route,
  serverSpaEnabled,
  serverSpa
}
```

The router does **not** automatically resolve the current URL during construction.

You must call:

```js
await router.start();
```

---

## **2.2 Route state invariant**

`router.route()` always returns a route-state-like object.

Initial state:

```js
{
  path: "",
  params: {},
  query: {},
  chain: [],
  data: [],
  redirectedFrom: null,
  state: null
}
```

After navigation, the same shape is preserved.

For client-route matches:

```js
{
  path,
  params,
  query,
  chain,
  data,
  redirectedFrom: null,
  state
}
```

For serverSpa or no-match routes:

```js
{
  path,
  params: {},
  query,
  chain: [],
  data: [],
  redirectedFrom: null,
  state
}
```

---

## **2.3 Component output invariant**

Route `component`, `layout`, and `error` functions should return:

* a DOM `Node`, or
* a `Promise` resolving to a DOM `Node`

If a route component returns a string, object, number, or `null`, the router does not treat that as renderable content. The implementation falls back to an empty text node.

Correct:

```js
function Page() {
  return document.createElement("section");
}
```

Incorrect:

```js
function Page() {
  return "Hello"; // not rendered as text by the router
}
```

---

## **2.4 Loader data invariant**

For client-route navigation:

* loaders run in route-chain order
* each chain record contributes exactly one `data[]` slot
* if a record has no loader, the slot is `null`
* if a record has a loader, the slot is the loader return value

Example:

```js
chain = [LayoutRecord, PageRecord]
data  = [LayoutLoaderResult, PageLoaderResult]
```

---

## **2.5 Guard invariant**

Guards decide control flow before loaders and rendering.

Supported guard results:

| Return value                                  | Result                                 |
| --------------------------------------------- | -------------------------------------- |
| `false`                                       | Cancel                                 |
| `"/path"`                                     | Redirect                               |
| `{ redirect: "/path", replace: true }`        | Redirect using replace                 |
| `undefined`, `true`, or any non-special value | Allow                                  |
| thrown error                                  | Cancel and call `onError` if installed |

---

## **2.6 Event invariant**

The router event bus is observational.

Events cannot cancel navigation. Use guards for control flow.

Expected event names:

```txt
navigate:will-leave
navigate:will-enter
navigate:commit
navigate:end
```

---

# **3. Release Checklist**

Use this before shipping a router-powered app.

## **3.1 Route table**

* [ ] Every route component returns a DOM Node or `Promise<Node>`.
* [ ] Every layout uses `children` safely.
* [ ] Every route that can throw while rendering has an `error` boundary where appropriate.
* [ ] Catch-all routes are intentionally included or intentionally omitted.
* [ ] If `serverSpa` should handle unknown URLs, no client catch-all route blocks that fallback.
* [ ] Optional param routes are tested with both present and missing params.
* [ ] Hash-bearing URLs like `/docs#intro` are tested.

---

## **3.2 Loaders**

* [ ] Every network loader accepts and passes through `signal`.
* [ ] Loader errors are handled intentionally.
* [ ] Loaders do not perform large synchronous CPU work on the main thread.
* [ ] Loader return values match what components expect.
* [ ] Prefetch reuse is tested for important routes.
* [ ] The known `prefetch.js` profiler reference issue is fixed before relying on `router.prefetch()`.

---

## **3.3 Guards**

* [ ] Auth redirects use `{ redirect, replace: true }` where appropriate.
* [ ] Guards are deterministic.
* [ ] Guards do not accidentally block browser back/forward navigation.
* [ ] `router.onError(fn)` is installed for guard exceptions.
* [ ] Redirect targets are internal app paths unless intentionally handled outside the router.

---

## **3.4 Outlet and mounting**

* [ ] The outlet exists before `router.start()` runs.
* [ ] `opts.outlet` or `opts.outletId` is correct.
* [ ] Embedded apps call `router.destroy()` when unmounted.
* [ ] Multiple routers are not created on the same page unless explicitly managed.

---

## **3.5 ServerSpa**

* [ ] `serverSpa.enabled` is intentional.
* [ ] `serverSpa.fetchOnStart` is set deliberately.
* [ ] `serverSpa.captureLinks` behavior is tested.
* [ ] `serverSpa.outlet` and `serverSpa.extract` match the returned HTML.
* [ ] Server responses return valid HTML with status `2xx`.
* [ ] Server responses include JSON state only when needed.
* [ ] JSON state contains no secrets.
* [ ] Server-rendered HTML is escaped/sanitized upstream.
* [ ] Scripts are not expected to run after serverSpa navigation.
* [ ] Page behavior is reinitialized through `serverSpa.afterApply`.

---

## **3.6 Scroll and focus**

* [ ] Default `"auto"` scroll behavior is acceptable, or a custom policy is provided.
* [ ] Back/forward scroll behavior is tested.
* [ ] Hash-anchor behavior is tested.
* [ ] Focus management is handled by your app if accessibility requires it.

---

## **3.7 Observability**

* [ ] `navigate:commit` is used for analytics/pageview tracking.
* [ ] Navigation errors from `router.navigate()` are caught where needed.
* [ ] Guard errors are captured with `router.onError()`.
* [ ] Development builds can enable profiling if needed.
* [ ] ServerSpa fetch failures are visible in network/devtools logs.

---

# **4. Acceptance Tests**

The following tests are intentionally small and browser-oriented.

They assume:

```html
<div id="__app__"></div>
```

and module access to:

```js
import { createRouter } from "./router/createRouter.js";
```

---

# **4.1 Test: router starts and commits initial route**

```js
const router = createRouter(
  [
    {
      path: "/",
      component() {
        return document.createTextNode("Home");
      },
    },
  ],
  { outletId: "__app__" }
);

await router.start();

console.assert(router.route().path === "/", "Expected route path to be /");
console.assert(router.route().chain.length === 1, "Expected one matched record");
console.assert(
  document.getElementById("__app__").textContent.includes("Home"),
  "Expected Home to render"
);

router.destroy();
```

---

# **4.2 Test: params are decoded**

```js
const router = createRouter(
  [
    {
      path: "/users/:name",
      component({ params }) {
        return document.createTextNode(params.name);
      },
    },
  ],
  { outletId: "__app__" }
);

await router.start();
await router.navigate("/users/Ada%20Lovelace");

console.assert(
  router.route().params.name === "Ada Lovelace",
  "Expected decoded param"
);

router.destroy();
```

---

# **4.3 Test: duplicate query keys become arrays**

```js
const router = createRouter(
  [
    {
      path: "/search",
      component() {
        return document.createTextNode("Search");
      },
    },
  ],
  { outletId: "__app__" }
);

await router.start();
await router.navigate("/search?tag=a&tag=b&q=hello");

const query = router.route().query;

console.assert(query.q === "hello", "Expected single query value");
console.assert(Array.isArray(query.tag), "Expected repeated key to become array");
console.assert(query.tag[0] === "a", "Expected first tag");
console.assert(query.tag[1] === "b", "Expected second tag");

router.destroy();
```

---

# **4.4 Test: loader data reaches component**

```js
const router = createRouter(
  [
    {
      path: "/items/:id",

      load({ params }) {
        return { id: params.id, name: "Item " + params.id };
      },

      component({ data }) {
        return document.createTextNode(data.name);
      },
    },
  ],
  { outletId: "__app__" }
);

await router.start();
await router.navigate("/items/10");

console.assert(
  router.route().data[0].name === "Item 10",
  "Expected loader data in route state"
);

console.assert(
  document.getElementById("__app__").textContent.includes("Item 10"),
  "Expected loader data to render"
);

router.destroy();
```

---

# **4.5 Test: guard redirect**

```js
const router = createRouter(
  [
    {
      path: "/",
      component() {
        return document.createTextNode("Home");
      },
    },
    {
      path: "/login",
      component() {
        return document.createTextNode("Login");
      },
    },
    {
      path: "/admin",
      component() {
        return document.createTextNode("Admin");
      },
    },
  ],
  { outletId: "__app__" }
);

router.addGuards({
  beforeEach(to) {
    if (to.path === "/admin") {
      return { redirect: "/login", replace: true };
    }
  },
});

await router.start();
await router.navigate("/admin");

console.assert(router.route().path === "/login", "Expected redirect to /login");

router.destroy();
```

---

# **4.6 Test: render error boundary**

```js
const router = createRouter(
  [
    {
      path: "/broken",

      component() {
        throw new Error("Render failed");
      },

      error({ cause }) {
        return document.createTextNode("Caught: " + cause.message);
      },
    },
  ],
  { outletId: "__app__" }
);

await router.start();
await router.navigate("/broken");

console.assert(
  document.getElementById("__app__").textContent.includes("Caught: Render failed"),
  "Expected route error boundary to render"
);

router.destroy();
```

---

# **4.7 Test: no match without serverSpa commits empty route**

```js
const router = createRouter([], {
  outletId: "__app__",
});

await router.start();
await router.navigate("/missing");

const route = router.route();

console.assert(route.path === "/missing", "Expected missing path");
console.assert(route.chain.length === 0, "Expected empty chain");
console.assert(route.data.length === 0, "Expected empty data array");
console.assert(Object.keys(route.params).length === 0, "Expected empty params");

router.destroy();
```

---

# **4.8 Test: event order for successful client route**

```js
const events = [];

const router = createRouter(
  [
    {
      path: "/",
      component() {
        return document.createTextNode("Home");
      },
    },
    {
      path: "/next",
      component() {
        return document.createTextNode("Next");
      },
    },
  ],
  { outletId: "__app__" }
);

router
  .on("navigate:will-leave", () => events.push("will-leave"))
  .on("navigate:will-enter", () => events.push("will-enter"))
  .on("navigate:commit", () => events.push("commit"))
  .on("navigate:end", () => events.push("end"));

await router.start();

events.length = 0;
await router.navigate("/next");

console.assert(
  events.join(">") === "will-leave>will-enter>commit>end",
  "Unexpected event order: " + events.join(">")
);

router.destroy();
```

---

# **5. Red Flags That Should Block Release**

Treat these as release blockers.

## **5.1 Router boot blockers**

* `router.start()` is not called.
* The outlet is missing.
* Initial route throws and no fallback UI exists.
* Route components return strings instead of DOM Nodes.

## **5.2 Navigation blockers**

* Auth guards redirect in loops.
* Guards cancel back/forward navigation unexpectedly.
* `router.navigate()` errors are ignored in critical flows.
* Hash URLs break important pages.

## **5.3 Data blockers**

* Loaders ignore `AbortSignal`.
* Loaders throw unhandled errors.
* Components assume loader data exists when loaders can fail.
* Prefetch is enabled while the `__prof` dependency issue remains unfixed.

## **5.4 ServerSpa blockers**

* ServerSpa response does not include the configured outlet/extract target.
* Returned HTML relies on scripts that the router strips.
* JSON state contains secrets.
* `afterApply` mounts duplicate controllers because it is not idempotent.
* `fallbackHardReload` is disabled without a custom failure strategy.

---

# **6. Maintainer Review Template**

Use this when reviewing a router-related pull request.

```md
## Router Review

### Route table
- [ ] New routes return DOM Nodes
- [ ] Loaders use AbortSignal
- [ ] Error boundaries are present where needed
- [ ] Catch-all/serverSpa interaction is intentional

### Guards
- [ ] Redirects are internal
- [ ] Auth redirects use replace where appropriate
- [ ] Popstate behavior tested

### Navigation
- [ ] Client links use router.navigate intentionally
- [ ] Hard navigation links opt out with data-no-spa/data-no-reactive
- [ ] Hash behavior tested

### ServerSpa
- [ ] extract/outlet selector still matches server response
- [ ] afterApply remains idempotent
- [ ] no secrets in JSON state
- [ ] no reliance on stripped scripts

### Performance
- [ ] No unbounded prefetching
- [ ] Expensive loader work is managed
- [ ] Large serverSpa payloads are justified

### Cleanup
- [ ] router.destroy used in embedded contexts
- [ ] plugin/listener cleanup exists where necessary
```

---

# **7. Final Production Baseline**

A production-ready router setup should have:

```js
const router = createRouter(routes, {
  outletId: "__app__",

  mode: "history",
  hashFallback: true,

  schedule: "microtask",
  budgetMs: 7,

  scrollRestoration: "auto",

  serverSpa: {
    enabled: true,
    fetchOnStart: false,
    captureLinks: true,
    fallbackHardReload: true,
    outlet: "#__app__",
    extract: "#__app__",
    afterApply({ outlet, ctx, state, to }) {
      // idempotent hydration/controller mounting
    },
  },
});

router.onError((err, ctx) => {
  console.error("[router guard error]", err, ctx);
});

router.on("navigate:commit", ({ to, from }) => {
  console.log("[router commit]", from?.path, "→", to.path);
});

await router.start();
```

Adjust this baseline for your project, but keep these principles:

* explicit outlet
* explicit serverSpa extraction
* guard error reporting
* known scroll behavior
* idempotent hydration
* tested loader cancellation
* no reliance on private internals

---

# **8. Closing Summary**

`createRouter.js` is compact, but production-capable when used with discipline.

The final production posture is:

* **Routes** define what the client owns.
* **serverSpa** handles what the server owns.
* **Guards** control navigation.
* **Loaders** resolve data before render.
* **Events** observe navigation.
* **`router.route()`** is the reactive truth.
* **Snapshots** bridge SSR/hydration state.
* **`afterApply`** rehydrates server-rendered pages.
* **`destroy()`** cleans up embedded app instances.

When those pieces are wired deliberately, RawNode Reactive gets a router that is:

* small,
* predictable,
* browser-native,
* hybrid-ready,
* and suitable for serious production applications.

---

Reply: **“Begin Chapter 21”** to continue.
