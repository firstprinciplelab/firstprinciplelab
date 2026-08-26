# **RawNode Reactive — resources/assets/js/reactive/libs/directives-on-bind.js Documentation**

## **CHAPTER 7 — Recipes (Real-World Patterns)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. How to Read These Recipes**

These recipes are “building blocks” you’ll actually use in a RawNode Reactive app:

* `ron(el, type, spec)` for events (delegation + modifiers + debounce/throttle)
* `rbind(el, key, source)` for props/attrs/text/class/style/dataset/aria
* `disposeOnBind(el)` for teardown
* `compileOnBind(root, ctx)` for legacy SSR/back-compat attribute scanning 

> Note
> The module’s reactive behavior relies on external `rxEffect(...)` and optional `isSignal(...)` being available in the runtime environment. This chapter focuses on *patterns* you can copy into your RawNode build (where those globals are typically wired by the framework/tooling). 

---

## **1.1 Recipe index**

|  # | Recipe                                            | What you get                                              |
| -: | ------------------------------------------------- | --------------------------------------------------------- |
|  1 | Hydrate SSR markup with `compileOnBind()`         | Back-compat r-on/r-bind scanning + subtree teardown       |
|  2 | Bind text + attributes safely with `rbind()`      | Clean key conventions (`textContent`, `attr:*`, `aria-*`) |
|  3 | Cursor-safe `<input>` binding + debounced updates | No cursor jumps + responsive “search-as-you-type”         |
|  4 | State-driven `class` + `style`                    | High-performance UI toggles without manual diffing        |
|  5 | Massive lists: delegated click handlers           | One root listener, many targets, fast dispatch            |
|  6 | Dropdown/modal close on outside click             | Robust “click outside to close” behavior                  |
|  7 | Keyboard shortcuts (Ctrl/Meta + key filters)      | Hotkeys without global listener chaos                     |
|  8 | SPA link interception (router-friendly)           | Client-side navigation + guard points                     |
|  9 | Custom binder keys via `registerBinder()`         | Add your own `rbind` key conventions                      |

---

# **2. Recipe 1 — Hydrate SSR Markup with `compileOnBind(root, ctx)`**

## **Scenario**

You have server-rendered HTML (SSR) that includes legacy `r-on` / `r-bind` attributes. You want to “wake it up” in the browser without running a full directive compiler.

`compileOnBind(root, ctx)` scans a subtree, binds only `r-on*` and `r-bind*`, removes those attributes, and returns an `unbind()` function. 

---

## **Code**

```html
<div id="app">
  <button r-on:click="inc">+</button>
  <button r-on="handlers">Hover / Focus</button>

  <p>
    Count: <span r-bind="countText"></span>
  </p>
</div>

<script type="module">
  import { compileOnBind } from "./directives-on-bind.js";

  // ctx is a plain lookup table. Attribute values are treated as keys into ctx.
  const ctx = {
    inc() {
      console.log("increment");
      // In a real app, this would update reactive state.
    },

    // r-on="handlers": object map means "bind each key as event name"
    handlers: {
      mouseenter() { console.log("mouseenter"); },
      focus() { console.log("focus"); },
    },

    // r-bind="countText": bound to textContent
    countText() {
      return "0";
    },
  };

  const unbind = compileOnBind(document.getElementById("app"), ctx);

  // Later (route change / unmount):
  // unbind();
</script>
```

---

## **Explanation**

* `r-on="handlers"`:

  * If `ctx["handlers"]` is an object → it binds each property name as an event type.
  * If it’s a function → it binds it as a `click` handler by default. 
* `r-on:click="inc"` binds `click` to `ctx["inc"]`. 
* `r-bind="countText"` binds `textContent` to `ctx["countText"]`. 
* The returned `unbind()` calls `disposeOnBind(el)` for each bound element. 

---

## **Gotchas + Best Practices**

> Warning
> `compileOnBind` does **not** evaluate expressions. `r-bind="user.name"` looks up `ctx["user.name"]` (a literal key), not `ctx.user.name`. 

> Warning
> Elements are marked with `el._rnr_onbind_bound = true`, and that flag is not removed. Re-running `compileOnBind` on the same nodes won’t rebind them. 

**Best practice**

* Use `compileOnBind` only for back-compat surfaces.
* For modern directive coverage, prefer your full directive compiler (outside this module).

---

# **3. Recipe 2 — Bind Text + Attributes with `rbind()`**

## **Scenario**

You want lightweight, explicit DOM bindings without templates:

* bind text to a value/getter
* bind ARIA safely
* bind attributes without “property vs attribute” surprises

---

## **Code**

```html
<h1 id="title"></h1>
<a id="profileLink">Profile</a>

<script type="module">
  import { rbind, disposeOnBind } from "./directives-on-bind.js";

  const title = () => "Welcome";
  const userId = () => 42;

  const h1 = document.getElementById("title");
  const a  = document.getElementById("profileLink");

  // Text
  rbind(h1, "textContent", title);

  // Attribute forced via attr:
  rbind(a, "attr:href", () => `/users/${userId()}`);

  // ARIA (key starts with "aria-")
  rbind(a, "aria-label", () => `Open user ${userId()}`);

  // Teardown
  // disposeOnBind(h1);
  // disposeOnBind(a);
</script>
```

---

## **Explanation**

* `text`, `textContent`, or an empty key `""` updates `el.textContent` (nullish → empty string). 
* `attr:name` forces attribute semantics: `removeAttribute` on nullish, `setAttribute` otherwise. 
* `aria-*` keys are treated as attributes and removed on nullish values. 

---

## **Gotchas + Best Practices**

**Gotcha:** “default key” behavior prefers properties.

* For a generic key (like `"href"`), `rbind` will set a property if it exists on the element; otherwise it sets an attribute. 

**Best practice:** when correctness matters, be explicit:

* Use `attr:*` for attributes
* Use `prop:*` for properties
* Use `disposeOnBind(el)` for predictable teardown

---

# **4. Recipe 3 — Cursor-Safe `<input>` Binding + Debounced Updates**

## **Scenario**

You need an input that:

* reflects state updates (`rbind(..., "value", ...)`)
* updates state as the user types (`ron(..., "input", ...)`)
* doesn’t move the cursor while the user is editing
* doesn’t spam updates (debounce)

This module has a purpose-built `value` binding that preserves selection when the input is focused. 

---

## **Code**

```html
<input id="search" placeholder="Search..." />
<pre id="debug"></pre>

<script type="module">
  import { ron, rbind } from "./directives-on-bind.js";

  // Your app state (usually a signal/store). For demo, a plain variable:
  let query = "";

  const input = document.getElementById("search");
  const out   = document.getElementById("debug");

  // DOM <- state
  rbind(input, "value", () => query);
  rbind(out, "textContent", () => `query="${query}"`);

  // state <- DOM (debounced)
  ron(input, "input", {
    debounceMs: 200,
    handler(e) {
      query = e.target.value;
    }
  });
</script>
```

---

## **Explanation**

* `rbind(el, "value", ...)`:

  * normalizes `null` to `""`
  * avoids writing if the value is already correct
  * preserves selection (`selectionStart/End/Direction`) if the input is active and selection APIs exist 
* `ron(..., { debounceMs })` uses a timeout-based debounce and registers timer cleanup for disposal. 

---

## **Gotchas + Best Practices**

> Tip
> Use `debounceMs` for “search as you type”, and `throttleMs` for “continuous” events like scroll/resize-ish interactions.

> Warning
> Event (re)attachment is scheduled through a non-blocking queue. If you attach a handler and immediately dispatch the event synchronously in the same tick, the handler may not be attached yet. 

---

# **5. Recipe 4 — State-Driven `class` + `style` Bindings**

## **Scenario**

You want a UI element to reflect state without manual DOM diffing:

* classes should add/remove as state toggles
* styles should update individual properties and remove stale ones
* values can be ergonomic (string/array/object)

This module includes built-in binders for `class` and `style`. 

---

## **Code**

```html
<div id="card">Card</div>

<script type="module">
  import { rbind, setNonBlockingMode } from "./directives-on-bind.js";

  // For smooth UI updates, you can align flushes to frames:
  setNonBlockingMode("raf");

  let active = false;
  let hue = 200;

  const card = document.getElementById("card");

  // class: supports string, array, Set, or {className: boolean}
  rbind(card, "class", () => ({
    card: true,
    active: active,
    muted: !active,
  }));

  // style: supports cssText string or {prop: value}
  rbind(card, "style", () => ({
    padding: "12px",
    border: active ? "2px solid black" : "1px solid #ccc",
    background: `hsl(${hue} 80% 90%)`,
  }));

  // demo toggles
  setInterval(() => {
    active = !active;
    hue = (hue + 30) % 360;
  }, 800);
</script>
```

---

## **Explanation**

* `class` binder diffs via `classList.add/remove` between previous and next sets (efficient and predictable). 
* `style` binder:

  * if value is `null`, removes previously set properties
  * if value is a string, sets `style.cssText`
  * if value is an object, diffs per property, removes missing ones 
* DOM writes are queued and flushed under the module’s scheduling policy. 

---

## **Gotchas + Best Practices**

**Best practice:** prefer object maps for `class` and `style`.

* They are self-documenting.
* They avoid having to manually split/merge strings.

**Gotcha:** don’t double-bind the same key on the same element.

* `rbind(el, "class", ...)` called twice creates two writers. Keep one binding per key.

---

# **6. Recipe 5 — Massive Lists: Delegated Click Handlers**

## **Scenario**

You have hundreds or thousands of items and need click handlers without attaching thousands of root listeners.

`ron` uses **delegation by default**:

* a single listener is attached on the delegation root per `(type, capture)`
* each element is tracked in a target set
* dispatch walks `composedPath()` (or parent chain fallback) and triggers handlers for targets. 

---

## **Code**

```html
<ul id="list"></ul>

<script type="module">
  import { ron, disposeOnBind, setEventDelegationRoot } from "./directives-on-bind.js";

  // Optional: limit delegation to app root instead of whole document
  const root = document;
  setEventDelegationRoot(root);

  const list = document.getElementById("list");

  // Create 1000 items
  for (let i = 0; i < 1000; i++) {
    const li = document.createElement("li");
    li.textContent = `Item ${i}`;
    li.dataset.id = String(i);
    list.appendChild(li);

    // Delegated by default (delegate !== false)
    ron(li, "click", {
      stop: true,
      handler(e) {
        // `this` is bound to the element (base handler is called as base.call(el, e))
        console.log("clicked id:", this.dataset.id);
      }
    });
  }

  // Example teardown for a subset:
  // const first = list.firstElementChild;
  // first.remove();
  // disposeOnBind(first);
</script>
```

---

## **Explanation**

* Delegation dramatically reduces the number of actual `addEventListener` calls. 
* Because targets are kept in a `Set`, the dispatcher can quickly determine which nodes are “interesting”. 

---

## **Gotchas + Best Practices**

> Warning
> If you remove delegated elements, also call `disposeOnBind(el)`. Otherwise the internal target set can keep references to detached nodes. Disposal unregisters the element from delegation targets. 

**Best practice**

* For list recycling (virtualization), always dispose recycled nodes before reusing them with new bindings.

---

# **7. Recipe 6 — Dropdown/Modal Close on Outside Click**

## **Scenario**

You need a dropdown/modal to close when the user clicks outside it.

Use `outside: true`. The built-in outside modifier checks `composedPath()[0]` when available (shadow-DOM friendly) and falls back to `e.target`. 

---

## **Code**

```html
<div id="modal" style="border:1px solid #ccc; padding:12px; display:inline-block;">
  Click outside me to close (logs).
</div>

<script type="module">
  import { ron, disposeOnBind } from "./directives-on-bind.js";

  const modal = document.getElementById("modal");

  ron(modal, "click", {
    outside: true,
    handler() {
      console.log("outside click -> close modal");
      // modal.remove();
      // disposeOnBind(modal);
    }
  });

  // later:
  // disposeOnBind(modal);
</script>
```

---

## **Explanation**

* `outside: true` attaches a listener on the delegation root (not the element itself) and fires only when the click target is outside the element. 
* This is independent of the module’s delegation target-set mechanism. 

---

## **Gotchas + Best Practices**

> Warning
> Be careful combining `outside: true` with `stop: true` or `prevent: true`. In this module’s wrapper order, `stop/prevent` wrappers run even if the “outside” condition fails—meaning they can still stop/prevent clicks that happen inside the element. Prefer calling `stopPropagation()` / `preventDefault()` inside your `handler()` if you need conditional behavior. 

**Best practice**

* Use `outside` for click-away behavior, but keep your handler minimal and dispose on unmount.

---

# **8. Recipe 7 — Keyboard Shortcuts (Ctrl/Meta + Key Filters)**

## **Scenario**

You want a global-ish hotkey like `Ctrl+K` / `Cmd+K` to open a command palette.

You can bind to an element that is always in the event path (commonly `document.body`) and rely on delegation. This keeps the binding consistent with the module’s design. 

---

## **Code**

```html
<div id="app">Press Ctrl+K (or Cmd+K) while focused on the page.</div>

<script type="module">
  import { ron } from "./directives-on-bind.js";

  function openPalette() {
    console.log("open command palette");
  }

  const rootEl = document.body;

  // Ctrl+K (Windows/Linux)
  ron(rootEl, "keydown", {
    ctrl: true,
    key: "k",
    handler(e) {
      // Do conditional prevent here (not via prevent:true), so we only block when matched.
      e.preventDefault();
      openPalette();
    }
  });

  // Meta+K (macOS)
  ron(rootEl, "keydown", {
    meta: true,
    key: "k",
    handler(e) {
      e.preventDefault();
      openPalette();
    }
  });
</script>
```

---

## **Explanation**

* `key: "k"` filters by `e.key === "k"` (case-sensitive). 
* `ctrl: true` / `meta: true` filters by the corresponding modifier key flag. 
* You keep default delegation behavior, so dispatch happens through the module’s centralized listener. 

---

## **Gotchas + Best Practices**

> Tip
> If you want `K` as well as `k`, don’t rely on `key:`. Instead, check `e.key.toLowerCase() === "k"` inside the handler.

> Warning
> Avoid `prevent: true` on broad listeners (like keydown on `body`). In this module, `prevent` is implemented as a wrapper that runs before other filters can short-circuit, so it can prevent default even for non-matching keys. Prefer `e.preventDefault()` inside the handler. 

---

# **9. Recipe 8 — SPA Link Interception (Router-Friendly)**

## **Scenario**

You’re building SPA/SDSPA navigation and want to intercept certain links:

* prevent full-page reload
* run “route guard” logic
* call your router/navigation function

Because `prevent: true` is unconditional (see Recipe 7), do conditional prevention inside the handler.

---

## **Code**

```html
<div id="app">
  <a href="/home" data-spa>Home</a>
  <a href="/account" data-spa data-auth>Account</a>
</div>

<script type="module">
  import { ron } from "./directives-on-bind.js";

  function navigate(url) {
    console.log("SPA navigate ->", url);
    // router.push(url) ...
  }

  function isAuthed() {
    return false; // demo; typically reactive auth state
  }

  const app = document.getElementById("app");

  // One listener for the whole app (manual filtering).
  ron(app, "click", {
    delegate: false,  // single direct listener on #app
    capture: true,    // optional: intercept early
    handler(e) {
      const a = e.target.closest && e.target.closest("a[data-spa]");
      if (!a) return;

      // only intercept plain left-click navigations
      if (e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

      // route guard example
      if (a.hasAttribute("data-auth") && !isAuthed()) {
        console.log("blocked by auth guard");
        return;
      }

      e.preventDefault();
      navigate(a.getAttribute("href"));
    }
  });
</script>
```

---

## **Explanation**

* `delegate: false` attaches a single listener directly to `#app` using `addEventListener`. 
* The handler performs manual event delegation (via `closest`) for full control over when to prevent default.

---

## **Gotchas + Best Practices**

**Best practice**

* Keep router interception logic centralized (one place) and explicit.
* Filter modifier keys to preserve standard browser behavior (open in new tab, etc.).

> Warning
> If you rely on `when:` for enable/disable toggles, prefer delegated mode. Direct listeners can’t be reliably “disabled” without removing the actual DOM listener (which happens on disposal). In practice: gate behavior inside the handler or dispose/recreate the binding on route transitions. 

---

# **10. Recipe 9 — Custom `rbind` Keys with `registerBinder()`**

## **Scenario**

You want a cleaner key convention than building a full `{className: boolean}` map for small toggles.

Example convention:

* `toggle:open` means “toggle class `open` based on truthiness”

This module supports custom binders via `registerBinder(matcher, binderFn)`, and `rbind()` always checks custom binders first. 

---

## **Code**

```html
<div id="panel">Panel</div>

<script type="module">
  import { registerBinder, rbind } from "./directives-on-bind.js";

  // Add a new key convention: "toggle:<className>"
  registerBinder(
    (key) => key.startsWith("toggle:"),
    (el, key, get) => {
      const className = key.slice("toggle:".length);

      // Use rxEffect (provided by your runtime) to update reactively.
      // This binder uses a microtask to avoid sync DOM writes inside effect.
      const stop = rxEffect(() => {
        const on = !!get();
        queueMicrotask(() => {
          el.classList.toggle(className, on);
        });
      }, [get]);

      return () => stop();
    }
  );

  let isOpen = false;
  const panel = document.getElementById("panel");

  rbind(panel, "toggle:open", () => isOpen);

  setInterval(() => { isOpen = !isOpen; }, 700);
</script>
```

---

## **Explanation**

* `registerBinder` installs a binder at the end of the binder list.
* `rbind` resolves binders from last to first, so newer binders can override older ones. 
* The disposer returned by your binder is registered for `disposeOnBind(el)`.

---

## **Gotchas + Best Practices**

> Tip
> Keep custom binders small and specific. It’s easy to accidentally match too many keys with broad regexes.

> Warning
> `scheduleBind(...)` is internal to this module and not exposed. If you want non-blocking behavior inside custom binders, you must schedule DOM writes yourself (microtask/raf/idle). The example uses `queueMicrotask`.

---

# **11. Chapter Summary**

You now have a set of practical, production-ready patterns for:

* SSR/back-compat hydration via `compileOnBind`
* explicit DOM bindings via `rbind` (text, attr, aria, dataset, props)
* performance-safe UI updates with built-in `class`/`style` binders
* delegated event handling at scale via `ron`
* robust interaction patterns (outside click, hotkeys, SPA link interception)
* extending `rbind` with custom binder conventions

All recipes share the same operational rule:

> **Bind with `ron`/`rbind`, and always teardown with `disposeOnBind`.** 

---

Reply: **“Begin Chapter 8”** to continue.
