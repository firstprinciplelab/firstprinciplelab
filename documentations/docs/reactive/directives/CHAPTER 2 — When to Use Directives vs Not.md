# **RawNode Reactive — directives.js Documentation**

## **CHAPTER 2 — When to Use Directives vs Not**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What This Chapter Helps You Decide**

`directives.js` is a **DOM-first directive runtime**: it wires **attributes** (like `r-on:*`, `r-bind:*`, `r-model`, `r-for`, etc.) to **reactive state** (signals/effects) and to **cleanup**.

This chapter answers a practical question:

> **Should you use directives at all for this UI?**
> If yes: **which part of this module should you lean on** (legacy scan vs registry directives)?

---

# **2. The “Sweet Spot” for directives.js**

Use `directives.js` when you want **template/markup-driven behavior** with **fine‑grained reactivity** and **safe teardown**.

### ✅ Confirmed: What the module is optimized for (based strictly on the code)

1. **Declarative behavior in HTML / template output**

   * The module is built around parsing directive-like attributes and attaching lifecycle hooks.
   * It includes a directive registry (`registerDirective()` / `getDirective()` / `hasDirective()`).

2. **Signal/effect-driven UI updates**

   * Updates are scheduled using `effect()` from `reactivity.js`.
   * Disposers are tracked per-node (`trackDispose`) and can be torn down by `disposeNode()`.

3. **Non-blocking handling for large list updates**

   * The list directive (`r-for` / `rlist`) uses a cooperative chunked scheduler (`forEachArrayChunked`), designed to avoid long tasks by yielding between slices.

4. **Instrumentation hooks for devtools/plugins**

   * Every directive lifecycle phase can emit DomX bus events (`directive:mount:start`, `directive:update:end`, etc.) via `domxEmit`.

---

# **3. Quick Decision Matrix**

Use this table as your first filter:

| You want…                                                              | Use…                                                         | Why it’s a fit                                                                  |
| ---------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| Attribute-based wiring in markup (click handlers, model binding)       | `compile(root, ctx)` (legacy scan path)                      | ✅ Confirmed: it scans for `r-on:*` and `x-model` and binds them                 |
| A pluggable directive system (custom directives, modifiers, lifecycle) | Registry APIs: `registerDirective()`, `applyDirectiveAttr()` | ✅ Confirmed: directive registry + parser + mount/update/unmount lifecycle exist |
| Large keyed lists without freezing UI                                  | `rlist()` / `r-for` directive                                | ✅ Confirmed: uses cooperative chunking + LIS reordering                         |
| Minimal event listeners for many nodes                                 | `r-on` directive (`ron()`)                                   | ✅ Confirmed: default is **delegated** via a root listener                       |
| Safe-by-default text/HTML binding                                      | `r-bind` / `rbind()` + `htmlUnsafe()`                        | ✅ Confirmed: HTML is escaped unless explicitly marked unsafe                    |
| Pure JS imperative DOM manipulation                                    | `domx.js`                                                    | `directives.js` is attribute-driven; DomX is chainable imperative               |

---

# **4. When You *Should* Use directives.js**

## **4.1 Template-driven apps (server-rendered HTML + hydrate + enhance)**

If your DOM is produced by:

* server templates
* a template engine that outputs real DOM nodes
* SSR HTML that must be enhanced after load

…then directives are the right tool because they **attach behavior without re-rendering**.

> Note
> `directives.js` itself is DOM-based and expects real DOM nodes. It does not “virtualize” anything.

---

## **4.2 You want declarative event wiring (without frameworks)**

### ✅ Confirmed: `compile()` supports `r-on:*`

If you want:

```html
<button r-on:click="save">Save</button>
```

…and you want it to call `ctx.save`, directives are a match.

**Why it’s worth it:**

* predictable attachment
* explicit cleanup
* emits lifecycle events

---

## **4.3 You want two-way input binding with signal discipline**

### ✅ Confirmed: There are *two* model-binding paths in this file

* `x-model="name"` (legacy scan path)
* `r-model` directive (`rmodel()` + directive registration)

Both assume the bound value is **signal-shaped** (callable getter, with `.set()`).

This is ideal when you want:

* forms driven by signals
* minimal glue code
* safe cleanup on teardown

---

## **4.4 You need scalable list rendering (keyed + efficient reordering)**

If you’re rendering dozens → thousands of items and you care about responsiveness, `r-for` / `rlist()` is purpose-built for that:

* keyed identity map (`byKey`)
* minimal reordering via LIS
* chunked DOM insertion/moves to avoid blocking

> Tip
> If your UI has “big lists” and users scroll/drag/reorder, this module’s list implementation is one of the strongest reasons to use it.

---

## **4.5 You want event delegation + modifiers (outside/self/once/keys)**

If you have many clickable elements (menus, tables, lists), the delegated `r-on` implementation helps reduce per-node listeners.

It also supports modifiers like:

* `self`, `outside`
* key filters like `enter`, `esc`, `tab`, arrows
* behavioral modifiers like `prevent`, `stop`, `stopImmediate`

---

## **4.6 You want router-friendly links & prefetching (without breaking default navigation)**

If you’re building a SPA-like navigation layer with a router that provides:

* `router.navigate(href, { replace })`
* `router.prefetch(href)`

…then `r-link` / `r-prefetch` are a good fit.

They are intentionally **non-intrusive**:

* `r-link` ignores modifier keys (ctrl/cmd/shift/alt)
* respects `target != _self`
* only intercepts normal clicks

---

# **5. When You Should *Not* Use directives.js**

## **5.1 If you expect “expression evaluation” inside attributes**

### ✅ Confirmed limitation (important!)

When applying registry-driven directives (`applyDirectiveAttr()`), attribute values are resolved as:

* a **lookup into `ctx`** by key (supports dotted paths like `user.name`)
* OR a **literal coercion** (`"true"`, `"false"`, `"null"`, `"123"`, etc.)
* OR a **string constant** fallback

That means this **will not** behave like Vue/Alpine expression parsing:

```html
<!-- NOT supported as an expression evaluator -->
<div r-show="count > 3"></div>
```

Instead, you should do:

```js
import { computed } from "./reactivity.js";

const ctx = {
  count,
  showBig: computed(() => count() > 3),
};
```

```html
<div r-show="showBig"></div>
```

> Warning
> If you treat directive attribute strings as “inline JavaScript”, you’ll fight this system. It’s deliberately context-keyed.

---

## **5.2 If you are not operating on real DOM nodes**

This module calls browser DOM APIs directly (`document.createComment`, `addEventListener`, `IntersectionObserver`, etc.). It is not designed for:

* non-DOM runtimes
* server-only execution without a DOM shim

✅ Confirmed: It is **browser-first**.

---

## **5.3 If your UI is primarily imperative JS (not markup-first)**

If your mental model is:

* “I build DOM nodes in JS”
* “I bind signals directly in JS”
* “I don’t want attributes in markup”

Then `domx.js` is usually the better primitive.

Use directives when you want **HTML to declare behavior**.

---

## **5.4 If you plan to re-scan the same DOM repeatedly without cleanup**

### ✅ Confirmed gotcha

`applyDirectivesTree()` tries to prevent double-binding with:

```js
if (el._rnr_bound) continue;
```

…but in the provided code, the `_rnr_bound` flag is **never set**.

That means repeated calls can attach duplicates (event listeners + effects) unless you manage cleanup carefully.

> Warning
> Until `_rnr_bound` is actually set (or you track your own “compiled roots”), treat `compile()` / `applyDirectivesTree()` as “bind once per DOM lifetime.”

---

# **6. Anti-Patterns (What to Avoid)**

## **6.1 Anti-pattern: Putting mutable state on DOM nodes**

Avoid:

```js
el.state = signal(0);
```

Prefer:

```js
const state = signal(0);
const ctx = { state };
```

**Why:** directives expect `ctx` as the stable source of truth; cleanup is tracked on nodes, but state should live in JS.

---

## **6.2 Anti-pattern: Using unsafe HTML with untrusted input**

✅ Confirmed: `r-bind:html` escapes content unless you explicitly wrap it with `htmlUnsafe()`.

That is a safety feature—don’t bypass it casually.

```js
import { htmlUnsafe } from "./directives.js";

ctx.content = () => htmlUnsafe("<b>trusted html</b>");
```

> Warning
> `htmlUnsafe()` is an explicit XSS footgun if the string contains user-controlled content. Only use it with trusted HTML.

---

## **6.3 Anti-pattern: Using “handler names” that aren’t functions**

The legacy `r-on:*` binder expects:

```html
<button r-on:click="doThing"></button>
```

…and then:

```js
ctx.doThing = function (e) { ... };
```

If `ctx.doThing` is not a function, it emits an error event and logs a warning.

---

## **6.4 Anti-pattern: Binding non-writable values to model**

Both model paths (`x-model` and `r-model`) assume signal-like values with a `.set()`.

Bad:

```js
ctx.name = () => "Alice";
```

Good:

```js
ctx.name = signal("Alice");
```

---

# **7. Minimal “Use It” Example (Legacy Scan Path)**

This example uses only what `compile()` **definitely binds** in the provided module: `r-on:*` and `x-model`.

### **HTML**

```html
<div id="app">
  <input x-model="name" placeholder="Type your name">
  <button r-on:click="reset">Reset</button>
  <p>Hello: <span id="out"></span></p>
</div>
```

### **JavaScript**

```js
import { signal, effect } from "./reactivity.js";
import { compile } from "./directives.js";

const name = signal("");

// ctx: methods + signals
const ctx = {
  name,
  reset() { name.set(""); }
};

// Bind directives in subtree
const unbind = compile(document.getElementById("app"), ctx);

// Render output (outside directives, just to show reactivity)
effect(() => {
  document.getElementById("out").textContent = name();
});

// Later teardown (optional but recommended)
window.addEventListener("beforeunload", () => unbind());
```

**Expected behavior**

* typing updates the signal via `x-model`
* clicking reset sets the signal back to `""`
* `effect()` updates the `<span>` reactively

---

# **8. Summary**

`directives.js` is the right choice when you want:

* **HTML-driven behavior** (attributes define wiring)
* **signals/effects** as the reactive engine
* **predictable cleanup**
* **delegated events** for scale
* **chunked list rendering** to avoid UI freezes

Avoid it when you expect:

* expression parsing inside attributes
* server-only execution without a DOM
* repeated rescans without a binding guard/cleanup strategy

---

Reply: **“Begin Chapter 3”** to continue.
