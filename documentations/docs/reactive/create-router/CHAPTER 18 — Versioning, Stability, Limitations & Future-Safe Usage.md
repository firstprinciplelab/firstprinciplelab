# **RawNode Reactive — `createRouter.js` Documentation**

## **CHAPTER 18 — Versioning, Stability, Limitations & Future-Safe Usage**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Chapter Purpose**

This chapter documents the **stability expectations** and **known limitations** of `createRouter.js`.

It answers the practical production questions:

* Which APIs are safe to rely on?
* Which behaviors are intentionally internal?
* What should you avoid building dependencies on?
* Which code paths are experimental or integration-specific?
* How should teams version and maintain router integrations?

This chapter is especially useful for framework maintainers, plugin authors, RawPress integrators, and teams building long-lived applications on top of RawNode Reactive.

---

# **2. Stability Classification**

Not every part of the router has the same stability level.

Use this table as a practical guide.

| Surface                              | Stability                              | Reason                                                                                    |
| ------------------------------------ | -------------------------------------- | ----------------------------------------------------------------------------------------- |
| `createRouter(userRoutes, opts)`     | ✅ Stable                               | Primary module export and main router factory                                             |
| `router.start()`                     | ✅ Stable                               | Required boot API                                                                         |
| `router.navigate(path, opts?)`       | ✅ Stable                               | Primary navigation API                                                                    |
| `router.prefetch(path, opts?)`       | ✅ Stable API / ⚠️ dependency bug noted | Public router API, but provided `prefetch.js` snapshot references `__prof` without import |
| `router.addGuards(...)`              | ✅ Stable                               | Main global guard registration API                                                        |
| `router.useGuard(...)`               | ✅ Stable                               | Alias of `addGuards(...)`                                                                 |
| `router.on(...)` / `router.off(...)` | ✅ Stable                               | Public event bus                                                                          |
| `router.route`                       | ✅ Stable                               | Public route signal                                                                       |
| `router.destroy()`                   | ✅ Stable                               | Public cleanup API                                                                        |
| `router.use(pluginFn)`               | ✅ Stable but minimal                   | Plugin receives router; no built-in lifecycle/disposer management                         |
| `router.onError(fn)`                 | ✅ Stable with caveat                   | Sets guard error handler; not router-chainable                                            |
| `router.serverSpaEnabled`            | ✅ Stable                               | Public capability flag                                                                    |
| `router.serverSpa`                   | ✅ Stable summary object                | Exposes `{ queryParam, header, stateId }` only                                            |
| `getRouterSnapshot()`                | 🧪 Experimental / hydration bridge     | Global snapshot helper, not full router hydration                                         |
| `restoreRouterState(snap)`           | 🧪 Experimental / hydration bridge     | Restores globals only, not `router.route`                                                 |
| `serverSpa.afterApply(...)`          | 🧪 Integration hook                    | Powerful RawPress/RawNode View integration hook                                           |
| Internal variables                   | ❌ Private                              | Not part of public API                                                                    |

---

# **3. Public API You Can Safely Build On**

These APIs are suitable for production usage.

## **3.1 Router creation**

```js
import { createRouter } from "./router/createRouter.js";

const router = createRouter(routes, {
  outletId: "__app__",
});
```

`createRouter()` is the only supported way to create a router instance.

---

## **3.2 Starting the router**

```js
await router.start();
```

`start()` performs the initial resolve against `location.href`.

It also installs serverSpa link capture when:

* `serverSpa` is enabled,
* `serverSpa.captureLinks !== false`,
* and link capture is not already installed.

---

## **3.3 Programmatic navigation**

```js
await router.navigate("/users/42");
```

Supported navigation options:

```js
await router.navigate("/users/42", {
  replace: false,
  state: { source: "dashboard" },
  forceServerSpa: false,
});
```

| Option           | Stable?                      | Meaning                                              |
| ---------------- | ---------------------------- | ---------------------------------------------------- |
| `replace`        | ✅ Yes                        | Uses replace instead of push                         |
| `state`          | ✅ Yes                        | Merged into history state                            |
| `forceServerSpa` | 🧪 Yes, integration-specific | Forces serverSpa flow even if a client route matches |

---

## **3.4 Reactive route reading**

```js
import { effect } from "../libs/reactivity.js";

effect(() => {
  const route = router.route();
  console.log(route.path, route.params, route.query);
});
```

This is the safest route-reactivity pattern.

> Warning
> Prefer `router.route()` over `useParams()` / `useQuery()` in the provided snapshot, because those helpers rely on `.subscribe`, which the shown `signal()` implementation does not expose.

---

## **3.5 Guards**

```js
router.addGuards({
  beforeEach(to, from) {
    if (to.path.startsWith("/admin")) {
      return { redirect: "/login", replace: true };
    }
  },

  beforeResolve(to, from) {
    return true;
  },

  afterEach(to, from, meta) {
    console.log("Navigation committed:", to.path, meta);
  },

  onError(err, ctx) {
    console.error("Guard failed:", err, ctx);
  },
});
```

Stable guard return values:

| Return value                              | Behavior                      |
| ----------------------------------------- | ----------------------------- |
| `false`                                   | cancel                        |
| `string`                                  | redirect                      |
| `{ redirect: string, replace?: boolean }` | redirect with replace control |
| anything else                             | allow                         |

---

## **3.6 Events**

```js
router.on("navigate:commit", ({ to, from }) => {
  console.log(from?.path, "→", to.path);
});
```

Stable event names:

* `navigate:will-leave`
* `navigate:will-enter`
* `navigate:commit`
* `navigate:end`

---

# **4. Private Internals You Should Not Depend On**

The following names appear inside the implementation, but are **not public API**:

| Internal             | Why not depend on it                   |
| -------------------- | -------------------------------------- |
| `records`            | Internal compiled route table          |
| `currentMount`       | Internal mount handle                  |
| `currentAbort`       | Internal navigation abort controller   |
| `lastUrlKey`         | Internal loader/prefetch key tracking  |
| `listeners`          | Internal event map                     |
| `scrollStore`        | Internal scroll position map           |
| `_serverSpaAdapter`  | Internal cached Live DOM adapter       |
| `_offServerSpaDrive` | Internal click listener cleanup        |
| `_CURRENT_ROUTE`     | Module-level snapshot backing variable |
| `_CURRENT_PARAMS`    | Module-level snapshot backing variable |
| `_CURRENT_QUERY`     | Module-level snapshot backing variable |

Use public equivalents instead:

| Need                     | Use this                             |
| ------------------------ | ------------------------------------ |
| Current route            | `router.route()`                     |
| Params                   | `router.route().params`              |
| Query                    | `router.route().query`               |
| Navigation               | `router.navigate(...)`               |
| Lifecycle events         | `router.on(...)` / `router.off(...)` |
| Snapshot                 | `getRouterSnapshot()`                |
| Cleanup                  | `router.destroy()`                   |
| Post-serverSpa hydration | `serverSpa.afterApply(...)`          |

---

# **5. Known Limitations**

## **5.1 No named routes**

The router does not implement named route records.

There is no built-in equivalent of:

```js
router.navigate({ name: "user.show", params: { id: 42 } });
```

Use a small app-level helper instead:

```js
const paths = {
  home: () => "/",
  user: (id) => `/users/${encodeURIComponent(id)}`,
};

router.navigate(paths.user(42));
```

---

## **5.2 No dynamic route registration**

Routes are compiled once during `createRouter(userRoutes, opts)`:

```js
const records = buildRecords(userRoutes || [], null);
```

There is no public API like:

```js
router.addRoute(...);
router.removeRoute(...);
```

If you need dynamic route sets, create the route table before router construction.

---

## **5.3 No built-in route metadata system**

The router does not define a `meta` field.

You may include arbitrary fields in your route definitions, but `buildRecord()` only copies known fields into route records:

* `path`
* `fullPath`
* `component`
* `layout`
* `error`
* `load`
* `children`
* `beforeEnter`
* `beforeLeave`
* `parent`
* internal matcher fields

So this is **not** supported by default:

```js
{
  path: "/admin",
  meta: { requiresAuth: true }
}
```

Instead, use path conventions or closure-based guards:

```js
const protectedPaths = new Set(["/admin", "/account"]);

router.addGuards({
  beforeEach(to) {
    if (protectedPaths.has(to.path)) {
      return "/login";
    }
  },
});
```

---

## **5.4 No built-in transition manager**

The router emits lifecycle events, but does not coordinate animated transitions.

Use event hooks:

```js
router.on("navigate:will-enter", () => {
  document.documentElement.classList.add("is-navigating");
});

router.on("navigate:end", () => {
  document.documentElement.classList.remove("is-navigating");
});
```

---

## **5.5 No full SSR router execution**

`createRouter()` is browser-first.

It uses browser globals and DOM APIs:

* `window`
* `document`
* `location`
* `history`
* `fetch`
* DOM mounting

The snapshot helpers are useful for hydration bridges, but they do not make the router itself server-executable.

---

## **5.6 No automatic client-route link interception**

Client-route mode does not automatically intercept normal `<a>` clicks.

You must either:

* wire your own click handler,
* use `router.navigate(...)` directly,
* or rely on `serverSpa.captureLinks` when serverSpa is enabled.

---

## **5.7 Hashes are part of route matching**

The router builds `pathname` as:

```js
url.pathname + (url.hash || "")
```

This means `/docs#intro` is matched differently from `/docs`.

Practical recommendation:

```js
await router.navigate("/docs");
location.hash = "#intro";
```

Or let browser-native hash navigation happen without interception.

---

## **5.8 Loader errors are not route-boundary errors**

`rec.error` catches render errors inside `renderChain()`.

It does **not** catch loader errors thrown during `runLoaders()`.

A robust loader should either return a safe object:

```js
async load({ signal }) {
  try {
    const res = await fetch("/api/items", { signal });
    return { ok: true, data: await res.json() };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}
```

Or your navigation call should be awaited and caught:

```js
try {
  await router.navigate("/items");
} catch (err) {
  console.error("Navigation failed:", err);
}
```

---

# **6. Known Integration Issues in Provided Dependencies**

## **6.1 `prefetch.js` profiler reference**

In the provided `prefetch.js`, the profiler import is commented out, but `__prof.span` is referenced.

That can cause:

```txt
ReferenceError: __prof is not defined
```

when `router.prefetch(...)` runs.

### Fix option A — restore the import

```js
import * as __prof from "../libs/profile.js";
```

### Fix option B — guard the profiler reference

```js
const __h =
  typeof __prof !== "undefined" &&
  __prof.span &&
  __prof.span("router:prefetch");
```

### Fix option C — remove the profiler tap

```js
// remove:
// const __h = __prof.span && __prof.span("router:prefetch");

// remove finally:
// __h && __h.end();
```

---

## **6.2 `signals.js` subscription helpers**

`signals.js` attempts:

```js
_routeSig.subscribe && _routeSig.subscribe(...)
```

But the provided `signal()` implementation is a callable fine-grained signal and does not define `.subscribe`.

This affects:

* `useParams()`
* `useQuery()`

It does **not** affect `router.route()`.

### Safe pattern

```js
import { computed } from "../libs/reactivity.js";

const params = computed(() => router.route().params);
const query = computed(() => router.route().query);
```

---

# **7. Upgrade-Safe Patterns**

## **7.1 Wrap path generation**

Because there are no named routes, keep path builders centralized.

```js
// app/router/paths.js
export const paths = {
  home: () => "/",
  login: (next = "") =>
    next ? `/login?next=${encodeURIComponent(next)}` : "/login",
  user: (id) => `/users/${encodeURIComponent(id)}`,
};
```

Use:

```js
router.navigate(paths.user(42));
```

This makes future router upgrades easier.

---

## **7.2 Centralize guards**

Avoid defining unrelated guard logic across many files.

```js
export function installRouterGuards(router, services) {
  router.addGuards({
    beforeEach(to) {
      if (to.path.startsWith("/admin") && !services.auth.isLoggedIn()) {
        return { redirect: "/login", replace: true };
      }
    },
  });
}
```

---

## **7.3 Centralize client link handling**

```js
export function installRouterLinks(router, root = document) {
  root.addEventListener("click", (event) => {
    const link = event.target.closest?.("a[data-router-link]");
    if (!link) return;

    const url = new URL(link.href, location.href);
    if (url.origin !== location.origin) return;

    event.preventDefault();
    router.navigate(url.pathname + url.search + url.hash);
  });
}
```

This keeps interception rules visible and testable.

---

## **7.4 Prefer events over monkey-patching**

Avoid this:

```js
const originalNavigate = router.navigate;
router.navigate = function patchedNavigate(path, opts) {
  console.log("navigating", path);
  return originalNavigate(path, opts);
};
```

Prefer this:

```js
router.on("navigate:will-enter", ({ to }) => {
  console.log("navigating to", to.path);
});
```

---

# **8. Recommended Versioning Strategy for Apps**

Since `createRouter.js` is compact and source-code-driven, application teams should version their integrations explicitly.

## **8.1 Track these compatibility points**

| Area              | What to check during upgrade                                               |
| ----------------- | -------------------------------------------------------------------------- |
| Route records     | Did matcher behavior change?                                               |
| Guard semantics   | Do return values still mean cancel/redirect/allow?                         |
| Events            | Are event names/payloads unchanged?                                        |
| Loader context    | Does `load({ params, query, signal })` still match?                        |
| Route state shape | Are `path`, `params`, `query`, `chain`, `data`, `state` unchanged?         |
| serverSpa         | Are `header`, `queryParam`, `stateId`, `afterApply` unchanged?             |
| Snapshot helpers  | Do `getRouterSnapshot()` / `restoreRouterState()` still return same shape? |

---

## **8.2 Keep a small router smoke test**

A minimal smoke test can catch most breaking changes:

```js
export async function smokeTestRouter(createRouter) {
  const outlet = document.createElement("div");
  outlet.id = "__app__";
  document.body.appendChild(outlet);

  const router = createRouter(
    [
      {
        path: "/",
        component() {
          return document.createTextNode("home");
        },
      },
      {
        path: "/users/:id",
        load({ params }) {
          return { id: params.id };
        },
        component({ data }) {
          return document.createTextNode("user:" + data.id);
        },
      },
    ],
    { outlet }
  );

  await router.start();
  await router.navigate("/users/123?tab=profile");

  const route = router.route();

  console.assert(route.path === "/users/123", "path mismatch");
  console.assert(route.params.id === "123", "param mismatch");
  console.assert(route.query.tab === "profile", "query mismatch");
  console.assert(route.data[route.data.length - 1].id === "123", "data mismatch");

  router.destroy();
  outlet.remove();
}
```

---

# **9. Team Maintenance Checklist**

Use this checklist whenever you change router setup or upgrade internal modules.

## **9.1 Route table**

* [ ] No accidental duplicate `fullPath` routes.
* [ ] Catch-all routes are last by specificity, not relied on by declaration order.
* [ ] Optional param behavior is tested.
* [ ] Hash-bearing URLs are tested.

## **9.2 Loaders**

* [ ] Every network loader accepts and uses `signal`.
* [ ] Loader failures are handled intentionally.
* [ ] Expensive parsing is chunked or moved off the main thread.

## **9.3 Guards**

* [ ] Auth redirects use `replace: true`.
* [ ] Guard errors are routed to `onError`.
* [ ] Popstate cancellation is tested.

## **9.4 Events**

* [ ] Analytics listens to `navigate:commit`, not `will-enter`.
* [ ] Transition classes are cleaned up on navigation errors.
* [ ] Listener cleanup exists for embedded apps.

## **9.5 serverSpa**

* [ ] `extract` selector matches server HTML.
* [ ] Server response contains expected outlet.
* [ ] JSON state does not contain secrets.
* [ ] `afterApply` is idempotent.
* [ ] Scripts are not expected to run after morph.

## **9.6 Teardown**

* [ ] `router.destroy()` is called in embedded/unmount flows.
* [ ] Plugins with listeners expose cleanup.
* [ ] Multiple routers are not created on the same page unless intentionally managed.

---

# **10. Final Summary**

The safest way to use `createRouter.js` long-term is to treat it as a **small stable core** with a few intentional extension points:

* `router.route()` for state
* `router.navigate()` for navigation
* `router.addGuards()` for control flow
* `router.on()` for observation
* `router.prefetch()` for performance
* `serverSpa.afterApply()` for server-rendered page rehydration
* `router.destroy()` for teardown

Avoid coupling to private internals. Centralize path generation, guards, links, and scroll policy in your app layer. Write a tiny smoke test that asserts the route state shape you depend on.

That gives you a router integration that can evolve safely with RawNode Reactive while remaining fast, readable, and production-friendly.

---

Reply: **“Begin Chapter 19”** to continue.
