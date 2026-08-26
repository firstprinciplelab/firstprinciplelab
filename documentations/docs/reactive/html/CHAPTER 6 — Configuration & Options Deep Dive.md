# **RawNode Reactive HTML — `resources/assets/js/reactive/libs/html.js` Documentation**

## **CHAPTER 6 — Configuration & Options Deep Dive**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What “Configuration” Means in `html.js`**

`html.js` is intentionally *low-ceremony*: there’s no global “app config” object and no build-time compiler. Configuration is expressed through a few **runtime inputs**:

1. **Context (`ctx`)** passed to `html(ctx)\`...``and`hydrate({ ctx })`
2. **Router** passed implicitly via `ctx.router` or explicitly via `hydrate({ router })`
3. **Render/Hydrate options** (`append` flags)
4. **Cross-module scheduler policy** (opt-in tuning via directives policy)

These knobs control how your templates bind, how directive mounts receive values, how work is chunked to avoid long tasks, and how hydration compiles SSR markup in-place. 

> Note
> Configuration in `html.js` is almost entirely **runtime** and **composition-based**. You can use the same template function with multiple contexts, and you can hydrate an SSR tree without recreating DOM. 

---

# **2. Context (`ctx`) Deep Dive**

## **2.1 What `ctx` is**

`ctx` is a plain object that serves as:

* **Value lookup for directives** (e.g., `r-on:*`, `r-bind:*`, registry directives)
* **A place to carry router integration** (`ctx.router`)
* **A “scope” object** forwarded into directive compilers and binder scanners

When you call:

```js
const view = html(ctx)`<button r-on:click=${ctx.onClick}>Click</button>`;
```

`html.js` ultimately calls `build(strings, values, ctx, router)` where `router` is derived from `ctx.router` when using `html(ctx)`. 

### ✅ Confirmed behavior

* `html(ctx)` passes `ctx || {}` to the template builder.
* The router argument passed into internal compilation/mounting defaults to `(ctx && ctx.router) || null`. 

---

## **2.2 `ctx.router`: what it does (and what it doesn’t)**

### What it does

`router` is forwarded into directive compilation paths:

* `compileAll(root, ctx, router)`
* `compileRegistry(root, ctx, router)`
* Programmatic directive mounting receives `{ router }` via `applyDirectiveAttr(..., { router })` 

This enables directives that expect a `router` in their args (for example `r-link` / `r-prefetch`) to call `router.navigate(...)` / `router.prefetch(...)` if present. 

### What it does **not** do

* `html.js` does **not** validate router shape.
* `html.js` does **not** create or manage router state.
* `compileOnBind(...)` does not accept router—only `ctx`. Router-aware behavior must come through registry/advanced compilation paths. 

> Tip
> Treat `ctx.router` as “capability injection”. If your page doesn’t need routing, omit it—everything still works.

---

## **2.3 How attribute interpolations use `ctx` (the “local overlay” trick)**

A key ergonomic feature in `html.js` is **directive attribute interpolation**:

```js
html(ctx)`<button r-on:click=${() => alert("hi")}>Hi</button>`;
```

Instead of forcing you to write:

```html
<button r-on:click="onClick">...</button>
```

…and then store `onClick` in `ctx`, `html.js` mounts the directive **programmatically**.

### How it works (behavioral contract)

For each directive attribute hole:

1. A sentinel string like `__RNR_ATTR_0__` is injected into the attribute value while building the static markup plan. 

2. During `build(...)`, the element is located by searching for `[attrName="sentinel"]`. 

3. `html.js` creates a **shallow context overlay**:

   * `localCtx = Object.create(ctx || null)`
   * `localCtx["__rnr_val_0__"] = actualInterpolatedValue` 

4. It parses the directive descriptor from the attribute name and sets the expression to that temp key:

   * `parseAttrDescriptor(rec.name, key)` 

5. It mounts via `applyDirectiveAttr(el, desc, localCtx, { router })`. 

6. It removes the attribute so downstream compilation won’t double-bind it. 

### Why this matters for configuration

* You can pass **functions, signals, objects** directly in template interpolations without polluting `ctx`.
* `ctx` is still available as the prototype of the overlay, so dotted access and fallbacks can still see your original context. 

> Warning
> The overlay keys (`__rnr_val_${j}__`) are internal. Don’t rely on them existing or remaining stable across versions. They are an implementation detail. 

---

# **3. `renderInto()` Options**

## **3.1 Signature (for reference)**

```js
renderInto(target, view, opts = {})
```

* Throws if `target` is missing. 

---

## **3.2 Options table**

| Option   | Type      | Default | Meaning                                                         | Notes                                                            |
| -------- | --------- | ------: | --------------------------------------------------------------- | ---------------------------------------------------------------- |
| `append` | `boolean` | `false` | If `true`, **does not clear** `target` before inserting `view`. | When `false`, `renderInto` removes all existing children first.  |

### Default behavior

If you do nothing:

* `renderInto` **clears** the target’s existing DOM
* then appends `view` 

---

## **3.3 Recommended usage presets**

### **Preset: replace (default)**

Use when you treat `target` as a single “outlet”:

```js
import { html, renderInto } from "./html.js";

const app = document.querySelector("#app");
const view = html`<h1>Hello</h1>`;

renderInto(app, view); // clears #app first (default)
```

✅ Predictable and avoids stale UI.

### **Preset: append**

Use when building incremental UIs (logs, feeds, streaming lists):

```js
import { html, renderInto } from "./html.js";

const list = document.querySelector("#list");

renderInto(list, html`<li>Item A</li>`, { append: true });
renderInto(list, html`<li>Item B</li>`, { append: true });
```

---

## **3.4 Cleanup / teardown behavior**

If the rendered `view` is a node created by `html\`...``, it may include an internal disposer stored as `__rnr_dispose`. `renderInto`will call that disposer during`dispose()`. 

> Note
> `renderInto(...).dispose()` only disposes what it knows about (currently: the root node’s `__rnr_dispose` if present). It does not automatically dispose arbitrary nodes you appended yourself. 

---

# **4. `hydrate()` Options**

`hydrate()` is the “SSR handoff” entry point:

* It can mount a view (optional)
* Then compiles/binds directives **in place** on the target DOM tree without recreating it. 

## **4.1 Signature (for reference)**

```js
hydrate(target, view, opts = {})
```

* Throws if `target` is missing. 

---

## **4.2 Options table**

| Option   | Type      | Default | Meaning                                                                               | Notes                                                           |
| -------- | --------- | ------: | ------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `ctx`    | `object`  |    `{}` | Context used by directive compilers and binders.                                      | Forwarded to `compileAll`, `compileRegistry`, `compileOnBind`.  |
| `router` | `any`     |  `null` | Router capability object forwarded to router-aware directive compilers.               | Not used by `compileOnBind` (ctx-only).                         |
| `append` | `boolean` | `false` | Only applies if `view` is provided. If `false`, clears target before mounting `view`. | Passed through to `renderInto(target, view, { append })`.       |

---

## **4.3 Hydration flow (why this config matters)**

1. If `view` is provided, `hydrate()` mounts it using `renderInto()`. 
2. Then `hydrate()` calls, inside `deferEffects(...)`:

   * `compileAll(target, ctx, router)`
   * `compileRegistry(target, ctx, router)`
   * `compileOnBind(target, ctx)` 

This means:

* If your SSR HTML already exists inside `target`, you can call `hydrate(target, null, { ctx })` to bind it in place.
* If you want a “client fallback render + bind”, pass a `view` node as the second argument.

### Example: bind SSR markup without remounting

```js
import { hydrate } from "./html.js";
import { signal } from "./reactivity.js";

const count = signal(0);

hydrate(document.querySelector("#app"), null, {
  ctx: { count }
});
```

---

# **5. Scheduler & Work Chunking (Cross-Module Configuration)**

Even though `html.js` itself doesn’t expose a public `configure()` API, it participates in **framework-wide scheduling policy**.

## **5.1 Template hole binding chunking policy**

When binding many dynamic holes, `html.js` binds them in batches of `64` and yields between batches using `scheduleChunk(step)`. 

`scheduleChunk(fn)` chooses a yield strategy based on the directive scheduler policy:

* `raf` → `requestAnimationFrame(...)`
* `idle` → `requestIdleCallback(..., { timeout: 100 })`
* otherwise → microtask (`Promise.resolve().then(fn)`) 

This policy is read from `getDirectiveSchedulerPolicy()`, and falls back to `{ mode: "microtask", budgetMs: 7 }` if unavailable. 

> Note
> `html.js` currently uses **only** `policy.mode` for chunk scheduling. `budgetMs` is part of the policy object but isn’t consumed by `scheduleChunk` here. 

---

## **5.2 How to configure the policy (external dependency)**

The scheduler policy lives in `directives.js`:

* `setDirectiveSchedulerPolicy({ mode, budgetMs })`
* `getDirectiveSchedulerPolicy()` 

### Example: prioritize smoothness (rAF)

```js
import { setDirectiveSchedulerPolicy } from "./directives.js";

setDirectiveSchedulerPolicy({
  mode: "raf",     // 'microtask' | 'raf' | 'idle'
  budgetMs: 7      // used by directives chunking; read by html.js but not consumed here
});
```

### Example: background-friendly (idle)

```js
import { setDirectiveSchedulerPolicy } from "./directives.js";

setDirectiveSchedulerPolicy({
  mode: "idle",
  budgetMs: 7
});
```

> Tip
>
> * Use `raf` when you want UI work aligned with frames (less jank under load).
> * Use `idle` for “best effort” background work (large trees, heavy directive scans).
> * Use `microtask` for maximum throughput (fastest, but can produce long tasks if your updates are massive). 

---

## **5.3 Defer/batch flush behavior (`deferEffects`)**

Both `build(...)` and `hydrate(...)` wrap compilation in `deferEffects(() => { ... })`, which is a cross-module batching mechanism intended to reduce UI thrash and coalesce reactive scheduling waves. 

✅ Confirmed: `deferEffects` is always used for:

* initial compile passes after building a template
* hydration compilation passes on the target tree 

---

# **6. Configuration in `h()` (Element Factory Shortcuts)**

`h(tag, props, ...children)` is a minimal element factory that includes small “configuration-like” shortcuts in `props`:

* `on:click`, `on:input`, etc.
* `on: { click, input }` object form
* `bind` / `bind:textContent` / `bind:value`, etc.

These are translated into attributes like `r-on:click="__h_on_click"` and `r-bind:textContent="__h_bind_textContent"`, and the actual handler/binding values are stored in a tiny internal context object `el.__h_ctx`. 

After construction, `h()` compiles only that node (fast) using:

* `compileOnBind(el, el.__h_ctx || {})`
* `compileAll(el, el.__h_ctx || {})`
* `compileRegistry(el, el.__h_ctx || {})` 

> Note
> This is why `h()` doesn’t need an explicit `ctx` parameter: it creates its own mini-context per element and compiles immediately. 

---

# **7. Global Bridge Configuration (Script Tag / UMD-style usage)**

When a global object exists, `html.js` publishes a namespace:

```js
globalThis.RawNodeReactiveHTML = { html, h, renderInto, hydrate, htmlUnsafe }
```

This is idempotent (`|| { ... }`) and is meant for browser usage without ESM tooling. 

> Tip
> If you’re embedding RawNode Reactive widgets into legacy pages, the global bridge is your “install step”.

---

# **8. Edge Cases & Gotchas (Config-Related)**

## **8.1 `append` defaults differ between `renderInto` and `hydrate`**

* `renderInto`: `append` is `false` unless explicitly `true`. 
* `hydrate`: destructures `{ append = false }` but only uses it when `view` is provided. 

## **8.2 Router passed via `html(ctx)` vs `hydrate({ router })`**

* `html(ctx)` passes `(ctx && ctx.router) || null` into build. 
* `hydrate` takes `router` explicitly and passes it into compilation. 

If you want router behavior during hydration, don’t rely on `ctx.router` implicitly—provide `router` in `hydrate({ router })` for clarity.

## **8.3 Avoid mixing two “unsafe HTML” shapes**

`html.js` exports `htmlUnsafe(str) => { __html: string }` and treats that object specially inside dynamic holes. 

Other modules may define *different* “unsafe HTML” markers (e.g., directives layer uses a separate marker shape). Don’t assume they’re interchangeable.

---

# **9. Summary (Chapter 6)**

In `html.js`, configuration is small but powerful:

* Use **`ctx`** as your reactive + directive value scope.
* Inject routing via **`ctx.router`** (template build-time) and/or **`hydrate({ router })`** (compile-time).
* Control mount behavior with **`append`** in `renderInto` / `hydrate`.
* Tune chunking policy via the **directive scheduler policy** (`setDirectiveSchedulerPolicy`), which `html.js` reads for cooperative scheduling. 
* Use `h()` props shortcuts as a “micro-config” for one-off elements and tiny widgets. 

---

Reply: **“Begin Chapter 7”** to continue.
