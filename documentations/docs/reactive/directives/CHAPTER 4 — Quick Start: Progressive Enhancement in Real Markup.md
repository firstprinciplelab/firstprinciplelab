# **RawNode Reactive — `resources/assets/js/reactive/libs/directives.js` Documentation**

## **CHAPTER 4 — Quick Start: Progressive Enhancement in Real Markup**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What You’ll Build in This Chapter**

By the end of this chapter, you’ll have a **fully working**, copy/paste-ready setup that:

* Enhances existing HTML (SSR or static) with **event directives**: `r-on:*`
* Adds **two-way binding** to inputs using `x-model`
* Uses RawNode Reactive **signals** (`signal()`) as the state source of truth
* Shows safe teardown patterns so you don’t leak effects or event listeners

> Note
> ✅ Confirmed (from the provided module source): `compile()` / `applyDirectivesTree()` currently scan **only**:
>
> * `r-on:*="methodName"` event wiring
> * `x-model="signalName"` two-way binding
>
> Other `r-*` directives (like `r-show`, `r-bind`, `r-if`, `r-for`, etc.) exist in this module as **imperative helpers** and as **registered directives**, but they are **not discovered by the current tree scanner**.

---

# **2. Minimal Working Example (Copy/Paste)**

This is the smallest useful integration:

* `x-model="name"` binds an `<input>` to a `signal`
* `r-on:click="greet"` binds a button click to a `ctx.greet()` method
* `rbind()` (imperative) is used to display the signal value live (because the scanner does not currently apply `r-bind`)

### **HTML**

```html
<div id="app">
  <label>
    Name:
    <input id="name" x-model="name" />
  </label>

  <button r-on:click="greet">Greet</button>

  <p>Live preview: <strong id="preview"></strong></p>
</div>

<script type="module">
  import { signal } from "./reactivity.js";
  import { compile, rbind } from "./directives.js";

  // 1) Create signals + methods in ctx
  const ctx = {
    name: signal("Ada"),
    greet(e) {
      // In r-on:* handlers, `this` is the ctx object
      alert(`Hello, ${this.name()}!`);
    }
  };

  // 2) Compile directives in the subtree (r-on:* and x-model)
  const root = document.getElementById("app");
  const unbind = compile(root, ctx);

  // 3) Bind DOM text to the signal (imperative helper)
  rbind(document.getElementById("preview"), "textContent", ctx.name);

  // Optional teardown:
  // unbind();
</script>
```

### **Expected Behavior**

* Typing in the input updates `ctx.name()` in real time.
* The preview `<strong>` updates immediately (via `rbind` + `effect()` internally).
* Clicking **Greet** shows the latest value.

---

# **3. Progressive Enhancement Pattern (SSR-Friendly HTML)**

RawNode’s directive layer shines when your HTML already exists (SSR, Blade-like templates, CMS-rendered HTML, etc.).

### **Server / template output (plain HTML)**

```html
<section id="profile">
  <input x-model="email" type="email" placeholder="you@example.com" />
  <button r-on:click="save">Save</button>

  <p>Status: <span id="status"></span></p>
</section>
```

### **Client enhancement (JS)**

```js
import { signal } from "./reactivity.js";
import { compile, rbind } from "./directives.js";

const ctx = {
  email: signal(""),
  status: signal("Idle"),
  async save() {
    this.status.set("Saving...");
    try {
      // fake request
      await new Promise(r => setTimeout(r, 600));
      this.status.set(`Saved: ${this.email()}`);
    } catch (e) {
      this.status.set("Save failed");
    }
  }
};

const root = document.getElementById("profile");
const unbind = compile(root, ctx);

// bind status output (imperative helper)
rbind(document.getElementById("status"), "textContent", ctx.status);

// Optional teardown:
// unbind();
```

> Tip
> This pattern lets you treat directives as **progressive enhancement**: HTML first, then attach behaviors.

---

# **4. `x-model` in Practice: What It Supports (and What It Doesn’t)**

The current `x-model` implementation in `applyDirectivesToElement()` supports:

### ✅ Supported input types

* Text-like inputs (`<input type="text">`, default `<input>`)
* `checkbox`
* `radio`
* `number` *(coerces to `Number(val)` in the input handler)*

### ✅ Two-way behavior

* **State → View** runs via a reactive `effect()`:

  * checkbox → `el.checked = !!sig()`
  * radio → `el.checked = (String(el.value) === String(sig()))`
  * default → `el.value = sig() ?? ""`

* **View → State** runs on `"input"` and `"change"`:

  * checkbox → boolean
  * number → coerces to `Number(val)`
  * default → string

### ⚠️ Not implemented in `x-model` (current scanner binding)

* `<select>` and `<textarea>` special handling (in the scanner binding)
* IME composition safety
* trim/lazy/debounce modifiers
* parsing hooks

Those capabilities exist in **`rmodel()`**, but **not** in `x-model` scanning.

---

## **4.1 Example: Checkbox + Text + Number**

```html
<div id="prefs">
  <label><input type="checkbox" x-model="subscribed" /> Subscribed</label>
  <input type="number" x-model="age" />
  <input x-model="nickname" />

  <pre id="debug"></pre>
</div>

<script type="module">
  import { signal, effect } from "./reactivity.js";
  import { compile } from "./directives.js";

  const ctx = {
    subscribed: signal(false),
    age: signal(18),
    nickname: signal("neo")
  };

  compile(document.getElementById("prefs"), ctx);

  const debug = document.getElementById("debug");
  effect(() => {
    debug.textContent = JSON.stringify({
      subscribed: ctx.subscribed(),
      age: ctx.age(),
      nickname: ctx.nickname()
    }, null, 2);
  });
</script>
```

> Note
> In this example, the live JSON preview is wired with `effect()` directly (not a directive), because the current scanner does not apply `r-bind`.

---

# **5. Cleanup & Teardown (How to Avoid Leaks)**

This module has **two cleanup paths**, and you should understand both.

---

## **5.1 Teardown Option A: `compile()` Returns an `unbind()` Function**

✅ Confirmed behavior:

```js
const unbind = compile(root, ctx);

// later...
unbind();
```

This unbind function runs all per-element cleanups created by:

* `r-on:*` event listeners
* `x-model` listeners (`input`, `change`)
* `x-model` reactive effect (`effect()` stop function)

---

## **5.2 Teardown Option B: Use `disposeNode(node)` for Deep Cleanup**

The module exports:

* `disposeNode(target)`

It attempts to:

1. If `target` is an **Element**, run DomX cleanup disposal via `$(target).dispose()`
2. Then run locally tracked disposers stored in a WeakMap

### Example

```js
import { disposeNode } from "./directives.js";

const root = document.getElementById("app");

// When you remove the subtree:
root.remove();

// If you remove nodes outside DomX’s removal helpers,
// you can manually force disposal:
disposeNode(root);
```

> Tip
> If your app uses **DomX** removal helpers (like `$(el).remove()`), directive disposers tracked via `trackDispose()` are designed to be compatible because elements use DomX’s cleanup bucket.

---

## **5.3 Known Footgun: Re-scanning Can Double-Bind**

✅ Confirmed from the provided code:

* `applyDirectivesTree()` checks `if (el._rnr_bound) continue;`
* But it **does not currently set** `el._rnr_bound = true`

### Practical impact

If you call:

```js
compile(root, ctx);
compile(root, ctx);
```

…you may attach duplicate listeners/effects to the same nodes.

> Warning
> Until `_rnr_bound` is actually set by the scanner, treat `compile()` as **“compile once per subtree instance”**.
> If you need re-compilation after morph/hydration, prefer compiling **only the new nodes**, or explicitly unbind first.

---

# **6. Quick Start Without the Scanner: Use the Imperative Primitives**

Even if you don’t use `compile()`, you can still use the module effectively with **imperative bindings**.

This is important because **many core directives exist as first-class functions**:

* `rshow(el, source)` — show/hide
* `rbind(el, key, source)` — bind attributes/props/text/class/style
* `ron(el, type, handler, opts)` — advanced event wiring (delegated by default)
* `rmodel(el, sig, opts)` — rich model binding (IME-safe, debounce, select-multiple, etc.)

## **6.1 Example: `rshow()` + `ron()`**

```html
<div id="panel">I can hide</div>
<button id="toggle">Toggle</button>

<script type="module">
  import { signal } from "./reactivity.js";
  import { rshow, ron } from "./directives.js";

  const open = signal(true);

  const panel = document.getElementById("panel");
  const btn = document.getElementById("toggle");

  rshow(panel, open);

  ron(btn, "click", () => open.set(v => !v));
</script>
```

---

## **6.2 Example: `rbind()` Escapes HTML by Default**

```html
<div id="msg"></div>

<script type="module">
  import { signal } from "./reactivity.js";
  import { rbind, htmlUnsafe } from "./directives.js";

  const content = signal("<b>Hello</b>");

  // SAFE: becomes text (escaped)
  rbind(document.getElementById("msg"), "innerHTML", content);

  // UNSAFE: explicitly opt in
  // rbind(document.getElementById("msg"), "innerHTML", () => htmlUnsafe(content()));
</script>
```

> Warning
> Only use `htmlUnsafe()` with content you fully control or sanitize. It is an explicit “escape hatch.”

---

# **7. Quick Debug Hook: Listen to Directive Lifecycle Events**

The directives module emits lifecycle events through DomX’s event bus:

* `directive:mount:start`
* `directive:mount:end`
* `directive:update:start`
* `directive:update:end`
* `directive:unmount:start`
* `directive:unmount:end`
* `directive:error`

If you import DomX’s event API (`on`) you can observe directive behavior.

```js
import { on } from "./domx.js";
import { compile } from "./directives.js";

on("directive:error", (meta) => {
  console.warn("Directive error:", meta);
});

// Then compile as usual:
compile(document.getElementById("app"), ctx);
```

> Note
> Some lifecycle events will only appear for directives that use the registry-driven pipeline (`applyDirectiveAttr()`), while the current tree scanner emits mount/unmount/error events for `r-on:*` and `x-model`.

---

# **8. Chapter Summary**

In this chapter you learned how to use `directives.js` today, as it exists in the provided source:

* ✅ `compile(root, ctx)` / `applyDirectivesTree()` for:

  * `r-on:*="methodName"`
  * `x-model="signalName"`
* ✅ Imperative helpers like `rbind()`, `rshow()`, `ron()`, `rmodel()` for everything else
* ✅ Teardown strategies:

  * `unbind()` returned by `compile()`
  * `disposeNode(node)` for deep cleanup

In the next chapter, we’ll move from “quick wins” into the module’s **directive registry layer** and **attribute parsing model**, because that’s the foundation for scalable directive systems.

---

Reply: **“Begin Chapter 5”** to continue.
