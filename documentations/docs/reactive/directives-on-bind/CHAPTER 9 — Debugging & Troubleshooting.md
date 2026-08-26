# **RawNode Reactive — resources/assets/js/reactive/libs/directives-on-bind.js Documentation**

## **CHAPTER 9 — Debugging & Troubleshooting**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Debugging Philosophy for This Module**

`directives-on-bind.js` is deceptively “small” on the surface, but it hides two behaviors that heavily shape debugging:

1. **Non-blocking scheduling**
   Almost all DOM writes and many listener attach/detach operations are queued into a micro-queue and executed later (default: `queueMicrotask`). That means “I set it, why didn’t it change immediately?” is often explained by scheduling—not logic. ✅ Confirmed. 

2. **Silent failure in scheduled work**
   Queue execution (`flushQueue`) wraps each queued function in `try/catch` and **swallows errors**. If a scheduled DOM write throws, you may see **no stack trace** and only observe “it didn’t update.” ✅ Confirmed. 

> **Note**
> Your *event handlers* are not swallowed by `flushQueue` (they run from actual event dispatch). But **listener attachment** and **DOM mutations** scheduled via the micro-queue are swallowed if they throw. 

---

# **2. Fast Triage Checklist (90% of Bugs)**

Run this checklist before you go deeper.

## **2.1 Are you in a real browser DOM environment?**

This module directly uses DOM APIs (`addEventListener`, `classList`, `dataset`, etc.) and—critically—references `document` in places where it can throw in non-DOM runtimes. ✅ Confirmed (browser-oriented design). 

**Symptoms when not in browser:**

* `ReferenceError: document is not defined`
* bindings silently do nothing (because scheduled attach crashed and was swallowed)

**Fix:** call `ron()` / `rbind()` / `compileOnBind()` only on the client after DOM exists.

## **2.2 Do `rxEffect` and `isSignal` exist at runtime?**

This module calls `rxEffect(...)` for all reactivity, and it conditionally calls `isSignal(...)` to treat a value as a reactive signal. These identifiers are not defined inside this file, so they must be provided by your build/runtime. ✅ Confirmed (they’re referenced, not declared). 

**Symptoms when missing:**

* `ReferenceError: rxEffect is not defined`
* `ReferenceError: isSignal is not defined`

**Fix:** ensure your bundle/runtime provides them (import/inline/global binding depending on your build pipeline).

> **⚠️ Needs verification**
> Whether `globalThis.isSignal = ...` is sufficient depends on how your bundler/runtime resolves global bindings for ESM. The module itself gives no guarantee—only that the identifier must exist. 

## **2.3 Are you expecting immediate DOM updates?**

By design, DOM writes happen later via `scheduleBind(...)` (microtask/RAF/idle). ✅ Confirmed. 

**Fix:** after changing reactive state, wait one tick before asserting DOM:

```js
// Works when mode is the default ("microtask")
await Promise.resolve();

// Safer when you suspect large queues / RAF scheduling
await new Promise(r => setTimeout(r, 0));
```

## **2.4 Are you relying on DevTools “Event Listeners” on the element?**

`ron()` uses **delegation by default**, so the element may have *no direct listener* even though events work. ✅ Confirmed. 

**Fix:** inspect the delegation root (default `document`) rather than the node.

---

# **3. Troubleshooting Matrix (Symptom → Cause → Fix)**

| Symptom                                                        | Likely Cause                                                                                          | Fix                                                                                                                                                 |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Event never fires                                              | `handler` is not a function (e.g. wrong `ctx` key in `compileOnBind`)                                 | Ensure `ctx[val]` resolves to a function (or signal that returns a function).                                                                       |
| Event fires sometimes / “lags”                                 | Listener attach happens in scheduled queue                                                            | Wait a microtask/turn before testing dispatch; don’t attach then instantly click programmatically in same tick.                                     |
| `preventDefault()` “doesn’t work” on `wheel` / `touchmove`     | Delegated listeners are always passive for certain event types                                        | For those events, use `delegate:false` and set `passive:false`.                                                                                     |
| Browser warns about passive listener when using `prevent:true` | Default passive is true for certain types unless overridden                                           | Set `{ passive:false }` (and consider `{ delegate:false }` for delegated cases).                                                                    |
| `prevent:true` triggers even when `key` filter fails           | Modifier wrapping order: `prevent` is applied outside filters                                         | Move `preventDefault()` into your handler conditionally.                                                                                            |
| Delegated event doesn’t fire for `focus` / `blur`              | Those events don’t bubble                                                                             | Use `{ capture:true }` (delegation supports capture).                                                                                               |
| `outside:true` behaves “weird” with capture                    | Outside listeners always attach with `capture:false`                                                  | Don’t expect capture semantics on `outside`; implement custom root capture manually if needed.                                                      |
| You registered a custom event modifier but it never runs       | Only options present on the internal `opt` object can activate modifiers                              | You can override built-in modifier names (e.g. `stop`), but new modifier flags won’t be forwarded.                                                  |
| Binding updates don’t show up immediately                      | DOM writes are scheduled                                                                              | Wait for a tick (`await Promise.resolve()` / `setTimeout(0)`).                                                                                      |
| Binding works but reading the HTML attribute shows old value   | Many bindings write properties, not attributes (`value` is a big one)                                 | Use `attr:name` when you truly need the attribute. Otherwise read the property.                                                                     |
| Checkbox binding doesn’t reflect in the UI                     | You used `attr:checked` instead of `checked`                                                          | Use `checked` or `prop:checked` (the built-in `checked` path sets both prop + attribute).                                                           |
| Memory leak after node removal                                 | `disposeOnBind(el)` wasn’t called for removed nodes (especially important for delegation target sets) | Always dispose on unmount; `compileOnBind(...)` returns `unbind()` that does this.                                                                  |
| `compileOnBind()` doesn’t re-bind after first run              | It marks elements with `_rnr_onbind_bound` and removes attributes                                     | Use it only for “one-time legacy compilation”; for rebind you need new nodes or remove the flag and re-add attrs.                                   |
| Nothing happens and no errors appear                           | A scheduled function threw, but errors are swallowed in the queue                                     | Temporarily switch strategy: wrap your getter/handler with logs; reduce queue size; or use custom binder that mutates synchronously for diagnosis.  |

---

# **4. Debugging `r-on` Problems (Events)**

## **4.1 Confirm Which Binding Mode You’re Using**

By default:

* `delegate` is **on** unless `spec.delegate === false` ✅ Confirmed. 
* delegation installs a single root listener per `(type, capture, root)` combination ✅ Confirmed. 

### **Quick diagnostic: force direct listener**

If you suspect delegation issues:

```js
import { ron } from "./directives-on-bind.js";

ron(buttonEl, "click", {
  handler: (e) => console.log("direct click"),
  delegate: false,
});
```

If this works but delegation doesn’t, your issue is usually one of:

* wrong `delegateRoot`
* event doesn’t bubble (needs `capture:true`)
* passive delegation blocking prevention (see below)

✅ Confirmed: direct listeners use `el.addEventListener(...)` when `delegate:false`. 

---

## **4.2 Passive Delegation: The #1 “Why can’t I prevent scroll?” Bug**

Delegation uses:

* `passive: DEFAULT_PASSIVE.has(type)` on the root listener ✅ Confirmed 
* it does **not** use your `spec.passive` for the *delegated root listener* ✅ Confirmed 

That means:

```js
ron(el, "wheel", { handler, prevent: true }); // default delegate:true
```

…can still be passive at the root and therefore cannot cancel scrolling.

### **Fix: use direct + passive:false**

```js
ron(el, "wheel", {
  handler(e) {
    e.preventDefault();
    // ...
  },
  delegate: false,
  passive: false,
});
```

✅ Confirmed: `passive` is computed from `spec.passive` for direct listeners, but delegated listeners use `DEFAULT_PASSIVE` regardless.

---

## **4.3 Modifier Order Gotcha (stop/prevent happen “too early”)**

The modifier pipeline is applied in a specific order that can surprise you:

* key/code/button filters are wrapped
* then meta/alt/shift/ctrl/self/outside/stop/prevent wraps are applied
* meaning `prevent` and `stop` can run **even if** the key filter later rejects the event ✅ Confirmed. 

### **Fix: do stop/prevent inside the handler conditionally**

```js
ron(inputEl, "keydown", (e) => {
  if (e.key !== "Enter") return;
  e.preventDefault();
  e.stopPropagation();
  console.log("Enter pressed");
});
```

---

## **4.4 `outside:true` Debugging**

`outside:true` does **not** use delegation. It installs a root listener directly with:

* `capture:false` always
* `passive` from `spec.passive` or default-passive inference
* root = `spec.delegateRoot || DEFAULT_ROOT || document` ✅ Confirmed. 

If it’s not firing:

* confirm your root is correct
* confirm the event bubbles to the root (most do)
* confirm the target is not contained by `el`

✅ Confirmed: outside uses `!el.contains(target)` logic. 

---

# **5. Debugging `r-bind` Problems (Bindings)**

## **5.1 Debug “Property vs Attribute” Confusion**

Default behavior:

* if `name in el` → writes property (`el[name] = v`)
* else → writes/removes attribute ✅ Confirmed. 

### **Common pitfalls**

* `value` **property** updates, but `getAttribute("value")` may not change
* `checked` should be **property**, not just attribute

### **Fix: use explicit prefixes**

* `attr:href` to force attribute
* `prop:value` to force property
* use built-ins like `value`, `checked`, `disabled` for correct behavior

✅ Confirmed: `attr:` and `prop:` prefixes exist and are handled explicitly. 

---

## **5.2 Debug “My input cursor jumps”**

For `value`, the module tries to preserve selection when the element is active. ✅ Confirmed. 

If you still see jumps, it’s usually because:

* your reactive value changes on every keystroke and overwrites what the user typed
* you’re formatting (e.g. adding commas) while typing

**Fix pattern:** only format on blur, or gate updates when focused (outside this module).

---

## **5.3 Debugging `class` / `style` / `dataset.*` / `aria-*`**

These are implemented as registered binders. ✅ Confirmed. 

### `class`

Accepts string, array, Set, or `{name: boolean}`. ✅ Confirmed. 

**Bug pattern:** passing numbers/objects accidentally results in stringified class tokens.

### `style`

* `null` removes previous properties
* string sets `cssText`
* object sets properties via `style.setProperty(key, String(value))` ✅ Confirmed. 

**Bug pattern:** forgetting CSS units (`"12px"` vs `12`).

### `dataset.foo`

Uses `el.dataset[foo] = String(v)` and deletes on null. ✅ Confirmed. 

**Bug pattern:** using dashed dataset keys (`dataset.user-id`) instead of camelCase (`dataset.userId`).

---

# **6. Cleanup Bugs & Leak Hunting**

## **6.1 Know What Actually Gets Cleaned**

All cleanup is stored per element in a `WeakMap` and executed by `disposeOnBind(el)`. ✅ Confirmed. 

This includes:

* effect disposers returned by `rxEffect(...)`
* event detachers (direct, delegated target removal, outside removal)
* debounce timer cleanup functions

✅ Confirmed: `disposeOnBind(el)` runs all stored disposers and clears the entry. 

---

## **6.2 The Golden Rule**

> **Warning**
> If you remove DOM nodes without calling `disposeOnBind(el)`, delegated event targets can remain in internal sets, keeping nodes alive longer than expected.

This is especially relevant for:

* custom mount/unmount systems
* DOM morphing
* “replace innerHTML” patterns

**Fix:** always dispose on unmount.

### **If you use `compileOnBind()`**

Use the returned `unbind()`:

```js
import { compileOnBind } from "./directives-on-bind.js";

const unbind = compileOnBind(root, ctx);

// later, when the subtree is removed or replaced:
unbind();
```

✅ Confirmed: `compileOnBind` tracks bound nodes and returns an `unbind()` that calls `disposeOnBind` for each. 

---

# **7. Instrumentation Patterns (There Are No Built-In Logs)**

This module emits no events and contains no logging hooks. ✅ Confirmed (no exports/events/log calls in file). 

So debugging is best done via **wrapping your inputs**.

## **7.1 Trace a Binding by Wrapping the Getter**

```js
import { rbind } from "./directives-on-bind.js";

rbind(el, "textContent", () => {
  const v = someSignal();     // or any getter
  console.debug("[bind:textContent]", v);
  return v;
});
```

✅ Confirmed: `rbind` accepts a function source and calls it as `get()`. 

---

## **7.2 Trace an Event Handler by Wrapping the Handler**

```js
import { ron } from "./directives-on-bind.js";

ron(el, "click", (e) => {
  console.debug("[click]", { target: e.target });
  // your real logic...
});
```

✅ Confirmed: passing a function becomes `{ handler: fn }` spec. 

---

## **7.3 Debug Scheduling: Force a Predictable Mode**

```js
import { setNonBlockingMode } from "./directives-on-bind.js";

// Best for debugging: simplest mental model
setNonBlockingMode("microtask");

// If you want DOM writes to line up with frames:
setNonBlockingMode("raf");
```

✅ Confirmed: supported modes are `'microtask'` (default), `'raf'`, and `'idle'` when `requestIdleCallback` exists. 

---

## **7.4 “My Custom Event Modifier Doesn’t Fire” Reality Check**

You *can* register event modifiers, but **new modifier flags are not forwarded into the internal `opt` object**, so you generally can’t enable new custom modifiers via `{ myMod:true }` in the current implementation. ✅ Confirmed.

**What *does* work:**

* overriding a built-in modifier name (e.g. replace `stop` behavior)
* manual wrapping in your handler

---

# **8. Summary (Debugging in One Page)**

* **Assume scheduling first.** DOM changes are queued and may not be visible until a tick. 
* **Assume delegation second.** If you don’t see a listener on the element, it may be delegated. 
* **Be aware of passive defaults.** Delegation is passive for `wheel/touchmove/...` and can block prevention. 
* **Dispose aggressively on unmount.** `disposeOnBind(el)` is the leak-prevention mechanism. 
* **Use wrapper logs.** There are no built-in logging hooks—wrap getters/handlers.

---

Reply: **“Begin Chapter 10”** to continue.
