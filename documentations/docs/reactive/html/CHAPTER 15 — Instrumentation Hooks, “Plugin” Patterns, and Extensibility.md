# **RawNode Reactive — `resources/assets/js/reactive/libs/html.js` Documentation**

## **CHAPTER 15 — Instrumentation Hooks, “Plugin” Patterns, and Extensibility**

*(Production-Grade, Enterprise-Level Documentation)*

---

### *How to extend, observe, and debug `html.js` templates and directive interop without forking core source.*

`html.js` doesn’t ship a formal `use(plugin)` API the way some modules do — but it **does expose reliable “instrumentation seams”** that let you build devtools, analytics hooks, profiling, and runtime diagnostics with **zero changes** to the templating engine.

This chapter documents the **confirmed extension points** visible in the source:

* **`globalThis.RawNodeReactiveBus.emit(...)` taps** (safe, try/catch wrapped)
* **Global UMD exposure** via `globalThis.RawNodeReactiveHTML`
* **Scheduler integration knobs** (via directive scheduler policy + legacy binder non-blocking mode)

> Note
> Everything in this chapter is derived from what `html.js` *actually calls* or *actually publishes*. Where an integration point lives in another module, it’s described only as far as `html.js` depends on it.

---

# **15.1 The Extensibility Surface: What You Can Hook Into**

`html.js` offers three practical “hook layers”:

## **Layer A — RawNodeReactiveBus instrumentation events (✅ Confirmed)**

Internally, `html.js` tries to emit lifecycle signals using:

```js
globalThis.RawNodeReactiveBus?.emit?.("eventName", payload);
```

Those calls are always wrapped in `try { ... } catch {}` blocks, meaning:

* Your tooling hooks **cannot crash rendering** (errors are swallowed)
* The hook overhead is effectively **zero when not installed** (optional chaining)

## **Layer B — Global UMD object (✅ Confirmed)**

At module load time, `html.js` publishes:

```js
globalThis.RawNodeReactiveHTML = {
  html,
  h,
  renderInto,
  hydrate,
  htmlUnsafe
}
```

This lets you wrap or monkey-patch functions in *script-tag* setups and non-bundled environments.

## **Layer C — Cooperative scheduling knobs (✅ Confirmed via imports used by html.js)**

`html.js` consults:

* `getDirectiveSchedulerPolicy()` (from `directives.js`) to decide whether chunk work yields via:

  * microtasks (`Promise.resolve().then(...)`)
  * `requestAnimationFrame(...)`
  * `requestIdleCallback(...)`

It also relies on the legacy binder (`compileOnBind`), which provides its own non-blocking mode (if you choose to configure it).

---

# **15.2 RawNodeReactiveBus Event Catalog**

These are the only bus events emitted by `html.js`:

| Event Name         | When it fires                                                        | Payload shape         | Typical use                                                 |
| ------------------ | -------------------------------------------------------------------- | --------------------- | ----------------------------------------------------------- |
| `onTemplateCreate` | When a template literal’s static “plan” is created and cached        | `{ strings, plan }`   | Cache inspection, template metrics, SSR/hydration debugging |
| `onMountNode`      | When a **constant Node** is inserted into a dynamic hole             | `Node`                | Mount tracing, subtree instrumentation                      |
| `onBindStart`      | Right before an attribute-hole directive is programmatically mounted | `{ el, desc, value }` | Debug directive mounting, profiling                         |
| `onBindEnd`        | Right after mounting finishes (success or after error handling)      | `{ el, desc }`        | Paired timing, diagnostics                                  |

### Payload details

#### **`onTemplateCreate` payload**

```js
{
  strings: TemplateStringsArray, // the literal `strings` identity used as WeakMap key
  plan: {
    markup: string,             // cached skeleton HTML (trimmed)
    attrHoles: Array<{
      name: string,             // directive attribute name, e.g. "r-on:click"
      sentinel: string,         // e.g. "__RNR_ATTR_0__"
      index: number             // interpolation index that supplies the value
    }>
  }
}
```

#### **`onBindStart` payload**

```js
{
  el: Element,                  // element that had the r-* attribute hole
  desc: {                       // output of parseAttrDescriptor(name, exprKey)
    name: string,               // directive name ("on", "bind", "if", ...)
    arg: string|null,
    mods: string[],
    mod: Record<string, any>,
    expr: string                // temp key like "__rnr_val_0__"
  },
  value: any                    // actual interpolation value for that attribute hole
}
```

#### **`onMountNode` payload**

* A raw `Node` reference.
* Emitted only for the case where a hole’s value is a `Node` **at bind time** (not for strings, not for `htmlUnsafe`, and not guaranteed for later updates).

> Tip
> If you need to correlate nodes back to “which hole index,” you’ll need to do it yourself (e.g., map nodes to a WeakMap during `onBindStart` or infer from DOM structure). `html.js` does not emit the hole index.

---

# **15.3 Installing a Minimal Bus (Copy/Paste Ready)**

If your environment doesn’t already define `RawNodeReactiveBus`, you can install a tiny one.

```js
// Install BEFORE creating templates with html`...`
globalThis.RawNodeReactiveBus ??= {
  emit(name, payload) {
    // keep this fast; this runs on hot paths
    console.log("[RawNodeReactiveBus]", name, payload);
  }
};
```

### A more practical “fan-out” bus

```js
function createBus() {
  const handlers = new Map(); // eventName -> Set(fn)

  return {
    on(name, fn) {
      const set = handlers.get(name) ?? new Set();
      set.add(fn);
      handlers.set(name, set);
      return () => set.delete(fn);
    },
    emit(name, payload) {
      const set = handlers.get(name);
      if (!set) return;
      for (const fn of set) {
        try { fn(payload); } catch {}
      }
    }
  };
}

globalThis.RawNodeReactiveBus = createBus();
```

---

# **15.4 Real-World “Plugins” You Can Build with These Hooks**

## **15.4.1 Template cache profiler (onTemplateCreate)**

Scenario: you want to know how many distinct template literals are being created.

```js
globalThis.RawNodeReactiveBus.on("onTemplateCreate", ({ plan }) => {
  const attrCount = plan.attrHoles.length;
  const size = plan.markup.length;
  console.debug(`[tpl] created: ${size} chars, attrHoles=${attrCount}`);
});
```

**What this tells you**

* If this logs repeatedly for the “same” UI, it likely means you’re constructing templates dynamically rather than reusing the same literal site.

**Gotcha**

* Caching is keyed by `TemplateStringsArray` identity (template literal site), not by markup string.

---

## **15.4.2 Directive mount tracer (onBindStart/onBindEnd)**

Scenario: debug why `r-on:click=${...}` isn’t wiring.

```js
const t0 = new WeakMap();

globalThis.RawNodeReactiveBus.on("onBindStart", ({ el, desc, value }) => {
  t0.set(el, performance.now());
  console.log("[bind:start]", desc.name, desc.arg, { el, value });
});

globalThis.RawNodeReactiveBus.on("onBindEnd", ({ el, desc }) => {
  const dt = performance.now() - (t0.get(el) ?? performance.now());
  console.log("[bind:end]", desc.name, desc.arg, `+${dt.toFixed(2)}ms`);
});
```

**What this tells you**

* Whether the attribute-hole path is being detected and mounted at all.
* Which directive name/arg/modifiers were parsed from the attribute name.

**Gotcha**

* `html.js` removes the directive attribute after mounting. That’s expected.

---

## **15.4.3 Constant node mount logger (onMountNode)**

Scenario: you want to see when components/partials are inserted as Nodes.

```js
globalThis.RawNodeReactiveBus.on("onMountNode", (node) => {
  console.debug("[mount:node]", node.nodeType, node);
});
```

**Use cases**

* Track “component” insertion (when you pass `Node`s as holes).
* Detect unexpected Node churn.

---

## **15.4.4 Wrapping global exports for lightweight metrics (RawNodeReactiveHTML)**

Scenario: script-tag usage (or ESM but still want global hooks): count how often views mount.

```js
const api = globalThis.RawNodeReactiveHTML;
if (api) {
  const _renderInto = api.renderInto;

  api.renderInto = function renderIntoWrapped(target, view, opts) {
    const t = performance.now();
    const res = _renderInto(target, view, opts);
    console.log("[renderInto]", `+${(performance.now() - t).toFixed(2)}ms`, { target, opts });
    return res;
  };
}
```

> Warning
> Avoid doing heavy work in wrappers — `renderInto()` is a user-level mount primitive and should stay fast.

---

# **15.5 Scheduling Knobs that Affect `html.js` Behavior**

## **15.5.1 Directive scheduler policy affects hole binding chunking**

When `html.js` binds many non-attribute holes, it does so in batches (`BATCH = 64`) and yields between chunks using:

* `requestAnimationFrame` when policy mode is `"raf"`
* `requestIdleCallback` when policy mode is `"idle"`
* microtasks otherwise

`html.js` reads the policy using:

```js
getDirectiveSchedulerPolicy()
```

### Practical configuration (lives in `directives.js`)

```js
import { setDirectiveSchedulerPolicy } from "./directives.js";

// Prefer rAF chunking for smoother frames:
setDirectiveSchedulerPolicy({ mode: "raf", budgetMs: 12 });

// Or idle chunking for background-ish work:
setDirectiveSchedulerPolicy({ mode: "idle", budgetMs: 8 });
```

**What `html.js` actually uses**

* Only `mode` is used to choose the yield mechanism.
* `budgetMs` is *not* consumed directly by `html.js`’s chunk scheduler (it uses fixed batch sizes), but may matter for directive-layer chunking elsewhere.

---

## **15.5.2 Legacy binder non-blocking mode (compileOnBind)**

`html.js` calls `compileOnBind(...)` as part of its directive interop pipeline. That binder has a non-blocking queue that can run on:

* microtasks (default)
* rAF
* idle callback

### Configuration (lives in `directives-on-bind.js`)

```js
import { setNonBlockingMode } from "./directives-on-bind.js";

setNonBlockingMode("raf");   // or "idle" (if supported), or "microtask"
```

> Note
> This affects how the legacy `r-on`/`r-bind` binder schedules its DOM work — `html.js` itself does not expose a dedicated knob for this.

---

# **15.6 Safety and Best Practices for Hooks**

## **Keep hooks fast**

These events can fire on hot paths (especially in UI-heavy apps). Prefer:

* counters
* lightweight logs (behind a dev flag)
* pushing records into an array for later analysis

Avoid:

* expensive DOM queries
* JSON-stringifying large objects repeatedly
* synchronous network calls

## **Never throw**

Even though `html.js` wraps emits in `try/catch`, your internal bus fan-out should also isolate failures so one handler doesn’t break the rest.

## **Do not mutate internal plan objects**

`onTemplateCreate` exposes the template “plan” object. Treat it as read-only.

> Tip
> If you want to annotate templates, store metadata externally (e.g., a `WeakMap(strings => meta)` or `WeakMap(plan => meta)`).

---

# **15.7 Summary**

Even without a formal plugin registry, `html.js` provides enough extension seams to support serious tooling:

* **Template cache visibility** via `onTemplateCreate`
* **Directive attribute-hole lifecycle tracing** via `onBindStart/onBindEnd`
* **Node insertion instrumentation** via `onMountNode`
* **Non-invasive runtime wrapping** via `globalThis.RawNodeReactiveHTML`
* **Scheduling tuning** via directive scheduler policy and legacy binder non-blocking mode

These hooks are intentionally **safe**, **optional**, and **low overhead**, matching RawNode Reactive’s philosophy: *the browser is the framework — and tooling should never require a build step.*

---

Reply: **“Begin Chapter 16”** to continue.
