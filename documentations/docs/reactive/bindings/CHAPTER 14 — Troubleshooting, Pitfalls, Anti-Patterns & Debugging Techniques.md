# **RawNode Reactive — bindings.js Documentation**

## **CHAPTER 14 — Troubleshooting, Pitfalls, Anti-Patterns & Debugging Techniques**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Why Troubleshooting `bindings.js` Feels Different**

`bindings.js` is intentionally designed to be:

* **Non-blocking** (DOM writes are queued and time-sliced)
* **Failure-resistant** (most internal errors are swallowed to avoid breaking the app)
* **Cooperative with directives/effects** (flush waves are grouped)

That combination is fantastic for production UX — but it changes the debugging “shape”:

* DOM updates **won’t always be synchronous** (even in microtask mode).
* Many errors **won’t throw visibly** unless you instrument them.
* Some issues manifest as **“nothing happened”** instead of an exception.

✅ Confirmed: DOM work is enqueued via an internal scheduler, and queued tasks are executed under `try/catch` with errors swallowed. This is by design. 

> **Note**
> If you’re used to synchronous DOM mutation (or frameworks that throw loudly), expect a different workflow: you’ll often debug by **observing scheduler behavior** and **instrumenting plugin hooks**, not by “watching exceptions”.

---

# **2. Debugging Mental Model: Effect → Queue → Slice → Apply**

Every binding created via the “reactive mount” path works like this:

```
state change
   ↓
rxEffect() re-runs getter
   ↓
schedule(DOM write) into lane queue
   ↓
runSlice() drains queues for ~sliceMs (or idle budget)
   ↓
apply(el, next, prev)
   ↓
onBindUpdate(...) plugin hook
```

✅ Confirmed: `mountReactive()` triggers `onBindCreate`, schedules the apply work, then calls `onBindUpdate` after apply completes. 

✅ Confirmed: When the queues drain completely, an advisory `onIdle({ ts })` hook fires. 

### **2.1 What “non-blocking” implies for debugging**

* **You can update state and immediately read the DOM… and still see the old value.**
* **Multiple rapid updates can enqueue multiple DOM tasks** (no per-binding de-dupe).
* **Large class churn is chunked**, so you may observe the DOM transitioning over multiple slices.

✅ Confirmed: `classMap()` explicitly chunks removals and adds and schedules those steps in the low-priority lane. 

---

# **3. Troubleshooting Matrix: Symptom → Cause → Fix**

| Symptom                                                                       | Most likely cause                                                                                               | Fix (safe + confirmed)                                                                                               |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| DOM doesn’t update “immediately” after `sig.set(...)`                         | Updates are scheduled (microtask / rAF / idle), not synchronous                                                 | Wait one tick (microtask or rAF), or switch scheduler mode to `microtask` for tighter feedback loops.                |
| Errors never show up in console                                               | Scheduler drains tasks inside `try/catch` and swallows exceptions                                               | Add a `useBindingsPlugin()` logger and/or wrap risky user getters with `try/catch`.                                  |
| Your plugin “sometimes” doesn’t log                                           | Plugin hooks are **never allowed to throw**; thrown errors are swallowed                                        | Put explicit logging inside plugin hooks; don’t rely on thrown errors to surface.                                    |
| `onBindError` fires but you can’t tell which element/key caused it            | `onBindError` is invoked with **only an error payload** (no `{el,key}` is actually delivered)                   | Use `onBindCreate`/`onBindUpdate` for context logging; treat `onBindError` as global “something went wrong” signal.  |
| Updates keep happening after you remove an element from the DOM               | You kept the binding alive; bindings return a disposer but do **not** auto-dispose on removal                   | Store and call the disposer on unmount (or use a higher-level layer that tracks cleanup).                            |
| `setBindingScheduler({ mode: "idle" })` seems ignored                         | Idle mode only applies if `requestIdleCallback` exists                                                          | Prefer `raf` for broad support; idle requires RIC presence.                                                          |
| `classMap()` silently fails to add/remove some classes                        | Invalid class tokens (e.g. containing whitespace) can throw in `classList.add/remove`, but errors are swallowed | Validate class tokens (no spaces) before returning object keys; prefer string/array if data may be messy.            |
| `<select multiple>` doesn’t reflect an array value when using `prop("value")` | **Confirmed code path issue:** the `<select multiple>` array block is unreachable due to an earlier `return`    | Use `directives.js` `r-model` for multi-select, or override `prop:value` with a custom binder.                       |
| `bind(() => ...)` throws in SSR                                               | Legacy overload calls `document.createTextNode` (browser-only)                                                  | Only call legacy overload in the browser; in SSR, create text nodes during hydration.                                |
| `dataset.foo-bar` doesn’t work                                                | Dataset keys are raw slices; hyphenated dataset property names are not a good fit                               | Use camelCase (`dataset.fooBar`) or bind the attribute (`attr:data-foo-bar`).                                        |

> **Tip**
> When you see “nothing happened”, assume one of these first: **(1)** scheduled update hasn’t run yet, **(2)** an exception was swallowed, **(3)** you bound the wrong key (prop vs attr), **(4)** the element was replaced and your disposer wasn’t called.

---

# **4. Instrumentation: Turn `bindings.js` Into a Transparent System**

## **4.1 The built-in debugging interface: `useBindingsPlugin()`**

`bindings.js` includes a bindings-local plugin bus that is explicitly designed for devtools overlays and logging.

✅ Confirmed:

* Hooks are stored in a local `Set`.
* Hook invocation is wrapped in `try/catch` and will never throw outward. 

### **Copy/paste plugin logger (ESM)**

```js
import { useBindingsPlugin } from "./bindings.js";

const off = useBindingsPlugin({
  onBindCreate({ el, key }) {
    console.log("[bind:create]", key, el);
  },
  onBindUpdate({ el, key, next, prev, durationMs }) {
    console.log("[bind:update]", key, { prev, next, durationMs }, el);
  },
  onBindError(err) {
    // ⚠️ Only receives the error payload in current code.
    console.error("[bind:error]", err);
  },
  onIdle({ ts }) {
    console.log("[bind:idle]", new Date(ts).toISOString());
  },
});

// later:
// off();
```

✅ Confirmed: `onIdle` fires only when all lane queues are empty. 

> **Warning**
> `onBindError` is currently not a rich contextual hook. It’s still valuable for “something broke somewhere”, but it won’t reliably tell you *where*. 

---

## **4.2 “My DOM reads are stale” — the 3 reliable strategies**

### Strategy A — wait a microtask

Works best in default `microtask` scheduling.

```js
sig.set("next");

// DOM may still be old right now…
console.log(el.textContent);

// …but should be updated by the microtask drain.
queueMicrotask(() => {
  console.log(el.textContent);
});
```

✅ Confirmed: in microtask mode, slices are triggered via `queueMicrotask` (or Promise fallback). 

### Strategy B — wait an animation frame

Works best if you set the bindings scheduler to `raf`:

```js
import { setBindingScheduler, postMeasure } from "./bindings.js";

setBindingScheduler({ mode: "raf" });

sig.set("next");

// postMeasure runs on rAF and swallows errors.
postMeasure(() => {
  console.log("after frame:", el.textContent);
});
```

✅ Confirmed: `postMeasure(fn)` is rAF-based and error-swallowing. 

### Strategy C — observe “idle”

If you want to know “all scheduled binding work is done”, use `onIdle`.

✅ Confirmed: `onIdle` is invoked when the internal queues are empty. 

---

## **4.3 Make scheduler behavior deterministic during debugging**

Use short slice budgets and a consistent mode:

```js
import { setBindingScheduler } from "./bindings.js";

// Debug-friendly: consistent cadence
setBindingScheduler({
  mode: "raf",
  sliceMs: 4,
  defaultPriority: "normal",
});
```

✅ Confirmed: `setBindingScheduler()` clamps/validates `mode`, `sliceMs`, and `defaultPriority`. 

> **Tip**
> For “why is this lagging?” investigations: start with `mode: "raf"` and a low `sliceMs`, then increase `sliceMs` until the lag disappears. This tells you whether you’re bound by **budget** or **logic**.

---

# **5. Common Pitfalls & Anti-Patterns (And What To Do Instead)**

## **5.1 Anti-pattern: “Binding in a loop” without disposing**

If you do this repeatedly (e.g., re-rendering a widget manually), you create “dangling” effects that still schedule DOM work.

✅ Confirmed: bindings return a disposer, but bindings.js does not automatically tie it to DOM removal. 

**Instead: store disposers and clean up**

```js
import { bind } from "./bindings.js";

const disposers = [];

function mountWidget(root, state) {
  const title = root.querySelector("[data-title]");
  disposers.push(bind(title, "text", state.title));
}

function unmountWidget() {
  while (disposers.length) disposers.pop()();
}
```

---

## **5.2 Pitfall: assuming `prop:value` supports `<select multiple>` arrays**

✅ Confirmed: the code contains a `<select multiple>` array branch, but it appears after an unconditional `return` in the `name === "value"` path, making it unreachable in this version. 

### Workaround A — prefer directives `r-model` for multi-select

If you’re already using the directives layer, `r-model` explicitly supports multi-select arrays.

✅ Confirmed: `rmodel` handles `isSelect && el.multiple && Array.isArray(v)` by selecting matching options. 

### Workaround B — override `prop:value` with a custom binder (targeted)

You can override the local binder rule for `prop:value` and handle the multi-select case manually, delegating other cases back to `prop()`:

```js
import { registerBinder, prop } from "./bindings.js";
import { effect } from "./effect-shim.js";

registerBinder(/^prop:value$/, (el, key, get, opts) => {
  // Handle <select multiple> arrays ourselves:
  if (el instanceof HTMLSelectElement && el.multiple) {
    const stop = effect(() => {
      const v = get();
      const values = Array.isArray(v) ? v : v == null ? [] : [v];
      const set = new Set(values.map(String));
      for (let i = 0; i < el.options.length; i++) {
        el.options[i].selected = set.has(String(el.options[i].value));
      }
    });
    return () => { try { stop(); } catch {} };
  }

  // Otherwise: use the built-in prop binder
  return prop(el, "value", get, opts);
});
```

✅ Confirmed: local binder registry is LIFO (“last registered wins”). 

> **Note**
> This override keeps the non-blocking semantics for normal inputs (via built-in `prop()`), and only uses a direct effect for multi-select, which is typically small enough to be safe.

---

## **5.3 Anti-pattern: object keys in `classMap()` that aren’t valid class tokens**

`classMap()` accepts object maps like `{ active: true }`. It does **not** sanitize keys.

✅ Confirmed: object keys are inserted directly into `classList.add/remove`, while errors inside scheduled tasks are swallowed. 

**Bad (silently fails):**

```js
classMap(el, () => ({ "active highlighted": true })); // invalid token (contains whitespace)
```

**Good:**

```js
classMap(el, () => "active highlighted"); // string path is whitespace-split safely
```

✅ Confirmed: string inputs are split on whitespace into tokens. 

---

## **5.4 Pitfall: expecting plugin failures to surface**

If your plugin throws, it will be swallowed.

✅ Confirmed: plugin hook invocation is wrapped in `try/catch` that swallows exceptions. 

**Instead:** wrap plugin logic and log explicitly

```js
useBindingsPlugin({
  onBindUpdate(payload) {
    try {
      // risky code here
    } catch (e) {
      console.error("[bindings-plugin] failed", e, payload);
    }
  }
});
```

---

# **6. Advanced Debugging Recipes**

## **6.1 “Show me all binds and how long they take” (poor-man’s profiler)**

```js
import { useBindingsPlugin } from "./bindings.js";

useBindingsPlugin({
  onBindUpdate({ key, durationMs }) {
    if (durationMs > 8) {
      console.warn("[bindings:slow]", key, `${durationMs.toFixed(2)}ms`);
    }
  }
});
```

✅ Confirmed: `durationMs` is provided in `onBindUpdate` payload. 

> **Note**
> The timing includes time from effect evaluation start to apply completion (it’s not strictly “apply cost”). That still makes it a great “is this binding causing lag?” signal.

---

## **6.2 “I need to know when the UI is settled”**

Use `onIdle` (queue drained), then `postMeasure` (next rAF) if you need layout reads.

```js
import { useBindingsPlugin, postMeasure } from "./bindings.js";

useBindingsPlugin({
  onIdle() {
    postMeasure(() => {
      // layout reads here: getBoundingClientRect, etc.
      console.log("UI settled after bindings flush");
    });
  }
});
```

✅ Confirmed: `onIdle` fires when lanes are empty; `postMeasure` uses rAF and swallows errors. 

---

## **6.3 “I suspect too many intermediate updates”**

If you’re rapidly setting state (e.g., in a loop), wrap changes in `batch()` from `effect-shim.js` to coalesce reactive waves.

✅ Confirmed: `effect-shim.js` exports `batch(fn)`. 

```js
import { batch } from "./effect-shim.js";

batch(() => {
  a.set(1);
  b.set(2);
  c.set(3);
});
```

---

# **7. Summary**

In `bindings.js`, most debugging success comes down to accepting (and leveraging) these truths:

* **Updates are scheduled** (non-blocking by design). 
* **Many errors are swallowed** (scheduler + plugin bus). 
* **Instrumentation is first-class** via `useBindingsPlugin()` — use it early. 
* **Cleanup is your responsibility** when binding manually (store and call disposers). 
* Some behaviors (like `<select multiple>` arrays via `prop:value`) may require **targeted overrides** in this version. 

---

**Reply: “Begin Chapter 15” to continue.**
