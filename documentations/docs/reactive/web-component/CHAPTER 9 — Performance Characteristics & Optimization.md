# **RawNode Reactive — `webComponent.js` Documentation**

## **CHAPTER 9 — Performance Characteristics & Optimization**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter explains the **real runtime cost model** of `webComponent.js`.

Not just “it is fast,” but:

* what work is cheap
* what work scales with DOM size, CSS size, or chunk count
* which paths are coalesced or deferred
* where hydration saves work
* where Blade mode is intentionally heavier than component mode
* how to make production choices that keep the UI responsive

This module is explicitly designed around browser-native lifecycles, lazy loading of heavier subsystems, and zero-dependency devtools/perf bookkeeping. It also delegates major rendering work to `createComponent()` and `styleScope()`, both of which are implemented as non-blocking, scheduler-aware runtimes rather than monolithic “do everything now” engines.   

---

# **2. Performance Philosophy of `webComponent.js`**

`webComponent.js` does not try to win performance by inventing a virtual DOM layer on top of the browser.

Instead, it uses four practical strategies:

### **1. Pay only for the renderer mode you use**

A component-backed custom element does not eagerly pay for Blade view execution.
A non-suspense element does not pay for suspense chunk orchestration.
Blade mode lazy-loads reactivity helpers, directive compilation, the Live DOM adapter, the Blade engine, and the view loader only when that path is actually used.  

### **2. Coalesce work aggressively on the common path**

Component-backed prop writes are not applied one by one immediately.
They are guarded by a single microtask queue flag and collapsed into one queued update wave, after which the runtime passes a fresh props object into the mounted component handle. 

### **3. Prefer attach-in-place hydration when SSR evidence exists**

When SSR markers or meaningful pre-rendered DOM exist, the runtime can hydrate instead of replacing DOM. In component-backed mode, the wrapper passes `hydrate` and SSR `state` into `createComponent().mount(...)`; in Blade mode, the first hydrated pass binds directives into existing SSR DOM without morphing it.  

### **4. Slice or defer heavier DOM and CSS work**

`createComponent()` explicitly defers heavy DOM insert + compile work, and `styleScope()` rewrites attr-scoped CSS in budgeted slices, lazily creates sheets, and garbage-collects unused sheets later when ref counts drop to zero.   

> **Tip**
> The module is optimized for **responsive browser behavior**, not for pretending every operation is O(1). The right question is usually:
> **“Which path did I activate, and how large is the subtree / CSS / chunk stream involved?”**

---

# **3. Cost Model at a Glance**

The table below uses **practical scaling**, not mathematical overclaiming.

| Operation                                             | Practical scaling                                       | Dominant cost                                                       | Notes                                         |
| ----------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------- | --------------------------------------------- |
| `defineWebComponent()` registration                   | effectively O(1)                                        | tag validation + registry lookup + class creation                   | one-time cost per tag                         |
| First connection of a simple component-backed element | roughly O(props + host child handling + renderer mount) | prop collection, root setup, component mount                        | heavier if slots/styles/hydration are enabled |
| Component-backed prop update wave                     | O(number of props cloned) + renderer update cost        | fresh props object creation + `handle.update(...)`                  | multiple writes in one turn are coalesced     |
| `hydrateWebComponents(root)`                          | roughly O(number of matched nodes in scanned subtree)   | `querySelectorAll`, dedupe, upgrade batching                        | selector scope matters a lot                  |
| Blade rerender                                        | O(view execution + morph scope + directive rebind)      | `_executeView`, optional layout pass, `adapter.morph`, `compileAll` | heavier than component-backed updates         |
| Suspense render                                       | O(renderer resolution + chunk application)              | dynamic import / view execution + per-chunk DOM work                | chunk count matters directly                  |
| Suspense stream                                       | O(number of chunks × (apply + rebind))                  | append/morph + directive rebinding after each chunk                 | many tiny chunks are costly                   |
| First attr-mode CSS scope mount                       | roughly O(CSS length)                                   | selector rewrite + sheet creation                                   | sliced under a time budget                    |
| Later style mounts for same scope id                  | much cheaper                                            | ref increment + adopt / attach                                      | reused hashed sheet record                    |

These scaling claims are grounded in the actual implementation: microtask-coalesced update scheduling in the web-component host, non-blocking attach/hydrate logic in `createComponent()`, chunked subtree scanning in `hydrateWebComponents()`, effect-driven Blade execution plus morphing, per-chunk suspense rebinding, and budgeted CSS rewriting / lazy sheet reuse in `styleScope()`.      

---

# **4. Fast Paths: What Is Intentionally Cheap**

## **4.1 Tag definition and lookup**

Registration is intentionally simple:

* validate that the tag contains a dash
* return the existing class if already defined
* otherwise create the class and register it

That is a one-time setup cost, not a recurring runtime path. In real applications, it is almost never the bottleneck compared to connection, morphing, or chunk processing. 

## **4.2 Component-backed property batching**

The most important cheap path in the file is normal component-backed prop updates.

The host only schedules one queued update at a time. When that microtask runs, it clones the current props bag into a fresh object, calls `handle.update(next)`, records timing, updates devtools metadata if enabled, and emits `rnr:updated`. That means ten prop writes in the same turn still collapse into one scheduled update wave. 

## **4.3 SSR-first connection when hydration is available**

Hydration can turn an expensive “destroy and rebuild” first render into a much cheaper “attach behavior to what is already there” pass. The wrapper auto-detects SSR evidence from `data-rnr-ssr`, `data-rnr-hydrate`, `data-rnr-hydrated`, payload hints, or meaningful existing children. That saves the first-paint path from unnecessary DOM churn when the server already emitted correct HTML. 

---

# **5. Hot Path: Component-Backed Elements**

Component-backed custom elements are usually the best choice for **high-frequency UI updates**.

They are the leaner runtime path in this file.

---

## **5.1 First mount cost**

On first connection, a component-backed element does this work:

* build light DOM or shadow root
* optionally apply CSS scoping
* collect initial props
* decide hydration
* choose native or manual slot behavior
* call `componentFactory.mount(root, props, slots, runtime)`

When manual slot mode is active, light-DOM children are scanned and bucketed by slot name; that cost scales with the number of host child nodes because the runtime iterates those nodes and may remove them from the host. When native slots are used, that extraction cost is avoided.  

---

## **5.2 What `createComponent()` contributes to performance**

The companion `createComponent()` runtime is not synchronous “mount everything immediately” code.

It:

* materializes the template
* treats returned strings as text, not HTML
* builds a Live DOM adapter
* lazily mounts scoped styles
* chooses hydrate vs normal attach
* defers heavy DOM insert + compile work through `deferEffects(...)`

That is a strong performance story because it moves the expensive part of “turn template output into live DOM” into a coalesced wave rather than doing everything inline during the original call stack. 

---

## **5.3 Update cost**

The common component-backed update path is:

```text
prop write
  ↓
stage in __rnrProps
  ↓
optional reflection
  ↓
optional form sync
  ↓
single queued microtask
  ↓
clone props object
  ↓
handle.update(nextProps)
```

Two details matter here:

### **A. Writes are coalesced**

The `__rnrUpdateQueued` guard prevents duplicate queueing. That cuts down redundant update work in normal application code. 

### **B. The props bag is cloned on flush**

The runtime intentionally passes a fresh object reference into `handle.update(next)`. That is slightly more allocation work than mutating in place, but it improves compatibility with change-detection and signal-setter semantics downstream. 

> **Recommendation**
> For UI that changes very frequently—counters, toggles, small local state, rapid input mirrors—prefer the component-backed path over Blade mode.

---

# **6. Hot Path: Blade View Mode**

Blade mode is the most capable renderer path in the module, but it is also the heaviest.

That is not a flaw.
It is the natural cost of view execution + morphing + directive rebinding.

---

## **6.1 Why Blade mode costs more**

A Blade-backed element has to do more work than a component-backed one:

* lazy-load the Blade-related subsystems
* build a reactive data bag
* run a reactive `effect(...)`
* execute the view through `_executeView(...)`
* maybe execute a layout view too
* either hydrate existing DOM or morph the subtree
* recompile directives afterward

That makes Blade mode the right choice for **SSR/view parity and isomorphic templates**, not the default best choice for ultra-hot local updates. 

---

## **6.2 The first hydrated pass is cheaper than later rerenders**

Blade mode has a very important optimization.

On the **first** reactive pass, if hydration is active and SSR DOM already exists, the runtime:

* still executes the view to establish dependencies
* does **not** morph the DOM
* binds directives into the existing SSR HTML in place
* records perf data
* emits `rnr:hydrated`

That is substantially cheaper than parsing a new HTML string and morphing the subtree on first connect. 

---

## **6.3 Later Blade rerenders are the real hot path**

After the first hydrated pass, Blade updates are heavier:

* execute the view
* stringify the result
* parse it through a `<template>`
* morph the root’s children
* unbind previous directives
* re-run `compileAll(root, viewProxy)`

So the real recurring cost is not just “render a string.” It is:

> **view execution + DOM morph + directive rebind**

That is why Blade mode is best reserved for view-centric islands where that power is worth the cost. 

---

## **6.4 When Blade mode is still the right performance choice**

Blade mode can still be the best performance decision when:

* SSR already gives you most of the first paint
* you want a single server/client template source of truth
* updates are meaningful but not ultra-high-frequency
* keeping the rendered subtree close to server output reduces larger architectural costs

In other words, it can be slower per update than the component path while still being the better overall system choice.

---

# **7. Hot Path: Suspense and Streaming**

The built-in suspense element is optimized for **async correctness and progressive rendering**, not for being the cheapest possible steady-state renderer.

---

## **7.1 What suspense does on every render**

A suspense instance may do all of this on each render cycle:

* read JSON props and SSR payload props
* snapshot or clone fallback content
* dispatch `rnr:suspense:pending`
* lazy-load `compileAll()` and the Live DOM adapter
* render a Blade view or dynamically import a module
* apply one result or many streamed chunks
* rebind directives after every applied chunk
* update perf/devtools state
* dispatch `rnr:suspense:resolved`

That is a lot of useful orchestration, but it means suspense should guard **meaningful async boundaries**, not act like a generic high-frequency state container.  

---

## **7.2 Chunk count matters directly**

Suspense supports `AsyncIterable` renderers, which is excellent for progressive UI.
But there is a clear cost rule:

> **More chunks = more DOM applications + more directive rebind passes**

That is because the implementation explicitly applies a chunk, then tears down the previous directive bindings and re-runs `compileAll(...)` after that chunk. Many tiny chunks are therefore much more expensive than fewer, larger chunks. 

---

## **7.3 Append mode vs morph mode**

### **Append mode**

Cheaper when you truly want cumulative output, because it appends string chunks or nodes progressively.

### **Morph mode**

Usually better when the current visual output should stay coherent as one subtree, but it has a higher per-chunk DOM cost because each chunk participates in the morph path.

Use append mode for logs, transcripts, or progressive feeds.
Use morph mode for “loading boundary resolves into current UI” behavior.  

---

## **7.4 Token invalidation is a performance and correctness feature**

Suspense increments an internal token every time it re-renders or disconnects.
Each chunk application checks that token before mutating the DOM.

That does not make the async work free, but it **does** prevent stale async completions from wasting even more work by clobbering newer UI state. 

---

# **8. Hot Path: `hydrateWebComponents()` Scanning and Upgrade**

This utility is excellent for streamed or incrementally inserted HTML, but its cost scales with what you ask it to scan.

---

## **8.1 What the function actually does**

`hydrateWebComponents(root, options)`:

* chooses a selector, default `[data-rnr-ssr]`
* optionally includes the root element itself
* queries the subtree
* de-duplicates matches
* upgrades already-defined custom elements immediately
* optionally waits for not-yet-defined tags with `whenDefined(...)`
* processes work in batches, default `64`

So the main cost is roughly:

> **selector query + match count + upgrade attempts**

not “hydration” in the abstract. 

---

## **8.2 What makes it fast enough for streaming**

When `waitForDefine` is off, the function chunks work across microtasks.
That avoids turning a large streamed insertion into one long synchronous upgrade task. 

---

## **8.3 What makes it slow in misuse cases**

The most common misuse is repeatedly doing:

```js
hydrateWebComponents(document);
```

after every little streamed fragment.

That rescans the entire document each time.

> **Much better:**
> call `hydrateWebComponents(container)` on the smallest container that just received new SSR content.

This is one of the highest-impact real-world optimizations for SSR-heavy apps.

---

# **9. CSS Scoping Performance**

`options.style` looks simple from the outside, but the style system is fairly sophisticated.

---

## **9.1 First-mount cost depends on mode**

### **Attr mode**

The runtime rewrites CSS selectors so they target an attribute-scoped root. That rewrite is budgeted and sliced, so the cost scales mainly with CSS length and selector complexity rather than blocking everything at once.  

### **Shadow mode**

The runtime can skip selector rewriting and instead attach/adopt the stylesheet into a shadow root. When constructable stylesheets are available, it uses `CSSStyleSheet.replace(...)`; otherwise it falls back to a `<style>` tag.  

---

## **9.2 Sheet creation is lazy and shared**

`styleScope()` hashes `css + mode + name` into a scope id and lazily creates the backing sheet record on first mount/update. It also reference-counts mounts and lazily garbage-collects unused sheets after refs drop to zero. That means repeated mounts of the same scoped style are amortized much better than “new style tag per instance forever.”  

---

## **9.3 The host-level `style` option is cheap on repeated instances when CSS is stable**

In practice, this means:

* stable CSS text + stable `name` → better reuse
* wildly dynamic CSS strings per instance → worse reuse and more sheet churn

So if you need per-instance visual variation, prefer data attributes, classes, or CSS custom properties over generating a brand-new stylesheet string for every element instance.

---

## **9.4 Closed shadow roots are a special case**

In closed shadow mode, `webComponent.js` directly appends a `<style>` element into the private shadow root instead of using the standard mounted `styleScope()` path. That is correct and isolated, but it loses some of the normal style-runtime reuse ergonomics. 

---

# **10. Memory Characteristics**

Performance is not just CPU time.
This module also has a predictable memory profile.

---

## **10.1 Per-instance memory**

A normal web-component instance may hold:

* prop bags
* pending props
* root/shadow references
* either a component handle or Blade state
* optional SSR payload data
* perf counters
* optional `ElementInternals`
* optional devtools metadata registration key

That is not huge, but it does mean thousands of live instances are still thousands of runtime objects. 

---

## **10.2 Devtools bookkeeping is optional**

When `devtools` is enabled, instances are registered in a global map with counters such as mount/update/render counts, timings, props, state, and mode. That overhead is intentionally lightweight, but it still exists until disconnect/unregister. Disabling devtools removes that bookkeeping path. 

---

## **10.3 Stylesheet memory is managed**

`styleScope()` holds shared sheet records and reference counts, then lazily cleans them up when refs drop to zero. This is much better than leaking one-off style tags forever, especially in apps with churny mount/unmount behavior. 

---

## **10.4 Teardown is defensive and important**

On disconnect, the runtime unmounts component handles, stops Blade effects, unbinds directives/slots, and unregisters devtools metadata. That cleanup is a meaningful part of the module’s memory story. 

> **Note**
> Suspense also invalidates in-flight work by incrementing its token on disconnect, so stale async completions do not keep mutating a dead host. 

---

# **11. Recommended Optimization Patterns**

## **11.1 For high-frequency local UI updates**

Use:

* component-backed mode
* `shadow: false` or simple open-shadow widgets
* `compileSlots: false` unless needed
* `devtools: false` in production-sensitive builds

Why: this keeps you on the microtask-coalesced update path and avoids per-update view execution + morph + compile overhead. 

---

## **11.2 For SSR-heavy pages**

Use:

* `hydrate: "auto"`
* server helper `renderWebComponentToString(...)`
* container-scoped `hydrateWebComponents(container)` after streamed insertion
* Blade mode only when view parity is the real goal

Why: you preserve server DOM on first connect and avoid rescanning the entire document repeatedly.   

---

## **11.3 For design-system widgets**

Use:

* open Shadow DOM
* stable CSS strings
* native slots only when you genuinely need projection

Why: shadow-mode style adoption is efficient, and stable scope ids maximize stylesheet reuse.  

---

## **11.4 For streamed async content**

Use:

* suspense only around meaningful async boundaries
* fewer, larger chunks
* append mode only when accumulation is the desired UX

Why: each suspense chunk can trigger another directive rebind, so chunk count is a real multiplier. 

---

## **11.5 For form-associated elements**

Enable form association only when you truly need native form submission/restore/validity integration. Otherwise keep it off and avoid the extra internals path entirely. 

---

# **12. Avoid This**

These patterns are valid, but they are usually poor performance choices.

| Avoid                                                                      | Why it hurts                                           | Better choice                                             |
| -------------------------------------------------------------------------- | ------------------------------------------------------ | --------------------------------------------------------- |
| using Blade mode for tiny, fast-changing local widgets                     | every rerender pays view + morph + compile costs       | component-backed mode                                     |
| calling `hydrateWebComponents(document)` after every small streamed insert | rescans too much DOM                                   | hydrate the specific container                            |
| enabling `compileSlots: true` everywhere                                   | adds compile work you may not need                     | enable only when slot/light-DOM directives actually exist |
| producing lots of tiny suspense chunks                                     | chunk count multiplies apply + rebind cost             | emit fewer, larger chunks                                 |
| generating unique CSS strings per instance                                 | reduces sheet reuse, increases style churn             | use classes/CSS vars/stable styles                        |
| reflecting large JSON props constantly                                     | extra serialize + attribute churn                      | reflect only small public props                           |
| defaulting to closed shadow roots for everything                           | more awkward inspection and a less reusable style path | prefer open shadow unless privacy is required             |

---

# **13. Performance Troubleshooting Matrix**

| Symptom                                             | Likely cause                                                                  | Best fix                                                                                        |
| --------------------------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| prop-heavy widgets feel “chatty”                    | updates are spread across multiple turns instead of being naturally coalesced | batch higher-level writes together where possible                                               |
| first render is slower than expected on SSR pages   | hydration is not being detected, so the runtime replaces instead of attaching | verify SSR markers/payload and keep `hydrate: "auto"`                                           |
| Blade-backed island feels expensive on every change | full view execution + morph + directive rebind is happening                   | move hot local state into a component-backed child, or reserve Blade for larger view boundaries |
| streamed suspense UI janks                          | too many tiny chunks, each rebinding directives                               | coarsen chunk size or switch to append mode only when accumulation is required                  |
| many repeated widget mounts cause stylesheet churn  | CSS text/name is not stable enough for reuse                                  | stabilize the scope name/CSS and avoid per-instance style generation                            |
| large streamed pages still hitch                    | upgrade scan scope is too broad                                               | call `hydrateWebComponents()` on the smallest injected subtree                                  |

---

# **14. Summary**

The performance story of `webComponent.js` is strong, but it is **path-dependent**.

The module is fastest when you stay on its cheap paths:

* component-backed updates
* microtask-coalesced prop waves
* SSR attach-in-place hydration
* shared scoped stylesheet reuse
* container-scoped deterministic upgrades

It gets heavier when you opt into its richer paths:

* Blade view execution
* subtree morphing
* directive rebinding after every rerender
* streamed suspense chunks
* large-scale DOM scans

That is exactly what you want from a production module:

> **cheap for common widgets**
> **powerful for SSR and view-driven islands**
> **explicit about where the extra work lives**

If you remember just one rule from this chapter, make it this:

> **Choose the lightest renderer mode that still matches your real architectural need.**

That single decision does more for performance in this module than any micro-optimization.

---

## **CHAPTER 9 COMPLETE**

Reply: “Begin Chapter 10” to continue.
