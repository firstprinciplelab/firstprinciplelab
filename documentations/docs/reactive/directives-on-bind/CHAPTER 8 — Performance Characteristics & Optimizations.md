# **RawNode Reactive — resources/assets/js/reactive/libs/directives-on-bind.js Documentation**

## **CHAPTER 8 — Performance Characteristics & Optimizations**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Performance Mental Model (What This Module Optimizes For)**

`directives-on-bind.js` is designed around one core performance principle:

> **Reactive changes should not synchronously spam the DOM or event system.**

It achieves that with two primary strategies:

1. **Non-blocking, time-budgeted scheduling** for DOM writes and (re)binding work (via an internal global queue). 
2. **Event delegation by default**, so you don’t attach thousands of listeners in large UIs. 

Everything else (binder registry, class/style diffing, timer cleanup) is built to support those strategies.

---

# **2. Non-Blocking Micro-Queue (DOM writes & rebind work)**

## **2.1 What gets queued (and why)**

Most “expensive” actions in this module are **scheduled** instead of executed immediately:

* `rbind(...)` updates typically do: `rxEffect(...)` → `scheduleBind(() => DOM write)` 
* `ron(...)` does: `rxEffect(...)` → `scheduleBind(() => attach/detach binding)` 

This reduces layout thrash, allows multiple reactive changes to coalesce, and prevents long tasks.

---

## **2.2 Time budget and slicing behavior**

Queue flushing uses a **time budget**:

* Default budget: **~7ms**
* If running under `requestIdleCallback`, it uses `deadline.timeRemaining()` (min 1ms)
* If budget is exceeded, it yields and schedules another tick until the queue drains 

### **What this means in practice**

* If 500 reactive bindings update at once, the UI is less likely to freeze.
* Updates may take multiple slices to finish, especially in `idle` mode.

---

## **2.3 Mode selection: latency vs smoothness**

`setNonBlockingMode(mode)` supports:

* `"microtask"` (default): fastest “paint soon” behavior
* `"raf"`: frame-aligned flush (good for animation-heavy UI)
* `"idle"`: idle-time flush (only when `requestIdleCallback` exists; else falls back) 

### Recommended performance presets

| App behavior                          | Recommended mode | Why                           |
| ------------------------------------- | ---------------- | ----------------------------- |
| Forms / validation / instant feedback | `"microtask"`    | Lowest latency                |
| Transitions, class/style heavy UI     | `"raf"`          | Smoother frame pacing         |
| Background-heavy pages                | `"idle"`         | Best main-thread friendliness |

> Tip
> If you ever notice “micro stutters” during large class/style updates, switching to `"raf"` is usually the first lever to try. 

---

# **3. Event System Performance**

## **3.1 Default behavior: delegation-first**

`ron(...)` defaults to `delegate !== false`, meaning:

* One root listener per `(eventType, capture)` pair
* A `Set<Element>` tracks which elements are “targets” for that event type
* Dispatch walks the event path and triggers handlers for elements in the target set 

This is the single biggest scalability win of the module.

---

## **3.2 Big-O characteristics (delegated mode)**

### **Per binding**

* Add/remove target element: **O(1)** (`Set.add` / `Set.delete`) 

### **Per event dispatch**

Dispatch walks `composedPath()` (or parent chain fallback) and does:

* For each node in path: membership check in `targets` set: **O(1)**
* So total: **O(depth of event path)** per event 

In real apps, event path depth is usually small (dozens at most). That makes delegated events very predictable.

---

## **3.3 One delegated listener per type (per root)**

Delegation listeners are keyed by:

* `captureFlag|eventType`
* and are also root-sensitive (if root changes, a different listener record is created) 

### Optimization takeaway

* Prefer setting delegation root **once** (startup).
* Use `delegateRoot` per binding only for special subtrees (modals, portals).

---

## **3.4 Passive listeners and scroll performance**

The module has a built-in passive allowlist:

`touchstart`, `touchmove`, `wheel`, `pointermove` 

* Delegated listeners always use `passive: DEFAULT_PASSIVE.has(type)`
* Direct listeners can override `passive` via spec
* “outside” listeners honor `passive` 

### Optimization takeaway

For scroll/gesture events:

* Delegation is already “passive-aware” via the default set.
* If you need non-passive behavior for a specific element, use `delegate: false` and set `passive: false` (carefully).

---

## **3.5 Modifier wrapper cost**

Event modifiers are implemented by wrapping the handler function multiple times:

* Base handler is called as `base.call(el, e)`
* Then wrappers apply throttle/debounce, filters (`key`, `code`, `button`), then boolean modifiers (`meta`, `self`, `stop`, etc.) 

### Performance notes

* Most wrappers are extremely cheap (a couple of comparisons).
* `debounceMs` uses a timer and can reduce work drastically on high-frequency events. 
* `throttleMs` uses a `Date.now()` check and is also very cheap. 

> Tip
> For high-frequency events, throttle/debounce is usually a bigger win than switching delegation modes.

---

# **4. Binding System Performance (`rbind`)**

## **4.1 Binder lookup is “last registered wins”**

Custom binders are stored in an array, and lookup scans from the end:

* Find binder cost: **O(#registered binders)** worst case 

### Optimization takeaway

* Keep the binder registry small and intentional.
* Put your most commonly hit binders last (since search is from the end).

---

## **4.2 Built-in binder performance**

### **`class` binder**

* Normalizes the value to a `Set` (string split, array/set conversion, or object-map)
* Diffs previous set vs next set:

  * `prev.forEach(remove missing)` + `next.forEach(add missing)`
* Complexity: **O(prevClasses + nextClasses)** 

This is a good tradeoff: predictable and typically small.

### **`style` binder**

Supports:

* `null` → removes previously known keys
* string → assigns `cssText`
* object → diffs per key and removes missing keys

Complexity:

* In object mode: **O(#nextKeys + #prevKeys)** 

> Tip
> If your style object has 100+ keys and updates frequently, consider splitting style into multiple smaller bindings (e.g., bind a CSS variable instead), or move to class-based styling.

### **`dataset.*` binder**

* One dataset write per update: **O(1)** 

### **`aria-*` binder**

* One attribute set/remove per update: **O(1)** 

### **`value` binder (inputs)**

* Avoids rewriting if value is unchanged
* If input is focused and selection APIs exist, it snapshots selection and restores it
* This prevents cursor jumps at the cost of a few property reads/writes 

---

## **4.3 Default property-vs-attribute rule**

For generic keys (not `attr:` / `prop:` / built-ins), binding does:

* If `name in el` → set property
* Else set/remove attribute based on nullish value 

### Performance implication

Property writes are typically faster than attribute writes, but the real benefit is correctness and predictability.

**Optimization takeaway**

* Use `prop:*` / `attr:*` when you know what you want. It avoids ambiguity checks and avoids accidentally triggering attribute reflection work.

---

# **5. Memory Characteristics & Leak Avoidance**

This module uses several registries:

* `DISPOSERS`: `WeakMap<Element, Function[]>` for per-node cleanup 
* `EVENT_REG`: `WeakMap<Element, Map<type, entry>>` for event handler bookkeeping 
* Delegation: per-type `targets:Set<Element>` stored in `PER_TYPE` map 

## **5.1 WeakMap good news**

Anything stored *only* in a `WeakMap` does not prevent garbage collection.

So `DISPOSERS` and `EVENT_REG` don’t inherently leak nodes *as long as you don’t keep other strong references elsewhere*.

## **5.2 Strong reference risk: delegation `targets:Set<Element>`**

A `Set<Element>` holds strong references.

That means:

> If you remove an element from the DOM but never call `disposeOnBind(el)`, that element can remain in the delegation target set.

The module **does** register a disposer that deletes targets for delegated bindings, but that disposer runs only when you call `disposeOnBind(el)` (or `compileOnBind`’s `unbind()`). 

### Optimization (and safety) rule

✅ **Always dispose bindings for nodes you remove.**

```js
el.remove();
disposeOnBind(el);
```

---

## **5.3 Direct & outside listeners: understand the tradeoff**

When `delegate: false` or `outside: true`, `ron(...)` attaches real DOM listeners (`addEventListener`) and registers a disposer to remove them on disposal. 

### Important nuance (performance + correctness)

`ron(...)` is reactive: it re-evaluates `handler` and `when`, and schedules `attach(handler, enabled)`.

`attach()` calls `detach()` first, but `detach()` only clears timers and registry entries (it does not remove previously attached direct/outside listeners immediately). Those listeners are removed when the disposer runs via `disposeOnBind(el)`. 

**Optimization takeaway**

* Prefer delegation (default) unless you have a strong reason not to.
* If you must use `delegate:false` or `outside:true`, avoid frequently changing the handler function identity; keep it stable.

---

# **6. `compileOnBind` Scan Cost (Legacy)**

`compileOnBind(root, ctx)` does:

* Builds an element list: root + `root.querySelectorAll('*')`
* Iterates all elements
* Iterates attributes twice (once for r-on, once for r-bind)
* Removes processed attributes
* Marks elements with `el._rnr_onbind_bound = true` 

### Big-O

* Node scan: **O(N)** for N elements
* Attribute scan: **O(totalAttributes)**

### Optimization takeaway

* Use `compileOnBind` only during hydration/boot or for truly legacy surfaces.
* Modern directive compilation should happen elsewhere; `compileOnBind` is intentionally minimal.

---

# **7. Optimization Checklist (Practical, Repeatable Wins)**

## **7.1 Prefer delegation for scale**

✅ Best for:

* large lists
* repeating UI items
* table rows/cards/grids

```js
ron(itemEl, "click", { handler });
```

Avoid:

```js
ron(itemEl, "click", { delegate: false, handler }); // unless necessary
```

Because delegation yields:

* fewer listeners
* cheaper teardown (remove from set)
* predictable per-event work 

---

## **7.2 Scope delegation root for micro-apps**

If you embed RawNode widgets in a big page, set a smaller root:

```js
setEventDelegationRoot(document.getElementById("widget-root"));
```

This can reduce event path work and isolate listeners. 

---

## **7.3 Choose the right scheduling mode**

* `"microtask"` for snappy small UIs
* `"raf"` for UI with heavy class/style churn
* `"idle"` for background/low-priority updates 

---

## **7.4 Use object-map class binding for fast toggles**

Object-map class values avoid repeated string splitting and make diffs clean:

```js
rbind(el, "class", () => ({
  active: isActive(),
  disabled: !isActive(),
}));
```

This matches the binder’s strongest path. 

---

## **7.5 Keep binder registry small**

Each extra binder can increase lookup time. Prefer:

* few, precise matchers
* avoid overly broad regex matchers unless needed 

---

## **7.6 Dispose aggressively on unmount**

When nodes are removed:

* call `disposeOnBind(el)`
* if you used `compileOnBind`, call the returned `unbind()` 

This prevents:

* delegation target set retention
* lingering timers (debounce)
* lingering DOM listeners (direct/outside)

---

# **8. “Avoid This” List (Performance Anti-Patterns)**

## **8.1 Thousands of direct listeners**

Avoid:

```js
ron(li, "click", { delegate: false, handler() {} });
```

for a 10,000-row list.

Use default delegation instead. 

---

## **8.2 Rebinding unstable handler functions**

Avoid patterns where a reactive effect produces a *new function identity every run* (for direct/outside listeners especially). In those modes, repeated attach cycles can accumulate listeners until disposal. 

Best: keep handler identity stable.

---

## **8.3 Overusing style-object binding for large style maps**

If your `style` object contains many keys and updates frequently, you may end up doing large diffs many times per second. Prefer:

* class toggles
* CSS variables (bind one variable instead of many properties)
* splitting into multiple smaller bindings 

---

## **8.4 Unconditional `prevent` / `stop` on broad listeners**

Because modifiers are wrappers, `prevent`/`stop` can run even when other filters don’t match (depending on wrapper order). On global-ish handlers, prefer conditional logic inside `handler()` so the browser’s default behavior stays fast and normal. 

---

# **9. Summary**

Performance-wise, `directives-on-bind.js` is built to scale because:

* DOM writes are **queued and time-sliced** (microtask/raf/idle) 
* Events are **delegated by default**, reducing listener count and keeping dispatch predictable 
* Class/style binders perform controlled diffs instead of brute-force rewrites 
* Cleanup is explicit and powerful via `disposeOnBind(el)`—but you must use it to keep memory clean 

If you adopt three habits, you get “production-grade” behavior:

1. **Use delegation (default)**
2. **Use frame-aligned scheduling when UI churn is heavy**
3. **Dispose bindings on unmount**

---

Reply: **“Begin Chapter 9”** to continue.
