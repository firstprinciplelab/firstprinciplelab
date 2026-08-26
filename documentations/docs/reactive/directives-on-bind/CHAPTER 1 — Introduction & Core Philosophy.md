# **RawNode Reactive — directives-on-bind.js Documentation**

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

## Table of Contents

* **CHAPTER 1 — Introduction & Core Philosophy** *(you are here)*
* **CHAPTER 2 — When to Use It vs Not Use It**
* **CHAPTER 3 — Mental Model (How It Works Internally)**
* **CHAPTER 4 — Quick Start (Minimal, Useful Examples)**
* **CHAPTER 5 — API Reference: Event Binding (`ron`)**
* **CHAPTER 6 — API Reference: Binding (`rbind`) + Binder Plugins**
* **CHAPTER 7 — API Reference: Cleanup + Legacy Scanner (`compileOnBind`)**
* **CHAPTER 8 — Configuration & Options Deep Dive**
* **CHAPTER 9 — Recipes (8+ Real-World Patterns)**
* **CHAPTER 10 — Performance Characteristics & Optimizations**
* **CHAPTER 11 — Debugging & Troubleshooting**
* **CHAPTER 12 — Security, Safety Notes & Compatibility**
* **CHAPTER 13 — FAQ + Reference Appendix**

---

# **1. Introduction**

`directives-on-bind.js` is RawNode Reactive’s **directive-grade binding engine** for two fundamental template directives:

* **`r-on`** — event binding (with delegation, modifiers, debounce/throttle, and reactive enable/disable)
* **`r-bind`** — fine-grained DOM binding (text/prop/attr/class/style/dataset/aria and more)

It exists to make directive bindings:

* **Fast** (delegation + non-blocking DOM write queue)
* **Predictable** (deterministic cleanup via a per-node disposer registry)
* **Reactive-friendly** (handlers and “enabled/disabled” can be reactive)
* **Extensible** (register your own event modifiers and binders without forking the module)

The module’s “public contract” is explicitly centered on these primitives: `ron(el, type, src)`, `rbind(el, key, source)`, and `disposeOnBind(el)`, with a legacy compatibility scanner `compileOnBind(root, ctx)` for older call sites.

---

# **2. What Problem Does directives-on-bind.js Solve?**

Modern “directive-style” UI binding tends to suffer from the same recurring issues:

### **✔ Challenge 1 — Event binding becomes expensive in large UIs**

Attaching listeners to every node is costly and hard to manage.

**This module solves it** by defaulting to **event delegation** per event type (shared listener + per-element target registry).

---

### **✔ Challenge 2 — “Modifiers” are typically scattered across template compilers**

Most frameworks bake modifier logic into the template compiler, making it hard to extend.

**This module solves it** by shipping a **modifier registry** (plugin-style) plus built-in modifiers like:

* `stop`, `prevent`, `self`, `outside`
* key filters: `key`, `code`, `button`
* meta filters: `meta`, `alt`, `shift`, `ctrl`

---

### **✔ Challenge 3 — DOM writes can block the UI**

Applying many DOM mutations synchronously (especially across lists) is a classic “jank” source.

**This module solves it** with a **non-blocking micro-queue**. DOM writes are scheduled via a queue that flushes under a small time budget and can be configured to use microtasks (default), `requestAnimationFrame`, or `requestIdleCallback` when available.

---

### **✔ Challenge 4 — Cleanup is easy to forget**

Bindings attach effects, listeners, and timers. Forget cleanup and you get leaks and stale behavior.

**This module solves it** with a per-element **disposer registry** stored in a `WeakMap`, and a single teardown primitive: `disposeOnBind(el)`.

---

# **3. Core Philosophy (The “Directive Runtime” Mindset)**

This module is designed with a very specific philosophy:

## **3.1 No “framework magic” — just deterministic wiring**

Bindings are *explicit operations*:

* `ron(el, type, spec)` wires an event listener strategy.
* `rbind(el, key, source)` wires a DOM update strategy.
* `disposeOnBind(el)` tears down everything that was registered for that element.

There is no virtual DOM and no component abstraction here—just a high-performance directive runtime.

---

## **3.2 UI responsiveness is not optional**

The internal design pushes DOM writes into a cooperative queue:

* default scheduling: **microtasks**
* optional scheduling: **`raf`** or **`idle`** modes via `setNonBlockingMode(mode)`

> Tip
> This design is especially important for directives, because template compilation can bind hundreds or thousands of nodes in bursts. The queue ensures those updates are applied without consistently monopolizing the main thread.

---

## **3.3 Extensibility must be local and dependency-free**

Instead of hardcoding behavior into compilers, the module exposes registries:

* **Event modifier registry**: `registerEventModifier(name, wrap)`
* **Binder registry**: `registerBinder(matcher, binderFn)`

Both registries are **append-only** (last registered binder wins for matching), which keeps the “override story” simple and predictable.

---

# **4. Relationship to RawNode Reactive (and What’s External)**

This module is a “leaf runtime” that expects a reactive engine to exist, but does **not** import one directly.

## **4.1 External dependency: `rxEffect`**

The code calls `rxEffect(...)` to subscribe DOM updates (and reactive event handler state) to reactive sources. This symbol is referenced directly and must exist at runtime.

✅ **Confirmed:** this file expects `rxEffect` to exist as a global binding (or otherwise be in scope where the module executes).

---

## **4.2 External dependency: `isSignal`**

`ron()` checks whether `handlerOrSpec` (and also `spec.handler` / `spec.when`) is a signal. It references `isSignal` by identifier.

✅ **Confirmed:** `isSignal` must also exist as a global binding if you use the signal path.

> Warning
> Even though the code uses `isSignal && isSignal(x)`, `isSignal` still must be defined as a variable binding in the environment to avoid a `ReferenceError` when `ron()` evaluates it. In RawNode Reactive apps, this is typically satisfied by the runtime that provides signals.

---

## **4.3 Legacy directive integration: `compileOnBind(root, ctx)`**

The module includes a subtree scanner that looks for `r-on`, `r-on:*`, `r-bind`, and `r-bind:*`, then wires them using `ron()` and `rbind()`. This exists purely for backwards compatibility with older parts of the codebase that imported a “compile” function directly.

⚠️ **Needs verification:** The comment references a `compileAll()` directive scanner as “modern code,” but `compileAll()` is not defined in this file (it’s only mentioned in a comment). Treat it as part of a separate directives compilation pipeline.

---

# **5. A Tiny, Runnable Mental Snapshot**

The examples in later chapters will use RawNode’s real reactive runtime. For Chapter 1, here’s a **minimal runnable demonstration** showing the module’s intent.

> Note
> The following `signal()` and `rxEffect()` are **tiny stand-ins** so the snippet runs in a plain browser tab. They are **not** a full RawNode Reactive implementation—just enough to demonstrate how `rbind()` and `ron()` consume reactive sources. The real engine will be more capable and more efficient.

```html
<div>
  <button id="btn">Click</button>
  <span id="out"></span>
</div>

<script type="module">
  import { ron, rbind, disposeOnBind } from "./directives-on-bind.js";

  // --- Tiny reactive stubs (demo-only) ---------------------------------------
  const __effects = new Set();

  function signal(initial) {
    let v = initial;
    const fn = () => v;
    fn.set = (next) => {
      v = (typeof next === "function") ? next(v) : next;
      __effects.forEach(e => e());
    };
    return fn;
  }

  // Provide the globals that directives-on-bind expects:
  globalThis.isSignal = (x) => typeof x === "function" && typeof x.set === "function";
  globalThis.rxEffect = (fn /*, deps */) => {
    __effects.add(fn);
    fn();
    return () => __effects.delete(fn);
  };
  // ---------------------------------------------------------------------------

  const count = signal(0);

  const btn = document.getElementById("btn");
  const out = document.getElementById("out");

  // r-bind: keep textContent in sync with reactive state
  rbind(out, "textContent", () => `Count: ${count()}`);

  // r-on: click increments the signal (which triggers effects)
  ron(btn, "click", () => count.set(c => c + 1));

  // Optional teardown (e.g., when removing nodes manually)
  // disposeOnBind(btn);
  // disposeOnBind(out);
</script>
```

What you should observe:

* The `<span>` updates whenever the signal updates (via `rbind`).
* The click handler increments the signal (via `ron`).
* Cleanup is explicit via `disposeOnBind(el)`.

---

# **6. Who Should Use directives-on-bind.js?**

This module is ideal if you are:

### **✔ Building or extending a directive compiler**

If your renderer emits DOM and then needs to wire `r-on:*` and `r-bind:*`, this module is the dedicated wiring layer (and includes a legacy scanner for compatibility).

### **✔ Writing highly-performant UI behavior without a virtual DOM**

You can call `ron()` and `rbind()` directly to attach behavior to DOM nodes—especially effective when working with server-rendered DOM that you want to “activate.”

### **✔ Needing “Vue/Alpine-like modifiers” in a build-free runtime**

The modifier registry is designed to be extended safely without changing template compilation.

---

# **7. When You Should *Not* Use This Module**

This is not a full “template engine” or directive compiler. Specifically:

* It does **not** parse templates.
* It does **not** create DOM nodes.
* It does **not** implement structural directives like `r-if` / `r-for`.
* It does **not** sanitize HTML (and largely doesn’t deal in HTML strings at all).

Instead, it focuses on two things only:

1. **Events** (`r-on`) via `ron()`
2. **Bindings** (`r-bind`) via `rbind()`

---

# **8. Summary**

In this chapter you learned what `directives-on-bind.js` *is*:

* A directive-grade runtime for **event wiring** (`ron`) and **DOM binding** (`rbind`)
* A small, deterministic system built around:

  * **non-blocking DOM scheduling**
  * **delegated event listeners**
  * **per-node cleanup**
  * **plugin registries for modifiers and binders**

Next, we’ll get very practical: when to use it, when not to, and common architectural decision points.

---

Reply: “Begin Chapter 2” to continue.
