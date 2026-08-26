# **RawNode Reactive View — resources/assets/js/reactive/renderer/view.js Documentation**

## **CHAPTER 14 — Conformance Suite, Invariants, and Maintenance Checklist**

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter is a **practical addendum**: a copy/paste **conformance test harness** plus a set of **non-negotiable invariants** you can rely on when maintaining or refactoring `resources/assets/js/reactive/renderer/view.js`. 

If you ever change the transpiler, evaluator, reconciler, or directive bindings, run these checks to catch regressions early.

---

# **1. What This Chapter Solves**

When a “single file bundle” contains:

* fine-grained reactivity (`createSignal`, `createEffect`, `createMemo`, `onCleanup`, `onMount`)
* templating (`view`, `html`)
* DOM diffing (`reconcile`)
* networking (`createClient`, `createSocket`)
* persistence (`createPersistedSignal`)
* plus SSR helpers (`renderToString`)

…it’s easy to accidentally break a behavior that only shows up under:

* SSR vs browser
* detached DOM nodes
* loops rendering large lists
* input bindings (`rn-model`)
* attribute holes (`:bind`) vs event bindings (`@click`)

This chapter gives you:

1. **✅ Confirmed invariants** (what the code guarantees today)
2. **A minimal browser conformance file** you can drop into any project
3. **A Node/SSR sanity harness** (no DOM required)
4. A maintenance checklist to keep the module stable

---

# **2. ✅ Confirmed Invariants**

Each statement below is directly reflected by the module’s implementation. 

---

## **2.1 Reactivity engine invariants**

### **Signals**

* `createSignal(initial)` returns `[read, write]`.
* `read()` tracks dependencies only when called inside a running effect.
* `write(next)` triggers subscribed effects only when `value !== nextValue`.
* `write(fn)` supports functional updates: `fn(prev)`.

### **Effects**

* `createEffect(fn)` runs immediately once.
* Before each re-run:

  1. runs user cleanups registered via `onCleanup()`
  2. unsubscribes from previous signal dependencies (internal dep cleanup)
  3. executes the effect again in a tracked context

> Warning: `createEffect()` **does not return a disposer** in this module. There is no built-in “stop effect” mechanism here. 

### **Memos**

* `createMemo(fn)` returns a getter.
* Memo updates only when `newValue !== cachedValue`.

### **Lifecycle**

* `onCleanup(fn)` only registers if called inside an executing effect; otherwise it warns.
* `onMount(fn)` schedules `setTimeout(fn, 0)` only when `window` exists (browser guard).

---

## **2.2 `view()` invariants**

### **SSR behavior**

* If `document` is undefined, `view(templateStr, context)` returns a **string** (transpiled output). 

### **Browser behavior**

* `view()` clones a `<template>`’s `.content` and calls `bind(root, context)` on it.
* It removes whitespace-only text nodes directly under the fragment root.
* It returns:

  * a single DOM Node if exactly one root child exists
  * otherwise a `DocumentFragment` (the `template.content` clone)

### **Interpolation (`{{ expr }}`)**

* Converts to `<rn-text data-expr="...">` then binds an effect that:

  * evaluates the expression
  * unwraps signals/functions by calling them (one level)
  * inserts:

    * a **TextNode** for primitives
    * or swaps in a **Node** if the expression returns a DOM Node

### **`@if`**

* `<template rn-if="cond">` becomes a removable conditional region driven by an effect.
* When `cond` becomes truthy, the template content is cloned, bound, and inserted.
* When falsy, the inserted element is removed.

### **`@foreach`**

* `<template rn-foreach="list" rn-as="itemName">` becomes a list region driven by an effect.
* It always coerces the list to an array (`[]` if not an array).
* It aliases locals in **both forms**: `$user` and `user` (if itemName is `$user` or `user`).

> Warning: The foreach implementation calls `reconcile(listContainer, newNodes, { childrenOnly: true })`, but `reconcile()` in this bundle does **not** implement a `childrenOnly` option check. Expect it to treat the third argument as unused config unless your build has a patched reconcile elsewhere. 

---

## **2.3 Binding/directive invariants (`bind()`)**

### **`rn-model="expr"`**

* Expects `expr` to evaluate to a **callable** function that supports:

  * read: `signal()`
  * write: `signal(newVal)`
* Updates DOM → state via `input` or `change` events.
* Updates state → DOM via an effect.

### **`rn-show="expr"`**

* Toggles `node.style.display` between `''` and `'none'`.

### **`rn-html="expr"`**

* Writes directly to `node.innerHTML` (unsafe by nature).

> Warning: `rn-html` does not sanitize HTML. Treat it as trusted-only. 

### **`@event="handlerExpr"`**

* Uses `new Function(...keys, "$event", ...)` and executes with `$event`.

### **`:attr="expr"`**

* Sets `node.value` / `node.checked` as properties.
* Otherwise sets attributes via `setAttribute`.

---

## **2.4 `html`` ` invariants**

### **SSR**

* If `document` is undefined, `html`` ` returns a **string**.
* It attempts to prevent inline event-handler injection by detecting `onX="` suffix patterns and blanking those interpolations. 

### **Client**

* Uses a cached template plan keyed by `TemplateStringsArray`.
* Distinguishes attribute holes vs node/text holes:

  * attribute holes get `__RN_ATTR_i__` sentinels and are bound via `bindAttribute`
  * node/text holes get `<template data-rn-marker="i"></template>` anchors and are bound via `bindNode`

---

## **2.5 Reconciler invariants (`reconcile()`)**

* Accepts either:

  * DOM Node target, or
  * HTML string target (converted via `<template>` parsing)
* Defaults to a key function using:

  * `wire:key`, `data-key`, or `id`
* Morpho algorithm:

  * syncs attributes, selected properties (`onclick`, `oninput`, etc.), and styles
  * handles keyed moves
  * inserts clones when needed

> Warning: cloning (`cloneNode(true)`) does not preserve `addEventListener` bindings. The reconciler attempts to sync certain event **properties** (`onclick`, etc.), but it cannot magically copy listener registrations. 

---

# **3. Browser Conformance Suite**

This file is designed to be **copy/paste runnable**. It assumes your built module exports the functions at the bottom of `renderer/view.js`. 

Save as: `view.conformance.html`

```html
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>RawNode Reactive View — Conformance</title>
    <style>
      body { font-family: system-ui, sans-serif; padding: 16px; }
      pre { background: #111; color: #eee; padding: 12px; overflow: auto; }
      .ok { color: #0a0; }
      .bad { color: #c00; }
    </style>
  </head>
  <body>
    <h1>RawNode Reactive View — Conformance</h1>
    <div id="mount"></div>
    <pre id="log"></pre>

    <script type="module">
      // Adjust import path to your build output:
      import {
        createSignal, createEffect, createMemo, onCleanup, onMount,
        reconcile, view, html
      } from "./view.js";

      const $log = document.querySelector("#log");
      const log = (ok, msg) => {
        const line = document.createElement("div");
        line.className = ok ? "ok" : "bad";
        line.textContent = (ok ? "✔ " : "✘ ") + msg;
        $log.appendChild(line);
        if (!ok) console.error(msg);
      };

      const assert = (cond, msg) => log(!!cond, msg);

      // ─────────────────────────────────────────────────────────────
      // 1) Signals/effects basics
      // ─────────────────────────────────────────────────────────────
      {
        const [count, setCount] = createSignal(0);
        let runs = 0;

        createEffect(() => {
          runs++;
          count();
        });

        setCount(1);
        setCount(1); // no change -> should not re-run
        setCount(v => v + 1);

        assert(runs === 3, "createEffect runs initially + on changes only (expected 3 runs)");
      }

      // ─────────────────────────────────────────────────────────────
      // 2) onCleanup runs before re-run
      // ─────────────────────────────────────────────────────────────
      {
        const [v, setV] = createSignal(0);
        const events = [];

        createEffect(() => {
          onCleanup(() => events.push("cleanup"));
          events.push("run:" + v());
        });

        setV(1);
        setV(2);

        // Pattern: run:0, cleanup, run:1, cleanup, run:2
        assert(
          events.join("|") === "run:0|cleanup|run:1|cleanup|run:2",
          "onCleanup executes before the next effect run"
        );
      }

      // ─────────────────────────────────────────────────────────────
      // 3) createMemo only updates when value changes
      // ─────────────────────────────────────────────────────────────
      {
        const [a, setA] = createSignal(1);
        let compute = 0;

        const doubled = createMemo(() => {
          compute++;
          return a() * 2;
        });

        // read once
        doubled();
        // set to same value -> memo effect recomputes, but memo only writes when changed
        setA(1);
        doubled();

        assert(compute >= 1, "memo computed at least once");
        assert(doubled() === 2, "memo returns derived value");
      }

      // ─────────────────────────────────────────────────────────────
      // 4) view() interpolation updates TextNode
      // ─────────────────────────────────────────────────────────────
      {
        const [name, setName] = createSignal("Ada");

        const node = view(`<p>Hello, {{ name }}</p>`, { name });
        document.querySelector("#mount").appendChild(node);

        const p = node.nodeType === 1 ? node : node.firstChild;
        assert(p.textContent.includes("Ada"), "view() renders initial interpolation");

        setName("Linus");
        // effect is sync; DOM should update immediately
        assert(p.textContent.includes("Linus"), "view() interpolation updates reactively");
      }

      // ─────────────────────────────────────────────────────────────
      // 5) view() @if toggles DOM
      // ─────────────────────────────────────────────────────────────
      {
        const [open, setOpen] = createSignal(false);

        const node = view(`
          <div>
            @if (open)
              <span id="flag">OPEN</span>
            @endif
          </div>
        `, { open });

        document.querySelector("#mount").appendChild(node);

        assert(!node.querySelector("#flag"), "@if initially false: element absent");

        setOpen(true);
        assert(!!node.querySelector("#flag"), "@if true: element inserted");

        setOpen(false);
        assert(!node.querySelector("#flag"), "@if false again: element removed");
      }

      // ─────────────────────────────────────────────────────────────
      // 6) rn-show toggles display
      // ─────────────────────────────────────────────────────────────
      {
        const [vis, setVis] = createSignal(true);

        const node = view(`<div rn-show="vis">Shown</div>`, { vis });
        document.querySelector("#mount").appendChild(node);

        assert(node.style.display === "", "rn-show true => display ''");

        setVis(false);
        assert(node.style.display === "none", "rn-show false => display none");
      }

      // ─────────────────────────────────────────────────────────────
      // 7) html`` binds node holes (reactive function values)
      // ─────────────────────────────────────────────────────────────
      {
        const [n, setN] = createSignal(0);
        const node = html`<p>Count: ${() => n()}</p>`;
        document.querySelector("#mount").appendChild(node);

        assert(node.textContent.includes("0"), "html`` inserts initial value");
        setN(2);
        assert(node.textContent.includes("2"), "html`` updates reactively");
      }

      // ─────────────────────────────────────────────────────────────
      // 8) reconcile() updates attributes and text
      // ─────────────────────────────────────────────────────────────
      {
        const from = document.createElement("div");
        from.innerHTML = `<p id="x">A</p>`;
        document.querySelector("#mount").appendChild(from);

        const to = `<div><p id="x">B</p></div>`;
        const out = reconcile(from, to);

        assert(out.querySelector("#x").textContent === "B", "reconcile morphs text content");
      }

      // ─────────────────────────────────────────────────────────────
      // 9) onMount (browser only)
      // ─────────────────────────────────────────────────────────────
      {
        let mounted = false;
        onMount(() => { mounted = true; });
        setTimeout(() => {
          assert(mounted === true, "onMount schedules callback in browser");
        }, 0);
      }
    </script>
  </body>
</html>
```

> Tip: Keep this file in your repo under `tests/manual/` and run it after refactors. It catches most “it renders but doesn’t update” regressions immediately.

---

# **4. Node / SSR Sanity Harness**

This harness verifies **SSR-safe paths** without a DOM:

* `view()` returns a transpiled string
* `html`` ` returns a string
* `renderToString()` returns a string and fails gracefully

Save as: `view.ssr.sanity.mjs`

```js
import {
  view,
  html,
  renderToString,
  createSignal
} from "./view.js";

// In Node, document is typically undefined.
// (If you run in an environment with a DOM shim, results differ.)
console.log("typeof document:", typeof document);

// 1) view() should return a string when document is undefined.
const s1 = view("<p>Hello {{ name }}</p>", { name: "SSR" });
console.log("view() SSR output:", s1);

// 2) html`` should return string when document is undefined.
const [count, setCount] = createSignal(1);
const s2 = html`<p>Count: ${() => count()}</p>`;
console.log("html`` SSR output:", s2);

// 3) renderToString() runs functions and returns strings.
const s3 = renderToString(() => "<div>SSR OK</div>");
console.log("renderToString():", s3);

// 4) renderToString() fail-gracefully
const s4 = renderToString(() => { throw new Error("boom"); });
console.log("renderToString() error path returns:", JSON.stringify(s4));
```

> Note: This module also includes HTTP and WebSocket clients, but those paths typically depend on browser globals (`fetch`, `localStorage`, `WebSocket`). Keep SSR tests focused on the explicit SSR-guarded APIs (`view`, `html`, `renderToString`, `createPersistedSignal`). 

---

# **5. Maintenance Checklist**

Use this as a PR checklist when touching `renderer/view.js`. 

---

## **5.1 Template transpiler changes**

When editing `transpile()`:

* [ ] `{{ expr }}` continues to escape double quotes for `data-expr="..."` (it currently replaces `"` with `&quot;`)
* [ ] `@if (...)` still produces `<template rn-if="...">` and closes with `</template>`
* [ ] `@foreach (list as item)` still produces both `rn-foreach` and `rn-as`

**Regression risks:**

* broken quoting can cause invalid HTML → bind walk fails silently
* mismatched template tags can corrupt DOM structure

---

## **5.2 Expression evaluation changes**

When editing `evaluate()` / `buildEvalArgs()`:

* [ ] Both alias directions still work:

  * context key `user` implies `$user`
  * context key `$user` implies `user`
* [ ] Invalid identifiers are still excluded (only JS identifier keys allowed)
* [ ] Errors still return `""` (string) and do not throw

> Warning: evaluation uses `new Function(...)`. Any changes here are security-sensitive (see below). 

---

## **5.3 Directive binding changes**

When editing `bind()`:

* [ ] `rn-model` still supports checkbox/radio vs text-like input differences
* [ ] `rn-show` and `rn-html` still unwrap functions by calling them
* [ ] `@event` still passes `$event`
* [ ] `:bind` still maps `value/checked` to properties

**Regression risks:**

* breaking `rn-model` can lead to “input stuck” behavior
* breaking unwrapping yields function source printed into DOM

---

## **5.4 Reconciler changes**

When editing `reconcile()` / `morphAttrs()`:

* [ ] Key strategy still includes `wire:key` and `data-key`
* [ ] `wire:ignore` is still honored (skip morph)
* [ ] Text node handling still correctly swaps nodes when types differ

**Regression risks:**

* keyed moves failing causes list reorder flicker
* event-property sync (`onclick`, etc.) can silently break if removed

---

# **6. Security / Safety Audit Notes**

These are **not theoretical**—they follow directly from the code’s execution model. 

---

## **6.1 `evaluate()` and `@event` are code execution**

Both:

* `evaluate(expr, ctx)`
* event handlers from `@click="..."`

compile user-supplied strings with `new Function(...)`.

> Warning: Do **not** feed untrusted strings into `view()` templates or directive attributes unless you have a trusted compilation pipeline. This is effectively code execution.

---

## **6.2 `rn-html` writes raw HTML**

`rn-html` assigns directly to `innerHTML`.

> Warning: Only bind trusted HTML, or sanitize before returning the string.

---

# **7. Summary**

* You now have:

  * a **browser conformance suite**
  * an **SSR sanity harness**
  * a set of **confirmed invariants** and a **maintenance checklist**
* Run the harness whenever you:

  * modify template parsing
  * change directive binding logic
  * alter reactivity semantics
  * optimize reconciler code

---

Reply: **“Begin Chapter 15”** to continue.
