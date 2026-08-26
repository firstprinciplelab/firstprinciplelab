# **RawNode Reactive — html.js Documentation**

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

## Table of Contents (Full Document)

* **CHAPTER 1 — Introduction & Core Philosophy** *(you are here)*
* **CHAPTER 2 — When to Use It vs Not Use It**
* **CHAPTER 3 — Mental Model: How html.js Works Internally**
* **CHAPTER 4 — Quick Start: Minimal, Practical Examples**
* **CHAPTER 5 — API Reference: `html()` + `htmlUnsafe()`**
* **CHAPTER 6 — API Reference: `h()` Element Factory**
* **CHAPTER 7 — API Reference: `renderInto()` + `hydrate()`**
* **CHAPTER 8 — Configuration & Options Deep Dive**
* **CHAPTER 9 — Recipes (1/2): Real-World Patterns**
* **CHAPTER 10 — Recipes (2/2): Real-World Patterns**
* **CHAPTER 11 — Performance Characteristics & Optimizations**
* **CHAPTER 12 — Debugging & Troubleshooting**
* **CHAPTER 13 — Security, Compatibility, FAQ, Reference Appendix**

---

# **1. Introduction**

`resources/assets/js/reactive/libs/html.js` (referred to here as **html.js**) is RawNode Reactive’s **DOM-first template engine**: a **zero-VDOM**, **fine-grained**, **cached** tagged-template runtime that turns:

* `html\`...`` → **real DOM nodes**
* `html(ctx)\`...`` → DOM nodes with **directive interop**
* interpolations (`${...}`) → **fine-grained reactive holes** powered by `effect()` (from `reactivity.js`)

It’s designed for developers who want:

* declarative templates **without a compiler**
* reactive UI updates **without a virtual DOM**
* directive-style bindings (`r-*`) that integrate cleanly with `directives.js` and `compile-all.js`
* predictable, safe string handling (escape-by-default)
* non-blocking template binding for large pages (cooperative scheduling)

**Exports (public surface):**

* `html` — tagged template (overloaded), supports `html\`...``and`html(ctx)`...``
* `h` — minimal element factory with reactive children + `on`/`bind` shortcuts
* `renderInto` — mount a view into a target container
* `hydrate` — bind directives/events in-place for SSR/hydration workflows
* `htmlUnsafe` — explicit raw HTML injection marker (opt-in)

It also optionally publishes a global:

* `globalThis.RawNodeReactiveHTML = { html, h, renderInto, hydrate, htmlUnsafe }`

> Note
> **html.js is browser-runtime code.** It uses `document`, `template`, `TreeWalker`, comment nodes, and DOM APIs directly. It is intended to run in the browser during hydration and client rendering.

---

# **2. What Problem Does html.js Solve?**

Modern reactive rendering usually forces a tradeoff:

* **VDOM frameworks** are powerful, but bring runtime cost + abstraction layers.
* **String templates** are simple, but unsafe and hard to update incrementally.
* **Compiler-based systems** are fast, but require a build step.

html.js solves a very specific “RawNode-style” problem:

## **✔ Challenge 1 — “I want real DOM, not a virtual DOM.”**

html.js produces **actual DOM nodes** and updates them directly.
No diffing layer. No virtual tree.

## **✔ Challenge 2 — “I want fine-grained updates, not full rerenders.”**

Interpolations can be **functions**. When they are, html.js wires a reactive `effect()` that replaces **only the content inside that hole**, not the entire template.

## **✔ Challenge 3 — “Directives should interop with templates without fragile parsing.”**

A classic pain point: event handlers and directive values often require a compiler or string-eval.

html.js supports **directive attribute holes** for `r-*` attributes (like `r-on:click=${handler}`) by:

* inserting a deterministic sentinel into the attribute value
* finding the element safely (even with `:` in attribute names)
* mounting the directive **programmatically** via `parseAttrDescriptor()` + `applyDirectiveAttr()`
* removing the attribute to avoid downstream double-processing

## **✔ Challenge 4 — “Rendering large templates shouldn’t freeze the UI.”**

Binding large numbers of interpolations can block the main thread.

html.js binds “holes” in **small batches**, and schedules additional work cooperatively using the **directive scheduler policy** (microtask / rAF / idle).

## **✔ Challenge 5 — “SSR + hydration should be first-class.”**

Hydration is not a separate product. It’s a mode:

* server renders markup (SSR)
* client runs `hydrate(target, null, { ctx, router })`
* directives/events are attached in-place, without recreating DOM

---

# **3. Core Philosophy**

html.js follows a strict set of design rules.

## **3.1 DOM-first (no abstraction layer)**

The output is always a **Node**:

* `Element` (when the template produces a single root)
* or `DocumentFragment` (when the template produces multiple roots)

This makes it compatible with:

* native DOM APIs
* DomX wrappers
* directive compilers
* portals/transitions that operate on real nodes

## **3.2 Safe-by-default rendering**

By default:

* interpolated primitives (strings/numbers/booleans) become **escaped text nodes**
* they **do not** become HTML

Raw HTML insertion requires explicit opt-in via `htmlUnsafe(...)`.

> Warning
> `htmlUnsafe()` is intentionally dangerous. Never pass untrusted or user-generated content.

## **3.3 Fine-grained updates (effects, not rerenders)**

A hole becomes reactive when you interpolate a function:

```js
const view = html`<h1>Hello ${() => name()}</h1>`;
```

That function is re-run inside an `effect()`, and html.js swaps only the content between that hole’s anchors.

## **3.4 Directive interop is explicit and deterministic**

Directives are not “string evaluated”.

When you write:

```js
html(ctx)`<button r-on:click=${ctx.onClick}>Click</button>`;
```

html.js mounts the directive by calling directive helpers directly, using the context you provided.

## **3.5 Cooperative scheduling (UI responsiveness matters)**

html.js avoids long blocking work by:

* chunking hole binding
* choosing a scheduler mode based on directive scheduler policy:

  * microtask (default)
  * requestAnimationFrame (if enabled)
  * requestIdleCallback (if enabled)

This keeps large templates responsive.

## **3.6 Instrumentation without dependencies**

If a global bus exists (`globalThis.RawNodeReactiveBus?.emit`), html.js emits optional lifecycle events such as:

* template creation
* node mount
* directive bind start/end

These calls are guarded and failure-safe.

> Note
> The bus is **optional**. If it doesn’t exist, html.js behaves identically.

---

# **4. Mental Model Preview: Where html.js Fits**

html.js is the bridge between:

* **template literal syntax** (`html\`...``)
* **reactivity** (`effect()` from `reactivity.js`)
* **directives** (`compile-all.js`, `directives.js`, `directives-on-bind.js`)
* **hydration** (`hydrate()`)

### High-level pipeline

```txt
Template literal
   │
   ▼
Template plan (cached)
   │  (deterministic comment anchors + attr sentinels)
   ▼
DOM fragment created via <template>
   │
   ├─ Bind attribute holes (r-*)  → applyDirectiveAttr(...)
   ├─ Bind value holes            → effect() + anchor swapping
   ▼
Deferred compile pass
   ├─ compileAll(...)
   ├─ directives registry compile(...)
   └─ compileOnBind(...)
```

> Tip
> The “plan caching” is the key performance trick: the **static skeleton** is reused across calls, while only the dynamic values change.

---

# **5. Relationship to RawNode Reactive (and “Opinionated vs Unopinionated” Mode)**

html.js supports both sides of RawNode Reactive’s “dual nature”:

## **5.1 Unopinionated mode (primitives + DOM)**

You can use html.js with nothing but signals/effects:

* create DOM nodes from templates
* bind live text via functions that read signals
* mount into the DOM

No router. No controllers. No framework layer required.

## **5.2 Opinionated mode (directives + router-aware ctx)**

When you pass `ctx` to `html(ctx)\`...``, html.js becomes directive-aware:

* `ctx` is used as the lookup environment for directive expressions
* if `ctx.router` exists, it may be forwarded into directive mounting/compilation paths

This is where it naturally plugs into:

* SPA/SDSPA navigation
* route-level contexts
* SSR → hydration flows

---

# **6. Quick Start Preview (Minimal Examples)**

> Note
> Chapter 4 will provide a full “Quick Start” chapter. This section is a minimal preview to anchor the philosophy in real code.

## **6.1 Minimal reactive text (safe by default)**

```js
import { signal } from "./reactivity.js";
import { html, renderInto } from "./html.js";

const name = signal("Ada");

const view = html`
  <h1>Hello ${() => name()}!</h1>
`;

renderInto(document.getElementById("app"), view);

// Later…
setTimeout(() => name.set("Grace"), 1000);
```

**What happens:**

* `${() => name()}` becomes a reactive hole.
* When `name` changes, only that text hole updates.
* Output is **escaped text**, not HTML.

## **6.2 Minimal directive interop (`r-on:*` + `r-bind:*`)**

```js
import { signal } from "./reactivity.js";
import { html, renderInto } from "./html.js";

const count = signal(0);

const ctx = {
  count,
  inc() {
    count.set((c) => c + 1);
  },
};

const view = html(ctx)`
  <div>
    <button r-on:click=${ctx.inc}>+</button>
    <span r-bind:textContent=${() => ctx.count()}></span>
  </div>
`;

renderInto(document.getElementById("app"), view);
```

**What happens:**

* `r-on:click=${ctx.inc}` is mounted as a directive attribute hole (not string evaluated).
* `r-bind:textContent=${() => ctx.count()}` updates via reactive effects.
* The template is still DOM-first: you can inspect and manipulate `view` as a real node.

---

# **7. Edge-Case Philosophy (Safety, Determinism, and Explicitness)**

This is the “contract” html.js tries to uphold:

## **7.1 Strings are never HTML unless you explicitly say so**

If you want raw HTML, opt in:

```js
import { html, htmlUnsafe } from "./html.js";

const view = html`
  <div>${htmlUnsafe("<b>Raw</b>")}</div>
`;
```

> Warning
> `htmlUnsafe()` bypasses escaping. Only use with trusted, controlled HTML.

## **7.2 Directive attribute holes are only detected for `r-*` attributes**

html.js uses a heuristic to detect when an interpolation is “inside an `r-*` attribute value boundary”.

That means this works:

```js
html(ctx)`<button r-on:click=${ctx.onClick}>OK</button>`;
```

But “partial attribute value templating” is not the design goal:

```js
// Avoid patterns like this (not a supported mental model):
html(ctx)`<div r-bind:class="btn ${something}"></div>`;
```

## **7.3 “No magic cleanup” is a conscious trade-off**

html.js attaches template-hole disposers to the root node it returns.

In other words: **template holes are cleanly stoppable**.

But directive systems may attach their own cleanup via their own mechanisms (DomX cleanup buckets / directive disposal helpers), and you should treat unmounting as an explicit concern.

> Tip
> In production apps, always define an unmount strategy (router transitions, outlet replacement, or DOM cleanup utilities). Chapter 12 will cover troubleshooting and teardown patterns.

---

# **8. Summary**

html.js exists to deliver **developer joy without a toolchain**:

* **DOM-first** rendering (real nodes, not a VDOM)
* **safe-by-default** interpolation (escaped text)
* **fine-grained reactivity** via `effect()`
* **directive interop** without string evaluation
* **cooperative scheduling** for large templates
* **hydration support** as a first-class workflow

---

Reply: “Begin Chapter 2” to continue.
