# **RawNode Reactive — `bindings.js` Documentation**

## **CHAPTER 17 — Production Integration Patterns & Final Adoption Guide**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter explains how to use `bindings.js` as part of a **real RawNode Reactive application**, without treating it as an isolated utility.

`bindings.js` is intentionally small, but it sits at an important seam:

```txt
signals / getters
      ↓
effect-shim.js
      ↓
bindings.js scheduler
      ↓
DOM mutation
```

In production, the key questions are not only:

* “How do I bind text?”
* “How do I bind classes?”

They are also:

* “Where should bindings live?”
* “Who owns cleanup?”
* “How do bindings cooperate with directives?”
* “How should bindings behave during hydration or route transitions?”
* “How do I avoid duplicate work?”
* “How do I make safe defaults the easy defaults?”

This chapter answers those questions using only the confirmed public APIs of `bindings.js`.

---

# **2. Where Bindings Belong in an Application**

`bindings.js` works best when you use it as a **programmatic DOM binding layer**.

That means it is ideal for code that already has:

* a DOM element reference,
* a reactive source,
* and an explicit lifecycle boundary.

Common places where `bindings.js` fits well:

```txt
RawNode controller
RawNode view island
hydration enhancement
custom widget
directive implementation
router outlet enhancement
debug/devtools overlay
```

It is less ideal when you want automatic scanning of HTML attributes like:

```html
<div r-bind:text="title"></div>
<input x-model="name" />
```

That is the job of the directives layer.

---

# **3. Recommended Application Architecture**

A healthy production architecture usually separates responsibilities like this:

```txt
State layer
  signal(), computed(), memo()
        ↓
View/controller layer
  creates elements, finds nodes, owns cleanup
        ↓
bindings.js
  attaches reactive state to DOM properties/attributes/classes/styles
        ↓
DOM
  real browser nodes
```

## **3.1 Recommended rule**

### **The code that creates or claims a DOM node should also own the binding disposers for that node.**

Good:

```js
import { bind, classMap, aria } from "./bindings.js";

export function mountToggle(root, state) {
  const disposers = [];

  const button = root.querySelector("[data-toggle]");
  const panel = root.querySelector("[data-panel]");

  disposers.push(bind(button, "text", () => state.open() ? "Close" : "Open"));
  disposers.push(aria(button, () => ({ expanded: state.open(), controls: "panel" })));
  disposers.push(classMap(panel, () => ({ open: state.open() })));

  return () => {
    for (const dispose of disposers) {
      try { dispose(); } catch {}
    }
  };
}
```

Bad:

```js
// ❌ Binding is created, but nobody owns cleanup.
bind(el, "text", () => state.title());
```

---

# **4. Integration Pattern: Controller-Owned Bindings**

## **4.1 Scenario**

You have a controller-like module that enhances a server-rendered block.

The HTML already exists:

```html
<section id="profile-card">
  <h2 data-name></h2>
  <p data-role></p>
  <button data-follow></button>
</section>
```

You want to attach reactive bindings.

## **4.2 Code**

```js
import { signal } from "./effect-shim.js";
import { text, attr, classMap, aria } from "./bindings.js";

export function mountProfileCard(root) {
  const name = signal("Ada Lovelace");
  const role = signal("Mathematician");
  const following = signal(false);

  const disposers = [];

  const nameEl = root.querySelector("[data-name]");
  const roleEl = root.querySelector("[data-role]");
  const followButton = root.querySelector("[data-follow]");

  disposers.push(text(nameEl, name));
  disposers.push(text(roleEl, role));

  disposers.push(text(followButton, () => {
    return following() ? "Following" : "Follow";
  }));

  disposers.push(attr(followButton, "title", () => {
    return following()
      ? `Unfollow ${name()}`
      : `Follow ${name()}`;
  }));

  disposers.push(aria(followButton, () => ({
    pressed: following(),
    label: following() ? `Unfollow ${name()}` : `Follow ${name()}`
  })));

  disposers.push(classMap(followButton, () => ({
    "is-following": following()
  })));

  followButton.addEventListener("click", () => {
    following.set((v) => !v);
  });

  return {
    state: { name, role, following },

    dispose() {
      for (const dispose of disposers) {
        try { dispose(); } catch {}
      }
    }
  };
}
```

## **4.3 Explanation**

This pattern is production-friendly because:

* all bindings are created in one lifecycle scope,
* all disposers are stored together,
* the caller receives a `dispose()` method,
* `text()` safely renders user-facing strings,
* `aria()` keeps accessibility state explicit,
* `classMap()` handles visual state without replacing the whole element.

## **4.4 Gotchas**

> Warning
> Native event listeners are not managed by `bindings.js`. If your component adds event listeners, your component cleanup must also remove them if the node can outlive the listener scope.

A complete cleanup version would also store listener cleanup:

```js
const onClick = () => following.set((v) => !v);
followButton.addEventListener("click", onClick);

return {
  dispose() {
    followButton.removeEventListener("click", onClick);

    for (const dispose of disposers) {
      try { dispose(); } catch {}
    }
  }
};
```

---

# **5. Integration Pattern: Hydration Enhancement**

## **5.1 Scenario**

The server already rendered useful markup. On the client, you only want to attach reactive behavior.

Example server output:

```html
<article id="cart-summary" data-count="2">
  <h2>Cart</h2>
  <p data-summary>2 items</p>
  <button data-checkout>Checkout</button>
</article>
```

## **5.2 Client enhancement**

```js
import { signal } from "./effect-shim.js";
import { text, dataset, prop, aria } from "./bindings.js";

export function hydrateCartSummary(root) {
  const count = signal(Number(root.dataset.count || 0));
  const busy = signal(false);

  const summary = root.querySelector("[data-summary]");
  const checkout = root.querySelector("[data-checkout]");

  const disposers = [];

  disposers.push(text(summary, () => {
    const n = count();
    return n === 1 ? "1 item" : `${n} items`;
  }));

  disposers.push(dataset(root, () => ({
    count: count(),
    hydrated: true
  })));

  disposers.push(prop(checkout, "disabled", () => busy() || count() === 0));

  disposers.push(aria(checkout, () => ({
    busy: busy(),
    disabled: busy() || count() === 0
  })));

  return {
    count,
    busy,

    dispose() {
      for (const dispose of disposers) {
        try { dispose(); } catch {}
      }
    }
  };
}
```

## **5.3 Why this works well**

Hydration enhancement should be gentle:

* preserve existing DOM,
* attach only the reactive behavior needed,
* avoid rewriting large blocks of HTML,
* keep cleanup explicit.

`bindings.js` is a strong fit because it mutates targeted DOM properties and attributes instead of owning the whole subtree.

---

# **6. Integration Pattern: Directives + Manual Bindings Together**

## **6.1 Scenario**

You use directives for template-level behavior, but still want programmatic bindings for a custom enhancement.

Example:

```html
<div id="search-box">
  <input x-model="query" />
  <p data-status></p>
</div>
```

The directives layer may own `x-model`, while `bindings.js` owns the extra status label.

## **6.2 Code**

```js
import { signal } from "./effect-shim.js";
import { compile } from "./directives.js";
import { text } from "./bindings.js";

const root = document.querySelector("#search-box");

const ctx = {
  query: signal("")
};

// Let directives own x-model behavior.
const disposeDirectives = compile(root, ctx);

// Let bindings.js own programmatic status text.
const disposeStatus = text(
  root.querySelector("[data-status]"),
  () => {
    const q = ctx.query();
    return q ? `Searching for “${q}”` : "Type to search";
  }
);

// Later:
function dispose() {
  try { disposeStatus(); } catch {}
  try { disposeDirectives(); } catch {}
}
```

## **6.3 Best practices**

* Use directives for declarative template behavior.
* Use bindings for targeted imperative enhancements.
* Keep cleanup for both systems in the same lifecycle boundary.

> Note
> `bindings.js` and `directives.js` have related scheduler policies, but they do not automatically share cleanup ownership. The application must still dispose both when the view unmounts.

---

# **7. Integration Pattern: Route/View Lifecycle**

## **7.1 Scenario**

A route renders a view, and bindings should be disposed when the route changes.

## **7.2 Generic route mount pattern**

```js
import { text, classMap } from "./bindings.js";

export function mountDashboardView(root, state) {
  const disposers = [];

  disposers.push(text(root.querySelector("[data-title]"), () => {
    return `Dashboard: ${state.section()}`;
  }));

  disposers.push(classMap(root, () => ({
    "dashboard-loading": state.loading(),
    "dashboard-ready": !state.loading()
  })));

  return () => {
    for (const dispose of disposers) {
      try { dispose(); } catch {}
    }
  };
}
```

Route usage:

```js
let disposeCurrentView = null;

function showDashboard(root, state) {
  if (disposeCurrentView) disposeCurrentView();

  disposeCurrentView = mountDashboardView(root, state);
}

function leaveDashboard() {
  if (disposeCurrentView) {
    disposeCurrentView();
    disposeCurrentView = null;
  }
}
```

## **7.3 Why this matters**

If route transitions replace DOM nodes without disposing bindings, reactive effects can continue running against detached elements.

The DOM may look correct, but the app can accumulate stale effects and unnecessary scheduled work.

---

# **8. Integration Pattern: Safe Application Defaults**

A production app can install a few safety defaults at startup.

## **8.1 Harden dangerous sinks**

```js
import { registerBinder, text } from "./bindings.js";

// Prevent accidental HTML injection through bind(el, "innerHTML", ...)
registerBinder("innerHTML", (el, _key, get, opts) => {
  return text(el, () => String(get() ?? ""), opts);
});
```

## **8.2 Sanitize URL attributes**

```js
import { registerBinder, attr } from "./bindings.js";

function safeUrl(value) {
  const s = String(value ?? "").trim();

  if (s.startsWith("/") || s.startsWith("#")) return s;
  if (s.startsWith("http://")) return s;
  if (s.startsWith("https://")) return s;
  if (s.startsWith("mailto:")) return s;
  if (s.startsWith("tel:")) return s;

  return "";
}

registerBinder(/^attr:(href|src|xlink:href)$/, (el, key, get, opts) => {
  const name = key.slice(5);
  return attr(el, name, () => safeUrl(get()), opts);
});
```

## **8.3 Install development instrumentation**

```js
import { useBindingsPlugin } from "./bindings.js";

export function installBindingsDevtools() {
  return useBindingsPlugin({
    onBindCreate({ el, key }) {
      console.debug("[bindings:create]", key, el);
    },

    onBindUpdate({ key, durationMs }) {
      if (durationMs > 12) {
        console.warn("[bindings:slow]", key, `${durationMs.toFixed(1)}ms`);
      }
    },

    onBindError(err) {
      console.error("[bindings:error]", err);
    }
  });
}
```

## **8.4 Recommended startup structure**

```js
import { setBindingScheduler } from "./bindings.js";
import { installBindingsDevtools } from "./bindings-devtools.js";
import "./bindings-security-policy.js";

setBindingScheduler({
  mode: "raf",
  sliceMs: 7,
  defaultPriority: "normal"
});

if (location.hostname === "localhost") {
  installBindingsDevtools();
}
```

> Tip
> Keep hardening policies separate from UI code. That way unsafe binding keys are blocked consistently across the app.

---

# **9. Integration Pattern: Measuring After Binding Updates**

Because bindings are scheduled, immediate layout reads may happen before the DOM has applied all changes.

Use `postMeasure()` for layout reads that should happen after the next animation-frame tick.

## **9.1 Code**

```js
import { classMap, postMeasure } from "./bindings.js";

classMap(panel, () => ({
  open: state.open()
}));

function openAndMeasure() {
  state.open.set(true);

  postMeasure(() => {
    const rect = panel.getBoundingClientRect();
    console.log("Panel height:", rect.height);
  });
}
```

## **9.2 Best practice**

Use this pattern for:

* tooltip positioning,
* dropdown placement,
* measuring transition targets,
* scroll restoration,
* debug overlays.

Do not mix heavy layout reads directly inside binding getters. Keep getters focused on producing values.

---

# **10. Integration Pattern: Preventing Duplicate Bindings**

## **10.1 Scenario**

A CMS, morphing system, or hydration process might enhance the same DOM node more than once.

## **10.2 Simple guard pattern**

```js
const BOUND = Symbol("bindings-mounted");

export function mountOnce(root, state) {
  if (root[BOUND]) return root[BOUND];

  const disposers = [];

  // create bindings
  // disposers.push(...)

  const api = {
    dispose() {
      for (const dispose of disposers) {
        try { dispose(); } catch {}
      }
      delete root[BOUND];
    }
  };

  root[BOUND] = api;
  return api;
}
```

## **10.3 Why this matters**

Duplicate bindings cause:

* duplicate effects,
* duplicate scheduled DOM writes,
* confusing plugin logs,
* memory growth,
* stale updates after morph/replacement.

---

# **11. Production Checklist**

Before using `bindings.js` across a production app, confirm each item below.

## **11.1 Lifecycle checklist**

* [ ] Every binding disposer is stored.
* [ ] Every view/component/route has a cleanup function.
* [ ] Cleanup removes native event listeners too.
* [ ] Detached DOM nodes are not kept alive by stale closures.
* [ ] Hydration/morphing code avoids binding the same node twice.

## **11.2 Security checklist**

* [ ] User-facing strings use `text()` or safe text paths.
* [ ] `innerHTML` is blocked or deliberately restricted.
* [ ] URL attributes are allowlisted.
* [ ] `on*` attributes are not bound from user input.
* [ ] Raw CSS strings are not built from untrusted input.
* [ ] Sensitive data is not written into `dataset` or ARIA attributes.

## **11.3 Performance checklist**

* [ ] `text()` / important `prop()` bindings use high or normal priority.
* [ ] `classMap()` / `styleMap()` are low priority unless truly urgent.
* [ ] Large class sets are validated and bounded.
* [ ] Scheduler mode is chosen intentionally.
* [ ] Development plugins are disabled or sampled in production.
* [ ] Expensive formatting is not repeatedly done in hot getters.

## **11.4 Accessibility checklist**

* [ ] ARIA booleans use `aria()` when `"false"` should be explicit.
* [ ] `aria.controls`, `aria.expanded`, `aria.busy`, etc. reflect state.
* [ ] `disabled` form controls use `prop("disabled")`.
* [ ] Labels and descriptions are not removed accidentally by nullish values.

---

# **12. Final Recommended Preset**

For most interactive applications, a good baseline is:

```js
import {
  setBindingScheduler,
  registerBinder,
  attr,
  text
} from "./bindings.js";

setBindingScheduler({
  mode: "raf",
  sliceMs: 7,
  defaultPriority: "normal"
});

// Safer HTML default.
registerBinder("innerHTML", (el, _key, get, opts) => {
  return text(el, () => String(get() ?? ""), opts);
});

// Safer URL attributes.
function safeUrl(value) {
  const s = String(value ?? "").trim();

  if (s.startsWith("/") || s.startsWith("#")) return s;
  if (s.startsWith("http://") || s.startsWith("https://")) return s;
  if (s.startsWith("mailto:") || s.startsWith("tel:")) return s;

  return "";
}

registerBinder(/^attr:(href|src|xlink:href)$/, (el, key, get, opts) => {
  return attr(el, key.slice(5), () => safeUrl(get()), opts);
});
```

This gives you:

* frame-aligned scheduling,
* bounded flush slices,
* safe text fallback for accidental `innerHTML`,
* basic URL hardening,
* and no extra dependencies.

---

# **13. Chapter Summary**

`bindings.js` is most effective in production when it is treated as a **lifecycle-aware DOM binding layer**, not as a fire-and-forget utility.

The safest and fastest integration strategy is:

```txt
own the DOM node
  → create bindings
  → store disposers
  → dispose on unmount
  → harden dangerous keys globally
  → instrument in development
```

Used this way, `bindings.js` becomes a precise, zero-dependency bridge between RawNode Reactive state and the browser DOM.

---

## **CHAPTER 17 COMPLETE ✅**

Reply: **“Begin Chapter 18”** to continue.
