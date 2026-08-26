# **RawNode Reactive — html.js Documentation**

## **CHAPTER 8 — Performance Characteristics & Optimizations**

*(Production-Grade, Enterprise-Level Documentation)*

---

### In this chapter

You’ll learn how `html.js` performs under real workloads, what operations are “hot”, how its scheduling avoids UI jank, and what patterns give you the best speed + lowest memory footprint — **strictly based on the code in `resources/assets/js/reactive/libs/html.js`**.

---

# **8.1 Performance Mental Model**

`html.js` is **not a virtual DOM**. Its performance profile is dominated by:

1. **Template planning + caching**
   A `TemplateStringsArray` becomes a “plan” containing:

   * one static **markup skeleton**
   * a list of **attribute holes** (special-cased for `r-*` attribute value interpolations)

2. **DOM stamping**
   The plan’s markup is parsed once into a `<template>` and `tpl.content` becomes the working `DocumentFragment`.

3. **Hole binding** (fine-grained)

   * **Attribute holes** (e.g. `r-on:click=${handler}`) are mounted **synchronously** via directive interop.
   * **Non-attribute holes** become **comment anchor pairs** (`<!--rnr:s i-->...<!--rnr:e i-->`) and are bound:

     * immediately if constant
     * via `effect()` if the value is a function (reactive/live)

4. **Directive compilation (deferred)**
   After stamping + binding, `html.js` defers:

   * `compileAll(frag, ctx, router)`
   * `compileRegistry(frag, ctx, router)`
   * `compileOnBind(frag, ctx)`

   These happen inside `deferEffects(() => { ... })`, meaning they’re intentionally **batched and flushed non-blockingly**.

> Note
> `html.js` optimizes for “DOM-first + fine-grained effects”, with **cooperative scheduling** (microtask / rAF / idle) to avoid long tasks.

---

# **8.2 Complexity & Hot Paths**

The following table describes the dominant work in `html.js` for **one render**.

| Operation                                 |                        Complexity (rough) | What triggers it                            | Notes                                                                    |
| ----------------------------------------- | ----------------------------------------: | ------------------------------------------- | ------------------------------------------------------------------------ |
| Template plan build (`getTemplatePlan`)   | **O(total static string length + holes)** | First time a given template literal is used | **Cached** in a `WeakMap` keyed by `TemplateStringsArray`.               |
| DOM parse (`template.innerHTML = markup`) |                      **O(markup length)** | Every render                                | Depends on browser HTML parser.                                          |
| Attribute hole lookup (`findByAttr`)      |                       **O(E)** worst-case | For each `r-*` attribute interpolation      | Uses `querySelector()` (fast) or a TreeWalker fallback.                  |
| Anchor lookup (`findAnchors`)             |                         **O(C)** per hole | For each non-attr interpolation             | Walks comment nodes to find `rnr:s i` / `rnr:e i`.                       |
| Binding constant holes                    |                                  **O(H)** | Constant primitives or Nodes                | Performs DOM inserts once.                                               |
| Binding live holes (`effect`)             |                       **O(U)** per update | Function-valued hole                        | Re-runs on dependency changes.                                           |
| Directive compilation passes              |                   typically **O(E)** each | Every render / hydrate                      | `compileAll`, `compileRegistry`, `compileOnBind` can each scan subtrees. |

Legend:

* `E` = number of elements in the rendered subtree
* `H` = number of holes (interpolations)
* `C` = number of comment nodes (≈ `2 * H` for anchor pairs)
* `U` = update frequency * cost of each update

✅ **Confirmed from code**:

* Non-attribute holes insert **two comment markers per hole**.
* Binding work is chunked in groups of **64 holes** and scheduled via `getDirectiveSchedulerPolicy()` (“microtask”, “raf”, or “idle”).
* Directive compilation is deferred via `deferEffects()`.

---

# **8.3 Template Cache: How to Make It Work for You**

`html.js` caches the “template plan” in:

* `TPL_CACHE = new WeakMap()` keyed by the **exact** `TemplateStringsArray`.

This means the cache works best when your templates are **static tagged template literals** in code.

### ✅ Best practice: reuse the same template literal shape

```js
import { html, renderInto } from "./html.js";
import { signal } from "./reactivity.js";

const count = signal(0);

// ✅ This template literal is stable → plan is cached.
const view = html`
  <div>
    Count: ${() => count()}
  </div>
`;

renderInto(document.getElementById("app"), view);
```

### ⚠️ Anti-pattern: generating templates dynamically

If you create templates in a way that changes the literal identity or shape frequently, you lose cache value and force repeated plan construction + parsing.

> Tip
> Prefer **composing nodes** (with `h()` or nested `html` calls) over dynamically assembling markup strings.

---

# **8.4 Hole Updates: Pick the Right Update Strategy**

A “hole” is one `${...}` interpolation in `html` templates.

## **8.4.1 Constant values are fastest**

These cost a single insert and no `effect()`.

```js
const node = html`<p>Hello ${"world"}!</p>`; // constant text
```

## **8.4.2 Function holes are reactive — but can be more expensive per update**

When a hole is a function, `html.js` creates an `effect(() => { ... })` and on each re-run it uses:

* `insertBetween(start, end, ...)`
* which **removes everything between anchors**
* then inserts new content

### Why this matters

For text-only updates, this means **new Text nodes are created repeatedly**, rather than updating `textContent` on a stable node.

✅ **Optimization pattern for “hot text”**: use `r-bind:textContent` instead of a text hole

Because attribute holes for `r-*` directives are programmatically mounted, you can do:

```js
import { html, renderInto } from "./html.js";
import { signal } from "./reactivity.js";

const count = signal(0);

const view = html({
  count
})`
  <div>
    <!-- ✅ Updates via r-bind (in-place), not node replacement -->
    <span r-bind:textContent=${count}></span>
  </div>
`;

renderInto(document.querySelector("#app"), view);
```

**Why it’s faster** (in this implementation):

* `r-bind:textContent` updates the element’s text content directly (via directive system)
* avoids “remove and re-insert nodes between anchors” on each change

## **8.4.3 Node-returning holes are powerful — but can be costly if you recreate nodes**

If your hole function returns a **fresh DOM node each time**, `html.js` will:

* replace the region between anchors
* then defer directive compilation on the inserted node (`compileAll`, `compileOnBind`)

✅ **Best practice**: reuse nodes where possible, or use keyed list directives for lists.

---

# **8.5 Attribute Holes: Fast Directive Interop with a Real Cost Model**

Attribute holes are a special optimization for cases like:

```js
html(ctx)`<button r-on:click=${ctx.onClick}>Click</button>`
```

Internally, `html.js`:

1. Inserts a sentinel string into the attribute value (e.g. `__RNR_ATTR_0__`)
2. Locates the element by querying `[r-on\:click="__RNR_ATTR_0__"]`
3. Builds a descriptor with `parseAttrDescriptor(attrName, key)`
4. Mounts it via `applyDirectiveAttr(el, desc, localCtx, { router })`
5. Removes the attribute to avoid downstream reprocessing

### Performance impact

* **Pro**: avoids parsing arbitrary JS expressions; directive value is pulled from `ctx` by key.
* **Con**: requires an element lookup per attribute hole (`querySelector` or TreeWalker fallback).

✅ **Best practice**

* Attribute holes are great for **event handlers**, **bindings**, and **router-aware directives**.
* Keep attribute holes **small in count**, especially in large lists.

---

# **8.6 Cooperative Scheduling: Avoiding Main-Thread Jank**

`html.js` uses two layers of cooperative scheduling:

## **8.6.1 Hole binding chunking (BATCH = 64)**

Non-attribute holes are bound in groups of 64:

* binds 64 holes
* yields using the scheduler policy
* continues

This prevents a template with hundreds of holes from blocking the UI.

## **8.6.2 Scheduling policy is shared with directives**

`html.js` reads scheduler policy from:

* `getDirectiveSchedulerPolicy()` (from `directives.js`)

This means you can tune the system globally via `directives.js`:

```js
import { setDirectiveSchedulerPolicy } from "./directives.js";

// ✅ Prefer rendering work to align with frames (smoother UI)
setDirectiveSchedulerPolicy({ mode: "raf", budgetMs: 10 });

// Alternative: “idle” for background-ish work
// setDirectiveSchedulerPolicy({ mode: "idle", budgetMs: 8 });
```

### Recommended scheduler presets

| Goal                             | Policy                               | Why                                                             |
| -------------------------------- | ------------------------------------ | --------------------------------------------------------------- |
| Fastest interactivity            | `{ mode: "microtask", budgetMs: 7 }` | Minimizes latency; can risk long microtask chains on huge work. |
| Smooth UI / animations           | `{ mode: "raf", budgetMs: 8–12 }`    | Work aligns with frames; reduces jank.                          |
| Background hydration / big lists | `{ mode: "idle", budgetMs: 7–12 }`   | Lets browser prioritize input/paint.                            |

> Tip
> If you render very large trees (or hydrate lots of SSR HTML), prefer `raf` or `idle` so compilation + binding doesn’t monopolize the main thread.

---

# **8.7 Memory & Cleanup: Performance Over Time**

Performance isn’t just “how fast the first render is” — it’s whether your app stays fast after navigation, re-renders, and DOM replacements.

## **8.7.1 What `renderInto().dispose()` actually disposes**

`renderInto()` tracks:

* `node.__rnr_dispose` **if present**

And `build()` sets `node.__rnr_dispose` to dispose **hole effects created by `bindHole()`**.

✅ **Confirmed**: this covers only the effects created for **function-valued template holes**.

## **8.7.2 Directive compilation disposers are not collected by `html.js`**

`compileAll(...)`, `compileRegistry(...)`, and `compileOnBind(...)` are invoked, but their return values (disposer functions) are **not stored** by `html.js`.

That means directive-related effects/listeners rely on the directive system’s own cleanup strategy (e.g., per-node cleanup buckets).

### Practical performance guidance

* If you repeatedly mount/unmount large subtrees, **always keep a disposal strategy**:

  * Prefer `renderInto(...).dispose()` for hole effects
  * For directive cleanup, prefer removing nodes via whichever subsystem performs disposal (commonly a DomX-integrated disposal path), or explicitly dispose through directive utilities if your app uses direct DOM removal.

> Warning
> If you remove DOM nodes directly (e.g., `el.remove()`) without running the directive cleanup mechanism, you may retain effects/listeners longer than intended, which can degrade performance over time.

## **8.7.3 `h()` reactive children and long-lived effects**

`h()` creates “live text children” by:

* creating a Text node
* running `effect(() => { t.textContent = ... })`
* storing disposers on `el.__h_disposers`

There is **no automatic disposal hook** attached by `h()` itself.

✅ **Performance implication**:

* For short-lived elements created by `h()`, provide your own cleanup path (or rely on a higher-level cleanup system) so reactive child effects don’t continue running after DOM removal.

---

# **8.8 High-Impact Optimization Recipes**

These are concrete patterns that reliably improve real-world performance in this module.

## **8.8.1 Prefer `hydrate()` for SSR: no DOM recreation**

Hydration compiles/binds **in place**, avoiding DOM creation cost.

```js
import { hydrate } from "./html.js";

hydrate(document.getElementById("app"), null, {
  ctx: { /* signals/handlers */ },
  router: null,
});
```

Use this when:

* you already have server-rendered HTML
* you want to attach directives + bindings without rebuilding nodes

## **8.8.2 For high-frequency updates, prefer in-place binders**

Instead of:

```js
html`<span>${() => count()}</span>`
```

Prefer:

```js
html({ count })`<span r-bind:textContent=${count}></span>`
```

This avoids repeated node replacement between anchors.

## **8.8.3 Avoid `htmlUnsafe()` in reactive update loops**

`htmlUnsafe()` causes:

* `innerHTML` parsing
* fragment extraction
* insertion

That’s inherently heavier than updating text or properties.

Use it for:

* trusted server-rendered fragments
* rare updates
* content that must be HTML

Not for:

* frequently changing UI (counters, timers, typing feedback)

## **8.8.4 Don’t recompile big subtrees on every update**

A function hole that returns a new Node triggers compilation for that new subtree.

Prefer:

* returning **stable nodes**
* or using directive-driven updates (bind, model, for)
* or splitting UI into smaller chunks that update independently

---

# **8.9 “Avoid This” List (Performance Footguns)**

* **Massive numbers of template holes** in a single `html\``` call

  * Each hole requires anchor discovery + binding logic.
* **Using function holes for rapid text updates**

  * This implementation replaces nodes rather than updating a stable text node.
* **Recreating DOM nodes inside reactive hole functions**

  * Leads to repeated DOM churn + repeated compilation.
* **Frequent `htmlUnsafe()` updates**

  * Repeated `innerHTML` parsing is expensive and GC-heavy.
* **Unmounting without disposal**

  * Effects keep running and scheduling even if DOM is gone (wasted CPU + memory).

---

# **8.10 Summary**

`html.js` is designed for **fast initial DOM stamping** + **fine-grained reactive updates**, with performance safeguards that matter in production:

* ✅ Cached template planning (`WeakMap<TemplateStringsArray, plan>`)
* ✅ Chunked hole binding (groups of 64) with cooperative scheduling
* ✅ Deferred compilation via `deferEffects()` to reduce thrash
* ✅ Directive attribute hole interop without string-eval

Your biggest wins come from:

* using stable templates (cache-friendly),
* choosing **in-place binding** (`r-bind:*`) for hot updates,
* avoiding frequent `htmlUnsafe()` parsing,
* and always having a cleanup path for long-lived apps.

---

Reply: **“Begin Chapter 9”** to continue.
