# **RawNode Reactive — resources/assets/js/reactive/libs/directives.js Documentation**

## **CHAPTER 12 — Compatibility & Runtime Environment**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`directives.js` is a **browser-first DOM runtime**.

It is designed for environments where real DOM nodes exist and can be enhanced after markup has been rendered. That makes it an excellent fit for:

* RawNode Reactive client applications
* SSR / server-rendered pages enhanced in the browser
* Blade-like templates hydrated with reactive behavior
* WordPress/CMS-style reactive islands
* SPA / SDSPA navigation layers
* zero-build ESM browser usage

This chapter documents the module’s compatibility assumptions, browser APIs it depends on, optional APIs it can use, SSR constraints, and integration expectations.

---

# **2. Compatibility Summary**

| Area                        | Compatibility Status          | Notes                                                                                             |
| --------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------- |
| Browser DOM                 | ✅ Required                    | The module uses `document`, DOM nodes, comments, attributes, event listeners, and element styles. |
| ESM                         | ✅ Required by provided source | Uses native `import` / `export`.                                                                  |
| RawNode `reactivity.js`     | ✅ Required                    | Imports `signal`, `effect`, `batch`, and `onCleanup`.                                             |
| RawNode `domx.js`           | ✅ Required                    | Imports `$` and `emit` for cleanup/event bridge.                                                  |
| SSR without DOM             | ❌ Not directly safe           | Many exported primitives use `document` or DOM constructors.                                      |
| SSR with DOM shim           | ⚠️ Possible but not primary   | Requires a DOM-like environment. Browser APIs may still be missing.                               |
| Hydration-style enhancement | ✅ Supported pattern           | Enhance existing DOM after it exists.                                                             |
| `requestAnimationFrame`     | 🧪 Optional                   | Used when scheduler mode is `"raf"` and available.                                                |
| `requestIdleCallback`       | 🧪 Optional                   | Used when scheduler mode is `"idle"` and available.                                               |
| `IntersectionObserver`      | 🧪 Optional                   | Required only for `rprefetch(..., "visible")`.                                                    |
| History API                 | 🧪 External/router concern    | `rlink()` calls `router.navigate`; it does not use History directly.                              |
| AbortController             | ❌ Not used directly           | Prefetch cancellation is not implemented in this file.                                            |
| MutationObserver            | ❌ Not used directly           | DomX may provide auto-dispose externally, but this file does not create observers.                |

---

# **3. Module Format Compatibility**

The provided source is an ES module:

```js
import { signal, effect, batch, onCleanup } from "./reactivity.js";
import $, { emit as domxEmit } from "./domx.js";

export function rbind(...) {}
export function rmodel(...) {}
```

That means it is compatible with:

* native browser ESM
* bundlers that understand ESM
* development servers serving JavaScript modules
* modern RawNode asset pipelines

Example:

```html
<script type="module">
  import { compile, rbind } from "/resources/assets/js/reactive/libs/directives.js";
</script>
```

> Note
> The file comment mentions a “tiny UMD wrapper appended below,” but the provided source does not include that wrapper. Treat UMD/global usage as **⚠️ Needs verification** unless your built output includes it.

---

# **4. Browser Runtime Requirements**

`directives.js` assumes standard browser DOM APIs.

## **4.1 Required DOM APIs**

| API                                            | Used By                                          | Purpose                                           |
| ---------------------------------------------- | ------------------------------------------------ | ------------------------------------------------- |
| `document.createTextNode()`                    | `asNode()`, string fallback rendering            | Convert non-node values into text nodes.          |
| `document.createComment()`                     | `rif()`, `rlist()`, registered `for` directive   | Create anchor markers.                            |
| `Node.nodeType`                                | multiple helpers                                 | Detect Element / Fragment / Text / Comment nodes. |
| `parentNode.insertBefore()`                    | `rif()`, `rlist()`, `r-for` mount                | Insert anchors and move nodes.                    |
| `removeChild()` / `remove()`                   | `rif()`, `rlist()`                               | Remove nodes from DOM.                            |
| `querySelectorAll()`                           | `applyDirectivesTree()`                          | Find descendant elements.                         |
| `Element.attributes`                           | `applyDirectivesTree()`, parser workflows        | Detect directive attributes.                      |
| `addEventListener()` / `removeEventListener()` | `ron()`, `rmodel()`, `rlink()`, scanner bindings | Attach and remove listeners.                      |
| `classList`                                    | `rbind()` class object mode                      | Add/remove individual classes.                    |
| `style` / `setProperty()` / `removeProperty()` | `rshow()`, `rbind()` style mode                  | Mutate inline style.                              |

---

## **4.2 Required Constructors for Some APIs**

Some primitives use browser constructors with `instanceof`.

| Constructor           | Used By    | Requirement                                   |
| --------------------- | ---------- | --------------------------------------------- |
| `HTMLInputElement`    | `rmodel()` | Required for input type detection.            |
| `HTMLTextAreaElement` | `rmodel()` | Required for textarea handling.               |
| `HTMLSelectElement`   | `rmodel()` | Required for select/single/multiple handling. |

Because of this, `rmodel()` should be called only in a browser-like environment where these constructors exist.

---

# **5. Optional Browser APIs**

`directives.js` gracefully checks for several optional browser APIs.

## **5.1 `requestAnimationFrame`**

Used by the internal scheduler when:

```js
setDirectiveSchedulerPolicy({ mode: "raf" });
```

If unavailable, the module falls back to microtask scheduling.

```js
import { setDirectiveSchedulerPolicy } from "./directives.js";

setDirectiveSchedulerPolicy({
  mode: "raf",
  budgetMs: 6
});
```

Best for:

* visual updates
* list movement
* route transition DOM work

---

## **5.2 `requestIdleCallback`**

Used by the internal scheduler when:

```js
setDirectiveSchedulerPolicy({ mode: "idle" });
```

If unavailable, the module falls back to microtask scheduling.

```js
setDirectiveSchedulerPolicy({
  mode: "idle",
  budgetMs: 10
});
```

Best for:

* low-priority enhancement
* background prefetch scheduling
* non-critical DOM work

---

## **5.3 `performance.now()`**

Used for scheduler timing when available.

If unavailable, the module falls back to:

```js
Date.now()
```

This affects chunk-budget timing precision only.

---

## **5.4 `IntersectionObserver`**

Used only by:

```js
rprefetch(el, router, path, "visible");
```

If `IntersectionObserver` is unavailable, `"visible"` prefetch does nothing.

Fallback pattern:

```js
if ("IntersectionObserver" in window) {
  rprefetch(link, router, "/docs", "visible");
} else {
  rprefetch(link, router, "/docs", "hover");
}
```

---

# **6. SSR Compatibility**

`directives.js` is **not server-runtime code by default**.

Many exported functions touch real DOM APIs directly:

```js
document.createComment(...)
document.createTextNode(...)
el.addEventListener(...)
el.style.display = ...
```

So this is unsafe in a server-only environment:

```js
// Server-side without DOM: avoid
rif(el, visible);
rmodel(input, value);
compile(root, ctx);
```

---

## **6.1 SSR-Safe Pieces**

Some functions are safer because they do not require live DOM by themselves:

| API                             | SSR-Safe? | Why                            |
| ------------------------------- | :-------: | ------------------------------ |
| `setDirectiveSchedulerPolicy()` |  ✅ Mostly | Mutates internal config only.  |
| `getDirectiveSchedulerPolicy()` |     ✅     | Returns cloned config.         |
| `registerDirective()`           |     ✅     | Registry operation only.       |
| `getDirective()`                |     ✅     | Registry lookup only.          |
| `hasDirective()`                |     ✅     | Registry lookup only.          |
| `unregisterDirective()`         |     ✅     | Registry operation only.       |
| `parseAttrDescriptor()`         |     ✅     | Pure string parsing.           |
| `htmlUnsafe()`                  |     ✅     | Returns a plain marker object. |

> Note
> “SSR-safe” here means the function itself does not need DOM APIs. It does not mean the directive you register will be safe to run on the server.

---

## **6.2 Browser-Only Pieces**

| API                     | Browser-only? | Why                                                  |
| ----------------------- | :-----------: | ---------------------------------------------------- |
| `disposeNode()`         |       ✅       | Uses DomX and node cleanup.                          |
| `applyDirectiveAttr()`  |       ✅       | Mounts real element directives.                      |
| `applyDirectivesTree()` |       ✅       | Scans real DOM.                                      |
| `compile()`             |       ✅       | Delegates to DOM scanner.                            |
| `rif()`                 |       ✅       | Creates comment anchors and inserts/removes nodes.   |
| `rshow()`               |       ✅       | Mutates `style.display`.                             |
| `rmodel()`              |       ✅       | Uses DOM constructors and event listeners.           |
| `rlist()`               |       ✅       | Creates comment anchors and moves nodes.             |
| `ron()`                 |       ✅       | Uses DOM events and `document`.                      |
| `rbind()`               |       ✅       | Mutates DOM properties/attributes.                   |
| `rlink()`               |       ✅       | Adds click listener.                                 |
| `rprefetch()`           |       ✅       | Adds listeners / uses scheduler / optional observer. |

---

# **7. Hydration-Style Enhancement Compatibility**

Although the module does not implement a full virtual-DOM hydration algorithm, it works very well for **hydration-style enhancement**.

The pattern is:

1. Server renders HTML.
2. Browser loads JS.
3. `compile()` or direct primitives attach behavior to existing nodes.
4. Signals drive future updates.

Example:

```html
<div id="counter">
  <button r-on:click="inc">+</button>
  <input x-model="label">
  <span id="out"></span>
</div>
```

```js
import { signal } from "./reactivity.js";
import { compile, rbind } from "./directives.js";

const count = signal(0);
const label = signal("Clicks");

const ctx = {
  label,
  inc() {
    count.set(v => v + 1);
  }
};

const root = document.getElementById("counter");

const unbind = compile(root, ctx);

rbind(document.getElementById("out"), "textContent", () => {
  return `${label()}: ${count()}`;
});
```

---

## **7.1 Hydration Constraints**

The module does not verify that server and client state match.

It also does not:

* diff DOM against a virtual tree
* replay server render state
* reconcile mismatched markup
* attach all `r-*` directives through `compile()`

So treat it as:

```txt
server HTML + client enhancement
```

not:

```txt
virtual DOM hydration
```

---

## **7.2 Best Practices for SSR/Enhancement**

* Keep server-rendered HTML useful before JS loads.
* Compile only the reactive island root, not the full document.
* Avoid repeated compilation without cleanup.
* Use direct primitives for outputs that scanner `compile()` does not support.
* Dispose before replacing server-rendered islands.

```js
const unbind = compile(root, ctx);

// later, before CMS/morph/router replacement:
unbind();
disposeNode(root);
root.remove();
```

---

# **8. RawNode Environment Compatibility**

`directives.js` fits naturally into RawNode Reactive’s dual mode:

* **Opinionated mode:** templates/controllers/views can output directive attributes.
* **Unopinionated mode:** developers call primitives directly.

---

## **8.1 Opinionated Template Mode**

A RawNode/Blade-like template may output:

```html
<form id="profile">
  <input x-model="name">
  <button r-on:click="save">Save</button>
</form>
```

Then the client enhances:

```js
import { signal } from "./reactivity.js";
import { compile } from "./directives.js";

const ctx = {
  name: signal("Ada"),
  save() {
    console.log("save", this.name());
  }
};

compile(document.getElementById("profile"), ctx);
```

This works with the current scanner subset.

---

## **8.2 Unopinionated Primitive Mode**

For lower-level control:

```js
import { signal } from "./reactivity.js";
import { rmodel, rbind, ron } from "./directives.js";

const name = signal("Ada");

rmodel(document.getElementById("name"), name);
rbind(document.getElementById("preview"), "textContent", name);

ron(document.getElementById("save"), "click", () => {
  console.log("save", name());
});
```

This avoids scanning and is easy to compose inside custom components.

---

# **9. WordPress / CMS / Server-Rendered Island Compatibility**

`directives.js` is compatible with CMS-style environments where markup may be injected or replaced dynamically, but cleanup must be deliberate.

## **9.1 Good CMS Island Pattern**

```html
<div class="rn-island" id="newsletter">
  <input x-model="email">
  <button r-on:click="subscribe">Subscribe</button>
</div>
```

```js
import { signal } from "./reactivity.js";
import { compile, disposeNode } from "./directives.js";

const root = document.getElementById("newsletter");

const ctx = {
  email: signal(""),
  subscribe() {
    console.log("subscribe", this.email());
  }
};

const unbind = compile(root, ctx);

// Before CMS replaces/removes the island:
function destroy() {
  unbind();
  disposeNode(root);
}
```

---

## **9.2 Compatibility Notes for CMS Environments**

| Concern                               | Recommendation                                             |
| ------------------------------------- | ---------------------------------------------------------- |
| Scripts may load before markup        | Run after DOMContentLoaded or place module after HTML.     |
| CMS may replace fragments             | Call `disposeNode(root)` before replacement when possible. |
| Markup may be duplicated              | Avoid duplicate IDs; compile each island separately.       |
| Same island may initialize twice      | Store and call previous cleanup before re-init.            |
| External scripts may also bind events | Use lifecycle logging to detect duplicate handlers.        |

---

# **10. Router Compatibility**

`directives.js` does not own routing. It only expects a router object with specific methods.

## **10.1 `rlink()` Router Shape**

`rlink()` calls:

```js
router.navigate(href, {
  replace: !!opts.replace
});
```

Minimum compatible router:

```js
const router = {
  navigate(href, opts = {}) {
    history[opts.replace ? "replaceState" : "pushState"]({}, "", href);
  }
};
```

---

## **10.2 `rprefetch()` Router Shape**

`rprefetch()` calls:

```js
router.prefetch(href).catch(noop);
```

Minimum compatible router:

```js
const router = {
  prefetch(href) {
    return Promise.resolve();
  }
};
```

> Warning
> `rprefetch()` assumes `router.prefetch()` returns a promise-like value with `.catch()`. If it returns `undefined`, the current implementation will throw when calling `.catch()`.

Safer router stub:

```js
const router = {
  prefetch(href) {
    return Promise.resolve(fetch(href));
  }
};
```

---

## **10.3 History API Compatibility**

`directives.js` itself does not call:

```js
history.pushState()
history.replaceState()
```

Your router may.

So History API compatibility belongs to your router layer, not this module.

---

# **11. Event Compatibility**

`ron()` supports both delegated and direct listeners.

## **11.1 Delegated Event Compatibility**

Default `ron()` mode attaches one passive listener to `document` per event type.

This works for bubbling events such as:

* `click`
* `keydown`
* `input` in many browser contexts
* `change` in many browser contexts
* pointer/mouse events that bubble

It may not work as expected for events that do not bubble or for events inside complex Shadow DOM boundaries.

For non-bubbling or special events, use direct mode:

```js
ron(el, "focus", handler, {
  mod: {
    capture: true
  }
});
```

---

## **11.2 Passive Listener Compatibility**

Delegated root listeners are passive.

If you need reliable `preventDefault()`, force direct mode:

```js
ron(form, "submit", submitHandler, {
  mod: {
    prevent: true,
    capture: true
  }
});
```

---

## **11.3 Keyboard Compatibility**

Supported key modifiers check `event.key` and, for space, also `event.code`.

| Modifier | Checks                                                            |
| -------- | ----------------------------------------------------------------- |
| `enter`  | `e.key === "Enter"`                                               |
| `esc`    | `e.key === "Escape" \|\| e.key === "Esc"`                         |
| `space`  | `e.key === " " \|\| e.key === "Spacebar" \|\| e.code === "Space"` |
| `tab`    | `e.key === "Tab"`                                                 |
| `up`     | `e.key === "ArrowUp"`                                             |
| `down`   | `e.key === "ArrowDown"`                                           |
| `left`   | `e.key === "ArrowLeft"`                                           |
| `right`  | `e.key === "ArrowRight"`                                          |

---

# **12. Form Control Compatibility**

`rmodel()` supports common native form controls.

## **12.1 Supported Controls**

| Control                   | Support |
| ------------------------- | ------- |
| `<input type="text">`     | ✅       |
| `<input>` default text    | ✅       |
| `<input type="number">`   | ✅       |
| `<input type="checkbox">` | ✅       |
| `<input type="radio">`    | ✅       |
| `<textarea>`              | ✅       |
| `<select>`                | ✅       |
| `<select multiple>`       | ✅       |

---

## **12.2 Input Method Editor (IME) Compatibility**

`rmodel()` listens for:

```js
compositionstart
compositionend
```

and avoids committing while composition is active.

This improves behavior for languages and input systems where a character is composed over several keystrokes.

---

## **12.3 Caret Preservation**

For text-ish inputs, `rmodel()` attempts to preserve:

```js
selectionStart
selectionEnd
selectionDirection
```

when writing state back to the input.

This helps reduce cursor jumps during reactive updates.

> Note
> Caret restoration is best-effort. Some input types do not support selection APIs, and the module catches failures silently.

---

# **13. List Rendering Compatibility**

`rlist()` uses DOM comment anchors and direct node movement.

It is compatible with regular DOM containers such as:

```html
<div id="rows"></div>
<ul id="items"></ul>
<tbody id="body"></tbody>
```

But be mindful of HTML validity.

---

## **13.1 Table Compatibility**

When rendering table rows, the parent should be a valid table container:

```html
<table>
  <tbody id="rows"></tbody>
</table>
```

```js
rlist(document.getElementById("rows"), {
  each: rows,
  key: row => row.id,
  render(row) {
    const tr = document.createElement("tr");

    const td = document.createElement("td");
    td.textContent = row.name;

    tr.append(td);

    return tr;
  }
});
```

Avoid appending `<tr>` into a `<div>`, because browsers may correct or move nodes unexpectedly.

---

## **13.2 Custom Elements**

The primitives generally work with custom elements because they operate on standard DOM APIs.

Be careful with:

* property vs attribute behavior in `rbind()`
* custom element upgrade timing
* lifecycle side effects when nodes are moved by `rlist()`
* shadow DOM event delegation boundaries

For custom element properties:

```js
rbind(myElement, "someProperty", value);
```

If `"someProperty" in myElement` is true, `rbind()` attempts property assignment.

---

# **14. Shadow DOM Compatibility**

`directives.js` is mostly regular DOM-oriented.

## **14.1 What Works**

Direct primitive calls work inside Shadow DOM when you pass actual elements:

```js
rbind(shadowRoot.getElementById("out"), "textContent", value);
rmodel(shadowRoot.getElementById("input"), value);
```

`applyDirectivesTree()` can also scan a `DocumentFragment` because it accepts `nodeType === 11`.

---

## **14.2 What Needs Care**

Delegated `ron()` listens at `document`, then walks:

```js
event.target → parentNode → ... → document
```

In Shadow DOM, event retargeting and composed paths can differ from regular DOM expectations.

For events inside Shadow DOM, prefer direct binding:

```js
ron(buttonInsideShadow, "click", handler, {
  mod: {
    capture: true
  }
});
```

---

# **15. Content Security Policy (CSP) Compatibility**

`directives.js` is generally CSP-friendly because it does not use:

* `eval`
* `new Function`
* inline script generation

This is a major advantage of the context-key lookup model.

However, CSP concerns remain if you:

* inject unsafe HTML with `htmlUnsafe()`
* bind dangerous URLs
* use custom directives that evaluate strings
* load external scripts or styles through custom code

Recommended CSP-friendly patterns:

```js
rbind(el, "textContent", userText);
ron(button, "click", handler);
rmodel(input, value);
```

Avoid custom directives like:

```js
new Function(expr)();
```

---

# **16. Accessibility Compatibility**

`directives.js` does not implement accessibility behavior automatically, but it works well with native accessible markup.

## **16.1 Good Patterns**

Use real controls:

```html
<button id="save">Save</button>
<input id="email" type="email">
<a href="/docs" id="docs-link">Docs</a>
```

Then enhance:

```js
ron(document.getElementById("save"), "click", save);
rmodel(document.getElementById("email"), email);
rlink(document.getElementById("docs-link"), router, "/docs");
```

---

## **16.2 ARIA Binding**

Use `rbind()` for ARIA attributes:

```js
rbind(button, "aria-expanded", () => open() ? "true" : "false");
rbind(panel, "aria-hidden", () => open() ? "false" : "true");
```

---

## **16.3 Modal / Menu Notes**

The module can help with visibility and outside click:

```js
rshow(panel, open);
ron(panel, "click", close, { mod: { outside: true } });
ron(document.body, "keydown", close, { mod: { document: true, esc: true } });
```

But it does not implement:

* focus trapping
* initial focus placement
* focus return
* inert background behavior
* aria role management

Those should be implemented in your app/component layer.

---

# **17. Integration Compatibility with DomX Cleanup**

`directives.js` prefers DomX cleanup buckets for Element nodes:

```txt
Element cleanup → $(el).cleanup(fn)
Non-Element cleanup → local WeakMap
```

This means directives can cooperate with DomX removal/disposal behavior.

## **17.1 Recommended Removal Pattern**

If you remove nodes manually:

```js
disposeNode(root);
root.remove();
```

If you use DomX removal utilities and auto-dispose is enabled/configured in your DomX layer, directive cleanup can be handled through that integration.

> Note
> `directives.js` imports DomX and calls `$(target).dispose()` inside `disposeNode(target)` for Elements. The exact behavior of DomX auto-dispose is part of `domx.js`, not this module.

---

# **18. Version and Implementation Caveats**

These are compatibility details confirmed by the provided source.

## **18.1 `compile()` Is Limited**

Current `compile()` delegates to the scanner that detects:

* `r-on:*`
* `x-model`

It does not activate all registered directives.

Use direct primitives or registry mounting for:

* `r-bind`
* `r-show`
* `r-if`
* `r-model`
* `r-for`
* `r-link`
* `r-prefetch`

---

## **18.2 Router Argument to `compile()` Is Ignored**

`compile(root, ctx, router)` passes an extra object:

```js
applyDirectivesTree(root, ctx, { router })
```

But the scanner function only declares:

```js
applyDirectivesTree(root, ctx)
```

So router injection does not reach `r-link` / `r-prefetch` through `compile()`.

---

## **18.3 Repeated Scanner Calls Can Double-Bind**

The scanner checks:

```js
if (el._rnr_bound) continue;
```

but the provided source does not set that flag.

Compatibility implication:

```js
compile(root, ctx);
compile(root, ctx);
```

can duplicate listeners/effects.

Use:

```js
const unbind = compile(root, ctx);

// before recompile:
unbind();
```

---

## **18.4 `rprefetch()` Expects a Promise**

`rprefetch()` calls:

```js
router.prefetch(href).catch(noop)
```

So router implementations should return a promise:

```js
const router = {
  prefetch(href) {
    return Promise.resolve();
  }
};
```

---

# **19. Chapter Summary**

`directives.js` is compatible with modern browser environments that provide real DOM APIs.

Its best-fit environments are:

* RawNode Reactive client runtime
* server-rendered HTML enhanced after load
* reactive islands
* CMS/WordPress widgets
* SPA/SDSPA apps with router objects
* zero-build ESM pages

Key compatibility rules:

* Use it in the browser, not server-only code.
* Treat SSR as “render first, enhance later.”
* Use `compile()` only for `r-on:*` and `x-model`.
* Use direct primitives or `applyDirectiveAttr()` for the full directive set.
* Validate router paths in your router layer.
* Return promises from `router.prefetch()`.
* Use direct event binding inside Shadow DOM or when `preventDefault()` matters.
* Dispose nodes before manual removal/replacement.

`directives.js` gives you a lightweight, native-DOM-compatible directive runtime—but the surrounding application should still provide routing, accessibility, sanitization, and server-side validation policies where needed.

---

Reply: **“Begin Chapter 13”** to continue.
