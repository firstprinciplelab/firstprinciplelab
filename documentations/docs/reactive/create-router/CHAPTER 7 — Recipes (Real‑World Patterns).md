# **RawNode Reactive — `createRouter.js` Documentation**

## **CHAPTER 7 — Recipes (Real‑World Patterns)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What This Chapter Gives You**

This chapter is a **pattern library** for `createRouter()`—real implementations you can copy/paste into production apps.

Each recipe includes:

* **Scenario**
* **Working code**
* **What happens internally (based on the actual implementation)**
* **Gotchas + best practices**

> Note
> `createRouter()` is **browser-first** (`/* eslint-env browser */`) and uses `window`, `document`, `history`, `fetch`, and DOM APIs directly. Treat it as **client runtime code** by default. 

---

# **2. Recipe Index**

|  # | Recipe                                      | What it Solves                                               |
| -: | ------------------------------------------- | ------------------------------------------------------------ |
|  1 | Minimal client-side SPA navigation          | Render routes into an outlet + manual link interception      |
|  2 | Hash routing in static hosting              | Make `mode: "hash"` work with this router’s matching model   |
|  3 | Nested layouts (`layout` + `children`)      | True nested UI composition from route chain                  |
|  4 | Route loaders + abortable fetch             | Data fetching per route with cooperative yielding            |
|  5 | Prefetch (hover) + SWR reuse                | Warm caches without breaking active navigation               |
|  6 | Guards (global + per-route)                 | Auth gating, redirects, cancellation                         |
|  7 | Scroll restoration that behaves predictably | Replace/override built-in policy safely                      |
|  8 | Route-level error boundaries                | Catch render errors per record via `error()`                 |
|  9 | Server-driven SPA fallback (RawPress)       | Morph server HTML when no client route matches               |
| 10 | Hybrid forcing server SPA per navigation    | “Client routes exist, but fetch this one from server”        |
| 11 | Instrumentation via router events           | Logs, analytics, timing, page transitions without extra libs |

---

# **3. Recipe 1 — Minimal Client-Side SPA Navigation (History Mode)**

## **Scenario**

You want a basic SPA:

* A `<div id="__app__"></div>` outlet
* Routes render into it
* Clicking internal links updates the outlet **without full reload**

✅ Confirmed: `createRouter()` renders the matched route chain into `opts.outlet` or `#(opts.outletId || "__app__")` and mounts it via `mount()`. 

---

## **Code**

```html
<!-- index.html -->
<nav>
  <a href="/" data-router-link>Home</a>
  <a href="/about" data-router-link>About</a>
  <a href="/users/42?tab=posts" data-router-link>User</a>
</nav>

<div id="__app__"></div>

<script type="module">
  import { createRouter } from "./router/createRouter.js";

  // Small DOM helper
  function el(tag, props = {}, ...children) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === "on" && v && typeof v === "object") {
        for (const [type, fn] of Object.entries(v)) n.addEventListener(type, fn);
      } else if (k in n) n[k] = v;
      else n.setAttribute(k, String(v));
    }
    for (const c of children) {
      if (c == null) continue;
      n.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
    }
    return n;
  }

  // Route components must return a DOM Node (or a Promise resolving to a Node).
  function Home() {
    return el("div", {}, el("h1", {}, "Home"), el("p", {}, "Welcome."));
  }

  function About() {
    return el("div", {}, el("h1", {}, "About"), el("p", {}, "RawNode Reactive Router."));
  }

  function User({ params, query }) {
    return el(
      "div",
      {},
      el("h1", {}, `User ${params.id}`),
      el("pre", {}, JSON.stringify({ query }, null, 2))
    );
  }

  const router = createRouter(
    [
      { path: "/", component: Home },
      { path: "/about", component: About },
      { path: "/users/:id", component: User },
      { path: "*", component: () => el("div", {}, el("h1", {}, "404")) },
    ],
    {
      outletId: "__app__",
      mode: "history",
    }
  );

  // Link interception is NOT automatic for client routes.
  // (Server SPA link capture exists, but is separate and opt-in.)
  document.addEventListener("click", (e) => {
    const a = e.target.closest?.("a[data-router-link]");
    if (!a) return;

    // Respect standard browser behaviors
    if (e.defaultPrevented) return;
    if (e.button !== 0) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin) return;

    e.preventDefault();
    router.navigate(url.pathname + url.search);
  });

  router.start();
</script>
```

---

## **What Happens**

* `router.start()` calls `apply(location.href, "start", history.state || {}, null)` and resolves the current URL. 
* If a route matches, `renderChain()` builds nested DOM by walking the matched chain from leaf → root and feeding each record `{ children }`. 
* The router **unmounts** the previous mount (if any) before mounting the new one. 

---

## **Gotchas + Best Practices**

* **✅ Confirmed:** route matching includes `pathname + hash` inside `apply()` (`url.pathname + (url.hash || "")`). If you pass URLs containing `#...`, route matching may fail unless your patterns account for it. 
  Best practice: for anchor navigation, either:

  * let the browser handle hash-only changes, or
  * strip `#...` before calling `router.navigate()`, then manually scroll (see Recipe 7).

---

# **4. Recipe 2 — Hash Routing for Static Hosting (Make It Actually Match)**

## **Scenario**

You’re deploying to a static host where history mode is inconvenient. You want `mode: "hash"`.

✅ Confirmed: the history driver can operate in hash mode (`mode === "hash"`). 
✅ Confirmed: `createRouter()`’s matcher uses `url.pathname + url.hash` for resolving. 

That combination means: **your effective match path becomes `"/#/<route>"`**.

---

## **Code (Recommended Pattern for This Router)**

```js
import { createRouter } from "./router/createRouter.js";

const routes = [
  { path: "/", component: () => document.createTextNode("Home") },
  { path: "/about", component: () => document.createTextNode("About") },
];

const router = createRouter(routes, {
  mode: "hash",

  // ✅ Critical for this implementation:
  // When URL is: https://site/#/about
  // apply() resolves pathname as "/#/about"
  // base "/#" strips that prefix → "/about" for matching.
  base: "/#",

  outletId: "__app__",
});

router.start();

// Navigations can be normal route paths:
router.navigate("/about"); // history driver writes "#/about"
```

---

## **What Happens**

* In hash mode, `createHistory.write("/about")` writes `location.hash = "#/about"`. 
* Then `apply(location.href, ...)` sees `pathname = "/" + "#/about" = "/#/about"`. 
* With `base: "/#"`, the router slices `"/#"` off the front and matches `"/about"`. 

---

## **Gotchas + Best Practices**

> Warning
> If you set `mode: "hash"` **without** `base: "/#"`, typical route patterns like `"/about"` won’t match `"/#/about"`.

---

# **5. Recipe 3 — Nested Layouts with `layout` + `children`**

## **Scenario**

You want:

* A shared app shell layout
* Nested routes render inside that layout
* Leaf routes can still fetch/load data independently

✅ Confirmed: `renderChain()` passes each route component `{ children: prev }` so parents can wrap children. 
✅ Confirmed: a record uses `component` first; `layout` is used only when `component` is missing. 

---

## **Code**

```js
import { createRouter } from "./router/createRouter.js";

function AppLayout({ children }) {
  const wrap = document.createElement("div");
  wrap.innerHTML = `
    <header><strong>My App</strong></header>
    <main data-slot></main>
    <footer>©</footer>
  `;
  wrap.querySelector("[data-slot]").appendChild(children || document.createTextNode(""));
  return wrap;
}

function DashboardLayout({ children }) {
  const el = document.createElement("div");
  el.innerHTML = `
    <aside>Sidebar</aside>
    <section data-slot></section>
  `;
  el.querySelector("[data-slot]").appendChild(children || document.createTextNode(""));
  return el;
}

function DashboardHome() {
  return document.createTextNode("Dashboard Home");
}

function DashboardSettings() {
  return document.createTextNode("Settings");
}

const router = createRouter(
  [
    {
      path: "/",
      layout: AppLayout,
      children: [
        {
          path: "dashboard",
          layout: DashboardLayout,
          children: [
            { path: "home", component: DashboardHome },
            { path: "settings", component: DashboardSettings },
          ],
        },
      ],
    },
  ],
  { outletId: "__app__" }
);

router.start();
```

---

## **What Happens**

* The matcher flattens and ranks routes, building a parent chain for nested records. 
* On match, the router constructs `chainFrom(record)` → `[AppLayout, DashboardLayout, LeafComponent]`. 
* `renderChain()` renders leaf first, then wraps upward through layouts. 

---

## **Gotchas + Best Practices**

* Avoid giving a record both `component` **and** `layout` unless you intentionally want `layout` ignored. ✅ Confirmed. 
* If you want an “index route” like `/dashboard`, be careful: child routes with empty `path: ""` can produce the **same fullPath** as the parent depending on join logic (matcher joins and trims slashes). ✅ Confirmed join behavior. 
  Best practice: use explicit children like `"home"` and redirect in guards if needed.

---

# **6. Recipe 4 — Route Loaders with Abortable Fetch + Cooperative Yielding**

## **Scenario**

You want route data fetching:

* Each record can define `load({ params, query, signal })`
* The router aborts in-flight navigation loaders on next navigation
* Loaders yield between chain steps to avoid long tasks

✅ Confirmed: `rec.load()` is called with `{ params, query, signal }`. 
✅ Confirmed: navigations abort prior `AbortController` (prefetches do not). 
✅ Confirmed: the router yields between loaders via `scheduleSlice(schedule, budgetMs, ...)`.

---

## **Code**

```js
import { createRouter } from "./router/createRouter.js";

function UserPage({ params, data }) {
  const root = document.createElement("div");
  root.innerHTML = `<h1>User ${params.id}</h1><pre data-json></pre>`;
  root.querySelector("[data-json]").textContent = JSON.stringify(data, null, 2);
  return root;
}

const router = createRouter(
  [
    {
      path: "/users/:id",
      load: async ({ params, signal }) => {
        const res = await fetch(`/api/users/${params.id}`, { signal });
        if (!res.ok) throw new Error("Failed to load user");
        return res.json();
      },
      component: ({ params, data }) => UserPage({ params, data }),
    },
  ],
  {
    outletId: "__app__",

    // Cooperative scheduling controls
    schedule: "microtask", // "microtask" | "raf" | "idle"
    budgetMs: 7,           // used for idle timeout clamp
  }
);

router.start();
```

---

## **What Happens**

* `runLoaders()` walks the chain and calls `load()` for each record. 
* Between loaders, it schedules a slice:

  * `"raf"` → `requestAnimationFrame`
  * `"idle"` → `requestIdleCallback` (timeout clamped)
  * otherwise → microtask (`Promise.resolve().then(...)`) 
* When a **real navigation** starts, it aborts the previous controller. 

---

## **Gotchas + Best Practices**

* Prefer making **every loader abort-aware** by passing `signal` to `fetch()`.
* If you have parent layouts with loaders, remember `data[i]` lines up with the chain index. ✅ Confirmed.

---

# **7. Recipe 5 — Prefetch (Hover) + SWR Reuse**

## **Scenario**

You want prefetching so that:

* Hovering a link preloads the route’s loader results
* The next navigation reuses the cached data if still fresh and the chain matches

✅ Confirmed: `router.prefetch(path, opt)` delegates to `createPrefetch().prefetch()`. 
✅ Confirmed: prefetched data is reused during navigation when `sameChain()` matches and TTL isn’t expired.
✅ Confirmed: prefetch uses its own `AbortController` and does **not** abort active navigations.

---

## **Code**

```html
<a href="/users/42" data-prefetch>User 42</a>
<div id="__app__"></div>

<script type="module">
  import { createRouter } from "./router/createRouter.js";

  const router = createRouter(
    [
      {
        path: "/users/:id",
        load: async ({ params, signal }) => {
          const r = await fetch(`/api/users/${params.id}`, { signal });
          return r.json();
        },
        component: ({ params, data }) => {
          const el = document.createElement("div");
          el.textContent = `Loaded user ${params.id}: ${JSON.stringify(data)}`;
          return el;
        },
      },
    ],
    { outletId: "__app__" }
  );

  // Hover prefetch
  document.addEventListener("pointerenter", (e) => {
    const a = e.target.closest?.("a[data-prefetch]");
    if (!a) return;

    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin) return;

    router.prefetch(url.pathname + url.search, {
      ttl: 30_000, // default inside prefetch module
      force: false // allow "poor network" auto-skip
    });
  }, true);

  // Navigate on click (simple)
  document.addEventListener("click", (e) => {
    const a = e.target.closest?.("a[data-prefetch]");
    if (!a) return;
    e.preventDefault();
    router.navigate(new URL(a.href, location.href).pathname);
  });

  router.start();
</script>
```

---

## **What Happens**

* Prefetch:

  * Skips on poor networks when `navigator.connection.saveData` is true or `effectiveType` is `2g/slow-2g`, unless `force: true`. ✅ Confirmed.
  * Caches `{ chain, data, expiry }` keyed by `url.pathname + url.search`. ✅ Confirmed.
* Navigation:

  * Calls `prefetch.reuseIfFresh(key, chain)` first; if it matches, loader results are reused and `guards.afterEach` receives `{ reused: true }`. ✅ Confirmed.

---

## **Gotchas + Best Practices**

* Prefetch caches are chain-sensitive. If you dynamically change route definitions, reuse becomes unlikely.
* If you want to cancel prefetch (e.g., user leaves a menu), use `prefetch.abortPrefetch(path)` from the prefetch module directly. (That method is not exposed on `router`.) ✅ Confirmed in prefetch module.

---

# **8. Recipe 6 — Guards (Global + Per-Route) for Auth and Redirects**

## **Scenario**

You want:

* Global auth gates (`beforeEach`, `beforeResolve`)
* Route entry/exit guards (`beforeEnter`, `beforeLeave`)
* Redirects or cancellations

✅ Confirmed: guards support returning:

* `false` → cancel
* `string` → redirect URL
* `{ redirect, replace }` → redirect with replace option
  ✅ Confirmed: createRouter runs global guards and per-record guards in order before loading/mounting. 

---

## **Code**

```js
import { createRouter } from "./router/createRouter.js";

const auth = {
  isLoggedIn() {
    return !!localStorage.getItem("token");
  },
};

const router = createRouter(
  [
    { path: "/", component: () => document.createTextNode("Home") },
    {
      path: "/dashboard",
      beforeEnter: () => {
        if (!auth.isLoggedIn()) return { redirect: "/login", replace: true };
      },
      component: () => document.createTextNode("Dashboard"),
    },
    {
      path: "/login",
      component: () => document.createTextNode("Login"),
      beforeLeave: () => {
        // Example: prevent leaving while an animation is running
        // return false to cancel
      },
    },
  ],
  { outletId: "__app__" }
);

// Global guards
router.addGuards({
  beforeEach: async (to, from) => {
    // Example: log
    console.log("beforeEach:", { from: from?.path, to: to.path });

    // Example: hard redirect rule
    if (to.path === "/old") return "/new";
  },

  beforeResolve: (to) => {
    // Example: enforce trailing slash policy (userland)
    if (to.path.length > 1 && to.path.endsWith("/")) {
      return { redirect: to.path.slice(0, -1), replace: true };
    }
  },

  afterEach: (to, from, meta) => {
    console.log("afterEach:", { to: to.path, reused: meta?.reused === true });
  },
});

// Optional error hook for guard exceptions
router.onError((err, ctx) => {
  console.error("Guard error:", err, ctx);
});

router.start();
```

---

## **What Happens**

* Global `beforeEach` runs first. If it blocks, navigation is canceled or redirected.
* Then:

  * `beforeLeave` runs for records that are in `from.chain` but not in `to.chain`
  * `beforeEnter` runs for records not previously present in `from.chain` 
* Then `beforeResolve` runs just before loaders/mount.

---

## **Gotchas + Best Practices**

> Tip
> Prefer returning `{ redirect, replace: true }` for “policy redirects” (canonical URL, auth bounce) to avoid polluting history.

* If a guard cancels a **popstate** navigation, the router tries to push back to `from.path` (`history.pushState(..., "", from.path)`), effectively undoing the pop. ✅ Confirmed behavior. 

---

# **9. Recipe 7 — Scroll Restoration That Behaves Predictably**

## **Scenario**

You want:

* “Scroll to top on navigation”
* “Restore scroll on back/forward”
* “Scroll to hash anchor”
* No surprises

✅ Confirmed: `scrollRestoration` supports:

* `"auto"` (default)
* `"manual"` (do nothing)
* `function(to, from, { kind })` (full control) 

---

## **Code (Custom Policy — Recommended)**

```js
import { createRouter } from "./router/createRouter.js";

const scrollByPath = new Map();

function saveScrollFor(route) {
  const se = document.scrollingElement || document.documentElement;
  scrollByPath.set(route.path, { x: se.scrollLeft, y: se.scrollTop });
}

function restoreScrollFor(route) {
  const se = document.scrollingElement || document.documentElement;
  const rec = scrollByPath.get(route.path);
  if (rec) se.scrollTo(rec.x, rec.y);
  else se.scrollTo(0, 0);
}

const router = createRouter(
  [{ path: "/", component: () => document.createTextNode("Home") }],
  {
    outletId: "__app__",
    scrollRestoration: (to, from, { kind }) => {
      // Save the page we’re leaving
      if (from?.path) saveScrollFor(from);

      // Hash anchor wins
      const hash = to.path.split("#")[1] || "";
      if (hash) {
        queueMicrotask(() => {
          const id = decodeURIComponent(hash);
          const el = document.getElementById(id) || document.querySelector(`[name="${id}"]`);
          el?.scrollIntoView?.();
        });
        return;
      }

      // Back/forward restores; push navigations scroll to top
      if (kind === "popstate") restoreScrollFor(to);
      else scrollTo(0, 0);
    },
  }
);

router.start();
```

---

## **What Happens**

* The router calls your policy **instead of** its built-in scroll logic. ✅ Confirmed. 
* This avoids coupling to internal `__rnr_key` logic and gives you deterministic scroll behavior.

---

## **Gotchas + Best Practices**

> Warning
> The built-in `"auto"` policy restores using `from.state.__rnr_key` during `"popstate"`. If your app needs “classic” scroll restoration semantics, use a custom policy as above. 

---

# **10. Recipe 8 — Route-Level Error Boundaries (Per Record)**

## **Scenario**

You want to catch render-time errors:

* If a component throws, display a route-specific fallback UI
* Keep parent layouts working

✅ Confirmed: `renderChain()` catches errors per record. If `rec.error` exists, it renders it instead; otherwise it rethrows. 

---

## **Code**

```js
import { createRouter } from "./router/createRouter.js";

function ErrorView({ cause }) {
  const el = document.createElement("div");
  el.innerHTML = `<h1>Something went wrong</h1><pre></pre>`;
  el.querySelector("pre").textContent = String(cause?.stack || cause);
  return el;
}

function Buggy() {
  // Simulate a render crash
  throw new Error("Boom");
}

const router = createRouter(
  [
    {
      path: "/crash",
      component: Buggy,
      error: ErrorView, // ← route-level error boundary
    },
  ],
  { outletId: "__app__" }
);

router.start();
```

---

## **What Happens**

* The router executes `Comp({ params, query, data, children })`.
* If it throws, it checks `rec.error`:

  * If present, it calls `Err({ params, query, cause: err, children: null })`. ✅ Confirmed. 
  * If absent, it bubbles the exception upward (and navigation will reject).

---

## **Gotchas + Best Practices**

* Error boundaries here are **render-time only**. Loader errors will surface as thrown values from `runLoaders()` unless your loader handles them.
* You can write an `error` boundary that renders a “Retry” button and calls `router.navigate(router.route().path, { replace: true })` (same path re-navigation).

---

# **11. Recipe 9 — Server-Driven SPA Fallback (RawPress Integration)**

## **Scenario**

You’re in RawPress / RawNode View world:

* Some URLs are not handled client-side
* You want **server-rendered HTML** fetched and morphed into the outlet
* Keep the URL clean, fetch via header/query marker, strip scripts, merge JSON state

✅ Confirmed: when `opts.serverSpa` is enabled and no client route matches, the router fetches a server “SPA partial” and morphs the outlet.

---

## **Code**

```js
import { createRouter } from "./router/createRouter.js";

const router = createRouter(
  [
    // Client routes you DO handle
    { path: "/", component: () => document.createTextNode("Client Home") },
  ],
  {
    outletId: "__app__",

    serverSpa: {
      enabled: true,

      // How the server recognizes SPA partial requests
      header: "X-RawPress-SPA",     // default
      queryParam: "__raw_spa_mode", // default
      stateId: "__RAWNODE_STATE__", // default

      // Optional: intercept link clicks (serverSpa only)
      captureLinks: true,

      // Optional: do not refetch on initial load unless true
      fetchOnStart: false,

      // Optional: when fetch fails, fallback to hard navigation
      fallbackHardReload: true,

      // Optional: choose outlet independently
      outlet: "#__app__",

      // Optional hook: after morph/commit, re-hydrate directives/controllers
      afterApply: async ({ outlet, ctx, state, to, from, navKind }) => {
        console.log("serverSpa.afterApply", { to: to.path, navKind, ctx, state });
        // e.g. re-run directive compiler / controller bootstrap here
      },
    },
  }
);

router.start();
```

---

## **What Happens (Confirmed Pipeline)**

When the router decides to use serverSpa:

1. Runs global guards (`beforeEach`, `beforeResolve`) against a synthetic `nextState` with empty chain/data. 
2. Fetches the URL with:

   * request-only query marker: `__raw_spa_mode=1`
   * header `X-RawPress-SPA: 1`
   * `Accept: text/html`, `X-Requested-With: XMLHttpRequest` 
3. Parses HTML into a `<template>`, then:

   * extracts JSON from `#(__RAWNODE_STATE__)` (default) and merges into globals
   * strips all `<script>` tags from the fragment 
4. Morphs into the outlet using an adapter if available; otherwise falls back to `replaceChildren()`. 
5. Calls `serverSpa.afterApply(...)` if provided. 
6. Commits router state (empty chain, params `{}`) and emits events. 

---

## **Gotchas + Best Practices**

> Warning
> `serverSpa` depends on dynamically importing `../libs/dom.js` and `../libs/liveDomAdapter.js` to provide `adapter.morph(...)`. These modules are **external dependencies** relative to `createRouter.js` and must exist in your build/runtime. ✅ Confirmed import strategy. 

* If you want certain links to bypass serverSpa capture, add:

  * `data-no-spa` or `data-no-reactive` on the `<a>` element. ✅ Confirmed. 
* The link driver ignores:

  * non-left clicks, modified clicks, `target != _self`, downloads, cross-origin, `/wp-admin`, `/wp-login`, and hash-only changes. ✅ Confirmed. 

---

# **12. Recipe 10 — Force Server SPA Even When a Client Route Exists**

## **Scenario**

You have a client route match, but you want to **force** fetching server HTML for that navigation (hybrid mode).

✅ Confirmed: `apply()` checks `navOpts.forceServerSpa === true` and routes through `_applyServerSpa()` even if a client route exists. 

---

## **Code**

```js
// Given router configured with serverSpa.enabled = true
router.navigate("/some/client-route", {
  forceServerSpa: true,
});
```

---

## **What Happens**

* The router resolves the URL, then short-circuits before client route handling and calls `_applyServerSpa(...)`. ✅ Confirmed. 
* This is especially useful when:

  * the server has fresh markup you want to morph in
  * you want to degrade to SSR view for complex pages

---

## **Gotchas + Best Practices**

* Prefer using `forceServerSpa` sparingly: serverSpa commits route state with an **empty chain** (server-driven). ✅ Confirmed. 
* Use `serverSpa.afterApply()` to re-bind client behavior after morph. ✅ Confirmed hook signature. 

---

# **13. Recipe 11 — Navigation Instrumentation via Router Events**

## **Scenario**

You want analytics, logs, or page transitions:

* Track lifecycle phases
* Measure durations
* Observe `to/from` without patching core code

✅ Confirmed: `createRouter()` implements an internal event bus with `.on(name, fn)` and emits:

* `"navigate:will-leave"`
* `"navigate:will-enter"`
* `"navigate:commit"`
* `"navigate:end"`

---

## **Code**

```js
import { createRouter } from "./router/createRouter.js";

const router = createRouter([{ path: "/", component: () => document.createTextNode("Home") }], {
  outletId: "__app__",
});

let t0 = 0;

router
  .on("navigate:will-enter", ({ to }) => {
    t0 = performance.now();
    console.log("[router] entering:", to.path);
  })
  .on("navigate:commit", ({ to }) => {
    console.log("[router] committed:", to.path);
  })
  .on("navigate:end", ({ to, from }) => {
    const dt = performance.now() - t0;
    console.log("[router] end:", { to: to.path, from: from?.path, ms: dt.toFixed(1) });
  });

router.start();
```

---

## **What Happens**

* Events are emitted at consistent points:

  * after guards allow navigation → `will-leave/will-enter`
  * after state commit and mount/morph → `commit`
  * after afterEach + scroll restoration → `end`

---

## **Gotchas + Best Practices**

* `.on()` returns the router `api` for chaining, **not** an unsubscribe function. ✅ Confirmed. 
  Keep a reference to your handler and call `router.off(name, handler)` during teardown.

---

# **14. Chapter Summary**

You now have production-grade patterns for:

* Client-side SPA routing (manual link interception)
* Hash routing that matches this router’s path model (`base: "/#"` workaround)
* Layout composition via route chains and `children`
* Loaders with abortability + cooperative yielding
* Prefetch/SWR reuse without disrupting active navigation
* Guard-based control flow (cancel/redirect/replace)
* Deterministic scroll behavior via custom policy
* Route-level error boundaries
* Server-driven SPA fallback with DOM morph + `afterApply`
* Hybrid serverSpa forcing per navigation
* Event-based instrumentation and transitions

---

Reply: **“Begin Chapter 8”** to continue.
