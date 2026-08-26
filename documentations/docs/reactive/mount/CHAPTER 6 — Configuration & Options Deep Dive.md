# **RawNode Reactive — `resources/assets/js/reactive/component/mount.js` Documentation**

## **CHAPTER 6 — Configuration & Options Deep Dive**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`mount.js` is intentionally small, but it still exposes a **powerful configuration surface** through:

* the **global scheduler policy** (`setMountScheduler()` and `options.scheduler`)
* **per-mount options** (`props`, `slots`, `context`, `plugins`, `hydrate`, etc.)
* integration with directive/binding scheduling and DOM morphing

This chapter is a **deep, practical reference** for every mount option, including:

* defaults and how they’re computed
* when to enable/avoid each option
* real-world “presets” you can copy/paste

Where behavior depends on other modules, you’ll see:

* `✅ Confirmed` — guaranteed by `mount.js` (and the dependency code you shared)
* `⚠️ Needs verification` — forwarded into a dependency that may vary by implementation
* `🧪 Experimental / optional` — possible but not an intentional public contract

---

# **2. The Most Important Concept: Scheduling Is Global**

## **2.1 What “global scheduler” means here**

`mount.js` maintains a module-global scheduler object:

```js
let MOUNT_SCHED = { mode: "microtask", sliceMs: 7 };
```

Both:

* `setMountScheduler(...)`
* and `mount(..., { scheduler: ... })`

mutate that global policy.

✅ **Confirmed consequences**

* If you mount multiple components, the last scheduler configuration “wins”.
* The policy is also propagated to:

  * directives scheduling (`setDirectiveSchedulerPolicy`)
  * bindings scheduling (`setBindingScheduler`)
  * defer-dom scheduling (`setDeferDomPolicy`, optional)

> **Warning**
> Treat `options.scheduler` as an **app-level configuration**, not a per-component knob.
> If two components use different scheduler settings, they will fight.

---

## **2.2 How yielding actually happens**

`mount.js` yields between phases using `_yieldOnce()`:

* `mode: "raf"` → yield via `requestAnimationFrame`
* `mode: "idle"` → yield via `requestIdleCallback` (with a timeout derived from `sliceMs`)
* `mode: "microtask"` → no yield (`Promise.resolve()`)

✅ **Confirmed: yield points**

* between directive phases (`compileAll` → `applyDirectivesTree` → `compileOnBind`)
* after a render completes (`await _yieldOnce()` at the end of `renderOnce()`)

---

# **3. Recommended Scheduler Presets**

These are **copy/paste** presets that match how `mount.js` and its cooperating modules are designed (cooperative, time-sliced updates).

## **3.1 Default balanced preset (good for most apps)**

```js
import { setMountScheduler } from "/resources/assets/js/reactive/component/mount.js";

setMountScheduler({ mode: "microtask", sliceMs: 7 });
```

✅ Confirmed: matches module defaults.

**Use when**

* your app is small-to-medium
* you want fast perceived UI updates

**Avoid when**

* you render/compile huge DOM trees (thousands of nodes) and feel jank

---

## **3.2 Frame-friendly preset (reduce jank during big UI updates)**

```js
setMountScheduler({ mode: "raf", sliceMs: 8 });
```

**Use when**

* heavy DOM morphs / large directive passes
* you want the browser to paint between work slices

---

## **3.3 Background-friendly preset (best-effort idle time usage)**

```js
setMountScheduler({ mode: "idle", sliceMs: 10 });
```

**Use when**

* your UI can “settle” progressively
* you’re optimizing for responsiveness under load

> **Note**
> `requestIdleCallback` may not exist in all browsers.
> If it doesn’t exist, `mount.js` falls back to microtask behavior for yielding.

---

## **3.4 Where to set it**

### Option A — globally once at app startup (recommended)

```js
import { setMountScheduler, mount } from "/resources/assets/js/reactive/component/mount.js";

setMountScheduler({ mode: "raf", sliceMs: 8 });

mount(App, "#app");
mount(Widget, "#sidebar");
```

### Option B — via `mount(..., { scheduler })` (use sparingly)

```js
mount(App, "#app", {
  scheduler: { mode: "raf", sliceMs: 8 },
});
```

✅ Confirmed: this is exactly equivalent to calling `setMountScheduler()` first.

---

# **4. `options.props` Deep Dive**

## **4.1 What props are**

`props` is the object passed into your component setup:

```js
Factory.__setup(ctx.props, ctx)
```

✅ **Confirmed defaults**

* `options.props` defaults to `{}` (via `options.props || {}`)

✅ **Confirmed behavior**

* `ctx.props` is just a plain object.
* During updates, `setProps(patch)` replaces it with a new shallow-merged object:

```js
ctx.props = Object.assign({}, ctx.props, patch || {});
```

---

## **4.2 Best practices**

### ✅ Treat props as immutable *per render*

Because `ctx.props` is replaced, any closure holding an old reference can go stale.

**Good pattern**

```js
__setup(_props, ctx) {
  // Always read the current props from ctx inside render work
  const el = document.createElement("div");
  el.textContent = ctx.props.title;
  return el;
}
```

**Risky pattern**

```js
__setup(props) {
  // `props` is a snapshot. If you store it, it won't update.
  const saved = props;
  // ...
}
```

---

## **4.3 When props updates trigger re-render**

✅ Confirmed:

* `handle.setProps(...)` calls `renderOnce()`
* `handle.rerender()` calls `renderOnce()`

⚠️ Important:

* `renderOnce()` is guarded by `inRender`. If a render is in progress, the call is ignored (no queue).

---

# **5. `options.slots` Deep Dive**

## **5.1 Slot normalization**

Slots are normalized to “always functions”:

```js
ctx.slots = {
  header: () => something,
  default: () => something,
}
```

✅ Confirmed:

* If you pass `slots.title = "Hello"`, it becomes `() => "Hello"`.
* If you pass a function already, it’s used as-is.

---

## **5.2 Slot projection model**

Slot projection happens by scanning for literal `<slot>` elements in the rendered output:

* `<slot name="x">` uses `slots.x` or falls back to `slots.default`
* `<slot>` without name uses `"default"`

✅ Confirmed:

* `<slot>` elements are replaced *before* DOM insertion/hydration.
* The replacement can be:

  * a DOM Node / Fragment
  * a string (parsed as HTML by `_toNode`)
  * any other value (converted to text)

---

## **5.3 The `fallback` slot and suspense**

If all of these are true:

* `Factory.__setup()` returns a Promise (async setup)
* `meta.options.suspense === true`
* `ctx.slots.fallback` exists and is a function

…then mount will render the fallback **immediately** while awaiting setup:

```js
await adapter.replace(root, _toNode(ctx.slots.fallback()), { schedule, ctx });
```

✅ Confirmed:

* This fallback is inserted **only during async setup waiting time**.
* It is not “kept” automatically; once the view resolves, the real view is committed.

---

## **5.4 Recommended slot usage patterns**

### Minimal default slot

```js
mount(Card, "#app", {
  slots: {
    default: () => "<p>Hello</p>",
  },
});
```

> **Warning (XSS risk)**
> Slot strings become HTML (via `<template>.innerHTML`). Prefer DOM nodes for untrusted content.

### Safe slot with DOM nodes

```js
mount(Card, "#app", {
  slots: {
    default: () => {
      const p = document.createElement("p");
      p.textContent = "Safe text";
      return p;
    },
  },
});
```

---

# **6. `options.context` Deep Dive**

## **6.1 What context does**

`options.context` seeds dependency values into the component’s internal “provide bag”:

```js
ctx.provide(k, options.context[k])
```

Then inside setup you can do:

```js
const api = ctx.use("apiClient");
```

✅ Confirmed:

* `ctx.provide(k, v)` is a simple key/value store.
* `ctx.use(k, fallback)` returns `fallback` if the key was never provided.

---

## **6.2 Ordering matters**

✅ **Confirmed ordering**

1. `ctx` is created
2. legacy plugins are called: `_legacyPluginCall("onCreate", meta, ctx)`
3. then `options.context` is provided

That means:

> **Warning**
> Legacy component plugins running on `"onCreate"` **cannot see** `options.context` values yet.

If you need plugin-visible context during `onCreate`, you must provide it some other way (e.g., through the plugin runtime itself), or inject it after mount and rerender.

---

## **6.3 Example — injecting services**

```js
const ApiComponent = {
  __rnr: { name: "ApiComponent" },
  __setup(props, ctx) {
    const api = ctx.use("api");
    const el = document.createElement("div");
    el.textContent = api ? "API ready" : "No API";
    return el;
  },
};

mount(ApiComponent, "#app", {
  context: {
    api: { get: (url) => fetch(url) },
  },
});
```

---

# **7. `options.plugins` vs Legacy Component Plugins**

This is a frequent confusion point.

## **7.1 `options.plugins`: mount-bus plugins (local to this mount)**

These plugins participate in `createBus(...)`.

✅ Confirmed: they can receive events like:

* `onDirectivePass`
* `onBeforeHydrate`
* `onBeforeUnmount`
* `onUnmounted`
* `onError` (async setup errors only)

Example:

```js
mount(App, "#app", {
  plugins: [
    {
      onDirectivePass(info) {
        // { root, phase: "start"|"end" }
        console.log("directive pass:", info.phase);
      },
    },
  ],
});
```

---

## **7.2 Legacy component plugins: `_callPlugins(...)` (global plugin runtime)**

Independently, `mount.js` also calls:

* `_legacyPluginCall("onCreate", meta, ctx)`
* `_legacyPluginCall("onMount", meta, ctx)`
* `_legacyPluginCall("onUnmount", meta, ctx)`

✅ Confirmed:

* If `"onCreate"` returns `false`, mount **bails out** and returns a mostly-noop handle.

> **Tip**
> Use legacy plugins for “framework-level” lifecycle orchestration.
> Use `options.plugins` for mount-local instrumentation and hooks.

---

# **8. `options.hydrate` Deep Dive**

## **8.1 What hydrate does in this module**

If `hydrate === true`, mount calls:

```js
await adapter.hydrate(root, ctx, { schedule, on: { afterHydrate() { ... } } })
```

✅ Confirmed:

* The DOM returned by `__setup()` is not inserted during hydration mode.
* `__setup()` still runs (so you can create signals, handlers, etc.)
* After hydration, mount still runs the directive pass.

**Use hydrate when**

* `root` already contains server-rendered markup
* you want to attach behavior/directives without replacing DOM

**Do not use hydrate when**

* you expect the returned view to render into the DOM

---

## **8.2 Hydration veto hook**

✅ Confirmed:

* The bus event `onBeforeHydrate` can veto hydration if it returns `false`.

```js
mount(App, "#app", {
  hydrate: true,
  plugins: [
    {
      onBeforeHydrate({ root, ctx }) {
        if (!root.hasChildNodes()) return false; // veto if nothing to hydrate
      },
    },
  ],
});
```

---

# **9. `options.rebindOnMorph` Deep Dive**

## **9.1 What the option does (in mount.js)**

`rebindOnMorph` only controls whether mount passes `on.beforeMorph` / `on.afterMorph` callbacks into `adapter.replace(...)`.

✅ Confirmed:

```js
on: rebindOnMorph ? {
  beforeMorph() { bus.emit("onMorphStart", ...) },
  afterMorph(mCtx) { bus.emit("onMorphEnd", { summary: mCtx?.summary }) },
} : undefined
```

Default:

* `rebindOnMorph !== false` → **true** by default

---

## **9.2 Current adapter reality**

In the `createLiveDomAdapter()` code you shared, the adapter:

* emits its own internal hooks (`beforeMorph`, `afterMorph`) via its own plugin system
* but does **not** call `opts.on.beforeMorph` / `opts.on.afterMorph`

⚠️ **Needs verification** (adapter evolution risk):

* In your current provided adapter, `rebindOnMorph` has no effect.
* If your adapter later starts honoring `opts.on.*`, this option becomes meaningful again.

> **Note**
> Even if `rebindOnMorph` is false, mount still performs a full directive pass after commit.
> This option does **not** disable directive compilation.

---

# **10. `options.htmlUnsafe` Deep Dive**

## **10.1 What mount.js does with it**

✅ Confirmed:

* `htmlUnsafe === true` is forwarded into `adapter.replace(...)`.

```js
await adapter.replace(root, node, { htmlUnsafe, ... })
```

## **10.2 What it means depends on adapter behavior**

In the adapter code you shared, `htmlUnsafe` is **not referenced**.

⚠️ **Needs verification**

* If your morph engine can accept raw HTML strings or has special unsafe handling, that likely lives in the adapter/engine implementation—not in `mount.js`.

> **Warning (still real)**
> Even if `htmlUnsafe` is ignored, `mount.js` itself already treats **string view output** as HTML via `_toNode(string)`.

**Hard rule**

* If you must render user input, do not return strings. Build DOM nodes and set `.textContent`.

---

# **11. `options.onMounted` Deep Dive**

✅ Confirmed:

* If provided, `onMounted(ctx)` is called after every successful render.

```js
if (typeof options.onMounted === "function") {
  try { options.onMounted(ctx); } catch {}
}
```

> **Warning**
> This is not “run once on first mount”. It runs after every rerender and every setProps.

## **11.1 “Run once” pattern**

```js
let ran = false;

mount(App, "#app", {
  onMounted(ctx) {
    if (ran) return;
    ran = true;
    console.log("mounted once:", ctx.id);
  },
});
```

---

# **12. Scoped Styles Configuration (via Component Meta)**

This isn’t an `options.*` setting — it’s controlled by component metadata:

```js
Factory.__rnr.options.scopedStyles === true
```

✅ Confirmed behavior:

* When enabled:

  * `root.__rnrScope = { name: meta.name }`
  * `processScopedStyles(root, node, meta.name)` is called if the rendered node can be queried

This causes `<style scoped>` (and related markers) inside the rendered view to be hoisted and scoped.

---

## **12.1 Unmount cleanup caveat**

In the current `mount.js`:

✅ Confirmed:

* On unmount it deletes `root.__rnrScope`

⚠️ Needs verification / potential leak:

* `processScopedStyles()` records mounted scopes in `root.__rnrStyleScopes`, but `mount.js` does **not** call `scope.unmount(root)` for them.

If you rely heavily on scoped styles and mount/unmount frequently, consider explicit cleanup via mount-bus hooks:

```js
mount(App, "#app", {
  plugins: [
    {
      onBeforeUnmount({ root }) {
        const scopes = root.__rnrStyleScopes;
        if (Array.isArray(scopes)) {
          scopes.forEach((s) => {
            try { s.unmount(root); } catch {}
          });
        }
      },
    },
  ],
});
```

---

# **13. Configuration Summary & “Avoid This” List**

## **13.1 Summary**

* Use `setMountScheduler()` once at startup for consistent performance.
* Use `props` for setup inputs; call `setProps()` for updates.
* Use `slots` for projection (`<slot>` replacement) and suspense fallback.
* Use `context` to inject services, but remember it’s applied **after legacy `onCreate`**.
* Use `hydrate: true` only when SSR markup already exists and should not be replaced.

## **13.2 Avoid this**

* **Avoid per-component scheduler settings** (`options.scheduler`) in large apps unless you control all mounts.
* **Avoid returning strings** from `__setup()` if the content is not fully trusted.
* **Avoid assuming `onMounted` is “once”** — it fires after every successful render.
* **Avoid calling handle methods after dispose** — the handle is not invalidated internally.

---

Reply: **“Begin Chapter 7”** to continue.
