# **RawNode Reactive — bindings.js Documentation**

## **CHAPTER 4 — Quick Start: Minimal, Real Bindings in the Browser**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What You’ll Build in This Chapter**

In this chapter you’ll build a tiny, **fully reactive UI** using `bindings.js` with:

* **Signals** from `effect-shim.js`
* **Non-blocking DOM updates** (bindings schedule writes to avoid long tasks)
* A clean **teardown pattern** (disposers) so you don’t leak effects

You’ll end with:

* A counter that updates text + attributes + classes reactively
* A “legacy” binding example (`bind(() => ...) → Text node`)
* A safe baseline for production usage (scheduler config + disposal discipline)

✅ Confirmed: `bindings.js` exports `bind`, `text`, `attr`, `prop`, `classMap`, `styleMap`, `dataset`, `aria`, `registerBinder`, `setBindingScheduler`, `useBindingsPlugin`, `postMeasure`. 

---

# **2. Minimal Setup (ES Modules, No Build Step)**

This module is designed to run as **native ESM** in the browser.

## **2.1 Minimal HTML**

Create `index.html`:

```html
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>RawNode Reactive Bindings — Quick Start</title>
    <style>
      .pill { padding: 6px 10px; border-radius: 999px; display: inline-block; }
      .pill.active { font-weight: 700; }
    </style>
  </head>
  <body>
    <button id="inc">Increment</button>
    <button id="dec">Decrement</button>

    <div id="out" class="pill"></div>

    <script type="module" src="./main.js"></script>
  </body>
</html>
```

> Note
> You must serve files via a local server (not `file://`) for ESM imports to work in most browsers.

## **2.2 Minimal JS**

Create `main.js`:

```js
import { signal } from "./effect-shim.js";
import { bind, text, attr, classMap } from "./bindings.js";

// 1) State
const count = signal(0);

// 2) DOM
const out = document.querySelector("#out");
const inc = document.querySelector("#inc");
const dec = document.querySelector("#dec");

// 3) Bindings (disposers returned)
const disposeText = text(out, () => `count: ${count()}`);              // high priority by default
const disposeTitle = attr(out, "title", () => `count=${count()}`);     // attribute updates
const disposeClass = classMap(out, () => ({ active: count() % 2 === 0 })); // class diffing

// 4) Events (native DOM; bindings.js does not provide event APIs)
inc.addEventListener("click", () => count.set((v) => v + 1));
dec.addEventListener("click", () => count.set((v) => v - 1));

// 5) Cleanup pattern (example)
// Call these when the node is removed, the page is torn down, or you navigate away.
window.addEventListener("beforeunload", () => {
  disposeText();
  disposeTitle();
  disposeClass();
});
```

### **Expected behavior**

* Clicking **Increment/Decrement** updates `#out` text instantly.
* `#out` has a reactive `title="count=..."`.
* `#out` toggles `.active` when the count is even.

✅ Confirmed: `text()` binds to `textContent` and schedules DOM writes using the internal scheduler; it returns a disposer. 

---

# **3. The Unified “One Function” Entry Point: `bind(el, key, source, opts?)`**

If you want **one binding function** for everything, use `bind()`.

```js
import { signal } from "./effect-shim.js";
import { bind } from "./bindings.js";

const name = signal("Ada");
const el = document.querySelector("#out");

// Equivalent to `text(el, ...)` for "text" / "textContent"
const dispose = bind(el, "text", () => `Hello ${name()}!`);

setTimeout(() => name.set("Grace"), 800);

// later:
dispose();
```

✅ Confirmed routing rules inside `bind()` include:

* `"text"`/`"textContent"` → `text()`
* `"class"`/`"className"` → `classMap()`
* `"style"` → `styleMap()`
* `"attr:*"` → `attr()`
* `"prop:*"` → `prop()`
* `"dataset.*"` → dataset key setter
* `"aria.*"` or `"aria-"` → ARIA attribute binding 

> Tip
> Prefer `bind()` when you’re building a compiler/directive layer or want dynamic keys. Prefer `text/attr/prop/classMap/...` when you want maximum clarity.

---

# **4. Legacy Overload Quick Start: `bind(getter) → Text node`**

`bindings.js` includes a **legacy** single-argument overload:

* `bind(() => value)` returns a **Text node**
* The node’s `nodeValue` updates whenever reactive dependencies change

```js
import { signal } from "./effect-shim.js";
import { bind } from "./bindings.js";

const count = signal(0);

const textNode = bind(() => `count=${count()}`); // returns a Text node
document.body.appendChild(textNode);

setInterval(() => count.set((v) => v + 1), 500);
```

✅ Confirmed: this overload calls `document.createTextNode("")` and updates `node.nodeValue` inside an effect. 

> Warning
> This overload **requires `document`**. It is **not SSR-safe** as written (no `document` guard).

---

# **5. Non-Blocking by Default: Scheduler Quick Start**

`bindings.js` schedules DOM writes through a **lane-aware time-sliced queue**:

* **high / normal / low** lanes
* `mode`: `"microtask"` (default), `"raf"`, or `"idle"` (only if supported)
* `sliceMs`: budget per slice (default ~7ms)

## **5.1 Set scheduler mode**

```js
import { setBindingScheduler } from "./bindings.js";

// Prefer rAF when you want updates aligned with paint.
setBindingScheduler({
  mode: "raf",
  sliceMs: 8,
  defaultPriority: "normal",
});
```

✅ Confirmed: `"idle"` mode is only accepted if `requestIdleCallback` exists; otherwise it keeps the previous mode. 

## **5.2 Per-binding priority hint**

Most binding APIs accept `opts.priority`:

```js
import { text, classMap } from "./bindings.js";

text(out, () => "Critical UI", { priority: "high" });
classMap(out, () => ({ busy: true }), { priority: "low" });
```

✅ Confirmed: `mountReactive()` uses `opts.priority` (or the scheduler default) to select a lane. 

> Note
> Priorities are **hints**, not guarantees. The scheduler still slices work by time budget.

---

# **6. Instrumentation Quick Start: `useBindingsPlugin(plugin)`**

Bindings include a small plugin bus for observability:

* `onBindCreate({ el, key })`
* `onBindUpdate({ el, key, next, prev, durationMs })`
* `onBindError(payload)`
* `onIdle({ ts })`

## **6.1 Log every binding update**

```js
import { useBindingsPlugin } from "./bindings.js";

const disposePlugin = useBindingsPlugin({
  onBindCreate({ el, key }) {
    console.log("[bind:create]", key, el);
  },
  onBindUpdate({ el, key, next, prev, durationMs }) {
    console.log("[bind:update]", { key, next, prev, durationMs });
  },
  onIdle({ ts }) {
    console.log("[bind:idle]", new Date(ts).toISOString());
  },
});

// later, unregister plugin:
disposePlugin();
```

✅ Confirmed: plugins are stored in a local `Set`, calls are wrapped in try/catch and never throw outward. 

### **Important edge case (onBindError payload)**

✅ Confirmed: The internal `_plugCall(h, payload)` forwards **only one argument** to plugins. 
✅ Confirmed: `mountReactive()` calls `_plugCall("onBindError", err, { el, key })` with **extra context**, but that extra argument is **not forwarded** due to `_plugCall`’s signature. 

Practical implication:

* Your plugin’s `onBindError` should expect **an error object only** (no `{el, key}` context).

---

# **7. Teardown Discipline (This Matters in Production)**

Bindings return disposers—but **bindings do not auto-dispose when nodes are removed**.

✅ Confirmed: `mountReactive()` returns a disposer that calls the underlying effect’s stop function. 

That means you should treat bindings like event listeners:

### **Recommended pattern**

* Store disposers
* Call them when your UI unmounts / morphs / navigates

```js
import { bind } from "./bindings.js";

function mountPanel(root, state) {
  const disposers = [];

  disposers.push(bind(root.querySelector(".title"), "text", () => state.title()));
  disposers.push(bind(root.querySelector(".panel"), "aria.hidden", () => !state.open()));

  return () => disposers.forEach((d) => {
    try { d(); } catch {}
  });
}
```

> Warning
> If you create bindings in a SPA and never dispose them, you can end up with:
>
> * effects still running
> * DOM nodes kept alive by closures
> * wasted scheduler work

---

# **8. Summary**

You now have a working, production-correct baseline:

* **Signals drive DOM** via `text/attr/classMap` (or the unified `bind()`)
* Updates are **scheduled** (microtask/rAF/idle) and **time-sliced**
* You can instrument with **plugin hooks**
* You must maintain **cleanup discipline** using disposers

---

Reply: **“Begin Chapter 5”** to continue.
