# **RawNode Reactive — createRouter.js Documentation**

## **CHAPTER 4 — Quick Start & Minimal Working Router**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What You’ll Build in This Chapter**

By the end of this chapter you will have a **working client-side router** that:

* Matches URLs to routes (static + params like `/users/:id`). ✅ Confirmed 
* Mounts the matched route’s component into a DOM “outlet” (default: `#__app__`). ✅ Confirmed 
* Supports per-route async data loaders via `load({ params, query, signal })`. ✅ Confirmed 
* Lets you navigate programmatically with `router.navigate("/path")`. ✅ Confirmed 
* Optionally speeds up navigation with `router.prefetch("/path")` (SWR-style cache). ✅ Confirmed 

You’ll also learn the two most important “gotchas” that affect real apps:

* **Links are not auto-intercepted in client mode** (you must call `router.navigate()` yourself), unless you enable **serverSpa link capture**. ✅ Confirmed 
* Route matching uses `url.pathname + url.hash` (hash affects matching). ✅ Confirmed 

---

# **2. Minimal HTML Shell**

You need a DOM outlet element. By default the router looks for an element with id `__app__`. ✅ Confirmed 

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>RawNode Router Quick Start</title>
  </head>
  <body>
    <div id="__app__"></div>
    <script type="module" src="./app.js"></script>
  </body>
</html>
```

---

# **3. The Smallest Useful Router**

This is the “flat routes” version (no nested layout yet). It’s the most straightforward way to confirm everything works.

## **3.1 `app.js` — Flat Routes + Programmatic Navigation**

```js
import { createRouter } from "./reactive/router/createRouter.js";
import { h } from "./reactive/libs/core.js";
import { effect } from "./reactive/libs/reactivity.js";

/**
 * A tiny helper: the router does NOT auto-intercept links in client mode,
 * so we prevent default and call router.navigate().
 */
function Link(router, to, label) {
  return h(
    "a",
    {
      href: to,
      on: {
        click: (e) => {
          e.preventDefault();
          router.navigate(to);
        },
        // Optional: warm the SWR cache on hover
        mouseenter: () => router.prefetch(to),
      },
    },
    label
  );
}

function Nav(router) {
  return h(
    "nav",
    null,
    Link(router, "/", "Home"),
    " | ",
    Link(router, "/about", "About"),
    " | ",
    Link(router, "/users/42", "User 42")
  );
}

function Frame(router, content) {
  return h("div", null, Nav(router), h("hr"), content);
}

function Home(_ctx) {
  // Components must return a DOM Node (not a string). ✅ Confirmed
  return Frame(
    router,
    h("div", null, h("h1", null, "Home"), h("p", null, "It works!"))
  );
}

function About(_ctx) {
  return Frame(
    router,
    h("div", null, h("h1", null, "About"), h("p", null, "A second route."))
  );
}

async function User({ params, data }) {
  // `data` is the resolved value of this route record’s `load()` (see below).
  // If the loader throws, you can handle it with an `error` boundary (later).
  return Frame(
    router,
    h(
      "div",
      null,
      h("h1", null, `User: ${params.id}`),
      h("pre", null, JSON.stringify(data, null, 2))
    )
  );
}

function NotFound({ params }) {
  // Catch-all route captures the remainder in params["*"].
  return Frame(
    router,
    h(
      "div",
      null,
      h("h1", null, "Not found"),
      h("p", null, `Unmatched: ${params["*"] || ""}`)
    )
  );
}

const routes = [
  { path: "/", component: Home },
  { path: "/about", component: About },

  {
    path: "/users/:id",
    load: async ({ params, signal }) => {
      // The router provides an AbortSignal to cancel in-flight loaders
      // when navigating away. ✅ Confirmed
      const res = await fetch(`/api/users/${encodeURIComponent(params.id)}`, { signal });
      if (!res.ok) throw new Error(`Failed to load user ${params.id}`);
      return res.json();
    },
    component: User,
  },

  // Catch-all (matches anything) — optional, but useful in real apps
  { path: "/(.*)", component: NotFound },
];

const router = createRouter(routes, {
  outletId: "__app__", // default, but explicit is clearer
});

// Optional: observe route state changes (dev/debug)
effect(() => {
  const r = router.route();
  console.log("[router] path =", r.path, "params =", r.params, "query =", r.query);
});

router.start();
```

### ✅ Confirmed behaviors in this example

* `createRouter(routes, opts)` creates the router and initializes a `route` signal with `{ path, params, query, chain, data, redirectedFrom, state }`. 
* `router.start()` resolves the current URL and mounts the matched component into the outlet. 
* Route params come from `:param` segments and are `decodeURIComponent`’d. 
* `load()` receives `{ params, query, signal }` and runs sequentially per chain record that defines a loader. 
* Components **must return a DOM Node**; if not, the router falls back to an empty text node. 
* Query parsing turns duplicate keys into arrays (e.g. `?tag=a&tag=b`). 

---

# **4. Nested Layouts (Without “Index Route” Collisions)**

Nested layouts are supported via parent pointers (`chainFrom(record)`), and the router will render from leaf → root, passing `children` upward. ✅ Confirmed 

However, you must be careful with “index routes”:

* If a parent layout record and a child record end up with the **same `fullPath`** (commonly both become `/`), the matcher can select the “wrong one” because they compile to the same pattern and ranking ties. ✅ Confirmed (why it can happen) 

## **4.1 Practical pattern: “layout-only parent” + absolute child paths**

Because `buildRecord()` treats any route whose `path` starts with `/` as **absolute** (it does *not* join with the parent), you can create a parent layout record that’s never directly matched, and give children absolute paths. ✅ Confirmed 

```js
function AppLayout({ children }) {
  return h("div", null, Nav(router), h("hr"), children);
}

const routes = [
  {
    // Layout-only record: give it a non-conflicting path.
    // It will almost never be navigated to, but it can still be a parent wrapper.
    path: "/__layout",
    layout: AppLayout,
    children: [
      { path: "/", component: Home },
      { path: "/about", component: About },
      { path: "/users/:id", load: /* same as before */, component: User },
      { path: "/(.*)", component: NotFound },
    ],
  },
];
```

Why this works:

* The *matched* record is `/`, `/about`, etc.
* `chainFrom(matchedRecord)` walks parent pointers and includes the layout record even though its own `fullPath` doesn’t match the URL. ✅ Confirmed 

---

# **5. Prefetch in 3 Lines (SWR Cache)**

The router builds an internal prefetch module with:

* Default TTL of **30 seconds**. ✅ Confirmed 
* “Reuse if fresh” based on `(url.pathname + url.search)` plus chain identity. ✅ Confirmed 

## **5.1 Use it on hover / near-viewport**

```js
function Link(router, to, label) {
  return h("a", {
    href: to,
    on: {
      mouseenter: () => router.prefetch(to), // caches loader results
      click: (e) => { e.preventDefault(); router.navigate(to); },
    },
  }, label);
}
```

✅ Confirmed: prefetch is exposed as `router.prefetch(path, opt)` and calls the prefetcher’s `prefetch()` internally. 

---

# **6. Debug Hooks You’ll Actually Use**

## **6.1 The `route` signal (reactive)**

The router’s `route` is a RawNode Reactive `signal()`. ✅ Confirmed 

That means you can read it as a function:

```js
const r = router.route();
console.log(r.path, r.params, r.query);
```

…and you can react to it using `effect()`:

```js
import { effect } from "./reactive/libs/reactivity.js";

effect(() => {
  const r = router.route(); // tracked read
  document.title = `Route: ${r.path}`;
});
```

✅ Confirmed: `signal()` registers dependencies on read and notifies dependents on `.set()`. 

## **6.2 Router lifecycle events**

There is a small event bus built in, with `router.on(name, fn)` / `router.off(name, fn)`. ✅ Confirmed 

Events emitted by the navigation pipeline include:

* `navigate:will-leave`
* `navigate:will-enter`
* `navigate:commit`
* `navigate:end`

✅ Confirmed  

Example:

```js
router.on("navigate:commit", ({ to, from }) => {
  console.log("Committed:", from?.path, "→", to.path);
});
```

---

# **7. Adding One Guard (Optional, But Common)**

Guards are configured through `router.addGuards({...})` (also aliased as `router.useGuard(...)`). ✅ Confirmed 

Guard return behavior:

* return `false` → cancel
* return `"/somewhere"` → redirect
* return `{ redirect: "/somewhere", replace: true }` → redirect with replace

✅ Confirmed 

Example “auth” redirect:

```js
router.addGuards({
  beforeEach(to, from) {
    const isLoggedIn = !!window.sessionStorage.getItem("auth");
    if (!isLoggedIn && to.path.startsWith("/users/")) return "/about";
    return true;
  },
});
```

---

# **8. Quick Start Gotchas Checklist**

These are the issues that most often make a first-time setup feel “broken”.

## **8.1 Link clicks don’t navigate**

✅ Confirmed: in client routing mode, createRouter does **not** automatically intercept `<a>` clicks. You must call `router.navigate()` yourself (like in the `Link()` helper). 

🧪 Optional: if `serverSpa` is enabled and `captureLinks !== false`, a click-capture handler *is* installed to call `internalNavigate()` for same-origin links. 

## **8.2 Hash fragments affect matching**

✅ Confirmed: route matching uses `pathname = url.pathname + (url.hash || "")`. So `/about#team` matches against the string `"/about#team"`. 

Practical implication for Quick Start:

* If you want classic “anchor links” like `/about#team`, prefer letting the browser handle them (don’t intercept), or define route patterns that intentionally include hashes.

## **8.3 Component returns**

✅ Confirmed: if a route component returns something that is not a DOM node (like a string), the router will render an empty text node. 

## **8.4 `useParams()` / `useQuery()` update behavior**

⚠️ Needs verification in *this snapshot*: `signals.js` attempts to use `_routeSig.subscribe(...)`, but the `signal()` implementation shown does not expose `.subscribe`.  

**Safe Quick Start recommendation:** read `router.route().params` / `router.route().query` inside `effect()` instead of relying on `useParams()`/`useQuery()` until the subscribe mechanism is confirmed in your build.

---

# **9. Chapter Summary**

You now have a working router that can:

* Render routes into `#__app__` and re-render on navigation. ✅ Confirmed 
* Navigate programmatically (`router.navigate(path)`) and prefetch route data (`router.prefetch(path)`). ✅ Confirmed  
* Load data per-route with cancellation (`load({ signal })`). ✅ Confirmed 
* Provide a route state signal and lifecycle events for debugging/telemetry. ✅ Confirmed 

---

## **Implementation references used in this chapter**

* `createRouter.js` 
* `matcher.js` 
* `prefetch.js` 
* `guards.js` 
* `history.js` 
* `core.js` 
* `reactivity.js` 
* `signals.js` 

---

Reply: **"Begin Chapter 5"** to continue.
