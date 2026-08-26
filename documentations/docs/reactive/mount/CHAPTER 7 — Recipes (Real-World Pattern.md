# **RawNode Reactive — `resources/assets/js/reactive/component/mount.js` Documentation**

## **CHAPTER 7 — Recipes (Real-World Patterns)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter is a collection of **production patterns** you can copy/paste and adapt. Each recipe is intentionally:

* **Mount.js-first** (uses only what `mount.js` truly exposes)
* **Build-free friendly** (ESM imports, browser-native APIs)
* **Explicit about gotchas** (especially hydration, scheduling, and error handling)

> **Tip**
> If you ever feel “my click handler fires twice” or “listeners accumulate”, read Recipe 4 + the gotchas in Recipe 6.
> With the provided `directives.js` implementation, repeated directive passes can duplicate wiring unless your DOM nodes are replaced.

---

# **2. Recipe 1 — Mount a Small Widget into a Server-Rendered Page**

## **Scenario**

You have a mostly server-rendered page (WordPress / Blade / CMS), and you want to mount a small interactive island.

## **Code**

### HTML

```html
<div class="profile">
  <h2>User</h2>
  <div id="follow-widget"></div>
</div>

<script type="module">
  import { mount } from "/resources/assets/js/reactive/component/mount.js";

  const FollowButton = {
    __rnr: { name: "FollowButton" },
    __setup(props, ctx) {
      const btn = document.createElement("button");
      btn.type = "button";

      const update = () => {
        btn.textContent = props.following ? "Following" : "Follow";
        btn.disabled = !!props.pending;
      };

      btn.addEventListener("click", async () => {
        // pretend async
        ctx.emit("toggle", { next: !props.following });
      });

      update();
      return btn;
    },
  };

  const handle = mount(FollowButton, "#follow-widget", {
    props: { following: false, pending: false },
  });

  // Host controls props (e.g., fetch, websocket, etc.)
  handle.context.on("toggle", async ({ next }) => {
    await handle.setProps({ pending: true });
    await new Promise((r) => setTimeout(r, 500));
    await handle.setProps({ pending: false, following: next });
  });

  // later (optional)
  // handle.dispose();
</script>
```

## **Explanation**

* `mount()` returns a `handle` you control.
* `setProps()` shallow-merges and rerenders.
* This keeps the widget isolated and avoids adopting a full SPA.

## **Gotchas + Best Practices**

* **Best practice:** treat `props` as **render inputs**, not mutable state (see Chapter 6 §4).
* **Gotcha:** `ctx.onMount(...)` and `options.onMounted(...)` run after **every render**, not once.

---

# **3. Recipe 2 — Named Slots for Layout Components**

## **Scenario**

You want a reusable layout component that accepts multiple slot regions (`header`, `default`, `footer`).

## **Code**

```js
import { mount } from "/resources/assets/js/reactive/component/mount.js";

const Panel = {
  __rnr: { name: "Panel" },
  __setup(props) {
    // Use DOM nodes (safe) and <slot> placeholders (simple projection).
    const root = document.createElement("section");
    root.className = "panel";

    const header = document.createElement("header");
    header.innerHTML = `<slot name="header"></slot>`;

    const body = document.createElement("div");
    body.className = "panel-body";
    body.innerHTML = `<slot name="default"></slot>`;

    const footer = document.createElement("footer");
    footer.innerHTML = `<slot name="footer"></slot>`;

    root.append(header, body, footer);
    return root;
  },
};

mount(Panel, "#app", {
  slots: {
    header: () => {
      const h = document.createElement("h3");
      h.textContent = "Settings";
      return h;
    },

    default: () => {
      // You can return a DocumentFragment too.
      const frag = document.createDocumentFragment();
      const p = document.createElement("p");
      p.textContent = "Panel content goes here.";
      frag.appendChild(p);
      return frag;
    },

    footer: () => {
      const small = document.createElement("small");
      small.textContent = "Saved automatically";
      return small;
    },
  },
});
```

## **Explanation**

* Slots are projected by `mount.js` by replacing `<slot>` elements in the rendered output.
* A slot value can be a function, a DOM node, a fragment, a string, etc. (Chapter 5 §3.3).

## **Gotchas + Best Practices**

* **Best practice:** return DOM nodes for slots when content could be user-controlled.
* **Gotcha:** if a slot returns a **string**, it becomes **HTML** (parsed via `<template>.innerHTML`).

---

# **4. Recipe 3 — Async Setup + Suspense Fallback + Error Handling**

## **Scenario**

Your component’s setup needs async data. You want:

* a loading fallback
* safe handling if async setup fails
* predictable “error UI” instead of blank output

## **Code**

```js
import { mount } from "/resources/assets/js/reactive/component/mount.js";

const UserCard = {
  __rnr: { name: "UserCard", options: { suspense: true } },

  async __setup(props, ctx) {
    // Register an error hook (called when async setup rejects)
    ctx.onError((err) => {
      console.warn("[UserCard] ctx.onError:", err);
    });

    // Simulate fetch
    const user = await fakeFetchUser(props.userId);

    const el = document.createElement("div");
    el.className = "user-card";
    el.textContent = `User: ${user.name}`;
    return el;
  },
};

function fakeFetchUser(id) {
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      if (String(id) === "404") reject(new Error("User not found"));
      else resolve({ id, name: "Ada Lovelace" });
    }, 600);
  });
}

const handle = mount(UserCard, "#app", {
  props: { userId: "123" },

  slots: {
    fallback: () => {
      const el = document.createElement("div");
      el.textContent = "Loading user…";
      return el;
    },
  },

  // Mount-bus listener for async setup errors
  plugins: [
    {
      onError(err, meta) {
        console.warn("[mount bus] async setup error:", err, meta);
      },
    },
  ],
});

// Trigger an error render:
setTimeout(() => handle.setProps({ userId: "404" }), 1200);
```

## **Explanation**

✅ Confirmed behavior in `mount.js` for async setup:

* Shows the fallback (only if `meta.options.suspense` and `slots.fallback` exist)
* Catches Promise rejection
* Fires:

  * `ctx._fireError(err)` → calls `ctx.onError(...)`
  * `bus.emit("onError", err, { phase: "setup" })`
* Falls back to an empty text node for the rendered view

## **Gotchas + Best Practices**

* **Best practice:** if setup might throw, prefer `async __setup()` so failures are caught.
* **Gotcha:** synchronous throws inside `__setup()` are not caught by `mount.js`’s async error handler path (Chapter 5 §5.3). If you want uniform behavior, always return a Promise.

---

# **5. Recipe 4 — SSR Hydration: Keep Server DOM, Bind Behavior via Directives**

## **Scenario**

You have server-rendered HTML already in the DOM. You want `mount()` to:

* **not replace** the markup
* attach behavior (events / models) using the directive pass

This is exactly what `hydrate: true` is for (Chapter 6 §8).

## **Code**

### Server-rendered HTML (already on page)

```html
<div id="app">
  <h1>Hello</h1>

  <!-- directives.js (as provided) binds r-on:* and x-model -->
  <input x-model="name" />
  <button r-on:click="submit">Save</button>

  <p>Preview: <span id="preview"></span></p>
</div>

<script type="module">
  import { mount } from "/resources/assets/js/reactive/component/mount.js";
  import { signal, effect } from "/resources/assets/js/reactive/libs/effect-shim.js";

  const HydrateIsland = {
    __rnr: { name: "HydrateIsland" },

    __setup(props, ctx) {
      // Provide the signal that x-model expects
      ctx.name = signal(props.initialName || "");

      // Provide the method r-on:click expects
      ctx.submit = () => alert("Saved: " + ctx.name());

      // Any additional non-directive behavior can be bound manually too
      const preview = document.querySelector("#preview");
      effect(() => {
        if (preview) preview.textContent = ctx.name();
      });

      // IMPORTANT: In hydrate mode, the returned view is NOT inserted.
      // Return anything; DOM stays server-rendered.
      return null;
    },
  };

  mount(HydrateIsland, "#app", {
    props: { initialName: "Ada" },
    hydrate: true,
  });
</script>
```

## **Explanation**

✅ Confirmed:

* `hydrate: true` makes mount call `adapter.hydrate(root, ctx, ...)` instead of replace.
* The directive pass runs afterward (`compileAll` → `applyDirectivesTree` → `compileOnBind`).

## **Gotchas + Best Practices**

* **Best practice:** use hydrate only when the server DOM is canonical.
* **Gotcha:** in hydrate mode, **your view output is not rendered** (Chapter 5 §5.4).
* **Gotcha (directive duplication risk):** `mount.js` runs multiple directive phases. With the provided `directives.js`, repeated passes can add multiple listeners unless nodes are replaced. In hydrate mode, nodes usually **persist**, so avoid frequent rerenders (`setProps`) unless your directive layer is idempotent.

---

# **6. Recipe 5 — Inject Services via `options.context` (API clients, feature flags, caches)**

## **Scenario**

You want dependency injection without global variables:

* API clients
* logging services
* feature flags
* store/cache handles

## **Code**

```js
import { mount } from "/resources/assets/js/reactive/component/mount.js";

const Dashboard = {
  __rnr: { name: "Dashboard" },

  __setup(props, ctx) {
    const api = ctx.use("api");
    const flags = ctx.use("flags", { beta: false });

    const el = document.createElement("div");
    el.innerHTML = `
      <h2>Dashboard</h2>
      <p id="status"></p>
      <p>Beta enabled: <strong>${flags.beta ? "yes" : "no"}</strong></p>
    `;

    const status = el.querySelector("#status");
    if (api && status) {
      api.get("/status").then((s) => (status.textContent = "Status: " + s));
    } else if (status) {
      status.textContent = "No API injected.";
    }

    return el;
  },
};

const api = {
  async get(path) {
    // Minimal stub
    await new Promise((r) => setTimeout(r, 200));
    return path === "/status" ? "OK" : "Unknown";
  },
};

mount(Dashboard, "#app", {
  context: {
    api,
    flags: { beta: true },
  },
});
```

## **Explanation**

* `options.context` is copied into the component’s internal bag via `ctx.provide(k,v)`.
* Use `ctx.use(key, fallback)` to retrieve it.

## **Gotchas + Best Practices**

* **Gotcha:** `options.context` is applied **after** legacy `onCreate` plugin hook runs (Chapter 6 §6.2). If a legacy plugin needs these values, you must inject via the plugin system instead.
* **Best practice:** keep injected objects stable; treat them as services, not “props”.

---

# **7. Recipe 6 — Observability: Instrument Mount Lifecycle with Bus Hooks**

## **Scenario**

You want to measure or log:

* directive pass timing
* hydration attempts
* unmount lifecycle

## **Code**

```js
import { mount } from "/resources/assets/js/reactive/component/mount.js";

const App = {
  __rnr: { name: "App" },
  __setup() {
    const el = document.createElement("div");
    el.textContent = "Hello";
    return el;
  },
};

const t = () => (performance?.now ? performance.now() : Date.now());

const handle = mount(App, "#app", {
  plugins: [
    {
      onDirectivePass(info) {
        if (info.phase === "start") this._t0 = t();
        if (info.phase === "end") console.log("[directivePass] ms:", (t() - this._t0).toFixed(2));
      },

      onBeforeHydrate({ root }) {
        console.log("[hydrate] about to hydrate:", root.id || root);
        // return false; // can veto hydration
      },

      onBeforeUnmount({ root }) {
        console.log("[unmount] starting:", root.id || root);
      },

      onUnmounted({ root }) {
        console.log("[unmount] done:", root.id || root);
      },
    },
  ],
});

// Also possible: subscribe using handle.on(name, fn)
const off = handle.on("onDirectivePass", (info) => {
  console.log("[subscriber] directive pass:", info.phase);
});

// Later:
// off();
// handle.dispose();
```

## **Explanation**

* `options.plugins` installs “bus plugins” that receive event hooks.
* `handle.on(name, fn)` subscribes to named events.

## **Gotchas + Best Practices**

* **Best practice:** prefer `options.plugins` or `handle.on(...)`.
* **Gotcha:** `handle.plugin(p)` (not shown here) can cause the same function to run twice due to how `createBus()` registers plugin methods + listeners (Chapter 5 §7.4).

---

# **8. Recipe 7 — SPA Navigation by Swapping Components (with SDSPA Fallback + Guard)**

## **Scenario**

You want SPA-like navigation without committing to a full router module:

* map paths → component modules
* use History API
* guard routes (auth check)
* fallback to full page load when missing

## **Code**

```js
import { mount } from "/resources/assets/js/reactive/component/mount.js";

// Route table: dynamic imports (prefetch-friendly)
const routes = {
  "/": () => import("/ui/Home.js"),
  "/account": () => import("/ui/Account.js"),
  "/login": () => import("/ui/Login.js"),
};

let current = null;

async function canEnter(path) {
  // Example guard: require auth for /account
  if (path === "/account") {
    const authed = Boolean(localStorage.getItem("authed"));
    return authed ? true : "/login";
  }
  return true;
}

async function show(path, { replace = false } = {}) {
  const guard = await canEnter(path);
  if (guard !== true) {
    // redirect
    return show(String(guard), { replace: true });
  }

  const load = routes[path];
  if (!load) {
    // SDSPA fallback: let server handle it
    location.href = path;
    return;
  }

  try {
    const mod = await load();
    const Factory = mod.default || mod.Component || mod.factory;
    if (!Factory) throw new Error("Route module did not export a component factory");

    // Swap mount. mount() will auto-unmount any previous instance on the same root.
    current = mount(Factory, "#app", { props: { path } });

    // Update URL
    if (replace) history.replaceState({}, "", path);
    else history.pushState({}, "", path);
  } catch (e) {
    console.error("Failed to load route:", e);
    location.href = path; // SDSPA fallback
  }
}

// link interception (SPA enhancement)
document.addEventListener("click", (e) => {
  const a = e.target?.closest?.("a[href]");
  if (!a) return;

  const href = a.getAttribute("href");
  if (!href || href.startsWith("http") || href.startsWith("#")) return;

  // Basic "SPA only for same-origin paths"
  e.preventDefault();
  show(href);
});

// back/forward
addEventListener("popstate", () => show(location.pathname, { replace: true }));

// initial
show(location.pathname || "/", { replace: true });
```

## **Explanation**

* This pattern uses `mount()` as the “view switcher”.
* You get an SDSPA fallback by sending unknown or failed routes back to the server.

## **Gotchas + Best Practices**

* **Best practice:** keep your route modules’ default export as a valid ComponentFactory (`__rnr + __setup`).
* **Gotcha:** because `mount()` auto-unmounts the previous root instance, you should not rely on an old handle after navigation.
* **Gotcha:** if you need a transition between pages, wrap `show()` with the technique from Recipe 8.

---

# **9. Recipe 8 — Page Transitions Around Mount Swaps (Fade Out → Swap → Fade In)**

## **Scenario**

You want a simple, framework-native “page transition” when swapping components.

Mount itself doesn’t guarantee morph callbacks from the adapter (adapter-dependent), so this recipe uses:

* CSS transition on the mount root
* swap at the right time
* `onMounted` for “after commit”

## **Code**

### CSS

```html
<style>
  #app {
    transition: opacity 180ms ease;
    opacity: 1;
  }
  #app.is-leaving {
    opacity: 0;
  }
</style>
```

### JS helper (wrap your navigation)

```js
import { mount } from "/resources/assets/js/reactive/component/mount.js";

let current = null;

function waitTransition(el) {
  return new Promise((resolve) => {
    const done = () => {
      el.removeEventListener("transitionend", done);
      resolve();
    };
    el.addEventListener("transitionend", done, { once: true });
    // Safety: if transition doesn't fire
    setTimeout(resolve, 240);
  });
}

async function swap(Factory, rootSel, opts = {}) {
  const root = document.querySelector(rootSel);
  if (!root) throw new Error("missing root");

  root.classList.add("is-leaving");
  await waitTransition(root);

  current = mount(Factory, root, {
    ...opts,
    onMounted() {
      // Fade in after commit
      root.classList.remove("is-leaving");
    },
  });
}

// usage:
// await swap(Home, "#app");
// await swap(Account, "#app");
```

## **Explanation**

* `swap()` fades out the old view (unmount happens inside `mount()` automatically).
* After mount commits, `onMounted()` removes the leaving class to fade in.

## **Gotchas + Best Practices**

* **Best practice:** keep transitions short; long transitions make rerenders feel laggy.
* **Gotcha:** `onMounted` runs after every render. If your component rerenders often, guard the fade-in logic if necessary.

---

# **10. Recipe 9 — Prefetch Component Modules (Hover → Faster Navigation)**

## **Scenario**

You use dynamic imports for routes (Recipe 7) and want “instant” navigation:

* prefetch on hover / focus
* reuse the same Promise on click

## **Code**

```js
const routes = {
  "/": () => import("/ui/Home.js"),
  "/account": () => import("/ui/Account.js"),
  "/login": () => import("/ui/Login.js"),
};

const prefetched = new Map();

function prefetch(path) {
  if (!routes[path]) return;
  if (!prefetched.has(path)) prefetched.set(path, routes[path]());
  return prefetched.get(path);
}

document.addEventListener("mouseover", (e) => {
  const a = e.target?.closest?.("a[href]");
  if (!a) return;
  const href = a.getAttribute("href");
  if (routes[href]) prefetch(href);
});

document.addEventListener("focusin", (e) => {
  const a = e.target?.closest?.("a[href]");
  if (!a) return;
  const href = a.getAttribute("href");
  if (routes[href]) prefetch(href);
});

// In your show(path), prefer the prefetched promise:
async function loadRoute(path) {
  return prefetched.get(path) || routes[path]?.();
}
```

## **Explanation**

* Prefetching is just dynamic import caching.
* You don’t need router infrastructure to get “prefetch UX”.

## **Gotchas + Best Practices**

* **Best practice:** prefetch only same-origin internal pages.
* **Gotcha:** be mindful of mobile data usage—consider guarding prefetch with `navigator.connection?.saveData`.

---

# **11. Recipe 10 — Scroll Restoration for Mount-Swapped Views**

## **Scenario**

You’re building a SPA-like experience (Recipe 7), and want scroll restoration:

* save scroll position per path before leaving
* restore after mount commit

## **Code**

```js
import { mount } from "/resources/assets/js/reactive/component/mount.js";

const scrollPos = new Map();
let currentPath = location.pathname;

function saveScroll(path) {
  scrollPos.set(path, window.scrollY || 0);
}

function restoreScroll(path) {
  const y = scrollPos.get(path) || 0;
  window.scrollTo(0, y);
}

async function show(path, Factory) {
  saveScroll(currentPath);

  mount(Factory, "#app", {
    props: { path },
    onMounted() {
      restoreScroll(path);
    },
  });

  currentPath = path;
  history.pushState({}, "", path);
}
```

## **Explanation**

* The `onMounted()` hook is a reliable “after commit” place to restore scroll.
* This is “good enough” for many apps without a router module.

## **Gotchas + Best Practices**

* **Best practice:** if your view loads async content, restore scroll after content is present (use an async setup + restore after data, or restore twice).
* **Gotcha:** if you use `hydrate: true`, you’re not replacing DOM, so scroll restoration might be less necessary (but still useful after async content).

---

Reply: **“Begin Chapter 8”** to continue.
