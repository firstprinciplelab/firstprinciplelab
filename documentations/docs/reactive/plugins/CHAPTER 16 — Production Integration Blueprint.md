# **RawNode Reactive — `resources/assets/js/reactive/component/plugins.js` Documentation**

## **CHAPTER 16 — Production Integration Blueprint**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter shows how to integrate `plugins.js` into a real RawNode Reactive application in a **production-ready boot flow**.

By this point, you already know the individual APIs:

* `register()`
* `use()`
* `withPlugins()`
* `enable()` / `disable()`
* `configurePluginScheduler()`
* `getInstalledPlugins()`
* `getPluginDiagnostics()`
* `_callPlugins()` *(legacy dispatcher shim, still exported)*

Now we’ll combine them into a predictable integration strategy.

The goal is not to invent a component framework around `plugins.js`. The goal is to show how a host runtime, app bootstrap, or component layer can safely call into this module.

---

# **2. What a Production Integration Needs**

A production integration usually needs five things:

1. **A boot phase**

   * configure scheduler
   * register global plugins
   * enable or disable feature-flagged plugins

2. **A component lifecycle bridge**

   * call plugin hooks when components are created, mounted, updated, and unmounted

3. **Scoped plugin support**

   * temporarily apply plugins to a subtree or render pass

4. **Diagnostics**

   * inspect plugin errors and performance counters

5. **Shutdown / teardown**

   * unregister global plugins when the app is destroyed or replaced

`plugins.js` provides the runtime pieces for all five.

---

# **3. Minimal Production Boot File**

This is the simplest practical boot module.

```js
import {
  register,
  unregister,
  enable,
  disable,
  configurePluginScheduler,
  getInstalledPlugins,
  getPluginDiagnostics,
  LoggerPlugin,
  TimeSlicePlugin,
  DirectivePlugin,
  PresencePlugin,
} from "./component/plugins.js";

/**
 * Configure the plugin runtime once during app startup.
 */
export function bootPlugins({ dev = false, enablePresence = false } = {}) {
  configurePluginScheduler({
    mode: dev ? "raf" : "microtask",
    sliceMs: dev ? 8 : 7,
  });

  register(LoggerPlugin);
  register(TimeSlicePlugin);
  register(DirectivePlugin);

  if (enablePresence) {
    register(PresencePlugin);
  }

  if (!dev) {
    disable("logger");
  } else {
    enable("logger");
  }

  return {
    installed: getInstalledPlugins(),
    diagnostics: getPluginDiagnostics(),
  };
}

/**
 * Optional app-level teardown.
 */
export function shutdownPlugins() {
  unregister("logger");
  unregister("timeslice");
  unregister("dom.hotkey");
  unregister("presence");
}
```

## **Why this works**

* `configurePluginScheduler()` sets the global plugin scheduling behavior.
* `register()` installs named plugins into the global registry.
* `disable("logger")` keeps the plugin registered but prevents lifecycle participation.
* `unregister()` runs setup-level disposers when available.

> Warning
> `disable()` does not run `setup()` cleanup. If a plugin’s `setup()` created global resources, call `unregister()` when you need true teardown.

---

# **4. Lifecycle Bridge for a Host Component Runtime**

`plugins.js` does not create components by itself. It expects a host component system to call hooks.

The legacy export `_callPlugins(name, ...args)` is still available and delegates to the hook dispatcher.

A tiny host lifecycle bridge could look like this:

```js
import { _callPlugins } from "./component/plugins.js";

export function createInstance(definition, props = {}) {
  const inst = {
    definition,
    props,
    mounted: false,
    root: null,
  };

  const ok = _callPlugins("onCreate", inst);

  if (ok === false) {
    return null;
  }

  return inst;
}

export function mountInstance(inst, root) {
  if (!inst) return false;

  inst.root = root;

  const ok = _callPlugins("onMount", inst);

  if (ok === false) {
    return false;
  }

  inst.mounted = true;
  return true;
}

export function updateInstance(inst, nextProps = {}) {
  if (!inst || !inst.mounted) return false;

  const ok = _callPlugins("beforeUpdate", inst, nextProps);

  if (ok === false) {
    return false;
  }

  inst.props = nextProps;

  _callPlugins("afterUpdate", inst, nextProps);

  return true;
}

export function unmountInstance(inst) {
  if (!inst || !inst.mounted) return;

  _callPlugins("onUnmount", inst);

  inst.mounted = false;
  inst.root = null;
}
```

## **Important signature rule**

Because `ctx` is always appended as the final argument, these calls produce hook signatures like:

```js
onCreate(inst, ctx)
onMount(inst, ctx)
beforeUpdate(inst, nextProps, ctx)
afterUpdate(inst, nextProps, ctx)
onUnmount(inst, ctx)
```

So plugin authors should always put `ctx` last when a hook receives extra arguments.

---

# **5. Example: Production Logger + Guard Integration**

This example shows a guard plugin that can veto updates and a logger plugin that observes lifecycle.

```js
import {
  register,
  enable,
  disable,
  _callPlugins,
  getPluginDiagnostics,
} from "./component/plugins.js";

const GuardPlugin = {
  name: "app.guard",
  priority: 100,

  beforeUpdate(inst, nextProps, ctx) {
    if (nextProps && nextProps.locked === true) {
      ctx.log("[guard] update blocked", inst);
      return false;
    }
  },
};

const AuditPlugin = {
  name: "app.audit",
  priority: 10,

  onCreate(inst, ctx) {
    ctx.log("[audit] create", inst);
  },

  beforeUpdate(inst, nextProps, ctx) {
    ctx.log("[audit] beforeUpdate", nextProps);
  },

  afterUpdate(inst, nextProps, ctx) {
    ctx.log("[audit] afterUpdate", nextProps);
  },

  onUnmount(inst, ctx) {
    ctx.log("[audit] unmount", inst);
  },
};

register(GuardPlugin);
register(AuditPlugin);

const inst = { id: "profile-card", props: {} };

_callPlugins("onCreate", inst);

const ok = _callPlugins("beforeUpdate", inst, { locked: true });

if (ok === false) {
  console.warn("Update was vetoed by a plugin.");
}

console.log(getPluginDiagnostics());
```

## **Expected behavior**

* `app.guard` runs before `app.audit` because it has higher priority.
* If `nextProps.locked === true`, `app.guard` returns `false`.
* Dispatch stops immediately.
* `app.audit.beforeUpdate` does not run for that dispatch.
* Diagnostics still record hook timings.

---

# **6. Example: Mount With Scoped Debugging**

Use `withPlugins()` when you want additional plugins active only during a specific render or mount operation.

```js
import {
  withPlugins,
  _callPlugins,
} from "./component/plugins.js";

const ScopedDebugPlugin = {
  // no name means scoped/ephemeral
  priority: 999,

  onCreate(inst, ctx) {
    ctx.log("[scoped-debug] create", inst);
  },

  onMount(inst, ctx) {
    ctx.log("[scoped-debug] mount", inst);
  },
};

function mountWithDebug(inst, root) {
  return withPlugins([ScopedDebugPlugin], () => {
    _callPlugins("onCreate", inst);
    _callPlugins("onMount", inst);
    root.appendChild(inst.root || document.createElement("div"));
  });
}
```

## **Why the plugin is anonymous**

A named plugin passed to `use()` may be registered globally if it is not already in the registry.

For truly scoped behavior, anonymous plugins are safest:

```js
{
  priority: 999,
  onMount(inst, ctx) {
    ctx.log("scoped only");
  }
}
```

> Tip
> Use stable names for production plugins. Use anonymous scoped plugins for temporary debugging, tests, and one-off instrumentation.

---

# **7. Example: DOM Plugin Boot + Rebind After Dynamic HTML**

A DOM-capable plugin can register directives and then rebind a subtree after DOM is inserted.

```js
import {
  register,
  _callPlugins,
} from "./component/plugins.js";

const AutofocusDirectivePlugin = {
  name: "dom.autofocus",
  capabilities: ["dom"],

  setup(ctx) {
    return ctx.dom.registerDirective("autofocus", () => ({
      mount(el) {
        queueMicrotask(() => {
          if (el && typeof el.focus === "function") {
            el.focus();
          }
        });
      },
    }));
  },

  afterUpdate(inst, ctx) {
    if (inst.root && ctx.dom) {
      ctx.dom.rebind(inst.root, inst.ctx || {});
    }
  },
};

register(AutofocusDirectivePlugin);

const inst = {
  root: document.createElement("div"),
  ctx: {},
};

inst.root.innerHTML = `
  <input r-autofocus="true" />
`;

_callPlugins("afterUpdate", inst);
```

## **Gotchas**

* `ctx.dom` only exists if the plugin declares `capabilities: ["dom"]`.
* `ctx.dom.rebind(root, ctx)` scans/recompiles a DOM subtree.
* Do not run `rebind()` over untrusted user-generated markup.

---

# **8. Example: Router-Aware Production Plugin**

Router capability exposes a small bridge:

* `ctx.router.navigate(href, opts)`
* `ctx.router.preload(href)`
* `ctx.router.createRouter`

```js
import { register } from "./component/plugins.js";

const RouteWarmupPlugin = {
  name: "router.warmup",
  capabilities: ["router"],

  onMount(inst, ctx) {
    const preload = inst.preloadRoutes || [];

    for (const href of preload) {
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

register(RouteWarmupPlugin);
```

## **Best practice**

Validate route strings before passing them to plugin-driven navigation or preloading:

```js
function isInternalPath(href) {
  return typeof href === "string" && href.startsWith("/") && !href.startsWith("//");
}
```

Then:

```js
for (const href of preload) {
  if (!isInternalPath(href)) continue;
  ctx.schedule(() => ctx.router.preload(href), {
    priority: "low",
    tag: `router.warmup:${href}`,
  });
}
```

---

# **9. Example: Safe Scheduled Work With Cancellation Flag**

The plugin scheduler has no built-in cancellation token. A production plugin should guard scheduled work with an `alive` flag when work may outlive the component instance.

```js
const SafeIndexPlugin = {
  name: "app.safeIndex",

  onMount(inst, ctx) {
    let alive = true;
    let index = 0;
    const items = inst.items || [];

    function step() {
      if (!alive) return;

      const end = Math.min(index + 100, items.length);

      for (; index < end; index++) {
        if (!alive) return;
        // Do one small unit of work.
        buildIndexEntry(items[index]);
      }

      if (index < items.length) {
        ctx.schedule(step, {
          priority: "low",
          tag: "app.safeIndex:step",
        });
      }
    }

    ctx.schedule(step, {
      priority: "low",
      tag: "app.safeIndex:start",
    });

    return () => {
      alive = false;
    };
  },
};

function buildIndexEntry(item) {
  // Application-specific work.
}
```

## **Why this is production-safe**

* Work is chunked.
* Tasks are tagged for diagnostics.
* Cleanup flips `alive = false`.
* Future scheduled steps become harmless no-ops.

---

# **10. Production Diagnostics Loop**

You can sample diagnostics periodically in development or internal admin tooling.

```js
import { getPluginDiagnostics } from "./component/plugins.js";

export function startPluginDiagnosticsReporter({
  intervalMs = 5000,
  report = console.table,
} = {}) {
  const id = setInterval(() => {
    const diag = getPluginDiagnostics();

    const rows = [];

    for (const plugin of diag.plugins) {
      for (const hook of Object.keys(plugin.calls || {})) {
        rows.push({
          plugin: plugin.name,
          hook,
          calls: plugin.calls[hook] || 0,
          totalMs: plugin.timeMs[hook] || 0,
          maxMs: plugin.maxMs[hook] || 0,
          enabled: plugin.enabled,
        });
      }
    }

    report(rows);

    if (diag.errors.length > 0) {
      console.warn("[plugins] recent errors", diag.errors.slice(-5));
    }
  }, intervalMs);

  return () => clearInterval(id);
}
```

## **Security note**

Diagnostics may contain stack traces or sensitive application data inside error messages. Do not expose raw diagnostics to public users.

---

# **11. Deployment Presets**

## **11.1 Development preset**

Use this when debugging plugin behavior:

```js
import {
  configurePluginScheduler,
  register,
  enable,
  LoggerPlugin,
  TimeSlicePlugin,
} from "./component/plugins.js";

configurePluginScheduler({
  mode: "raf",
  sliceMs: 8,
});

register(LoggerPlugin);
register(TimeSlicePlugin);

enable("logger");
enable("timeslice");
```

### Why

* `raf` mode keeps scheduled work aligned with frames.
* Logging remains visible.
* Time-sliced work is easier to observe.

---

## **11.2 Production preset**

Use this when stable runtime behavior matters most:

```js
import {
  configurePluginScheduler,
  register,
  disable,
  TimeSlicePlugin,
  DirectivePlugin,
} from "./component/plugins.js";

configurePluginScheduler({
  mode: "microtask",
  sliceMs: 7,
});

register(TimeSlicePlugin);
register(DirectivePlugin);

// Keep noisy dev logging disabled or unregistered.
disable("logger");
```

### Why

* Microtask mode has low scheduling overhead.
* A small slice budget avoids very long drains.
* Logging is disabled.

---

## **11.3 UI-heavy preset**

Use this when plugin work is likely to compete with animation or interaction:

```js
import { configurePluginScheduler } from "./component/plugins.js";

configurePluginScheduler({
  mode: "raf",
  sliceMs: 6,
});
```

### Why

* Work drains near frame boundaries.
* Shorter slices reduce jank risk.
* Low-priority tasks can continue incrementally.

---

## **11.4 Background-work preset**

Use this when scheduled plugin work is non-urgent:

```js
import { configurePluginScheduler } from "./component/plugins.js";

configurePluginScheduler({
  mode: "idle",
  sliceMs: 12,
});
```

### Caveat

If `requestIdleCallback` is unavailable, idle mode falls back internally. Do not assume true idle semantics in every environment.

---

# **12. Final Production Checklist**

Use this before shipping a plugin-powered RawNode Reactive app.

| Check                                           | Why it matters                                           |
| ----------------------------------------------- | -------------------------------------------------------- |
| Every production plugin has a stable `name`     | Required for registry control, diagnostics, and ordering |
| High-frequency hooks are small                  | Hooks run synchronously                                  |
| Heavy work uses `ctx.schedule()`                | Prevents long blocking work                              |
| Scheduled work has `tag`                        | Makes diagnostics readable                               |
| Per-instance resources return disposers         | Enables automatic cleanup on `onUnmount`                 |
| Global resources return setup disposers         | Enables cleanup on `unregister()`                        |
| DOM plugins declare `"dom"` capability          | Required for `ctx.dom`                                   |
| Router plugins declare `"router"` capability    | Required for `ctx.router`                                |
| `ctx.dom.rebind()` is not run on untrusted HTML | Prevents unsafe directive activation                     |
| Diagnostics are internal-only                   | Error messages/stacks may contain sensitive data         |
| Host runtime dispatches `onUnmount`             | Required for automatic instance cleanup                  |

---

# **13. Chapter Summary**

A production integration of `plugins.js` should be treated as a small lifecycle platform:

* register global plugins during boot,
* dispatch hooks from your component runtime,
* apply scoped plugins with `withPlugins()`,
* schedule expensive work cooperatively,
* sample diagnostics internally,
* and unregister plugins when you need true teardown.

The module is intentionally simple, but the combination of **scopes**, **capabilities**, **disposers**, **scheduler**, and **diagnostics** is enough to support robust plugin architectures without adding dependencies.

---

Reply: **“Begin Chapter 17”** to continue.
