# **RawNode Reactive — `resources/assets/js/reactive/component/plugins.js` Documentation**

## **CHAPTER 4 — Managing Plugins at Runtime: Registry, Scopes, Introspection**

*(Production-Grade, Enterprise-Level Documentation)*

---

**Source module:** `resources/assets/js/reactive/component/plugins.js` 

This chapter documents **how plugins are installed, enabled/disabled, scoped, and inspected at runtime**. It focuses on the *public* management surface:

* `register()`, `unregister()`, `enable()`, `disable()`
* `use()`, `withPlugins()`
* `getInstalledPlugins()`, `getPluginDiagnostics()`
* UMD attach: `RawNodeReactive.ComponentPlugins`
* Legacy shims: `useComponentPlugin()`, `_callPlugins()`

(Plugin hooks and per-hook execution mechanics are covered elsewhere; here we treat hooks as “already defined plugin objects” and focus on the management plane.)

---

# **4.1 Registry vs Scope: The Two-Layer Activation Model**

### What exists in this module

There are two parallel concepts:

1. **Registry**: a global `Map` named `REG` holding *registered* plugins by name. ✅ Confirmed.
   The registry stores metadata: `enabled`, `priority`, `capabilities`, and setup bookkeeping. ✅ Confirmed.

2. **Scopes**: a stack `SCOPES` where each scope is an *ordered list* of plugin metadata (extra plugins “used” in that scope). ✅ Confirmed.

When a hook is dispatched internally, the active list is computed as:

* **Union of all enabled plugins in `REG`** (global)
  plus
* **“Scope extras” from the current scope** (the last item in `SCOPES`) ✅ Confirmed.

Then that union is **sorted** by:

* `priority` descending, then
* `name` ascending ✅ Confirmed.

### Why this matters

* **Registering a plugin makes it globally eligible** (when enabled). ✅ Confirmed.
* **Using a plugin adds it to the current scope’s “extras” list** (even if it’s already registered). ✅ Confirmed.

### Subtle but important behavior

Because the active list always includes “all enabled registered plugins,” **scopes are additive** (they can add *extra* plugins), but they **do not restrict** already-registered plugins. ✅ Confirmed by how `_allActiveInCurrentScope()` is implemented.

#### Practical implication

If you need a plugin to apply *only to a subtree*, you must ensure it remains **ephemeral (not globally registered)**.

* `use()` auto-registers plugins *when they have a `name` and are not already registered* ✅ Confirmed.
* Therefore, **true scoped-only plugins must be anonymous (no `name`)** or otherwise prevented from being registered. ✅ Confirmed by `_meta()` name generation and `use()` registration rule.

### Example: A truly scoped “one-off” plugin (anonymous)

```js
import { withPlugins } from "./component/plugins.js";

withPlugins(
  [
    {
      // no "name" => ephemeral
      priority: 50,
      onMount(inst, ctx) {
        ctx.log("[scoped] mounted", inst);
      },
    },
  ],
  () => {
    // Run the work that should be affected by the plugin
    // e.g. mount(App, root) or render subtree
  }
);
```

This plugin will receive an auto-generated `anon:...` name (ephemeral meta) ✅ Confirmed. and is eligible to exist only in the pushed scope created by `withPlugins()`. ✅ Confirmed.

---

# **4.2 Global Registry API: `register`, `unregister`, `enable`, `disable`**

## `register(plugin)`

**Purpose:** Permanently install a plugin into the global registry by its `plugin.name`.
**Stability:** ✅ Confirmed.

### Contract

* `plugin` must be an object; otherwise throws ✅ Confirmed.
* `plugin.name` is required and must be truthy; otherwise throws ✅ Confirmed.
* **Enabled by default** (meta defaults to `enabled: true`) ✅ Confirmed.

### Setup side-effect

On first registration, `register()` immediately runs setup once via `_ensureSetup()`. ✅ Confirmed.

### Re-registering (overwrite behavior)

If a plugin with the same name already exists:

* It **overwrites** `was.plugin` (the plugin object reference) ✅ Confirmed.
* It **updates** priority and capabilities if provided ✅ Confirmed.
* It **keeps the existing enabled flag**
* It **does not rerun setup** (because it returns early) ✅ Confirmed.

**Operational guidance:**
If you truly need “fresh setup” for a replaced plugin implementation, do:

```js
unregister("myPlugin");
register(NewImplPlugin);
```

Because `unregister()` is the only public API here that runs the stored `setupDisposer`. ✅ Confirmed.

### Example

```js
import { register } from "./component/plugins.js";

const LoggerPlugin = {
  name: "logger",
  priority: 0,
  setup(ctx) { ctx.log("[logger] setup"); },
  onMount(inst, ctx) { ctx.log("[logger] onMount", inst); },
};

register(LoggerPlugin);
```

(The module itself includes a copy‑paste ready `LoggerPlugin` demonstrating the same pattern.) ✅ Confirmed.

---

## `unregister(name)`

**Purpose:** Remove a plugin from the registry and dispose its setup resources (if any).
**Stability:** ✅ Confirmed.

### Behavior

* If plugin not found: no-op ✅ Confirmed.
* If found:

  * runs `setupDisposer()` (if present) ✅ Confirmed.
  * deletes from `REG` ✅ Confirmed.

### Important caveat (scope interaction)

If the plugin’s meta object is still present inside the current scope extras, and you `unregister(name)`, then during active list computation:

* `REG.has(m.name)` becomes false
* and the scope meta is treated as “scoped ephemeral (not registered globally)” and remains active ✅ Confirmed.

**Practical guidance:** If you installed a plugin via `use()`/`withPlugins()`, call the disposer returned by those APIs before unregistering.

### Example

```js
import { unregister } from "./component/plugins.js";

unregister("logger");
```

---

## `enable(name)` / `disable(name)`

**Purpose:** Toggle whether a registered plugin participates in hook dispatch.
**Stability:** ✅ Confirmed.

### `enable(name)`

* sets `m.enabled = true` ✅ Confirmed.
* ensures setup has run (`_ensureSetup`) ✅ Confirmed.

### `disable(name)`

* sets `m.enabled = false` ✅ Confirmed.

### Operational nuance: disable does **not** dispose setup

`disable()` does **not** call `setupDisposer()`—it only removes the plugin from the enabled list. ✅ Confirmed.

So if your `setup()` attached listeners/timers, they may keep running even while the plugin is disabled (unless your own setup logic gated itself). ✅ Confirmed from the absence of disposal calls in `disable()`.

### Example: Maintenance window / feature flag toggle

```js
import { disable, enable } from "./component/plugins.js";

disable("dom.hotkey");   // plugin stops receiving hooks
enable("dom.hotkey");    // resumes and setup will be ensured
```

---

# **4.3 Scopes & Composition: `use()` and `withPlugins()`**

## `use(pluginOrArray)`

**Purpose:** Add plugin(s) to the **current scope’s extras list**, returning a disposer that removes them from that same scope. ✅ Confirmed.

### Key behaviors

* Accepts a single plugin or array ✅ Confirmed.
* For each plugin object:

  * If it has a `name` and isn’t registered, it is auto-registered ✅ Confirmed.
  * It resolves to a **registered meta** if possible, otherwise an **ephemeral meta** via `_meta()` ✅ Confirmed.
  * Setup is ensured ✅ Confirmed.
  * Meta is pushed onto the current scope list ✅ Confirmed.
* Returns a disposer that splices those metas out of *the current top scope at disposal time* ✅ Confirmed.

### Example: Temporarily “use” a plugin in the current scope

```js
import { use } from "./component/plugins.js";
import { LoggerPlugin } from "./component/plugins.js";

const un = use(LoggerPlugin);

// ...do work that will dispatch hooks...

un(); // remove from current scope extras
```

**Reminder:** If `LoggerPlugin` has a `name` and wasn’t registered yet, `use(LoggerPlugin)` will register it globally. ✅ Confirmed.

---

## `withPlugins(plugins, renderFn)`

**Purpose:** Push a new scope, `use()` plugins inside it, run `renderFn`, then pop the scope (always). ✅ Confirmed.

### Guarantees

* Scope push is done before plugin use ✅ Confirmed.
* Cleanup happens in a `finally` block:

  * calls the disposer returned by `use()` ✅ Confirmed.
  * pops the scope ✅ Confirmed.

### What `withPlugins` is best for (today)

Because registered plugins are always globally active (when enabled), `withPlugins()` is most valuable for:

* **Anonymous (ephemeral) plugins** used for instrumentation, tracing, temporary feature probes (see §4.1 example) ✅ Confirmed by `_meta()` + `use()` registration rule.
* Ensuring that “scope extras” don’t leak if your render function throws (the `finally` protects you). ✅ Confirmed.

### Example: Scoped instrumentation around a render/mount call

```js
import { withPlugins } from "./component/plugins.js";

const TracePlugin = {
  priority: 100,
  onCreate(inst, ctx) {
    ctx.log("[trace] create", inst);
  },
};

withPlugins([TracePlugin], () => {
  // Example: mount(App, root) — whatever creates components and triggers hooks
});
```

---

# **4.4 Introspection & Diagnostics: `getInstalledPlugins()` and `getPluginDiagnostics()`**

## `getInstalledPlugins()`

**Purpose:** Returns a **readonly snapshot** of what is currently in the registry (`REG`). ✅ Confirmed.

### Return shape

An `Object.freeze()`’d array of objects like:

* `{ name, enabled, priority, capabilities }` ✅ Confirmed.

Capabilities is cloned (`slice`) so callers can’t mutate internal state. ✅ Confirmed.

### Example

```js
import { getInstalledPlugins } from "./component/plugins.js";

console.table(getInstalledPlugins());
```

---

## `getPluginDiagnostics()`

**Purpose:** A lightweight operational view:

* scheduler configuration
* per-plugin hook counters/timing
* bounded error ring buffer ✅ Confirmed.

### What it includes

* `scheduler: { mode, sliceMs }` ✅ Confirmed.
* `plugins: [...]` entries with:

  * `calls`, `timeMs`, `maxMs` indexed by hook name ✅ Confirmed.
* `errors: DIAG.errors.slice()` ✅ Confirmed.

### Error ring buffer size

Errors are stored in `DIAG.errors` and capped at `DIAG.ring = 128` (shifts oldest entries). ✅ Confirmed.

### Example: Build a minimal “plugin health” panel

```js
import { getPluginDiagnostics } from "./component/plugins.js";

const diag = getPluginDiagnostics();

console.log("Scheduler:", diag.scheduler);
console.table(diag.plugins.map(p => ({
  name: p.name,
  enabled: p.enabled,
  calls_onMount: p.calls.onMount || 0,
  max_onMount_ms: p.maxMs.onMount || 0,
})));

if (diag.errors.length) {
  console.warn("Recent plugin errors:", diag.errors.slice(-5));
}
```

---

# **4.5 UMD Global Usage and Legacy Shims**

## UMD/IIFE attach: `RawNodeReactive.ComponentPlugins`

**Purpose:** Make the plugin management API available in non-ESM contexts.

### Behavior

* If AMD is available (`define.amd`), it defines the module returning the API ✅ Confirmed.
* Otherwise it sets a **non-enumerable** property:

  * `globalThis.RawNodeReactive.ComponentPlugins = api` ✅ Confirmed.

The property is `enumerable: false` and `configurable: true`. ✅ Confirmed.

### Example: Browser global

```html
<script src="/path/to/rawnode-reactive.bundle.js"></script>
<script>
  const { register, getPluginDiagnostics } = RawNodeReactive.ComponentPlugins;

  register({
    name: "global.logger",
    onMount(inst, ctx) { ctx.log("mounted", inst); }
  });

  console.log(getPluginDiagnostics());
</script>
```

(Exact bundle path is application-specific; the key is the exported global shape.) ✅ Confirmed the attach mechanism and exported keys.

---

## Legacy APIs: `useComponentPlugin()` and `_callPlugins()`

These exist for backward compatibility and delegate into the newer mechanisms. ✅ Confirmed.

### `useComponentPlugin(p)` (deprecated)

* Registers the plugin if needed (same rule) ✅ Confirmed.
* Delegates to `use(p)` and returns a disposer ✅ Confirmed.

### `_callPlugins(name, ...args)` (deprecated)

* Delegates to the internal dispatcher and keeps the old signature ✅ Confirmed.

---

## End of Chapter 4

Reply: **“Begin Chapter 5”** to continue.
