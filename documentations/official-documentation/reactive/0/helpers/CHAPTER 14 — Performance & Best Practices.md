# **RawNode Reactive — helpers.js Documentation**

## **CHAPTER 14 — Performance & Best Practices**

*(Production-Grade, Enterprise-Level Documentation)*
*(Everything grounded strictly in helpers.js real behavior — no invented APIs.)*


---

# **1. Introduction**

The utilities inside `helpers.js`—especially the scheduler, DOM-lite helpers, collection tools, and safety mechanisms—are not just conveniences.
They form the **performance backbone of RawNode Reactive**.

RawNode’s philosophy is:

> **Pure JavaScript + native browser APIs = maximum performance, zero dependency, zero unpredictability.**

This chapter distills the *best practices, tuning strategies, and anti-patterns* that ensure RawNode applications remain:

* Fast
* Responsive
* Predictable
* Scalable
* Memory-efficient
* UI-jank-free

Even under extreme workloads.

---

# **2. Scheduling Performance**

helpers.js manages all cooperative scheduling and non-blocking workloads within RawNode Reactive. Using it correctly ensures **smooth 60–120 FPS UIs**.

---

## **2.1 Choose the Correct Scheduling Mode**

RawNode exposes three scheduling modes:

### **`microtask` (default)**

* Fastest
* Most responsive
* Best for fine-grained reactive updates
* Can compete with painting if overused

### **`raf`**

* Frame-aligned
* Ideal for DOM-heavy workloads
* Best for list rendering and transitions

### **`idle`**

* Only runs when the browser is not busy
* Perfect for background tasks, cleanup, prefetching
* Not suitable for urgent updates

### **Best Practice**

```js
setHelpersPolicy({ mode: "raf", sliceMs: 8 });
```

For large lists or DOM-heavy transitions, `raf` is the superior choice.

---

## **2.2 Tune `sliceMs` for Your App’s Workload**

`sliceMs` determines how long each `timeSlice()` slice runs before yielding.

### Recommended values:

| Workload                      | sliceMs |
| ----------------------------- | ------- |
| Heavy DOM diffing             | 4–6ms   |
| Mixed workloads               | 7–12ms  |
| Aggressive background updates | 15–20ms |

### Too small?

* More yields
* Lower throughput
* Higher overhead

### Too large?

* UI stutters
* Missed frames
* Input latency jumps

### Optimal value:

**Between 6–10ms on most devices.**

---

## **2.3 Use `timeSlice()` for Any Loop > 2,000 Items**

If your UI or logic loops over more than ~2,000 iterations:

```js
await timeSlice(function* () {
    for (const item of items) {
        process(item);
        yield;
    }
});
```

This avoids:

* Long tasks
* Input delay
* Scroll jitter
* Layout thrashing
* Slow frame times

---

## **2.4 Use `withBudget()` When Handling Unknown or Heavy Computations**

`withBudget()` automatically detects whether a function returns:

* A generator
* An async generator
* An array

…or a regular return value.

### Best Practice:

```js
await withBudget(() => potentiallyHeavyWork());
```

It gives you **free scheduling protection** without architecting manual loops.

---

## **2.5 Use `nextFrame()` When Transitioning CSS Classes**

```js
el.classList.add("before");
await nextFrame();
el.classList.add("active");
```

This ensures:

* Styles are applied before animations start
* No layout flicker
* No skipped transition frames

---

# **3. DOM-lite Best Practices**

RawNode’s DOM-lite helpers (`on`, `off`, `delegate`, `qs`, `qsa`) are designed for stability and performance.

---

## **3.1 Prefer `delegate()` for Lists & Dynamic Content**

Instead of:

```js
items.forEach(el => on(el, "click", handler));
```

Use:

```js
delegate(listRoot, "click", ".item", handler);
```

Benefits:

* O(1) event binding regardless of item count
* No memory leaks
* Perfect for bindList() output
* SSR-safe

---

## **3.2 Always Use the Cleanup Function Returned by `on()`**

```js
const off = on(btn, "click", doSomething);
// later:
off();  // Prevent leaks
```

DomX does this automatically, but if using helpers.js directly, you must too.

---

## **3.3 Avoid Querying the DOM Repeatedly During Tight Loops**

This is bad:

```js
for (...) {
    qs(document, "#box").textContent = "x";
}
```

Better:

```js
const box = qs(document, "#box");
for (...) {
    box.textContent = "x";
}
```

---

# **4. Safety Utilities Performance Practices**

### **escapeHtml / escapeAttr**

These are extremely fast, but best practice is:

* Avoid calling in hot loops
* Pre-clean constant values
* Use only for user-provided or dynamic content

### **safeUrl**

Call only when binding untrusted URLs.

---

# **5. Object Utility Performance Practices**

helpers.js includes extremely optimized object utilities.

---

## **5.1 Prefer `shallowMerge` unless deep merging is required**

Deep merging—even RawNode’s limited-depth version—is more expensive.

Use shallow merges for:

* Config defaults
* Style overrides
* Attribute maps

---

## **5.2 Use `deepMergeShallowLeaf` for Predictable Depth**

Example common use:

```js
const final = deepMergeShallowLeaf(defaults, options, 1);
```

Depth of `1` or `2` is most optimal.

---

## **5.3 Use `stableStringify` for Hash Keys, Not Serialization**

Because:

* Stable stringify sorts keys
* Recursion and circular detection cost cycles
* Output is intended for *determinism*, not pretty-printing

Correct usage:

```js
const key = stableStringify(state);
cache.set(key, result);
```

Avoid:

```js
const html = stableStringify(hugeObject); // not ideal
```

---

## **5.4 Use `memoWeak` for Expensive Transformations**

Perfect when transforming objects:

```js
const normalize = memoWeak(obj => heavyNormalization(obj));
```

Best for:

* Template parsing
* Config building
* State maps

---

## **5.5 Use `LRU` for Bounded Caching**

```js
const cache = LRU(300);
```

Benefits:

* Predictable memory use
* Auto-eviction of stale entries

---

## **5.6 Use `Ring` for Recent History Tracking**

Useful for:

* Debug logs
* Frame timing deltas
* Recent user inputs
* Reactive change history

Ring buffers offer:

* O(1) writes
* Zero allocations after init

---

# **6. Type Guards: Performance Considerations**

### **isPromise**

Fast duck-typing: safe to call frequently, but avoid calling thousands of times inside loops unless necessary.

---

### **isNode / isElement**

In SSR:

* Uses structural checks (`nodeType`)
* Very small overhead

In Browser:

* Uses `instanceof`, extremely fast

---

### **isSignal**

Uses:

* Function-pattern detection
* Object-pattern detection

Minimize repeated checks by caching shape validation where possible.

---

# **7. Timing Tools Best Practices**

### **sleep**

Use for:

* UI transitions
* Debounced tasks
* Non-critical delays

Avoid overusing in synchronous/reactive hot paths.

---

### **measure**

Use for profiling:

* Hydration
* DOM updates
* Diffing
* Heavy effects

Avoid calling inside loops or effects that run at 60fps.

---

# **8. Anti-Patterns (What NOT to Do)**

These patterns degrade performance or break RawNode expectations.

---

## **8.1 Do NOT run synchronous long loops without `timeSlice`**

Bad:

```js
for (let i = 0; i < 100000; i++) { doWork(i); }
```

Good:

```js
await timeSlice(function* () {
    for (let i = 0; i < 100000; i++) { doWork(i); yield; }
});
```

---

## **8.2 Do NOT deep-merge arbitrarily nested objects**

Bad:

```js
deepMergeShallowLeaf(a, b, 10);
```

Good:

```
deepMergeShallowLeaf(a, b, 1 or 2);
```

---

## **8.3 Do NOT repeatedly call DOM query helpers inside reactive effects**

Cache selectors before effects if the DOM structure is stable.

---

## **8.4 Do NOT measure everything**

`measure()` itself consumes cycles; use it only for diagnostics.

---

## **8.5 Do NOT rely on timeSliceFallback for UI**

It is synchronous and will block the main thread.

---

# **9. Recommended Performance Recipes**

---

### **9.1 Schedule heavy work after render**

```js
raf(() => {
    withBudget(expensiveInit);
});
```

---

### **9.2 Hydrate enormous lists using timeSlice**

```js
await timeSlice(() => hydrateList(serverData));
```

---

### **9.3 Pre-calculate static attributes**

```js
const safeName = escapeHtml(user.name);
```

Avoid doing this during reactive updates unless absolutely necessary.

---

### **9.4 Use a global scheduling policy tuned for your app**

High-volume dashboards:

```js
setHelpersPolicy({ mode: "raf", sliceMs: 6 });
```

Form-heavy workflows:

```js
setHelpersPolicy({ mode: "microtask", sliceMs: 10 });
```

---

# **10. Summary: The RawNode Performance Model**

helpers.js empowers RawNode to deliver:

### ✔ **No jank**

`timeSlice`, `withBudget`, rAF, microtask.

### ✔ **No memory leaks**

`on` cleanup, LRU, memoWeak, Ring.

### ✔ **No security exploits**

escapeHtml, escapeAttr, safeUrl.

### ✔ **No unpredictable behavior**

SSR-safe DOM-lite utilities.

### ✔ **No dependencies**

Pure JavaScript, pure browser, pure Node.

helpers.js is the **performance and safety engine** behind RawNode Reactive’s astonishing speed and scalability.

---

# **Next Chapter**

If you're ready to continue:

👉 **Begin Chapter 15 — Security Considerations**

This chapter documents:

* RawNode’s safety guarantees
* secure-by-default behavior
* URL allow-listing
* attribute and HTML sanitization
* SSR security
* common attack vectors and RawNode’s protections

Just say the word!
