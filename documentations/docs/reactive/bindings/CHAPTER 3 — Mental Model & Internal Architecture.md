# **RawNode Reactive — `bindings.js` Documentation**

## **CHAPTER 3 — Mental Model & Internal Architecture**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. The Mental Model in One Page**

`bindings.js` is built on one guiding idea:

### **Reactive reads happen “now”, DOM writes happen “soon”.**

Instead of mutating the DOM synchronously inside reactive effects (which can cause long tasks, layout thrash, and jank), bindings in this module:

1. **Read** the current reactive value inside an effect (`rxEffect`)
2. **Enqueue** a DOM write task into a cooperative scheduler
3. **Flush** tasks in **time-sliced “waves”**, using:

   * **microtasks**, or
   * **requestAnimationFrame**, or
   * **requestIdleCallback** (if supported)

This gives you a system that is:

* **Non-blocking by default**
* **Lane-aware** (high → normal → low priority)
* **Instrumentation-friendly** (plugins + update timings)
* **Safe for large churn** (chunked class list updates)

---

## **ASCII Flow Diagram**

```txt
Reactive source (signal/getter/value)
        |
        v
   rxEffect()            (tracks dependencies)
        |
        |  (reads `next = get()`)
        v
 schedule(task, lane)    (enqueue DOM work)
        |
        v
tick() → (microtask | rAF | idle)
        |
        v
runSlice(budgetMs)
  |
  |  deferEffects(() => drain lanes)
  v
drain: HIGH → NORMAL → LOW   (FIFO per lane)
        |
        v
apply(el, next, prev)        (DOM mutation)
        |
        v
plugin hooks: onBindUpdate / onBindError
```

> Note
> The scheduler is **cooperative**: it will intentionally stop when it hits its time budget and continue in the next slice. This is how it avoids long tasks.

---

# **2. Lifecycle of a Binding**

All “real” binding functions (`text()`, `attr()`, `prop()`, `classMap()`, etc.) funnel into a shared internal primitive:

### **`mountReactive(el, logicalKey, get, opts, apply)`**

Think of `mountReactive()` as the internal engine:

* It **creates** a reactive effect (via `rxEffect`)
* On each effect run:

  * it computes `next = get()`
  * it schedules a DOM write task
* It retains a `prev` value (initially `undefined`) to support diffing strategies
* It returns a **disposer** that stops the underlying effect

### **Key internal phases**

1. **Create**

   * `onBindCreate` plugin hook fires immediately.
2. **Reactive read**

   * `get()` runs inside `rxEffect`, so it tracks signals/computeds.
3. **Scheduled DOM apply**

   * DOM writes happen later inside `schedule(() => apply(...))`.
4. **Update bookkeeping**

   * After apply, plugin `onBindUpdate` fires and `prev = next`.
5. **Idle notification**

   * When the scheduler queues are empty after a slice, plugin `onIdle` fires.

---

# **3. The Cooperative Scheduler**

## **3.1 Scheduler modes**

The bindings scheduler supports three execution modes:

* **`"microtask"`** (default)

  * flush tasks via a microtask queue (`queueMicrotask` or Promise fallback)
* **`"raf"`**

  * flush tasks on the next animation frame
* **`"idle"`**

  * flush tasks using `requestIdleCallback` **only if available**
  * otherwise, `"idle"` is not selected (it will not pretend to be idle)

✅ **Confirmed behavior**:

* If you request `"idle"` but the environment has no `requestIdleCallback`, the module will not switch into idle scheduling.

## **3.2 Scheduler budgets (time slicing)**

Each flush runs inside `runSlice()` with a time budget:

* In **idle mode**, it prefers `deadline.timeRemaining()` (minimum 1ms)
* Otherwise, it uses `sliceMs`

✅ **Confirmed default**: `sliceMs` defaults to ~`7ms` (unless directives policy provides a different budget).

> Tip
> If you’re animating or doing heavy DOM work, `"raf"` is often a good “developer intuition” setting: it aligns flushes to frames.

## **3.3 Lanes and priorities**

Tasks are stored in **three FIFO queues** (“lanes”):

1. **High**
2. **Normal**
3. **Low**

Flush order is always:

```txt
HIGH → NORMAL → LOW
```

Each binding can provide an **optional** priority hint:

```js
bind(el, "text", () => state.title(), { priority: "high" });
bind(el, "class", () => ({ active: state.active() }), { priority: "low" });
```

✅ **Confirmed defaults**:

* `text()` forces `priority: "high"` unless you override it.
* `classMap()` and `styleMap()` default to `priority: "low"`.

---

## **3.4 Scheduler inheritance from directives**

At module initialization time, `bindings.js` reads the directives scheduler policy:

* `mode` ← `getDirectiveSchedulerPolicy().mode`
* `sliceMs` ← `getDirectiveSchedulerPolicy().budgetMs`

✅ **Confirmed detail**: this is a **snapshot at import/init time**—it does **not** automatically re-sync if directives change later.

If you want to steer bindings after load, you do it explicitly via the bindings API (documented fully in the API chapter).

---

# **4. Why `deferEffects()` Wraps Scheduler Flushes**

The scheduler flush does something subtle but important:

### It wraps lane draining inside `deferEffects(() => { ... })`.

`deferEffects()` (from `effect-shim.js`) batches reactive work and nudges the core flush loop once the “DOM wave” is done.

This yields two major benefits:

1. **DOM writes are grouped**

   * you avoid interleaving reactive flush → DOM write → reactive flush → DOM write…
2. **Reactive cascades are coalesced**

   * if a DOM write triggers reactive writes (rare, but possible), the effect flush is delayed until after the wave

✅ **Confirmed from dependency code**: `deferEffects(fn)` increments a depth counter, runs `fn` inside a batch, then schedules a flush in a microtask when the outermost defer completes.

> Note
> This is one of the key reasons bindings stay smooth during “heavy churn” operations like morphs/hydration and large class/style updates.

---

# **5. Binder Resolution: How `bind()` Chooses What to Do**

`bind()` is intentionally “router-like”: it interprets the `key` you pass and selects the right binder.

## **5.1 The resolution order**

When you call:

```js
bind(el, key, source, opts);
```

Resolution is:

1. **Local registry match** (custom binder overrides)
2. Built-in shorthands:

   * `"text"` / `"textContent"` → `text()`
   * `"class"` / `"className"` → `classMap()`
   * `"style"` → `styleMap()`
3. Prefix routing:

   * `attr:<name>` → `attr(el, name, source)`
   * `prop:<name>` → `prop(el, name, source)`
4. Special key families:

   * `dataset.<k>` → binds `el.dataset[k]`
   * `aria.<camelCase>` or `aria-*` → binds ARIA safely (kebab + correct attribute naming)
5. Fallback:

   * If the property exists (`key in el`), it tries to assign `el[key] = v`
   * Otherwise it sets/removes an attribute with nullish/boolean semantics

✅ **Confirmed**: local binders are checked first, and “last registered wins”.

---

## **5.2 Local binder registry (power-user feature)**

A local binder is registered with:

* a matcher:

  * string
  * RegExp
  * `(key) => boolean`
* a binder function:

  * `(el, key, get, opts) => disposer()`

### Why this exists

It lets you define **project-specific binding keys** without forking the module.

Example: bind `"htmlUnsafe"` as an explicit escape hatch:

```js
import { registerBinder, bind } from "./bindings.js";

const unregister = registerBinder("htmlUnsafe", (el, _key, get) => {
  return bind(el, "innerHTML", () => String(get() ?? ""));
});

// Later:
// unregister();
```

> Warning
> `bindings.js` does not include an HTML sanitizer. If you bind HTML, you own the XSS risk.
> (More on this in the Security chapter.)

---

# **6. Value Semantics: What “Null”, “False”, and “True” Mean**

Bindings encode consistent semantics across DOM attributes/properties:

## **6.1 Attribute bindings (`attr`)**

* `null` / `undefined` / `false` → **remove** the attribute
* `true` → set attribute to:

  * `""` for most attributes
  * `"true"` for ARIA attributes (because ARIA wants explicit `"true"`/`"false"` strings)

✅ **Confirmed**: ARIA behavior differs intentionally from normal boolean attributes.

## **6.2 Dataset bindings (`dataset` / `dataset.*`)**

* `null` / `undefined` → delete `node.dataset[k]`
* otherwise → `node.dataset[k] = String(value)`
* whole-map form diffing:

  * keys missing from the new map are removed

## **6.3 ARIA bindings (`aria` / `aria.*`)**

* camelCase keys become kebab-case:

  * `aria({ labelledBy: "x" })` → `aria-labelled-by="x"`
* boolean values become `"true"` / `"false"` (strings)
* nullish removes the attribute

✅ **Confirmed**: `aria()` behaves differently than `attr("aria-*")` on booleans:

* `aria({ expanded: false })` sets `aria-expanded="false"`
* `attr(el, "aria-expanded", false)` removes the attribute entirely

---

# **7. Input & Value Safety: Caret Preservation**

Text-like inputs are special:

* `<input type="text">` (and most non-checkbox/radio/file types)
* `<textarea>`

For these, `prop(el, "value", ...)` uses an internal helper:

### `setInputValueSafely(el, next)`

It checks:

* is this element the `document.activeElement`?
* does it have a selection range?

If yes, it preserves:

* `selectionStart`
* `selectionEnd`
* `selectionDirection`

…and restores them after setting `.value`.

### Example: typing without cursor jumps

```html
<input id="q" placeholder="Type…" />
<pre id="out"></pre>

<script type="module">
  import { prop, text } from "./bindings.js";
  import { signal } from "./effect-shim.js";

  const q = signal("");

  const input = document.querySelector("#q");
  const out = document.querySelector("#out");

  // Two-way binding is typically directives' job (r-model),
  // but here's the one-way "state → view" part:
  prop(input, "value", q);

  // Show live state
  text(out, () => q());

  // Minimal "view → state"
  input.addEventListener("input", () => q.set(input.value));
</script>
```

✅ **Confirmed**: the caret preservation logic only runs when the element is focused and supports selection APIs.

---

## **7.1 Important edge case: `<select multiple>` arrays**

There is a comment suggesting that `<select multiple>` should accept an array of values.

However, in the current `prop()` implementation:

* the `name === "value"` branch returns early
* which makes the “`<select multiple>` array handling” block **unreachable**

✅ **Confirmed (as-coded)**: passing an array to `prop(el, "value", () => ["a","b"])` will be stringified and assigned to `.value`, not mapped to option `.selected`.

> Note
> If your project relies on `<select multiple>`, prefer the directives layer’s `r-model` (which **does** implement array selection) or override `prop:value` via `registerBinder()`.

---

# **8. Cleanup & Disposal Semantics**

Every binding returns a disposer.

### What it guarantees

✅ **Confirmed**:

* Calling the disposer will attempt to stop the underlying reactive effect.

### What it does *not* guarantee

* It does **not** cancel DOM work already enqueued in the bindings scheduler queue.

  * If an update was scheduled just before disposal, it may still run once.

> Tip
> If you need “hard cancellation”, wrap your binder with a guard flag:
>
> ```js
> import { text } from "./bindings.js";
>
> function cancellableText(el, get) {
>   let alive = true;
>   const off = text(el, () => (alive ? get() : ""), { priority: "high" });
>   return () => { alive = false; off(); };
> }
> ```

### Integration note (framework usage)

In framework-level code, these disposers are typically attached to a cleanup system (for example, the directives layer’s node disposal tracking). `bindings.js` itself stays intentionally minimal and does not auto-dispose on DOM removal.

---

# **9. Observability: The Bindings Plugin Hooks**

Bindings expose a tiny, local plugin interface:

* `onBindCreate({ el, key })`
* `onBindUpdate({ el, key, next, prev, durationMs })`
* `onBindError(payload)`
* `onIdle({ ts })`

## **9.1 Error hook nuance**

✅ **Confirmed**: `onBindError` receives only **one argument** (the payload passed to the hook call).
Even though the module attempts to pass extra metadata, the internal `_plugCall()` forwards only a single payload value.

### Practical implication

If you want element/key context on errors, you must infer it via:

* wrapping binders yourself, or
* correlating with prior `onBindCreate` / `onBindUpdate` events.

## **9.2 Example: a debug plugin**

```js
import { useBindingsPlugin } from "./bindings.js";

const off = useBindingsPlugin({
  onBindCreate({ el, key }) {
    console.log("[bind:create]", key, el);
  },
  onBindUpdate({ key, prev, next, durationMs }) {
    console.log("[bind:update]", key, { prev, next, durationMs });
  },
  onBindError(err) {
    console.error("[bind:error]", err);
  },
  onIdle({ ts }) {
    // Useful for overlays / devtools timing
    // ts is Date.now() (epoch ms)
  }
});

// Later: off();
```

> Tip
> Use `onIdle` as a “frame boundary”: it’s the moment when the bindings queue has drained for that wave.

---

# **10. Chapter Summary**

In `bindings.js`, the architecture is intentionally compact but powerful:

* **Bindings are async-by-design**: reactive reads are immediate; DOM writes are scheduled.
* A **lane-based scheduler** time-slices DOM work to keep the UI responsive.
* Scheduler defaults mirror directives policy **at import time**, but can be steered later.
* `bind()` is a **router**:

  * local overrides first
  * built-in shorthands next
  * prefixed routes (`attr:` / `prop:`) next
  * smart fallback (property if possible, else attribute)
* `classMap()` is intentionally **chunked**, preventing big class diffs from freezing the thread.
* Input `.value` updates preserve caret when the user is typing.
* All binding functions return a disposer, but queued DOM work may still run once after disposal.
* Plugin hooks exist for instrumentation and tooling.

---

### **Primary module sources**

* `resources/assets/js/reactive/libs/bindings.js` 
* `resources/assets/js/reactive/libs/effect-shim.js` 
* `resources/assets/js/reactive/libs/directives.js` 

---

Reply: **“Begin Chapter 4”** to continue.
