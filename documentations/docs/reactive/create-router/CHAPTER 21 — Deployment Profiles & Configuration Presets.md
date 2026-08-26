# **RawNode Reactive — `createRouter.js` Documentation**

## **CHAPTER 21 — Deployment Profiles & Configuration Presets**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Chapter Purpose**

This chapter gives you **ready-to-adapt deployment profiles** for `createRouter.js`.

Each profile shows a realistic configuration style for a different kind of RawNode Reactive application:

* Pure client-side SPA
* RawPress / server-driven hybrid app
* Static-hosted hash app
* Embedded widget or microfrontend
* Server-owned site with client enhancements
* Performance-sensitive app with heavy loaders
* Security-hardened serverSpa deployment

These presets do not introduce new APIs. They are composed only from confirmed router surfaces:

* `createRouter(routes, opts)`
* `router.start()`
* `router.navigate(...)`
* `router.prefetch(...)`
* `router.addGuards(...)`
* `router.on(...)`
* `router.off(...)`
* `router.destroy()`
* `router.route`
* `serverSpa.afterApply`
* `scrollRestoration`

---

# **2. Profile 1 — Pure Client-Side SPA**

Use this when the client owns all routes.

This profile is ideal for:

* dashboards
* admin panels
* tools
* account portals
* internal apps
* client-owned experiences where the server mainly serves the app shell

---

## **2.1 Configuration**

```js
import { createRouter } from "./reactive/router/createRouter.js";
import { routes } from "./app/router/routes.js";

export const router = createRouter(routes, {
  mode: "history",
  hashFallback: true,

  outletId: "__app__",

  schedule: "microtask",
  budgetMs: 7,

  scrollRestoration: "auto",

  // No serverSpa: unmatched routes become empty client route state
  serverSpa: null,
});

await router.start();
```

---

## **2.2 Recommended route table**

For a pure SPA, include a client catch-all route:

```js
export const routes = [
  {
    path: "/",
    component: HomePage,
  },

  {
    path: "/dashboard",
    component: DashboardPage,
    load: loadDashboard,
  },

  {
    path: "/settings",
    component: SettingsPage,
  },

  {
    path: "/(.*)",
    component: NotFoundPage,
  },
];
```

---

## **2.3 Link handling**

Because client mode does not automatically intercept all links, install a client link handler:

```js
export function installRouterLinks(router, root = document) {
  root.addEventListener("click", (event) => {
    const link = event.target.closest?.("a[data-router-link]");
    if (!link) return;

    if (event.defaultPrevented) return;
    if (event.button != null && event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    const target = link.getAttribute("target");
    if (target && target !== "_self") return;

    let url;
    try {
      url = new URL(link.href, location.href);
    } catch {
      return;
    }

    if (url.origin !== location.origin) return;

    event.preventDefault();

    router.navigate(url.pathname + url.search + url.hash).catch((err) => {
      console.error("[router:navigate]", err);
    });
  });
}
```

---

## **2.4 Best practices**

* Use a client catch-all route (`/(.*)`) if you want the SPA to own 404 behavior.
* Use `router.addGuards(...)` for auth and canonical redirects.
* Use `router.prefetch(...)` only for high-confidence next routes.
* Avoid relying on `serverSpa.afterApply`; it is not needed in this profile.

---

# **3. Profile 2 — RawPress Hybrid App**

Use this when some pages are client-rendered, but many pages still come from the server.

This profile is ideal for:

* WordPress / RawPress sites
* CMS-heavy pages
* server-rendered marketing pages
* hybrid RawNode View applications
* SSR-first apps that want SPA-like navigation

---

## **3.1 Configuration**

```js
import { createRouter } from "./reactive/router/createRouter.js";
import { routes } from "./app/router/routes.js";

export const router = createRouter(routes, {
  mode: "history",
  hashFallback: true,

  outlet: "#__app__",

  schedule: "microtask",
  budgetMs: 7,

  scrollRestoration: "auto",

  serverSpa: {
    enabled: true,

    header: "X-RawPress-SPA",
    queryParam: "__raw_spa_mode",
    stateId: "__RAWNODE_STATE__",

    fetchOnStart: false,
    captureLinks: true,
    fallbackHardReload: true,

    outlet: "#__app__",
    extract: "#__app__",

    async afterApply({ outlet, ctx, state, to, from, navKind }) {
      console.log("[serverSpa.afterApply]", {
        navKind,
        from: from && from.path,
        to: to.path,
      });

      // Rehydrate server-rendered behavior here.
      // Example:
      // hydrateRawNodeView(outlet, ctx, state);
      // mountPageControllers(outlet, state);
    },
  },
});

await router.start();
```

---

## **3.2 Recommended route table**

Do **not** include a client catch-all if you want unknown paths to fall through to serverSpa.

```js
export const routes = [
  {
    path: "/dashboard",
    component: DashboardPage,
    load: loadDashboard,
  },

  {
    path: "/account",
    component: AccountPage,
  },

  // No /(.*) route here.
  // Unknown URLs become serverSpa navigations.
];
```

---

## **3.3 Server response pattern**

A serverSpa response should include an extractable outlet:

```html
<div id="__app__">
  <article class="page">
    <h1>Server-rendered Article</h1>
    <p>This came from RawPress / RawNode View.</p>
  </article>

  <script id="__RAWNODE_STATE__" type="application/json">
  {
    "ctx": {
      "page": {
        "type": "article",
        "id": 42
      }
    }
  }
  </script>
</div>
```

Optional head update:

```html
<template id="__RAWPRESS_SPA_HEAD__">
  <title>Article 42</title>
  <link rel="stylesheet" href="/assets/article.css">
</template>
```

---

## **3.4 Best practices**

* Use `serverSpa.extract` explicitly.
* Keep `fallbackHardReload: true` in production unless you provide your own failure UI.
* Do not expect scripts in fetched HTML to execute; they are stripped.
* Use `afterApply` for controller mounting and hydration.
* Keep `afterApply` idempotent.

---

# **4. Profile 3 — Static Hosting / Hash Routing**

Use this when the host cannot serve deep links to the same app shell.

This profile is ideal for:

* static hosting
* CDN-only deployments
* GitHub Pages-like environments
* apps without server rewrite support

---

## **4.1 Configuration**

```js
import { createRouter } from "./reactive/router/createRouter.js";
import { routes } from "./app/router/routes.js";

export const router = createRouter(routes, {
  mode: "hash",

  // Important for this router’s matching model:
  // location.href with #/about becomes pathname + hash => "/#/about".
  // base "/#" strips that prefix before route matching.
  base: "/#",

  outletId: "__app__",

  scrollRestoration: "auto",
});

await router.start();
```

---

## **4.2 Navigation**

```js
await router.navigate("/about");
```

The history driver writes:

```txt
#/about
```

The router then resolves against:

```txt
/about
```

because `base: "/#"` strips the `/#` prefix from the match input.

---

## **4.3 Best practices**

* Test every route in hash mode.
* Prefer simple paths (`/`, `/about`, `/users/:id`).
* Be careful with additional hashes inside hash routes.
* Use this profile only when history-mode server rewrites are not available.

---

# **5. Profile 4 — Embedded Widget / Microfrontend**

Use this when RawNode Reactive is mounted inside a larger page and must clean up after itself.

This profile is ideal for:

* embedded widgets
* admin panel islands
* microfrontends
* pages that mount/unmount app sections dynamically

---

## **5.1 Configuration factory**

```js
import { createRouter } from "./reactive/router/createRouter.js";
import { routes } from "./routes.js";

export function createWidgetRouter(root) {
  if (!root || root.nodeType !== 1) {
    throw new Error("[widget router] root element is required");
  }

  return createRouter(routes, {
    mode: "history",
    hashFallback: true,

    outlet: root,

    schedule: "microtask",
    budgetMs: 7,

    scrollRestoration: "manual",

    serverSpa: null,
  });
}
```

---

## **5.2 Mount / unmount API**

```js
let router = null;

export async function mountWidget(root) {
  router = createWidgetRouter(root);
  await router.start();
  return router;
}

export function unmountWidget() {
  if (router) {
    router.destroy();
    router = null;
  }
}
```

---

## **5.3 Best practices**

* Pass an explicit DOM element as `outlet`.
* Use `scrollRestoration: "manual"` unless the widget owns page scroll.
* Call `router.destroy()` during unmount.
* Avoid creating multiple routers repeatedly on the same page unless the host lifecycle is well-controlled.
* Avoid global client link interception unless the widget owns those links.

> Note
> The router’s `destroy()` handles current mount, current abort controller, and serverSpa drive cleanup. The history driver itself does not expose a remove-listeners API in the provided implementation, so a router is still best treated as a page-level singleton unless your embedding model is carefully managed.

---

# **6. Profile 5 — Server-Owned Site with Client Enhancements**

Use this when most pages are server-rendered and the client router exists mostly to provide SPA-like navigation and hydration hooks.

This profile is ideal for:

* CMS sites
* documentation sites
* mostly-static server pages
* RawPress sites with reactive islands

---

## **6.1 Route table**

Use an empty or minimal route table:

```js
export const routes = [
  // Optional: client-owned special pages only.
  // Everything else falls through to serverSpa.
];
```

---

## **6.2 Configuration**

```js
const router = createRouter(routes, {
  outlet: "#__app__",

  serverSpa: {
    enabled: true,
    captureLinks: true,
    fetchOnStart: false,
    fallbackHardReload: true,

    outlet: "#__app__",
    extract: "#__app__",

    afterApply({ outlet, ctx, state }) {
      hydrateServerPage(outlet, ctx, state);
    },
  },
});

await router.start();

// Optional initial hydration because fetchOnStart:false means server-rendered
// initial HTML is not refetched/morphed.
hydrateServerPage(
  document.getElementById("__app__"),
  globalThis.__RAW_STATE__ || {},
  globalThis.__RAWNODE_STATE__ || null
);
```

---

## **6.3 Best practices**

* Keep client routes minimal.
* Do not define a catch-all route unless you want to suppress serverSpa fallback.
* Use `data-no-spa` on logout, file download, and admin links.
* Keep `afterApply` fast and idempotent.

---

# **7. Profile 6 — Performance-Sensitive App with Heavy Loaders**

Use this when route loaders do meaningful CPU work or when route chains have multiple loaders.

This profile is ideal for:

* dashboards with large JSON payloads
* reporting tools
* route-level data transforms
* offline-capable screens
* applications with expensive loader pipelines

---

## **7.1 Configuration**

```js
const router = createRouter(routes, {
  outletId: "__app__",

  // Yield between loaders using idle time when available.
  schedule: "idle",
  budgetMs: 12,

  scrollRestoration: "auto",
});

await router.start();
```

---

## **7.2 Loader pattern**

```js
export async function loadReport({ query, signal }) {
  const res = await fetch("/api/report?" + new URLSearchParams(query), {
    signal,
  });

  if (!res.ok) {
    throw new Error("Failed to load report");
  }

  const raw = await res.json();

  // Keep transforms bounded. If this gets large, move work into chunks or a Worker.
  return {
    rows: raw.rows,
    generatedAt: raw.generatedAt,
  };
}
```

---

## **7.3 Prefetch on intent**

```js
document.addEventListener(
  "pointerenter",
  (event) => {
    const link = event.target.closest?.("a[data-prefetch]");
    if (!link) return;

    const url = new URL(link.href, location.href);
    if (url.origin !== location.origin) return;

    router.prefetch(url.pathname + url.search, {
      ttl: 60_000,
    }).catch((err) => {
      console.warn("[prefetch]", err);
    });
  },
  true
);
```

---

## **7.4 Best practices**

* Pass `signal` into every `fetch`.
* Avoid synchronous heavy transforms in loaders.
* Use `schedule: "idle"` if loader chains are long or CPU-heavy.
* Prefetch only high-confidence links.
* Avoid prefetching unbounded search/filter URLs.

---

# **8. Profile 7 — Security-Hardened ServerSpa**

Use this when serverSpa is enabled in production and the app handles sensitive user contexts.

---

## **8.1 Configuration**

```js
const router = createRouter(routes, {
  outlet: "#__app__",

  serverSpa: {
    enabled: true,

    header: "X-RawPress-SPA",
    queryParam: "__raw_spa_mode",
    stateId: "__RAWNODE_STATE__",

    fetchOnStart: false,
    captureLinks: true,
    fallbackHardReload: true,

    outlet: "#__app__",
    extract: "#__app__",

    async afterApply({ outlet, ctx, state, to }) {
      validatePublicState(state);
      hydrateServerPage(outlet, ctx, state);
      restorePageFocus(outlet, to);
    },
  },
});
```

---

## **8.2 Safer guard redirects**

```js
function isInternalPath(path) {
  return typeof path === "string" && path.startsWith("/") && !path.startsWith("//");
}

router.addGuards({
  beforeEach(to) {
    const needsAuth = to.path.startsWith("/account");
    const loggedIn = sessionStorage.getItem("logged-in") === "1";

    if (!needsAuth || loggedIn) return true;

    const next = encodeURIComponent(to.path);
    const redirect = `/login?next=${next}`;

    if (!isInternalPath(redirect)) {
      return "/login";
    }

    return {
      redirect,
      replace: true,
    };
  },
});
```

---

## **8.3 Server response safety checklist**

* Escape server-rendered HTML.
* Use `type="application/json"` for state scripts.
* Do not embed secrets in JSON state.
* Keep page-specific CSS trusted.
* Avoid inline event handlers in server-rendered HTML.
* Use `data-no-spa` on security-sensitive links that must hard-navigate.

---

# **9. Choosing the Right Profile**

| Need                                | Use Profile                 |
| ----------------------------------- | --------------------------- |
| Client owns all views               | Pure Client-Side SPA        |
| CMS/server pages plus client routes | RawPress Hybrid App         |
| No server rewrite support           | Static Hash Routing         |
| Mount/unmount inside host page      | Embedded Widget             |
| Server owns almost every page       | Server-Owned Site           |
| Heavy route data workloads          | Performance-Sensitive App   |
| ServerSpa with sensitive contexts   | Security-Hardened ServerSpa |

---

# **10. Combined “Best General Default”**

For most RawNode Reactive + RawPress hybrid applications, start here:

```js
const router = createRouter(routes, {
  mode: "history",
  hashFallback: true,

  outlet: "#__app__",

  schedule: "microtask",
  budgetMs: 7,

  scrollRestoration: "auto",

  serverSpa: {
    enabled: true,
    fetchOnStart: false,
    captureLinks: true,
    fallbackHardReload: true,

    header: "X-RawPress-SPA",
    queryParam: "__raw_spa_mode",
    stateId: "__RAWNODE_STATE__",

    outlet: "#__app__",
    extract: "#__app__",

    afterApply({ outlet, ctx, state }) {
      hydrateServerPage(outlet, ctx, state);
    },
  },
});

router.onError((err, ctx) => {
  console.error("[router guard error]", err, ctx);
});

await router.start();
```

Then customize:

* Use `serverSpa: null` for pure client SPA.
* Use `mode: "hash", base: "/#"` for static-hosted hash apps.
* Use `scrollRestoration: "manual"` for embedded widgets.
* Use `schedule: "idle"` for heavier loaders.
* Remove client catch-all routes when serverSpa should own unknown URLs.

---

# **11. Summary**

`createRouter.js` can support several production deployment styles without changing the core router:

* pure SPA,
* server-driven hybrid,
* static hash deployment,
* embedded widget,
* server-owned site,
* performance-sensitive client app,
* and hardened serverSpa integration.

The right profile depends on one question:

> **Who owns the URL: the client route table, or the server?**

If the client owns it, define a route and render a DOM Node.

If the server owns it, let `serverSpa` fetch and morph the page.

If both need to cooperate, keep the route table focused, use explicit `serverSpa.extract`, and put hydration in `afterApply`.

---

Reply: **“Begin Chapter 22”** to continue.
