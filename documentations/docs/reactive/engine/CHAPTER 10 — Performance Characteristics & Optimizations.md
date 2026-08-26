# **RawNode Reactive — Engine.js Documentation**

## **CHAPTER 10 — Performance Characteristics & Optimizations**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`resources/assets/js/reactive/core/Engine.js` is not “slow” or “fast” in one single sense. Its performance profile depends on **which path you use**:

* raw template compilation,
* named-view loading,
* direct function rendering,
* fresh DOM mounting,
* in-place hydration,
* or the legacy morph loop.

That is the right way to think about this module. The biggest wins rarely come from tiny micro-optimizations. They come from choosing the correct entry path:

* `render(viewFn, data)` for the lightest custom render flow,
* `compile()` + `importCode()` when you control literal template source,
* `render("view.name", data)` when named views and loader caching are what you want,
* `hydrateDom()` when the DOM already exists,
* and **not** `hydrateOLD()` for new high-frequency UI updates.

---

# **2. The Performance Model**

The engine’s work falls into five cost buckets.

| Cost bucket            | What happens                                                   | Where it shows up most                                                  |
| ---------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Compile cost           | `Lexer → Parser → Compiler` turns template source into JS      | `compile()`, JIT named-view fallback, inline component templates        |
| View-load cost         | Normalize view key, check `viewCache`, import AOT or fetch+JIT | `render("...")`, `hydrate("...")`, `renderToString("...")`              |
| Execution cost         | `_executeView()` runs view logic and possibly layout logic     | every render/string path, includes, components                          |
| DOM delivery cost      | parse HTML into a `<template>`, mount component output         | `render()`                                                              |
| Hydration/binding cost | bind directives/events/models to existing DOM                  | `hydrate()`, `hydrateDom()`, fallback `compileAll()`, legacy morph loop |

These buckets are visible directly in the source. `compile()` does the compiler pipeline, `loadView()` does AOT/JIT resolution with its own cache, `_executeView()` normalizes sync/async/thunk-style views, `render()` creates a `DynamicView` component and mounts it, and the hydration methods activate existing DOM via the Live DOM adapter or `compileAll()` fallback.

---

# **3. Complexity in Real Terms**

The module is not written with formal Big-O comments, but several costs are inferable from the actual control flow.

| Operation                          | Real complexity                                           | Why                                                                 |
| ---------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------- |
| `templateCache` hit in `compile()` | effectively O(1) lookup                                   | one cache read before any compiler work                             |
| `viewCache` hit in `loadView()`    | effectively O(1) lookup                                   | one `Map` check/get by canonical view name                          |
| Raw `compile()` miss               | grows with template size                                  | lexing, parsing, and AST compilation all process the full template  |
| Named-view JIT miss                | grows with template size **plus** network/import overhead | fetch source, lex, parse, compile, then `new Function(...)`         |
| `includeFirst(views)`              | O(n) in candidate views                                   | tries views in order until one works                                |
| `each(items)`                      | O(n) in items                                             | iterates entries and includes a child view once per item            |
| Layouted `render()`                | one extra view load + one extra view execution            | layout path loads `layoutName` and executes layout view             |
| `hydrateDom()` / `hydrate()`       | grows with hydrated subtree size                          | adapters and fallback binders walk/bind DOM nodes in the subtree    |
| `hydrateOLD()`                     | repeated render + morph + rebind                          | every effect run resolves HTML, morphs, then re-runs `compileAll()` |

The source for `includeFirst()` and `each()` is especially explicit: both are plain loops. `includeFirst()` iterates candidate views until one succeeds, and `each()` iterates all normalized entries and includes a child view for each one. `compile()` and `loadView()` are also straightforward: on misses they run the entire compiler pipeline, and `loadView()` adds AOT/JIT resolution work around that path.

> **Tip**
>
> In this engine, “performance” mostly means **avoiding unnecessary pipeline stages**, not shaving a few cycles off helper functions.

---

# **4. Hot Paths**

# **4.1 `compile()` cache misses**

`compile(template)` first checks `this.templateCache.get(template)`. On a miss, it tokenizes with `Lexer`, parses with `Parser`, compiles with `Compiler`, then stores the generated JS string in the cache.

The compiler output itself is an async-thunk render module:

```js
export function render(ctx) {
  return async () => {
    let html = '';
    const sections = {};
    let layout = null;
    // ...
    if (layout) return { layout, sections };
    return html;
  };
}
```

That means raw compilation cost is proportional to the template’s size and structure, and the execution path later must normalize that thunk shape through `_executeView()`.

### **Optimization**

Compile once, then reuse the imported render function:

```js
const jsCode = await engine.compile(source);
const mod = await engine.importCode(jsCode);

// Reuse mod.render many times
await engine.render(mod.render, dataA);
await engine.render(mod.render, dataB);
```

That pattern avoids repeated lex/parse/compile work for the same source string.

---

# **4.2 Named-view loading is the next big hot path**

When you render a named view, `loadView(name)` first canonicalizes the name, checks `viewCache`, then tries AOT imports. If AOT fails or is unavailable, it falls back to fetching template source and compiling it in the browser via `Lexer`, `Parser`, `Compiler`, and `new Function(...)`.

That makes named-view JIT misses the most expensive miss path in the module:

1. network fetch,
2. lex,
3. parse,
4. compile,
5. function creation,
6. cache write.

### **Optimization**

For hot screens, prefer **AOT precompiled named views** or keep the canonical view name stable so `viewCache` can work for you. `viewCache` is keyed by canonicalized view name, so equivalent names that normalize to the same path benefit from the same cache entry.

> **Warning**
>
> Named-view JIT currently uses `new Compiler(ast)` with no forwarded engine `libPath` or custom directive map, while `engine.compile()` does forward those options. That is not only a feature difference; it can also become a performance/debugging difference if you accidentally force more JIT work than expected.

---

# **4.3 `render()` has two significant work phases**

`render()` has a view-execution phase and a DOM-delivery phase.

First, it resolves and executes the view through `resolveHtml()`. If the result is a layout metadata object, it loads the layout view and executes that too. Then it builds a `DynamicView` component whose `template()` creates a `<template>`, assigns `tpl.innerHTML = html`, and returns `tpl.content`. Finally it mounts that component into a fresh wrapper container via `mount(...)`.

That means the hot work in `render()` is:

* one or two view executions,
* string-to-fragment conversion via `<template>`,
* component mount into a wrapper container.

A subtle performance win here is that `render()` passes a proper component factory to `mount()`, so `mount()` takes its fast delegation path (`if (app && typeof app.mount === "function") return app.mount(...)`) instead of falling back to its plain-render-function branch that does a later `compileAll()` bind pass.

### **Optimization**

Use direct function views for tiny widgets when you do not need named-view loading or compilation ergonomics:

```js
await engine.render((ctx) => `<h1>${ctx.escape(ctx.title)}</h1>`, {
  title: "Fast path"
});
```

This skips named-view resolution and compile-time work entirely. The tradeoff is that you must manage escaping yourself in the function body.

---

# **4.4 Includes, `each()`, and components multiply work**

The engine’s composition features are clean, but they are not free.

`include()` loads a child view, merges contexts, creates a child proxy, and executes the child view. `each()` calls `include()` once per entry. `includeFirst()` tries candidates in order until one succeeds. These are all straightforward runtime loops and extra view executions, not memoized structural shortcuts.

`renderComponent()` can also be hot in complex pages. Inline component templates go through:

1. style scoping,
2. CSS injection,
3. `engine.compile(...)`,
4. `engine.importCode(...)`,
5. then normal view execution.

File-backed components instead use `loadView(...)`, which means they take the named-view path and benefit from its cache behavior.

### **Optimization**

Keep hot-path composition shallow:

* avoid large `@each()` trees when a flatter render is possible,
* avoid generating many unique inline component template strings,
* and prefer stable component/view names so caches can hit. 

---

# **4.5 Hydration paths are not equal**

The module gives you three hydration-style options, and their cost profiles are very different.

## **`hydrateDom()`**

`hydrateDom()` is the lightest SSR activation path in this module because it skips `loadView()` entirely. It just injects `$store`, creates `viewProxy`, installs `__env`, then hydrates via `RawNodeReactiveLiveDomAdapter` or falls back to `compileAll()`.

## **`hydrate()`**

`hydrate()` still loads the named view first, even though the current method body does not execute that `viewFn` afterward. The main work then comes from the same adapter/fallback binding path used for existing DOM activation.

## **`hydrateOLD()`**

`hydrateOLD()` is the heavy path. It installs an `effect(async () => ...)`, re-executes the view, reparses HTML into a `<template>`, morphs the DOM, and then re-runs `compileAll()` after each pass. That is a repeated render + morph + rebind cycle, not a one-time hydration attach path.

### **Optimization**

For existing SSR markup:

* use `hydrateDom()` when you already have the HTML and do not need named-view loading,
* use `hydrate()` only when the named view itself matters to your workflow,
* avoid `hydrateOLD()` for new high-frequency UI updates or large changing subtrees.

---

# **5. Why Modern Hydration Scales Better**

The Live DOM adapter underneath the modern hydration paths is designed to avoid long blocking passes.

It slices large lists with `forEachChunked(items, cb, mode, budget = 7, maxPerSlice = 64)`, yielding via microtask, `requestAnimationFrame`, or idle callbacks between slices. During morph work it collects added nodes, then binds them in small post-morph slices using `deferEffects(() => applyDirectivesTree(node, ctx))`.

That is exactly why `hydrate()` and `hydrateDom()` are better default choices than `hydrateOLD()` for large SSR subtrees: the modern path is built around activation and chunked rebinding, while the legacy path rerenders and recompiles reactively on every effect run.

> **Note**
>
> `hydrate()` and `hydrateDom()` both hardcode `{ schedule: "microtask" }` in `Engine.js`, so the chunking infrastructure exists underneath them, but the high-level engine API does not expose a per-call scheduler knob in this file revision.

---

# **6. Memory Characteristics**

# **6.1 Template cache is bounded**

The constructor creates `this.templateCache` with `maxSize: 500` and `ttl: 0`. That makes compiled-template caching an intentional, bounded part of engine memory behavior.

## **Important caveat**

`Engine.js` passes:

```js
persist: { driver: "idb", key: "blade_tpl_v2" }
```

to `createCache(...)`, while the underlying cache factory normalizes `persist` as a boolean and `persistKey` as a separate option. So the intent to persist compiled templates is clear, but the exact driver/key behavior of that object-shaped `persist` value deserves verification in the wider runtime. Performance-wise, you should not assume persisted compile caching is fully configured just from the constructor call site alone.

# **6.2 Default engine-created store cache is larger and differently tuned**

When no custom store is passed, the engine creates a default store using `createCache()` with no options. In the underlying cache implementation, that means defaults such as:

* `ttl: 0`
* `dedupeInterval: 200`
* `schedule.mode: "microtask"`
* `sliceMs: 7`
* `maxSize: 1000`
* `persist: false`
* `evictOnInit: true`

So the engine effectively runs with two different cache roles by default:

* a smaller template-code cache (`maxSize: 500`),
* and a larger generic store cache (`maxSize: 1000`).

# **6.3 Named-view cache is unbounded in the visible source**

`ViewLoader.js` uses:

```js
const viewCache = new Map();
```

and then stores canonical view functions into it with no visible eviction policy in this file. That is excellent for repeated named-view loads during a session, but it also means loaded view functions stay resident for the life of the page/process unless another layer clears them elsewhere. 

# **6.4 Helper state can outlive a single render if you reuse `data`**

`_setupEnv()` exits early when `data.__env` already exists, and its helper bag closes over `stacks`, `onceSet`, `onceStack`, and `componentStack`. That means reusing the same `data` object across isolated render sessions can also reuse the same helper-state container. That is a correctness concern first, but it is also a memory/lifecycle consideration. 

---

# **7. Micro-costs That Usually Matter Less**

These are real costs, but they are usually secondary compared with compilation, loading, or DOM work.

## **7.1 Proxy access and lazy reactive wrapping**

`createProxy()` unwraps signals/computeds only when a property is read, and only wraps objects with `reactive()` on access. It deliberately avoids reactive-wrapping safe HTML wrappers and attribute bags. That is a good startup optimization because the engine does **not** deep-wrap the entire input tree eagerly up front.

## **7.2 Class and style merging**

`__rn_mergeClass()` normalizes, deduplicates, and rejoins class inputs. `__rn_mergeStyle()` normalizes two style inputs into objects, merges them, then serializes them. These costs grow with the number of class tokens or style entries involved, but they are tiny compared with a view JIT compile or a large subtree hydration pass in normal app work.

Treat these as micro-costs to keep tidy, not as the first place to optimize.

---

# **8. Recommended Usage Patterns for Speed**

# **8.1 Prefer the cheapest correct entry path**

Use this rule of thumb:

| Situation                                   | Fastest sensible path                                          |
| ------------------------------------------- | -------------------------------------------------------------- |
| Tiny dynamic widget                         | `render(viewFn, data)`                                         |
| Literal template source you reuse           | `compile()` once, `importCode()` once, then reuse `mod.render` |
| Named app page in production                | `render("view.name", data)` with AOT available                 |
| Existing SSR HTML, no need to load a view   | `hydrateDom(container, data)`                                  |
| Existing SSR HTML, named view still matters | `hydrate(container, "view.name", data)`                        |

That guidance follows directly from which stages each method triggers or skips.

# **8.2 Warm caches on purpose**

If you know a literal template or inline component template will be used repeatedly, compile/import it once and reuse the executable render function. If you know named views will be used heavily, stabilize the view names and keep AOT output available so `loadView()` can short-circuit to module import and cache hits instead of doing dev-time JIT work.

# **8.3 Avoid work you do not need on SSR pages**

If the server already rendered the markup, do not call `render()` again just to attach behavior. Use `hydrateDom()` or `hydrate()`. The modern hydration paths are built specifically to avoid recreating the HTML first.

# **8.4 Keep hot-path trees shallow**

Large nested include/component trees are elegant, but they amplify view loading and execution cost. `each()` is literally a loop over entries with an include per item. If a section is especially hot, flatten it before micro-optimizing helper internals.

# **8.5 Keep inline component templates stable**

Inline components are great, but each unique template source string becomes a compile/import unit. Reusing a stable template string benefits from `templateCache`; generating many one-off inline templates at runtime does not.

# **8.6 Use fresh `data` objects for isolated renders**

Fresh objects keep helper state isolated and reduce the chance that one render’s stacks, `@once` keys, or component frames become another render’s baggage.

# **8.7 Let the component bridge do its job**

`render()` already uses the delegated `mount(app.mount)` path by creating a proper component factory for `DynamicView`. That is a good fast path. Avoid replacing it with lower-level improvised DOM work unless you are solving a measured bottleneck.

---

# **9. Avoid This**

## **9.1 Recompiling unique template strings inside loops**

Bad pattern:

```js
for (const item of items) {
  const jsCode = await engine.compile(`<li>${item.name}</li>`);
  // ...
}
```

That defeats the template cache because every source string differs.

## **9.2 Relying on named-view JIT in the hottest production paths**

JIT named-view misses pay fetch + compile + function-construction costs. Prefer AOT when view loading is on a critical path.

## **9.3 Using `hydrate()` when `hydrateDom()` would do**

If you do not need named-view resolution, `hydrate()` adds extra work by loading the view first. `hydrateDom()` skips that entirely.

## **9.4 Using `hydrateOLD()` for fast-changing large subtrees**

That path re-executes HTML generation, morphs, and re-runs `compileAll()` on every effect cycle. It is the most expensive lifecycle in this module for dynamic UI. 

## **9.5 Generating many one-off inline component templates**

Inline components are compiled at runtime. Treat them like cached assets, not throwaway per-interaction strings.

## **9.6 Reusing the same `data` object across unrelated render sessions**

That can keep helper state alive longer than intended and make performance debugging much harder because the lifecycle stops being obviously isolated.

---

# **10. Measuring and Troubleshooting Performance**

`Engine.js` itself does not expose a profiler API, but the surrounding runtime gives you a few practical observation points.

## **10.1 Watch which path you are actually taking**

Console signals worth noticing:

* `⚡ VanillaBlade Engine v3 (Isomorphic) Initialized`
* `💧 Hydrating view: ...`
* `View Load Error: ...`
* `View Mount Error: ...`

These are not perf counters, but they tell you whether you are on a render path, hydration path, or failure path.

## **10.2 Use the Live DOM adapter directly when you need deeper instrumentation**

The lower-level `liveDomAdapter` exposes hooks and emits `onMeasure` during morph work, while also chunking post-morph node binding. `Engine.js` does not surface those hooks directly, but if you are diagnosing a hard hydration bottleneck, that lower layer is where the timing instrumentation lives.

## **10.3 Remember that cache hydration is already non-blocking underneath**

The underlying cache uses sliced restore for snapshot hydration:

```js
rx.fromJSON(..., { sliced: true })
```

So if you are hydrating application/store state in the broader RawNode stack, some anti-jank work is already happening below the engine level. 

---

# **11. Summary**

The fastest way to make `Engine.js` perform well is to respect its real architecture:

* **cache hits are cheap**,
* **compile misses are full compiler work**,
* **named-view JIT misses are the heaviest miss path**,
* **layouts cost a second view execution**,
* **includes and `each()` scale with composition breadth**,
* **modern hydration activates existing DOM in chunks**,
* **legacy hydration rerenders and recompiles repeatedly**,
* and **memory behavior differs between template cache, store cache, and view cache**.

The single best performance rule for this module is:

> **Choose the cheapest pipeline that still matches the job.**

That means:

* direct function render for the lightest custom view,
* compile/import reuse for literal source,
* AOT named views for hot app screens,
* `hydrateDom()` for existing SSR markup,
* and avoiding `hydrateOLD()` unless you truly need that legacy morph loop.

Reply: **“Begin Chapter 11”** to continue.
