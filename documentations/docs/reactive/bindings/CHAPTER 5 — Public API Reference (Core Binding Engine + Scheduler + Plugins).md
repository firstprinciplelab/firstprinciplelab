# **RawNode Reactive — `bindings.js` Documentation**

## **CHAPTER 5 — Public API Reference (Core Binding Engine + Scheduler + Plugins)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What This Chapter Covers**

This chapter is the **authoritative API reference** for the “core engine” layer of `bindings.js`:

* The unified **`bind()`** router (including its **legacy overload**)
* The module-wide **non-blocking scheduler** (`setBindingScheduler()`, priorities/lanes)
* The module-local **plugin hooks** (`useBindingsPlugin()`)
* The module-local **binder registry** (`registerBinder()`)

> Note
> This chapter focuses on how bindings are **created, routed, scheduled, instrumented, and extended**.
> The individual “built-in binders” (`text()`, `attr()`, `prop()`, `classMap()`, etc.) are covered as APIs in the next chapter.

---

# **2. Export Index**

`bindings.js` exports a compact surface that splits into:

* **One entry point**: `bind()`
* **Built-in binding helpers**: `text()`, `attr()`, `prop()`, `classMap()`, `styleMap()`, `dataset()`, `aria()`
* **Extensibility & instrumentation**: `registerBinder()`, `useBindingsPlugin()`
* **Scheduling utilities**: `setBindingScheduler()`, `postMeasure()`

### **2.1 Full Export Table**

| Export                | Type     | Purpose                                                                | Stable?     |
| --------------------- | -------- | ---------------------------------------------------------------------- | ----------- |
| `bind`                | function | Unified binding router (and legacy Text-node overload)                 | ✅ Confirmed |
| `text`                | function | High-priority textContent binding                                      | ✅ Confirmed |
| `attr`                | function | Attribute binding with boolean/nullish removal + SVG namespace support | ✅ Confirmed |
| `prop`                | function | Property binding with “value-like” semantics and caret safety          | ✅ Confirmed |
| `classMap`            | function | Diffed + chunked class updates                                         | ✅ Confirmed |
| `styleMap`            | function | Style-map updates with per-property diffing                            | ✅ Confirmed |
| `dataset`             | function | Diffed dataset updates                                                 | ✅ Confirmed |
| `aria`                | function | ARIA map binding with boolean normalization                            | ✅ Confirmed |
| `registerBinder`      | function | Register a local binder override/extension                             | ✅ Confirmed |
| `setBindingScheduler` | function | Configure scheduler mode/budget/default priority                       | ✅ Confirmed |
| `useBindingsPlugin`   | function | Bindings-local plugin hook bus                                         | ✅ Confirmed |
| `postMeasure`         | function | Run a callback on the next animation frame                             | ✅ Confirmed |

> Tip
> If you’re building higher-level APIs (directives, router views, morph pipelines), the “control plane” exports are:
> `bind()`, `registerBinder()`, `setBindingScheduler()`, `useBindingsPlugin()`, `postMeasure()`.

---

# **3. Shared Types & Conventions**

Even though `bindings.js` is plain JS, it follows consistent “shapes” across all functions.

### **3.1 Source Values**

A binding “source” can be:

* A **value** (string/number/object/etc.)
* A **getter function**: `() => any`

Internally, all sources are normalized to a getter:

```js
const get = (typeof src === "function") ? src : () => src;
```

### **3.2 Disposers**

Every binding returns a **disposer**:

```ts
type Disposer = () => void;
```

Calling the disposer:

* Stops the reactive effect behind the binding
* Prevents future updates from being scheduled
* Does **not** automatically revert the DOM to a prior state (the last applied DOM state remains)

### **3.3 Binding Options**

Most binding APIs accept an optional `opts` object with scheduling controls.

#### **Binding Options Table**

| Option     | Type                          |        Default | Meaning                                        | Notes                                    |
| ---------- | ----------------------------- | -------------: | ---------------------------------------------- | ---------------------------------------- |
| `priority` | `'high' \| 'normal' \| 'low'` | module default | Chooses the scheduler “lane” used for DOM work | Higher lanes drain earlier in each slice |

✅ Confirmed: `priority` is used to select a lane (`high → normal → low`) for the DOM application step.

---

# **4. `bind()`**

`bind()` is the **router** of the bindings module: it interprets a key string and dispatches to the appropriate binder.

## **4.1 Signatures**

### **Overload A — Legacy (Text Node)**

```ts
bind(getter: () => any): Text
```

✅ Confirmed behavior:

* Creates a `Text` node via `document.createTextNode("")`
* Runs an effect that updates `node.nodeValue = String(getter())`

> Warning
> This overload is **browser-only** because it uses `document.createTextNode()` directly (no SSR guard).

---

### **Overload B — Unified Binding**

```ts
bind(
  el: Element,
  key: string,
  source: any | (() => any),
  opts?: { priority?: 'high' | 'normal' | 'low' }
): Disposer
```

---

## **4.2 Key Routing Rules (Exact Precedence)**

When you call `bind(el, key, source, opts)` the router resolves the binder in this order:

### **(1) Local binder registry (highest precedence)**

If you registered a binder via `registerBinder(matcher, fn)`, and the matcher matches `key`,
that binder wins **even over built-ins**.

✅ Confirmed: registry is checked first and is “last registered wins”.

---

### **(2) Shorthand keys**

| Key                        | Routed to                    |
| -------------------------- | ---------------------------- |
| `"text"` / `"textContent"` | `text(el, source, opts)`     |
| `"class"` / `"className"`  | `classMap(el, source, opts)` |
| `"style"`                  | `styleMap(el, source, opts)` |

---

### **(3) Namespaced keys**

| Key prefix            | Routed to                                            |
| --------------------- | ---------------------------------------------------- |
| `"attr:"`             | `attr(el, name, source, opts)`                       |
| `"prop:"`             | `prop(el, name, source, opts)`                       |
| `"dataset."`          | sets `el.dataset[name]`                              |
| `"aria."` / `"aria-"` | routed to `attr(el, computedAriaName, source, opts)` |

> Note
> The `"dataset."` and `"aria."` routes are handled inline inside `bind()` itself, not via the exported helper functions.

---

### **(4) Default fallback: property-first, then attribute**

If none of the above routes match, `bind()` attempts:

1. If `key in el`, it tries `el[key] = value`
2. If that throws, it falls back to setting/removing an attribute
3. If `key` is not in `el`, it sets/removes an attribute directly

✅ Confirmed attribute removal semantics:

* If `v == null` or `v === false` → remove attribute
* If `v === true` → set attribute with empty string (`""`)
* Otherwise → `setAttribute(key, String(v))`

---

## **4.3 Runtime & Side Effects**

### **What `bind()` does internally (conceptually)**

* Creates a reactive effect (`effect-shim.js`)
* Each time the source changes:

  * Reads the next value (`get()`)
  * Schedules a DOM write task into the scheduler lane (priority)
  * DOM writes are run time-sliced in the selected scheduling mode

✅ Confirmed: DOM writes are scheduled via a lanes-based queue and executed in non-blocking slices.

### **Disposal behavior**

Calling the returned disposer stops the reactive effect.

✅ Confirmed: disposer does **not** revert DOM state; it only stops future updates.

---

## **4.4 Examples**

### **Example 1 — Basic text binding**

```html
<div>
  <button id="inc">+</button>
  <span id="out"></span>
</div>

<script type="module">
  import { bind } from "./bindings.js";
  import { signal } from "./effect-shim.js";

  const count = signal(0);

  const out = document.querySelector("#out");
  const inc = document.querySelector("#inc");

  const off = bind(out, "text", () => `Count: ${count()}`);

  inc.addEventListener("click", () => count.set(v => v + 1));

  // Later:
  // off();
</script>
```

**What to expect**

* Clicking `+` updates only the text node content.
* Updates are scheduled non-blocking.

---

### **Example 2 — Attribute + dataset + default property fallback**

```html
<input id="name" />
<div id="card"></div>

<script type="module">
  import { bind } from "./bindings.js";
  import { signal } from "./effect-shim.js";

  const name = signal("Ada");

  const input = document.querySelector("#name");
  const card = document.querySelector("#card");

  // Default fallback: tries `value` property because it exists on <input>
  const offValue = bind(input, "value", () => name());

  // Explicit attribute binding
  const offTitle = bind(card, "attr:title", () => `User: ${name()}`);

  // dataset.* binding
  const offRole = bind(card, "dataset.role", () => "admin");

  // Drive updates
  input.addEventListener("input", () => name.set(input.value));
</script>
```

**Notes**

* `bind(input, "value", ...)` uses the default property-first fallback (unless overridden by a local binder).
* `dataset.role` will delete the dataset key if the source becomes `null`/`undefined`.

---

## **4.5 Edge Cases & Gotchas**

### **ARIA dot-keys are routed through `attr()`**

✅ Confirmed: `bind(el, "aria.hidden", src)` becomes `attr(el, "aria-hidden", src)`.

⚠️ Needs verification (behavioral correctness for your accessibility policy):
If your source returns `false`, `attr()` removes the attribute entirely.
If you need explicit `"false"` values (e.g. `aria-hidden="false"`), prefer the `aria()` map binder instead (documented as an API in the next chapter).

---

### **Bindings do not auto-dispose on DOM removal**

✅ Confirmed: `bindings.js` does not include MutationObserver-based auto cleanup.

If you remove or replace nodes yourself, you must call the disposer:

```js
const off = bind(el, "text", () => "Hello");
// ...later remove el...
off(); // prevent leaks / unnecessary work
```

---

# **5. `setBindingScheduler()`**

`setBindingScheduler()` configures the module-wide policy for how DOM write tasks are drained.

## **5.1 Signature**

```ts
setBindingScheduler(opts?: {
  mode?: 'microtask' | 'raf' | 'idle',
  sliceMs?: number,
  defaultPriority?: 'high' | 'normal' | 'low'
}): void
```

## **5.2 Options Table**

| Option            | Type                             |       Default | Meaning                                          | Notes                                   |    |
| ----------------- | -------------------------------- | ------------: | ------------------------------------------------ | --------------------------------------- | -- |
| `mode`            | `'microtask' \| 'raf' \| 'idle'` | `'microtask'` | How to schedule each drain slice                 | `'idle'` requires `requestIdleCallback` |    |
| `sliceMs`         | `number`                         |          `~7` | Time budget per slice                            | Coerced to integer via `                | 0` |
| `defaultPriority` | `'high' \| 'normal' \| 'low'`    |    `'normal'` | Default lane when `opts.priority` isn’t provided | Lane order: high → normal → low         |    |

✅ Confirmed: lanes are drained in order per slice: **high first**, then normal, then low, until the time budget is consumed.

---

## **5.3 How defaults are computed**

On module initialization, defaults are derived from the directives scheduler policy:

* `mode` defaults to the directives policy `mode` (or `"microtask"`)
* `sliceMs` defaults to directives `budgetMs` (or `7`)

✅ Confirmed: this is a **one-time initialization read**.

> Important
> If you later change directives scheduling policy, `bindings.js` will **not automatically update**.
> Call `setBindingScheduler()` explicitly to keep them aligned.

---

## **5.4 Examples**

### **Example 1 — Use RAF scheduling for “frame-coherent” updates**

```js
import { setBindingScheduler } from "./bindings.js";

setBindingScheduler({
  mode: "raf",
  sliceMs: 8,
  defaultPriority: "normal",
});
```

Use this when you want DOM writes to feel visually aligned to animation frames.

---

### **Example 2 — Idle scheduling for background churn**

```js
import { setBindingScheduler } from "./bindings.js";

setBindingScheduler({
  mode: "idle",      // only applies if requestIdleCallback exists
  sliceMs: 10,
  defaultPriority: "low",
});
```

Use this for dashboards or long lists where updates can yield to user interactions.

---

# **6. `postMeasure()`**

`postMeasure(fn)` schedules a callback on the next `requestAnimationFrame`.

## **6.1 Signature**

```ts
postMeasure(fn: () => void): void
```

✅ Confirmed:

* Uses `requestAnimationFrame` if available (falls back to `setTimeout`)
* Swallows errors thrown inside the callback

> Note
> `requestAnimationFrame` callbacks run **before paint** in the frame lifecycle.
> So `postMeasure()` is best understood as “after the next frame tick begins”, not “after paint”.

---

## **6.2 Example — Measure layout after reactive DOM writes**

```js
import { bind, postMeasure } from "./bindings.js";
import { signal } from "./effect-shim.js";

const w = signal(120);
const box = document.querySelector("#box");

bind(box, "style", () => ({ width: w() + "px" }));

document.querySelector("#grow").addEventListener("click", () => {
  w.set(v => v + 40);

  postMeasure(() => {
    // layout read
    const rect = box.getBoundingClientRect();
    console.log("Measured width:", rect.width);
  });
});
```

---

# **7. `useBindingsPlugin()`**

Bindings-local plugin hooks are designed for:

* Instrumentation (timings, logging, devtools overlays)
* Error visibility
* Observing “idle” transitions of the binding queue

## **7.1 Signature**

```ts
useBindingsPlugin(plugin: {
  onBindCreate?: (payload: { el: Element, key: string }) => void,
  onBindUpdate?: (payload: { el: Element, key: string, next: any, prev: any, durationMs: number }) => void,
  onBindError?: (err: any) => void,
  onIdle?: (payload: { ts: number }) => void
}): Disposer
```

✅ Confirmed:

* Plugins are stored in a local `Set`
* Each hook call is wrapped in try/catch (“never throw”)
* Returns a disposer that removes the plugin from the set

---

## **7.2 Hook timing (exact)**

### `onBindCreate`

Called immediately when a reactive binding is mounted (before any DOM update is applied).

Payload:

```js
{ el, key }
```

### `onBindUpdate`

Called after the DOM apply function completes for a scheduled update.

Payload includes:

* `next` and `prev`
* `durationMs`

✅ Confirmed nuance: `durationMs` is computed from a timestamp captured *before* reading the source and scheduling, and measured *after* DOM application.
That means it can include:

* time spent waiting in the scheduler queue
* plus DOM apply time

### `onIdle`

Called when all lanes are empty after a slice completes.

Payload:

```js
{ ts: Date.now() }
```

### `onBindError`

Called when a DOM apply throws.

✅ Confirmed: the hook currently receives **only the thrown error object**.

⚠️ Needs verification / implementation detail:
The call site attempts to pass `{ el, key }` as a second argument, but the internal plugin dispatcher only forwards the first payload argument—so **context is not currently delivered**.

---

## **7.3 Examples**

### **Example 1 — Console instrumentation plugin**

```js
import { useBindingsPlugin } from "./bindings.js";

const disposePlugin = useBindingsPlugin({
  onBindCreate({ el, key }) {
    console.log("[bind:create]", key, el);
  },
  onBindUpdate({ key, durationMs }) {
    console.log("[bind:update]", key, `~${durationMs.toFixed(2)}ms`);
  },
  onBindError(err) {
    console.warn("[bind:error]", err);
  },
  onIdle({ ts }) {
    // Great place to flush devtools overlays
    // console.log("[bind:idle]", ts);
  }
});

// Later:
// disposePlugin();
```

---

### **Example 2 — “Long update detector”**

```js
import { useBindingsPlugin } from "./bindings.js";

useBindingsPlugin({
  onBindUpdate({ key, durationMs }) {
    if (durationMs > 12) {
      console.warn(`[bind] slow update: ${key} took ~${durationMs.toFixed(1)}ms`);
    }
  }
});
```

This can help you detect:

* oversized class churn
* huge dataset maps
* expensive string formatting inside getters

---

# **8. `registerBinder()`**

`registerBinder()` is the extension mechanism of `bindings.js`.

It allows you to:

* Add new binding key formats (e.g. `"html"`, `"toggle"`, `"route-active"`)
* Override the default behavior for existing keys

## **8.1 Signature**

```ts
registerBinder(
  matcher: string | RegExp | ((key: string) => boolean),
  binderFn: (
    el: Element,
    key: string,
    get: () => any,
    opts: { priority?: 'high' | 'normal' | 'low' }
  ) => Disposer
): Disposer
```

✅ Confirmed:

* Registry is **module-local**
* Resolution is **last registered wins** (it scans from the end)
* Calling the returned disposer removes that binder registration

---

## **8.2 Example — Add an `"html"` binder (UNSAFE by design)**

> Warning
> This example intentionally uses `innerHTML`. Only do this with trusted content.

```js
import { registerBinder } from "./bindings.js";
import { effect } from "./effect-shim.js";

const disposeHtmlBinder = registerBinder("html", (el, _key, get) => {
  // Minimal custom binding: reactive innerHTML
  const stop = effect(() => {
    el.innerHTML = String(get() ?? "");
  });
  return () => { try { stop(); } catch {} };
});
```

Now you can:

```js
import { bind } from "./bindings.js";

bind(document.querySelector("#slot"), "html", () => "<b>Trusted</b>");
```

---

## **8.3 Example — Override `"class"` to be “replace-only”**

By default, `"class"` uses `classMap()` diffing (chunked).
If you want a brute-force replacement, override it:

```js
import { registerBinder } from "./bindings.js";
import { effect } from "./effect-shim.js";

registerBinder("class", (el, _key, get) => {
  const stop = effect(() => {
    el.className = String(get() ?? "");
  });
  return () => stop();
});
```

Because the registry is checked **before** built-ins, this replaces the default behavior.

---

# **9. Performance Notes for the Core Engine**

✅ Confirmed characteristics:

* Scheduling is **time-sliced** (`sliceMs` budget per drain slice)
* Work is lane ordered: **high → normal → low**
* Updates are enqueued as FIFO tasks per lane

Practical guidance:

* Put “user-visible” bindings (text/value) in **high**
* Put visual churn (class/style) in **low**
* Keep getters cheap: formatting inside getters happens on every dependency change

> Tip
> If you see “slow updates” in plugin instrumentation, it might be:
>
> * expensive getter computations
> * huge class diff sets
> * huge dataset maps

---

# **10. Security & Safety Notes for the Core Engine**

✅ Confirmed safe-by-default behavior:

* `text()` binds through `textContent`
* attribute binding uses `setAttribute` (no HTML parsing)

> Warning
> `bindings.js` does **not** provide a built-in HTML binder.
> If you add one via `registerBinder()`, you own the XSS story. Prefer trusted templates or explicit sanitization.

---

# **11. Chapter Summary**

In this chapter, you now have the full “control plane” of `bindings.js`:

* **`bind()`** routes keys → binders with strict precedence rules
* A module-wide **scheduler** keeps DOM updates non-blocking and lane-aware
* **Plugins** let you observe create/update/error/idle without risking runtime stability
* **Binder registry** enables custom key semantics and overrides (last registered wins)

---

Reply: **“Begin Chapter 6”** to continue.
