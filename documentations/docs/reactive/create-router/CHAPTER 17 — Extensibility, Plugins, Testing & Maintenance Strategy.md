# **RawNode Reactive — `createRouter.js` Documentation**

## **CHAPTER 17 — Extensibility, Plugins, Testing & Maintenance Strategy**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Chapter Purpose**

This chapter explains how to safely extend and maintain `createRouter.js` **without modifying the router core**.

The router intentionally exposes only a small set of integration surfaces:

* `router.use(pluginFn)`
* `router.on(...)` / `router.off(...)`
* `router.addGuards(...)` / `router.useGuard(...)`
* `router.onError(...)`
* `router.route`
* `router.navigate(...)`
* `router.prefetch(...)`
* `router.destroy()`
* `serverSpa.afterApply(...)`
* `opts.scrollRestoration`

These are enough to build diagnostics, analytics, page transitions, auth systems, hydration bridges, and route-aware UI utilities while keeping the router itself compact.

> **Rule of thumb**
> Extend through public hooks. Do not depend on internal variables like `currentMount`, `currentAbort`, `records`, `listeners`, `scrollStore`, `_serverSpaAdapter`, or `_offServerSpaDrive`.

---

# **2. Extension Surface Overview**

## **2.1 Public extension surfaces**

| Surface                  | Type                     | Best Used For                                        |
| ------------------------ | ------------------------ | ---------------------------------------------------- |
| `router.use(pluginFn)`   | Plugin installer         | Packaging reusable router behavior                   |
| `router.on(event, fn)`   | Event subscription       | Analytics, logging, transition hooks                 |
| `router.off(event, fn)`  | Event unsubscription     | Cleaning up plugin/event listeners                   |
| `router.addGuards(...)`  | Guard registration       | Auth, redirects, canonical URL rules                 |
| `router.useGuard(...)`   | Guard registration alias | Same as `addGuards(...)`                             |
| `router.onError(fn)`     | Guard error hook         | Centralized guard exception handling                 |
| `router.route`           | Reactive signal          | Route-aware UI and derived state                     |
| `opts.scrollRestoration` | Scroll policy            | Scroll/focus behavior                                |
| `serverSpa.afterApply`   | Post-DOM-apply hook      | Hydration, controller mounting, island bootstrapping |

---

# **3. Router Plugins**

## **3.1 What `router.use(pluginFn)` does**

The router exposes:

```js
router.use(plugin)
```

Confirmed behavior:

```js
function use(plugin) {
  if (plugin && typeof plugin === "function") plugin(api);
  return api;
}
```

So a plugin is simply a function that receives the router instance:

```js
router.use((router) => {
  router.on("navigate:end", ({ to }) => {
    console.log("Navigation ended:", to.path);
  });
});
```

There is no plugin registry, plugin lifecycle object, or automatic cleanup contract built into `createRouter.js`.

That means production plugins should return their own cleanup function **from your plugin factory**, not from `router.use(...)`.

---

## **3.2 Recommended plugin factory pattern**

Because `router.use(...)` always returns the router API, not a disposer, write plugins like this:

```js
export function createNavigationLoggerPlugin(options = {}) {
  const prefix = options.prefix || "[router]";

  return function install(router) {
    const onCommit = ({ to, from }) => {
      console.log(prefix, "commit", {
        from: from && from.path,
        to: to.path,
      });
    };

    const onEnd = ({ to }) => {
      console.log(prefix, "end", to.path);
    };

    router.on("navigate:commit", onCommit);
    router.on("navigate:end", onEnd);

    // Return cleanup from the plugin function itself if your app calls it manually.
    return () => {
      router.off("navigate:commit", onCommit);
      router.off("navigate:end", onEnd);
    };
  };
}
```

Use it like this:

```js
import { createNavigationLoggerPlugin } from "./plugins/navigationLogger.js";

const installLogger = createNavigationLoggerPlugin({ prefix: "[app-router]" });

const cleanupLogger = installLogger(router);

// Optional: still compatible with router.use, but router.use ignores the returned cleanup.
router.use(createNavigationLoggerPlugin());
```

> **Best practice**
> Use `router.use(...)` for simple one-time plugins. Use plugin factories that return cleanup functions when you need deterministic teardown.

---

# **4. Analytics Plugin**

## **4.1 Scenario**

You want to track page views after navigation commits, but avoid tracking canceled navigations.

`navigate:commit` is the correct event because it fires after the router has actually committed route state and updated the outlet.

## **4.2 Code**

```js
// app/router/plugins/analytics.js
export function createAnalyticsPlugin(trackPageView) {
  return function install(router) {
    if (typeof trackPageView !== "function") {
      throw new Error("[analytics plugin] trackPageView must be a function");
    }

    const onCommit = ({ to, from }) => {
      trackPageView({
        path: to.path,
        params: to.params,
        query: to.query,
        from: from && from.path,
        serverDriven: Array.isArray(to.chain) && to.chain.length === 0,
      });
    };

    router.on("navigate:commit", onCommit);

    return () => {
      router.off("navigate:commit", onCommit);
    };
  };
}
```

Usage:

```js
import { createAnalyticsPlugin } from "./plugins/analytics.js";

const cleanupAnalytics = createAnalyticsPlugin((page) => {
  console.log("[analytics]", page);
})(router);
```

## **4.3 Gotchas**

* `navigate:end` also fires after commit, but `navigate:commit` better represents “this page is now current.”
* A serverSpa navigation commits `chain: []`, so `chain.length === 0` can mean “server-driven page” or “no-match state.” If you need to distinguish them, combine this with your own event metadata or `afterEach` metadata.

---

# **5. Transition Plugin**

## **5.1 Scenario**

You want to add CSS classes during navigation so the app can animate route changes.

The router does not include a built-in transition API, but it emits enough lifecycle events to build one safely.

## **5.2 Code**

```js
// app/router/plugins/transitions.js
export function createTransitionPlugin(options = {}) {
  const root =
    options.root ||
    (typeof document !== "undefined" ? document.documentElement : null);

  const pendingClass = options.pendingClass || "is-navigating";
  const committedClass = options.committedClass || "has-navigated";

  return function install(router) {
    if (!root || !root.classList) return () => {};

    const onWillEnter = () => {
      root.classList.add(pendingClass);
      root.classList.remove(committedClass);
    };

    const onCommit = () => {
      root.classList.remove(pendingClass);
      root.classList.add(committedClass);
    };

    const onEnd = () => {
      root.classList.remove(pendingClass);
    };

    router.on("navigate:will-enter", onWillEnter);
    router.on("navigate:commit", onCommit);
    router.on("navigate:end", onEnd);

    return () => {
      router.off("navigate:will-enter", onWillEnter);
      router.off("navigate:commit", onCommit);
      router.off("navigate:end", onEnd);
      root.classList.remove(pendingClass);
    };
  };
}
```

CSS:

```css
html.is-navigating #__app__ {
  opacity: 0.72;
}

html.has-navigated #__app__ {
  transition: opacity 160ms ease;
  opacity: 1;
}
```

## **5.3 Gotchas**

* The router does not emit a dedicated `"navigate:error"` event.
* Loader or render errors can reject the navigation promise before `navigate:end`.
* If you need guaranteed cleanup, wrap calls to `router.navigate(...)` with `.finally(...)` in your app-level navigation helper.

---

# **6. Route-Aware UI Utilities**

## **6.1 Active link helper**

Because `router.route` is a signal, route-aware UI can be built by reading `router.route()` inside a reactive effect.

```js
import { effect } from "../libs/reactivity.js";

export function bindActiveLinks(router, root = document) {
  const dispose = effect(() => {
    const current = router.route();
    const links = root.querySelectorAll("a[data-router-link]");

    links.forEach((link) => {
      const url = new URL(link.href, location.href);
      const active = url.pathname === current.path.split("#")[0];

      link.classList.toggle("is-active", active);
      link.setAttribute("aria-current", active ? "page" : "false");
    });
  });

  return dispose;
}
```

Usage:

```js
const disposeActiveLinks = bindActiveLinks(router);
```

> **Note**
> `current.path` may include `#hash`, so this helper strips the hash before comparing.

---

# **7. Auth Integration Pattern**

## **7.1 Scenario**

You want protected pages without scattering auth checks across route components.

Use `addGuards(...)`.

```js
export function installAuthGuards(router, auth) {
  router.addGuards({
    beforeEach(to) {
      const requiresAuth = to.path.startsWith("/account") || to.path.startsWith("/admin");

      if (!requiresAuth) return true;

      if (auth.isLoggedIn()) return true;

      return {
        redirect: "/login?next=" + encodeURIComponent(to.path),
        replace: true,
      };
    },
  });
}
```

Usage:

```js
installAuthGuards(router, {
  isLoggedIn() {
    return sessionStorage.getItem("logged-in") === "1";
  },
});
```

## **7.2 Best practices**

* Return `{ redirect, replace: true }` for auth redirects to avoid stacking broken history entries.
* Validate any `next` URL before using it after login.
* Avoid redirecting to arbitrary external URLs through the router; the router is designed for app-internal navigation.

---

# **8. ServerSpa Hydration Integration**

## **8.1 Scenario**

You use serverSpa fallback for RawPress / RawNode View pages and need to re-bind client behavior after morphing returned HTML.

Use `serverSpa.afterApply`.

```js
const router = createRouter(routes, {
  outlet: "#__app__",

  serverSpa: {
    enabled: true,
    outlet: "#__app__",
    extract: "#__app__",

    async afterApply({ outlet, ctx, state, to, from, navKind }) {
      console.log("[serverSpa hydration]", {
        navKind,
        from: from && from.path,
        to: to.path,
        ctx,
        state,
      });

      // Re-run server-rendered page behavior here.
      // Examples:
      // hydrateRawNodeView(outlet, ctx);
      // mountPageControllers(outlet, state);
      // bindForms(outlet);
    },
  },
});
```

## **8.2 Important behavior**

`afterApply` is called in two paths when `serverSpa` exists:

1. After serverSpa DOM morph/replace.
2. After normal client-route mount.

That makes it a unified “after page applied” hook, but it also means your hook should be safe for both cases.

```js
async afterApply({ outlet, to }) {
  if (!outlet) return;

  const serverDriven = Array.isArray(to.chain) && to.chain.length === 0;

  if (serverDriven) {
    // server-rendered page behavior
  } else {
    // client-route behavior, if needed
  }
}
```

---

# **9. Testing Strategy**

`createRouter.js` is browser-first, so the best tests are either:

* browser tests,
* DOM-enabled tests,
* or integration tests in a real page.

The following tests are written as small browser-style snippets. They show exactly what to verify.

---

## **9.1 Test: initial route commits**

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

console.assert(router.route().path === "/", "Expected / route");
console.assert(router.route().chain.length === 1, "Expected one matched record");
```

---

## **9.2 Test: params are decoded**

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
```

---

## **9.3 Test: duplicate query params become arrays**

```js
await router.navigate("/users/42?tag=a&tag=b");

const query = router.route().query;

console.assert(Array.isArray(query.tag), "Expected tag to be an array");
console.assert(query.tag[0] === "a", "Expected first tag");
console.assert(query.tag[1] === "b", "Expected second tag");
```

---

## **9.4 Test: guard redirect**

```js
const router = createRouter(
  [
    { path: "/", component: () => document.createTextNode("Home") },
    { path: "/login", component: () => document.createTextNode("Login") },
    { path: "/admin", component: () => document.createTextNode("Admin") },
  ],
  { outletId: "__app__" }
);

router.addGuards({
  beforeEach(to) {
    if (to.path === "/admin") return { redirect: "/login", replace: true };
  },
});

await router.start();
await router.navigate("/admin");

console.assert(router.route().path === "/login", "Expected redirect to /login");
```

---

## **9.5 Test: render error boundary**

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
  "Expected error boundary output"
);
```

---

## **9.6 Test: no-match empty route state**

```js
const router = createRouter([], {
  outletId: "__app__",
  serverSpa: null,
});

await router.start();
await router.navigate("/missing");

const route = router.route();

console.assert(route.path === "/missing", "Expected missing path committed");
console.assert(route.chain.length === 0, "Expected empty chain");
console.assert(route.data.length === 0, "Expected empty data");
```

---

# **10. Maintenance Guidelines**

## **10.1 Keep route definitions stable**

The prefetch cache reuses data only when the matched chain is the same. Avoid dynamically rebuilding route definitions in ways that change route record identity during a session.

## **10.2 Keep plugin cleanup explicit**

`router.use(...)` does not track plugin cleanup. If a plugin attaches listeners, make the plugin factory return a disposer and store it at the app level.

## **10.3 Treat router as a page-level singleton**

The module installs singleton-style global navigation and route signal delegates through imported helpers. Creating multiple routers on the same page can produce surprising behavior because the last installed router becomes the global delegate.

## **10.4 Avoid depending on private internals**

Do not reach for:

* `records`
* `currentMount`
* `currentAbort`
* `listeners`
* `scrollStore`
* `_serverSpaAdapter`
* `_offServerSpaDrive`

They are not public API.

Use:

* `router.route()`
* `router.on(...)`
* `router.navigate(...)`
* `router.prefetch(...)`
* `router.destroy()`
* `serverSpa.afterApply(...)`

---

# **11. Extension Anti-Patterns**

## **11.1 Anti-pattern: mutating `router.route` manually**

`router.route` is a writable signal, but the router owns it.

Avoid:

```js
router.route.set({ path: "/fake" });
```

This bypasses:

* history writes
* guards
* loaders
* mount/unmount
* serverSpa handling
* scroll restoration
* event emissions

Use:

```js
router.navigate("/real-path");
```

---

## **11.2 Anti-pattern: using event listeners to block navigation**

Events are observational. They cannot cancel navigation.

Avoid:

```js
router.on("navigate:will-enter", ({ to }) => {
  if (to.path === "/admin") return false; // does nothing
});
```

Use guards:

```js
router.addGuards({
  beforeEach(to) {
    if (to.path === "/admin") return "/login";
  },
});
```

---

## **11.3 Anti-pattern: expecting `serverSpa` to execute page scripts**

The router strips scripts from serverSpa responses.

Avoid relying on:

```html
<script>
  initPage();
</script>
```

Use:

```js
serverSpa: {
  afterApply({ outlet, state }) {
    initPage(outlet, state);
  }
}
```

---

## **11.4 Anti-pattern: unbounded prefetching**

Because prefetch keys include `pathname + search`, prefetching every search/filter state can grow memory over long sessions.

Prefer:

* hover prefetch,
* viewport prefetch for known links,
* high-confidence route targets,
* and bounded TTLs.

---

# **12. Final Summary**

`createRouter.js` is intentionally small, but its extension points are powerful:

* Use **guards** for control flow.
* Use **events** for observation.
* Use **plugins** for reusable wiring.
* Use **`router.route`** for reactive route-aware UI.
* Use **`serverSpa.afterApply`** for server-rendered page rehydration.
* Use **custom scroll policies** when default scroll restoration is not enough.
* Use **explicit teardown** for embedded or hot-reloaded environments.

The best production integrations are boring in the best way:

* no private internals,
* no hidden global assumptions,
* no duplicated navigation systems,
* no script execution from fetched HTML,
* and clear separation between routing, auth, analytics, hydration, and rendering.

---

Reply: **“Begin Chapter 18”** to continue.
