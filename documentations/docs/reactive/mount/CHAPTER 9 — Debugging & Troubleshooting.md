# **RawNode Reactive — `resources/assets/js/reactive/component/mount.js` Documentation**

## **CHAPTER 9 — Debugging & Troubleshooting**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

When `mount()` “doesn’t work”, it almost always falls into one of these buckets:

1. **Mount target / factory issues** (wrong selector, wrong factory shape)
2. **Render pipeline issues** (setup throws, async setup rejects, view converts unexpectedly)
3. **Directive/binding issues** (events/models not attached, double-binding, hydration mismatch)
4. **Lifecycle & cleanup issues** (unmount not called, leaked listeners/effects/styles)
5. **Scheduling issues** (work is happening, but you’re yielding more than you expect)

This chapter gives you a **deterministic debugging workflow** and a **Symptom → Cause → Fix** matrix.

> **Rule of thumb**
> Debug in this order:
>
> 1. Does `mount()` throw?
> 2. Does `__setup()` run?
> 3. Is DOM committed (replace/hydrate)?
> 4. Did directives run?
> 5. Did lifecycle hooks fire?
> 6. Did cleanup happen?

---

# **2. Your Debugging “Surface Area” in `mount.js`**

`mount.js` gives you several real hooks to observe what’s happening.

## **2.1 Stable, public handles you can inspect**

### `handle` returned by `mount()`

```js
const handle = mount(Factory, "#app");

console.log(handle.root);       // Element
console.log(handle.context);    // ctx object
```

### `ctx` (component context object)

Common fields that matter during debugging:

* `ctx.name` (component name)
* `ctx.id` (random instance id like `c_ab12cd`)
* `ctx.root` (mount root)
* `ctx.props` (current props snapshot)
* `ctx.slots` (normalized slots: always functions)
* `ctx.schedule` (scheduler mode string)
* `ctx.priority` (from meta.options.priority or `"normal"`)

And lifecycle/event APIs:

* `ctx.onMount(fn)`, `ctx.onUnmount(fn)`, `ctx.onError(fn)`
* `ctx.emit(name, payload)`, `ctx.on(name, fn)`
* `ctx.provide(key, value)`, `ctx.use(key, fallback)`

> **Note**
> `ctx._fireMount/_fireUnmount/_fireError` exist, but they are internal.
> Don’t call them in app code; they’re useful only for inspection.

---

## **2.2 Mount-bus events you can hook into**

`mount.js` includes a small local bus (`options.plugins`, `handle.on(...)`).
These are the events you can rely on from the module as provided:

### ✅ Confirmed bus events (always emitted by `mount.js`)

* `onDirectivePass` — emitted at the start/end of the directive pass
  Payload: `{ root: Element, phase: "start" | "end" }`

* `onError` — emitted when **async setup rejects**
  Args: `(err, { phase: "setup" })`

* `onBeforeHydrate` — emitted before hydration
  Payload: `{ root, ctx }`
  If any handler returns `false`, hydration is vetoed.

* `onBeforeUnmount` — emitted during `unmount()` before disposal
  Payload: `{ root, ctx }`

* `onUnmounted` — emitted at end of `unmount()`
  Payload: `{ root, ctx }`

### ⚠️ Needs verification (adapter-dependent in your current code)

`mount.js` *attempts* to emit these by passing callbacks into the Live DOM adapter:

* `onHydrated`
* `onMorphStart`
* `onMorphEnd` (with patch summary)

However, in the `liveDomAdapter.js` you provided, `hydrate()` and `morph()` **do not call** `opts.on.*` callbacks from the mount options. That means these bus events likely **do not fire** with the current adapter implementation.

> **Practical takeaway**
> For now, treat `onDirectivePass`, `onBeforeHydrate`, `onError`, `onBeforeUnmount`, `onUnmounted` as your reliable bus hooks.

---

# **3. Drop-in Debug Plugin (Copy/Paste)**

Use this to see the mount lifecycle in your console, including timings.

```js
import { mount } from "/resources/assets/js/reactive/component/mount.js";

const DebugMountPlugin = {
  onDirectivePass(info) {
    if (info.phase === "start") {
      this._t0 = performance.now();
      console.log("[mount] directive pass start", info.root);
    } else {
      const dt = performance.now() - (this._t0 || performance.now());
      console.log("[mount] directive pass end", dt.toFixed(2) + "ms");
    }
  },

  onBeforeHydrate({ root, ctx }) {
    console.log("[mount] before hydrate", { root, name: ctx.name, id: ctx.id });
    // return false to veto hydration
  },

  onError(err, meta) {
    console.warn("[mount] async setup error", meta, err);
  },

  onBeforeUnmount({ root, ctx }) {
    console.log("[mount] before unmount", { root, name: ctx.name, id: ctx.id });
  },

  onUnmounted({ root, ctx }) {
    console.log("[mount] unmounted", { root, name: ctx.name, id: ctx.id });
  },
};

// Usage:
mount(App, "#app", { plugins: [DebugMountPlugin] });
```

---

# **4. Troubleshooting Matrix (Symptom → Cause → Fix)**

Use this table as your “fast triage” guide.

| Symptom                                              | Likely cause                                                        | What to check                                                             | Fix                                                                                    |
| ---------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| **Throws:** `[component.mount] invalid mount target` | Selector doesn’t match an element                                   | Is `document.querySelector(sel)` returning null?                          | Fix selector, or pass a real Element                                                   |
| **Throws:** expected a ComponentFactory              | `Factory` isn’t a valid component factory (`__rnr` + `__setup`)     | `console.log(Factory)`                                                    | Use the factory returned by your `component()` creator                                 |
| Nothing renders, no errors                           | Legacy plugin vetoed mount at `onCreate`                            | Are you using the legacy plugin runtime?                                  | Remove/adjust plugin: `_legacyPluginCall("onCreate")` returning `false` aborts mount   |
| Component renders blank after async                  | Async `__setup()` rejected                                          | Add `ctx.onError(...)` and bus `onError`                                  | Handle error; return fallback UI in catch                                              |
| Fallback shows, then nothing                         | Async setup rejects and mount replaces view with empty text node    | See above                                                                 | Render an error UI in `ctx.onError` or catch inside setup                              |
| `r-on:*` doesn’t work                                | Directives weren’t applied, or handler missing from ctx             | Does directive pass run? Is `ctx[handlerName]` defined?                   | Ensure handlers are on `ctx`, and avoid vetoing directive pass                         |
| `x-model` doesn’t update                             | `ctx[prop]` is not a signal function with `.set`                    | Inspect `typeof ctx[prop]`                                                | Use `signal(...)` from `effect-shim.js` or compatible signal                           |
| Click handler fires twice                            | Duplicate binding (rerender/hydrate runs directive pass repeatedly) | Does it happen after `setProps()`?                                        | Make directive layer idempotent, or avoid rerenders in hydrate mode                    |
| Memory grows on rerender                             | Effects/listeners accumulate (duplicate directive passes)           | Use `enableDebugOverlay(true)` / `getGraphSnapshot()`                     | Ensure cleanup + idempotence; avoid repeated directive scans on same nodes             |
| Hydration replaces DOM unexpectedly                  | `hydrate` option is false                                           | Inspect mount options                                                     | Pass `{ hydrate: true }` when SSR DOM should be preserved                              |
| Hydration runs but behavior not attached             | Directive pass didn’t bind what you expect                          | Add DebugMountPlugin; verify `ctx` contains methods/signals               | Provide methods/signals on ctx; ensure directives are present                          |
| Scoped styles not applied                            | `meta.options.scopedStyles !== true` or output not queryable        | Check `Factory.__rnr.options.scopedStyles` and view shape                 | Enable scoped styles in component meta; return Element/Fragment that supports querying |
| Styles linger after unmount                          | Mounted scopes not explicitly unmounted                             | Check `root.__rnrStyleScopes`                                             | Add a bus `onBeforeUnmount` hook to unmount scopes (see Chapter 6 §12.1)               |
| `setProps()` “sometimes does nothing”                | A render is already running (`inRender` guard)                      | Do you call `setProps` in a tight loop?                                   | Batch prop updates (Chapter 8 §5.3)                                                    |
| `onMounted` fires multiple times                     | This is by design (after every render)                              | Check your expectations                                                   | Guard with a flag if you want “once” behavior                                          |
| `dispose()` doesn’t remove markup                    | `unmount()` disposes listeners/effects, but DOM may remain          | Check root content; `disposeNode` cleans effects, not necessarily empties | If you want to clear DOM, explicitly `root.textContent = ""` after dispose             |

---

# **5. Common Mistakes (and the quickest checks)**

## **5.1 Passing a “component definition” instead of a ComponentFactory**

✅ `mount.js` requires:

* `Factory.__rnr` exists
* `Factory.__setup` is a function

Quick check:

```js
console.log(Boolean(Factory && Factory.__rnr), typeof Factory?.__setup);
```

---

## **5.2 Expecting hydration to render your returned view**

In `hydrate: true`, your view output is **not inserted** (Chapter 6 §8).
Hydration is about **binding existing DOM**.

Quick check:

```js
mount(App, "#app", { hydrate: true });
// If you expected new DOM output, hydrate mode is the wrong mode.
```

---

## **5.3 Returning user content as a string**

✅ Confirmed: string output is parsed as HTML (`<template>.innerHTML`).
This can cause XSS and debugging confusion.

Quick fix:

* return DOM nodes with `.textContent` instead

---

## **5.4 Rebinding directives repeatedly in hydrate mode**

If your DOM nodes persist across rerenders, repeated directive passes can stack listeners/effects unless your directive layer is idempotent.

Quick check:

* does the issue worsen after calling `setProps()` repeatedly?

Fix strategies:

* avoid rerenders in hydrate mode
* or ensure directive binding marks nodes as bound and/or cleans up correctly

---

# **6. How to Inspect Runtime State in a Debug Session**

## **6.1 Inspect the handle + ctx**

```js
const handle = mount(App, "#app");

console.log({
  root: handle.root,
  name: handle.context.name,
  id: handle.context.id,
  schedule: handle.context.schedule,
  priority: handle.context.priority,
  props: handle.context.props,
  slots: Object.keys(handle.context.slots || {}),
});
```

## **6.2 Verify slot normalization**

Slots are always functions in `ctx.slots`:

```js
for (const k in handle.context.slots) {
  console.log(k, typeof handle.context.slots[k]); // should be "function"
}
```

## **6.3 Check scoped style markers**

If scoped styles are enabled, mount attaches markers to `root`:

```js
console.log(handle.root.__rnrScope);       // { name } or undefined
console.log(handle.root.__rnrStyleScopes); // array (if processScopedStyles ran)
```

---

# **7. Debugging Reactive Leaks with `effect-shim.js` (Highly Recommended)**

Your `effect-shim.js` includes a debug overlay and graph counters. This is extremely useful when you suspect leaks due to repeated directive passes or rerenders.

## **7.1 Enable the live overlay**

```js
import { enableDebugOverlay } from "/resources/assets/js/reactive/libs/effect-shim.js";

enableDebugOverlay(true);
```

You’ll see live counts for:

* signals
* computeds
* effects
* pending estimate

## **7.2 Take snapshots during actions**

```js
import { getGraphSnapshot } from "/resources/assets/js/reactive/libs/effect-shim.js";

console.log("before:", getGraphSnapshot());

await handle.setProps({ foo: 1 });

console.log("after:", getGraphSnapshot());
```

### How to interpret results

* Counts should stabilize after unmount (especially effects).
* If effects climb on every rerender and never drop, you likely have a binding/cleanup duplication issue.

---

# **8. Debugging Directive Problems (Events / x-model / bindings)**

## **8.1 Minimal directive sanity test**

Use this to verify the directive pass is attaching behavior:

```html
<div id="app">
  <button r-on:click="ping">Ping</button>
</div>

<script type="module">
  import { mount } from "/resources/assets/js/reactive/component/mount.js";

  const T = {
    __rnr: { name: "T" },
    __setup(props, ctx) {
      ctx.ping = () => console.log("pong");
      return null; // hydrate-style behavior is enough here too
    },
  };

  mount(T, "#app", { hydrate: true });
</script>
```

If clicking does nothing:

* directives aren’t scanning/binding
* or handler isn’t present on `ctx`
* or your directive layer differs from the provided one

---

## **8.2 Verify handlers/signals exist on ctx**

For `r-on:click="submit"` you need:

```js
ctx.submit = function () { ... }
```

For `x-model="name"` you need:

```js
ctx.name = signal("initial"); // function + .set
```

---

# **9. Debugging Unmount & Cleanup**

## **9.1 Confirm unmount runs**

```js
await handle.dispose(); // calls unmount(handle)
console.log("disposed");
```

Add bus hooks to prove the order:

```js
mount(App, "#app", {
  plugins: [{
    onBeforeUnmount() { console.log("before unmount"); },
    onUnmounted() { console.log("unmounted"); }
  }]
});
```

## **9.2 Catch “forgot to dispose” leaks**

If you remove the root element manually without disposing, listeners/effects can remain alive.

Best practice:

* always call `handle.dispose()` when removing a mount root
* or use a wrapper that disposes automatically when detaching roots

---

# **10. Summary**

* Start debugging with the **hard guards**: mount target + factory validity.
* Add a mount-bus debug plugin to observe directive pass and teardown.
* For leaks and repeated bindings, use `effect-shim.js` diagnostics (`enableDebugOverlay`, `getGraphSnapshot`).
* Treat hydration as “bind existing DOM”, not “render new DOM”.
* If clicks fire twice or effects grow, suspect **repeated directive binding** on persistent nodes.

---

Reply: **“Begin Chapter 10”** to continue.
