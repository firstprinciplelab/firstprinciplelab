# **RawNode Reactive — `bindings.js` Documentation**

## **CHAPTER 9 — Debugging & Troubleshooting**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Debugging Philosophy (What Makes bindings.js “Different”)**

`bindings.js` is intentionally designed to be:

* **Non-blocking** (DOM writes are queued and time-sliced)
* **Lane-aware** (high → normal → low priority)
* **Never-throw by default** (errors are swallowed so UI work doesn’t crash the app)

That combination is fantastic for UX… but it changes how debugging feels:

* A binding may be **correct** but **delayed** (because it’s queued behind other work).
* A binding may **fail silently** (because the scheduler and apply pipeline swallow exceptions).
* A binding may still be **running after the element is removed** (because disposal is explicit).

So the primary debugging strategy is:

> **Instrument the system (plugins) + verify scheduling + verify binder routing + verify disposal.**

This chapter shows exactly how to do that using **only confirmed APIs from `bindings.js`**:

* `useBindingsPlugin()` instrumentation hooks
* scheduler tuning via `setBindingScheduler()`
* binder routing/override behavior via `registerBinder()` and `bind()`

---

# **2. Observability Surfaces (What You Can “See”)**

## **2.1 Bindings Plugin Hooks (The Main Debug Interface)**

`bindings.js` exposes a **bindings-local plugin system**:

* `useBindingsPlugin(plugin)` registers an object that may implement:

  * `onBindCreate(payload)`
  * `onBindUpdate(payload)`
  * `onBindError(payload)`
  * `onIdle(payload)`

Important characteristics:

* Hooks are invoked via an internal `_plugCall()` that **swallows plugin errors** (plugins can’t crash bindings)
* `onIdle` is emitted when all binding work queues are drained

> **Note**
> Because errors are swallowed in multiple places (scheduler + apply), `onBindError` is the practical way to surface binding failures in production.

## **2.2 UMD/Global Access (For DevTools Console Debugging)**

If you include `bindings.js` via a `<script>` workflow (no build), it publishes:

`globalThis.rawnodeReactiveBindings` (or `window.rawnodeReactiveBindings`) containing:

* `bind`, `classMap`, `styleMap`, `text`, `attr`, `prop`, `dataset`, `aria`,
* `registerBinder`, `setBindingScheduler`, `useBindingsPlugin`, `postMeasure`

This is ideal for quick console-driven debugging.

---

# **3. Install a Debug Plugin (Copy/Paste Instrumentation)**

## **3.1 Minimal “Console Probe” Plugin**

```js
import { useBindingsPlugin } from "./bindings.js";

export const disposeProbe = useBindingsPlugin({
  onBindCreate({ el, key }) {
    console.debug("[bind:create]", key, el);
  },
  onBindUpdate({ el, key, next, prev, durationMs }) {
    console.debug("[bind:update]", key, { prev, next, durationMs, el });
  },
  onBindError(err) {
    console.error("[bind:error]", err);
  },
  onIdle({ ts }) {
    console.debug("[bind:idle]", new Date(ts).toISOString());
  },
});
```

What each hook actually receives (confirmed by code):

* **`onBindCreate({ el, key })`** — emitted once per `mountReactive()` call
* **`onBindUpdate({ el, key, next, prev, durationMs })`** — emitted after each apply wave
* **`onIdle({ ts })`** — emitted when queues become empty
* **`onBindError(error)`** — emitted when apply throws, but **payload is the error object** (details below)

> **Warning — `onBindError` context gotcha (confirmed)**
> `mountReactive()` calls `_plugCall("onBindError", err, { el, key })`, but `_plugCall` only accepts `(hookName, payload)` — extra args are ignored in JavaScript.
> So `onBindError` receives **only the error object**, not `{ el, key }`.

## **3.2 Understanding `durationMs` Correctly**

`durationMs` is computed like:

* capture `t0 = now()` inside the reactive effect
* compute `next = get()`
* schedule DOM work
* inside scheduled task: `dt = now() - t0` and emit plugin update

That means `durationMs` includes:

* time to compute `get()`
* **plus queue delay** until the scheduled DOM task runs
* plus time to execute `apply`

So treat it as **“end-to-end binding latency”**, not pure apply time.

> Tip
> If `durationMs` spikes, you’re usually looking at **scheduler backlog**, not “slow DOM”.

---

# **4. Troubleshooting Matrix (Symptom → Cause → Fix)**

| Symptom                                                        | Likely Cause (Code-Truth)                                                                                  | How to Verify                                                                          | Fix                                                                                                                            |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Binding never updates after initial set                        | You passed a **non-function value** (constant), so it’s wrapped into a constant getter and never re-tracks | Check your call site: `bind(el, "text", count())` vs `bind(el, "text", () => count())` | Pass a signal/getter function. `toGetter()` only reacts if your source is a function                                           |
| Updates feel delayed / “chunky”                                | Scheduler is time-sliced and may be in `raf` or `idle` mode, plus lanes may deprioritize your work         | Use plugin: watch `durationMs` + `onIdle` cadence                                      | Use `setBindingScheduler({ mode: "microtask", sliceMs: 7 })` or increase budget; use `{ priority: "high" }` for critical binds |
| `setBindingScheduler({ mode:"idle" })` doesn’t change behavior | Idle scheduling is only used if `requestIdleCallback` exists; otherwise mode remains unchanged             | In console: check if `requestIdleCallback` exists                                      | Use `raf` or `microtask`, or polyfill RIC. The setter only accepts `idle` when supported                                       |
| You never see errors, but DOM doesn’t update                   | Errors are swallowed by scheduler and by apply wrapper                                                     | Install plugin and log `onBindError`                                                   | Use `useBindingsPlugin` to surface errors. There is no default console output                                                  |
| Plugin doesn’t log `onBindCreate`                              | Plugin installed **after** bindings were created                                                           | Bind something new and see if it logs                                                  | Install plugin earlier (before binding creation). `onBindCreate` is called immediately at mount time                           |
| “Built-in binder didn’t run” / behavior differs                | `bind()` checks **local binder registry first**; “last registered wins”                                    | Add probe binder for the key; confirm routing                                          | Remove/adjust your custom binder; remember order matters                                                                       |
| Memory leaks after navigation or DOM replacement               | Disposers are explicit; bindings don’t auto-dispose when nodes are removed                                 | Plugin shows continued updates to “dead” elements                                      | Store and call the disposer returned by `bind()/text()/attr()/prop()/...`                                                      |
| Text input caret jumps while typing                            | You bound `value` using default property/attr behavior instead of `prop("value")` with caret safety        | Inspect your bind key: `value` vs `prop:value`                                         | Use `prop(el,"value",src)` or `bind(el,"prop:value",src)` to preserve selection                                                |
| Boolean attr reflects wrong (`disabled`, `checked`)            | Default `bind(el,"disabled",...)` sets property; `prop()` also syncs attribute explicitly                  | Compare behavior with `bind(...,"prop:disabled",...)`                                  | Prefer `prop()` for boolean semantics; it sets/removes attribute explicitly                                                    |
| SVG `xlink:*` attributes don’t apply                           | Namespaced attributes require NS setter                                                                    | Verify you used `attr(el,"xlink:href", ...)` or `bind(el,"attr:xlink:href",...)`       | Use `attr`/`bind attr:*` path; it resolves xlink/xml namespaces                                                                |

---

# **5. Debugging Scheduling (Starvation, Jank, and Priority)**

## **5.1 Confirm Scheduler Mode + Budget**

Scheduler defaults are initialized from `directives.js` policy:

* `mode: pol.mode || "microtask"`
* `sliceMs: (pol.budgetMs)|0 || 7`
* `defaultPriority: "normal"`

Then you can override at runtime:

```js
import { setBindingScheduler } from "./bindings.js";

setBindingScheduler({
  mode: "raf",        // "microtask" | "raf" | "idle" (idle only if supported)
  sliceMs: 5,         // ms time budget per slice
  defaultPriority: "normal",
});
```

Behavior is confirmed by code:

* `raf` → `requestAnimationFrame(runSlice)`
* `idle` → `requestIdleCallback(runSlice, { timeout: Math.max(8, sliceMs) })`
* otherwise → microtask via `queueMicrotask` fallback

## **5.2 Use Priorities Strategically**

* `text()` defaults to `{ priority: "high" }`
* `classMap()` and `styleMap()` default to `{ priority: "low" }` (confirmed in their implementations)
* Anything else defaults to scheduler `defaultPriority` (unless you pass `{ priority }`)

**Practical rule:**

* use high priority for “what the user is reading now”
* keep class/style churn low so it doesn’t steal time from text/value updates

Example:

```js
import { bind } from "./bindings.js";

bind(document.querySelector("#title"), "text", () => state.title(), { priority: "high" });
bind(document.querySelector("#panel"), "class", () => state.panelClasses(), { priority: "low" });
```

## **5.3 Interpret `onIdle` Correctly**

`onIdle` fires when all three lane queues are empty and the scheduler marks itself unscheduled.

This is useful for:

* “Did the current wave of updates finish?”
* “Can I measure layout now?”

But remember:

> **Note**
> If you keep updating signals continuously (e.g., typing, animation), the queue may never fully drain, so `onIdle` might not fire often.

---

# **6. Debugging Binder Routing (Why “bind” Might Not Do What You Think)**

## **6.1 `bind()` Resolution Order**

Resolution is:

1. Legacy overload: `bind(fn)` → returns a Text node + effect (browser-only)
2. Local binder override: `findLocalBinder(key)` (last registered wins)
3. Shorthands:

   * `"text"` / `"textContent"` → `text()`
   * `"class"` / `"className"` → `classMap()`
   * `"style"` → `styleMap()`
4. Prefix routing:

   * `"attr:*"` → `attr()`
   * `"prop:*"` → `prop()`
5. Special cases:

   * `dataset.*` sets `el.dataset[k]` / deletes on nullish
   * `aria.*` / `aria-*` normalizes name and routes to `attr()`
6. Default fallback: prefer property if it exists; else set/remove attribute

## **6.2 Detect Which Binder Actually Mounted**

Because built-ins call `mountReactive()` with “logical keys” like `"textContent"`, `"class"`, `"style"`, your plugin logs are a reliable truth source.

Example:

* if you called `bind(el, "text", ...)`, you’ll likely see:

  * `onBindCreate: key = "textContent"` (because `text()` mounts under `"textContent"`)

That’s expected and correct.

---

# **7. Debugging Form Value Issues (Caret, Boolean Semantics, and “value”)**

## **7.1 Caret Preservation for Text Inputs**

When you bind `prop:value` (or call `prop(el,"value",...)`), it uses `setInputValueSafely()` for “textish” inputs/textarea:

* it checks if the element is the active element
* captures selection range if available
* sets `.value`
* restores selection range

So if you see caret jumps:

* confirm you’re not using `attr("value")`
* confirm you’re not using default `bind(el,"value",...)` (fallback path)
* switch to `prop:value`

## **7.2 Boolean `disabled` / `checked` Consistency**

`prop()` special-cases `checked` and `disabled`:

* sets the boolean property
* also explicitly sets/removes the attribute

So if your “disabled” styling/selector logic depends on the attribute, prefer:

```js
bind(el, "prop:disabled", () => isDisabled());
```

---

# **8. Common Mistakes (Fast Checks Before You Dive Deep)**

* **Passing `signal()` value instead of signal getter**

  * ❌ `bind(el,"text", count())`
  * ✅ `bind(el,"text", () => count())`

* **Forgetting to store and call the disposer**

  * Bindings keep reacting until you call the returned function

* **Installing plugin too late**

  * You’ll miss `onBindCreate` for already-mounted binds

* **Assuming errors will appear in console**

  * They won’t unless you instrument `onBindError` (errors are swallowed)

* **Assuming “idle” scheduling always works**

  * It’s conditional on `requestIdleCallback` support

---

# **9. Summary (Debugging Checklist)**

When a binding looks “wrong”, run this quick checklist:

1. **Is your source reactive?** (function getter/signal, not a snapshot value)
2. **Is the correct binder mounted?** (verify with `onBindCreate` key)
3. **Is scheduling delaying you?** (inspect `durationMs`, check mode + sliceMs)
4. **Are errors being swallowed?** (attach `onBindError`)
5. **Did you dispose on teardown?** (bindings do not auto-dispose)

---

Reply: **“Begin Chapter 10”** to continue.
