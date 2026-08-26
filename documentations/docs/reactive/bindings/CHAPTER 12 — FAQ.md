# **RawNode Reactive — bindings.js Documentation**

## **CHAPTER 12 — FAQ**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. FAQ — Frequently Asked Questions**

This chapter answers the questions that come up most often when adopting **RawNode Reactive Bindings** (`resources/assets/js/reactive/libs/bindings.js`) in real apps—especially alongside **`directives.js`** and **`effect-shim.js`**.

> Note
> Answers below are **code-truth**: they describe what the module **actually does today**, including edge cases and a couple of “looks intended but currently unreachable” branches.

---

# **2. Binding Basics**

### **Q1 — What’s the difference between `bind()` and the shorthands (`text`, `attr`, `prop`, `classMap`, `styleMap`, `dataset`, `aria`)?**

`bind()` is the **router**. It chooses the correct binder based on the `key` you pass:

* `key === "text"` or `"textContent"` → `text()`
* `key === "class"` or `"className"` → `classMap()`
* `key === "style"` → `styleMap()`
* `key.startsWith("attr:")` → `attr()` (name after `attr:`)
* `key.startsWith("prop:")` → `prop()` (name after `prop:`)
* `key.startsWith("dataset.")` → direct dataset write (`el.dataset[k]`)
* `key.startsWith("aria.")` or `key.startsWith("aria-")` → ARIA attribute binding via `attr()`
* otherwise → “smart default”: **property if it exists**, else attribute

Use shorthands when you want:

* clearer intent,
* a stable key name in plugin hooks,
* built-in priority defaults (notably: `text()` defaults to `priority: "high"`, class/style default to `"low"`).

**Example (equivalent):**

```js
import { bind, text } from "./bindings.js";

const stop1 = bind(el, "text", () => "Hello");
const stop2 = text(el, () => "Hello");
```

---

### **Q2 — What can I pass as `source`? Do I have to pass a signal?**

You can pass either:

* a **function** (getter) → used as-is
* a **value** (constant) → wrapped into a getter `() => value`

Because RawNode signals are callable functions, **signals work perfectly** as `source`:

```js
import { signal } from "./effect-shim.js";
import { bind } from "./bindings.js";

const name = signal("Ada");

// Signal is a function, so it’s treated as a getter
const stop = bind(document.querySelector("#name"), "text", name);
```

If you pass a **plain object** or **array**, it becomes a constant getter returning the same reference. That means the binding will only rerun if some other tracked dependency triggers it.

> Tip
> For `classMap/styleMap/dataset/aria`, prefer passing a getter that returns a **fresh object** (or at least depends on signals), so changes get tracked.

---

### **Q3 — How do I stop a binding? Do bindings auto-clean when the node is removed?**

Every modern binding form returns a **disposer function**:

```js
const stop = bind(el, "text", () => state.title());
stop(); // stops the reactive effect
```

✅ Confirmed: **Bindings do not auto-dispose** simply because an element is removed from the DOM.

* `mountReactive()` checks `isElement(el)` before applying, but **removed elements are still elements**, so updates can still happen off-DOM.
* If you want lifecycle-based cleanup, integrate with your app’s cleanup mechanism (e.g., the directives cleanup bucket / DomX cleanup / route unmount, etc.), and call the disposer.

> Warning
> If you create many bindings for transient nodes (lists, route transitions, morphing), always wire disposers into your cleanup lifecycle to prevent stale effects.

---

### **Q4 — What is the “legacy” `bind(fn)` overload and when should I use it?**

If you call `bind()` with **exactly one argument** and it’s a **function**, you get the legacy behavior:

```js
const node = bind(() => count());
someParent.appendChild(node);
```

That returns a **Text node** (`document.createTextNode("")`) whose `.nodeValue` is updated inside an effect.

✅ Confirmed:

* This overload is **browser-only** (it directly uses `document`).
* It updates immediately in the effect (it does **not** go through the time-sliced DOM scheduler).

Use it for tiny “build-free” patterns where you literally want a text node, not element mutation.

---

# **3. Scheduling & Responsiveness**

### **Q5 — When do updates actually hit the DOM? Immediately or later?**

Most bindings schedule DOM writes through a **cooperative scheduler**:

* Work is queued into lanes: **high → normal → low**
* Each tick drains work for a time budget (`sliceMs`, default ~7ms)
* Scheduling mode is one of:

  * `"microtask"` (default)
  * `"raf"`
  * `"idle"` (only if `requestIdleCallback` exists)

So updates are **non-blocking**, and heavy work (especially class churn) is chunked.

✅ Confirmed: `text()` uses `priority: "high"` by default, so text updates are processed earlier than class/style work.

---

### **Q6 — How do I change scheduler mode or budget?**

Use:

```js
import { setBindingScheduler } from "./bindings.js";

setBindingScheduler({
  mode: "raf",          // "microtask" | "raf" | "idle" (idle requires requestIdleCallback)
  sliceMs: 10,          // time budget per slice (must be > 0)
  defaultPriority: "normal" // "high" | "normal" | "low"
});
```

✅ Confirmed:

* `"idle"` is only accepted if `requestIdleCallback` exists in the environment.
* `sliceMs` is coerced to an integer (`| 0`).

---

### **Q7 — Why does bindings.js “mirror” the directives scheduler policy?**

On module init, bindings.js calls `getDirectiveSchedulerPolicy()` and uses it to seed:

* `mode` (directive policy `mode`)
* `sliceMs` (directive policy `budgetMs`)
* default priority `"normal"`

That means:

* if your directives layer is configured to use RAF/idle + budget, bindings will **start aligned** with it
* you can still override later using `setBindingScheduler()`

✅ Confirmed: this mirroring happens only at initialization time; after that, calling `setBindingScheduler()` changes bindings’ local scheduler.

---

### **Q8 — What is `postMeasure(fn)` and how is it different from scheduler ticks?**

`postMeasure(fn)` simply runs `fn` on the **next `requestAnimationFrame`**, with a safe fallback.

```js
import { postMeasure } from "./bindings.js";

postMeasure(() => {
  // e.g. read layout after the browser had a chance to paint
  const rect = el.getBoundingClientRect();
  console.log(rect.width);
});
```

Use it for “read layout after writes” flows (animation measurement, scroll restore, etc.).

---

# **4. DOM Semantics & Edge Cases**

### **Q9 — How does `bind()` decide between setting a property vs an attribute?**

Default binding behavior:

1. If `key in el`:

   * try `el[key] = value`
   * if that throws, fall back to attribute semantics
2. If property does not exist:

   * use attribute semantics

Attribute semantics:

* if `value == null` or `value === false` → remove attribute
* else set attribute to:

  * `""` if `value === true`
  * otherwise `String(value)`

This is why `bind(el, "disabled", true)` typically works even without `prop:` or `attr:` prefixes.

---

### **Q10 — What are the boolean rules for `attr()` and `prop()`?**

**`attr(el, name, src)`**

* `null | undefined | false` → remove
* `true` → sets `""` **except ARIA**, because ARIA expects `"true"`/`"false"`

**`prop(el, "checked" | "disabled", src)`**

* coerces to boolean, sets both:

  * the DOM property (`el.checked = true/false`)
  * and the attribute (`checked=""` when true, removed when false)

This keeps “value-like” semantics stable with server-rendered markup and DOM diff/morph systems.

---

### **Q11 — Does `prop(el, "value", ...)` preserve caret position in inputs?**

Yes—**for text-like inputs and textareas**.

✅ Confirmed:

* For `<input>` (except checkbox/radio/file) and `<textarea>`, `prop(..., "value")` uses a “safe setter” that:

  * captures selection if the element is focused
  * sets `.value`
  * restores the selection range

This reduces cursor jumps while users type.

> Note
> This is a best-effort approach—selection APIs can throw in edge browser cases, and those errors are swallowed by design.

---

### **Q12 — Does `prop("value")` support `<select multiple>` receiving an array of values?**

⚠️ Needs verification (but strongly implied by code flow): there is an attempt to support it, but **the current branch is unreachable** due to an earlier `return`.

What happens today (based on current control flow):

* `name === "value"` is handled early and returns after setting `node.value` (or safe input setter).
* The later block:

```js
if (name === "value" && node instanceof HTMLSelectElement && node.multiple === true && Array.isArray(v)) { ... }
```

is placed **after** that return, so it never runs.

**Practical workaround (today): register a custom binder for multi-select value arrays**

```js
import { registerBinder } from "./bindings.js";

const dispose = registerBinder("prop:value", (el, key, get, opts) => {
  // You can inspect el.tagName / el.multiple, then handle arrays
  // and fall back to default prop binding otherwise.
});
```

---

### **Q13 — How do I bind `dataset` values?**

You have three options:

1. Use `dataset(el, mapOrGetter)` for multi-key mapping:

```js
import { dataset } from "./bindings.js";

dataset(el, () => ({
  userId: user.id(),
  role: user.role(),
}));
```

2. Use `bind(el, "dataset.someKey", src)` for single keys:

```js
bind(el, "dataset.userId", () => user.id());
```

Semantics:

* `null | undefined` deletes the dataset key
* otherwise it stores `String(value)`

---

### **Q14 — What’s the best way to bind ARIA attributes?**

For multi-ARIA binding, use `aria()`:

```js
import { aria } from "./bindings.js";

aria(button, () => ({
  expanded: isOpen(),       // boolean → "true"/"false"
  controls: "menu-panel",   // string
  label: title(),           // string
}));
```

For single ARIA keys, you can also do:

* `bind(el, "aria.expanded", src)` (converted to `aria-expanded`)
* `bind(el, "aria-expanded", src)` (passed through)

---

# **5. Extensibility & Instrumentation**

### **Q15 — How do I add my own binding keys (custom binders)?**

Use `registerBinder(matcher, binderFn)`.

* `matcher` can be:

  * string (exact match)
  * RegExp
  * `(key) => boolean`

* `binderFn` signature:

  * `(el, key, get, opts) => disposer`

✅ Confirmed: **last registered wins** (reverse scan).

**Example: `html` binding that safely sets textContent, unless explicitly unsafe**

```js
import { registerBinder, attr } from "./bindings.js";

const off = registerBinder("html", (el, key, get, opts) => {
  return attr(el, "data-html", () => "bound", opts); // demo: you can delegate to built-ins
});
```

Call `off()` to unregister.

---

### **Q16 — Can I instrument bindings (profiling, devtools overlays, logging)?**

Yes: `useBindingsPlugin(plugin)`.

Plugin hooks (all optional):

* `onBindCreate({ el, key })`
* `onBindUpdate({ el, key, next, prev, durationMs })`
* `onIdle({ ts })`

✅ Confirmed:

* Plugin hooks are wrapped in `try/catch` and **never throw into runtime**.
* `onIdle` is fired when the bindings scheduler queues become empty.

> Warning
> `onBindError` currently receives only the error object. Extra context (`{el, key}`) is *attempted* in the call site but not actually delivered because the internal plugin dispatcher accepts only one payload argument. If you need richer error context, catch inside a custom binder and report it yourself.

---

# **6. Practical Integration Questions**

### **Q17 — Is bindings.js SSR-safe?**

Mixed:

✅ Confirmed SSR-safe pieces:

* scheduler shims (`globalThis` checks, RAF/idle fallbacks)
* most helpers are guarded and won’t throw until they touch DOM APIs

⚠️ Not SSR-safe:

* `bind(fn)` legacy overload directly uses `document.createTextNode(...)`
* any use of these binders requires real DOM elements (or DOM shims)

**Recommendation:**

* Only run bindings on the client.
* If you need SSR, render markup on the server, then hydrate by attaching bindings after `document` is available.

---

### **Q18 — How does this relate to `directives.js` (r-bind / r-on / r-model)?**

They are complementary:

* `directives.js` is attribute/template driven (`r-bind:*`, `r-on:*`, `x-model`, etc.)
* `bindings.js` is **programmatic**, build-free binding primitives

They share a scheduler philosophy:

* directives policy can seed bindings scheduler defaults

In hybrid apps:

* directives compile templates
* bindings attaches “manual enhancements” (dynamic dataset, class maps, perf-friendly updates, instrumentation hooks)

---

# **7. Summary**

* Bindings are **non-blocking by default** (lane-based, time-sliced scheduler).
* `bind()` is a router; shorthands are clearer for intent and defaults.
* Cleanup is **explicit**: always store and call disposers (or wire into your cleanup lifecycle).
* Extensibility is built in (`registerBinder` + plugins).
* Input value binding preserves caret for text-like fields.
* Scheduler defaults can mirror `directives.js`, but are overrideable.

---

Reply: **“Begin Chapter 13”** to continue.
