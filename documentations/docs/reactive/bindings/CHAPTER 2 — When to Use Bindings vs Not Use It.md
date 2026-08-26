# **RawNode Reactive — `resources/assets/js/reactive/libs/bindings.js` Documentation**

  

## **CHAPTER 2 — When to Use Bindings vs Not Use It**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Where `bindings.js` Fits in RawNode Reactive**

`bindings.js` is the **low-level imperative binding layer**: it attaches reactive sources (signals/getters/values) to **real DOM nodes** and applies changes **non-blockingly** via a cooperative scheduler. It’s designed to be used when you already have element references (controllers, small widgets, hydration glue code) and want predictable, time-sliced DOM writes. ✅ Confirmed

It intentionally overlaps with the **template-driven** approach in `directives.js`, but the two have different strengths:

* `directives.js` is for **parsing attributes** (`r-*`, `x-model`) and managing directive lifecycles with automatic cleanup (often via DomX cleanup buckets). ✅ Confirmed
* `bindings.js` is for **programmatic** bindings with **lane-aware scheduling** and **instrumentable hooks**. ✅ Confirmed

> Note
> `bindings.js` reads the directive scheduler policy **once on module initialization** and uses it as its defaults (mode + budget). After that, it won’t automatically re-sync unless you explicitly call `setBindingScheduler()`. ✅ Confirmed

---

# **2. When You *Should* Use `bindings.js`**

Use `bindings.js` when you need **direct, programmatic, non-blocking DOM updates** from reactive state.

## **2.1 You’re building imperative UI without template compilation**

Example: a tiny widget (no directives scan), just bind a signal to text.

```js
import { signal } from "./effect-shim.js";
import { bind } from "./bindings.js";

const count = signal(0);
const el = document.getElementById("count");

// High-priority text updates (via `text()` internally)
const dispose = bind(el, "text", () => count());

setInterval(() => count.set((n) => n + 1), 1000);

// later: dispose();
```

Why this is a good fit:

* You already have a node reference.
* You want updates to be scheduled (not immediate synchronous DOM writes).
* You want a disposer you control. ✅ Confirmed

## **2.2 You need “DOM churn safety” (large class/style updates)**

`classMap()` and `styleMap()` are designed to **diff** and apply changes efficiently; `classMap()` is explicitly chunked so huge add/remove waves don’t become long tasks. ✅ Confirmed

Example: a large dynamic class-set.

```js
import { signal } from "./effect-shim.js";
import { classMap } from "./bindings.js";

const flags = signal({});

// Imagine this flips many keys over time:
setInterval(() => {
  flags.set((prev) => ({ ...prev, ["k" + Math.floor(Math.random() * 5000)]: true }));
}, 10);

const el = document.getElementById("target");

// `classMap` defaults to low priority (chunk-friendly)
const dispose = classMap(el, () => flags());
```

Why this is a good fit:

* `classMap()` computes removals and additions and applies them in steps scheduled on the low lane. ✅ Confirmed
* The entire bindings pipeline is time-sliced and lane-aware. ✅ Confirmed

## **2.3 You want consistent “attribute vs property” behavior from one API**

`bind(el, key, ...)` routes to the right primitive:

* `text` / `textContent` → `text()`
* `class` / `className` → `classMap()`
* `style` → `styleMap()`
* `attr:*` → `attr()`
* `prop:*` → `prop()`
* `dataset.*` and `aria.*` are built-in shorthands ✅ Confirmed

Example: multiple kinds of bindings with one consistent call-site.

```js
import { signal } from "./effect-shim.js";
import { bind } from "./bindings.js";

const userId = signal("42");
const expanded = signal(false);

const el = document.querySelector("#panel");

// dataset shorthand: "dataset.userId"
const offData = bind(el, "dataset.userId", () => userId());

// aria shorthand: "aria.expanded" → "aria-expanded"
const offAria = bind(el, "aria.expanded", () => expanded());

// plain default behavior: uses property if it exists, else attribute
const offTitle = bind(el, "title", () => `User ${userId()}`);
```

Why this is a good fit:

* You get a unified, composable binder surface without carrying directive parsing around. ✅ Confirmed

## **2.4 You want observability: binding-level plugin hooks**

`useBindingsPlugin()` allows tools (or your app) to listen for:

* `onBindCreate`
* `onBindUpdate` (includes a `durationMs`)
* `onBindError`
* `onIdle`

…and the plugin system is designed to **never throw** (errors are swallowed). ✅ Confirmed

Example: lightweight logging/instrumentation.

```js
import { useBindingsPlugin } from "./bindings.js";

const stop = useBindingsPlugin({
  onBindCreate({ el, key }) {
    console.log("[bind:create]", key, el);
  },
  onBindUpdate({ key, durationMs }) {
    if (durationMs > 5) console.log("[bind:slow]", key, durationMs.toFixed(2), "ms");
  },
  onBindError(err) {
    console.warn("[bind:error]", err);
  },
  onIdle({ ts }) {
    // advisory: called when the queue drains
    // console.log("[bind:idle]", new Date(ts).toISOString());
  },
});

// later: stop();
```

---

# **3. When You Should *Not* Use `bindings.js`**

## **3.1 If you need template-driven behavior and automatic lifecycle cleanup**

`bindings.js` returns disposers, but it does **not** automatically attach them to a cleanup bucket. If you want “bind and forget” behavior in a morphing DOM / directive lifecycle, use the directives layer (which tracks disposers) or explicitly wire disposers into your own cleanup strategy. ✅ Confirmed

**Anti-pattern:**

```js
// ❌ Creates a reactive effect, but you never dispose it
bind(el, "text", () => someSignal());
```

**Better pattern:**

```js
// ✅ keep disposer and call it on unmount/remove
const off = bind(el, "text", () => someSignal());
// later...
off();
```

## **3.2 If you need directive features like: `r-model`, delegated events, `r-for`**

Those belong to `directives.js` (template attribute scanning + lifecycle). ✅ Confirmed

Example: use directives for two-way model binding (`x-model` or `r-model` style), not `bindings.js`.

```html
<input x-model="name" />
```

```js
import { signal } from "./effect-shim.js";
import { compile } from "./directives.js";

const ctx = { name: signal("Alice") };
compile(document.body, ctx);
```

Why `bindings.js` is the wrong tool here:

* `bindings.js` does not implement the event/input glue required for two-way binding.
* `directives.js` does (including lifecycle hooks and cleanup tracking). ✅ Confirmed

## **3.3 If you need safe HTML insertion by default**

`bindings.js` does **not** provide an HTML-safe binding API.

* If you `bind(el, "innerHTML", ...)`, the default behavior prefers properties (so it will set `el.innerHTML = ...`) when the property exists. ✅ Confirmed

That is powerful but unsafe unless you sanitize. If you need safe-by-default HTML behavior, you want the layer that explicitly escapes HTML (for example, the directives bind path does escape for `html/innerHTML` unless an explicit unsafe wrapper is used). ✅ Confirmed

> Warning
> Treat `bind(el, "innerHTML", value)` as “unsafe by default” unless *you* guarantee sanitization. This module will not escape for you. ✅ Confirmed

## **3.4 If you need guaranteed synchronous DOM writes**

Bindings are **scheduled** (microtask / rAF / idle depending on scheduler mode). That means DOM changes are not guaranteed to be visible immediately after setting a signal.

✅ Confirmed: bindings schedule work into lanes and flush slices under a budget, then call `onIdle` when empty.

If you need “measure after update”, use `postMeasure(fn)` (runs in the next animation frame). ✅ Confirmed

Example: measure layout after reactive updates settle.

```js
import { signal } from "./effect-shim.js";
import { bind, postMeasure } from "./bindings.js";

const w = signal(100);
const box = document.getElementById("box");

bind(box, "style", () => ({ width: w() + "px" }));

w.set(200);

// DOM update may be scheduled; measure on next rAF
postMeasure(() => {
  console.log("width:", box.getBoundingClientRect().width);
});
```

---

# **4. Decision Matrix**

Use this as a fast “which layer should I choose?” guide.

| You want to…                                        | Use                                                | Why                                                           |
| --------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------- |
| Bind reactive state to DOM nodes you already have   | `bindings.js`                                      | Imperative, small surface area, scheduled writes ✅            |
| Avoid long tasks when class/style updates are heavy | `bindings.js`                                      | Lane-aware scheduler + chunked classMap ✅                     |
| Bind from `r-*` / `x-model` attributes in templates | `directives.js`                                    | Attribute parsing + directive registry + lifecycle ✅          |
| Want automatic cleanup when DOM nodes are removed   | `directives.js` (or your app + cleanup buckets)    | Directives tracks disposers; bindings doesn’t auto-register ✅ |
| Need delegated events, `r-for`, `r-model`           | `directives.js`                                    | Those behaviors exist in directives layer ✅                   |
| Need safe-by-default HTML updates                   | Prefer directive/DOM layer that escapes by default | `bindings.js` can set properties like `innerHTML` directly ✅  |

---

# **5. Common Anti-Patterns (and the Correct Pattern)**

## **5.1 Rebinding the same element repeatedly without disposing**

**Symptom:** memory growth, multiple effects firing, stale DOM tasks.

```js
// ❌ every call creates a new reactive effect + scheduled work
bind(el, "text", () => state());
bind(el, "text", () => state());
bind(el, "text", () => state());
```

**Fix:** dispose old binding before replacing it.

```js
let off = null;

function attach() {
  if (off) off();
  off = bind(el, "text", () => state());
}

attach();
```

✅ Confirmed: every `mountReactive()` creates an effect and returns a disposer calling `stop()`.

## **5.2 Assuming `prop:value` supports `<select multiple>` arrays**

The code comments suggest “select[multiple]” handling in `prop()`, but the current control flow returns early on `name === "value"`, meaning the `<select multiple> + array` branch is never reached.

✅ Confirmed behavior by code inspection: `if (name === "value") { ... return; }` occurs before the `HTMLSelectElement && multiple && Array.isArray(v)` check.

**Practical guidance:** for multi-select array binding, prefer the directives model layer (which explicitly supports multi-select arrays) or implement a local binder override (covered later in the API/recipes chapters).

> Note
> This is not a critique—just a code-truth statement: the module currently assigns `node.value = String(v)` for `prop:value` on `<select multiple>`. ✅ Confirmed

## **5.3 Overusing “low priority” for user-visible text**

Text bindings default to high priority for a reason: they’re typically part of perceived responsiveness. ✅ Confirmed

If you lower text priority globally, you may delay visible content updates behind class/style churn.

---

# **6. Summary**

In practice:

* Use `bindings.js` when you want **imperative bindings**, **time-sliced DOM work**, and a **unified binding surface** you can instrument. ✅ Confirmed
* Avoid `bindings.js` when you need **template directives**, **two-way form binding**, **delegated events**, **list rendering**, or **automatic cleanup**—that’s the directives layer’s job. ✅ Confirmed
* Treat property bindings like `innerHTML` as **unsafe unless sanitized**, because the default path prefers setting properties directly. ✅ Confirmed

---

Reply: **“Begin Chapter 3”** to continue.
