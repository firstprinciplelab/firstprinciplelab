# **RawNode Reactive — `resources/assets/js/reactive/component/plugins.js` Documentation**

## **CHAPTER 9 — Debugging & Troubleshooting**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What This Chapter Covers**

This module is intentionally **forgiving at runtime**:

* Plugin hook failures are **error-isolated** (one plugin can’t crash the entire hook dispatch).
* Most errors are **captured into an internal diagnostics ring buffer**, not thrown up the stack.
* Scheduling is cooperative (time-sliced), so some work is intentionally deferred.

That’s great for production stability — but it also means debugging requires a few **purpose-built inspection patterns**.

In this chapter you’ll learn:

* How to **inspect installed plugins** and **their runtime state**
* How to **see captured errors** (including stacks when available)
* How to confirm **which hooks ran**, **how often**, and **how long they took**
* How to debug scope issues (`use()` vs `withPlugins()`)
* How to debug “my plugin never ran” and “my cleanup never happened”
* A structured **Symptom → Cause → Fix** matrix for common failures

> Tip
> Read this chapter with your browser console open. This module exposes a global bridge via `RawNodeReactive.ComponentPlugins`, which makes live debugging very fast.

---

# **2. The Debugging Mental Model**

## **2.1 Your “truth sources”**

When debugging plugins, you should always look at **three sources of truth**, in this order:

1. **`getInstalledPlugins()`**
   “What does the registry think is installed and enabled?”

2. **`getPluginDiagnostics()`**
   “What did the runtime observe?” (errors + perf counters + scheduler config)

3. **Hook call sites in your host** (the component runtime / renderer)
   “Are hooks being dispatched at all?” (Often via `_callPlugins(...)`)

---

## **2.2 The runtime is deliberately “non-throwing”**

Many failures:

* do **not** throw
* do **not** `console.error()`
* are captured into diagnostics instead

So if you’re waiting for a stack trace to appear automatically, you may never see it.

Your first reflex should be:

```js
RawNodeReactive?.ComponentPlugins?.getPluginDiagnostics?.()
```

---

# **3. Inspecting State in the Console**

This module attaches a non-enumerable global API:

* `globalThis.RawNodeReactive.ComponentPlugins`

## **3.1 Quick console helpers**

Paste this into your console:

```js
const CP = globalThis.RawNodeReactive?.ComponentPlugins;

if (!CP) {
  console.warn("ComponentPlugins not found. Are you running the plugins module bundle?");
} else {
  console.log("Installed plugins:", CP.getInstalledPlugins());
  console.log("Diagnostics:", CP.getPluginDiagnostics());
}
```

> Note
> The property is defined as **non-enumerable**, so you won’t see it in `Object.keys(RawNodeReactive)` — but you *can* access it directly via `RawNodeReactive.ComponentPlugins`.

---

## **3.2 Inspecting installed plugins**

```js
const CP = RawNodeReactive.ComponentPlugins;

console.table(
  CP.getInstalledPlugins().map(p => ({
    name: p.name,
    enabled: p.enabled,
    priority: p.priority,
    caps: (p.capabilities || []).join(", ")
  }))
);
```

What to look for:

* `enabled: false` → plugin is present but not running
* `priority` → higher runs first (ties sorted by name)
* `capabilities` → controls whether `ctx.dom`, `ctx.router`, etc exist

---

## **3.3 Inspecting errors + perf counters**

```js
const diag = RawNodeReactive.ComponentPlugins.getPluginDiagnostics();

console.log("Scheduler:", diag.scheduler);
console.table(diag.plugins);
console.table(diag.errors);
```

### Diagnostics shape (what you can rely on)

* `diag.scheduler` → `{ mode, sliceMs }`
* `diag.plugins[]` → per-plugin aggregated perf stats:

  * `calls[hookName]`
  * `timeMs[hookName]` (total time)
  * `maxMs[hookName]` (slowest single call)
* `diag.errors[]` → bounded ring buffer of error records:

  * `ts`, `name`, `hook`, `message`, `stack`, `meta`

> Warning
> Errors are stored in a **bounded ring buffer** (fixed capacity). If you trigger a lot of errors quickly, older ones will be dropped.

---

# **4. Verifying Hook Dispatch (And Why Your Plugin “Didn’t Run”)**

## **4.1 Confirm the plugin is actually “active”**

A plugin must satisfy all of these to run:

* It is **registered** (or present as a scoped ephemeral meta)
* It is **enabled**
* It is in the **active scope union** (global + current scope extras)
* The host actually calls the hook (ex: `onMount`, `beforeUpdate`, etc.)

### Quick checklist

```js
const CP = RawNodeReactive.ComponentPlugins;

const installed = CP.getInstalledPlugins();
const diag = CP.getPluginDiagnostics();

console.log("Installed:", installed);
console.log("Perf:", diag.plugins.map(p => [p.name, p.calls]));
console.log("Errors:", diag.errors);
```

If `calls` is always `{}` for your plugin, then either:

* the host never dispatches hooks, or
* your plugin isn’t active/enabled, or
* your plugin is only scoped ephemerally and not listed in installed registry

---

## **4.2 Hook dispatch is synchronous and veto-aware**

Hooks are executed **synchronously**, in priority order. If a hook returns `false`, dispatch stops early and returns `false`.

That means:

* A higher-priority plugin can “cancel” downstream plugins by returning `false`
* Debugging must include confirming whether a veto happened upstream

### How to detect veto (host-side)

If you dispatch via `_callPlugins(...)`:

```js
const CP = RawNodeReactive.ComponentPlugins;

// Example: your host runtime calls this internally.
const ok = CP._callPlugins("onMount", { /* inst */ });

if (ok === false) console.warn("onMount vetoed by a plugin");
```

> Tip
> If you suspect veto behavior, temporarily set your plugin’s `priority` higher and log aggressively, then lower it again.

---

# **5. Debugging Scopes: `use()` vs `withPlugins()`**

## **5.1 “Scopes affect hook dispatch, not setup side effects”**

This module has two layers:

1. **setup lifecycle**
   `plugin.setup(ctx)` runs once per plugin meta, and its disposer is stored as `setupDisposer`.

2. **dispatch scoping**
   `use()` and `withPlugins()` control whether hook callbacks like `onMount()` are called in a subtree.

### Critical debugging implication

If your plugin does heavy work in `setup()` (like registering directives), that work is **not automatically undone** when a `withPlugins()` scope ends.

So if you expected:

> “I used it only inside `withPlugins(...)`, so it should disappear afterwards”

That is **not guaranteed**, unless your host also unregisters the plugin or your plugin returns and later runs an explicit teardown.

> Warning
> `disable(name)` only prevents future hook dispatch for that plugin. It does **not** run the plugin’s `setup()` disposer.

---

## **5.2 `use()` disposer removes from “current scope at disposal time”**

The disposer returned by `use(...)` removes plugins from the **current top scope** at the time you call it.

If you store that disposer and call it later (after scopes changed), you may remove from the wrong scope.

### Safe pattern

Always dispose a `use()` call in the same scope frame you created it:

```js
const un = RawNodeReactive.ComponentPlugins.use(MyPlugin);

try {
  // do work in the same phase/frame
} finally {
  un();
}
```

Or use `withPlugins()` which guarantees push/pop correctness:

```js
RawNodeReactive.ComponentPlugins.withPlugins([MyPlugin], () => {
  // subtree work
});
```

---

# **6. Debugging Scheduled Work (`ctx.schedule`)**

`ctx.schedule(fn, opts)` enqueues a task into one of three priority buckets:

* `high`
* `normal`
* `low`

…and then a cooperative drain loop flushes tasks within a time budget.

## **6.1 Common pitfall: `opts.lane` is not an execution selector**

The API accepts:

```ts
ctx.schedule(fn, { lane?: 'microtask'|'raf'|'idle', priority?: 'high'|'normal'|'low', tag?: string })
```

But in this implementation:

* `priority` **matters** (it chooses the queue)
* the **global scheduler mode** controls drain strategy (microtask/raf/idle)
* the `lane` field is currently not used to pick a different drain lane per task

### Practical meaning

If you call:

```js
ctx.schedule(work, { lane: "raf", priority: "low" });
```

…but the scheduler is configured to `"microtask"`, your task will still drain on microtasks.

To actually switch drain behavior, you must use:

```js
RawNodeReactive.ComponentPlugins.configurePluginScheduler({ mode: "raf" });
```

> Tip
> Treat `lane` as “accepted but currently non-binding”. Rely on `priority` + global `mode`.

---

## **6.2 Always set a `tag` when scheduling**

If a scheduled task throws, the error is recorded with:

* `hook: "schedule"`
* `name`: derived from `opts.tag` (or `"unknown"` if missing)

So for debuggability:

```js
ctx.schedule(doWork, { priority: "low", tag: "myPlugin:doWork" });
```

Without a tag, scheduled task errors can show up as `unknown`.

---

## **6.3 Diagnosing “scheduled work never runs”**

When scheduled work “doesn’t run”, check:

1. **Scheduler mode + time slicing**
   `sliceMs` may be small, and low-priority tasks might lag behind if you keep enqueueing high-priority work.

2. **Your tasks are throwing and being swallowed**
   The scheduler catches errors; check diagnostics errors.

3. **Your tasks depend on a capability that is not present**
   Example: calling `ctx.dom.rebind(...)` when your plugin lacks `"dom"` capability.

---

# **7. Troubleshooting Matrix (Symptom → Cause → Fix)**

Use this as your primary “production-grade” debugging checklist.

| Symptom                                                 | Likely Cause                                                                                      | Fix / Diagnostic Steps                                                                                                                                                                                                   |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Plugin never runs any hook                              | Plugin not enabled / not installed / not in active scope                                          | `getInstalledPlugins()` → verify `enabled: true`. Ensure your host calls `_callPlugins("onMount", inst)` etc.                                                                                                            |
| `setup()` never runs                                    | Plugin never registered, or registered but overwritten after setup                                | Call `register(plugin)` (or `use(plugin)` which registers if missing). If you overwrote a plugin via `register()` again, note setup does **not** re-run — use `unregister(name)` then `register()` to force fresh setup. |
| Plugin runs twice                                       | You added an *ephemeral* plugin twice (not in registry), or it has a unique random name each time | Ensure `plugin.name` is stable. Prefer `register(plugin)` then `use(plugin)` for scoped inclusion.                                                                                                                       |
| Plugin hooks run but cleanup doesn’t happen             | Host never dispatches `onUnmount`                                                                 | Ensure your component runtime calls `_callPlugins("onUnmount", inst)` exactly once per instance.                                                                                                                         |
| Cleanup runs multiple times                             | Host dispatches `onUnmount` multiple times, or plugin returns multiple disposers across hooks     | Ensure the host calls unmount once. In plugins, store flags if needed.                                                                                                                                                   |
| You disabled a plugin but effects still exist           | `disable()` only stops future hook dispatch; it doesn’t run setup disposer                        | If setup registered global resources (directives, binders), you must implement and call teardown manually (usually via `unregister(name)`).                                                                              |
| `ctx.dom` is undefined                                  | Plugin lacks `"dom"` capability                                                                   | Add `capabilities: ["dom"]` to your plugin. Guard calls: `if (ctx.dom) ctx.dom.rebind(...)`.                                                                                                                             |
| `ctx.router` is undefined                               | Plugin lacks `"router"` capability                                                                | Add `capabilities: ["router"]`. Guard calls similarly.                                                                                                                                                                   |
| `ctx.schedule({ lane: "raf" })` doesn’t switch behavior | Per-task `lane` isn’t used to route scheduling                                                    | Use `configurePluginScheduler({ mode: "raf" })` instead; rely on `priority` for per-task importance.                                                                                                                     |
| Errors do not show in console                           | Errors are captured into diagnostics, not logged                                                  | Inspect via `getPluginDiagnostics().errors`. Add a debug plugin that prints errors periodically (see §8).                                                                                                                |
| Errors show as `name: "unknown"`                        | Scheduled tasks didn’t provide `tag`, or error meta omitted plugin                                | Always pass `tag` to `ctx.schedule`. For manual error recording, use `ctx.error(err, { hook: "..." })`.                                                                                                                  |
| Diagnostics show no perf counts                         | Hooks never dispatched, or plugin is ephemeral and not listed in `getPluginDiagnostics().plugins` | Confirm host dispatch. Avoid ephemeral plugins if you need diagnostics visibility (use `register()` / named plugins).                                                                                                    |
| Directive registered but never activates                | You registered it but never re-scanned DOM                                                        | Use `ctx.dom.rebind(root, ctxObj)` after registration, or ensure your renderer calls `compileAll(...)` / directive scan in the right phase.                                                                              |

---

# **8. Practical Debug Utilities (Copy/Paste Ready)**

## **8.1 “Print everything important” helper**

```js
function printPluginDebug() {
  const CP = globalThis.RawNodeReactive?.ComponentPlugins;
  if (!CP) return console.warn("ComponentPlugins missing");

  const installed = CP.getInstalledPlugins();
  const diag = CP.getPluginDiagnostics();

  console.group("ComponentPlugins Debug");
  console.log("Scheduler:", diag.scheduler);
  console.table(installed.map(p => ({
    name: p.name,
    enabled: p.enabled,
    priority: p.priority,
    caps: (p.capabilities || []).join(","),
  })));
  console.table(diag.plugins.map(p => ({
    name: p.name,
    enabled: p.enabled,
    priority: p.priority,
    calls: JSON.stringify(p.calls),
    timeMs: JSON.stringify(p.timeMs),
    maxMs: JSON.stringify(p.maxMs),
  })));
  console.table(diag.errors.map(e => ({
    ts: new Date(e.ts).toISOString(),
    name: e.name,
    hook: e.hook,
    message: e.message,
  })));
  console.groupEnd();
}

printPluginDebug();
```

---

## **8.2 “Error mirror” plugin (turn diagnostics into console errors)**

This plugin doesn’t change runtime behavior — it just mirrors captured errors.

```js
const ErrorMirrorPlugin = {
  name: "debug.errorMirror",
  priority: 9999,
  setup(ctx) {
    let lastTs = 0;

    const tick = () => {
      const CP = globalThis.RawNodeReactive?.ComponentPlugins;
      const errors = CP?.getPluginDiagnostics?.().errors || [];

      for (const e of errors) {
        if (e.ts > lastTs) {
          lastTs = e.ts;
          console.error(`[ComponentPlugins] ${e.name}:${e.hook}`, e.message, e.stack || "", e.meta || "");
        }
      }

      ctx.schedule(tick, { priority: "low", tag: "debug.errorMirror:tick" });
    };

    tick();
  }
};

RawNodeReactive.ComponentPlugins.register(ErrorMirrorPlugin);
```

> Note
> This uses `ctx.schedule()` to poll. Because scheduled task errors can be swallowed, we tag it (`debug.errorMirror:tick`) for better attribution.

---

## **8.3 Minimal hook dispatch test (host simulation)**

If you want to validate plugin behavior independently from the full component runtime:

```js
const CP = RawNodeReactive.ComponentPlugins;

const inst = { id: "fakeInstance" };

CP._callPlugins("onCreate", inst);
CP._callPlugins("onMount", inst);

// simulate an update cycle
CP._callPlugins("beforeUpdate", inst);
CP._callPlugins("afterUpdate", inst);

// ensure cleanup happens
CP._callPlugins("onUnmount", inst);
```

If your plugin returns disposers from `onCreate` / `onMount`, they should run automatically when `onUnmount` is dispatched.

---

# **9. Summary**

Debugging `plugins.js` is about understanding the module’s philosophy:

* It’s built to **never crash the app** because one plugin failed.
* Errors are **captured**, not loudly thrown.
* The built-in diagnostics API is the primary observation surface:

  * `getInstalledPlugins()` tells you what should be running
  * `getPluginDiagnostics()` tells you what actually happened

If something seems “silent”, it’s usually by design — and the fix is to inspect diagnostics, confirm hook dispatch, and verify scope/capability assumptions.

---

Reply: **“Begin Chapter 10”** to continue.
