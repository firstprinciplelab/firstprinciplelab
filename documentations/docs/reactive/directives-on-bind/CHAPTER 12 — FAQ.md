# **RawNode Reactive — resources/assets/js/reactive/libs/directives-on-bind.js Documentation**

## **CHAPTER 12 — FAQ**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. How to Use This FAQ**

This chapter answers the questions that come up most often when you’re wiring `r-on` / `r-bind` behavior through this module—especially around:

* **Delegation vs direct listeners**
* **Non-blocking scheduling** (why updates feel “async”)
* **Cleanup/disposal** (how to avoid leaks)
* **Safe binding choices** (text vs attributes vs properties)
* **Extensibility** (custom binders/modifiers)

All answers are grounded in the actual behavior of `directives-on-bind.js`. 

---

# **2. Frequently Asked Questions**

## **Q1 — What is the public API of this module?**

The public (exported) API is:

* `ron(el, type, handlerOrSpec)` — bind events (`r-on` behavior)
* `rbind(el, key, source)` — bind properties/attributes/text/class/style/dataset/aria (`r-bind` behavior)
* `disposeOnBind(el)` — run all cleanups registered for `el`
* `compileOnBind(root, ctx)` — legacy subtree scanner for `r-on*` and `r-bind*`
* `setNonBlockingMode(mode)` — configure the internal non-blocking queue policy
* `setEventDelegationRoot(root)` — configure the default delegation root (default: `document`)
* `registerEventModifier(name, wrap)` — register/override event modifiers
* `registerBinder(matcher, binderFn)` — register custom binders for `rbind` keys 

---

## **Q2 — Why don’t my `rbind()` updates apply immediately?**

Because this module **schedules DOM writes** into an internal queue (default: **microtask**) instead of mutating the DOM synchronously.

The flow is:

1. `rxEffect(...)` re-runs when reactive dependencies change
2. the effect calls `scheduleBind(() => /* DOM write */)`
3. a queue flush happens later (microtask / RAF / idle) 

### What to do in tests / assertions

```js
// after changing state that triggers rxEffect:
await Promise.resolve();           // flush microtasks
// or:
await new Promise(r => setTimeout(r, 0)); // flush a macrotask
```

> Tip
> If you need smoother UI under heavy churn, try `setNonBlockingMode("raf")` so updates align with frames.

---

## **Q3 — What modes can I use with `setNonBlockingMode()`?**

Supported modes:

* `"microtask"` (default): fastest update latency
* `"raf"`: flush is frame-aligned
* `"idle"`: flushes via `requestIdleCallback` **only if supported**; otherwise falls back to microtask 

Example:

```js
import { setNonBlockingMode } from "./directives-on-bind.js";

setNonBlockingMode("raf");
```

---

## **Q4 — Why don’t I see event listeners attached to elements in DevTools?**

Because `ron()` uses **event delegation by default**.

Instead of attaching listeners to each element, it:

* installs one listener on a root (default: `document`)
* keeps a `Set<Element>` of targets per `(type, capture)` pair
* dispatches by walking the event path and invoking handlers for target elements 

### Debugging tip

To confirm it’s delegation, try forcing a direct listener:

```js
ron(el, "click", { handler: onClick, delegate: false });
```

If that works, but the delegated version doesn’t, your issue is usually one of:

* event doesn’t bubble (needs `capture:true`)
* you changed the delegation root
* passive defaults (see next FAQ)

---

## **Q5 — Why doesn’t `preventDefault()` work on `wheel` / `touchmove` with delegated listeners?**

Because the delegated root listeners are configured as **passive** for certain event types by default:

* `touchstart`, `touchmove`, `wheel`, `pointermove` 

Passive listeners cannot cancel scrolling.

### Fix: use direct listener + `passive:false`

```js
ron(el, "wheel", {
  delegate: false,
  passive: false,
  handler(e) {
    e.preventDefault();
    // ...
  }
});
```

> Note
> In delegated mode, the root listener’s `passive` behavior is determined by the built-in allowlist, not by your per-binding `spec.passive`.

---

## **Q6 — Can `ron()` reactively enable/disable an event binding?**

Yes. Use `spec.when`.

* If `when` is omitted → enabled
* If `when` is a signal → enabled when the signal returns truthy
* If `when` is a plain value → enabled when truthy 

Example:

```js
ron(btn, "click", {
  handler: () => console.log("clicked"),
  when: () => enabledSignal(),  // or when: enabledSignal if it’s a signal function
});
```

---

## **Q7 — Can `ron()` reactively swap the handler function?**

Yes. `spec.handler` can be:

* a function
* a signal (or signal-like) that returns a function 

However, there is an important practical distinction:

### ✅ Best practice: keep delegation enabled

With delegation (default), updating the handler updates the per-element registry entry used by the delegated dispatcher.

### ⚠️ Gotcha: `delegate:false` or `outside:true` + changing handlers

In non-delegated paths (`delegate:false` or `outside:true`), each “attach” can add a new DOM listener, and those listeners are removed on `disposeOnBind(el)`.

So for stability:

* prefer delegation
* or keep handler identity stable
* and always dispose on unmount

---

## **Q8 — What does `outside: true` really do?**

`outside:true` changes semantics:

* it attaches a listener on a root (default delegation root or `delegateRoot`)
* it triggers your handler only when the event target is **not contained** by `el` 

It does **not** use the delegated target set. It’s effectively “click outside” (or “event outside”) support.

Example:

```js
ron(panel, "click", {
  outside: true,
  handler() { closePanel(); }
});
```

> Note
> The outside listener is always attached with `capture:false` in this implementation.

---

## **Q9 — Is `rbind()` safe against XSS by default?**

**Text bindings are safe by default.**

If you bind text (or use legacy `r-bind`), the module writes to `textContent`, not HTML. 

But you can still create unsafe sinks if you bind to dangerous keys:

* `rbind(el, "innerHTML", untrustedString)` (property write)
* `rbind(el, "attr:onclick", untrustedString)` (inline handler attribute)
* `rbind(el, "attr:href", untrustedUrl)` (unsafe URL schemes)

### Safe pattern for user content

```js
rbind(el, "textContent", () => userSuppliedText);
```

### Hardened URL pattern

Use an allowlist sanitizer before binding to `href/src`.

---

## **Q10 — What’s the difference between `attr:*` and `prop:*`?**

* `attr:name` forces `setAttribute/removeAttribute`
* `prop:name` forces property assignment (same path as value-like bindings)

If you don’t specify:

* it prefers property if `name in el`, otherwise attribute 

Examples:

```js
rbind(a, "attr:href", () => "/profile");     // attribute
rbind(input, "prop:value", () => "hello");   // property
rbind(div, "title", () => "tooltip");        // property if exists, else attribute
```

---

## **Q11 — How do I bind classes in a “reactive-friendly” way?**

Use `rbind(el, "class", source)`.

It accepts:

* string: `"a b c"`
* array: `["a", "b"]`
* Set: `new Set(["a"])`
* object-map: `{ active: true, disabled: false }` 

Recommended pattern (most predictable diffs):

```js
rbind(el, "class", () => ({
  active: isActive(),
  disabled: !isActive(),
}));
```

Because it diff-applies class changes rather than rewriting everything.

---

## **Q12 — How do I bind styles without thrashing the DOM?**

Use `rbind(el, "style", source)`.

Supported forms:

* `null` → remove previously tracked style properties
* string → sets `el.style.cssText`
* object → per-key diff via `setProperty/removeProperty` 

Recommended (object form):

```js
rbind(el, "style", () => ({
  opacity: isOpen() ? 1 : 0,
  transform: isOpen() ? "scale(1)" : "scale(0.98)",
}));
```

---

## **Q13 — Can I bind `dataset.*` and `aria-*`?**

Yes.

* `dataset.foo` binds `el.dataset.foo`
* `aria-*` binds via `setAttribute/removeAttribute` 

Examples:

```js
rbind(el, "dataset.userId", () => userId());
rbind(el, "aria-expanded", () => (isOpen() ? "true" : "false"));
```

---

## **Q14 — How do I create a custom binder?**

Use `registerBinder(matcher, binderFn)`.

* `matcher`: string | RegExp | `(key) => boolean`
* `binderFn(el, key, getValue, ctx) -> disposer()` 

> Note
> The binder list is searched from the end: **last registered wins**.

### Example: `rbind(el, "textUpper", ...)`

```js
import { registerBinder, rbind } from "./directives-on-bind.js";

registerBinder("textUpper", (el, _key, get) => {
  // binder must return a disposer
  const stop = rxEffect(() => {
    const v = get();
    el.textContent = String(v ?? "").toUpperCase();
  }, [get]);

  return () => stop();
});

// usage
rbind(el, "textUpper", () => "hello"); // → "HELLO"
```

---

## **Q15 — Can I register a custom event modifier like `oncePerSecond`?**

You can register modifiers via `registerEventModifier(name, wrap)`. 

### ✅ What is confirmed to work

* Overriding built-in modifier names (e.g. replace `"stop"` behavior) because the module calls `MODS.get("stop")`, etc.

### ⚠️ Current limitation in this implementation

Custom modifier flags are only applied if the internal `opt` object has a property of the same name. The internal `opt` is built from a fixed set of keys (`stop`, `prevent`, `self`, `outside`, `meta/alt/shift/ctrl`, `key`, `code`, `button`, `throttleMs`, `debounceMs`, etc.). New modifier flags are not forwarded into `opt`, so “brand-new” modifier toggles generally won’t activate via `{ myMod:true }` alone. 

### Practical workaround

* Use throttle/debounce (built-in) where possible.
* Or wrap the handler yourself before passing it into `ron()`.

---

## **Q16 — I removed elements from the DOM. Why am I leaking memory / behavior?**

Because this module’s cleanup is explicit and element-scoped:

* Event target membership (delegation) and effect disposers are cleaned up by `disposeOnBind(el)` 

### Rule

✅ **Call `disposeOnBind(el)` when you unmount/remove nodes** (or call the `unbind()` returned from `compileOnBind`).

Example:

```js
const el = document.getElementById("row-1");

// ... you had bound events/bindings ...

el.remove();
disposeOnBind(el);
```

---

## **Q17 — What exactly does `compileOnBind(root, ctx)` do—and should I use it?**

It’s a **legacy back-compat scanner** that:

* walks `root` + `querySelectorAll('*')`
* binds:

  * `r-on` and `r-on:*` (events)
  * `r-bind` and `r-bind:*` (bindings)
* uses attribute values as **keys into `ctx`** (not expressions)
* removes those attributes
* marks elements with `_rnr_onbind_bound = true`
* returns an `unbind()` function that calls `disposeOnBind(el)` for each bound element 

### Should you use it?

* ✅ Use it only for legacy markup or minimal hydration glue.
* ❌ Don’t use it as your primary directive compiler if you have a modern full directive scanner elsewhere.

> Warning
> Do not run `compileOnBind()` on untrusted/user-generated HTML. It can wire privileged functions from `ctx` onto attacker-controlled markup.

---

# **3. Summary**

If you remember just five things:

1. **DOM writes are scheduled**, so “immediate” updates often happen next tick.
2. **Delegation is default**, so listeners may not appear on elements directly.
3. **Passive defaults** exist for scroll-like events in delegated mode.
4. **Prefer safe sinks** (`textContent`) for any user content.
5. **Dispose on unmount** with `disposeOnBind(el)` (or `unbind()` from `compileOnBind`). 

---

Reply: **“Begin Chapter 13”** to continue.
