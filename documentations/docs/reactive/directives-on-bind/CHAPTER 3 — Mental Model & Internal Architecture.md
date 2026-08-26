# **RawNode Reactive — directives-on-bind.js Documentation**

## **CHAPTER 3 — Mental Model & Internal Architecture**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. The Mental Model in One Sentence**

`directives-on-bind.js` is a **reactivity-driven binder** that turns `r-on` (events) and `r-bind` (DOM updates) into:

1. **reactive effects** (so bindings update when state changes), and
2. **non-blocking scheduled work** (so DOM writes + event (re)attachment don’t freeze the UI), and
3. **element-scoped cleanup** (so everything can be torn down deterministically).

Core proof points are visible in the module’s internal scheduler + disposer registry + the way `ron()` / `rbind()` always register cleanup via `pushDispose()` and defer actual work via `scheduleBind()`. 

---

# **2. The Full Internal Flow**

This module has a very consistent lifecycle: **“reactive read → schedule work → apply DOM/event changes → store cleanup.”**

Here’s the end-to-end internal flow, including teardown:

```
(call ron / rbind / compileOnBind)
          |
          v
   rxEffect(...) runs
   (reads signals / dependencies)
          |
          v
 scheduleBind(fn) queues DOM/event work
          |
          v
 flushQueue() drains work within a time budget
          |
          v
DOM updates / listener attach/detach
          |
          v
pushDispose(el, disposer) registers per-element cleanup
          |
          v
disposeOnBind(el) runs all disposers later (manual or via compileOnBind unbind)
```

✅ Confirmed: `scheduleBind()` queues functions and `flushQueue()` processes them with a time budget (default 7ms). 
✅ Confirmed: `disposeOnBind(el)` executes every stored disposer for an element and clears the registry entry. 

---

# **3. Core Data Structures You Should Know**

Understanding the internals is mostly understanding these registries and queues:

## **3.1 Non-blocking scheduler**

* `NB_MODE`: `"microtask"` (default), `"raf"`, or `"idle"`
* `QUEUE`: Array of scheduled bind tasks (functions)
* `scheduleBind(fn)`: enqueue + schedule a flush tick
* `flushQueue(deadline)`: drain within a time budget; reschedule if tasks remain

✅ Confirmed: `flushQueue()` stops once it exceeds the budget and reschedules if `QUEUE` still has work. 

## **3.2 Per-element cleanup registry**

* `DISPOSERS`: `WeakMap<Element, Function[]>`
* `pushDispose(el, fn)`: append cleanup function to that element’s list
* `disposeOnBind(el)`: run all, then delete entry

✅ Confirmed: stored cleanup is **element-scoped** via `WeakMap` (GC-friendly) and safe (errors swallowed). 

## **3.3 Event binding engine registries**

* `EVENT_REG`: `WeakMap<Element, Map<eventType, { wrapped, timers }>>`
  This is the per-element event store for `ron()`.

* `PER_TYPE`: `Map<cap|type, { root, listener, targets:Set<Element> }>`
  This is the **delegation layer**, shared per event type.

* `DEFAULT_ROOT`: default delegation root (document when available)

* `MODS`: `Map<modifierName, wrapFn>` for built-in and plugin modifiers

✅ Confirmed: delegation stores a `targets:Set<Element>` per `(capture, type)`. 
✅ Confirmed: built-in modifiers are registered into `MODS` (stop/prevent/self/outside/key/code/button/meta/alt/shift/ctrl). 

## **3.4 Binding engine registry**

* `BINDERS`: Array of `{ m, fn }`

  * `m` is matcher: string | RegExp | (key)=>boolean
  * lookup is last-in-wins (reverse scan)

✅ Confirmed: `findBinder()` searches from the end, so later registrations override earlier ones. 

---

# **4. The Non‑Blocking Scheduler (Why It Exists, How It Behaves)**

The scheduler is intentionally simple: it’s a micro-queue with cooperative time-slicing.

## **4.1 What “non-blocking” means here**

When a binding changes (or a `ron()` handler toggles), the actual DOM/event side effects are *not applied immediately*.

Instead:

* the reactive effect runs,
* it enqueues a task via `scheduleBind(() => ...)`,
* the queue flush runs later, in a microtask / rAF / idle callback.

✅ Confirmed: `scheduleBind(fn)` pushes into `QUEUE` and only schedules a tick when the queue transitions from empty → non-empty. 

## **4.2 Modes: `microtask` vs `raf` vs `idle`**

* **`microtask` (default)**
  Uses `queueMicrotask` (or Promise fallback) to flush soon. 

* **`raf`**
  Schedules: `requestAnimationFrame(() => queueMicrotask(flushQueue))`
  Meaning: wait for the next frame, then flush in a microtask. 

* **`idle`** *(only if `requestIdleCallback` exists)*
  Uses `requestIdleCallback(flushQueue, { timeout: 16 })`. 

✅ Confirmed: `setNonBlockingMode(mode)` falls back to `"microtask"` unless mode is `"raf"` or `"idle"` with `requestIdleCallback` available. 

> **Warning**
> Because DOM writes and event attachment are scheduled, **bindings may not be visible synchronously** right after calling `rbind()` / `ron()`. The earliest they’ll apply is the next scheduled flush (typically a microtask). This is not a bug—this module is designed to batch work. 

## **4.3 The time-slice budget**

`flushQueue()` uses:

* 7ms default budget, or
* `deadline.timeRemaining()` when called from `requestIdleCallback`.

✅ Confirmed: the budget stops flush loops from becoming long tasks, and remaining tasks reschedule another tick. 

---

# **5. Cleanup Model (Disposal Registry as the “Unbind” Backbone)**

Bindings are only “safe” in a reactive system if they clean up.

This module enforces cleanup by making **every binder/event binder register disposers** via `pushDispose(el, fn)`.

## **5.1 What gets disposed**

Depending on what you use:

* event listeners (direct or delegated target membership)
* debounce timers (cancelled on detach/dispose)
* reactive effect disposers (returned by `rxEffect` wrappers)

✅ Confirmed: debounce’s cleanup hooks are collected into `bag.timers` and called during `detach()`. 

## **5.2 Disposal entrypoints**

* **`disposeOnBind(el)`** — you call it directly to tear down everything bound to that element. 
* **`compileOnBind(... )` returns `unbind()`** — calls `disposeOnBind(el)` for every bound element in its scan set. 

> **Tip**
> Treat `disposeOnBind(el)` as the **single authoritative teardown call** for everything created by `ron()` and `rbind()` on that element. If you build higher-level abstractions (components/views), call `disposeOnBind()` when unmounting. 

---

# **6. Event System Internals (`ron`)**

The event system is designed for:

* delegation by default (fast + fewer listeners)
* modifiers (built-in + plugin)
* reactive enable/disable (`when`)
* reactive handler swapping (`handler` can be signal-like)
* throttle/debounce
* “outside” semantics

## **6.1 Binding lifecycle: attach/detach driven by reactivity**

`ron()` wraps its attach logic inside a reactive effect:

1. compute the current handler
2. compute whether the binding is enabled
3. schedule the actual attach/detach as non-blocking work

✅ Confirmed: `rxEffect(() => { ... scheduleBind(() => attach(handler, enabled)) }, [spec.handler, spec.when])`. 

### **Why this matters**

If `spec.when` toggles false → true, `ron()` will remove and reattach listeners automatically.

## **6.2 Delegation architecture**

Delegation is centered around a single root listener **per event type + capture flag**:

* root listener receives every event of that type
* it walks `e.composedPath()` (or builds a parent chain fallback)
* for each element in the path, it checks whether that element is “registered” as a target
* if yes, it looks up the per-element wrapped handler and executes it

✅ Confirmed: `ensureDelegated()` builds the path, checks `targets.has(el)`, then looks up `EVENT_REG.get(el)` and executes `entry.wrapped(e)`. 
✅ Confirmed: if `e.cancelBubble` becomes true, the delegated loop breaks. 

### ASCII mental model of delegation

```
document (root listener)
    |
    v
event -> path = composedPath() / parent chain
    |
    v
for each el in path:
  if el in targets:
     handler = EVENT_REG.get(el).get(type)
     handler.wrapped(e)
     if e.cancelBubble: stop scanning
```

## **6.3 `outside` is special**

When `outside: true`, `ron()` *does not* use delegation targets.

Instead, it:

* attaches a listener directly to the root (capture=false)
* runs the wrapped handler, which includes the built-in `outside` filter:

  * only call base handler if `!el.contains(eventTarget)`

✅ Confirmed: “outside: listen on root (no capture), independent of delegation” branch. 
✅ Confirmed: built-in `outside` modifier checks `composedPath()[0]` or `e.target` and tests containment. 

> **Note**
> `outside` is implemented as **(1) root listener + (2) outside modifier filter**. It is not a “reverse delegation.” 

## **6.4 Modifier pipeline (order matters)**

`wrapHandler()` builds the final handler in layers:

1. bind `this` to `el`: `base.call(el, e)`
2. apply throttle/debounce if configured
3. apply explicit filters (`key`, `code`, `button`)
4. apply built-in boolean modifiers (`meta/alt/shift/ctrl/self/outside/stop/prevent`)
5. apply plugin modifiers for any extra option flags

✅ Confirmed: the modifier layering sequence is exactly this order. 

### Important gotcha: stop/prevent wrap “outside” of filters

Because `stop`/`prevent` are applied *after* key/code/self/outside filters in the wrapping chain, they become **outer wrappers**.

That means:

* `preventDefault()` may run even when `self` blocks the base handler.
* `stopPropagation()` may run even when `key` does not match.

✅ Confirmed by wrapper application ordering in `wrapHandler()`. 

> **Warning**
> If you combine `{ self: true, prevent: true }` on a delegated click handler, clicks on child nodes can still be prevented even though your base handler won’t run. This is a direct consequence of wrapper ordering. 

## **6.5 Passive behavior nuance (especially with delegation)**

* `ron()` computes `opt.passive` (defaulting to “passive for touchstart/touchmove/wheel/pointermove”). 
* But the delegated root listener is always registered with `{ passive: DEFAULT_PASSIVE.has(type) }` inside `ensureDelegated()`.

✅ Confirmed: delegated listener ignores `spec.passive` and uses `DEFAULT_PASSIVE.has(type)`. 

> **Warning**
> For delegated events, you **cannot override** passive mode via `spec.passive`. If you need `preventDefault()` on a default-passive event type (like `touchmove`), you may need `delegate: false` (direct listener) or use an “outside” style root listener with passive disabled. 

## **6.6 Delegation root caveat**

`ensureDelegated(type, capture, root)` caches the per-type listener in `PER_TYPE`, keyed by `(capture, type)`.

If you later call `ron()` with the same `(capture, type)` but a **different** root, `ensureDelegated()` replaces the `PER_TYPE` entry and adds a new listener to the new root—but the old root listener is not removed.

✅ Confirmed: `ensureDelegated()` calls `addEventListener(...)` and overwrites `PER_TYPE.set(key, rec)` but does not remove listeners from the old root. 

> **Best practice**
> Treat delegation root as **configuration**, not something you change dynamically. Set it once early (or consistently pass the same `delegateRoot`). 

---

# **7. Binding System Internals (`rbind`)**

Bindings are reactive, scheduled, and cleanup-driven—just like events.

## **7.1 Binder resolution: built-in vs custom**

`rbind()` resolves the binder in this order:

1. **custom binder** found by `findBinder(key)` (last registered wins)
2. shorthand text binding (`text` / `textContent` / empty key)
3. value-like (`value` / `checked` / `disabled`)
4. explicit attribute (`attr:name`)
5. explicit property (`prop:name`)
6. fallback: if `name in el` → property, else attribute

✅ Confirmed by `rbind()` branching logic. 

> **Note**
> The binder hook receives `ctx`, but `rbind()` currently passes `{}` (empty object). Don’t rely on binder context unless another compiler layer injects one. 

## **7.2 Built-in high-value binders (class/style/dataset/aria)**

### `class`

* input types: string, array, Set, `{className:boolean}`, fallback `String(v)`
* performs minimal diff:

  * remove classes present in previous but not in next
  * add classes present in next but not in previous

✅ Confirmed: class binder keeps `prev:Set`, calculates `next:Set`, and diffs via `classList.add/remove`. 

### `style`

* supports:

  * `null/undefined` → remove all previously-set properties
  * string → set `el.style.cssText`
  * object → set/remove individual CSS properties with `setProperty/removeProperty`

✅ Confirmed: style binder maintains `prev` object and updates per-key; removes keys no longer present. 

### `dataset.*`

* keys like `dataset.foo` map to `el.dataset.foo`
* `null/undefined` deletes the dataset key

✅ Confirmed: `delete el.dataset[dk]` when value is nullish. 

### `aria-*`

* keys like `aria-label` update attributes
* `null/undefined` removes the attribute

✅ Confirmed: aria binder calls `removeAttribute(key)` or `setAttribute(key, String(v))`. 

## **7.3 Value-like binding is UX-aware (`value`)**

`value` binding has a subtle feature: it tries to preserve cursor selection when the element is active.

✅ Confirmed: if `document.activeElement === el` and selectionStart exists, it stores selection range, sets value, then restores selection range. 

> **Tip**
> This is a huge quality-of-life behavior for controlled inputs: reactive updates won’t automatically “jump the cursor” in many common cases. 

---

# **8. Legacy Compiler (`compileOnBind`)**

`compileOnBind(root, ctx)` exists strictly for back-compat. It does a limited scan and wires only:

* `r-on` and `r-on:*`
* `r-bind` and `r-bind:*`

✅ Confirmed: it explicitly loops attributes and handles only those names. 

## **8.1 How it scans**

* accepts `Element` (nodeType 1) or `DocumentFragment` (nodeType 11)
* builds a list:

  * root itself (if element)
  * `root.querySelectorAll('*')` results (if supported)

✅ Confirmed: scan set construction is exactly this. 

## **8.2 How it prevents double-binding**

It sets a marker property:

* `el._rnr_onbind_bound = true`

✅ Confirmed: it skips elements already marked and marks elements where it bound something. 

## **8.3 What “context” means here**

For legacy directive values:

* attribute value is treated as a **key** into `ctx`
* e.g. `r-bind="title"` → uses `ctx["title"]`

For `r-on="something"`:

* if `ctx[something]` is an object: `{ click: ..., input: ... }` it binds those events
* if it’s a function: it binds it to `'click'` by default

✅ Confirmed: object → loop events; function → default click. 

---

# **9. External Integration Points (What This Module Assumes Exists)**

Even though this file contains no explicit imports, it relies on *reactivity primitives* being available in its runtime environment.

## **9.1 `rxEffect`**

⚠️ **Needs verification (external symbol)**

What the code *requires*:

* `rxEffect(fn, depsArray)` must exist
* it must return a disposer function `d` (or callable) that stops the effect
* it should rerun the effect when dependencies change (since deps arrays are provided)

✅ Confirmed: the module calls `rxEffect(..., [deps])` and later calls the returned disposer.  

## **9.2 `isSignal`**

⚠️ **Needs verification (external symbol)**

What the code *uses it for*:

* detect whether a handler source is signal-like
* if signal-like, call it to obtain the current handler

✅ Confirmed: `ron()` treats a function or signal-like source as `{ handler: source }`, and later reads handler and `when` by calling them if `isSignal(...)` is true. 

---

# **10. Summary**

After this chapter, you should have a stable “internal map” of the module:

* **Everything is driven by reactivity** (`rxEffect`)
* **Everything becomes scheduled work** (`scheduleBind` + `flushQueue`)
* **Everything is cleaned up per element** (`pushDispose` + `disposeOnBind`)
* Events are **delegated by default**, tracked by:

  * `PER_TYPE` (root listener + targets)
  * `EVENT_REG` (per-element wrapped handlers)
* Bindings are **key-resolved** and mostly implement:

  * “diff where possible” (`class`, `style`)
  * “property-first unless explicit attr” behavior
  * “input value UX preservation” for `value`

Next up, we’ll turn this architecture into *developer-facing usage* with minimal working examples and the module’s public contract in a way you can copy/paste safely.

---

Reply: **“Begin Chapter 4”** to continue.
