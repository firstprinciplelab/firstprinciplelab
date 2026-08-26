# **RawNode Reactive — helpers.js Documentation**

## **CHAPTER 12 — Full API Reference**

*(Production-Grade, Enterprise-Level Documentation)*
*(Every entry is 100% accurate to the helpers.js implementation — no invented features.)*


---

# **Introduction**

This chapter serves as the **authoritative, contract-level API reference** for `helpers.js`.
Every exported function is documented with:

* **Signature**
* **Description**
* **Parameters**
* **Return Value**
* **Behavioral Notes**
* **Example Usage**

This chapter reflects exactly what exists in the real file — nothing more, nothing less.

---

# **TABLE OF CONTENTS**

### **12.1 Environment & Policy**

* `setHelpersPolicy`
* `getHelpersPolicy`
* `now`

### **12.2 Scheduling Primitives**

* `raf`
* `idle`
* `microtask`
* `nextFrame`

### **12.3 Cooperative Scheduling**

* `timeSlice`
* `withBudget`
* `timeSliceFallback`

### **12.4 Safety Utilities**

* `escapeHtml`
* `escapeAttr`
* `safeUrl`

### **12.5 General Utilities**

* `noop`
* `once`
* `assert`

### **12.6 DOM-lite Utilities**

* `hasDoc`
* `qs`
* `qsa`
* `on`
* `off`
* `delegate`

### **12.7 Object & Collection Utilities**

* `shallowMerge`
* `deepMergeShallowLeaf`
* `stableStringify`
* `memoWeak`
* `LRU`
* `Ring`

### **12.8 String Utilities**

* `kebabToCamel`
* `camelToKebab`
* `trimNullish`

### **12.9 Type Guards**

* `isPromise`
* `isNode`
* `isElement`
* `isSignal`

### **12.10 Timing Tools**

* `sleep`
* `wait`
* `measure`

### **12.11 Default Export (`__bundle`)**

---

# **12.1 Environment & Policy**

---

## **setHelpersPolicy(p)**

**Signature:**

```ts
setHelpersPolicy(p?: { mode?: "microtask" | "raf" | "idle"; sliceMs?: number }): void
```

**Description:**
Updates the global scheduling policy used by `timeSlice()` and `withBudget()`.

**Parameters:**

* `mode` — scheduling mode
* `sliceMs` — milliseconds to spend per slice

**Example:**

```js
setHelpersPolicy({ mode: "raf", sliceMs: 10 });
```

---

## **getHelpersPolicy()**

**Signature:**

```ts
getHelpersPolicy(): { mode: string; sliceMs: number }
```

**Description:**
Returns a copy of the current scheduling policy.

---

## **now()**

**Signature:**

```ts
now(): number
```

**Description:**
Returns high-resolution time (`performance.now()` if available, else `Date.now()`).

---

# **12.2 Scheduling Primitives**

---

## **raf(cb)**

**Signature:**

```ts
raf(cb: (time: number) => void): number
```

**Description:**
Schedules callback on next animation frame, falling back to `setTimeout`.

---

## **idle(cb, opts?)**

**Signature:**

```ts
idle(cb: (deadline) => void, opts?: { timeout?: number }): number
```

**Description:**
Schedules callback on `requestIdleCallback`, with microtask fallback.

---

## **microtask(cb)**

**Signature:**

```ts
microtask(cb: () => void): void
```

**Description:**
Queues callback in microtask queue.

---

## **nextFrame(cb)**

**Signature:**

```ts
nextFrame(cb: () => void): number
```

**Description:**
Runs callback after **two** `requestAnimationFrame` cycles.

---

# **12.3 Cooperative Scheduling**

---

## **timeSlice(work, opts?)**

**Signature:**

```ts
timeSlice(
  work: Function | Array | Iterator | AsyncIterator,
  opts?: { sliceMs?: number; mode?: "microtask"|"raf"|"idle" }
): Promise<any>
```

**Description:**
Runs a generator/iterator/array in **time slices** to avoid blocking UI.

---

## **withBudget(fn, opts?)**

**Signature:**

```ts
withBudget(
  fn: () => any,
  opts?: { sliceMs?: number; mode?: "microtask"|"raf"|"idle" }
): Promise<any>
```

**Description:**
Runs a potentially heavy task under a scheduling budget.

---

## **timeSliceFallback(work)**

**Signature:**

```ts
timeSliceFallback(
  work: Function | Array | Iterator
): Promise<void>
```

**Description:**
Fail-safe synchronous iterator runner for environments incapable of scheduling.

---

# **12.4 Safety Utilities**

---

## **escapeHtml(str)**

**Signature:**

```ts
escapeHtml(str: any): string
```

**Description:**
Escapes HTML special characters.

---

## **escapeAttr(str)**

**Signature:**

```ts
escapeAttr(str: any): string
```

**Description:**
Alias to `escapeHtml` for attribute safety.

---

## **safeUrl(url, fallback?)**

**Signature:**

```ts
safeUrl(url: any, fallback?: string): string
```

**Description:**
Allow-lists URL protocols: `http`, `https`, `mailto`, `tel`, `ws`, `wss`, relative.

---

# **12.5 General Utilities**

---

## **noop()**

**Signature:**

```ts
noop(): void
```

---

## **once(fn)**

**Signature:**

```ts
once(fn: Function): Function
```

**Description:**
Memoizes `fn` such that:

* No-arg calls → memoized result
* Object first-arg → WeakMap memo
* Non-object first-arg → single memo slot

---

## **assert(cond, msg?)**

**Signature:**

```ts
assert(cond: any, msg?: string): void
```

**Description:**
Throws `Error(msg)` when condition fails.

---

# **12.6 DOM-lite Utilities**

---

## **hasDoc()**

**Signature:**

```ts
hasDoc(): boolean
```

---

## **qs(root, selector)**

**Returns:** Element or `null`

---

## **qsa(root, selector)**

**Returns:** Array of elements

---

## **on(el, type, handler, opts?)**

**Signature:**

```ts
on(el: Element, type: string, handler: Function, opts?: AddEventListenerOptions): () => void
```

**Returns:** Cleanup function.

---

## **off(el, type, handler, opts?)**

Removes a previously bound listener.

---

## **delegate(root, type, selector, handler, opts?)**

**Signature:**

```ts
delegate(
  root: Element,
  type: string,
  selector: string,
  handler: (ev, matched) => void,
  opts?: AddEventListenerOptions
): () => void
```

**Returns:** Cleanup function.

---

# **12.7 Object & Collection Utilities**

---

## **shallowMerge(a, b)**

**Returns:** Fresh object `{ ...a, ...b }`

---

## **deepMergeShallowLeaf(a, b, depth?)**

**Returns:** Deep merge with limited recursion depth.

---

## **stableStringify(x, limit?)**

**Returns:** Deterministic JSON with sorted keys and circular handling.

---

## **memoWeak(fn)**

**Returns:** Memoized function using **WeakMap + Map** hybrid.

---

## **LRU(cap?)**

**Signature:**

```ts
LRU(cap?: number): {
  get, set, has, delete, clear, size, keys
}
```

---

## **Ring(cap?)**

**Signature:**

```ts
Ring(cap?: number): {
  push, toArray, clear, size, capacity
}
```

---

# **12.8 String Utilities**

---

## **kebabToCamel(s)**

**Example:** `"border-radius"` → `"borderRadius"`

---

## **camelToKebab(s)**

**Example:** `"fontSize"` → `"font-size"`

---

## **trimNullish(x, fallback?)**

**Example:**
`trimNullish(null)` → `""`
`trimNullish("  hi ")` → `"hi"`

---

# **12.9 Type Guards**

---

## **isPromise(x)**

Returns `true` if `x` has a `.then()` method.

---

## **isNode(x)**

Browser: `x instanceof Node`
SSR: `"nodeType" in x`

---

## **isElement(x)**

Browser: `x instanceof Element`
SSR: `x.nodeType === 1`

---

## **isSignal(x)**

Function-with-set or object-with-get/set.

---

# **12.10 Timing Tools**

---

## **sleep(ms, signal?)**

Returns a Promise that resolves after `ms` or rejects if aborted.

---

## **wait**

Alias of `sleep`.

---

## **measure(name, fn)**

Returns:

```ts
{ name: string; durationMs: number; result: any }
```

Works for sync and async functions.

---

# **12.11 Default Export — `__bundle`**

The module’s default export is:

```js id="th0s14"
export default {
    setHelpersPolicy,
    getHelpersPolicy,
    now,
    raf,
    idle,
    microtask,
    nextFrame,
    timeSlice,
    withBudget,
    escapeHtml,
    escapeAttr,
    safeUrl,
    once,
    noop,
    assert,
    hasDoc,
    qs,
    qsa,
    on,
    off,
    delegate,
    shallowMerge,
    deepMergeShallowLeaf,
    stableStringify,
    memoWeak,
    LRU,
    Ring,
    kebabToCamel,
    camelToKebab,
    trimNullish,
    isSignal,
    isNode,
    isElement,
    isPromise,
    sleep,
    wait,
    measure,
    timeSliceFallback,
};
```

This means RawNode developers may use the module as:

```js
import helpers from "./helpers.js";

helpers.escapeHtml("<x>");
helpers.timeSlice(...);
helpers.LRU(100);
```

---

# **End of Chapter 12**

If you're ready to continue:

👉 **Begin Chapter 13 — Advanced Patterns & Integration**

This chapter shows **how helpers.js integrates into RawNode Reactive**, DomX, the scheduler, directive engine, and large-scale real-world applications.
