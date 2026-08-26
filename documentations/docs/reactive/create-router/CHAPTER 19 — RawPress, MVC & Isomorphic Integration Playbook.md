# **RawNode Reactive — `createRouter.js` Documentation**

## **CHAPTER 19 — RawPress, MVC & Isomorphic Integration Playbook**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Chapter Purpose**

This chapter explains how `createRouter.js` fits into a larger **RawNode / RawPress / MVC-style application**.

The router can operate in two complementary modes:

1. **Client MVC / SPA mode**
   A route matches in the client route table, loaders run, and route components mount into the outlet.

2. **Server-driven SPA mode**
   A route does not match in the client route table, or is explicitly forced into server mode, so the router fetches server-rendered HTML and morphs it into the outlet.

This chapter focuses on the second mode: how to make `serverSpa` work cleanly with server-rendered RawNode View templates, controllers, hydration state, page-specific assets, and post-navigation reinitialization.

---

# **2. The Integration Goal**

A RawNode / RawPress hybrid app often wants this behavior:

```txt
Initial request
   ↓
Server renders full HTML
   ↓
Browser hydrates / boots RawNode Reactive
   ↓
Client routes handle known interactive pages
   ↓
Unknown or CMS/server pages use serverSpa fetch + morph
   ↓
afterApply rehydrates page behavior
```

The router supports this by design.

It does **not** require every URL to exist as a client route. Instead:

* client routes are used where you want client-owned rendering;
* server pages are used where the server remains the source of truth;
* `serverSpa` bridges the two with SPA-like navigation.

---

# **3. Recommended ServerSpa Configuration**

A production RawPress-style configuration should be explicit.

```js
import { createRouter } from "./reactive/router/createRouter.js";
import { routes } from "./app/router/routes.js";

export const router = createRouter(routes, {
  outlet: "#__app__",

  serverSpa: {
    enabled: true,

    // Request markers used by the server to detect SPA partial requests.
    header: "X-RawPress-SPA",
    queryParam: "__raw_spa_mode",

    // JSON state payload id.
    stateId: "__RAWNODE_STATE__",

    // Do not refetch initial server-rendered HTML by default.
    fetchOnStart: false,

    // Capture same-origin links unless opted out.
    captureLinks: true,

    // Safe production fallback.
    fallbackHardReload: true,

    // Explicit server response extraction.
    outlet: "#__app__",
    extract: "#__app__",

    async afterApply(payload) {
      await hydrateAfterNavigation(payload);
    },
  },
});

await router.start();
```

## **3.1 Why this config is recommended**

| Option                         | Recommended value | Reason                                                    |
| ------------------------------ | ----------------: | --------------------------------------------------------- |
| `serverSpa.enabled`            |            `true` | Enables server fallback                                   |
| `serverSpa.fetchOnStart`       |           `false` | Avoids refetching HTML already rendered by the server     |
| `serverSpa.captureLinks`       |            `true` | Gives same-origin links SPA behavior                      |
| `serverSpa.fallbackHardReload` |            `true` | Keeps navigation working if partial fetch fails           |
| `serverSpa.outlet`             | explicit selector | Avoids ambiguous outlet detection                         |
| `serverSpa.extract`            | explicit selector | Safely extracts the relevant app container from full HTML |
| `serverSpa.afterApply`         |          function | Rehydrates bindings/controllers after DOM apply           |

---

# **4. Server Response Contract**

When the router performs a serverSpa request, the server should return either:

1. a **partial fragment** containing the outlet’s replacement children, or
2. a **full HTML document** containing an extractable outlet such as `#__app__`.

The router can handle both, but explicit outlet extraction is safer.

---

## **4.1 Partial response example**

```html
<section class="page">
  <h1>Server-rendered article</h1>
  <p>This content came from RawNode View.</p>
</section>

<script id="__RAWNODE_STATE__" type="application/json">
{
  "ctx": {
    "page": {
      "type": "article",
      "id": 42
    }
  },
  "router": {
    "serverDriven": true
  }
}
</script>
```

The router will:

* parse the response into a `<template>`;
* read JSON state from `#__RAWNODE_STATE__`;
* merge `state.ctx` into `globalThis.__RAW_STATE__`;
* merge the full state into `globalThis.__RAWNODE_STATE__`;
* strip all `<script>` tags;
* apply the remaining markup into the outlet.

---

## **4.2 Full-document response example**

```html
<!doctype html>
<html lang="en">
  <head>
    <title>Article 42</title>
  </head>

  <body>
    <div id="__app__">
      <section class="page">
        <h1>Server-rendered article</h1>
        <p>This content came from a full server document.</p>
      </section>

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
  </body>
</html>
```

With:

```js
serverSpa: {
  outlet: "#__app__",
  extract: "#__app__",
}
```

…the router extracts the children of the returned `#__app__` and applies them to the existing browser outlet.

---

# **5. Page-Specific Head Updates**

The router supports a dedicated head-update template:

```html
<template id="__RAWPRESS_SPA_HEAD__">
  <title>Article 42 — RawNode</title>
  <link rel="stylesheet" href="/assets/article.css">
  <style>
    .article-highlight {
      font-weight: 700;
    }
  </style>
</template>
```

When this template is present in the serverSpa response, the router:

* removes previously injected nodes marked with `data-rawpress-spa-head`;
* updates `document.title` if a `<title>` is provided;
* moves `link` and `style` nodes into `<head>`;
* marks those nodes with `data-rawpress-spa-head="1"`;
* removes the template from the fetched fragment.

---

## **5.1 Recommended server-side head template**

```html
<template id="__RAWPRESS_SPA_HEAD__">
  <title>{{ page.title }}</title>

  {% if page.stylesheet %}
    <link rel="stylesheet" href="{{ page.stylesheet }}">
  {% endif %}
</template>
```

> **Warning**
> Only place trusted `link` and `style` content in this template. The router moves those nodes into the real document head.

---

# **6. JSON State Contract**

The router expects page state to be delivered as JSON text inside an element with the configured id.

Default:

```html
<script id="__RAWNODE_STATE__" type="application/json">
{
  "ctx": {},
  "signals": {},
  "router": {}
}
</script>
```

The router’s merge behavior is:

```txt
state.ctx
   ↓
globalThis.__RAW_STATE__

full state object
   ↓
globalThis.__RAWNODE_STATE__
```

---

## **6.1 Recommended state shape**

```json
{
  "ctx": {
    "page": {
      "type": "product",
      "id": 1001,
      "title": "Example Product"
    },
    "user": {
      "id": 7,
      "name": "Ada"
    }
  },
  "signals": {
    "theme": "dark"
  },
  "router": {
    "serverDriven": true
  }
}
```

## **6.2 State safety rules**

Do include:

* public page data;
* non-sensitive user display data;
* feature flags;
* hydration context;
* controller boot metadata.

Do **not** include:

* passwords;
* private keys;
* long-lived access tokens;
* admin-only secrets;
* raw authorization credentials.

> **Note**
> Anything merged into browser globals is visible to client-side JavaScript.

---

# **7. Hydration with `serverSpa.afterApply`**

`serverSpa.afterApply` is the main integration point after DOM has been applied.

It receives a payload similar to:

```js
{
  outlet,
  ctx,
  state,
  to,
  from,
  url,
  pathname,
  query,
  navKind
}
```

Use it to:

* recompile directives;
* mount page controllers;
* attach event handlers;
* hydrate SSR-rendered islands;
* initialize forms/widgets;
* restore focus;
* run analytics.

---

## **7.1 Basic hydration hook**

```js
async function hydrateAfterNavigation({
  outlet,
  ctx,
  state,
  to,
  from,
  navKind,
}) {
  console.log("[hydrate]", {
    navKind,
    from: from && from.path,
    to: to.path,
    ctx,
    state,
  });

  hydrateForms(outlet, ctx);
  mountControllers(outlet, state);
  bindInteractiveWidgets(outlet);
}
```

---

## **7.2 Idempotent controller mounting**

Because `afterApply` can run after both serverSpa morphs and client-route mounts, controller bootstrapping should be idempotent.

```js
function mountControllers(root, state) {
  const nodes = root.querySelectorAll("[data-controller]");

  nodes.forEach((node) => {
    if (node.__rawnodeControllerMounted) return;

    node.__rawnodeControllerMounted = true;

    const name = node.getAttribute("data-controller");

    if (name === "tabs") {
      mountTabsController(node, state);
    }

    if (name === "modal") {
      mountModalController(node, state);
    }
  });
}
```

---

## **7.3 Controller cleanup pattern**

If your controllers attach listeners, store cleanup functions.

```js
function mountTabsController(root) {
  const buttons = Array.from(root.querySelectorAll("[data-tab]"));

  const onClick = (event) => {
    const button = event.currentTarget;
    const id = button.getAttribute("data-tab");
    activateTab(root, id);
  };

  buttons.forEach((button) => {
    button.addEventListener("click", onClick);
  });

  root.__rawnodeCleanup = () => {
    buttons.forEach((button) => {
      button.removeEventListener("click", onClick);
    });
  };
}
```

Before remounting a subtree manually:

```js
function cleanupControllers(root) {
  root.querySelectorAll("[data-controller]").forEach((node) => {
    if (typeof node.__rawnodeCleanup === "function") {
      try {
        node.__rawnodeCleanup();
      } catch {}
    }

    node.__rawnodeCleanup = null;
    node.__rawnodeControllerMounted = false;
  });
}
```

> **Tip**
> ServerSpa morphing may preserve some DOM nodes depending on the adapter. Idempotent initialization is safer than assuming every navigation creates brand-new nodes.

---

# **8. Client Routes + Server Pages Together**

You do not need to choose between “everything is a client route” and “everything is server-rendered.”

A clean hybrid strategy:

```js
const routes = [
  // Client-owned interactive pages:
  {
    path: "/dashboard",
    component: DashboardPage,
    load: loadDashboard,
  },

  {
    path: "/settings",
    component: SettingsPage,
  },

  // No catch-all here if you want unknown paths to fall through to serverSpa.
];
```

With no client catch-all, unknown URLs can fall through into `serverSpa`.

---

## **8.1 When to include a client catch-all**

Include a client catch-all when the client should own all unknown paths:

```js
const routes = [
  { path: "/", component: HomePage },
  { path: "/(.*)", component: ClientNotFoundPage },
];
```

Do **not** include a client catch-all when you want server pages to handle unknown URLs:

```js
const routes = [
  { path: "/", component: HomePage },
  { path: "/dashboard", component: DashboardPage },

  // No /(.*) route.
  // Unknown paths can go to serverSpa.
];
```

---

# **9. Forcing Server Mode from Client Code**

Sometimes a URL has a matching client route, but you still want the server to render it.

Use:

```js
await router.navigate("/products/1001", {
  forceServerSpa: true,
});
```

This is useful when:

* the server has the canonical latest markup;
* the page is CMS-managed;
* the client route is only a lightweight fallback;
* you want to refresh RawNode View state from the server.

> **Warning**
> Forced serverSpa commits a route state with `chain: []` and `data: []`, because the DOM came from the server response.

---

# **10. Link Capture Strategy in Hybrid Apps**

When `serverSpa.captureLinks` is enabled, the router intercepts same-origin links unless they opt out.

## **10.1 Normal SPA-managed link**

```html
<a href="/articles/42">Read Article</a>
```

If no client route matches `/articles/42`, serverSpa fetches and morphs it.

## **10.2 Force normal browser navigation**

```html
<a href="/download/report.pdf" data-no-spa>Download Report</a>
```

## **10.3 Avoid RawNode Reactive interception**

```html
<a href="/legacy-page" data-no-reactive>Legacy Page</a>
```

## **10.4 External links**

```html
<a href="https://example.com" target="_blank" rel="noopener noreferrer">
  External Site
</a>
```

External origins are not intercepted by serverSpa link capture.

---

# **11. WordPress / RawPress Safety Defaults**

The serverSpa click driver avoids intercepting paths beginning with:

```txt
/wp-admin
/wp-login
```

This matters for WordPress-compatible environments.

Recommended additional hardening:

```html
<a href="/wp-admin" data-no-spa>Admin</a>
<a href="/wp-login.php" data-no-spa>Login</a>
<a href="/logout" data-no-spa>Logout</a>
```

Even though admin/login prefixes are already skipped, explicit opt-outs make intent visible in templates.

---

# **12. ServerSpa Response Checklist**

Use this checklist for every server-rendered page that participates in serverSpa navigation.

## **12.1 Required**

* [ ] Response status is `2xx`.
* [ ] Response body is valid HTML.
* [ ] Returned HTML includes extractable outlet if returning a full document.
* [ ] Outlet selector matches `serverSpa.extract` or `serverSpa.outlet`.
* [ ] Markup is trusted or sanitized server-side.

## **12.2 Recommended**

* [ ] Include `#__RAWNODE_STATE__` with JSON state.
* [ ] Use `<script type="application/json">` for state payload.
* [ ] Include `#__RAWPRESS_SPA_HEAD__` when title/styles need updating.
* [ ] Keep returned HTML focused on the outlet subtree.
* [ ] Avoid inline scripts; they will be removed.

## **12.3 Optional**

* [ ] Include page controller markers like `data-controller`.
* [ ] Include hydration hints in JSON state.
* [ ] Use `data-no-spa` for links requiring hard navigation.

---

# **13. Server Handler Pseudocode**

This is a server-side conceptual pattern, not a client API.

```js
function handleRequest(req, res) {
  const isSpa =
    req.query.__raw_spa_mode === "1" ||
    req.headers["x-rawpress-spa"] === "1";

  const page = renderPage(req.url);

  if (isSpa) {
    res.setHeader("Content-Type", "text/html; charset=utf-8");

    res.end(`
      <template id="__RAWPRESS_SPA_HEAD__">
        <title>${escapeHtml(page.title)}</title>
        ${page.cssHref ? `<link rel="stylesheet" href="${escapeAttr(page.cssHref)}">` : ""}
      </template>

      <div id="__app__">
        ${page.bodyHtml}

        <script id="__RAWNODE_STATE__" type="application/json">
          ${escapeJsonForHtml(page.state)}
        </script>
      </div>
    `);

    return;
  }

  res.end(`
    <!doctype html>
    <html>
      <head>
        <title>${escapeHtml(page.title)}</title>
      </head>
      <body>
        <div id="__app__">
          ${page.bodyHtml}
          <script id="__RAWNODE_STATE__" type="application/json">
            ${escapeJsonForHtml(page.state)}
          </script>
        </div>
        <script type="module" src="/resources/assets/js/app/main.js"></script>
      </body>
    </html>
  `);
}
```

> **Security note**
> Always escape HTML, attributes, and JSON payloads correctly on the server. The router strips scripts, but it does not sanitize arbitrary HTML.

---

# **14. Initial Hydration vs Later Navigation**

## **14.1 Initial page load**

With:

```js
serverSpa: {
  fetchOnStart: false,
}
```

The router does not refetch server-rendered markup on `router.start()` for serverSpa fallback.

This is usually correct because the server already rendered the first page.

You should still run your app-level initial hydration:

```js
await router.start();

hydrateAfterNavigation({
  outlet: document.getElementById("__app__"),
  ctx: globalThis.__RAW_STATE__ || {},
  state: globalThis.__RAWNODE_STATE__ || null,
  to: router.route(),
  from: null,
  url: new URL(location.href),
  pathname: location.pathname + location.hash,
  query: router.route().query,
  navKind: "start",
});
```

---

## **14.2 Later navigations**

Later serverSpa navigations call `serverSpa.afterApply(...)` automatically after DOM application.

That means your app can use the same hydration function for both:

```js
async function hydrateAfterNavigation(payload) {
  hydrateForms(payload.outlet, payload.ctx);
  mountControllers(payload.outlet, payload.state);
}
```

---

# **15. Summary**

`createRouter.js` is especially powerful in RawPress / MVC / isomorphic environments because it does **not** force one rendering model.

It lets you combine:

* server-rendered first paint;
* client-owned interactive routes;
* server-driven fallback pages;
* RawNode View hydration;
* controller mounting;
* JSON state transfer;
* page-level head updates;
* and SPA-like navigation.

The safest production pattern is:

1. Render the initial page on the server.
2. Boot the router on the client.
3. Let client routes handle truly interactive pages.
4. Let `serverSpa` fetch/morph server pages.
5. Keep `afterApply` idempotent and fast.
6. Keep server HTML trusted and escaped.
7. Use explicit `data-no-spa` opt-outs for links that must hard-navigate.

This gives RawNode Reactive a practical hybrid model: **SPA where it helps, server rendering where it belongs.**

---

Reply: **“Begin Chapter 20”** to continue.
