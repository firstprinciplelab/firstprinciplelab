# **RawNode Reactive — `resources/assets/js/reactive/component/mount.js` Documentation**

## **CHAPTER 3 — Mental Model: How Mounting Works Internally**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of the Internal Model**

This chapter explains **what `mount()` actually does**—step by step—so you can reason about:

* why your component renders when it does
* where directives are compiled/bound
* how async setup + “suspense fallback” is handled
* what gets cleaned up (and what doesn’t)
* how scheduler mode changes behavior (`microtask` vs `raf` vs `idle`)

If Chapter 2 told you **when** to use `mount()`, this chapter tells you **what happens** when you do.

---

# **2. Core Concepts (Definitions You’ll Use Repeatedly)**

## **2.1 ComponentFactory**

A value passed into `mount(Factory, ...)` that must satisfy:

* `Factory.__rnr` — metadata object (at least `{ name, options? }`)
* `Factory.__setup(props, ctx)` — setup function returning the “view” (sync or async)

✅ Confirmed: `mount()` hard-checks for `Factory.__rnr` and `Factory.__setup` and throws if missing.

---

## **2.2 Root (Mount Target)**

The DOM element where the component lives.

* You can pass:

  * an `Element`, or
  * a selector string (`document.querySelector(...)`)

✅ Confirmed: `mount()` throws if it can’t resolve a valid `Element` mount target.

> **Note**
> The root element is **not replaced**. Rendering happens *inside* it via the Live DOM adapter (morph/replace/hydrate).

---

## **2.3 `ctx` (Component Context)**

`mount()` constructs a context object for each mounted instance. Think of it as:

* a lightweight instance container
* a dependency bag (`provide` / `use`)
* a lifecycle registry (`onMount`, `onUnmount`, `onError`)
* an event emitter (`ctx.emit` / `ctx.on`)
* a scheduler hint (`ctx.schedule`)
* a priority hint (`ctx.priority`)

✅ Confirmed: `ctx` is passed into `Factory.__setup(props, ctx)` and is also passed into directives compilation/binding passes.

---

## **2.4 View (Setup Output)**

The output of `Factory.__setup(...)`.

It can be:

* a `Node` / `DocumentFragment`
* a string (interpreted as HTML)
* a function returning any of the above (evaluated recursively)
* a Promise resolving to any of the above

✅ Confirmed: `mount.js` normalizes the view through `_toNode(...)`.

> **Warning**
> If you return a string, it is parsed via `<template>.innerHTML`, meaning it becomes real DOM. This is powerful—and a security boundary. (Full guidance in **CHAPTER 10**.)

---

## **2.5 Adapter (Live DOM Adapter)**

`mount()` creates a per-instance Live DOM adapter:

* `adapter.replace(root, node, opts)` — the default render commit
* `adapter.hydrate(root, ctx, opts)` — hydration path when `options.hydrate === true`

✅ Confirmed: the adapter is responsible for DOM patching/morphing behavior and focus/value preservation policies.

---

## **2.6 Directive Pass**

After DOM is committed (replace/hydrate), `mount()` runs a directive pass in three phases:

1. **Advanced-first**: `compileAll(root, ctx)`
2. **Core scan/bind**: `applyDirectivesTree(root, ctx)`
3. **Bind/On bridge**: `compileOnBind(root, ctx)`

✅ Confirmed: these run in order and are isolated with try/catch so failures don’t crash the mount pipeline (errors are logged).

---

## **2.7 Local Hook Bus (“Bus Plugins”)**

This is a per-mount plugin/event system created by `createBus(options.plugins)`.

It supports:

* `handle.plugin(pluginObject)` — attach plugin object
* `handle.on(eventName, fn)` — subscribe function listeners
* `bus.emit(eventName, ...args)` — emit + optional veto

✅ Confirmed: **any bus handler** (plugin object method or `.on(...)` function) can **veto** by returning `false` from the event handler, and `emit()` returns a boolean success result.

---

# **3. The Mount Lifecycle: From `mount()` Call to Stable UI**

At a high level, `mount()` goes through four major phases:

1. **Boot & validation**
2. **Context + runtime wiring**
3. **Render commit**
4. **Directive pass + lifecycle hooks**

Here’s the flow.

---

## **3.1 Boot & Validation**

When you call:

```js
const handle = mount(Factory, "#app", options);
```

`mount()` immediately:

* resolves `root` (Element or selector)
* validates the factory shape (`__rnr`, `__setup`)
* auto-unmounts any previous instance mounted on the same `root`
* applies `options.scheduler` if provided (updates global mount scheduler policy)

✅ Confirmed: only **one mounted instance per root** is supported; mounting again on the same root attempts to unmount the previous instance first.

---

## **3.2 Context Creation (`_mkCtx`)**

`mount()` constructs `ctx` with:

### **Instance identity**

* `ctx.name` — from `meta.name`
* `ctx.id` — random string like `"c_xxxxxx"`

### **Ownership**

* `ctx.root` — root element
* `ctx.props` — initial props (from `options.props || {}`)

### **Slots**

* `ctx.slots` — normalized map of slot functions
  (`{ slotName: () => NodeLike }`)

### **Dependency injection**

* `ctx.provide(key, value)`
* `ctx.use(key, fallback)`

### **Lifecycle**

* `ctx.onMount(fn)` / internal `_fireMount()`
* `ctx.onUnmount(fn)` / internal `_fireUnmount()`
* `ctx.onError(fn)` / internal `_fireError(err)`

### **Local events**

* `ctx.on(event, fn)` — subscribe
* `ctx.emit(event, payload)` — publish

### **Scheduling hints**

* `ctx.schedule` — `"microtask" | "raf" | "idle"`
* `ctx.priority` — from `meta.options.priority` or `"normal"`

✅ Confirmed: the mount scheduler is aligned with directive/binding/defer-dom policies inside `_mkCtx(...)`.

> **Tip**
> Treat `ctx` as “the component instance API.” If you need to expose internal services to directives or plugins, `ctx.provide()` is the built-in channel.

---

## **3.3 Global Plugin Veto: `onCreate`**

Before rendering begins, `mount()` calls:

* `_callPlugins("onCreate", meta, ctx)` (legacy/global plugin system)

If any plugin vetoes (returns `false`):

* mounting is aborted
* a **no-op handle** is returned (methods exist but do nothing)

✅ Confirmed: this is the earliest “kill switch” in the mount pipeline.

---

## **3.4 Runtime Wiring**

If not vetoed, `mount()` then wires:

* `options.context` → copied into `ctx.provide(...)`
* `bus` → created from `options.plugins`
* `adapter` → `createLiveDomAdapter(...)`
* scoped styles flag:

  * if `meta.options.scopedStyles === true`, sets `root.__rnrScope = { name: meta.name }`

It also computes two important rendering toggles:

* `rebindOnMorph` — defaults to `true` (unless `options.rebindOnMorph === false`)
* `htmlUnsafe` — defaults to `false` (true only if `options.htmlUnsafe === true`)

✅ Confirmed: these values influence how `adapter.replace(...)` is called.

---

# **4. Render Commit: The `renderOnce()` Pipeline**

All rendering is performed through an internal async function `renderOnce()` that is invoked immediately.

## **4.1 Concurrency Guarding**

Two internal flags control rendering:

* `inRender` — prevents overlapping renders
* `alive` — intended to gate work, but **is never set to `false` during unmount**

✅ Confirmed behaviors:

* If `renderOnce()` is called while `inRender === true`, it **returns immediately** (no queueing).
* After `unmount(handle)`, `alive` is still `true`, meaning calling `handle.rerender()` after disposal may still attempt work.

> **Warning**
> **Do not reuse a handle after `dispose()`/`unmount()`.**
> The module removes internal instance records, but it does not “poison” the returned handle to prevent future calls.

---

## **4.2 Setup Execution (Sync or Async)**

Inside `renderOnce()`:

1. `view = Factory.__setup(ctx.props, ctx)`
2. If `view` is a Promise:

   * optional **suspense fallback** is shown first (if enabled)
   * then `view = await view`
   * if awaiting fails:

     * `ctx._fireError(err)` runs
     * bus emits `onError` with `{ phase: "setup" }`
     * the view becomes an empty Text node

✅ Confirmed: suspense fallback is only used if:

* `meta.options.suspense` is truthy
* and `ctx.slots.fallback` exists and is a function

---

## **4.3 View Normalization + Slot Projection**

Next:

* `node = _toNode(view)` converts the view into real DOM:

  * null/undefined → empty Text node
  * Node → itself
  * string → parsed into a `<template>` and returned as `template.content`
  * function → called recursively

Then slot projection runs:

* it finds `<slot name="...">` inside the produced fragment
* it replaces each slot element with the corresponding slot output

✅ Confirmed: if a named slot is missing, it falls back to `default` slot.

---

## **4.4 Scoped Styles Extraction**

If scoped styles are enabled for the component:

* `processScopedStyles(root, node, meta.name)` runs **before** DOM is committed.

✅ Confirmed: this extracts scoped `<style>` blocks from the rendered output and mounts them in a scoped manner.

---

## **4.5 DOM Commit (Hydrate vs Replace)**

DOM operations are wrapped inside:

* `await deferEffects(async () => { ... })`

That means reactive work is coalesced while DOM is being patched.

Two commit modes exist:

### **A) Hydration mode (`options.hydrate === true`)**

* bus emits `onBeforeHydrate` (may veto)
* `await adapter.hydrate(root, ctx, { schedule, ... })`

### **B) Replace/Morph mode (default)**

* `await adapter.replace(root, node, { schedule, ctx, htmlUnsafe, ... })`

✅ Confirmed: hydration mode does not apply the rendered `node` to the DOM; it attaches behavior to existing DOM.

> **Note**
> This design makes hydration fast and deterministic—but it assumes your server DOM is already correct.

---

## **4.6 Directive Pass (Post-Commit)**

After DOM commit:

* `await deferEffects(() => runDirectivePass(root, ctx))`

`runDirectivePass(...)` runs the three phases:

1. `compileAll(root, ctx)`
2. `applyDirectivesTree(root, ctx)`
3. `compileOnBind(root, ctx)`

With yields between phases depending on scheduler mode.

✅ Confirmed: bus emits `onDirectivePass` at `{ phase: "start" }` and `{ phase: "end" }`.

---

## **4.7 Lifecycle Hooks**

Finally, after directives are in place:

* legacy/global plugins: `_callPlugins("onMount", meta, ctx)`
* local lifecycle: `ctx._fireMount()`
* host callback: `options.onMounted?.(ctx)`
* then one cooperative yield (`await _yieldOnce()`)

✅ Confirmed: this lifecycle sequence runs after every successful `renderOnce()` commit (including rerenders).

---

# **5. Unmount Model: What Gets Cleaned Up**

Unmounting occurs via:

* `await unmount(handle)`
  or
* `await handle.dispose()` (which calls `unmount(handle)`)

Internally, unmount:

1. resolves the root
2. finds the instance record in a `WeakMap` (`INST`)
3. fires lifecycle unmount hooks:

   * `ctx._fireUnmount()`
   * `_callPlugins("onUnmount", meta, ctx)`
   * bus emits `onBeforeUnmount`
4. performs disposal:

   * `disposeNode(root)` (wrapped in `deferEffects`)
   * removes scope markers like `root.__rnrScope`
5. bus emits `onUnmounted`
6. deletes the instance record from `INST`

✅ Confirmed: unmount does **not** remove the root element from the DOM; it disposes bindings/effects attached under it.

---

# **6. The Data Structures That Make This Work**

## **6.1 `INST`: WeakMap(root → instanceRecord)**

This is the “one instance per root” registry.

Why WeakMap?

* When a root becomes unreachable, the record can be garbage-collected naturally.
* It avoids memory leaks compared to a normal Map.

✅ Confirmed: mounting onto a root that already exists in `INST` triggers an unmount first.

---

## **6.2 `bus`: Plugin list + event subscriber map**

The bus stores:

* an ordered list of plugin objects (`plugs`)
* a `Map(name → Set(fn))` for direct subscriptions

Event emission tries:

1. plugin object methods first (in registration order)
2. then `.on(...)` listeners

If any handler returns `false`, emission stops and returns `false`.

✅ Confirmed: this allows opt-in veto points such as `onBeforeHydrate`.

---

## **6.3 `ctx`: lifecycle arrays + event map + provide bag**

`ctx` internally holds:

* `life.m[]` / `life.u[]` / `life.e[]` (mount/unmount/error callbacks)
* `ev: Map(eventName → Set(fn))` (local component events)
* `bag: { [key]: any }` (provided dependencies)

✅ Confirmed: lifecycle callbacks are error-isolated (try/catch).

---

# **7. ASCII Diagram: End-to-End Flow**

```text
mount(Factory, root, options)
   |
   |-- validate root + Factory
   |-- if root already mounted -> unmount(previous)
   |-- apply scheduler policy (optional)
   |
   |-- ctx = createContext(meta, root, props, slots)
   |-- legacy plugins: onCreate(meta, ctx)  [can veto]
   |-- bus = createBus(options.plugins)
   |-- adapter = createLiveDomAdapter(...)
   |
   '-- renderOnce()
         |
         |-- view = Factory.__setup(ctx.props, ctx)
         |     |-- if Promise:
         |     |     |-- optional fallback slot (suspense)
         |     |     '-- await view (catch -> ctx.onError + bus.onError)
         |
         |-- node = _toNode(view)
         |-- projectSlots(node, ctx.slots)
         |-- scoped styles? processScopedStyles(root, node)
         |
         |-- deferEffects( DOM COMMIT )
         |     |-- hydrate? adapter.hydrate(root, ctx)
         |     '-- else: adapter.replace(root, node)
         |
         |-- deferEffects( DIRECTIVE PASS )
         |     |-- compileAll(root, ctx)
         |     |-- applyDirectivesTree(root, ctx)
         |     '-- compileOnBind(root, ctx)
         |
         |-- plugins: onMount(meta, ctx)
         |-- ctx._fireMount()
         '-- yieldOnce()  (raf/idle/microtask)
```

---

# **8. Integration Points (What This Module Relies On)**

This module is intentionally small, but it composes several RawNode Reactive subsystems:

## **8.1 Reactivity and “effect coalescing”**

* `deferEffects(fn)` wraps DOM commit and directive pass to reduce reactive thrash.

✅ Confirmed: the mount pipeline uses `deferEffects(...)` in two key places:

* during DOM commit
* during directive binding

---

## **8.2 Directives + bindings scheduling**

`setMountScheduler(...)` tries to coordinate scheduling across:

* directives (`setDirectiveSchedulerPolicy`)
* bindings (`setBindingScheduler`)
* defer-dom (`setDeferDomPolicy`) if available

✅ Confirmed: mount scheduler mode is the single knob that attempts to align these.

---

## **8.3 Live DOM patch engine**

* `createLiveDomAdapter(...)` is where patching/hydration actually happens.

⚠️ Needs verification (adapter-version dependent):

* `mount()` passes `opts.on.beforeMorph/afterMorph/afterHydrate` into adapter calls.
* The provided adapter implementation does not clearly consume `opts.on` in the shown code.

Practical takeaway:

* Treat **bus-level hooks** as reliable.
* Treat **adapter callback hooks** as dependent on your adapter implementation.

---

## **8.4 Scoped styles**

* `processScopedStyles(root, node, meta.name)` enables runtime scoping behavior when `meta.options.scopedStyles === true`.

✅ Confirmed: scoping is opt-in via component metadata, not a global default.

---

# **9. Chapter Summary**

You can model `mount.js` as a deterministic pipeline:

* **Context first** (ctx is the integration surface)
* **Setup produces a view** (sync/async supported)
* **DOM commit happens under `deferEffects`** (hydrate or replace)
* **Directives attach after commit** (3-phase pass with yielding)
* **Lifecycle hooks fire last**
* **Unmount disposes directive effects and scope markers**, but does not destroy the root element
* **Renders are not queued**: calls during `inRender` are skipped
* **Handles aren’t invalidated after unmount**: treat disposed handles as unusable

This mental model will make the next chapters—Quick Start and API reference—much easier to apply correctly.

---

Reply: **“Begin Chapter 4”** to continue.
