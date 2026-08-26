# **RawNode Reactive — `createRouter.js` Documentation**

## **CHAPTER 16 — Complete Production Blueprint**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Chapter Purpose**

This chapter assembles the router into a **complete production-style setup**.

You have already seen the API, options, recipes, troubleshooting, security notes, compatibility notes, FAQ, and appendix. This chapter shows how those pieces fit together in one realistic application:

* Client routes
* Nested layouts
* Loaders
* Error boundaries
* Guards
* Prefetch-on-intent
* Custom scroll behavior
* Optional `serverSpa` fallback
* Diagnostics
* Safe teardown

The goal is not to introduce new APIs. It is to show how to compose the confirmed APIs from `createRouter.js` into a clean, maintainable router module.

---

# **2. Production File Layout**

A practical app might organize router code like this:

```txt
resources/assets/js/
└─ app/
   ├─ main.js
   ├─ router/
   │  ├─ appRouter.js
   │  ├─ routes.js
   │  ├─ guards.js
   │  ├─ links.js
   │  └─ scroll.js
   └─ pages/
      ├─ HomePage.js
      ├─ UserPage.js
      ├─ LoginPage.js
      ├─ NotFoundPage.js
      └─ errors/
         └─ RouteError.js
```

This keeps responsibilities separate:

| File           | Purpose                                                 |
| -------------- | ------------------------------------------------------- |
| `main.js`      | Bootstraps the app and calls `router.start()`           |
| `appRouter.js` | Creates/configures the router instance                  |
| `routes.js`    | Defines route records                                   |
| `guards.js`    | Registers global guards                                 |
| `links.js`     | Provides client-side link interception/prefetch helpers |
| `scroll.js`    | Provides custom scroll restoration policy               |
| `pages/*`      | Route components returning DOM Nodes                    |

---

# **3. HTML Shell**

The router needs a real DOM outlet.

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>RawNode Reactive App</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
  </head>

  <body>
    <div id="__app__"></div>

    <script type="module" src="/resources/assets/js/app/main.js"></script>
  </body>
</html>
```

✅ Confirmed: if no `opts.outlet` is provided, the router falls back to:

```js
document.getElementById(opts.outletId || "__app__")
```

---

# **4. Minimal DOM Helpers**

Route components must return DOM Nodes. This helper keeps examples compact without inventing framework APIs.

```js
// app/dom.js
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);

  for (const [key, value] of Object.entries(props || {})) {
    if (key === "on" && value && typeof value === "object") {
      for (const [eventName, handler] of Object.entries(value)) {
        node.addEventListener(eventName, handler);
      }
      continue;
    }

    if (key === "class" && value && typeof value === "object") {
      for (const [className, enabled] of Object.entries(value)) {
        if (enabled) node.classList.add(className);
      }
      continue;
    }

    if (key === "style" && value && typeof value === "object") {
      for (const [styleName, styleValue] of Object.entries(value)) {
        node.style.setProperty(styleName, String(styleValue));
      }
      continue;
    }

    if (value == null || value === false) continue;

    if (key in node) {
      try {
        node[key] = value;
      } catch {
        node.setAttribute(key, String(value));
      }
    } else {
      node.setAttribute(key, String(value));
    }
  }

  append(node, children);
  return node;
}

function append(parent, children) {
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    parent.appendChild(child && child.nodeType ? child : document.createTextNode(String(child)));
  }
}
```

> Note
> RawNode Reactive already provides `h()` in `libs/core.js`. This local helper is only included to make the blueprint self-contained.

---

# **5. Pages and Layouts**

## **5.1 App layout**

```js
// app/pages/AppLayout.js
import { el } from "../dom.js";

export function AppLayout({ children }) {
  return el(
    "div",
    { class: { "app-shell": true } },

    el(
      "header",
      { class: { "app-header": true } },
      el("strong", null, "RawNode Reactive"),
      " ",
      el("nav", null,
        el("a", { href: "/", "data-router-link": "" }, "Home"),
        " · ",
        el("a", { href: "/users/42", "data-router-link": "", "data-prefetch": "" }, "User 42"),
        " · ",
        el("a", { href: "/login", "data-router-link": "" }, "Login")
      )
    ),

    el("main", { id: "page" }, children || document.createTextNode("")),

    el("footer", null, "Powered by createRouter.js")
  );
}
```

## **5.2 Home page**

```js
// app/pages/HomePage.js
import { el } from "../dom.js";

export function HomePage() {
  return el(
    "section",
    null,
    el("h1", null, "Home"),
    el("p", null, "This page was rendered by a client route.")
  );
}
```

## **5.3 User page**

```js
// app/pages/UserPage.js
import { el } from "../dom.js";

export function UserPage({ params, query, data }) {
  return el(
    "section",
    null,
    el("h1", null, `User ${params.id}`),
    el("p", null, `Tab: ${query.tab || "profile"}`),
    el("pre", null, JSON.stringify(data, null, 2))
  );
}
```

## **5.4 Login page**

```js
// app/pages/LoginPage.js
import { el } from "../dom.js";

export function LoginPage() {
  return el(
    "section",
    null,
    el("h1", null, "Login"),
    el("p", null, "This is a placeholder login page.")
  );
}
```

## **5.5 Not found page**

```js
// app/pages/NotFoundPage.js
import { el } from "../dom.js";

export function NotFoundPage({ params }) {
  return el(
    "section",
    null,
    el("h1", null, "404"),
    el("p", null, `No client route matched: ${params["*"] || ""}`)
  );
}
```

## **5.6 Route error boundary**

```js
// app/pages/errors/RouteError.js
import { el } from "../../dom.js";

export function RouteError({ cause }) {
  return el(
    "section",
    { class: { "route-error": true } },
    el("h1", null, "Route Error"),
    el("p", null, "This route failed while rendering."),
    el("pre", null, String(cause && cause.stack ? cause.stack : cause))
  );
}
```

✅ Confirmed: `rec.error` is used only for render errors inside `renderChain()`. Loader errors are not caught by `rec.error` in this router.

---

# **6. Route Definitions**

```js
// app/router/routes.js
import { AppLayout } from "../pages/AppLayout.js";
import { HomePage } from "../pages/HomePage.js";
import { UserPage } from "../pages/UserPage.js";
import { LoginPage } from "../pages/LoginPage.js";
import { NotFoundPage } from "../pages/NotFoundPage.js";
import { RouteError } from "../pages/errors/RouteError.js";

export const routes = [
  {
    path: "/",
    layout: AppLayout,
    error: RouteError,

    children: [
      {
        path: "",
        component: HomePage,
        error: RouteError,
      },

      {
        path: "users/:id",
        error: RouteError,

        async load({ params, query, signal }) {
          const id = encodeURIComponent(params.id);

          // This example assumes your server exposes this endpoint.
          // Replace with your real data source.
          const res = await fetch(`/api/users/${id}`, { signal });

          if (!res.ok) {
            throw new Error(`Failed to load user ${params.id}: ${res.status}`);
          }

          return res.json();
        },

        component: UserPage,
      },

      {
        path: "login",
        component: LoginPage,
        error: RouteError,
      },

      {
        path: "(.*)",
        component: NotFoundPage,
        error: RouteError,
      },
    ],
  },
];
```

---

# **7. Guard Setup**

## **7.1 Guard installer**

```js
// app/router/guards.js
export function installGuards(router) {
  router.addGuards({
    beforeEach(to, from) {
      console.log("[router:beforeEach]", {
        from: from && from.path,
        to: to.path,
      });

      const isProtected = to.path.startsWith("/users/");
      const isLoggedIn = window.sessionStorage.getItem("logged-in") === "1";

      if (isProtected && !isLoggedIn) {
        return {
          redirect: "/login",
          replace: true,
        };
      }

      return true;
    },

    beforeResolve(to) {
      // Example canonicalization:
      // Remove a trailing slash from non-root paths.
      if (to.path.length > 1 && to.path.endsWith("/")) {
        return {
          redirect: to.path.slice(0, -1),
          replace: true,
        };
      }

      return true;
    },

    afterEach(to, from, meta) {
      console.log("[router:afterEach]", {
        from: from && from.path,
        to: to.path,
        reused: meta && meta.reused === true,
        serverSpa: meta && meta.serverSpa === true,
      });
    },

    onError(err, ctx) {
      console.error("[router:guard-error]", err, ctx);
    },
  });
}
```

✅ Confirmed: `afterEach` receives a third argument:

* `{ reused: true|false }` for client routes
* `{ serverSpa: true }` for serverSpa route commits

---

# **8. Link Interception + Prefetch**

Client route mode does **not** automatically intercept `<a>` tags. ServerSpa can install its own capture handler, but for purely client routes you should wire navigation yourself.

```js
// app/router/links.js
export function installClientLinks(router, root = document) {
  root.addEventListener("click", (event) => {
    const link = event.target && event.target.closest
      ? event.target.closest("a[data-router-link]")
      : null;

    if (!link) return;
    if (event.defaultPrevented) return;
    if (event.button != null && event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    if (link.hasAttribute("download")) return;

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
      console.error("[router:navigate-error]", err);
    });
  });

  root.addEventListener(
    "pointerenter",
    (event) => {
      const link = event.target && event.target.closest
        ? event.target.closest("a[data-prefetch]")
        : null;

      if (!link) return;

      let url;
      try {
        url = new URL(link.href, location.href);
      } catch {
        return;
      }

      if (url.origin !== location.origin) return;

      router.prefetch(url.pathname + url.search, {
        ttl: 30_000,
      }).catch((err) => {
        console.warn("[router:prefetch-error]", err);
      });
    },
    true
  );
}
```

> Warning
> In the provided dependency snapshot, `prefetch.js` references `__prof` while the profiler import is commented out. Fix that dependency before relying on `router.prefetch()` in production.

---

# **9. Custom Scroll Policy**

This scroll policy avoids relying only on internal restoration and gives your app predictable behavior.

```js
// app/router/scroll.js
const scrollByKey = new Map();

export function rememberScroll(route) {
  const key = route && route.state && route.state.__rnr_key;
  if (!key) return;

  scrollByKey.set(key, {
    x: window.scrollX,
    y: window.scrollY,
  });
}

export function createScrollPolicy() {
  return function scrollRestoration(to, from, { kind }) {
    const hash = (to && to.path ? to.path : "").split("#")[1] || "";

    if (hash) {
      queueMicrotask(() => {
        const decoded = decodeURIComponent(hash);
        const target =
          document.getElementById(decoded) ||
          document.querySelector(`[name="${decoded}"]`);

        if (target && typeof target.scrollIntoView === "function") {
          target.scrollIntoView();
        }
      });

      return;
    }

    if (kind === "popstate") {
      const key = to && to.state && to.state.__rnr_key;
      const rec = key ? scrollByKey.get(key) : null;

      if (rec) {
        window.scrollTo(rec.x, rec.y);
        return;
      }
    }

    window.scrollTo(0, 0);
  };
}
```

Then wire it through the router event bus:

```js
router.on("navigate:will-leave", ({ from }) => {
  rememberScroll(from);
});
```

✅ Confirmed: `scrollRestoration` may be a function and receives `(to, from, { kind })`.

---

# **10. Router Factory**

```js
// app/router/appRouter.js
import { createRouter } from "../../reactive/router/createRouter.js";
import { routes } from "./routes.js";
import { installGuards } from "./guards.js";
import { installClientLinks } from "./links.js";
import { createScrollPolicy, rememberScroll } from "./scroll.js";

export function createAppRouter() {
  const router = createRouter(routes, {
    mode: "history",
    hashFallback: true,

    outletId: "__app__",

    schedule: "microtask",
    budgetMs: 7,

    scrollRestoration: createScrollPolicy(),

    serverSpa: {
      enabled: true,

      // Defaults shown explicitly for clarity:
      header: "X-RawPress-SPA",
      queryParam: "__raw_spa_mode",
      stateId: "__RAWNODE_STATE__",

      fetchOnStart: false,
      captureLinks: true,
      fallbackHardReload: true,

      outlet: "#__app__",
      extract: "#__app__",

      async afterApply({ outlet, ctx, state, to, from, navKind }) {
        console.log("[serverSpa:afterApply]", {
          navKind,
          from: from && from.path,
          to: to && to.path,
          ctx,
          state,
        });

        // Rehydrate RawNode View bindings, page controllers, or server-rendered islands here.
        // Keep this hook short: it is on the navigation critical path.
      },
    },
  });

  installGuards(router);
  installClientLinks(router);

  router.on("navigate:will-leave", ({ from }) => {
    rememberScroll(from);
  });

  router.on("navigate:commit", ({ to, from }) => {
    console.log("[router:commit]", {
      from: from && from.path,
      to: to.path,
      chain: (to.chain || []).map((record) => record.fullPath),
      serverDriven: (to.chain || []).length === 0,
    });
  });

  return router;
}
```

---

# **11. App Bootstrap**

```js
// app/main.js
import { createAppRouter } from "./router/appRouter.js";

const router = createAppRouter();

try {
  await router.start();
  window.__APP_ROUTER__ = router;
} catch (err) {
  console.error("[app:start-error]", err);

  // Optional fallback: hard reload or render a static error shell.
  // Keep this conservative; most router errors should be fixed at the source.
}
```

---

# **12. Safe Teardown Pattern**

If you mount this app inside a larger host environment, expose a cleanup function.

```js
// app/main.js
import { createAppRouter } from "./router/appRouter.js";

let router = null;

export async function mountApp() {
  router = createAppRouter();
  await router.start();
  return router;
}

export function unmountApp() {
  if (router) {
    router.destroy();
    router = null;
  }
}
```

✅ Confirmed: `destroy()` removes serverSpa link capture, aborts current navigation work, and unmounts the current route mount.

> Note
> The provided history driver installs `popstate` or `hashchange` listeners but does not expose teardown for those listeners. In long-lived pages with repeated router creation, treat the router as a singleton.

---

# **13. Full Router Lifecycle in This Blueprint**

A typical click on `<a data-router-link href="/users/42">` now does this:

```txt
User click
   ↓
installClientLinks() intercepts click
   ↓
router.navigate("/users/42")
   ↓
history.pushState(...)
   ↓
apply(location.href, "navigate", state)
   ↓
resolve("/users/42")
   ↓
beforeEach()
   ↓
beforeLeave() for leaving records
   ↓
beforeEnter() for entering records
   ↓
beforeResolve()
   ↓
navigate:will-leave / navigate:will-enter
   ↓
load({ params, query, signal })
   ↓
renderChain()
   ↓
unmount previous mount
   ↓
mount new RouteView into #__app__
   ↓
routeSig.set(next)
   ↓
navigate:commit
   ↓
afterEach()
   ↓
navigate:end
   ↓
custom scrollRestoration()
```

If no client route matches and `serverSpa` is enabled:

```txt
router.navigate("/server-page")
   ↓
resolve(...) returns null
   ↓
_applyServerSpa(...)
   ↓
beforeEach()
   ↓
beforeResolve()
   ↓
fetch("/server-page?__raw_spa_mode=1", headers)
   ↓
parse template
   ↓
apply head template
   ↓
merge JSON state
   ↓
strip scripts
   ↓
morph / replace outlet
   ↓
routeSig.set(serverDrivenState)
   ↓
navigate:commit
   ↓
serverSpa.afterApply()
   ↓
afterEach(..., { serverSpa: true })
   ↓
navigate:end
   ↓
scrollRestoration()
```

---

# **14. Production Review Checklist**

Before shipping, verify each item.

## **14.1 Routing**

* [ ] Every route component returns a DOM Node or Promise resolving to a DOM Node.
* [ ] Catch-all routes are defined only where needed.
* [ ] Optional param routes have explicit fallback routes if needed.
* [ ] Hash-bearing URLs are tested (`/page#section` behavior is intentional).

## **14.2 Loaders**

* [ ] Loaders pass `signal` into `fetch()`.
* [ ] Loaders either handle errors or callers await/catch navigation.
* [ ] Large CPU work is chunked, moved to a Worker, or scheduled carefully.

## **14.3 Guards**

* [ ] Auth redirects use `{ redirect, replace: true }` where appropriate.
* [ ] Guards avoid accidentally canceling `popstate`.
* [ ] `router.onError()` is installed for guard exceptions.

## **14.4 Prefetch**

* [ ] `prefetch.js` profiler import bug is fixed if using prefetch.
* [ ] Prefetch is limited to high-confidence targets.
* [ ] Query-heavy URLs are not prefetched unboundedly.

## **14.5 Server SPA**

* [ ] `serverSpa.extract` matches the returned server HTML.
* [ ] Server responses include correct partial markup for SPA fetches.
* [ ] Scripts are not expected to execute after morph.
* [ ] Rehydration/controller bootstrapping happens in `afterApply`.
* [ ] Links needing full reload use `data-no-spa`.

## **14.6 Security**

* [ ] Server-rendered HTML is escaped/sanitized upstream.
* [ ] No secrets are embedded in `__RAW_STATE__` / `__RAWNODE_STATE__`.
* [ ] Guard redirects are internal and validated.
* [ ] CSP is configured appropriately for the app’s rendering model.

## **14.7 Compatibility**

* [ ] Browser supports `URL`, `URLSearchParams`, History API or hash fallback.
* [ ] If using serverSpa, browser supports `fetch`, `<template>`, and `replaceChildren`.
* [ ] `AbortController` is available or loaders tolerate missing abort signals.

---

# **15. Summary**

This blueprint shows `createRouter.js` as a complete production module:

* Routes stay declarative.
* Guards stay centralized.
* Client links stay explicit.
* Prefetch is opt-in.
* Scroll behavior is predictable.
* Server SPA is a controlled fallback path.
* Diagnostics are wired from day one.
* Teardown is clean enough for embedded applications, while the router remains best treated as a page-level singleton.

The result is a router setup that preserves RawNode Reactive’s core values:

* browser-native,
* zero-dependency,
* DOM-first,
* SSR/hydration-aware,
* and practical in real production apps.

---

Reply: **“Begin Chapter 17”** to continue.
