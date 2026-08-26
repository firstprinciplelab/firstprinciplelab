# **RawNode Reactive — `resources/assets/js/reactive/component/plugins.js` Documentation**

## **CHAPTER 15 — Interop, Legacy Shims, and Deployment Patterns**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **15.1** The Two-Surface Model: ESM Exports + Global Bridge

This module is written as an ES module (named exports like `register`, `use`, `withPlugins`, etc.), **but it also publishes a global bridge** so it can be used in script-tag / non-bundled environments.

At runtime, it builds an `api` object and then:

* **AMD**: `define(() => api)`
* **Otherwise**: it attaches `api` to `globalThis.RawNodeReactive.ComponentPlugins` (or `window.RawNodeReactive.ComponentPlugins`) using `Object.defineProperty` with `enumerable: false` (so it won’t show up in basic enumeration tooling). 

This “two-surface” approach is intentional: you can choose the integration style that fits the host app.

---

# **15.2** Using `RawNodeReactive.ComponentPlugins` in Script-Tag Deployments

If your host environment is not using ESM imports (CMS pages, legacy stacks, prototyping, etc.), you can consume the plugin runtime from the global object.

### What exists on the global

The global bridge exposes (at least) these functions as properties of `RawNodeReactive.ComponentPlugins`:

* `register`, `unregister`
* `enable`, `disable`
* `use`, `withPlugins`
* `configurePluginScheduler`
* `getInstalledPlugins`, `getPluginDiagnostics`
* legacy shims: `useComponentPlugin`, `_callPlugins` 

### Example

```js
const CP = globalThis.RawNodeReactive?.ComponentPlugins;

CP.register({
  name: "logger",
  onMount(inst, ctx) {
    ctx.log("mounted:", inst);
  },
});
```

**Interop note:** because the property is defined with `enumerable: false`, you may not see it in simple `for...in` or `Object.keys(RawNodeReactive)` output—even though it exists. 

---

# **15.3** Using ESM Imports in Bundlers and Modern Tooling

In a modern build (Vite/Webpack/Rollup/etc.), you’ll typically import directly:

```js
import { register, withPlugins, getPluginDiagnostics } from "./reactive/component/plugins.js";
```

The exported functions are the same ones exposed by the global `ComponentPlugins` object. 

**Important interop behavior:** the UMD/IIFE attach code is executed when the module is evaluated, so depending on how you bundle, you may still see `globalThis.RawNodeReactive.ComponentPlugins` populated at runtime. That’s expected given the module’s “two-surface” design. 

---

# **15.4** Legacy Compatibility: `useComponentPlugin()` and `_callPlugins()`

This module explicitly keeps legacy entry points so older call-sites don’t break.

## `useComponentPlugin(p)` (deprecated)

* Accepts a plugin object.
* If it has a `name` and isn’t registered yet, it calls `register(p)`.
* Then it delegates to the modern `use(p)` and returns a disposer. 

This is a **migration shim**: new code should prefer `register()` / `use()` directly.

## `_callPlugins(name, ...args)` (deprecated)

* Delegates to the internal dispatcher (`dispatchHook`) and remains:

  * synchronous
  * veto-aware (plugins can return `false`)
  * signature-compatible for older hosts 

Practically, if you have older “engine” code that does something like:

```js
_callPlugins("onMount", inst);
```

…it will still work, and plugin hooks still receive a context as the last argument (see next section). 

---

# **15.5** Hook Signature Interop: “`ctx` Is Always the Last Argument”

When a hook is dispatched, the plugin runtime calls the hook with:

```js
hook(inst, ...hookArgs, ctx)
```

That **last-argument `ctx` append** is deliberate for compatibility: older hooks that only accept `(inst)` will naturally ignore extra arguments, while newer hooks can use `(inst, ctx)` reliably. 

### Error handling interop

If a hook throws, the runtime:

1. records diagnostics internally
2. attempts to call `plugin.onError(inst, ctx, error)` (if present) 

That means you can implement `onError` in older plugins without changing the host—errors are isolated at the plugin boundary.

---

# **15.6** Scope Semantics: What `withPlugins()` *Does* and *Does Not* Guarantee

`withPlugins(plugins, renderFn)` pushes a temporary scope, calls `use(plugins)`, runs your callback, disposes the scope additions, and pops the scope. 

However, the dispatcher’s active set is built as:

> **union(global enabled from registry) + current scope extras** 

### Practical consequence

* **Any plugin registered in `REG` is globally active** (as long as it’s enabled).
* Scopes primarily add *extras*, especially **ephemeral plugins** (plugins that were not registered globally). 

### How to get “true scoped” behavior

If you want a plugin to exist only inside the `withPlugins` block, use an **ephemeral** plugin by omitting `name` (so it doesn’t get registered into the global registry). The implementation explicitly supports ephemeral meta creation for unnamed plugins.  

```js
withPlugins(
  [
    {
      // no name => ephemeral, scoped
      onMount(inst, ctx) {
        ctx.log("scoped behavior only in this block");
      },
    },
  ],
  () => {
    // mount subtree here
  }
);
```

If you *need* a stable name (for enable/disable) but also want temporary lifetime, the safe pattern is:

* `register(plugin)` before
* `disable(name)` / `enable(name)` around the work (or `unregister(name)` afterward)

…but remember: `register()` is fundamentally global in this runtime.  

---

# **15.7** Capability Bridges and Interop Boundaries

The plugin runtime builds a **capability-scoped context** (`ctx`) per plugin. A plugin only receives certain surfaces if it declares the matching capability string.

Examples:

* `capabilities: ["dom"]` → `ctx.dom` is present
* `capabilities: ["router"]` → `ctx.router` is present
* otherwise those fields are `undefined` 

### Router bridge behavior

`ctx.router.navigate()` / `ctx.router.preload()` are thin wrappers that call router functions (`navigate`, `preload`, `createRouter`) and swallow errors to avoid cross-surface crashes. 

### DOM binder interop caveat: disposer is “by convention”

In `ctx.dom.registerBinder()`, the plugin runtime assumes the directives-on-bind layer “returns a disposer (by convention)”. 

But the current `registerBinder()` implementation simply pushes the binder into an internal array and **does not return an unregistration disposer**. 

That’s why the included example plugin treats `unBind` as optional:

```js
const unBind = ctx.dom.registerBinder(...);
return () => {
  unBind && unBind(); // safe even if undefined
};
```

(That exact “optional disposer” pattern appears in the module’s example plugins.) 

---

# **15.8** Scheduler Interop FAQ: The `lane` Option and Global Mode

The scheduling API accepts options like `{ lane, priority, tag }` and reads `lane` from the options object. 

In the current implementation, the global drain cadence is controlled by the module’s scheduler mode (and configured via `configurePluginScheduler`). `lane` is parsed but does not currently produce a separate drain strategy per-task—it behaves as a **hint**, not a hard override. 

If you are depending on strict per-task “lane isolation,” treat that as **not guaranteed** by the current runtime; prefer configuring the scheduler mode globally and using `priority` for ordering.

---

# **15.9** Interop Checklist

If you’re integrating this plugin runtime into an existing (or mixed) stack, this short checklist prevents most “why is nothing happening?” and “why won’t it stop?” issues:

1. **Choose your surface**:

   * ESM imports (preferred)
   * Global bridge: `RawNodeReactive.ComponentPlugins` 
2. **Ensure the host actually dispatches hooks** (directly or via `_callPlugins()`).
3. **Remember global vs scoped**:

   * `register()` is global
   * unnamed plugins in `use()` / `withPlugins()` can be truly scoped  
4. **Treat binder “unregister” as optional** (current binder registry does not return a disposer). 
5. Use `getPluginDiagnostics()` when debugging ordering, perf, and errors. 

---

**End of Chapter 15.** If you want, say **“Begin Chapter 16”**.
