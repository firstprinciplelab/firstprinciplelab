# **RawNode Reactive — `resources/assets/js/reactive/component/plugins.js` Documentation**

## **CHAPTER 17 — Testing Strategy & Validation Harness**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

A plugin runtime should be tested differently from a normal utility module.

You are not only testing function return values. You are testing a small lifecycle system:

* global registration
* scoped plugin activation
* hook ordering
* veto behavior
* setup lifecycle
* cleanup behavior
* scheduler behavior
* diagnostics behavior
* capability-gated context shape

This chapter provides a practical, code-first testing strategy for `plugins.js`.

The examples use only confirmed public exports from the module:

```js
import {
  register,
  unregister,
  enable,
  disable,
  use,
  withPlugins,
  configurePluginScheduler,
  getInstalledPlugins,
  getPluginDiagnostics,
  _callPlugins,
} from "./component/plugins.js";
```

> Note
> `_callPlugins()` is marked deprecated in the module, but it remains exported and is the practical legacy shim for host-side hook dispatch. A real component runtime may call the internal dispatcher through its own integration layer.

---

# **2. What You Should Test**

A production plugin integration should validate the following behaviors:

| Area           | What to verify                                                                 |
| -------------- | ------------------------------------------------------------------------------ |
| Registration   | Plugins require names, install globally, and appear in `getInstalledPlugins()` |
| Setup          | `setup(ctx)` runs once per plugin meta                                         |
| Enable/disable | Disabled plugins do not participate in future dispatch                         |
| Unregister     | `setup()` disposer runs when plugin is removed                                 |
| Hook ordering  | Higher `priority` runs first; names break ties                                 |
| Veto           | Returning `false` stops dispatch                                               |
| Cleanup        | Hook-returned disposers run on `onUnmount`                                     |
| Scopes         | `withPlugins()` adds temporary extras and always pops                          |
| Capabilities   | `ctx.dom` / `ctx.router` only exist when declared                              |
| Scheduler      | Scheduled tasks run, errors are captured, priorities are respected             |
| Diagnostics    | Errors and timing counters are visible through `getPluginDiagnostics()`        |

---

# **3. Minimal Test Harness**

You can test this module with any test runner, but a tiny assertion harness is enough to demonstrate the expected behavior.

```js
function assert(condition, message) {
  if (!condition) {
    throw new Error(message || "Assertion failed");
  }
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(
      `${message || "Expected equality"}: expected ${expected}, got ${actual}`
    );
  }
}

function assertIncludes(array, value, message) {
  if (!array.includes(value)) {
    throw new Error(
      `${message || "Expected array to include value"}: missing ${value}`
    );
  }
}

function delay(ms = 0) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
```

---

# **4. Test: Registration and Installed Snapshot**

## **Scenario**

A named plugin should register globally, appear in `getInstalledPlugins()`, and be enabled by default.

```js
import {
  register,
  unregister,
  getInstalledPlugins,
} from "./component/plugins.js";

const TestPlugin = {
  name: "test.register",
};

unregister("test.register");
register(TestPlugin);

const installed = getInstalledPlugins();
const hit = installed.find((p) => p.name === "test.register");

assert(hit, "Registered plugin should appear in installed snapshot");
assertEqual(hit.enabled, true, "Registered plugin should be enabled by default");
assertEqual(hit.priority, 0, "Default priority should be 0");

unregister("test.register");
```

## **What this confirms**

* `register(plugin)` installs named plugins globally.
* Installed plugin snapshots include `name`, `enabled`, `priority`, and `capabilities`.
* Default priority is `0` when no numeric `priority` is provided.

---

# **5. Test: `setup()` Runs Once**

## **Scenario**

`setup(ctx)` should run once when the plugin is registered. Re-registering the same plugin name overwrites the plugin definition but does not automatically re-run setup.

```js
import {
  register,
  unregister,
} from "./component/plugins.js";

let setupCount = 0;

const PluginV1 = {
  name: "test.setupOnce",
  setup() {
    setupCount += 1;
  },
};

const PluginV2 = {
  name: "test.setupOnce",
  setup() {
    setupCount += 100;
  },
};

unregister("test.setupOnce");

register(PluginV1);
register(PluginV2);

assertEqual(setupCount, 1, "Re-registering should not re-run setup");

unregister("test.setupOnce");
register(PluginV2);

assertEqual(setupCount, 101, "Unregister + register should allow fresh setup");

unregister("test.setupOnce");
```

## **What this confirms**

* Setup is guarded by `setupRan`.
* Overwriting a registered plugin does not reset setup state.
* `unregister()` is the correct reset path.

---

# **6. Test: Setup Disposer Runs on `unregister()`**

## **Scenario**

If `setup()` returns a function, that function should run when the plugin is unregistered.

```js
import {
  register,
  unregister,
} from "./component/plugins.js";

let disposed = false;

const SetupDisposerPlugin = {
  name: "test.setupDisposer",

  setup() {
    return () => {
      disposed = true;
    };
  },
};

unregister("test.setupDisposer");
register(SetupDisposerPlugin);

assertEqual(disposed, false, "Setup disposer should not run immediately");

unregister("test.setupDisposer");

assertEqual(disposed, true, "Setup disposer should run on unregister");
```

## **Best practice confirmed**

Use setup-returned disposers for app-level resources:

* global event listeners
* app-wide subscriptions
* directive registrations
* instrumentation sinks

---

# **7. Test: Enable and Disable**

## **Scenario**

A disabled plugin should remain installed but should not receive dispatched hooks.

```js
import {
  register,
  unregister,
  enable,
  disable,
  _callPlugins,
  getInstalledPlugins,
} from "./component/plugins.js";

let calls = 0;

const TogglePlugin = {
  name: "test.toggle",

  onMount() {
    calls += 1;
  },
};

unregister("test.toggle");
register(TogglePlugin);

_callPlugins("onMount", { id: 1 });
assertEqual(calls, 1, "Enabled plugin should receive hook");

disable("test.toggle");

const disabledSnapshot = getInstalledPlugins().find((p) => p.name === "test.toggle");
assertEqual(disabledSnapshot.enabled, false, "Plugin should remain installed but disabled");

_callPlugins("onMount", { id: 2 });
assertEqual(calls, 1, "Disabled plugin should not receive hook");

enable("test.toggle");

_callPlugins("onMount", { id: 3 });
assertEqual(calls, 2, "Re-enabled plugin should receive hook again");

unregister("test.toggle");
```

## **What this confirms**

* `disable()` is not teardown.
* `enable()` reactivates the plugin.
* The registry snapshot reflects the enabled state.

---

# **8. Test: Hook Ordering by Priority**

## **Scenario**

Plugins with higher priority should run first. If priorities tie, names sort alphabetically.

```js
import {
  register,
  unregister,
  _callPlugins,
} from "./component/plugins.js";

const order = [];

const LowPlugin = {
  name: "test.order.low",
  priority: 0,
  onMount() {
    order.push("low");
  },
};

const HighPlugin = {
  name: "test.order.high",
  priority: 100,
  onMount() {
    order.push("high");
  },
};

unregister("test.order.low");
unregister("test.order.high");

register(LowPlugin);
register(HighPlugin);

_callPlugins("onMount", {});

assertEqual(order[0], "high", "Higher priority plugin should run first");
assertEqual(order[1], "low", "Lower priority plugin should run second");

unregister("test.order.low");
unregister("test.order.high");
```

## **Tie-breaker test**

```js
import {
  register,
  unregister,
  _callPlugins,
} from "./component/plugins.js";

const order = [];

const BPlugin = {
  name: "test.tie.b",
  priority: 10,
  onMount() {
    order.push("b");
  },
};

const APlugin = {
  name: "test.tie.a",
  priority: 10,
  onMount() {
    order.push("a");
  },
};

unregister("test.tie.a");
unregister("test.tie.b");

register(BPlugin);
register(APlugin);

_callPlugins("onMount", {});

assertEqual(order[0], "a", "Same-priority plugins should sort by name");
assertEqual(order[1], "b", "Same-priority plugins should sort by name");

unregister("test.tie.a");
unregister("test.tie.b");
```

---

# **9. Test: Veto Behavior**

## **Scenario**

If a plugin returns `false`, hook dispatch stops and `_callPlugins()` returns `false`.

```js
import {
  register,
  unregister,
  _callPlugins,
} from "./component/plugins.js";

const order = [];

const VetoPlugin = {
  name: "test.veto.first",
  priority: 100,

  beforeUpdate() {
    order.push("veto");
    return false;
  },
};

const LaterPlugin = {
  name: "test.veto.later",
  priority: 0,

  beforeUpdate() {
    order.push("later");
  },
};

unregister("test.veto.first");
unregister("test.veto.later");

register(VetoPlugin);
register(LaterPlugin);

const ok = _callPlugins("beforeUpdate", {});

assertEqual(ok, false, "Dispatch should return false when vetoed");
assertEqual(order.length, 1, "Later plugin should not run after veto");
assertEqual(order[0], "veto", "Veto plugin should run first");

unregister("test.veto.first");
unregister("test.veto.later");
```

## **Host integration implication**

The plugin dispatcher supports veto, but your host runtime must respect the return value:

```js
const ok = _callPlugins("beforeUpdate", inst, nextProps);

if (ok === false) {
  return false;
}
```

---

# **10. Test: Hook-Returned Disposer Runs on `onUnmount`**

## **Scenario**

A hook can return a cleanup function. The runtime stores it per instance and runs it when `onUnmount` is dispatched for that instance.

```js
import {
  register,
  unregister,
  _callPlugins,
} from "./component/plugins.js";

let cleaned = false;
const inst = { id: "cleanup-test" };

const CleanupPlugin = {
  name: "test.cleanup",

  onMount() {
    return () => {
      cleaned = true;
    };
  },
};

unregister("test.cleanup");
register(CleanupPlugin);

_callPlugins("onMount", inst);

assertEqual(cleaned, false, "Cleanup should not run during mount");

_callPlugins("onUnmount", inst);

assertEqual(cleaned, true, "Cleanup should run during unmount");

unregister("test.cleanup");
```

## **What this confirms**

* Per-instance cleanup storage is tied to the `inst` object.
* The host must dispatch `onUnmount` for cleanup to run.
* Cleanup runs even if the cleanup was returned from a previous hook like `onMount`.

---

# **11. Test: Scoped Plugins With `withPlugins()`**

## **Scenario**

`withPlugins()` should activate plugins only during the callback’s execution.

Use an anonymous plugin to avoid global registration.

```js
import {
  withPlugins,
  _callPlugins,
} from "./component/plugins.js";

let calls = 0;

const ScopedPlugin = {
  priority: 100,

  onMount() {
    calls += 1;
  },
};

_callPlugins("onMount", { id: "before" });
assertEqual(calls, 0, "Scoped plugin should not run before scope");

withPlugins([ScopedPlugin], () => {
  _callPlugins("onMount", { id: "inside" });
});

assertEqual(calls, 1, "Scoped plugin should run inside scope");

_callPlugins("onMount", { id: "after" });
assertEqual(calls, 1, "Scoped plugin should not run after scope");
```

## **Important detail**

A named plugin passed through `use()` may be registered globally when not already present. Anonymous plugins are the cleanest way to test true scope-only behavior.

---

# **12. Test: Capability-Gated Context**

## **Scenario**

`ctx.dom` and `ctx.router` should only exist when the plugin declares the matching capability.

```js
import {
  register,
  unregister,
  _callPlugins,
} from "./component/plugins.js";

const observed = [];

const NoCapsPlugin = {
  name: "test.ctx.noCaps",

  onMount(inst, ctx) {
    observed.push({
      dom: !!ctx.dom,
      router: !!ctx.router,
      signals: !!ctx.signals,
      schedule: typeof ctx.schedule === "function",
    });
  },
};

const CapsPlugin = {
  name: "test.ctx.caps",
  capabilities: ["dom", "router"],

  onMount(inst, ctx) {
    observed.push({
      dom: !!ctx.dom,
      router: !!ctx.router,
      signals: !!ctx.signals,
      schedule: typeof ctx.schedule === "function",
    });
  },
};

unregister("test.ctx.noCaps");
unregister("test.ctx.caps");

register(NoCapsPlugin);
register(CapsPlugin);

_callPlugins("onMount", {});

const noCaps = observed.find((x) => x.dom === false && x.router === false);
const withCaps = observed.find((x) => x.dom === true && x.router === true);

assert(noCaps, "Plugin without caps should not receive dom/router");
assert(withCaps, "Plugin with caps should receive dom/router");
assertEqual(noCaps.signals, true, "signals should always exist");
assertEqual(noCaps.schedule, true, "schedule should always exist");

unregister("test.ctx.noCaps");
unregister("test.ctx.caps");
```

## **What this confirms**

* `ctx.signals` is always available.
* `ctx.schedule` is always available.
* `ctx.dom` is capability-gated.
* `ctx.router` is capability-gated.

---

# **13. Test: Scheduled Task Execution**

## **Scenario**

A plugin can schedule asynchronous/cooperative work through `ctx.schedule()`.

```js
import {
  register,
  unregister,
  configurePluginScheduler,
  _callPlugins,
} from "./component/plugins.js";

configurePluginScheduler({
  mode: "microtask",
  sliceMs: 7,
});

let scheduledRan = false;

const SchedulerPlugin = {
  name: "test.scheduler",

  onMount(inst, ctx) {
    ctx.schedule(
      () => {
        scheduledRan = true;
      },
      {
        priority: "normal",
        tag: "test.scheduler:task",
      }
    );
  },
};

unregister("test.scheduler");
register(SchedulerPlugin);

_callPlugins("onMount", {});

await delay(0);

assertEqual(scheduledRan, true, "Scheduled task should eventually run");

unregister("test.scheduler");
```

## **What this confirms**

* `ctx.schedule()` queues tasks.
* Microtask mode can be tested with `await delay(0)` or a resolved Promise turn.
* Tags should be included for readable diagnostics.

---

# **14. Test: Scheduled Task Errors Appear in Diagnostics**

## **Scenario**

If a scheduled task throws, the scheduler should catch the error and record it.

```js
import {
  register,
  unregister,
  configurePluginScheduler,
  getPluginDiagnostics,
  _callPlugins,
} from "./component/plugins.js";

configurePluginScheduler({
  mode: "microtask",
  sliceMs: 7,
});

const ErrorTaskPlugin = {
  name: "test.scheduledError",

  onMount(inst, ctx) {
    ctx.schedule(
      () => {
        throw new Error("scheduled boom");
      },
      {
        priority: "normal",
        tag: "test.scheduledError:boom",
      }
    );
  },
};

unregister("test.scheduledError");
register(ErrorTaskPlugin);

_callPlugins("onMount", {});

await delay(0);

const diag = getPluginDiagnostics();

const hit = diag.errors.find((e) => {
  return e.hook === "schedule" && String(e.message).includes("scheduled boom");
});

assert(hit, "Scheduled task error should be recorded in diagnostics");

unregister("test.scheduledError");
```

## **What this confirms**

* Scheduled task failures are isolated.
* Errors from scheduled work use hook name `"schedule"`.
* A useful `tag` improves attribution.

---

# **15. Test: Hook Errors Are Isolated and Reported**

## **Scenario**

If one plugin hook throws, the runtime should record an error and continue safely.

```js
import {
  register,
  unregister,
  getPluginDiagnostics,
  _callPlugins,
} from "./component/plugins.js";

let secondRan = false;

const ThrowingPlugin = {
  name: "test.throwing",
  priority: 100,

  onMount() {
    throw new Error("hook boom");
  },
};

const SecondPlugin = {
  name: "test.second",
  priority: 0,

  onMount() {
    secondRan = true;
  },
};

unregister("test.throwing");
unregister("test.second");

register(ThrowingPlugin);
register(SecondPlugin);

_callPlugins("onMount", {});

assertEqual(secondRan, true, "Later plugin should still run after thrown error");

const diag = getPluginDiagnostics();

const hit = diag.errors.find((e) => {
  return e.name === "test.throwing" && e.hook === "onMount";
});

assert(hit, "Thrown hook error should be recorded");

unregister("test.throwing");
unregister("test.second");
```

## **What this confirms**

* Plugin hook errors do not halt the full pipeline.
* Errors are recorded by plugin name and hook name.
* Error isolation is separate from veto behavior.

---

# **16. Test: Diagnostics Perf Counters**

## **Scenario**

After hooks run, diagnostics should contain timing/call counters for registered plugins.

```js
import {
  register,
  unregister,
  getPluginDiagnostics,
  _callPlugins,
} from "./component/plugins.js";

const PerfPlugin = {
  name: "test.perf",

  onMount() {
    // no-op
  },
};

unregister("test.perf");
register(PerfPlugin);

_callPlugins("onMount", {});
_callPlugins("onMount", {});

const diag = getPluginDiagnostics();
const entry = diag.plugins.find((p) => p.name === "test.perf");

assert(entry, "Diagnostics should include registered plugin");
assertEqual(entry.calls.onMount, 2, "Call count should be recorded");
assert(
  typeof entry.timeMs.onMount === "number",
  "Total hook time should be recorded"
);
assert(
  typeof entry.maxMs.onMount === "number",
  "Max hook time should be recorded"
);

unregister("test.perf");
```

---

# **17. Test Isolation Best Practices**

Because `plugins.js` keeps module-level state, tests should clean up after themselves.

## **17.1 Always unregister test plugins**

```js
try {
  register(MyTestPlugin);
  // test...
} finally {
  unregister(MyTestPlugin.name);
}
```

## **17.2 Use unique plugin names**

Good:

```js
name: "test.scheduler.errorCapture"
```

Risky:

```js
name: "logger"
```

Avoid colliding with built-in example plugin names:

* `logger`
* `timeslice`
* `dom.hotkey`
* `presence`
* `ssr.head`

## **17.3 Prefer anonymous plugins for scoped-only tests**

```js
withPlugins([{ onMount() {} }], () => {
  _callPlugins("onMount", {});
});
```

## **17.4 Do not assume diagnostics are empty**

Diagnostics are a runtime-wide buffer. If earlier tests created errors, later tests may still see them.

Prefer searching for your specific plugin name or error message:

```js
const hit = getPluginDiagnostics().errors.find((e) => {
  return e.name === "test.myPlugin" && e.message.includes("expected message");
});
```

---

# **18. Suggested Test Suite Structure**

A mature test suite can be organized like this:

```txt
plugins.test.js
├── registry
│   ├── register requires object
│   ├── register requires name
│   ├── register installs enabled plugin
│   └── unregister runs setup disposer
│
├── dispatch
│   ├── runs hooks in priority order
│   ├── breaks on veto
│   ├── isolates thrown errors
│   └── appends ctx as final argument
│
├── cleanup
│   ├── stores hook-returned disposers
│   └── runs disposers on onUnmount
│
├── scopes
│   ├── withPlugins activates ephemeral plugin
│   ├── withPlugins pops after throw
│   └── use returns disposer
│
├── capabilities
│   ├── signals always present
│   ├── dom requires dom capability
│   └── router requires router capability
│
├── scheduler
│   ├── scheduled tasks run
│   ├── priority queues drain
│   └── scheduled errors enter diagnostics
│
└── diagnostics
    ├── installed snapshot is readonly
    ├── perf counters update
    └── errors are bounded
```

---

# **19. Full Copy/Paste Smoke Test**

This smoke test validates the core lifecycle behaviors in one compact run.

```js
import {
  register,
  unregister,
  withPlugins,
  configurePluginScheduler,
  getPluginDiagnostics,
  _callPlugins,
} from "./component/plugins.js";

function assert(condition, message) {
  if (!condition) throw new Error(message || "Assertion failed");
}

function delay(ms = 0) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runPluginSmokeTest() {
  configurePluginScheduler({ mode: "microtask", sliceMs: 7 });

  const events = [];
  const inst = { id: "smoke" };

  const Plugin = {
    name: "test.smoke",
    priority: 50,

    setup(ctx) {
      events.push("setup");
      assert(ctx.signals, "signals should exist");
      return () => events.push("setup:dispose");
    },

    onCreate(instance, ctx) {
      events.push(`create:${instance.id}`);
      assert(ctx.schedule, "schedule should exist");
    },

    onMount(instance, ctx) {
      events.push(`mount:${instance.id}`);

      ctx.schedule(
        () => events.push("scheduled"),
        { priority: "normal", tag: "test.smoke:scheduled" }
      );

      return () => events.push(`cleanup:${instance.id}`);
    },

    beforeUpdate(instance, nextProps, ctx) {
      events.push(`before:${nextProps.status}`);
    },

    afterUpdate(instance, nextProps, ctx) {
      events.push(`after:${nextProps.status}`);
    },
  };

  unregister("test.smoke");
  register(Plugin);

  _callPlugins("onCreate", inst);
  _callPlugins("onMount", inst);
  _callPlugins("beforeUpdate", inst, { status: "ok" });
  _callPlugins("afterUpdate", inst, { status: "ok" });
  _callPlugins("onUnmount", inst);

  await delay(0);

  unregister("test.smoke");

  assert(events.includes("setup"), "setup should run");
  assert(events.includes("create:smoke"), "onCreate should run");
  assert(events.includes("mount:smoke"), "onMount should run");
  assert(events.includes("before:ok"), "beforeUpdate should run");
  assert(events.includes("after:ok"), "afterUpdate should run");
  assert(events.includes("cleanup:smoke"), "hook cleanup should run");
  assert(events.includes("scheduled"), "scheduled task should run");
  assert(events.includes("setup:dispose"), "setup disposer should run");

  const diag = getPluginDiagnostics();

  return {
    events,
    diagnostics: diag,
  };
}
```

---

# **20. Chapter Summary**

A reliable test suite for `plugins.js` should validate the runtime as a lifecycle system, not just as a collection of functions.

Focus on these production-critical guarantees:

* `register()` installs named plugins globally.
* `setup()` runs once and can return an unregister-time disposer.
* `enable()` / `disable()` control hook participation.
* Hooks run in priority order.
* Returning `false` vetoes dispatch.
* Hook-returned functions run on `onUnmount`.
* `withPlugins()` supports scoped activation.
* Capabilities shape `ctx`.
* `ctx.schedule()` runs cooperative work and records task errors.
* Diagnostics expose errors and hook timings.

When these behaviors are covered by tests, your RawNode Reactive plugin layer becomes safe to extend, refactor, and ship.

---

Reply: **“Begin Chapter 18”** to continue.
