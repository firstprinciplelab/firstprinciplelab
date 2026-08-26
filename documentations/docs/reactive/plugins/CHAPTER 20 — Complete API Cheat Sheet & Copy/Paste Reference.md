# **RawNode Reactive — `resources/assets/js/reactive/component/plugins.js` Documentation**

## **CHAPTER 20 — Complete API Cheat Sheet & Copy/Paste Reference**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter is the **fast reference** for `plugins.js`.

It condenses the full runtime into a practical cheat sheet you can keep beside your editor while building or reviewing plugins.

It includes:

* all public exports
* plugin object shape
* hook signatures
* scheduler options
* capability matrix
* diagnostics shapes
* cleanup rules
* common copy/paste snippets
* production-safe defaults

This chapter does not introduce new APIs. It summarizes only behavior supported by the provided `plugins.js` source.

---

# **2. Public Export Table**

| Export                           |     Type | Purpose                                                                                  |       Stable? |
| -------------------------------- | -------: | ---------------------------------------------------------------------------------------- | ------------: |
| `register(plugin)`               | Function | Register or overwrite a named plugin globally. Runs `setup()` once for new plugin metas. |             ✅ |
| `unregister(name)`               | Function | Remove a registered plugin and run its `setup()` disposer if present.                    |             ✅ |
| `enable(name)`                   | Function | Enable a registered plugin and ensure setup has run.                                     |             ✅ |
| `disable(name)`                  | Function | Disable a registered plugin without running teardown.                                    |             ✅ |
| `use(pluginOrArray)`             | Function | Add plugin(s) to the current scope. Returns a disposer.                                  |             ✅ |
| `withPlugins(plugins, renderFn)` | Function | Push temporary scope, use plugins, run function, pop scope.                              |             ✅ |
| `configurePluginScheduler(opts)` | Function | Configure scheduler mode and time slice.                                                 |             ✅ |
| `getInstalledPlugins()`          | Function | Return frozen registry snapshot.                                                         |             ✅ |
| `getPluginDiagnostics()`         | Function | Return scheduler state, plugin perf counters, and recent errors.                         |             ✅ |
| `useComponentPlugin(plugin)`     | Function | Deprecated legacy wrapper around `use()`.                                                | ⚠️ Deprecated |
| `_callPlugins(name, ...args)`    | Function | Deprecated legacy hook dispatcher.                                                       | ⚠️ Deprecated |
| `LoggerPlugin`                   |   Object | Example lifecycle logger plugin.                                                         |     ✅ Example |
| `TimeSlicePlugin`                |   Object | Example scheduled-work plugin.                                                           |     ✅ Example |
| `DirectivePlugin`                |   Object | Example DOM directive/binder plugin.                                                     |     ✅ Example |
| `PresencePlugin`                 |   Object | Example online/offline signal plugin.                                                    |     ✅ Example |
| `SSRHeadPlugin`                  |   Object | Example SSR-oriented plugin.                                                             |     ✅ Example |

---

# **3. Plugin Object Shape**

A plugin is a plain object.

```js
const MyPlugin = {
  name: "my.plugin",
  priority: 0,
  capabilities: [],

  setup(ctx) {},

  onCreate(inst, ctx) {},
  onMount(inst, ctx) {},
  beforeUpdate(inst, ctx) {},
  afterUpdate(inst, ctx) {},
  onError(inst, ctx, error) {},
  onUnmount(inst, ctx) {},

  onHookScheduled(meta) {},
  onHookStart(meta) {},
  onHookEnd(meta) {},
};
```

## **3.1 Required fields**

| Field  |     Type |                  Required | Meaning                  |
| ------ | -------: | ------------------------: | ------------------------ |
| `name` | `string` | Required for `register()` | Global registry identity |

`register(plugin)` throws if:

* `plugin` is not an object
* `plugin.name` is missing or empty

---

## **3.2 Optional fields**

| Field           |       Type |           Default | Meaning                                   |
| --------------- | ---------: | ----------------: | ----------------------------------------- |
| `priority`      |   `number` |               `0` | Higher priority runs first                |
| `capabilities`  | `string[]` | `null` internally | Enables optional `ctx` surfaces           |
| `setup`         | `Function` |              none | Runs once per plugin meta                 |
| lifecycle hooks | `Function` |              none | Called when host dispatches matching hook |
| devtools taps   | `Function` |              none | Hook instrumentation callbacks            |

---

# **4. Hook Signature Cheat Sheet**

The dispatcher always appends `ctx` as the **last argument**.

## **4.1 Normal lifecycle hooks**

```js
setup(ctx)

onCreate(inst, ctx)

onMount(inst, ctx)

beforeUpdate(inst, ctx)

afterUpdate(inst, ctx)

onUnmount(inst, ctx)

onError(inst, ctx, error)
```

## **4.2 Hooks with host-provided payloads**

If the host calls:

```js
_callPlugins("beforeUpdate", inst, nextProps);
```

The plugin receives:

```js
beforeUpdate(inst, nextProps, ctx) {}
```

If the host calls:

```js
_callPlugins("onSSRRender", app, html);
```

The plugin receives:

```js
onSSRRender(app, html, ctx) {}
```

> Warning
> Do not assume `ctx` is always the second argument. It is always the **last** argument.

---

# **5. Hook Return Values**

| Return value            | Meaning                                                |
| ----------------------- | ------------------------------------------------------ |
| `undefined` / no return | Normal hook completion                                 |
| `false`                 | Veto: stop dispatch and return `false`                 |
| `function`              | Store as an instance disposer, auto-run on `onUnmount` |
| anything else           | Ignored                                                |

## **5.1 Veto example**

```js
const GuardPlugin = {
  name: "app.guard",
  priority: 100,

  beforeUpdate(inst, nextProps, ctx) {
    if (nextProps.locked) {
      ctx.log("Blocked update", inst);
      return false;
    }
  },
};
```

## **5.2 Disposer example**

```js
const ResizePlugin = {
  name: "app.resize",

  onMount(inst, ctx) {
    const onResize = () => ctx.log("resize", inst);

    window.addEventListener("resize", onResize);

    return () => {
      window.removeEventListener("resize", onResize);
    };
  },
};
```

---

# **6. `PluginCtx` Cheat Sheet**

Every hook receives a frozen context object.

```js
ctx = {
  app: null,
  schedule,
  signals,
  dom,
  router,
  store,
  cache,
  ws,
  ssr,
  log,
  error,
}
```

---

## **6.1 Always available**

| Field                    |     Type | Meaning                       |
| ------------------------ | -------: | ----------------------------- |
| `ctx.app`                |   `null` | Reserved app reference slot   |
| `ctx.schedule(fn, opts)` | Function | Queue cooperative plugin work |
| `ctx.signals`            |   Object | Reactive primitive bundle     |
| `ctx.log(...args)`       | Function | Namespaced plugin logger      |
| `ctx.error(err, meta?)`  | Function | Record diagnostic error       |

---

## **6.2 `ctx.signals`**

```js
const {
  signal,
  computed,
  effect,
  memo,
  batch,
  onCleanup,
} = ctx.signals;
```

| Signal API  | Purpose                                 |
| ----------- | --------------------------------------- |
| `signal`    | Create a reactive value                 |
| `computed`  | Create derived reactive value           |
| `effect`    | Run reactive side-effect                |
| `memo`      | Memoized computed helper                |
| `batch`     | Batch reactive writes                   |
| `onCleanup` | Register cleanup inside reactive effect |

---

# **7. Capability Matrix**

| Capability | Enables      | Shape                            |
| ---------- | ------------ | -------------------------------- |
| `"dom"`    | `ctx.dom`    | directive/binder/rebind bridge   |
| `"router"` | `ctx.router` | navigation/preload/router bridge |
| `"store"`  | `ctx.store`  | empty object placeholder         |
| `"cache"`  | `ctx.cache`  | empty object placeholder         |
| `"ws"`     | `ctx.ws`     | empty object placeholder         |
| `"ssr"`    | `ctx.ssr`    | empty object placeholder         |

---

## **7.1 DOM capability**

Declare:

```js
capabilities: ["dom"]
```

Then use:

```js
ctx.dom.registerDirective(name, factory);
ctx.dom.registerBinder(matcher, binder);
ctx.dom.rebind(root, ctxObject);
ctx.dom.hasDirective(name);
```

### DOM example

```js
const FocusPlugin = {
  name: "dom.focus",
  capabilities: ["dom"],

  setup(ctx) {
    return ctx.dom.registerDirective("focus", () => ({
      mount(el) {
        if (typeof el.focus === "function") {
          el.focus();
        }
      },
    }));
  },
};
```

---

## **7.2 Router capability**

Declare:

```js
capabilities: ["router"]
```

Then use:

```js
ctx.router.navigate(href, opts);
ctx.router.preload(href);
ctx.router.createRouter;
```

### Router example

```js
const RouterWarmupPlugin = {
  name: "router.warmup",
  capabilities: ["router"],

  onMount(inst, ctx) {
    const routes = inst.preloadRoutes || [];

    for (const href of routes) {
      ctx.schedule(() => ctx.router.preload(href), {
        priority: "low",
        tag: `router.warmup:${href}`,
      });
    }
  },
};
```

---

# **8. Scheduler API Cheat Sheet**

## **8.1 Configure scheduler**

```js
configurePluginScheduler({
  mode: "microtask",
  sliceMs: 7,
});
```

## **8.2 Options**

| Option    |                             Type |                                Default | Meaning               | Notes                  |
| --------- | -------------------------------: | -------------------------------------: | --------------------- | ---------------------- |
| `mode`    | `"microtask" \| "raf" \| "idle"` | from directive policy or `"microtask"` | Drain strategy        | Invalid values ignored |
| `sliceMs` |                         `number` |           from directive policy or `7` | Time budget per drain | Must be positive       |

---

## **8.3 Schedule work from a plugin**

```js
ctx.schedule(work, {
  priority: "low",
  tag: "my.plugin:work",
});
```

## **8.4 Schedule options**

| Option     |                             Type |                Default | Meaning                | Notes                                |
| ---------- | -------------------------------: | ---------------------: | ---------------------- | ------------------------------------ |
| `priority` |    `"high" \| "normal" \| "low"` |             `"normal"` | Queue bucket           | Effective today                      |
| `tag`      |                         `string` |                 `null` | Diagnostic attribution | Strongly recommended                 |
| `lane`     | `"microtask" \| "raf" \| "idle"` | current scheduler mode | Accepted by signature  | Currently not used to select backend |

> Warning
> Use `configurePluginScheduler({ mode })` to change drain behavior. Do not rely on per-task `lane`.

---

# **9. Registry API Cheat Sheet**

## **9.1 Register**

```js
register({
  name: "my.plugin",
  setup(ctx) {
    ctx.log("setup");
  },
});
```

### Behavior

* requires `plugin.name`
* installs into global registry
* enabled by default
* runs `setup()` once
* overwrites existing plugin object if name already exists
* does not rerun setup on overwrite

---

## **9.2 Unregister**

```js
unregister("my.plugin");
```

### Behavior

* runs setup disposer if present
* removes plugin from registry
* no-ops if missing

---

## **9.3 Enable / disable**

```js
enable("my.plugin");
disable("my.plugin");
```

### Behavior

* `enable()` sets enabled state and ensures setup ran
* `disable()` only flips `enabled = false`
* `disable()` does not run cleanup

---

# **10. Scope API Cheat Sheet**

## **10.1 Use plugin in current scope**

```js
const unuse = use(MyPlugin);

try {
  // work
} finally {
  unuse();
}
```

## **10.2 Temporary scope**

```js
withPlugins([MyPlugin], () => {
  // render or mount subtree
});
```

## **10.3 Scoped-only plugin**

```js
withPlugins([
  {
    priority: 999,

    onMount(inst, ctx) {
      ctx.log("scoped only", inst);
    },
  },
], () => {
  _callPlugins("onMount", {});
});
```

> Tip
> For truly scoped-only behavior, omit `name`. Named plugins may be registered globally by `use()` if they are not already registered.

---

# **11. Diagnostics Cheat Sheet**

## **11.1 Installed plugins**

```js
const installed = getInstalledPlugins();

console.table(installed);
```

Shape:

```js
[
  {
    name: "my.plugin",
    enabled: true,
    priority: 0,
    capabilities: ["dom"],
  },
]
```

---

## **11.2 Runtime diagnostics**

```js
const diag = getPluginDiagnostics();

console.log(diag.scheduler);
console.table(diag.plugins);
console.table(diag.errors);
```

Shape:

```js
{
  scheduler: {
    mode: "microtask",
    sliceMs: 7,
  },

  plugins: [
    {
      name: "my.plugin",
      enabled: true,
      priority: 0,
      calls: {},
      timeMs: {},
      maxMs: {},
    },
  ],

  errors: [],
}
```

---

## **11.3 Error shape**

```js
{
  ts: 1710000000000,
  name: "my.plugin",
  hook: "onMount",
  message: "Something failed",
  stack: "...",
  meta: {}
}
```

---

## **11.4 Perf counter shape**

```js
{
  calls: {
    onMount: 10,
  },

  timeMs: {
    onMount: 3.25,
  },

  maxMs: {
    onMount: 1.12,
  },
}
```

---

# **12. Copy/Paste Plugin Templates**

## **12.1 Minimal plugin**

```js
export const MyPlugin = {
  name: "my.plugin",

  setup(ctx) {
    ctx.log("setup");
  },
};
```

---

## **12.2 Lifecycle plugin**

```js
export const LifecyclePlugin = {
  name: "app.lifecycle",

  onCreate(inst, ctx) {
    ctx.log("created", inst);
  },

  onMount(inst, ctx) {
    ctx.log("mounted", inst);
  },

  beforeUpdate(inst, nextProps, ctx) {
    ctx.log("before update", nextProps);
  },

  afterUpdate(inst, nextProps, ctx) {
    ctx.log("after update", nextProps);
  },

  onUnmount(inst, ctx) {
    ctx.log("unmounted", inst);
  },
};
```

---

## **12.3 Plugin with setup cleanup**

```js
export const OnlinePlugin = {
  name: "app.online",

  setup(ctx) {
    const onOnline = () => ctx.log("online");
    const onOffline = () => ctx.log("offline");

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  },
};
```

---

## **12.4 Plugin with instance cleanup**

```js
export const InstanceListenerPlugin = {
  name: "app.instanceListener",

  onMount(inst, ctx) {
    const el = inst.root;

    if (!el || !el.addEventListener) return;

    const onClick = () => ctx.log("clicked", inst);

    el.addEventListener("click", onClick);

    return () => {
      el.removeEventListener("click", onClick);
    };
  },
};
```

---

## **12.5 DOM directive plugin**

```js
export const HotkeyPlugin = {
  name: "dom.hotkey",
  capabilities: ["dom"],

  setup(ctx) {
    return ctx.dom.registerDirective("hotkey", () => ({
      mount(el, value) {
        const key = String(value || "Enter");

        const onKeydown = (event) => {
          if (event.key === key) {
            el.click();
          }
        };

        el.addEventListener("keydown", onKeydown);

        return () => {
          el.removeEventListener("keydown", onKeydown);
        };
      },
    }));
  },
};
```

---

## **12.6 Router prefetch plugin**

```js
export const PrefetchPlugin = {
  name: "router.prefetch",
  capabilities: ["router"],

  onMount(inst, ctx) {
    const routes = inst.preloadRoutes || [];

    for (const href of routes) {
      if (!isInternalPath(href)) continue;

      ctx.schedule(() => ctx.router.preload(href), {
        priority: "low",
        tag: `router.prefetch:${href}`,
      });
    }
  },
};

function isInternalPath(href) {
  return typeof href === "string" && href.startsWith("/") && !href.startsWith("//");
}
```

---

## **12.7 Error-aware plugin**

```js
export const ErrorAwarePlugin = {
  name: "app.errorAware",

  onMount(inst) {
    riskyOperation(inst);
  },

  onError(inst, ctx, error) {
    ctx.error(error, {
      hook: "onError",
      inst,
    });
  },
};

function riskyOperation() {
  throw new Error("Example failure");
}
```

---

## **12.8 Scheduled chunk plugin**

```js
export const ChunkPlugin = {
  name: "app.chunk",

  onMount(inst, ctx) {
    const items = inst.items || [];
    let index = 0;
    let alive = true;

    function step() {
      if (!alive) return;

      const end = Math.min(index + 100, items.length);

      for (; index < end; index++) {
        processItem(items[index]);
      }

      if (index < items.length) {
        ctx.schedule(step, {
          priority: "low",
          tag: "app.chunk:step",
        });
      }
    }

    ctx.schedule(step, {
      priority: "low",
      tag: "app.chunk:start",
    });

    return () => {
      alive = false;
    };
  },
};

function processItem(item) {
  // Application-specific work.
}
```

---

# **13. Host Runtime Template**

A minimal host can bridge lifecycle events like this:

```js
import { _callPlugins } from "./component/plugins.js";

export function createHostInstance(definition, props = {}) {
  const inst = {
    definition,
    props,
    root: null,
    mounted: false,
  };

  const ok = _callPlugins("onCreate", inst);

  if (ok === false) {
    return null;
  }

  return inst;
}

export function mountHostInstance(inst, root) {
  if (!inst) return false;

  inst.root = root;

  const ok = _callPlugins("onMount", inst);

  if (ok === false) {
    return false;
  }

  inst.mounted = true;

  return true;
}

export function updateHostInstance(inst, nextProps) {
  if (!inst || !inst.mounted) return false;

  const ok = _callPlugins("beforeUpdate", inst, nextProps);

  if (ok === false) {
    return false;
  }

  inst.props = nextProps;

  _callPlugins("afterUpdate", inst, nextProps);

  return true;
}

export function unmountHostInstance(inst) {
  if (!inst) return;

  _callPlugins("onUnmount", inst);

  inst.mounted = false;
  inst.root = null;
}
```

---

# **14. Global Debug Snippets**

## **14.1 Inspect runtime from browser console**

```js
const CP = globalThis.RawNodeReactive?.ComponentPlugins;

console.table(CP.getInstalledPlugins());

const diag = CP.getPluginDiagnostics();

console.log("Scheduler:", diag.scheduler);
console.table(diag.plugins);
console.table(diag.errors.slice(-10));
```

---

## **14.2 Disable a plugin**

```js
RawNodeReactive.ComponentPlugins.disable("my.plugin");
```

---

## **14.3 Re-enable a plugin**

```js
RawNodeReactive.ComponentPlugins.enable("my.plugin");
```

---

## **14.4 Full teardown of a plugin**

```js
RawNodeReactive.ComponentPlugins.unregister("my.plugin");
```

---

# **15. Common Mistakes Cheat Sheet**

| Mistake                                     | Fix                                                 |
| ------------------------------------------- | --------------------------------------------------- |
| Missing `plugin.name` in `register()`       | Add a stable namespaced name                        |
| Expecting `disable()` to run cleanup        | Use `unregister()` for setup teardown               |
| Forgetting `onUnmount` dispatch             | Ensure host calls `_callPlugins("onUnmount", inst)` |
| Assuming `ctx.dom` always exists            | Declare `capabilities: ["dom"]`                     |
| Assuming `ctx.router` always exists         | Declare `capabilities: ["router"]`                  |
| Putting `ctx` before payload args           | Put `ctx` last                                      |
| Doing heavy sync work in hooks              | Use `ctx.schedule()`                                |
| Omitting scheduled task `tag`               | Add meaningful `tag`                                |
| Relying on per-task `lane`                  | Configure global scheduler `mode`                   |
| Rebinding untrusted markup                  | Sanitize or avoid rebinding user HTML               |
| Expecting scoped named plugin to stay local | Use anonymous plugins for true ephemeral scope      |

---

# **16. Final Operational Defaults**

For most applications, start with:

```js
configurePluginScheduler({
  mode: "microtask",
  sliceMs: 7,
});
```

For UI-heavy apps:

```js
configurePluginScheduler({
  mode: "raf",
  sliceMs: 6,
});
```

For background-heavy apps:

```js
configurePluginScheduler({
  mode: "idle",
  sliceMs: 12,
});
```

For plugin style:

```js
const Plugin = {
  name: "namespace.feature",
  priority: 0,
  capabilities: [],

  setup(ctx) {
    return () => {
      // setup cleanup
    };
  },

  onMount(inst, ctx) {
    return () => {
      // instance cleanup
    };
  },
};
```

---

# **17. Chapter Summary**

This chapter is the compact operating reference for `plugins.js`.

Keep these rules close:

* `register()` installs globally.
* `use()` adds to the current scope.
* `withPlugins()` creates temporary additive scope.
* `ctx` is always last.
* `priority` controls hook ordering.
* `return false` vetoes dispatch.
* returning a function from a hook creates instance cleanup.
* returning a function from `setup()` creates unregister cleanup.
* capabilities control optional `ctx` surfaces.
* `ctx.schedule()` is for cooperative work.
* diagnostics are your main runtime observability tool.

---

Reply: **“Begin Chapter 21”** to continue.
