# **RawNode Reactive — directives-on-bind.js Documentation**

## **CHAPTER 4 — Quick Start: Minimal Bindings That Actually Ship**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Chapter Goal: A Minimal Interactive Widget**

In this chapter you’ll wire up:

* **Reactive text + attributes** via `rbind(el, key, source)`
* **Events with modifiers + delegation** via `ron(el, type, handlerOrSpec)`
* **Safe teardown** via `disposeOnBind(el)` (and the disposer returned by `compileOnBind()`)

This is the smallest “it feels like a framework” loop you can build with this module alone. 

---

# **2. Prerequisites: What Must Exist at Runtime**

This module **calls** two identifiers that are **not defined inside the file**:

* `rxEffect(...)`
* `isSignal` (optional; the code checks `isSignal && isSignal(x)`)

✅ **Confirmed:** `rxEffect` and `isSignal` are referenced directly (no imports in this module), so they must be provided by the broader RawNode Reactive runtime, bundler scope, or global environment. 

> Note
> If you are running this file standalone (outside the RawNode build), you must provide `rxEffect` (and optionally `isSignal`) yourself. The next section includes a tiny demo shim so the examples are copy/paste runnable.

---

# **3. Minimal Programmatic Example: `ron()` + `rbind()`**

## **3.1 Copy/paste demo (single HTML file)**

Save this as `index.html`. Place `directives-on-bind.js` next to it (or fix the import path).

```html
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>directives-on-bind quick start</title>
    <style>
      .hot { font-weight: 700; }
      .muted { opacity: 0.6; }
    </style>
  </head>
  <body>
    <div id="app">
      <button id="inc">+1</button>
      <button id="reset">Reset</button>

      <p>
        Count:
        <span id="count"></span>
      </p>

      <input id="input" placeholder="Type here (selection preserved)" />
      <p>
        Echo:
        <span id="echo"></span>
      </p>
    </div>

    <!-- Demo-only reactive shim (standalone runnable) -->
    <script>
      // Minimal "signal" + "effect" for this demo only.
      // RawNode Reactive provides a richer implementation in real apps.

      let CURRENT_EFFECT = null;
      const EFFECT_DEPS = new WeakMap(); // effectFn -> Set<Set<effectFn>>

      function signal(initial) {
        let value = initial;
        const subs = new Set();

        function read() {
          if (CURRENT_EFFECT) {
            subs.add(CURRENT_EFFECT);

            let depSets = EFFECT_DEPS.get(CURRENT_EFFECT);
            if (!depSets) { depSets = new Set(); EFFECT_DEPS.set(CURRENT_EFFECT, depSets); }
            depSets.add(subs);
          }
          return value;
        }

        read.set = (next) => {
          value = (typeof next === "function") ? next(value) : next;
          subs.forEach(fn => fn());
        };

        return read;
      }

      // Provide the globals this module expects:
      var isSignal = (v) => typeof v === "function" && typeof v.set === "function";

      // rxEffect(fn, deps?) must return a disposer
      var rxEffect = (fn) => {
        function cleanupDeps() {
          const depSets = EFFECT_DEPS.get(run);
          if (depSets) {
            depSets.forEach(s => s.delete(run));
            depSets.clear();
          }
        }

        function run() {
          cleanupDeps();
          CURRENT_EFFECT = run;
          try { fn(); }
          finally { CURRENT_EFFECT = null; }
        }

        run();
        return () => cleanupDeps();
      };

      // Expose demo signal (not required by directives-on-bind.js itself)
      window.demoSignal = signal;
    </script>

    <script type="module">
      import { ron, rbind, disposeOnBind, setNonBlockingMode } from "./directives-on-bind.js";

      // Optional: pick a scheduling strategy for DOM writes
      // - 'microtask' (default) is fastest
      // - 'raf' makes updates align closer to paint frames
      setNonBlockingMode("microtask");

      const count = window.demoSignal(0);
      const text  = window.demoSignal("");

      const $ = (sel) => document.querySelector(sel);

      // Reactive text binding (default: textContent)
      rbind($("#count"), "textContent", count);

      // Reactive class binding:
      // - object form: { className: boolean }
      rbind($("#count"), "class", () => ({
        hot: count() >= 5,
        muted: count() === 0
      }));

      // dataset binding
      rbind($("#count"), "dataset.value", count);

      // aria binding
      rbind($("#count"), "aria-live", "polite");

      // Disable the +1 button at 10
      rbind($("#inc"), "disabled", () => count() >= 10);

      // Input value binding (preserves selection if user is actively typing)
      rbind($("#input"), "value", text);

      // Echo text
      rbind($("#echo"), "textContent", text);

      // Events
      ron($("#inc"), "click", () => count.set(v => v + 1));
      ron($("#reset"), "click", () => { count.set(0); text.set(""); });

      // Keep the signal in sync with input typing
      ron($("#input"), "input", (e) => text.set(e.target.value));

      // Cleanup example (uncomment to test teardown):
      // setTimeout(() => {
      //   disposeOnBind($("#inc"));
      //   disposeOnBind($("#reset"));
      //   disposeOnBind($("#count"));
      //   disposeOnBind($("#input"));
      //   disposeOnBind($("#echo"));
      //   console.log("Disposed all bindings.");
      // }, 10000);
    </script>
  </body>
</html>
```

### **Expected behavior**

* Clicking **+1** increments `count`, updates the `<span id="count">` text, toggles classes, and updates `data-value`.
* Typing in the input updates the `text` signal, updates the echo span, and **does not** constantly destroy your cursor/selection while the input is focused.
* Clicking **Reset** clears everything.
* At `count >= 10`, the **+1** button becomes disabled.

✅ **Confirmed behaviors from source:**

* Text binding uses `textContent` and converts `null/undefined` to `""`. 
* `value` binding preserves selection when the element is active and supports `null → ""`. 
* `disabled`/`checked` set both the property and the boolean attribute presence. 
* `class` supports string/array/Set/object-map and diffs old vs new class sets. 
* `dataset.*` and `aria-*` are first-class bind keys. 

---

# **4. Minimal Attribute-Driven Example: `compileOnBind(root, ctx)`**

`compileOnBind(root, ctx)` exists primarily for **legacy / back-compat** wiring of only:

* `r-on`
* `r-on:*`
* `r-bind`
* `r-bind:*`

✅ **Confirmed:** it scans the subtree, binds those directives, removes the attributes, and returns an `unbind()` function. 

## **4.1 Markup**

```html
<div id="app">
  <button r-on:click="inc">+1</button>
  <button r-on:click="reset">Reset</button>

  <p>
    Count: <span r-bind="count"></span>
  </p>

  <input r-bind:value="text" r-on:input="onInput" />
  <span r-bind="text"></span>
</div>
```

## **4.2 Wiring**

```js
import { compileOnBind } from "./directives-on-bind.js";

// ctx is just a lookup table by string key.
// compileOnBind uses ctx[attr.value].
const ctx = {
  count: demoSignal(0),
  text: demoSignal(""),

  inc()   { ctx.count.set(v => v + 1); },
  reset() { ctx.count.set(0); ctx.text.set(""); },

  onInput(e) {
    ctx.text.set(e.target.value);
  }
};

const unbind = compileOnBind(document.getElementById("app"), ctx);

// Later (e.g., after morph, route change, unmount):
// unbind();
```

### **What `compileOnBind` actually does (practical implications)**

* It **skips elements already marked** with `el._rnr_onbind_bound`. ✅ 

  * This prevents double-binding if you scan the same DOM again.
* It **removes the directive attributes** after binding. ✅ 

  * This is great for hydration: the DOM becomes “normal HTML” after activation.
* `r-bind="someKey"` binds **`textContent`** by default. ✅ 
* `r-on="someKey"` has a special behavior:

  * If `ctx[someKey]` is an **object**, it binds every `{ eventName: handler }` pair.
  * If it’s a **function**, it binds it as a **click** handler. ✅ 

---

# **5. Cleanup: `disposeOnBind(el)` and Why You Should Use It**

This module maintains a **per-element disposer registry** (WeakMap-backed). Every `ron()` and `rbind()` call pushes cleanup callbacks into that registry. ✅ 

### **Rules of thumb**

* If you bound an element with `ron()` and/or `rbind()`, call:

```js
import { disposeOnBind } from "./directives-on-bind.js";

disposeOnBind(el);
```

✅ **Confirmed:** It runs all disposers for that element (wrapped in try/catch) and clears the registry entry. 

* If you used `compileOnBind(...)`, call the returned `unbind()` to dispose every bound element it tracked. ✅ 

> Tip
> If you’re doing DOM morphing / SSR hydration / route-driven replacement, wiring cleanup into the same lifecycle that removes nodes is the difference between “fast forever” and “mysterious slowdowns”.

---

# **6. Optional: Tune Non-Blocking Behavior in One Line**

All DOM mutations and event attachment inside bindings are funneled through a **non-blocking micro-queue** (`scheduleBind`). ✅ 

That means most work is **not applied synchronously in the same call stack**.

### **Change scheduling mode**

```js
import { setNonBlockingMode } from "./directives-on-bind.js";

setNonBlockingMode("microtask"); // default
setNonBlockingMode("raf");       // good for UI smoothness
setNonBlockingMode("idle");      // uses requestIdleCallback if available, else falls back
```

✅ **Confirmed:** only `"raf"` or `"idle"` (when `requestIdleCallback` exists) are accepted; otherwise it falls back to `"microtask"`. 

---

# **7. Quick Start Gotchas (The Ones You’ll Actually Hit)**

## **7.1 DOM updates are scheduled**

`rbind()` does not necessarily update the DOM immediately; it schedules updates via `scheduleBind`. ✅ 

**Practical implication:** don’t rely on “bind then immediately read DOM” in the same tick.

## **7.2 Event listeners may not be attached until the queue flushes**

`ron()` schedules `attach(handler, enabled)` via `scheduleBind(...)`. ✅ 

**Practical implication:** avoid “bind then instantly dispatch event synchronously” patterns.

## **7.3 `rbind(el, "innerHTML", ...)` is possible**

Because the default branch prefers **properties if they exist**, binding `"innerHTML"` will set `el.innerHTML`. ✅ 

> Warning
> Binding `innerHTML` is an XSS footgun unless you sanitize. Prefer `textContent` (`key: "text"` / `"textContent"`) whenever possible.

## **7.4 Delegation is the default**

Unless you pass `{ delegate: false }`, `ron()` uses event delegation. ✅ 

This is great for performance and dynamic DOM, but it’s important to know when debugging (see Chapter 9 later).

---

# **8. Summary**

You now have working patterns for:

* Direct programmatic bindings: `ron()` + `rbind()`
* Legacy/hydration scanning: `compileOnBind(root, ctx)`
* Deterministic cleanup: `disposeOnBind(el)` / `unbind()`
* Scheduling control: `setNonBlockingMode(mode)`

In the next chapter, we’ll formalize **every exported API**, with signatures, options tables, side effects, and edge cases based strictly on source.

---

## **Reply: “Begin Chapter 5” to continue.**
