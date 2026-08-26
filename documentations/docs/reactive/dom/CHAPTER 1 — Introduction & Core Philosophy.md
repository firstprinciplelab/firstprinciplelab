# **RawNode Reactive — `resources/assets/js/reactive/libs/dom.js` Documentation**

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`dom.js` exports **`rawnodelivedom`** — RawNode Reactive’s **state-aware DOM morphing engine**.

It solves one very specific (and very hard) problem:

> **Update an existing DOM tree in-place to match a “target” DOM tree or HTML string — without breaking interactive state.**

That means:

* **No virtual DOM**
* **No component system**
* **No build step**
* **No runtime dependencies**
* **Just DOM → DOM reconciliation**, with **keyed moves**, **attribute diffing**, and **form-state preservation**

In practice, `rawnodelivedom()` is most valuable when you have **new HTML** (from SSR, navigation, or template re-render) and you want to patch the browser’s existing DOM without losing:

* the focused element
* user-typed input values / textarea content
* selected options
* (optionally) scroll positions

✅ **Confirmed**: The module is a standalone ESM export (default + named export) and also attaches itself to `window.rawnodelivedom` when `window` exists.

---

# **2. Table of Contents**

This documentation is delivered **one chapter at a time**.

* **CHAPTER 1** — Introduction & Core Philosophy *(you are here)*
* **CHAPTER 2** — When to Use It vs Not Use It + Mental Model (How the morphing algorithm thinks)
* **CHAPTER 3** — Quick Start (Minimal Examples) + Expected Behaviors
* **CHAPTER 4** — Full API Reference (Exports, Signatures, Return Values, Runtime Rules)
* **CHAPTER 5** — Configuration & Options Deep Dive (every option, defaults, computed behavior)
* **CHAPTER 6** — Lifecycle Hooks Deep Dive (ordering, guarantees, veto points)
* **CHAPTER 7** — Recipes (8+ real-world patterns for SPA/SDSPA/hydration/error handling)
* **CHAPTER 8** — Performance Characteristics & Optimizations (hot paths, O(n) realities, best practices)
* **CHAPTER 9** — Debugging & Troubleshooting (symptom → cause → fix matrix)
* **CHAPTER 10** — Security & Safety Notes (HTML parsing, XSS risks, safe patterns)
* **CHAPTER 11** — Compatibility (browser assumptions, SSR import behavior, constraints)
* **CHAPTER 12** — FAQ + Reference Appendix (glossary, hook ordering, state snapshots)

> Note: The **full required coverage** (API tables, options tables, ≥8 recipes, troubleshooting matrix, performance, security, compatibility, FAQ, appendix) is completed across Chapters 2–12.

---

# **3. What Problem Does `rawnodelivedom` Solve?**

Modern “DOM update” workflows commonly run into the same failures:

### **✔ Challenge 1 — Full replacement destroys state**

If you do:

```js
root.innerHTML = newHtml;
```

You lose:

* focus & cursor position
* in-progress typing
* option selection nuances
* any non-serialized DOM state

`rawnodelivedom` instead performs **in-place updates** and includes **special handling** for interactive elements.

---

### **✔ Challenge 2 — Rebuilding lists causes jank + breaks continuity**

A re-render that recreates nodes often:

* scroll-jumps
* drops selection
* drops user state
* triggers expensive layout

`rawnodelivedom` supports **keyed reconciliation** (default key = `data-key` or `id`) so nodes can be **moved/reused**, not recreated.

---

### **✔ Challenge 3 — You need lifecycle control**

Sometimes you must intercept morphing to:

* block updates in sensitive subtrees
* preserve a 3rd-party widget region
* sanitize or rewrite nodes before insertion
* log moved/added/discarded nodes for debugging

`rawnodelivedom` exposes a set of **hook callbacks** (veto + notification).

---

# **4. What This Module Is (and Isn’t)**

## **4.1 What it *is***

✅ **Confirmed**: `dom.js` provides a single core entry point:

* `rawnodelivedom(fromNode, toNodeOrHtml, options?) → Node`

and a small helper surface:

* `rawnodelivedom.toElement(html) → Node`
* `rawnodelivedom.utils` (utilities for parsing + shallow equality + default keys)
* `rawnodelivedom.version` (`"2.0.0"`)
* `rawnodelivedom.createFragmentFromTemplate|Range|Wrap` (low-level parsing helpers)

It is designed to be:

* **fast** on the common path
* **predictable** (explicit options + hooks)
* **state-safe** for form elements (INPUT/TEXTAREA/SELECT/OPTION)
* **key-aware** for stable node reuse

---

## **4.2 What it *isn’t***

✅ **Confirmed by absence**: The module does **not** implement:

* a virtual DOM
* a reactive system
* a router
* a templating engine
* automatic sanitization of HTML
* component lifecycle management

It’s a **low-level primitive**: you give it *current DOM* + *desired DOM* and it reconciles.

---

# **5. Core Philosophy**

## **5.1 “The DOM is the source of truth”**

`rawnodelivedom` does not maintain a parallel tree. It **mutates real DOM nodes**.

This design has strong properties:

* **Inspectable**: you can debug by inspecting the actual DOM
* **Interop-friendly**: it works with server-rendered HTML and native DOM APIs
* **Low overhead**: no framework runtime, no diff tree allocations

---

## **5.2 “Keys are identity”**

For children reconciliation, keys allow the algorithm to treat nodes as:

* **the same entity moved elsewhere**
* instead of “remove then recreate”

✅ **Confirmed**: default key lookup prefers:

1. `data-key`
2. `id` attribute
3. fallback to `node.id`

You can override this with `options.getNodeKey(node)`.

---

## **5.3 “Don’t clobber the user”**

Interactive elements require special care.

✅ **Confirmed**: `rawnodelivedom` includes explicit handlers for:

* `INPUT` (checked/disabled + value handling with focused-input preservation)
* `TEXTAREA` (value + child text node sync)
* `SELECT` (selectedIndex behavior for single-select)
* `OPTION` (selected boolean reflection)

It also supports:

* **focus preservation** (`preserveFocus`, default `true`)
* **active input value preservation** (`preserveActiveValue`, default `true`)
* **optional scroll restoration** (`preserveScroll`, default `false`)

---

# **6. Relationship to RawNode Reactive (and Why the `data-rn-*` Attributes Exist)**

Although `rawnodelivedom` is standalone, it clearly aligns with RawNode conventions through **explicit attribute contracts**.

✅ **Confirmed attributes recognized by the implementation:**

* `data-rn-nomorph` *(default `staticAttr`)*
  Marks a **target** subtree as “static / do not morph”.
  This is designed for “hands-off regions” (widgets, portals, 3rd-party DOM).

* `data-rn-force-value` *(INPUT only)*
  Forces applying the target value even if the input is currently focused and value preservation would otherwise keep user typing.

* `data-rn-preserve-scroll` *(when `preserveScroll: true`)*
  Forces capturing/restoring an element’s `scrollTop` / `scrollLeft` even if they are currently `0`.

> Tip: These attributes are most useful when the “target HTML” is generated by a template engine (SSR or isomorphic rendering) and you need deterministic morph behavior without writing custom hooks everywhere.

---

# **7. When to Use `rawnodelivedom` vs Not Use It**

## **7.1 Use it when**

* You have **new HTML** (string) and want to update an existing DOM subtree in place.
* You want **SSR → hydrate-like** updates where the DOM should remain stable and interactive.
* You need **keyed list reconciliation** without introducing a virtual DOM.
* You need **fine-grained lifecycle hooks** to control insertion/removal/reuse.

---

## **7.2 Don’t use it when**

* You actually want a full teardown/recreate (and you don’t care about focus, typing, scroll).
* Your “target HTML” is **untrusted user input** and you expect the library to sanitize it.

  * It doesn’t. HTML parsing is literal.
* You need a component model, routing, or reactivity — those are higher-level layers.

> Warning: `toElement(html)` returns **only the first top-level node** parsed from `html`. If your HTML string contains multiple sibling roots, only the first is used. Wrap multiple roots in a container element when using string input.

---

# **8. “At a Glance” Minimal Example**

This is not the full Quick Start chapter yet (that’s Chapter 3), but it shows the intended shape:

```js
import morph from "./resources/assets/js/reactive/libs/dom.js";

const root = document.getElementById("app");

// Target can be a DOM Node OR an HTML string
morph(root, `
  <div id="app">
    <h1>Hello</h1>
    <input id="name" value="Alice" />
  </div>
`);
```

✅ **Confirmed behavior from code:**

* attributes on `root` and descendants are reconciled
* children are diffed and updated in-place
* focused inputs attempt to preserve the user’s active typing (unless forced)

---

# **9. Important Reality Check (Internal Code That Is Not Public API)**

⚠️ **Needs verification / not part of public API**: The file contains an internal `morphAsync()` function that references helpers not defined in this module (e.g. `createMorphIterator`, `scheduleNext`, `snapshotScroll`). It is **not exported** and should be treated as **non-usable** from the outside unless/until the missing pieces are provided elsewhere.

✅ **Confirmed**: The public, supported entry point exported by this file is `rawnodelivedom()`.

---

# **10. Summary**

In one sentence:

**`rawnodelivedom` is RawNode Reactive’s in-place DOM reconciliation primitive — keyed, hookable, and designed to preserve interactive state.**

You now know:

* what the module is for
* what it exports at a high level
* which RawNode-flavored attributes it recognizes
* when it’s the right tool vs the wrong tool

---

Reply: “Begin Chapter 2” to continue.
