# **RawNode Reactive — `resources/assets/js/reactive/component/plugins.js` Documentation**

## **CHAPTER 18 — Migration Guide, Versioning Strategy & Future-Proofing**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`plugins.js` is written as a **modern replacement and expansion** of an older component plugin surface.

It keeps legacy behavior alive through:

* `useComponentPlugin(p)`
* `_callPlugins(name, ...args)`

…but the current runtime adds a much richer architecture:

* named plugin registry
* scoped plugin activation
* capability-scoped contexts
* scheduler configuration
* diagnostics
* setup disposers
* per-instance cleanup collection
* global UMD/IIFE publishing bridge

This chapter explains how to migrate existing plugin usage safely, how to version your own plugins, and how to avoid relying on implementation details that may change.

---

# **2. Migration Goals**

When migrating older RawNode Reactive plugin code, your goals should be:

1. **Preserve existing hook behavior**

   * old hooks should still run
   * old hook argument order should remain compatible

2. **Move toward named plugins**

   * stable names improve diagnostics, ordering, enable/disable, and cleanup

3. **Separate global setup from instance lifecycle**

   * `setup()` for app-wide resources
   * `onMount()` / `onCreate()` return disposers for per-instance resources

4. **Declare capabilities explicitly**

   * `"dom"` for directive/binder/rebind access
   * `"router"` for navigation/preload access
   * `"ssr"` for SSR-oriented intent

5. **Use diagnostics**

   * verify calls, timings, and errors during migration

---

# **3. Legacy API → Modern API Mapping**

| Legacy pattern                        | Modern replacement                        | Notes                                                                 |
| ------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------- |
| `useComponentPlugin(plugin)`          | `register(plugin)` or `use(plugin)`       | `useComponentPlugin()` still delegates internally, but is deprecated. |
| `_callPlugins(name, ...args)`         | Host runtime lifecycle bridge             | `_callPlugins()` is still exported for compatibility.                 |
| Anonymous global plugin object        | Named plugin object                       | Stable names are strongly recommended.                                |
| Plugin does all work inside `setup()` | Split into `setup()` + lifecycle hooks    | Prevents global side effects from replacing instance-scoped cleanup.  |
| Direct DOM imports inside plugins     | `capabilities: ["dom"]` + `ctx.dom`       | Keeps plugin intent explicit.                                         |
| Direct router imports inside plugins  | `capabilities: ["router"]` + `ctx.router` | Allows host-provided router bridge usage.                             |
| Manual cleanup maps                   | Return disposer functions from hooks      | Runtime stores them per instance and runs them on `onUnmount`.        |

---

# **4. Migrating From `useComponentPlugin()`**

## **4.1 Old style**

```js
import { useComponentPlugin } from "./component/plugins.js";

useComponentPlugin({
  name: "legacy.logger",
  onMount(inst) {
    console.log("mounted", inst);
  },
});
```

This still works because `useComponentPlugin()`:

* accepts a plugin object
* registers it if needed
* delegates to `use()`
* returns a disposer

But new code should prefer the modern explicit form.

---

## **4.2 Modern global form**

```js
import { register } from "./component/plugins.js";

const LegacyLoggerPlugin = {
  name: "legacy.logger",

  onMount(inst, ctx) {
    ctx.log("mounted", inst);
  },
};

register(LegacyLoggerPlugin);
```

## **Why this is better**

* `register()` makes plugin installation explicit.
* `ctx.log()` uses the plugin runtime’s logging helper.
* `getInstalledPlugins()` can report the plugin.
* `getPluginDiagnostics()` can track hook timing and errors.

---

## **4.3 Modern scoped form**

Use this when the plugin should only participate in a specific render/mount operation.

```js
import { withPlugins } from "./component/plugins.js";

const ScopedLoggerPlugin = {
  // no name: ephemeral scoped plugin
  onMount(inst, ctx) {
    ctx.log("[scoped] mounted", inst);
  },
};

withPlugins([ScopedLoggerPlugin], () => {
  // call mount/render code here
});
```

> Note
> A named plugin passed to `use()` may be auto-registered globally if it is not already registered. Use anonymous plugin objects for truly ephemeral scoped debugging.

---

# **5. Migrating Hook Signatures**

## **5.1 Old plugin hook**

Older plugin hooks may only expect the component instance:

```js
const OldPlugin = {
  name: "old.plugin",

  onMount(inst) {
    console.log(inst);
  },
};
```

This remains compatible because extra arguments are ignored by JavaScript.

---

## **5.2 Modern hook with `ctx`**

```js
const ModernPlugin = {
  name: "modern.plugin",

  onMount(inst, ctx) {
    ctx.log("mounted", inst);
  },
};
```

## **5.3 Hooks with extra arguments**

If your host dispatches extra arguments:

```js
_callPlugins("beforeUpdate", inst, nextProps);
```

Then the hook receives:

```js
beforeUpdate(inst, nextProps, ctx) {
  // ctx is last
}
```

### Correct

```js
const UpdatePlugin = {
  name: "update.plugin",

  beforeUpdate(inst, nextProps, ctx) {
    ctx.log("updating", nextProps);
  },
};
```

### Incorrect

```js
const BrokenUpdatePlugin = {
  name: "broken.update",

  beforeUpdate(inst, ctx, nextProps) {
    // Incorrect: ctx and nextProps are reversed.
  },
};
```

> Warning
> `ctx` is always appended as the final argument. This is the most important migration rule for hooks that receive payloads.

---

# **6. Migrating Cleanup Logic**

## **6.1 Old manual cleanup pattern**

```js
const cleanups = new WeakMap();

const OldResizePlugin = {
  name: "old.resize",

  onMount(inst) {
    const onResize = () => console.log("resize", inst);

    window.addEventListener("resize", onResize);
    cleanups.set(inst, () => window.removeEventListener("resize", onResize));
  },

  onUnmount(inst) {
    const cleanup = cleanups.get(inst);
    if (cleanup) cleanup();
    cleanups.delete(inst);
  },
};
```

This works, but it duplicates what the runtime now provides.

---

## **6.2 Modern disposer-return pattern**

```js
const ResizePlugin = {
  name: "app.resize",

  onMount(inst, ctx) {
    const onResize = () => {
      ctx.log("resize", inst);
    };

    window.addEventListener("resize", onResize);

    return () => {
      window.removeEventListener("resize", onResize);
    };
  },
};
```

## **Why this is better**

* No external `WeakMap`.
* The disposer is stored by the runtime.
* Cleanup runs automatically when `onUnmount` is dispatched for the same instance.

---

# **7. Migrating DOM Plugins**

## **7.1 Old style: import directive APIs directly**

```js
import { registerDirective } from "../libs/directives.js";

const OldDomPlugin = {
  name: "old.dom",

  setup() {
    registerDirective("focus", () => ({
      mount(el) {
        el.focus();
      },
    }));
  },
};
```

This couples the plugin directly to the directive module.

---

## **7.2 Modern style: declare `"dom"` capability**

```js
const FocusDirectivePlugin = {
  name: "dom.focus",
  capabilities: ["dom"],

  setup(ctx) {
    return ctx.dom.registerDirective("focus", () => ({
      mount(el) {
        if (el && typeof el.focus === "function") {
          el.focus();
        }
      },
    }));
  },
};
```

## **Why this is better**

* The plugin declares its DOM requirement.
* The host can inspect capabilities.
* `ctx.dom.registerDirective()` returns a disposer path through the plugin runtime.
* The plugin remains easier to reason about in SSR/browser split environments.

---

# **8. Migrating Router Plugins**

## **8.1 Old style: import router functions directly**

```js
import { navigate, preload } from "../router/router.js";

const OldRouterPlugin = {
  name: "old.router",

  onMount() {
    preload("/dashboard");
  },
};
```

---

## **8.2 Modern style: declare `"router"` capability**

```js
const RouterWarmupPlugin = {
  name: "router.warmup",
  capabilities: ["router"],

  onMount(inst, ctx) {
    const routes = inst.preloadRoutes || [];

    for (const href of routes) {
      ctx.schedule(
        () => ctx.router.preload(href),
        {
          priority: "low",
          tag: `router.warmup:${href}`,
        }
      );
    }
  },
};
```

## **Why this is better**

* Router access is explicit.
* Preloading can be scheduled cooperatively.
* Errors from scheduled tasks are captured in diagnostics.
* `tag` makes scheduled-task errors easier to trace.

---

# **9. Migrating Heavy Synchronous Plugins**

## **9.1 Old style: do all work immediately**

```js
const OldHeavyPlugin = {
  name: "old.heavy",

  onMount(inst) {
    for (const item of inst.items || []) {
      expensiveWork(item);
    }
  },
};
```

This may block the UI when `items` is large.

---

## **9.2 Modern style: chunk via `ctx.schedule()`**

```js
const ChunkedWorkPlugin = {
  name: "app.chunkedWork",

  onMount(inst, ctx) {
    const items = inst.items || [];
    let index = 0;
    let alive = true;

    function step() {
      if (!alive) return;

      const end = Math.min(index + 100, items.length);

      for (; index < end; index++) {
        expensiveWork(items[index]);
      }

      if (index < items.length) {
        ctx.schedule(step, {
          priority: "low",
          tag: "app.chunkedWork:step",
        });
      }
    }

    ctx.schedule(step, {
      priority: "low",
      tag: "app.chunkedWork:start",
    });

    return () => {
      alive = false;
    };
  },
};

function expensiveWork(item) {
  // Application-specific work.
}
```

## **Why this is better**

* Work is divided into chunks.
* Cleanup prevents stale scheduled work from mutating unmounted instances.
* Diagnostics can attribute failures to clear tags.

---

# **10. Migrating Error Handling**

## **10.1 Old style: errors thrown to console or swallowed manually**

```js
const OldPlugin = {
  name: "old.errors",

  onMount(inst) {
    try {
      doSomethingRisky(inst);
    } catch (e) {
      console.error(e);
    }
  },
};
```

---

## **10.2 Modern style: let runtime isolate hook errors**

```js
const ErrorAwarePlugin = {
  name: "app.errorAware",

  onMount(inst) {
    doSomethingRisky(inst);
  },

  onError(inst, ctx, error) {
    ctx.log("[app.errorAware] captured error", error);
  },
};

function doSomethingRisky() {
  throw new Error("example failure");
}
```

## **What changes**

* The runtime catches hook exceptions.
* The error is recorded in diagnostics.
* The plugin’s `onError(inst, ctx, error)` is attempted.
* Other plugins can continue running.

> Note
> Use `ctx.error(err, meta)` when you catch an error yourself but still want it recorded in the plugin diagnostics.

---

# **11. Versioning Your Own Plugins**

A stable plugin ecosystem needs stable plugin identities.

## **11.1 Use namespaced names**

Recommended:

```js
name: "dom.hotkey"
name: "router.prefetch"
name: "ssr.head"
name: "analytics.pageView"
name: "app.audit"
```

Avoid:

```js
name: "plugin"
name: "logger"
name: "test"
```

Generic names collide easily, especially in multi-bundle or CMS environments.

---

## **11.2 Version behavior, not just files**

When changing a plugin, consider what changes for users:

| Change                    | Compatibility                                           |
| ------------------------- | ------------------------------------------------------- |
| Add a new hook            | Usually safe                                            |
| Add a capability          | Usually safe, but may expose new assumptions            |
| Remove a hook             | Breaking if host/app relies on it                       |
| Rename plugin `name`      | Breaking for `enable`, `disable`, diagnostics, ordering |
| Change `priority`         | Potentially breaking because order changes              |
| Change setup side effects | Potentially breaking                                    |
| Change cleanup timing     | Potentially breaking                                    |

---

## **11.3 Keep plugin names stable**

Changing a plugin’s `name` changes:

* registry identity
* `enable(name)`
* `disable(name)`
* `unregister(name)`
* diagnostics identity
* sort tie-break behavior

So treat `name` as part of the public API.

---

## **11.4 Avoid hidden capability changes**

This is risky:

```js
const Plugin = {
  name: "app.feature",
  capabilities: ["dom"],

  setup(ctx) {
    ctx.router.preload("/dashboard"); // ctx.router is undefined
  },
};
```

Declare the capability you depend on:

```js
const Plugin = {
  name: "app.feature",
  capabilities: ["dom", "router"],

  setup(ctx) {
    ctx.router.preload("/dashboard");
  },
};
```

---

# **12. Future-Proofing Against Current Sharp Edges**

Some current implementation details are worth coding around deliberately.

## **12.1 `ctx.schedule(..., { lane })` is not effective today**

The `lane` option is accepted in the signature, but the current scheduler uses global `SCHED.mode` for actual drain strategy.

Use:

```js
configurePluginScheduler({ mode: "raf", sliceMs: 8 });
```

for drain behavior, and:

```js
ctx.schedule(work, { priority: "low", tag: "..." });
```

for task ordering and diagnostics.

---

## **12.2 Binder registration may not return a disposer**

`ctx.dom.registerBinder()` delegates to the binder registry. In the current dependency implementation, `registerBinder()` does not reliably return an unregister function.

So write:

```js
const unBind = ctx.dom.registerBinder("custom", (el, key, get) => {
  // binder
});

return () => {
  if (typeof unBind === "function") {
    unBind();
  }
};
```

Do not assume binder cleanup exists.

---

## **12.3 Scopes are additive, not isolating**

`withPlugins()` adds scope extras. It does not exclude globally registered plugins.

So this:

```js
withPlugins([PluginA], () => {
  // Global plugins still participate here.
});
```

does not mean “only PluginA runs.”

For scoped-only behavior, use anonymous ephemeral plugins or carefully manage global enablement.

---

## **12.4 `disable()` is not teardown**

This:

```js
disable("my.plugin");
```

does not run:

* `setup()` disposer
* per-instance cleanup
* any custom teardown

For setup teardown:

```js
unregister("my.plugin");
```

For instance teardown, ensure the host dispatches:

```js
_callPlugins("onUnmount", inst);
```

---

# **13. Migration Checklist**

Use this checklist when modernizing an existing plugin.

| Check                                             | Done |
| ------------------------------------------------- | ---: |
| Plugin has a stable namespaced `name`             |    ☐ |
| Plugin uses `register()` for global installation  |    ☐ |
| Temporary plugins use `withPlugins()`             |    ☐ |
| Hook signatures place `ctx` last                  |    ☐ |
| Per-instance resources return hook disposers      |    ☐ |
| Global setup resources return `setup()` disposers |    ☐ |
| DOM plugins declare `"dom"` capability            |    ☐ |
| Router plugins declare `"router"` capability      |    ☐ |
| Heavy work uses `ctx.schedule()`                  |    ☐ |
| Scheduled tasks include `tag`                     |    ☐ |
| Plugin does not rely on per-task `lane`           |    ☐ |
| Binder cleanup is guarded as optional             |    ☐ |
| Diagnostics are checked after migration           |    ☐ |
| `disable()` is not used as teardown               |    ☐ |
| Host dispatches `onUnmount`                       |    ☐ |

---

# **14. Migration Smoke Test**

After migration, run a simple lifecycle check:

```js
import {
  register,
  unregister,
  getPluginDiagnostics,
  _callPlugins,
} from "./component/plugins.js";

const MigratedPlugin = {
  name: "app.migrated",

  setup(ctx) {
    ctx.log("[app.migrated] setup");
    return () => ctx.log("[app.migrated] setup cleanup");
  },

  onCreate(inst, ctx) {
    ctx.log("[app.migrated] create", inst);
  },

  onMount(inst, ctx) {
    ctx.log("[app.migrated] mount", inst);

    return () => {
      ctx.log("[app.migrated] instance cleanup", inst);
    };
  },

  beforeUpdate(inst, nextProps, ctx) {
    ctx.log("[app.migrated] beforeUpdate", nextProps);
  },

  afterUpdate(inst, nextProps, ctx) {
    ctx.log("[app.migrated] afterUpdate", nextProps);
  },

  onUnmount(inst, ctx) {
    ctx.log("[app.migrated] unmount", inst);
  },
};

const inst = { id: "migration-test" };

unregister("app.migrated");
register(MigratedPlugin);

_callPlugins("onCreate", inst);
_callPlugins("onMount", inst);
_callPlugins("beforeUpdate", inst, { ready: true });
_callPlugins("afterUpdate", inst, { ready: true });
_callPlugins("onUnmount", inst);

console.log(getPluginDiagnostics());

unregister("app.migrated");
```

Expected result:

* setup logs once
* lifecycle hooks log in order
* instance cleanup runs during `onUnmount`
* setup cleanup runs during `unregister`
* diagnostics show hook calls and timing counters

---

# **15. Chapter Summary**

Migrating to the modern `plugins.js` runtime is mostly about making intent explicit:

* use **stable names**
* install global plugins with `register()`
* apply temporary plugins with `withPlugins()`
* put `ctx` last in hook signatures
* declare capabilities
* return disposers
* schedule heavy work
* inspect diagnostics

Legacy APIs remain available, but modern code should favor the explicit registry, capability, scope, scheduler, and diagnostics model.

This keeps plugins predictable today and easier to evolve in future RawNode Reactive releases.

---

Reply: **“Begin Chapter 19”** to continue.
