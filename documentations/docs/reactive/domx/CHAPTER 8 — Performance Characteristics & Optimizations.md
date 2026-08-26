# **RawNode Reactive — `resources/assets/js/reactive/libs/domx.js` Documentation**

## **CHAPTER 8 — Performance Characteristics & Optimizations**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What “Performance” Means in DomX**

DomX is designed to make **direct DOM manipulation** fast *without* bringing in a virtual DOM or build-time compiler. The module’s performance strategy is “boring and effective”:

* **Do less work by default**

  * Strings become **Text nodes** unless you explicitly opt into unsafe HTML. This avoids accidental HTML parsing costs and reduces XSS risk. 
* **Avoid long tasks**

  * Large cleanups, pipeline queues, and large list reconciliations are **time-sliced** using `timeSlice()` from `helpers.js` when thresholds are crossed.  
* **Prevent layout thrash**

  * The FastDOM-like `measure()` / `mutate()` pipeline groups reads before writes. 
* **Keep teardown predictable**

  * DomX maintains per-element cleanup buckets and can optionally auto-dispose removed nodes via `MutationObserver`. 
* **Reactive updates stay small**

  * Reactive bindings are built on `effect()` (from `effect-shim.js`), and disposers are tracked per element so removal doesn’t leak effects.  

> Tip
> If you’re optimizing a UI, your biggest wins usually come from:
>
> 1. reducing DOM writes, 2) grouping layout reads/writes, and 3) avoiding leaking listeners/effects. DomX targets all three. 

---

# **2. Complexity & Hot Paths**

DomX is intentionally straightforward: most operations are “loop over elements and do the thing”.

## **2.1 Big‑O at a glance (JS-level work)**

These complexities describe the **JavaScript work visible in the DomX source**—the browser’s internal cost of a DOM operation can vary.

| Area              | Typical methods                                        | JS-level complexity | Main driver                                              |
| ----------------- | ------------------------------------------------------ | ------------------: | -------------------------------------------------------- |
| Selection         | `$(selector)`, `$(nodeList)`                           |            **O(k)** | `querySelectorAll` result count / input size             |
| Iteration         | `.each()`, `.map()`, `.filter()`                       |            **O(n)** | number of elements in the DomX collection (`this._`)     |
| Traversal         | `.find()`, `.closest()`, `.children()`                 |          **O(n·q)** | element count × per-element query/traversal              |
| Simple writes     | `.attr()`, `.css()`, `.addClass()`                     |            **O(n)** | one write per element                                    |
| Structural writes | `.append()`, `.replaceWith()`, `.empty()`, `.remove()` |        **O(n + d)** | element count + descendant cleanup scan when applicable  |
| Reactive bindings | `.bindText()`, `.bindAttr()`, `.model()`               |      **O(n)** setup | installs 1+ effects/listeners per element                |
| Large lists       | `.bindList()`                                          | **O(m)** per update | list length + reorder work; time-sliced when ≥ 400       |
| Pipeline          | `measure()`, `mutate()`, `flushDomxPipeline()`         |            **O(t)** | queued tasks; time-sliced when ≥ 32 tasks                |
| Auto-dispose      | `configureDomxAutoDispose()`                           |  **O(r)** per flush | removed node batch; time-sliced when batch ≥ 64          |

**Definitions**

* `n` = number of elements in the current DomX collection.
* `d` = number of descendant elements when a subtree cleanup scan runs.
* `m` = number of list items in `.bindList()`.
* `t` = number of queued pipeline tasks.
* `r` = number of removed nodes pending disposal.

> Note
> The *DOM* cost (style recalc, layout, paint) can dominate over JS loops. DomX gives you tools to reduce those browser costs, especially via the pipeline and slicing. 

---

# **3. Cooperative Scheduling (Time Slicing) — How DomX Avoids Long Tasks**

DomX uses a shared scheduling concept called **policy**:

* `mode`: `'microtask' | 'raf' | 'idle'`
* `sliceMs`: integer budget for time slicing

DomX maintains its own `POLICY` and keeps it aligned with `helpers.js` policy when possible.  

## **3.1 Scheduler policy sources (priority order)**

✅ **Confirmed behavior from code:**

1. **Start with helpers policy** (if available)
   `POLICY` is initialized from `getHelpersPolicy()`; fallback is `{ mode: 'microtask', sliceMs: 7 }`.  

2. **Attempt to auto-sync to directives scheduler**
   DomX does a dynamic import of `directives.js` and, if it finds `getDirectiveSchedulerPolicy()`, it will override DomX policy using `dp.mode` and `dp.budgetMs` (stored as `sliceMs`). It then attempts to push that policy into helpers via `setHelpersPolicy()`.  

3. **Manual override is allowed**
   `configureDomxScheduler({ mode, sliceMs })` updates DomX policy and tries to sync helpers policy.  

## **3.2 `configureDomxScheduler()` options**

| Option    | Type                             |                              Default | Meaning                                | Notes                       |     |
| --------- | -------------------------------- | -----------------------------------: | -------------------------------------- | --------------------------- | --- |
| `mode`    | `'microtask' \| 'raf' \| 'idle'` | `'microtask'` (via helpers fallback) | How DomX slices/defers some async work | Invalid values are ignored  |     |
| `sliceMs` | `number`                         |                                  `7` | Time budget per slice                  | Coerced to int via `        | 0`  |

### Recommended presets

```js
import { configureDomxScheduler } from "./domx.js";

// 1) “Low latency UI” (default-ish): very responsive small work
configureDomxScheduler({ mode: "microtask", sliceMs: 7 });

// 2) “Frame-cooperative”: good when DOM work is visually heavy
configureDomxScheduler({ mode: "raf", sliceMs: 8 });

// 3) “Background mode”: best for large non-urgent cleanups or huge lists
configureDomxScheduler({ mode: "idle", sliceMs: 10 });
```

> Tip
> If you are seeing jank during scroll/animations, try `mode: "raf"` for pipelines and `mode: "idle"` for background cleanups. 

---

# **4. The Measure/Mutate Pipeline (FastDOM-like)**

The pipeline exists to prevent this classic performance problem:

* read layout → write style → read layout → write style (repeat)
  ⟶ forces repeated layout recalculation (“layout thrash”).

DomX provides:

* `measure(fn)` → queue **reads**
* `mutate(fn)` → queue **writes**
* `flushDomxPipeline()` → run queued reads first, then writes

Scheduling:

* defaults to `raf` if available, otherwise `microtask`
* optional `idle`
* tasks time-slice when task count ≥ 32 

## **4.1 Pipeline options**

| Option    | Type                             |                                 Default | Meaning                               | Notes                               |
| --------- | -------------------------------- | --------------------------------------: | ------------------------------------- | ----------------------------------- |
| `mode`    | `'microtask' \| 'raf' \| 'idle'` | `'raf'` if available else `'microtask'` | When to flush the pipeline            | Invalid values ignored              |
| `sliceMs` | `number`                         |                                     `7` | Budget for time-sliced task execution | Only matters for large task counts  |

## **4.2 Best-practice pattern: measure → mutate**

```js
import $, { measure, mutate } from "./domx.js";

const box = $("#box").el;

async function layoutSafeResize() {
  // 1) Read layout (measure phase)
  const rect = await measure(() => box.getBoundingClientRect());

  // 2) Write styles (mutate phase)
  await mutate(() => {
    box.style.width = `${Math.ceil(rect.width * 1.1)}px`;
  });
}

layoutSafeResize();
```

✅ **Confirmed**: `measure()` and `mutate()` always return a Promise; if you pass a non-function, they resolve `undefined` immediately. 

## **4.3 Forcing an immediate flush**

Sometimes you want deterministic ordering (tests, benchmarks, or chained work):

```js
import { flushDomxPipeline, measure, mutate } from "./domx.js";

await measure(() => document.body.offsetHeight);
await mutate(() => document.body.dataset.ready = "1");

// Ensure the current queues are processed before continuing:
await flushDomxPipeline();
```

> Warning
> Don’t overuse `flushDomxPipeline()` in production UI loops. The pipeline already self-schedules; forcing flushes can reduce batching opportunities. 

---

# **5. High-Volume Rendering: `.bindList()` and Keyed Reuse**

`.bindList(getter, opts)` is DomX’s “large list, no jank” tool.

✅ Confirmed behaviors:

* Maintains a `Map` of `key → element` for reuse. 
* Creates new nodes via `opts.render(item, i)` when key not present. 
* Optionally calls `opts.update(el, item, i, isMount)` for mount and reuse. 
* Removes stale nodes and runs `runTreeCleanups(node)` before removing. 
* Reorders DOM nodes; if `nextNodes.length >= 400`, reorder is time-sliced. 

## **5.1 Performance-critical options**

| Option   | Type                             |                          Default | Why it matters                            | Notes                                       |
| -------- | -------------------------------- | -------------------------------: | ----------------------------------------- | ------------------------------------------- |
| `keyOf`  | `(item, i) => any`               |                 `(item, i) => i` | Stable keys enable reuse & less DOM churn | Use a real ID if you have one               |
| `render` | `(item, i) => Node`              | `item => TextNode(String(item))` | Node creation cost dominates large lists  | Keep `render` cheap                         |
| `update` | `(el, item, i, isMount) => void` |                           `null` | Avoid re-rendering; update in place       | Called in try/catch (never throws outward)  |
| `empty`  | `() => Node`                     |                           `null` | Avoid empty DOM flicker                   | Placeholder managed automatically           |

## **5.2 “Fast list” recipe (render once, update cheaply)**

```js
import $, { domx } from "./domx.js";
import { signal } from "./effect-shim.js";

const items = signal([
  { id: "a", label: "Alpha" },
  { id: "b", label: "Beta"  },
]);

$("#list").bindList(() => items(), {
  keyOf: (it) => it.id,

  render: (it) => {
    const li = document.createElement("li");
    li.textContent = it.label;
    return li;
  },

  update: (li, it) => {
    // Only do the minimal mutation you need:
    if (li.textContent !== it.label) li.textContent = it.label;
  },

  empty: () => {
    const em = document.createElement("div");
    em.className = "empty";
    em.textContent = "No items.";
    return em;
  },
});

// Later: reorder / update
items.set([
  { id: "b", label: "Beta (updated)" },
  { id: "a", label: "Alpha" },
  { id: "c", label: "Gamma" },
]);
```

> Tip
> For large lists, your best optimization is: **make `update()` cheap** and avoid rebuilding nodes. DomX is explicitly designed to make that pattern easy.  

---

# **6. Cleanup, Leaks, and the Cost of “Correctness”**

DomX tracks disposers in a `WeakMap<Element, Set<fn>>` (“cleanup buckets”). 

## **6.1 When cleanups run (and why it can be expensive)**

✅ Confirmed:

* When DomX overwrites content (`.text()`, `.html()`, `.empty()`, `.replaceWith()`), it may call `runDescendantCleanups(el)` if the element has children (`firstElementChild`). This scans descendants via `querySelectorAll("*")`. 
* `.remove()` runs deep disposal (`runTreeCleanups(el)`) before removing the element. 
* Directive system prefers using DomX cleanup buckets for Elements, so directive effects/listeners can be cleaned when DOM changes.  

**Performance implication:**
Deep cleanup is **correctness-first**. On huge subtrees, `querySelectorAll("*")` is not free.

> Warning
> If you are repeatedly calling `.htmlUnsafe()` on large subtrees, you’re forcing:
>
> 1. descendant cleanup scans, and
> 2. HTML parsing, and
> 3. DOM replacement work.
>    Prefer targeted updates (`.bindText()`, `.bindAttr()`, `.bindList()`, `.mutate()`) for hot paths. 

## **6.2 Auto-dispose: leak resistance when DOM is removed externally**

If nodes are removed *outside* DomX APIs (template re-render, morphing, direct `removeChild`, etc.), you can enable auto-dispose:

* Uses `MutationObserver` on a root
* Enqueues removed nodes
* Flushes in a microtask
* Skips nodes that are still connected (safe for moves)
* Time-slices cleanup when batch ≥ 64 

```js
import { configureDomxAutoDispose } from "./domx.js";

// Enable for the whole document:
configureDomxAutoDispose({ enabled: true });

// Or only a subtree root:
configureDomxAutoDispose({ enabled: true, root: document.querySelector("#app"), subtree: true });

// Disable:
configureDomxAutoDispose({ enabled: false });
```

> Note
> Auto-dispose is **off by default**. Turn it on when you have “external DOM ownership” (morphing, SSR hydration swaps, template engines). 

---

# **7. Plugins & Instrumentation: Power vs Overhead**

DomX includes two related mechanisms:

1. **Event bus**: `on/off/emit` for phases like `mutate:start`, `insert:end`, etc. 
2. **Plugin hooks**: installed via `use(plugin)`; plugins can expose methods like `onUpdate`, `beforeHtml`, `afterHtml`, `onEventBind`, etc. 

✅ Confirmed performance guard:
Phase emission is gated by `hasListeners()`. If nobody is listening, the phase wrapper does not emit and mostly behaves like a direct call. 

## **7.1 Minimal profiling hook (mutations)**

```js
import { on } from "./domx.js";

const offStart = on("mutate:start", (ctx) => {
  performance.mark("dx-mutate-start");
});

const offEnd = on("mutate:end", (ctx) => {
  performance.mark("dx-mutate-end");
  performance.measure("dx-mutate", "dx-mutate-start", "dx-mutate-end");
});

// Later:
// offStart(); offEnd();
```

## **7.2 Plugin best practices**

* Keep plugin hooks **O(1)** and allocation-light (`onUpdate` runs often). 
* Avoid synchronous heavy work inside:

  * `beforeHtml` / `afterHtml`
  * `onUpdate`
  * `onEventBind`
* If you need heavier analysis, enqueue it into:

  * `domx.measure()` / `domx.mutate()`
  * a cooperative `timeSlice()` job (via helpers)  

---

# **8. Practical Optimization Checklist**

## **8.1 Do this**

* Use `measure()` / `mutate()` for layout-dependent code. 
* Prefer `.bindText()`, `.bindAttr()`, `.bindProp()` over `.htmlUnsafe()` in reactive hot paths. 
* For large collections, use `.batch(fn)` to time-slice per-element work. 
* For lists:

  * stable `keyOf` (real IDs)
  * cheap `update()`
  * avoid full re-render 
* Enable `configureDomxAutoDispose({ enabled: true })` if DOM is frequently removed by non-DomX code. 

## **8.2 Avoid this**

* **Repeated `.htmlUnsafe()`** on large containers (cleanup scan + parse + DOM churn). 
* Calling `getBoundingClientRect()` interleaved with style writes (thrash). Use the pipeline. 
* Attaching many per-element document listeners via `.onClickOutside()` for thousands of elements (it adds a document click listener per element). Prefer delegation patterns for “outside” behavior at scale. 
* Creating a new `IntersectionObserver` per element; DomX creates one observer per `.onIntersect()` call, so batch elements into a single call when possible. 

---

# **9. Summary**

DomX’s performance story is built from a few concrete, code-backed guarantees:

* **Time slicing** prevents long tasks for large batches (cleanup, pipeline, list reorder).  
* **FastDOM-like pipeline** reduces layout thrash by grouping reads then writes. 
* **Keyed list reuse** keeps large list updates responsive and stable. 
* **Cleanup discipline** prevents leaks—even when nodes are removed externally (with optional auto-dispose). 
* **Instrumentation is opt-in** and mostly gated to avoid overhead when unused. 

---

Reply: **“Begin Chapter 9”** to continue.
