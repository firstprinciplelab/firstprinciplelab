# **RawNode Reactive — html.js Documentation**

## **CHAPTER 4 — Quick Start**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **4. Quick Start**

This chapter gets you from **zero → mounted reactive UI** with the smallest possible surface area: `html`, `renderInto`, (optionally) `hydrate`, and the `h()` helper. 

---

## **4.1 Import patterns**

### **Option A — ESM imports (recommended)**

```js
import { html, h, renderInto, hydrate, htmlUnsafe } from "./html.js";
import { signal } from "./reactivity.js";
```

* `html.js` exports `html`, `h`, `renderInto`, `hydrate`, `htmlUnsafe`. 
* `reactivity.js` exports `signal(initial)` where the returned function is readable (`sig()`) and writable via `.set(nextOrUpdater)`. 

> **Path note:** adjust `"./html.js"` / `"./reactivity.js"` to match how you serve these files (e.g. via Vite, Laravel Mix, or static hosting).

### **Option B — Use the global `RawNodeReactiveHTML`**

`html.js` also exposes an optional browser global:

```js
const { html, h, renderInto, hydrate, htmlUnsafe } = globalThis.RawNodeReactiveHTML;
```

This global is set to include `{ html, h, renderInto, hydrate, htmlUnsafe }` when a global object exists. 

---

## **4.2 Minimal reactive counter (html + renderInto)**

This is the most direct “it works” example: a signal updates DOM **without** a virtual DOM.

### **4.2.1 Single-file HTML demo**

Save as `index.html` and serve it from a local dev server that can load ESM modules.

```html
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>RawNode Reactive — Quick Start</title>
  </head>
  <body>
    <div id="app"></div>

    <script type="module">
      import { html, renderInto } from "./html.js";
      import { signal } from "./reactivity.js";

      const count = signal(0);

      // Any function-valued interpolation becomes a live binding.
      // A signal is a function, so it works naturally here.
      const view = html`
        <div>
          <h1>Counter</h1>
          <p>Count: ${count}</p>
          <button>${() => `Click to increment (${count()})`}</button>
        </div>
      `;

      // Attach one DOM node (or fragment) into #app
      const mount = renderInto(document.getElementById("app"), view);

      // Wire the click manually (Quick Start version).
      // (Chapter 5+ covers directive/event binding patterns.)
      view.querySelector("button").addEventListener("click", () => {
        count.set((c) => c + 1);
      });

      // Later, if you want to tear it down:
      // mount.dispose();
    </script>
  </body>
</html>
```

**What this demonstrates:**

* `signal(0)` returns a function you can read with `count()` and update with `count.set(...)`. 
* Interpolating a **function** (including signals) creates a fine-grained DOM binding using `effect(...)` internally. 
* `renderInto(target, view)` clears the target by default, appends the node, and returns `{ dispose() }` which will call the view’s internal disposer if present. 

---

## **4.3 Context + directive attribute holes (html(ctx)`...`)**

`html` is overloaded:

* `html\`...`` → build with no explicit context/router
* `html(ctx)\`...``→ build with context and`ctx.router` automatically passed through 

This matters because `html.js` has a special fast-path for **directive attributes** (attributes whose names start with `r-`) when their values are interpolated.

### **4.3.1 “Real” counter button using `r-on:click=${...}`**

```js
import { html, renderInto } from "./html.js";
import { signal } from "./reactivity.js";

const count = signal(0);

const ctx = {
  count,

  // handler lives in ctx so directive wiring can find it
  inc() {
    count.set((c) => c + 1);
  },
};

const view = html(ctx)`
  <div>
    <button r-on:click=${ctx.inc}>
      Clicked ${count} times
    </button>
  </div>
`;

renderInto(document.getElementById("app"), view);
```

**Why this works:**

* The `r-on:click=${ctx.inc}` interpolation is recognized as a directive attribute hole, converted into a temporary internal ctx key, and applied via directive mounting (`applyDirectiveAttr(...)`). 
* The `${count}` interpolation works because a signal is a function; function-valued holes are bound with an `effect`.
* The `html(ctx)` form passes `ctx` and `(ctx && ctx.router) || null` down into the build. 

### **4.3.2 Important rule: don’t interpolate into normal attributes**

This works:

```js
html(ctx)`<button r-on:click=${ctx.inc}>OK</button>`;
```

But this is **not supported by design**:

```js
html`<div class="${() => "active"}">...</div>`;
```

Only `r-*` attributes get the “attribute hole” handling path; regular attributes do not. (Use `r-bind:*` patterns or `h()` for dynamic attributes instead.)

---

## **4.4 Using `h()` for “JS-first” UI**

If you’d rather not write HTML strings, `h(tag, props, ...children)` creates an element and supports:

* `on:click` / `on:input` style props
* `on: { click() {} }` object form
* `bind` and `bind:textContent` shortcuts
* reactive text children when a child is a function (including signals)

### **4.4.1 Counter button with `h()`**

```js
import { h, renderInto } from "./html.js";
import { signal } from "./reactivity.js";

const count = signal(0);

const button = h(
  "button",
  { "on:click": () => count.set((c) => c + 1) },
  () => `Clicked ${count()} times`
);

renderInto(document.getElementById("app"), button);
```

**What `h()` is doing for you:**

* It converts `on` / `on:*` into `r-on:*` attributes and stashes the real handler in `el.__h_ctx`. 
* For function children, it creates a text node and updates `textContent` inside an `effect`. 
* It compiles binders and directives on just that element (`compileOnBind`, `compileAll`, `compileRegistry`) in a batched flush. 

---

## **4.5 `renderInto` vs `hydrate`**

Use this as your immediate decision rule.

| Task                                                    | Use                                              | What it does                                                                             |
| ------------------------------------------------------- | ------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| Client-render fresh UI into a container                 | `renderInto(target, view)`                       | Clears container (unless `opts.append === true`), appends view, returns `{ dispose() }`  |
| Bind directives/binders onto *existing DOM* (SSR-style) | `hydrate(target, null, { ctx, router })`         | Runs compilers against `target` “in place” (does not create DOM)                         |
| Mount then immediately bind directives/binders          | `hydrate(target, view, { ctx, router, append })` | Calls `renderInto`, then compiles on `target`                                            |

---

## **4.6 Safe text by default, unsafe HTML when you ask for it**

### **4.6.1 Default: text is escaped**

When you interpolate primitives (strings/numbers/etc.), `html.js` escapes text before inserting it. 

### **4.6.2 Unsafe: explicit raw HTML injection via `htmlUnsafe(...)`**

```js
import { html, htmlUnsafe, renderInto } from "./html.js";

const view = html`
  <div>
    Safe: ${"<b>not bold</b>"}
    <hr />
    Unsafe: ${htmlUnsafe("<b>bold</b>")}
  </div>
`;

renderInto(document.getElementById("app"), view);
```

`htmlUnsafe(str)` returns an object shaped like `{ __html: String(str) }` which the renderer treats as raw HTML insertion. 

> Keep raw HTML for trusted content only. (Chapter 10 covers security posture and safe patterns.)

---

## **4.7 First-run checklist (common “why didn’t it work?” issues)**

1. **Nothing updates when a value changes**
   You probably interpolated a *plain value* (or a function that doesn’t read a reactive signal). For live updates, interpolate a **signal** or a **function that reads signals**.

2. **Dynamic `class="${...}"` broke your markup**
   Interpolating into normal attributes isn’t a supported path. Use `r-bind:*` or `h()` props for dynamic attributes.

3. **Unmounting doesn’t stop effects**
   Make sure you keep the object returned by `renderInto(...)` and call `dispose()`. Also: the returned view node carries a `.__rnr_dispose()` function that `renderInto` will register automatically.

---

Reply: **“Begin Chapter 5”** to continue.
