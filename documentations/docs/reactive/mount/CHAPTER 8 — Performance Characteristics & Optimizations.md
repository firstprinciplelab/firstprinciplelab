# **RawNode Reactive — `resources/assets/js/reactive/component/mount.js` Documentation**

## **CHAPTER 8 — Performance Characteristics & Optimizations**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`mount.js` is designed to feel “instant” on small components and stay responsive on large ones by combining:

* **cooperative scheduling** (`microtask` / `raf` / `idle`)
* **effect coalescing** (`deferEffects(...)`)
* **Live DOM morphing** (via `createLiveDomAdapter(...)`)
* **post-commit directive binding** (`compileAll` + `applyDirectivesTree` + `compileOnBind`)

This chapter explains where time is actually spent, how performance scales, and the concrete patterns that keep UI smooth under load.

---

# **2. Performance Mental Model**

A mount render is a pipeline. Every optimization is about reducing the work in one of these steps:

```
setup(props, ctx)
   ↓
view → Node/Fragment ( _toNode )
   ↓
slot projection ( <slot> replacement )
   ↓
optional scoped styles (processScopedStyles)
   ↓
commit (hydrate OR replace/morph) under deferEffects
   ↓
directive pass (compileAll → applyDirectivesTree → compileOnBind)
   ↓
onMount hooks + onMounted callback
```

✅ **Confirmed:** `deferEffects(...)` wraps both:

* DOM commit (hydrate/replace)
* directive pass

That’s good for perf because it batches reactive scheduling into fewer waves instead of thrashing during DOM mutations.

> **Tip**
> If you want “fast updates” after initial mount, avoid rerendering the whole component.
> Bind DOM to signals (via directives/bindings) and update signals instead. That turns “rerender cost” into “small effect cost”.

---

# **3. Complexity & Hot Paths**

The biggest costs in `mount.js` are dominated by **DOM tree size**, **directive density**, and **morph engine behavior**.

## **3.1 Cost model table**

| Stage                             |     Cost (rough) | Dominant factor               | Notes                                                                                                      |
| --------------------------------- | ---------------: | ----------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `_qs(root)`                       |         **O(1)** | selector lookup               | `document.querySelector(sel)` cost depends on selector; typically small.                                   |
| `Factory.__setup(props, ctx)`     |      **unknown** | your code                     | Your setup is often the biggest variable.                                                                  |
| `_toNode(view)`                   |         **O(n)** | HTML size / node creation     | String → `<template>.innerHTML` parses HTML; can be expensive for large strings.                           |
| `projectSlots(node)`              |         **O(m)** | number of `<slot>` nodes      | Uses `querySelectorAll("slot")` across the rendered output.                                                |
| `processScopedStyles(root, node)` | **O(css + DOM)** | CSS size + scope rewriting    | Only when `meta.options.scopedStyles === true`. Uses time slicing internally, but rewriting is still work. |
| `adapter.replace(root, node)`     |       **O(DOM)** | morph engine + diff size      | ⚠️ Depends on morph engine (“dom” / “lis” / “lis-async”).                                                  |
| `adapter.hydrate(root, ctx)`      |       **O(DOM)** | directive binding + tree scan | Hydration keeps DOM, but still binds directives.                                                           |
| `compileAll(root, ctx)`           |       **O(DOM)** | directive candidates          | Scans for “advanced directives”, then registry compile.                                                    |
| `applyDirectivesTree(root, ctx)`  |       **O(DOM)** | directive candidates          | In the provided `directives.js`, it queries `*` and checks attributes.                                     |
| `compileOnBind(root, ctx)`        |      **unknown** | dependency behavior           | ⚠️ Your provided “directives-on-bind.js” snippet is empty here; actual behavior is in your codebase.       |
| `disposeNode(root)` on unmount    |       **O(DOM)** | cleanup depth                 | Removes effects/listeners tracked by directives/DomX.                                                      |

**Key takeaway:** for large trees, the directive pass and DOM morph are the hotspots.

---

## **3.2 Real “hot path” situations**

### Hot path A — You rerender frequently

Every rerender does:

* `__setup()` again
* slot projection again
* DOM morph again
* directive pass again

✅ Confirmed: `renderOnce()` always runs directive pass after commit.

### Hot path B — Large DOM + many directives

The directive pass does multiple scans/compiles:

* `compileAll(...)` (includes advanced directive mounting + registry compile)
* `applyDirectivesTree(...)` (the simplified tree scan implementation in your `directives.js`)
* `compileOnBind(...)`

Even if your morph is cheap, the directive pass can dominate.

### Hot path C — Scoped styles on rerender

If `meta.options.scopedStyles === true`, every render may scan and rewrite styles.

✅ Confirmed: `processScopedStyles(root, node, meta.name)` runs each render if the output has `querySelectorAll`.

---

# **4. Scheduler Tuning**

Scheduling affects **responsiveness** more than raw CPU time.

## **4.1 What the scheduler controls**

`setMountScheduler(...)` updates three cooperating schedulers:

✅ **Confirmed**

* directive scheduler policy: `setDirectiveSchedulerPolicy({ mode, budgetMs })`
* bindings scheduler: `setBindingScheduler({ mode, sliceMs })`
* defer-dom policy (optional): `setDeferDomPolicy(...)` if that module exists

So one configuration influences:

* directive scanning/binding slices
* binding application slices
* optional deferDOM/deferMorph slicing

---

## **4.2 Choosing the right mode**

| Mode          | Best for                                      | Trade-off                                                       |
| ------------- | --------------------------------------------- | --------------------------------------------------------------- |
| `"microtask"` | small/medium UI, fast TTI                     | may create long tasks on huge DOM (less yielding)               |
| `"raf"`       | heavy DOM work, smoother rendering            | can delay completion (waits for frames)                         |
| `"idle"`      | background/low-priority hydration/compilation | completion may be slower; `requestIdleCallback` isn’t universal |

### Recommended heuristics

**If your mount root is small (<~500 nodes)**

```js
setMountScheduler({ mode: "microtask", sliceMs: 7 });
```

**If you see jank during large morph/compile (>~1000 nodes)**

```js
setMountScheduler({ mode: "raf", sliceMs: 8 });
```

**If the UI can “settle progressively”**

```js
setMountScheduler({ mode: "idle", sliceMs: 10 });
```

> **Warning**
> Scheduler policy is effectively **global** (Chapter 6 §2).
> If you change it per mount, different components can fight each other.

---

## **4.3 Tuning `sliceMs` (budget)**

✅ Confirmed constraints:

* must be a positive number
* is truncated to an int via `sliceMs | 0`

Practical guidance:

* **6–10ms** is a good range.
* Too low → lots of yields (slower completion).
* Too high → fewer yields (more jank risk).

---

# **5. Render Strategy: Structural Changes vs Reactive Updates**

This is the single biggest lever you have.

## **5.1 Use rerender for structure only**

Use `handle.rerender()` / `handle.setProps()` when:

* you need to add/remove major DOM branches
* you want to swap templates entirely
* slot structure changes

Avoid rerender for:

* changing a number in text
* toggling a class
* binding input values

Those are better handled via signals + bindings/directives.

---

## **5.2 Use signals/bindings for “hot updates”**

Even though `mount.js` is component-level, the ecosystem makes fine-grained updates cheap:

* `directives.js` creates reactive effects for bindings and models
* `bindings.js` schedules DOM writes in time slices, lane-aware

✅ **Confirmed example pattern (signal-driven text)**

```js
import { mount } from "/resources/assets/js/reactive/component/mount.js";
import { signal, effect } from "/resources/assets/js/reactive/libs/effect-shim.js";

const Counter = {
  __rnr: { name: "Counter" },
  __setup(props, ctx) {
    ctx.count = signal(props.initial || 0);

    const root = document.createElement("div");
    const value = document.createElement("span");
    const btn = document.createElement("button");
    btn.textContent = "+";

    btn.addEventListener("click", () => ctx.count.set(ctx.count() + 1));

    effect(() => { value.textContent = String(ctx.count()); });

    root.append("Count: ", value, " ", btn);
    return root;
  },
};

mount(Counter, "#app", { props: { initial: 0 } });
```

**Why it’s fast**

* clicking does not rerender the whole component
* only the effect updates one text node

---

## **5.3 Avoid “render storms” (coalesce updates yourself)**

✅ Confirmed: `renderOnce()` refuses to run if `inRender` is true.
That prevents re-entrant renders, but it also means:

> **Warning**
> If you call `setProps()` 20 times in a tight loop, many calls may do nothing while a render is in progress.

### Good pattern: batch props, render once

```js
function createPropBatcher(handle) {
  let pending = null;
  let scheduled = false;

  return (patch) => {
    pending = Object.assign(pending || {}, patch || {});
    if (scheduled) return;

    scheduled = true;
    queueMicrotask(async () => {
      scheduled = false;
      const next = pending;
      pending = null;
      await handle.setProps(next);
    });
  };
}

// Usage:
const handle = mount(App, "#app");
const setPropsBatched = createPropBatcher(handle);

setPropsBatched({ a: 1 });
setPropsBatched({ b: 2 });
// → one render instead of two
```

---

# **6. DOM Output Optimizations**

## **6.1 Avoid huge HTML strings when possible**

✅ Confirmed: strings are parsed as HTML via `<template>.innerHTML`.

That is convenient, but expensive for big views and can cause GC churn.

Prefer:

* DOM nodes
* DocumentFragments
* small strings (only for tiny templates)

---

## **6.2 Slot projection cost**

✅ Confirmed: `projectSlots(...)` uses `querySelectorAll("slot")`.

Optimization tips:

* Keep slot usage shallow (avoid massive trees full of `<slot>`).
* Prefer fewer, larger slots instead of many small slots.

---

## **6.3 Avoid frequent insertion of `<style scoped>` blocks in dynamic views**

If scoped styles are enabled, repeatedly emitting scoped `<style>` tags forces repeated scanning and scoping.

Best practice:

* keep scoped styles stable
* move most styles to static CSS if possible
* use scoped styles for truly component-specific rules only

---

# **7. Directive Pass Optimizations**

Directive compilation is powerful, but scanning the tree is not free.

## **7.1 Reduce directive density**

Every directive attribute is work:

* parsing attributes
* binding handlers/effects
* tracking disposers

Guidelines:

* use directives where they improve clarity
* avoid binding everything through directives when a single effect can update multiple nodes cheaply

---

## **7.2 Minimize rerenders after hydration**

In `hydrate: true` mode, DOM nodes persist.

If your directive layer is not fully idempotent, repeated directive passes can stack listeners/effects.

⚠️ **Needs verification (based on provided `directives.js`)**

* The `applyDirectivesTree(...)` implementation checks `el._rnr_bound` but does not set it (comment says it should).
* That means repeated scans can rebind listeners and add duplicate effects.

**Performance symptom**

* clicks fire multiple times
* memory grows after repeated `setProps()`

**Mitigation**

* avoid frequent rerenders in hydrate mode
* ensure your directive layer marks bound nodes or disposes correctly between passes
* or deliberately replace DOM (non-hydrate) so old nodes are destroyed

---

## **7.3 Break big pages into multiple mount roots**

Instead of mounting one component on a huge root, mount smaller islands:

✅ Confirmed advantage:

* directive scanning and morphing stay local to each root
* fewer nodes per pass → less time per render

---

# **8. Scoped Styles Performance Notes**

If `meta.options.scopedStyles === true`:

✅ Confirmed:

* mount sets `root.__rnrScope`
* mount runs `processScopedStyles(root, node, meta.name)` on each render (when possible)

In your `styleScope.js`:

* CSS rewriting is time-sliced and cooperative
* Constructable StyleSheets are used when available

Optimization guidance:

* enable scoped styles for components with stable structure/styles
* avoid dynamic generation of large CSS strings per render
* prefer `mode: "attr"` (default) unless you truly need shadow encapsulation

⚠️ **Potential leak / cleanup note**
`processScopedStyles()` records scopes on `root.__rnrStyleScopes`.
`mount.js` does not explicitly unmount those scopes on `unmount()`.
If you mount/unmount frequently, consider manual cleanup in `onBeforeUnmount` (see Chapter 6 §12.1).

---

# **9. Plugin Overhead and How to Keep It Cheap**

There are two plugin systems involved:

* mount-bus plugins (`options.plugins`, `handle.on(...)`)
* legacy component plugins (`_callPlugins(...)`)

## **9.1 Bus plugin cost model**

`bus.emit(name, ...)`:

* iterates plugin list
* then iterates listener set

Cost is roughly **O(P + L)** per event.

Keep plugin handlers:

* fast (no heavy DOM queries)
* exception-safe (they’re try/catch isolated, but exceptions still cost time)

---

## **9.2 Don’t over-emit in hot loops**

If you add your own rerender loops and emit lots of bus events, you can create overhead that dwarfs mount itself.

Best practice:

* emit for lifecycle boundaries only (start/end)
* aggregate metrics per render

---

# **10. Memory & Cleanup**

## **10.1 What gets cleaned up on unmount**

✅ Confirmed unmount path:

* calls `ctx._fireUnmount()` (your onUnmount hooks)
* calls legacy plugin `onUnmount`
* emits bus `onBeforeUnmount`
* then `rec.dispose()` which does:

  * `deferEffects(() => disposeNode(root))`
  * deletes `root.__rnrScope` if scoped

Finally:

* emits `onUnmounted`
* deletes from `INST`

`disposeNode(root)` in `directives.js`:

* triggers DomX cleanup for Elements (via `$(target).dispose()`)
* runs any locally tracked disposers

**Translation**

* effects/listeners registered through these layers can be reliably cleaned up **if you unmount**.

---

## **10.2 Always dispose handles you don’t need**

If you navigate away, remove a widget, or swap views:

* call `handle.dispose()` (or `unmount(handle)`)

> **Warning**
> Removing the root element from the DOM without calling `dispose()` can leak:
>
> * event listeners attached to `document/window`
> * reactive effects still scheduled
> * plugin state

✅ Confirmed mitigation:

* `INST` is a `WeakMap`, so records don’t prevent GC by themselves, but other closures can still keep nodes alive.

---

# **11. Optimization Checklist**

Use this checklist when you optimize a slow mount:

### **Render frequency**

* [ ] Are you calling `setProps()` repeatedly? Batch updates.
* [ ] Are you rerendering for tiny updates? Use signals/effects instead.

### **DOM size**

* [ ] Is the mount root huge? Split into islands.
* [ ] Are you returning huge HTML strings? Use nodes/fragments.

### **Directives**

* [ ] Do you bind directives across the entire document? Limit to mount root.
* [ ] In hydrate mode, do rerenders duplicate listeners? Ensure idempotence.

### **Scheduling**

* [ ] Do you see long tasks? Switch to `raf` mode and tune `sliceMs`.
* [ ] Do you see delayed completion? Reduce yielding (microtask, smaller slice count).

### **Scoped styles**

* [ ] Are you generating scoped CSS dynamically? Move CSS out or stabilize it.
* [ ] Do you mount/unmount frequently? Ensure scopes are cleaned up.

---

# **12. Summary**

* Most cost comes from **DOM size**, **directive density**, and **rerender frequency**.
* Your fastest apps use:

  * `mount()` once for structure
  * signals/bindings for hot updates
* Scheduler tuning (`microtask` vs `raf` vs `idle`) trades **completion speed** for **responsiveness**.
* Always `dispose()` on teardown to keep memory flat.

---

Reply: **“Begin Chapter 9”** to continue.
