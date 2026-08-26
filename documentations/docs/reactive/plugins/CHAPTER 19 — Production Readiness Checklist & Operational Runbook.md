# **RawNode Reactive — `resources/assets/js/reactive/component/plugins.js` Documentation**

## **CHAPTER 19 — Production Readiness Checklist & Operational Runbook**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter turns everything from the previous chapters into a practical **production operations guide**.

`plugins.js` is small, but it controls important application behavior:

* lifecycle extension
* DOM directive registration
* router bridges
* scheduled work
* diagnostics
* cleanup
* SSR/hydration taps
* compatibility shims

That makes it part of your app’s **runtime control plane**.

A production-ready integration should answer these questions clearly:

* Which plugins are installed?
* Which plugins are enabled?
* Which plugins are allowed to touch DOM or router APIs?
* What happens if a plugin throws?
* How do we inspect failures?
* How do we disable a problematic plugin?
* How do we safely tear down plugins?
* How do we prevent leaks from scheduled work and lifecycle side effects?

This chapter gives you the checklist and runbook.

---

# **2. Production Readiness Checklist**

Use this before shipping any plugin-enabled RawNode Reactive app.

---

## **2.1 Plugin identity**

Every production plugin should have a stable, namespaced `name`.

### Recommended

```js
const Plugin = {
  name: "analytics.pageView",
};
```

```js
const Plugin = {
  name: "dom.hotkey",
};
```

```js
const Plugin = {
  name: "router.prefetch",
};
```

### Avoid

```js
const Plugin = {
  name: "plugin",
};
```

```js
const Plugin = {
  name: "test",
};
```

```js
const Plugin = {
  name: "logger",
};
```

Generic names collide easily across bundles, teams, and CMS environments.

> Tip
> Treat `plugin.name` as a public API. It affects `register()`, `unregister()`, `enable()`, `disable()`, diagnostics, and hook ordering.

---

## **2.2 Plugin capabilities**

Every plugin should declare only the capabilities it needs.

### DOM plugin

```js
const DomPlugin = {
  name: "dom.focus",
  capabilities: ["dom"],

  setup(ctx) {
    return ctx.dom.registerDirective("focus", () => ({
      mount(el) {
        el.focus();
      },
    }));
  },
};
```

### Router plugin

```js
const RouterPlugin = {
  name: "router.warmup",
  capabilities: ["router"],

  onMount(inst, ctx) {
    ctx.router.preload("/dashboard");
  },
};
```

### SSR plugin

```js
const SsrPlugin = {
  name: "ssr.collect",
  capabilities: ["ssr"],

  onSSRRender(inst, html, ctx) {
    ctx.log("SSR render completed", html.length);
  },
};
```

## **Checklist**

| Check                                                        | Required |
| ------------------------------------------------------------ | -------: |
| DOM plugins declare `"dom"`                                  |        ✅ |
| Router plugins declare `"router"`                            |        ✅ |
| SSR-intent plugins declare `"ssr"`                           |        ✅ |
| Plugins do not assume `ctx.dom` exists without capability    |        ✅ |
| Plugins do not assume `ctx.router` exists without capability |        ✅ |

---

# **3. Boot-Time Checklist**

A production boot flow should configure scheduling first, then register plugins, then apply feature flags.

```js
import {
  configurePluginScheduler,
  register,
  enable,
  disable,
  getInstalledPlugins,
  getPluginDiagnostics,
} from "./component/plugins.js";

import {
  LoggerPlugin,
  TimeSlicePlugin,
  DirectivePlugin,
  PresencePlugin,
} from "./component/plugins.js";

export function bootComponentPlugins(config = {}) {
  const {
    dev = false,
    presence = false,
    schedulerMode = dev ? "raf" : "microtask",
    schedulerSliceMs = dev ? 8 : 7,
  } = config;

  configurePluginScheduler({
    mode: schedulerMode,
    sliceMs: schedulerSliceMs,
  });

  register(LoggerPlugin);
  register(TimeSlicePlugin);
  register(DirectivePlugin);

  if (presence) {
    register(PresencePlugin);
  }

  if (dev) {
    enable("logger");
  } else {
    disable("logger");
  }

  return {
    installed: getInstalledPlugins(),
    diagnostics: getPluginDiagnostics(),
  };
}
```

---

## **3.1 Recommended boot order**

| Step | Action                              | Why                                                        |
| ---- | ----------------------------------- | ---------------------------------------------------------- |
| 1    | Configure scheduler                 | Ensures scheduled plugin work uses the desired global mode |
| 2    | Register global plugins             | Runs `setup()` once per plugin                             |
| 3    | Apply feature flags                 | `enable()` / `disable()` controls participation            |
| 4    | Start app/component runtime         | Hooks can now dispatch safely                              |
| 5    | Start internal diagnostics sampling | Makes errors and perf visible                              |

---

# **4. Runtime Health Checks**

Use the public introspection APIs as your health surface:

* `getInstalledPlugins()`
* `getPluginDiagnostics()`

---

## **4.1 Installed plugin health check**

```js
import { getInstalledPlugins } from "./component/plugins.js";

export function getPluginInventory() {
  return getInstalledPlugins().map((plugin) => ({
    name: plugin.name,
    enabled: plugin.enabled,
    priority: plugin.priority,
    capabilities: plugin.capabilities,
  }));
}
```

### Example output shape

```js
[
  {
    name: "dom.hotkey",
    enabled: true,
    priority: 0,
    capabilities: ["dom"],
  },
  {
    name: "logger",
    enabled: false,
    priority: 0,
    capabilities: [],
  },
];
```

---

## **4.2 Diagnostics health check**

```js
import { getPluginDiagnostics } from "./component/plugins.js";

export function getPluginHealthSnapshot() {
  const diagnostics = getPluginDiagnostics();

  return {
    scheduler: diagnostics.scheduler,
    pluginCount: diagnostics.plugins.length,
    errorCount: diagnostics.errors.length,
    recentErrors: diagnostics.errors.slice(-10),
    slowestHooks: diagnostics.plugins
      .flatMap((plugin) => {
        return Object.keys(plugin.maxMs || {}).map((hook) => ({
          plugin: plugin.name,
          hook,
          calls: plugin.calls[hook] || 0,
          totalMs: plugin.timeMs[hook] || 0,
          maxMs: plugin.maxMs[hook] || 0,
          enabled: plugin.enabled,
        }));
      })
      .sort((a, b) => b.maxMs - a.maxMs)
      .slice(0, 10),
  };
}
```

---

## **4.3 Browser console health command**

For debugging in an existing page:

```js
const CP = globalThis.RawNodeReactive?.ComponentPlugins;

console.table(CP.getInstalledPlugins());

const diag = CP.getPluginDiagnostics();

console.log("Scheduler:", diag.scheduler);
console.table(diag.plugins);
console.table(diag.errors.slice(-10));
```

> Note
> `RawNodeReactive.ComponentPlugins` is non-enumerable, so it may not appear in `Object.keys(RawNodeReactive)`.

---

# **5. Incident Runbook: A Plugin Is Breaking the App**

When a plugin causes unexpected behavior, follow this sequence.

---

## **5.1 Step 1 — Inspect errors**

```js
const diag = RawNodeReactive.ComponentPlugins.getPluginDiagnostics();

console.table(
  diag.errors.slice(-20).map((e) => ({
    time: new Date(e.ts).toISOString(),
    plugin: e.name,
    hook: e.hook,
    message: e.message,
  }))
);
```

Look for:

* repeated errors from the same plugin
* `hook: "schedule"` errors
* DOM-related errors
* router-related errors
* unexpected `"unknown"` plugin names

---

## **5.2 Step 2 — Check whether the plugin is enabled**

```js
const installed = RawNodeReactive.ComponentPlugins.getInstalledPlugins();

console.table(
  installed.map((p) => ({
    name: p.name,
    enabled: p.enabled,
    priority: p.priority,
    caps: p.capabilities.join(","),
  }))
);
```

If the plugin is disabled but effects continue, remember:

> `disable()` stops future hook participation. It does not run `setup()` cleanup.

---

## **5.3 Step 3 — Temporarily disable the suspect plugin**

```js
RawNodeReactive.ComponentPlugins.disable("dom.hotkey");
```

Then reproduce the issue.

If the issue disappears, the plugin is a likely cause.

If the plugin created setup-level resources, disabling may not remove those resources. In that case, unregister it:

```js
RawNodeReactive.ComponentPlugins.unregister("dom.hotkey");
```

---

## **5.4 Step 4 — Check diagnostics again**

```js
console.log(
  RawNodeReactive.ComponentPlugins.getPluginDiagnostics()
);
```

Verify:

* no new errors from the disabled/unregistered plugin
* hook counts stop increasing
* scheduled task errors stop appearing

---

# **6. Incident Runbook: Plugin Work Is Causing Jank**

If UI feels sluggish after enabling plugins, investigate scheduler and hook timings.

---

## **6.1 Step 1 — Inspect slow hooks**

```js
const diag = RawNodeReactive.ComponentPlugins.getPluginDiagnostics();

const slow = [];

for (const plugin of diag.plugins) {
  for (const hook of Object.keys(plugin.maxMs || {})) {
    slow.push({
      plugin: plugin.name,
      hook,
      calls: plugin.calls[hook] || 0,
      totalMs: plugin.timeMs[hook] || 0,
      maxMs: plugin.maxMs[hook] || 0,
    });
  }
}

slow.sort((a, b) => b.maxMs - a.maxMs);

console.table(slow.slice(0, 10));
```

---

## **6.2 Step 2 — Switch scheduler mode**

For UI-heavy sessions:

```js
RawNodeReactive.ComponentPlugins.configurePluginScheduler({
  mode: "raf",
  sliceMs: 6,
});
```

For low-priority background sessions:

```js
RawNodeReactive.ComponentPlugins.configurePluginScheduler({
  mode: "idle",
  sliceMs: 12,
});
```

For low-overhead default behavior:

```js
RawNodeReactive.ComponentPlugins.configurePluginScheduler({
  mode: "microtask",
  sliceMs: 7,
});
```

---

## **6.3 Step 3 — Move heavy plugin work behind `ctx.schedule()`**

Avoid this:

```js
const HeavyPlugin = {
  name: "app.heavy",

  onMount(inst) {
    for (const item of inst.items || []) {
      expensiveWork(item);
    }
  },
};
```

Prefer this:

```js
const ChunkedPlugin = {
  name: "app.chunked",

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
          tag: "app.chunked:step",
        });
      }
    }

    ctx.schedule(step, {
      priority: "low",
      tag: "app.chunked:start",
    });

    return () => {
      alive = false;
    };
  },
};

function expensiveWork(item) {
  // Application-specific unit of work.
}
```

---

# **7. Incident Runbook: Cleanup Is Not Happening**

Cleanup failures usually come from one of three causes:

1. The hook did not return a disposer.
2. The host did not dispatch `onUnmount`.
3. The plugin put teardown-sensitive work in `setup()` but only called `disable()`.

---

## **7.1 Check hook-returned cleanup**

Good:

```js
const ListenerPlugin = {
  name: "app.listener",

  onMount(inst, ctx) {
    const handler = () => ctx.log("event", inst);

    window.addEventListener("resize", handler);

    return () => {
      window.removeEventListener("resize", handler);
    };
  },
};
```

Bad:

```js
const ListenerPlugin = {
  name: "app.listener",

  onMount(inst, ctx) {
    const handler = () => ctx.log("event", inst);

    window.addEventListener("resize", handler);

    // Missing disposer.
  },
};
```

---

## **7.2 Verify host dispatches `onUnmount`**

The runtime only runs per-instance disposers when `onUnmount` is dispatched.

```js
import { _callPlugins } from "./component/plugins.js";

export function unmountComponent(inst) {
  _callPlugins("onUnmount", inst);
}
```

If your host removes DOM without dispatching `onUnmount`, plugin cleanups will not run.

---

## **7.3 Use `unregister()` for setup teardown**

If a plugin returns setup cleanup:

```js
const GlobalPlugin = {
  name: "app.global",

  setup(ctx) {
    const handler = () => ctx.log("global event");

    window.addEventListener("online", handler);

    return () => {
      window.removeEventListener("online", handler);
    };
  },
};
```

Then teardown requires:

```js
unregister("app.global");
```

Not:

```js
disable("app.global");
```

---

# **8. Incident Runbook: DOM Directives Are Not Applying**

DOM plugins rely on three conditions:

1. plugin declares `"dom"` capability
2. directive is registered
3. DOM subtree is compiled/rebound

---

## **8.1 Confirm capability**

```js
const Plugin = {
  name: "dom.example",
  capabilities: ["dom"],

  setup(ctx) {
    if (!ctx.dom) {
      throw new Error("dom capability missing");
    }
  },
};
```

---

## **8.2 Confirm directive registration**

```js
const ExampleDirectivePlugin = {
  name: "dom.example",
  capabilities: ["dom"],

  setup(ctx) {
    const dispose = ctx.dom.registerDirective("example", () => ({
      mount(el, value) {
        el.textContent = String(value || "example");
      },
    }));

    return dispose;
  },
};
```

---

## **8.3 Rebind after dynamic insertion**

```js
const RebindPlugin = {
  name: "dom.rebindAfterUpdate",
  capabilities: ["dom"],

  afterUpdate(inst, ctx) {
    if (inst.root) {
      ctx.dom.rebind(inst.root, inst.ctx || {});
    }
  },
};
```

---

## **8.4 Avoid rebinding unsafe markup**

Do not do this with untrusted HTML:

```js
root.innerHTML = userProvidedHtml;
ctx.dom.rebind(root, ctx);
```

If user-provided HTML contains directive-like attributes, rebinding may activate behavior you did not intend.

---

# **9. Incident Runbook: Router Plugins Navigate Unexpectedly**

Router-capable plugins can call:

* `ctx.router.navigate(href, opts)`
* `ctx.router.preload(href)`

A safe plugin should validate paths before navigation.

---

## **9.1 Safe route validation helper**

```js
function isInternalPath(href) {
  return (
    typeof href === "string" &&
    href.startsWith("/") &&
    !href.startsWith("//") &&
    !href.includes("\n") &&
    !href.includes("\r")
  );
}
```

---

## **9.2 Safe router plugin**

```js
const SafeRouterPlugin = {
  name: "router.safeWarmup",
  capabilities: ["router"],

  onMount(inst, ctx) {
    const routes = inst.preloadRoutes || [];

    for (const href of routes) {
      if (!isInternalPath(href)) {
        ctx.error(new Error("Rejected unsafe preload route"), {
          hook: "onMount",
          href,
        });
        continue;
      }

      ctx.schedule(
        () => ctx.router.preload(href),
        {
          priority: "low",
          tag: `router.safeWarmup:${href}`,
        }
      );
    }
  },
};
```

---

# **10. Operational Policies**

## **10.1 Plugin approval policy**

Before a plugin is accepted into production, require:

| Review item                                       | Required |
| ------------------------------------------------- | -------: |
| Stable namespaced `name`                          |        ✅ |
| Minimal `capabilities`                            |        ✅ |
| No unbounded sync loops inside hooks              |        ✅ |
| Heavy work uses `ctx.schedule()`                  |        ✅ |
| Scheduled tasks include `tag`                     |        ✅ |
| Per-instance resources return disposers           |        ✅ |
| Setup resources return setup disposer             |        ✅ |
| DOM rebinding avoids untrusted HTML               |        ✅ |
| Router paths are validated                        |        ✅ |
| Diagnostics do not expose sensitive data publicly |        ✅ |

---

## **10.2 Runtime monitoring policy**

At minimum, monitor:

* error count growth
* repeated errors from the same plugin
* high `maxMs` hook timings
* unexpected disabled/enabled states
* scheduler mode and slice budget

Example:

```js
import { getPluginDiagnostics } from "./component/plugins.js";

export function summarizePluginRuntime() {
  const diag = getPluginDiagnostics();

  return {
    scheduler: diag.scheduler,
    errorCount: diag.errors.length,
    plugins: diag.plugins.map((plugin) => ({
      name: plugin.name,
      enabled: plugin.enabled,
      priority: plugin.priority,
      hooks: Object.keys(plugin.calls || {}),
    })),
  };
}
```

---

## **10.3 Emergency disable list**

Keep a list of plugin names that can be disabled safely.

```js
const EMERGENCY_DISABLE = [
  "analytics.pageView",
  "router.prefetch",
  "dom.hotkey",
];

export function emergencyDisablePlugins() {
  const CP = globalThis.RawNodeReactive?.ComponentPlugins;

  for (const name of EMERGENCY_DISABLE) {
    CP?.disable?.(name);
  }
}
```

For plugins with setup-level side effects, the emergency action may need to be `unregister()` instead.

```js
export function emergencyUnregisterPlugins() {
  const CP = globalThis.RawNodeReactive?.ComponentPlugins;

  for (const name of EMERGENCY_DISABLE) {
    CP?.unregister?.(name);
  }
}
```

---

# **11. Production “Golden Path” Template**

This is a compact production template you can adapt.

```js
import {
  configurePluginScheduler,
  register,
  disable,
  enable,
  unregister,
  getPluginDiagnostics,
  _callPlugins,
} from "./component/plugins.js";

export function createPluginRuntime({
  dev = false,
  plugins = [],
  disabled = [],
  scheduler = {},
} = {}) {
  configurePluginScheduler({
    mode: scheduler.mode || (dev ? "raf" : "microtask"),
    sliceMs: scheduler.sliceMs || (dev ? 8 : 7),
  });

  for (const plugin of plugins) {
    register(plugin);
  }

  for (const name of disabled) {
    disable(name);
  }

  if (dev) {
    enable("logger");
  }

  return {
    call(hook, inst, ...args) {
      return _callPlugins(hook, inst, ...args);
    },

    diagnostics() {
      return getPluginDiagnostics();
    },

    shutdown() {
      for (const plugin of plugins) {
        if (plugin && plugin.name) {
          unregister(plugin.name);
        }
      }
    },
  };
}
```

Usage:

```js
const runtime = createPluginRuntime({
  dev: true,
  plugins: [
    MyDomPlugin,
    MyRouterPlugin,
    MyAnalyticsPlugin,
  ],
  disabled: ["analytics.pageView"],
});

const inst = { id: "profile" };

runtime.call("onCreate", inst);
runtime.call("onMount", inst);
runtime.call("beforeUpdate", inst, { ready: true });
runtime.call("afterUpdate", inst, { ready: true });
runtime.call("onUnmount", inst);

console.log(runtime.diagnostics());

runtime.shutdown();
```

---

# **12. Chapter Summary**

A production-ready `plugins.js` integration should treat the plugin runtime as an operational subsystem:

* boot it deliberately
* register plugins explicitly
* declare capabilities narrowly
* dispatch lifecycle hooks consistently
* preserve cleanup paths
* monitor diagnostics
* disable or unregister faulty plugins quickly
* validate DOM and router surfaces carefully
* never expose raw diagnostics publicly

The module gives you the primitives. A strong production integration turns those primitives into a safe, observable plugin platform.

---

Reply: **“Begin Chapter 20”** to continue.
