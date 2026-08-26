# **RawNode Reactive — `resources/assets/js/reactive/libs/domx.js` Documentation**

## **CHAPTER 16 — DomX & RawNode Reactive Integration Patterns**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What “Integration” Means in DomX**

DomX is intentionally “low-level” in the RawNode Reactive stack:

* It **does not** own application state.
* It **does not** define a template language.
* It **does** provide:

  * a chainable DOM wrapper (`$()` / `DomX`)
  * a small event bus (`on/off/emit`)
  * cooperative schedulers (policy + time slicing)
  * disposal semantics (manual + auto-dispose)
  * bindings that are “effect-driven” (signal-aware via the imported `effect`)

Integration, in practice, means:

1. **Reactive runtime → DomX** (effects write to DOM through DomX)
2. **Directives layer ↔ DomX** (directives emit lifecycle events into DomX; DomX adopts directive scheduling policy)
3. **Other subsystems (router, morph, devtools, transitions) → DomX** through:

   * the DomX bus (`emit`)
   * plugin hooks (`use(plugin)`)
   * the global bridge (`__DX__`, `__DOMX__`) for build-free setups

---

# **2. The Integration Map (Who Talks to Whom)**

## **2.1 DomX ↔ Helpers: Shared scheduling policy**

DomX imports `getHelpersPolicy`, `setHelpersPolicy`, and `timeSlice`. When DomX scheduler policy is configured, it **pushes the same mode/sliceMs into helpers** to keep time slicing consistent across the ecosystem.

* Helpers policy defaults to `{ mode: "microtask", sliceMs: 7 }`.
* `timeSlice()` yields work cooperatively based on policy.

## **2.2 DomX ↔ Directives: Lifecycle + cleanup + scheduler adoption**

Directives import DomX and use it in three key ways:

1. **Directive lifecycle events** are forwarded into DomX by calling `domxEmit("directive:<phase>", payload)` (wrapped in `dxEmit`).
2. **Directive disposers** for Elements are registered via `$(target).cleanup(fn)` so that **DomX disposal (manual or auto) will also clean directive resources**.
3. DomX **attempts to import directives** and, if available, **adopts directive scheduler settings** by reading `getDirectiveSchedulerPolicy()` and mapping `{ budgetMs } → { sliceMs }`.

## **2.3 DomX ↔ Reactive runtime: “effect-driven DOM writes”**

DomX’s bindings rely on an imported `effect` (from `effect-shim.js`) to re-run DOM writes when reactive inputs change.

---

# **3. Bootstrapping Patterns**

## **3.1 DOM-ready startup: `$(fn)`**

A simple—but extremely useful—pattern in build-free apps is:

```js
import $ from "./domx.js";

$(() => {
  // Runs after DOMContentLoaded (or immediately if already loaded).
  console.log("App booted");
});
```

DomX treats `$(function)` as a “ready callback” and returns an empty collection.

## **3.2 Enable auto-dispose early**

If you expect DOM nodes to be removed by *something other than DomX* (morphing, router swaps, `innerHTML` elsewhere, etc.), enable auto-dispose up front:

```js
import { configureDomxAutoDispose } from "./domx.js";

configureDomxAutoDispose({ enabled: true });
// Optional: configureDomxAutoDispose({ enabled:true, root: document.getElementById("app"), subtree: true })
```

DomX’s auto-dispose uses a `MutationObserver` to detect removed nodes and dispose them (including time-sliced cleanup for large batches).

### When to scope it

* **Whole-document** (`document.documentElement`) is the default root when enabled.
* Prefer scoping to a top-level app container if you want fewer observer events.

---

# **4. Unifying Scheduling Across DomX, Helpers, and Directives**

Scheduling integration is the difference between:

* smooth UI updates under load, and
* long tasks / jank when large DOM trees bind or dispose.

## **4.1 The three policy sources**

1. **Helpers policy**: `{ mode, sliceMs }` via `setHelpersPolicy/getHelpersPolicy`
2. **DomX policy**: `POLICY` with `configureDomxScheduler({ mode, sliceMs })`
3. **Directives policy**: `{ mode, budgetMs }` via `setDirectiveSchedulerPolicy/getDirectiveSchedulerPolicy`

## **4.2 DomX will “adopt” directive policy (best-effort, one-time read)**

On module init, DomX tries to import `./directives.js`, reads `getDirectiveSchedulerPolicy()`, and if it sees `{ mode, budgetMs }`, it maps that into:

* `POLICY.mode = dp.mode`
* `POLICY.sliceMs = dp.budgetMs | 0`
* then calls `setHelpersPolicy({ mode, sliceMs })`

This is *best-effort*:

* it’s asynchronous (dynamic import),
* and it’s effectively a snapshot at that time.

## **4.3 Recommended strategies**

### Strategy A: “DomX is the source of truth” (simplest)

If you don’t care about directives having their own scheduler policy, configure DomX once:

```js
import { configureDomxScheduler } from "./domx.js";

configureDomxScheduler({ mode: "raf", sliceMs: 8 });
```

This also updates helpers policy immediately.

### Strategy B: “Directives is the source of truth” (directive-heavy apps)

If your app is directive-first, set the directive scheduler early, *then* configure DomX (or rely on adoption):

```js
import { setDirectiveSchedulerPolicy } from "./directives.js";
import { configureDomxScheduler } from "./domx.js";

// directives policy (has budgetMs)
setDirectiveSchedulerPolicy({ mode: "idle", budgetMs: 10 });

// domx policy uses sliceMs
configureDomxScheduler({ mode: "idle", sliceMs: 10 });
```

Directives policy shape is `{ mode: "microtask"|"raf"|"idle", budgetMs: number }`.

### Strategy C: “Let DomX adopt directives (no explicit sync)”

If you do this, understand it’s “good enough” for many apps, but not guaranteed if policy changes later. DomX only adopts if it sees a usable policy at import time.

---

# **5. Directive Lifecycle Events as a First-Class Integration Surface**

Directives emit lifecycle events into DomX via:

```js
domxEmit(`directive:${phase}`, payload)
```

wrapped as `dxEmit(phase, payload)`.

DomX also exposes a matching emitter:

```js
domx.directive("mount:start", meta);
// emits "directive:mount:start"
```

via `directivePhase(phase, meta)`.

## **5.1 What you can listen for**

At minimum, directives emit phases like:

* `mount:start`, `mount:end`
* `update:start`, `update:end`
* `unmount:start`, `unmount:end`
* `error` (with additional info like `{ phase, error, value }`)

## **5.2 Observability / devtools pattern**

A lightweight “directive profiler”:

```js
import { on } from "./domx.js";

const offMount = on("directive:mount:start", (meta) => {
  // meta.el, meta.name, meta.arg, meta.expr ...
  console.debug("[directive mount]", meta.name, meta.arg, meta.el);
});

const offError = on("directive:error", (meta) => {
  console.warn("[directive error]", meta.phase, meta.error);
});

// later:
// offMount(); offError();
```

The simplified directive binder (for `r-on:*` / `x-model`) explicitly emits `mount:*`, `update:*`, `unmount:*`, and `error` events using `dxEmit(...)`.

## **5.3 Use cases

* **Devtools overlay**: show active directives on hover.
* **Performance tracing**: time `mount:start → mount:end`, count updates.
* **Error reporting**: send `directive:error` to a centralized logger with element metadata.

---

# **6. Cleanup Bridging: The “Golden Rule” for Cross-Module Safety**

If you integrate DomX with anything that allocates resources, always answer:

> “What disposes this when the node is removed?”

Directives solve this by registering cleanup through DomX when possible:

* For Elements: `$(target).cleanup(fn)` so DomX cleanups run even if removal happens outside directives.
* For non-Elements: directives fall back to a local disposer bucket (since DomX cleanup is element-centric).

## **6.1 Pattern for custom modules (“component-like” code)**

If you create an effect + event listener, bind them to the element’s lifecycle:

```js
import $, { configureDomxAutoDispose } from "./domx.js";
import { signal } from "./reactivity.js"; // or your chosen signal impl

configureDomxAutoDispose({ enabled: true });

export function mountCounter(el) {
  const count = signal(0);

  // effect-like re-render
  const stop = count.effect
    ? count.effect(() => { el.textContent = String(count()); })
    : null;

  const onClick = () => count.set ? count.set(count() + 1) : null;
  el.addEventListener("click", onClick);

  // unify disposal
  $(el).cleanup(() => {
    try { stop && stop(); } catch {}
    try { el.removeEventListener("click", onClick); } catch {}
  });

  return el;
}
```

Even if your module doesn’t use directives, the concept is the same: **attach cleanup to the node** so DomX disposal can collect it.

## **6.2 Why this matters in integrated systems**

* directives may remove nodes as part of `r-if` toggling
* routers may swap page containers
* morphing may replace subtrees
* third-party widgets may call `element.remove()`

If cleanup is registered with DomX, you can remove nodes “from anywhere” and still avoid leaks.

---

# **7. Integrating with the Measure/Mutate Pipeline (Layout-Safe Composition)**

DomX includes a “FastDOM-like” pipeline:

* `domx.measure(fn)` queues **reads**
* `domx.mutate(fn)` queues **writes**
* `flushDomxPipeline()` runs reads then writes, time-sliced if needed

## **7.1 Pattern: animate based on measured layout**

```js
import { measure, mutate } from "./domx.js";

async function moveToTop(el) {
  const rect = await measure(() => el.getBoundingClientRect());
  await mutate(() => {
    el.style.transform = `translateY(${-rect.top}px)`;
  });
}
```

This pattern is a strong integration point for:

* transitions plugins
* routers doing scroll restoration
* morph engines needing to measure before patching
* virtualization lists

## **7.2 Pipeline policy control**

`configureDomxPipeline({ mode, sliceMs })` controls how the pipeline flush is scheduled, and will time-slice large task batches via `timeSlice(...)` when necessary.

---

# **8. Plugins as “Adapters” Between Subsystems**

Even if you never touch the directives system, plugins let you integrate cross-cutting features with minimal coupling.

DomX’s plugin system is designed for:

* instrumentation (timings, counters)
* DOM safety checks
* transitions (enter/leave)
* standardized event binding policies

The key idea:

* install with `use(plugin)`
* DomX calls plugin hooks (like `onUpdate`, `beforeHtml`, etc.) in its mutation/binding methods
* plugin can also subscribe to bus events via `on("mutate:start", ...)` etc.

## **8.1 Example plugin: mutation tracer**

```js
import { use, on } from "./domx.js";

use({
  install() {
    const off1 = on("mutate:start", (ctx) => console.time(`mutate:${ctx.op || "?"}`));
    const off2 = on("mutate:end",   (ctx) => console.timeEnd(`mutate:${ctx.op || "?"}`));
    return () => { off1(); off2(); };
  },
});
```

Bus events exist because DomX builds phase names like `"mutate:start"` / `"mutate:end"` and exposes `on(event, handler)` for subscription.

---

# **9. Build-Free Interop: the Global Bridge (`__DX__`, `__DOMX__`)**

DomX publishes a small global bridge so that:

* scripts loaded **before** DomX can queue prototype extensions, and
* scripts loaded **after** DomX can access the namespace.

Mechanism summary:

* `__DX__` has `{ proto, wait, domx }`
* if DomX loads later, it sets `proto = DomX.prototype` and flushes functions stored in `wait`

## **9.1 Pattern: extend DomX before it loads**

```html
<script>
  // Plugin loaded before domx.js:
  window.__DX__ = window.__DX__ || { proto: null, wait: [], domx: null };

  window.__DX__.wait.push((proto) => {
    proto.flash = function () {
      return this.addClass("flash");
    };
  });
</script>

<script type="module" src="/resources/assets/js/reactive/libs/domx.js"></script>
```

This is a practical integration path when:

* you’re not bundling,
* you’re progressively enhancing server-rendered pages,
* you’re injecting features through CMS templates.

---

# **10. Worked Integration Example: Directives + DomX Events + Auto-Dispose**

This example shows a coherent setup that:

* enables auto-dispose,
* compiles directives,
* listens to directive lifecycle events.

```js
import $ from "./domx.js";
import { configureDomxAutoDispose, on } from "./domx.js";
import { compile } from "./directives.js";
import { signal } from "./reactivity.js";

// 1) Make disposal robust across all subsystems
configureDomxAutoDispose({ enabled: true });

// 2) Observe directive lifecycle (devtools / logging)
on("directive:mount:start", (meta) => console.debug("mount", meta.name, meta.arg, meta.el));
on("directive:error", (meta) => console.warn("directive error", meta.phase, meta.error));

// 3) App state
const name = signal("Ada");
const ctx = {
  name,
  onClick() { name.set("Grace"); },
};

$(() => {
  // 4) Compile directives in a root
  compile(document.body, ctx);
});
```

Notes grounded in the implementation:

* `compile(root, ctx, router)` exists as a helper that calls `applyDirectivesTree(...)`.
* Directive lifecycle events are bridged into DomX via `dxEmit → domxEmit("directive:<phase>")`.
* Cleanup is bridged through `$(target).cleanup(fn)` for Elements.
* Auto-dispose observes node removals and schedules disposal work safely.

---

## **End of Chapter 16**

Reply: **“Begin Chapter 17”** to continue.
