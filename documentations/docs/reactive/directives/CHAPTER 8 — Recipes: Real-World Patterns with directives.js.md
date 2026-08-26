# **RawNode Reactive — resources/assets/js/reactive/libs/directives.js Documentation**

## **CHAPTER 8 — Recipes: Real-World Patterns with directives.js**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter turns the `directives.js` APIs into production patterns.

Every recipe is based on behavior confirmed in the provided module:

* `compile()` / `applyDirectivesTree()` bind `r-on:*` and `x-model`
* `rshow()` toggles `display`
* `rmodel()` performs robust two-way form binding
* `ron()` provides advanced event binding and modifiers
* `rbind()` safely binds text/html/class/style/props/attrs
* `rlist()` renders keyed lists
* `rlink()` intercepts SPA-style navigation
* `rprefetch()` schedules router prefetch behavior
* `disposeNode()` helps teardown tracked effects/listeners

> Note
> When a recipe needs a router, transition layer, route guard, or persistence layer, the recipe uses a **minimal local stub**. Those features are **not invented as part of `directives.js`**; they are composed around the APIs that the module actually exposes.

---

# **2. Recipe Index**

| Recipe | Pattern                                                   | APIs Used                                     |
| ------ | --------------------------------------------------------- | --------------------------------------------- |
| 1      | Progressive enhancement for SSR/static HTML               | `compile()`, `x-model`, `r-on:*`, `rbind()`   |
| 2      | Rich form field with debounce, trim, validation           | `rmodel()`, `rbind()`, `effect()`             |
| 3      | Show/hide panel with outside click + Escape key           | `rshow()`, `ron()`                            |
| 4      | Safe HTML binding with explicit trusted HTML escape hatch | `rbind()`, `htmlUnsafe()`                     |
| 5      | Keyed list rendering with add/remove/reorder              | `rlist()`, `setDirectiveSchedulerPolicy()`    |
| 6      | SPA navigation links                                      | `rlink()`                                     |
| 7      | SDSPA / server fallback navigation                        | `rlink()` with router fallback                |
| 8      | Prefetch links on hover / visibility / immediate          | `rprefetch()`                                 |
| 9      | Route guard composition                                   | `ron()` or guarded router passed to `rlink()` |
| 10     | Scroll restoration after navigation                       | `rlink()` + router stub                       |
| 11     | Hydration-style enhancement of server-rendered markup     | `compile()`, `disposeNode()`                  |
| 12     | Error instrumentation and lifecycle logging               | DomX `on()`, directive lifecycle events       |

---

# **3. Recipe 1 — Progressive Enhancement for SSR or Static HTML**

## **3.1 Scenario**

You have HTML already rendered by the server or by a static template. You want to add:

* input state
* click handlers
* live text output

without replacing the DOM.

This is the safest starting pattern for RawNode Reactive directives.

---

## **3.2 Code**

### **HTML**

```html
<section id="profile-card">
  <label>
    Display name:
    <input x-model="displayName" />
  </label>

  <button r-on:click="save">Save</button>

  <p>Status: <span id="profile-status"></span></p>
  <p>Preview: <strong id="display-preview"></strong></p>
</section>
```

### **JavaScript**

```js
import { signal } from "./reactivity.js";
import { compile, rbind } from "./directives.js";

const displayName = signal("Ada");
const status = signal("Idle");

const ctx = {
  displayName,

  async save() {
    status.set("Saving...");

    await new Promise(resolve => setTimeout(resolve, 300));

    status.set("Saved " + displayName());
  }
};

const root = document.getElementById("profile-card");

// compile() binds r-on:* and x-model in this module.
const unbind = compile(root, ctx);

// rbind() handles reactive text output.
rbind(document.getElementById("profile-status"), "textContent", status);
rbind(document.getElementById("display-preview"), "textContent", displayName);

// Optional teardown when removing the region:
// unbind();
```

---

## **3.3 Explanation**

This recipe uses the current scanner-supported syntax:

```html
<input x-model="displayName">
<button r-on:click="save">
```

`compile(root, ctx)` wires:

* `x-model="displayName"` → `ctx.displayName`
* `r-on:click="save"` → `ctx.save`

Then `rbind()` is used for output, because the current scanner does **not** automatically apply `r-bind:*`.

---

## **3.4 Gotchas + Best Practices**

> Warning
> Do not call `compile(root, ctx)` repeatedly on the same DOM without calling the returned `unbind()` first. The scanner checks `_rnr_bound`, but the provided source does not set it.

Best practice:

```js
let unbind = compile(root, ctx);

// Before re-compiling:
unbind();
unbind = compile(root, ctx);
```

---

# **4. Recipe 2 — Rich Form Field with Debounce, Trim, and Validation**

## **4.1 Scenario**

You want a search field that:

* trims whitespace
* debounces input
* validates minimum length
* updates status text reactively

The current `x-model` scanner is intentionally simple, so use `rmodel()` directly for richer form behavior.

---

## **4.2 Code**

### **HTML**

```html
<div id="search-box">
  <input id="search-input" placeholder="Search docs…" />
  <p id="search-status"></p>
</div>
```

### **JavaScript**

```js
import { signal, computed } from "./reactivity.js";
import { rmodel, rbind } from "./directives.js";

const query = signal("");

const status = computed(() => {
  const q = query();

  if (!q) return "Type to search.";
  if (q.length < 3) return "Keep typing — use at least 3 characters.";

  return "Searching for: " + q;
});

rmodel(document.getElementById("search-input"), query, {
  trim: true,
  debounce: 200
});

rbind(document.getElementById("search-status"), "textContent", status);
```

---

## **4.3 Explanation**

`rmodel()` is stronger than scanner `x-model`.

It supports:

* `trim`
* `number`
* `lazy`
* `debounce`
* custom `parse`

This recipe uses:

```js
{ trim: true, debounce: 200 }
```

The binding pipeline is:

```txt
input event
  → wait 200ms
  → read input value
  → trim
  → query.set(next)
  → computed status updates
  → rbind writes textContent
```

---

## **4.4 Gotchas + Best Practices**

> Warning
> In the provided source, pending debounce timers are not cleared during cleanup. If you remove the input while a debounce is pending, one delayed commit may still run.

Best practices:

* Use debounce for search/filter inputs.
* Use `lazy: true` for expensive validation.
* Avoid `trim: true` on fields where whitespace matters, such as code or passwords.
* Avoid `number: true` when empty string must remain `""`, because `Number("")` becomes `0`.

---

# **5. Recipe 3 — Dropdown / Modal with Outside Click and Escape Key**

## **5.1 Scenario**

You want a panel that:

* opens/closes from a button
* hides with `display: none`
* closes on outside click
* closes on Escape

Use `rshow()` for display and `ron()` for event modifiers.

---

## **5.2 Code**

### **HTML**

```html
<button id="menu-button">Menu</button>

<div id="menu-panel" style="display: block; border: 1px solid #ccc; padding: 1rem;">
  <p>Menu content</p>
</div>
```

### **JavaScript**

```js
import { signal } from "./reactivity.js";
import { rshow, ron } from "./directives.js";

const open = signal(false);

const button = document.getElementById("menu-button");
const panel = document.getElementById("menu-panel");

rshow(panel, open);

ron(button, "click", () => {
  open.set(v => !v);
});

ron(panel, "click", () => {
  open.set(false);
}, {
  mod: {
    outside: true
  }
});

ron(document.body, "keydown", () => {
  open.set(false);
}, {
  mod: {
    document: true,
    esc: true
  }
});
```

---

## **5.3 Explanation**

`rshow(panel, open)` watches the signal and toggles:

```js
panel.style.display = open() ? previousDisplay : "none";
```

`ron(panel, "click", ..., { mod: { outside: true } })` only runs when the event target is outside the panel.

The Escape listener uses:

```js
{ document: true, esc: true }
```

which makes `ron()` attach directly to `document` and apply the key filter.

---

## **5.4 Gotchas + Best Practices**

> Note
> `rshow()` hides the element visually with `display: none`; it does not remove it from the DOM. Use `rif()` if you need true insert/remove behavior.

> Warning
> The outside-click listener is attached to document-level event flow. If your app has other global click handlers, test ordering carefully.

Best practices:

* Use `rshow()` for quick toggles.
* Use `rif()` for expensive content that should not remain in the DOM.
* Use `document: true` for global keyboard shortcuts.
* Keep modal focus management in a separate accessibility layer; `directives.js` does not implement focus trapping.

---

# **6. Recipe 4 — Safe HTML Binding with Explicit Trusted HTML**

## **6.1 Scenario**

You need to display user-generated text safely, but occasionally render trusted HTML from your own system.

`rbind()` is safe by default for HTML-like keys.

---

## **6.2 Code**

### **HTML**

```html
<h3>Safe output</h3>
<div id="safe-output"></div>

<h3>Trusted HTML output</h3>
<div id="trusted-output"></div>
```

### **JavaScript**

```js
import { signal } from "./reactivity.js";
import { rbind, htmlUnsafe } from "./directives.js";

const userText = signal("<strong>This should not become HTML</strong>");

const trustedHtml = signal(`
  <strong>Trusted system content</strong>
`);

rbind(document.getElementById("safe-output"), "innerHTML", userText);

rbind(
  document.getElementById("trusted-output"),
  "innerHTML",
  () => htmlUnsafe(trustedHtml())
);
```

---

## **6.3 Explanation**

When `key` is `"html"` or `"innerHTML"`:

* normal values are written through `textContent`
* values from `htmlUnsafe()` are written through `innerHTML`

That means this is safe:

```js
rbind(el, "innerHTML", userText);
```

And this is intentionally unsafe:

```js
rbind(el, "innerHTML", () => htmlUnsafe(trustedHtml()));
```

---

## **6.4 Gotchas + Best Practices**

> Warning
> `htmlUnsafe()` bypasses safe output. Do not pass unsanitized user input to it.

Best practices:

* Use `textContent` or safe `innerHTML` binding for user content.
* Only use `htmlUnsafe()` for content you fully control or have sanitized.
* Prefer a dedicated sanitizer before `htmlUnsafe()` if HTML comes from a CMS, markdown renderer, or external service.

---

# **7. Recipe 5 — Keyed List Rendering with Add, Remove, and Reorder**

## **7.1 Scenario**

You need a reactive list that can:

* add items
* remove items
* reorder items
* avoid recreating existing nodes unnecessarily

Use `rlist()`.

---

## **7.2 Code**

### **HTML**

```html
<div>
  <button id="add-row">Add row</button>
  <button id="reverse-rows">Reverse</button>
  <div id="rows"></div>
</div>
```

### **JavaScript**

```js
import { signal } from "./reactivity.js";
import {
  rlist,
  setDirectiveSchedulerPolicy,
  disposeNode
} from "./directives.js";

setDirectiveSchedulerPolicy({
  mode: "raf",
  budgetMs: 6
});

let nextId = 4;

const rows = signal([
  { id: 1, label: "Alpha" },
  { id: 2, label: "Beta" },
  { id: 3, label: "Gamma" }
]);

const host = document.getElementById("rows");

const list = rlist(host, {
  each: rows,

  key(row) {
    return row.id;
  },

  render(row) {
    const el = document.createElement("div");
    el.textContent = row.label + " (#" + row.id + ")";

    const remove = document.createElement("button");
    remove.textContent = "Remove";
    remove.addEventListener("click", () => {
      rows.set(current => current.filter(x => x.id !== row.id));
    });

    el.append(" ", remove);

    return el;
  }
});

document.getElementById("add-row").addEventListener("click", () => {
  rows.set(current => current.concat({
    id: nextId,
    label: "Row " + nextId
  }));

  nextId++;
});

document.getElementById("reverse-rows").addEventListener("click", () => {
  rows.set(current => current.slice().reverse());
});

// Later teardown:
// list.dispose();
// disposeNode(host);
```

---

## **7.3 Explanation**

`rlist()` requires:

```js
{
  each,
  key,
  render
}
```

It creates and tracks nodes by stringified key.

It performs:

1. create missing nodes
2. remove stale nodes
3. reorder nodes in chunks

The scheduler preset:

```js
{ mode: "raf", budgetMs: 6 }
```

helps avoid long synchronous DOM work.

---

## **7.4 Gotchas + Best Practices**

> Warning
> In the provided source, stale list nodes are removed with `node.remove()` and are not explicitly passed through `disposeNode(node)`. If item nodes contain reactive effects/listeners, enable DomX auto-dispose or handle item cleanup yourself.

> Warning
> The current reorder implementation inserts/moves nodes before the end anchor and can produce surprising ordering in some full-reorder cases. Test reorder-heavy lists carefully.

Best practices:

* Use stable IDs as keys.
* Do not use array index as key when items can reorder.
* Keep `render()` deterministic.
* Dispose the returned controller when abandoning the list:

```js
list.dispose();
```

---

# **8. Recipe 6 — SPA Navigation Links**

## **8.1 Scenario**

You want `<a>` elements to navigate through a client router while preserving normal browser behavior:

* cmd/ctrl-click should still open a new tab
* links with `target="_blank"` should remain untouched
* normal clicks should call `router.navigate(...)`

Use `rlink()`.

---

## **8.2 Code**

### **HTML**

```html
<nav>
  <a id="home-link" href="/">Home</a>
  <a id="settings-link" href="/settings">Settings</a>
</nav>
```

### **JavaScript**

```js
import { rlink } from "./directives.js";

const router = {
  navigate(path, opts = {}) {
    console.log("navigate:", path, opts);

    if (opts.replace) {
      history.replaceState({}, "", path);
    } else {
      history.pushState({}, "", path);
    }

    // Render route here in your app/router layer.
  }
};

rlink(document.getElementById("home-link"), router, "/");
rlink(document.getElementById("settings-link"), router, "/settings");
```

---

## **8.3 Explanation**

`rlink()` adds a click listener.

It does **not** intercept when:

* `metaKey`
* `ctrlKey`
* `shiftKey`
* `altKey`
* `el.target` exists and is not `"_self"`

On normal click, it:

```js
event.preventDefault();
router.navigate(href, { replace });
```

---

## **8.4 Gotchas + Best Practices**

> Note
> `rlink()` does not set the element’s `href` attribute. Keep your HTML `href` correct for accessibility and server fallback.

Best practices:

* Always include a real `href`.
* Keep server routes valid when possible.
* Use `replace: true` for redirects or “same logical page” state changes.

---

# **9. Recipe 7 — SDSPA / Server Fallback Navigation**

## **9.1 Scenario**

You want mostly SPA behavior, but if the router cannot handle a route, you want the browser to perform normal navigation.

`rlink()` always calls `event.preventDefault()` before `router.navigate()`, so fallback must be handled inside your router object.

---

## **9.2 Code**

### **HTML**

```html
<a id="docs-link" href="/docs">Docs</a>
<a id="legacy-link" href="/legacy-page">Legacy page</a>
```

### **JavaScript**

```js
import { rlink } from "./directives.js";

const clientRoutes = new Set([
  "/",
  "/docs",
  "/settings"
]);

const router = {
  navigate(path, opts = {}) {
    if (!clientRoutes.has(path)) {
      // Fallback to full document navigation.
      // rlink() already prevented default, so do it explicitly.
      window.location.assign(path);
      return;
    }

    if (opts.replace) {
      history.replaceState({}, "", path);
    } else {
      history.pushState({}, "", path);
    }

    console.log("client route:", path);
  }
};

rlink(document.getElementById("docs-link"), router, "/docs");
rlink(document.getElementById("legacy-link"), router, "/legacy-page");
```

---

## **9.3 Explanation**

This pattern composes SDSPA behavior around `rlink()`.

The helper itself does not know about route tables or fallbacks. It only calls:

```js
router.navigate(href, { replace });
```

So your router decides whether to render client-side or full-navigate.

---

## **9.4 Gotchas + Best Practices**

> Warning
> Since `rlink()` prevents default before calling `router.navigate()`, fallback must be explicit. If your router does nothing, the click will appear broken.

Best practices:

* Keep `href` correct even when client navigation is enabled.
* Put fallback logic inside `router.navigate()`.
* For unknown routes, use `window.location.assign(path)` or another app-approved navigation method.

---

# **10. Recipe 8 — Prefetch Links on Hover, Visibility, or Immediately**

## **10.1 Scenario**

You want to warm up route data before the user clicks.

Use `rprefetch()`.

---

## **10.2 Code**

### **HTML**

```html
<a id="hover-prefetch" href="/docs">Docs</a>
<a id="visible-prefetch" href="/pricing">Pricing</a>
<a id="immediate-prefetch" href="/dashboard">Dashboard</a>
```

### **JavaScript**

```js
import { rprefetch } from "./directives.js";

const router = {
  prefetch(path) {
    console.log("prefetch:", path);

    // Minimal example. Your real router may fetch JSON, templates, modules, etc.
    return Promise.resolve();
  }
};

rprefetch(
  document.getElementById("hover-prefetch"),
  router,
  "/docs",
  "hover"
);

rprefetch(
  document.getElementById("visible-prefetch"),
  router,
  "/pricing",
  "visible"
);

rprefetch(
  document.getElementById("immediate-prefetch"),
  router,
  "/dashboard",
  "immediate"
);
```

---

## **10.3 Explanation**

`rprefetch()` supports three confirmed policies:

| Policy        | Trigger                                            |
| ------------- | -------------------------------------------------- |
| `"hover"`     | `mouseenter` and `focus`                           |
| `"visible"`   | `IntersectionObserver` intersection                |
| `"immediate"` | scheduled immediately with the directive scheduler |

The helper calls:

```js
router.prefetch(href).catch(noop)
```

So prefetch errors are swallowed by this module.

---

## **10.4 Gotchas + Best Practices**

> Note
> The internal `cancel()` function is a no-op in the provided source. It does not abort pending prefetches.

> Warning
> `"visible"` does nothing if `IntersectionObserver` is unavailable.

Best practices:

* Use `"hover"` for most links.
* Use `"visible"` for below-the-fold CTAs.
* Use `"immediate"` only for high-confidence next routes.
* Implement caching/duplicate suppression inside `router.prefetch()`.

---

# **11. Recipe 9 — Route Guard Composition**

## **11.1 Scenario**

You want navigation to require a condition, such as:

* unsaved form confirmation
* authentication
* role/permission check

`directives.js` does not ship a route-guard API. Compose guards around the event or around the router.

---

## **11.2 Approach A — Guard the Router Passed to `rlink()`**

### **Code**

```js
import { rlink } from "./directives.js";
import { signal } from "./reactivity.js";

const dirty = signal(true);

const router = {
  navigate(path, opts = {}) {
    if (dirty()) {
      const ok = confirm("You have unsaved changes. Leave this page?");
      if (!ok) return;
    }

    history[opts.replace ? "replaceState" : "pushState"]({}, "", path);
    console.log("navigated:", path);
  }
};

rlink(document.getElementById("settings-link"), router, "/settings");
```

---

## **11.3 Approach B — Use `ron()` for Full Click Control**

### **Code**

```js
import { ron } from "./directives.js";
import { signal } from "./reactivity.js";

const dirty = signal(true);

const link = document.getElementById("settings-link");

ron(link, "click", (e) => {
  const path = link.getAttribute("href");

  if (dirty()) {
    const ok = confirm("Leave without saving?");
    if (!ok) return;
  }

  history.pushState({}, "", path);
}, {
  mod: {
    prevent: true,
    capture: true
  }
});
```

---

## **11.4 Explanation**

`rlink()` is intentionally small. It does not know:

* route tables
* auth state
* permissions
* dirty form state

For guards, either:

1. pass a guarded router to `rlink()`
2. use `ron()` directly for the click

---

## **11.5 Gotchas + Best Practices**

> Warning
> If you use `ron()` with `prevent: true`, force direct binding with `capture: true` because delegated listeners are passive in this module.

Best practices:

* Prefer guarding the router when all links should share guard logic.
* Prefer `ron()` when one link needs special behavior.
* Keep server fallback behavior in mind when preventing default.

---

# **12. Recipe 10 — Scroll Restoration After Navigation**

## **12.1 Scenario**

You want to restore scroll position when navigating between client-side pages.

`directives.js` does not implement scroll restoration by itself, but `rlink()` composes cleanly with a router that does.

---

## **12.2 Code**

### **HTML**

```html
<a id="page-a" href="/a">Page A</a>
<a id="page-b" href="/b">Page B</a>

<main id="outlet"></main>
```

### **JavaScript**

```js
import { rlink } from "./directives.js";

const scrollPositions = new Map();

function currentPath() {
  return location.pathname;
}

const router = {
  navigate(path, opts = {}) {
    // Save current scroll position before leaving.
    scrollPositions.set(currentPath(), {
      x: window.scrollX,
      y: window.scrollY
    });

    history[opts.replace ? "replaceState" : "pushState"]({}, "", path);

    // Your route rendering would happen here.
    document.getElementById("outlet").textContent = "Route: " + path;

    // Restore if known, otherwise start at top.
    const saved = scrollPositions.get(path);

    if (saved) {
      window.scrollTo(saved.x, saved.y);
    } else {
      window.scrollTo(0, 0);
    }
  }
};

rlink(document.getElementById("page-a"), router, "/a");
rlink(document.getElementById("page-b"), router, "/b");
```

---

## **12.3 Explanation**

`rlink()` handles only the click interception and router call:

```js
router.navigate(href, { replace });
```

Scroll restoration belongs in the router/application layer.

---

## **12.4 Gotchas + Best Practices**

Best practices:

* Save scroll before route mutation.
* Restore scroll after rendering.
* Use `history.scrollRestoration = "manual"` in your router layer if you fully manage scroll.
* Preserve normal browser behavior for new-tab/cmd-click by using `rlink()` instead of raw `preventDefault()` everywhere.

---

# **13. Recipe 11 — Hydration-Style Enhancement of Server-Rendered Markup**

## **13.1 Scenario**

You render HTML on the server with directive attributes still present, then enhance it on the client.

This pattern is useful for:

* SSR pages
* Blade-like templates
* WordPress/CMS-injected widgets
* server-first apps adding reactive islands

---

## **13.2 Code**

### **Server-rendered HTML**

```html
<div id="newsletter-widget">
  <input x-model="email" placeholder="you@example.com">
  <button r-on:click="subscribe">Subscribe</button>
  <p id="newsletter-status">Not subscribed</p>
</div>
```

### **Client enhancement**

```js
import { signal } from "./reactivity.js";
import { compile, rbind, disposeNode } from "./directives.js";

const email = signal("");
const status = signal("Not subscribed");

const ctx = {
  email,

  async subscribe() {
    status.set("Subscribing...");

    await new Promise(resolve => setTimeout(resolve, 500));

    status.set("Subscribed: " + email());
  }
};

const root = document.getElementById("newsletter-widget");

const unbind = compile(root, ctx);
rbind(document.getElementById("newsletter-status"), "textContent", status);

// If the server/CMS later replaces this widget:
function destroyNewsletterWidget() {
  unbind();
  disposeNode(root);
  root.remove();
}
```

---

## **13.3 Explanation**

The server provides meaningful HTML.

The client attaches behavior:

* `compile()` binds scanner-supported directives
* `rbind()` binds output
* `disposeNode()` provides explicit cleanup if external systems remove the node

---

## **13.4 Gotchas + Best Practices**

> Note
> This is “hydration-style enhancement,” not full framework hydration. The module does not reconcile server and client virtual trees.

Best practices:

* Keep server HTML valid and useful before JS loads.
* Compile each island once.
* Dispose islands before external replacement/morphing.
* Use `rbind()` and primitives for features not handled by the scanner.

---

# **14. Recipe 12 — Error Instrumentation and Lifecycle Logging**

## **14.1 Scenario**

You want to debug directive lifecycle behavior in development:

* mounts
* updates
* unmounts
* errors

The module emits directive lifecycle events through DomX’s event bus.

---

## **14.2 Code**

```js
import { on } from "./domx.js";
import { compile } from "./directives.js";

const offMountStart = on("directive:mount:start", (meta) => {
  console.log("[directive mount:start]", meta.name, meta);
});

const offMountEnd = on("directive:mount:end", (meta) => {
  console.log("[directive mount:end]", meta.name, meta);
});

const offUpdate = on("directive:update:end", (meta) => {
  console.log("[directive update:end]", meta.name, meta.value);
});

const offError = on("directive:error", (meta) => {
  console.warn("[directive error]", meta);
});

const unbind = compile(document.getElementById("app"), ctx);

// Later:
function stopDebugging() {
  offMountStart();
  offMountEnd();
  offUpdate();
  offError();
  unbind();
}
```

---

## **14.3 Explanation**

`directives.js` emits events such as:

* `directive:mount:start`
* `directive:mount:end`
* `directive:update:start`
* `directive:update:end`
* `directive:unmount:start`
* `directive:unmount:end`
* `directive:error`

These are useful for:

* development logs
* browser devtools panels
* integration tests
* plugin instrumentation

---

## **14.4 Gotchas + Best Practices**

> Note
> Lifecycle event coverage depends on the code path. Registry-driven directives emit mount/update/unmount phases through `applyDirectiveAttr()`. The scanner path emits lifecycle/error events for its direct `r-on:*` and `x-model` handling.

Best practices:

* Turn lifecycle logging on only in development.
* Keep event handlers small so instrumentation does not slow down the UI.
* Use `directive:error` to surface missing handlers or bad signal bindings.

---

# **15. Bonus Pattern — Manually Mount a Registry Directive**

## **15.1 Scenario**

You want to use the registered directive system for `r-bind`, `r-model`, `r-link`, etc., but the current scanner does not discover all `r-*` attributes.

Use:

```js
parseAttrDescriptor()
applyDirectiveAttr()
```

---

## **15.2 Code**

### **HTML**

```html
<a id="dashboard-link" href="/dashboard" r-link.replace="/dashboard">
  Dashboard
</a>

<span id="title" r-bind:text="pageTitle"></span>
```

### **JavaScript**

```js
import { signal } from "./reactivity.js";
import {
  parseAttrDescriptor,
  applyDirectiveAttr
} from "./directives.js";

const pageTitle = signal("Home");

const router = {
  navigate(path, opts = {}) {
    console.log("navigate:", path, opts);
    history[opts.replace ? "replaceState" : "pushState"]({}, "", path);
  }
};

const ctx = {
  pageTitle
};

const link = document.getElementById("dashboard-link");
const title = document.getElementById("title");

applyDirectiveAttr(
  link,
  parseAttrDescriptor("r-link.replace", "/dashboard"),
  ctx,
  { router }
);

applyDirectiveAttr(
  title,
  parseAttrDescriptor("r-bind:text", "pageTitle"),
  ctx
);
```

---

## **15.3 Explanation**

This pattern activates the registry path manually.

It is useful when you want:

* modifier parsing
* built-in registry directives
* `extraArgs` injection
* lifecycle events from `applyDirectiveAttr()`

---

## **15.4 Gotchas + Best Practices**

> Warning
> `applyDirectiveAttr()` resolves attribute values as context keys, dotted paths, literals, or string constants. It does not evaluate JavaScript expressions.

Best practices:

* Put computed logic in `ctx`.
* Use `extraArgs` for runtime services like `router`.
* Dispose manually when removing the mounted element/subtree.

---

# **16. Chapter Summary**

This chapter showed how to compose `directives.js` into real production patterns:

* progressive enhancement
* robust form binding
* dropdowns/modals
* safe HTML
* keyed lists
* SPA/SDSPA navigation
* prefetching
* route guards
* scroll restoration
* hydration-style enhancement
* lifecycle/error instrumentation
* manual registry mounting

The most important recipe-level rules are:

* Use `compile()` for the scanner-supported subset: `r-on:*` and `x-model`.
* Use primitives directly for richer behavior.
* Use registry mounting manually when you need parsed `r-*` modifiers and `extraArgs`.
* Always plan cleanup for nodes that may be replaced, removed, or morphed.
* Keep unsafe HTML explicit and rare.

---

Reply: **“Begin Chapter 9”** to continue.
