# **RawNode Reactive — bindings.js Documentation**

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **0. Table of Contents**

* **CHAPTER 1 — Introduction & Core Philosophy** *(this chapter)*
* **CHAPTER 2 — When to Use It vs Not Use It**
* **CHAPTER 3 — Mental Model (How It Works Internally)**
* **CHAPTER 4 — Quick Start (Minimal Example)**
* **CHAPTER 5 — API Reference (bind + scheduler + plugins)**
* **CHAPTER 6 — API Reference (attr/prop/text + default resolution rules)**
* **CHAPTER 7 — API Reference (classMap/styleMap/dataset/aria + binder registry)**
* **CHAPTER 8 — Configuration & Options Deep Dive**
* **CHAPTER 9 — Recipes (1–4)**
* **CHAPTER 10 — Recipes (5–8)**
* **CHAPTER 11 — Performance Characteristics & Optimizations**
* **CHAPTER 12 — Debugging & Troubleshooting**
* **CHAPTER 13 — Security & Safety Notes**
* **CHAPTER 14 — Compatibility**
* **CHAPTER 15 — FAQ**
* **CHAPTER 16 — Reference Appendix**

> Note
> Each chapter is delivered **one at a time** (hard requirement). This page is intentionally “chaptered” for docs-site readability.

---

# **1. Introduction**

`bindings.js` is RawNode Reactive’s **unified, non-blocking DOM binding layer**—a **zero-dependency**, **build-free**, **ESM-first** module designed to connect reactive state (signals/getters) to DOM updates **without long tasks** or UI jank. ✅ Confirmed

It exists for one job:

### **Turn “reactive values” into DOM updates—safely, predictably, and cooperatively.**

Instead of each feature (text binding, class binding, style binding, attribute binding…) having its own scheduling semantics, `bindings.js` provides:

* A single **unified binder**: `bind(el, key, source, opts?)`
* A set of specialized binders with “correct DOM semantics” (text/value/caret/boolean attrs)
* A cooperative scheduler with **lanes (high/normal/low)** + **time slicing**
* A lightweight plugin bus for instrumentation (devtools/telemetry overlays)
* A local binder registry for extension without forking the file ✅ Confirmed

### **Exports (public surface)**

This module exports (ESM):

* `bind`
* `text`, `attr`, `prop`
* `classMap`, `styleMap`
* `dataset`, `aria`
* `registerBinder`
* `setBindingScheduler`
* `useBindingsPlugin`
* `postMeasure` ✅ Confirmed

---

# **2. What Problem Does bindings.js Solve?**

Modern DOM binding looks simple… until production requirements show up.

### **✔ Challenge 1 — DOM updates can block the UI**

Binding a large class list, style map, or a burst of reactive updates can create long tasks if everything runs synchronously.

**`bindings.js` solves this by scheduling DOM writes into short slices** and spreading heavy work across frames/idle time (depending on policy). ✅ Confirmed

### **✔ Challenge 2 — “Property vs attribute” is full of edge cases**

Should `disabled` be a boolean property? Should it also add/remove the attribute? What about SVG namespaced attributes? What about ARIA?

`bindings.js` implements consistent rules:

* Prefer setting a **property** when it exists.
* Otherwise set/remove an **attribute**.
* Handle boolean-ish semantics (`true` → `""`, `false/null` → remove), with **special handling for ARIA values**. ✅ Confirmed

### **✔ Challenge 3 — “Value-like” bindings must preserve the caret**

If a user is typing in an `<input>` / `<textarea>`, naive updates can “jump the cursor” or reset selection.

`bindings.js` includes a “caret-safe” write path for text-like inputs when binding `prop:value`. ✅ Confirmed

### **✔ Challenge 4 — You need observability**

In production, you often need to answer:

* “What’s updating this node?”
* “How often are bindings firing?”
* “Are we janking because of DOM churn?”

This module ships a **bindings-local plugin bus** (`useBindingsPlugin`) so tooling can observe bind creation, updates, errors, and idle periods—without mutating internals. ✅ Confirmed

---

# **3. Why Non-Blocking + Cooperative Scheduling?**

RawNode Reactive treats **responsiveness** as a first-class feature.

`bindings.js` uses a cooperative scheduler with:

* **Modes:** `"microtask"`, `"raf"`, `"idle"` (idle only if `requestIdleCallback` exists)
* **Time slicing:** a per-slice budget (`sliceMs`, default derived from directives policy, fallback `7`)
* **Lanes:** high → normal → low priority queues ✅ Confirmed

### **What “cooperative” means here (practically)**

* Bindings **do not write to the DOM immediately** inside the reactive effect.
* Instead, they enqueue a DOM write “unit of work” into a lane.
* The scheduler drains a limited amount of work per tick (microtask / rAF / idle).
* When work remains, it schedules another slice. ✅ Confirmed

> Warning
> This is “cooperative”, not “hard real-time”. ✅ Confirmed
> The scheduler limits how long it spends **draining the queue**, but it cannot preempt a single slow DOM write function. If your `apply()` does heavy synchronous work, that one task can still be slow. (The slicing happens *between* tasks.)

---

# **4. Why Zero Dependencies + Build-Free?**

RawNode Reactive’s philosophy is:

### **“The browser *is* the framework.”** *(RawNode-wide principle, applied here.)*

`bindings.js` stays dependency-free by leaning on:

* DOM APIs (`textContent`, `classList`, `style`, `setAttribute`, `dataset`)
* Scheduling primitives:

  * `queueMicrotask` (with Promise fallback)
  * `requestAnimationFrame` (with `setTimeout` fallback)
  * `requestIdleCallback` (if available) ✅ Confirmed

This means:

* No runtime package installs
* No bundler assumptions
* No framework lock-in
* The “real behavior” is auditable directly from the source ✅ Confirmed

---

# **5. Relationship to the RawNode Reactive Stack**

`bindings.js` is standalone, but it is *designed to cooperate* with two key internal layers:

## **5.1 effect-shim.js integration**

Bindings are powered by `effect()` from `effect-shim.js`, imported as `rxEffect`. ✅ Confirmed

This gives bindings:

* fine-grained dependency tracking (whatever your getter reads)
* stable disposal (each bind returns a disposer that stops the effect)
* cooperative flush behavior (through `deferEffects`) ✅ Confirmed

### **The key bridge: `deferEffects()`**

When `bindings.js` drains its DOM queue, it wraps that drain in `deferEffects(() => { ... })`. ✅ Confirmed

And `effect-shim.js` defines `deferEffects(fn)` as:

* “Suppress effect scheduling during `fn` by batching writes; then flush once.” ✅ Confirmed

This is the “anti-thrash” mechanism: DOM writes get grouped, then reactive flushing is nudged after the wave.

## **5.2 directives.js integration**

Bindings also read the directives scheduler policy via:

* `getDirectiveSchedulerPolicy()` ✅ Confirmed

Meaning:

* bindings default to the same scheduler **mode** and **budget** as directives
* one application can keep consistent performance behavior across:

  * declarative template directives (`r-bind`, `r-on`, etc.)
  * imperative bindings (`bind()`, `classMap()`, etc.) ✅ Confirmed

> Tip
> If your app standardizes on `"raf"` or `"idle"` mode in directives, `bindings.js` will mirror that policy automatically at initialization—so you don’t end up with “two schedulers fighting each other.” ✅ Confirmed

---

# **6. Philosophical Goals of bindings.js**

These are the design principles that show up directly in the code:

### **1) One unified binding entry point**

`bind(el, key, source, opts?)` routes to the correct binding implementation using:

* local binder registry overrides
* built-in shorthands (`text`, `class`, `style`)
* prefix routing (`attr:*`, `prop:*`, `dataset.*`, `aria.*`) ✅ Confirmed

### **2) “Safe DOM semantics” by default**

* Nullish values remove attributes/dataset keys.
* Boolean false removes; boolean true sets `""` (except ARIA, which prefers `"true"` / `"false"` strings). ✅ Confirmed

### **3) Don’t break typing**

`prop:value` includes caret/selection preservation for text-like inputs. ✅ Confirmed

### **4) Never let instrumentation break runtime**

Plugin hooks are guarded: plugin exceptions are swallowed. ✅ Confirmed

### **5) Heavy churn is intentionally “low priority”**

`text()` defaults to **high priority**, while `classMap()` and `styleMap()` default to **low priority**—because class/style churn is often cosmetic and can yield to more urgent updates. ✅ Confirmed

---

# **7. Who Should Use bindings.js?**

`bindings.js` is ideal when you want **fine-grained reactivity without a virtual DOM**, especially when:

* You’re building widgets or partial UI islands inside a server-rendered page.
* You need **DOM-first** bindings that integrate with RawNode’s reactive graph.
* You want to avoid UI stalls during bursts of updates.
* You need a stable place to attach **binding instrumentation** (devtools, performance overlay). ✅ Confirmed

It’s also useful in the “unopinionated mode” of RawNode Reactive: you can use signals/effects + bindings without adopting the full MVC/router stack.

---

# **8. Guarantees vs Best-Effort Behavior**

This module is intentionally small and predictable. Here’s what the code clearly guarantees—and what it doesn’t.

### ✅ Confirmed guarantees (from code)

* **Bindings are scheduled cooperatively** (microtask/rAF/idle) with a slice budget. ✅ Confirmed
* **Priority lanes exist** (high → normal → low). ✅ Confirmed
* **Class updates are diffed and chunked** to reduce long loops. ✅ Confirmed
* **Plugin hooks never throw into userland** (they are guarded). ✅ Confirmed
* **A default policy is derived from `directives.js`**. ✅ Confirmed

### ⚠️ Best-effort / non-guarantees (still important)

* **“No long tasks” is not absolute.**
  The scheduler time-slices *between* queued units of work, but it cannot interrupt one slow DOM write. If you do heavy work inside a binding getter or apply, it can still be slow. ✅ Confirmed (by structure of drain loop)

* **`onBindError` hook context is limited.**
  The implementation calls `_plugCall("onBindError", err, { el, key })`, but `_plugCall` only accepts `(hook, payload)`—so plugins receive only the error payload (no extra context object). ✅ Confirmed

> Note
> “Confirmed vs best-effort” markers are used throughout this documentation for production clarity.

---

# **9. Tiny Taste (One-Minute Example)**

This is *not* the full Quick Start (that’s Chapter 4), but here’s the core feel:

```js
import { signal } from "./effect-shim.js";
import { bind } from "./bindings.js";

const count = signal(0);

const el = document.querySelector("#count");

// Bind text to a reactive getter (non-blocking scheduled updates)
const dispose = bind(el, "text", () => `Count: ${count()}`);

// Update state
count.set(1);

// Later: stop listening + stop scheduling DOM updates
dispose();
```

What to notice:

* The “source” is just a getter function.
* The binding returns a disposer.
* Updates are scheduled cooperatively rather than applied inline. ✅ Confirmed

---

# **10. Summary**

`bindings.js` is RawNode Reactive’s **DOM binding workhorse**:

* one unified binding API (`bind`)
* specialized binders with correct DOM semantics (`text`, `attr`, `prop`, `classMap`, `styleMap`, `dataset`, `aria`)
* a cooperative scheduler with lanes + time slicing
* plugin hooks for observability
* zero dependencies, ESM-first, build-free ✅ Confirmed

---

### Source files (for auditors)

* `resources/assets/js/reactive/libs/bindings.js` 
* `resources/assets/js/reactive/libs/effect-shim.js` 
* `resources/assets/js/reactive/libs/directives.js` 
* Formatting baseline reference: `official-documentation-example.md` 

---

Reply: **“Begin Chapter 2”** to continue.
