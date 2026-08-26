# **RawNode Reactive — `reactivity.js` Documentation**

## **CHAPTER 9 — Debugging & Troubleshooting**

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter is your **field manual** for diagnosing problems in **`resources/assets/js/reactive/libs/reactivity.js`**: missing updates, unexpected re-runs, watch timing confusion, memory leaks, and “why is this Set behaving weird?” moments.

Everything below is based strictly on the runtime behavior present in this module. 

---

# **9.1 Debugging Philosophy (How to Think About Bugs in Fine-Grained Reactivity)**

Fine-grained systems don’t “re-render a component.” Instead, they:

1. Track **reads** (dependencies) during an active consumer (an `effect()` or `computed()` evaluation).
2. On writes (`signal.set()`, reactive proxy writes), mark dependent consumers as **needing schedule**.
3. Run scheduled work through a **cooperative scheduler** with priority lanes (high/normal/low). 

So when something goes wrong, you typically ask:

* **Was the read tracked?** (Did you read the signal/property *inside* a tracked context?)
* **Was the write detected?** (Did you mutate via the reactive proxy / signal setter, or did you mutate raw data?)
* **Was the dependent scheduled?** (Did it get queued, or did your logic prevent scheduling?)
* **Did the task run and throw?** (Silent errors can look like “stale UI.”)

This chapter gives you tools for each stage.

---

# **9.2 Enable Dev Behavior (and Why It Matters)**

This module has a **zero-build dev flag** (`__DEV__`) used for targeted diagnostics (notably Set identity warnings). Dev mode is determined by: 

* `globalThis.__RAWNODE_DEV__` if explicitly set
* `process.env.NODE_ENV !== "production"` in Node-ish environments
* browser heuristic: `localhost`, `127.0.0.1`, `[::1]` treated as dev

### **Force dev mode**

```js
globalThis.__RAWNODE_DEV__ = true;
```

### **Force production mode**

```js
globalThis.__RAWNODE_DEV__ = false;
```

> Note
> Dev mode does **not** change scheduling semantics. It enables certain warnings (like Set identity mismatch diagnostics). 

---

# **9.3 The Primary Debug Tool: `install()` Plugins (Global Observability)**

The runtime exposes a **plugin bus** via:

```js
export function install(plugin) { ... }
```

It lets you tap into reactivity lifecycle events without patching internals. Plugins are **global** and should be kept lightweight. 

## **9.3.1 Plugin shapes (what’s accepted)**

### ✅ **Object plugin**

```js
const uninstall = install({
  onSignalCreate(payload) {},
  onSignalSet(payload) {},
  onEffectSchedule(payload) {},
  onEffectRun(payload) {},
  onEffectDispose(payload) {},
  onComputeStart(payload) {},
  onComputeEnd(payload) {},
  onIdle(payload) {},
  onError(err) {},
});
```

* Added immediately
* `install()` returns an `uninstall()` function 

### ✅ **Factory plugin**

```js
const uninstall = install((api) => {
  // api is a frozen object listing known hook names (all null placeholders)
  return {
    onSignalSet({ node, next }) { /* ... */ }
  };
});
```

If the factory throws, it’s swallowed (the runtime won’t crash). 

> Warning
> Plugin hook errors must never break the runtime. Hook calls are wrapped in try/catch; plugin errors are swallowed, and the plugin can optionally handle its own hook failures via `plugin.onError(e, { hook, payload })`. 

---

## **9.3.2 Hook reference table**

| Hook               | Payload                   | When it fires                                                                 |
| ------------------ | ------------------------- | ----------------------------------------------------------------------------- |
| `onSignalCreate`   | `{ node }`                | After `signal()` creates a signal node.                                       |
| `onSignalSet`      | `{ node, next, forced? }` | When a signal updates via `.set()` or `.trigger()` (forced).                  |
| `onEffectSchedule` | `{ task, lane }`          | When a runner function is queued into a lane set. `lane` is numeric (0/1/2).  |
| `onEffectRun`      | `{ node }`                | Right before an `effect()` body executes.                                     |
| `onEffectDispose`  | `{ node }`                | When an effect disposer is called.                                            |
| `onComputeStart`   | `{ node }`                | Before a `computed()` getter evaluates.                                       |
| `onComputeEnd`     | `{ node }`                | After computed evaluation (success or error).                                 |
| `onIdle`           | `{ at }`                  | When scheduler becomes idle and drains queued `nextTick()` callbacks.         |
| `onError`          | `err`                     | When the runtime funnels errors through its error handler.                    |

> Note
> `onError` receives the error value. The internal “phase/info” object is **not** passed to plugins by this implementation (only the first argument reaches the hook). 

---

## **9.3.3 Drop-in “trace everything” plugin**

Use this to answer: “is the signal being set?”, “is the effect scheduled?”, “is it running?”, “is it disposing?”

```js
import { install } from "./reactivity.js";

const uninstall = install({
  onSignalCreate({ node }) {
    console.log("[sig:create]", node.name ?? "(anonymous)", node);
  },
  onSignalSet({ node, next, forced }) {
    console.log("[sig:set]", node.name ?? "(anonymous)", { next, forced: !!forced });
  },
  onEffectSchedule({ task, lane }) {
    console.log("[eff:schedule]", { lane, queuedAt: task._queuedAt, task });
  },
  onEffectRun({ node }) {
    console.log("[eff:run]", node.name ?? "(anonymous)");
  },
  onEffectDispose({ node }) {
    console.log("[eff:dispose]", node.name ?? "(anonymous)");
  },
  onComputeStart({ node }) {
    console.log("[cmp:start]", node.name ?? "(anonymous)");
  },
  onComputeEnd({ node }) {
    console.log("[cmp:end]", node.name ?? "(anonymous)");
  },
  onIdle({ at }) {
    console.log("[idle]", new Date(at).toISOString());
  },
  onError(err) {
    console.error("[reactivity:error]", err);
  },
});

// later:
// uninstall();
```

This plugin is safe to keep around in dev, but remove it in production—logging is expensive.

---

# **9.4 Error Handling: Where Exceptions Go (and How to Catch Them)**

Errors are funneled through a shared `handleError(err, info)` function. The behavior is: 

1. Call plugin hook `onError(err)` (best effort)
2. If `info.onError` exists, call it with `err` and return
3. Else `console.error("[rawnode-reactive] error", err)`

## **9.4.1 Catch effect errors via `opts.onError`**

```js
import { signal, effect } from "./reactivity.js";

const count = signal(0);

effect(
  () => {
    if (count() === 2) throw new Error("Boom at 2");
    console.log("count =", count());
  },
  null,
  {
    name: "demoEffect",
    onError(err) {
      // Prevents falling through to console.error
      console.warn("effect caught:", err.message);
    },
  }
);

count.set(1);
count.set(2);
```

Effects call `handleError(e, { phase: "effect", onError: opts.onError })`. 

## **9.4.2 Catch watch/watchEffect errors via `opts.onError`**

`watchEffect()` and `watch()` forward `opts.onError` into the underlying `effect(...)`. 

```js
import { signal, watchEffect } from "./reactivity.js";

const a = signal(1);

watchEffect(
  (onCleanup) => {
    onCleanup(() => console.log("cleanup ran"));
    if (a() === 3) throw new Error("bad a");
  },
  {
    onError(err) {
      console.log("watchEffect error:", err.message);
    },
  }
);

a.set(2);
a.set(3);
```

---

# **9.5 Inspectability: What You Can Peek At (Without Devtools)**

This module intentionally avoids exposing a full graph inspector (it uses weak sets internally), but it provides several “best effort” helpers.

## **9.5.1 `inspect(nodeLike)`**

Returns a small object describing what the runtime thinks this thing is. It uses heuristics: functions with `.set` are treated as “signal”, others as “computed”; effect nodes are detected via `.kind === "effect"`. 

```js
import { signal, computed, inspect } from "./reactivity.js";

const s = signal(1);
const c = computed(() => s() * 2);

console.log(inspect(s)); // { type: "signal" }
console.log(inspect(c)); // { type: "computed" }
```

## **9.5.2 `graphSnapshot()`**

This is intentionally minimal and does **not** enumerate live nodes. It reminds you to use plugins for deep inspection. 

```js
import { graphSnapshot } from "./reactivity.js";
console.log(graphSnapshot());
```

## **9.5.3 Signal snapshots: `getActiveSignalsSnapshot()` + `restoreSignals()`**

If you create signals with `opts.name`, they are registered in a global map keyed by that name. 

```js
import { signal, getActiveSignalsSnapshot, restoreSignals } from "./reactivity.js";

const count = signal(0, { name: "count" });
const theme = signal("light", { name: "theme" });

count.set(42);

const snap = getActiveSignalsSnapshot();
console.log(snap); // { count: 42, theme: "light" }

restoreSignals({ count: 1, theme: "dark" });
console.log(count(), theme());
```

> Warning
> The name registry is a `Map`. If you reuse the same name for multiple signals, the last one wins. 

---

# **9.6 Troubleshooting Matrix (Symptom → Cause → Fix)**

Use this as a fast “incident response” checklist.

| Symptom                                                   | Likely cause                                                                                                                        | Fix                                                                                                                                                  |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Effect doesn’t rerun when a signal changes                | The signal read wasn’t tracked (read happened outside an active `effect()`/`computed()`), or you used `peek()` / `untrack()`        | Ensure reads happen inside `effect()`/`computed()`; avoid `peek()`/`untrack()` in the tracked part.                                                  |
| `watch()` callback never fires                            | You didn’t change the watched value (per `equals`), or you expected reads inside callback to create dependencies (they don’t)       | Pass correct `source`, adjust `equals`, or use `watchEffect()` for dependency tracking. Watch callbacks run inside `untrack()`.                      |
| `watch()` fires “too often” with `deep: true`             | Deep watch triggers traversal; changes cause dependency touches across nested structure                                             | Prefer watching a specific getter, or use `equals` + narrow sources. Deep traversal is `_traverse(...)`.                                             |
| `watch(..., { flush:"post" })` feels delayed              | “post” uses `nextTick(job)` (runs after scheduler reaches idle)                                                                     | `await nextTick()` in tests; use `flush:"sync"` for immediate behavior when safe.                                                                    |
| `nextTick()` never resolves                               | Scheduler never reaches idle because something keeps scheduling tasks                                                               | Install a tracing plugin and look for repeated schedules; fix the loop (often effect writes to a signal it reads).                                   |
| Infinite loop: effect triggers itself repeatedly          | Effect reads a signal and then writes it every run (or mutates reactive state it reads)                                             | Add guards (`equals`, compare before set), move writes into `untrack()`, or split into two effects.                                                  |
| Memory leak when creating effects/watches in “components” | Disposers not called (you never stored and disposed them)                                                                           | Use `effectScope()` and call `scope.stop()` on unmount; or manually call effect disposer / watch stop. Scopes stop disposables in reverse order.     |
| Map has “duplicate-looking” keys                          | Mixing raw keys and proxied keys; map instrumentation tries to migrate proxy key to raw key                                         | Use `toRaw(key)` consistently for keys; avoid using proxies as identity keys unless deliberate.                                                      |
| `Set.has(1)` is false even though you “added 1”           | You added a **ref/signal** but you’re querying with the **unwrapped value** (or vice versa)                                         | Store unwrapped values (`unref(ref)`) *or* query with the ref itself. In dev, the runtime warns once per Set.                                        |
| Assigning to a reactive property doesn’t replace the ref  | Proxy performs **write-through**: if old value is a ref and new value is not, it writes to `.value` / `.set()` instead of replacing | Replace with another ref (assign a ref), or explicitly mutate `.value`. This behavior is intentional.                                                |
| Plugin “sometimes doesn’t run”                            | Plugin hook threw an error; runtime swallowed it                                                                                    | Add `onError(e, meta)` on the plugin object to surface hook failures.                                                                                |
| “My computed value is stale”                              | The computed wasn’t re-evaluated because it wasn’t read again, or you stopped it                                                    | Ensure someone reads the computed (effects, templates, other computeds), and don’t call `.stop()` unless you mean it. Computeds expose `read.stop`.  |

---

# **9.7 Debugging `watch()` and `watchEffect()` in Practice**

## **9.7.1 Key mental rule: `watch()` callback is untracked**

The watch callback runs in `untrack(() => cb(...))`. This means:

* Reads inside the callback **do not** register dependencies.
* Dependencies come only from the `source` you provided (and deep traversal if enabled). 

### Example: “Why didn’t my watch re-run?”

```js
import { signal, watch } from "./reactivity.js";

const a = signal(1);
const b = signal(10);

// Watches ONLY a
watch(a, () => {
  // This read does NOT subscribe the watch to b
  console.log("b is", b());
});

b.set(11); // does NOT trigger
a.set(2);  // triggers
```

**Fix:** watch what you actually depend on.

```js
watch([a, b], ([na, nb]) => {
  console.log("a,b =", na, nb);
});
```

Array sources are compared element-by-element using the `equals` comparator. 

---

## **9.7.2 Flush timing: `"sync"` vs `"pre"` vs `"post"`**

Both `watchEffect()` and `watch()` interpret `opts.flush` similarly:

* `"pre"` → priority `"high"`
* `"post"` → priority `"low"` and `watch()` uses `nextTick(job)` scheduling
* `"sync"` → synchronous mode (`sync: true`) 

### Example: Deterministic post-flush testing

```js
import { signal, watch, nextTick } from "./reactivity.js";

const s = signal(0);
let seen = [];

watch(
  s,
  (v) => {
    seen.push(v);
  },
  { flush: "post", immediate: true }
);

s.set(1);
s.set(2);

console.log("immediate?", seen); // likely [0] so far

await nextTick();
console.log("after idle:", seen); // now includes 1,2 depending on scheduling
```

---

# **9.8 Debugging Reactive Collections (Map/Set) and Identity Pitfalls**

## **9.8.1 Dev-only Set identity warnings**

If `__DEV__ === true`, the reactive Set proxy warns once per Set instance when:

* `.has()` or `.delete()` fails
* but the Set contains a ref/signal that unwraps to the queried value (or the reverse) 

### Example pitfall

```js
import { ref, unref, reactive } from "./reactivity.js";

globalThis.__RAWNODE_DEV__ = true;

const set = reactive(new Set());
const r = ref(1);

set.add(r);

console.log(set.has(1));      // false (identity)
console.log(set.has(r));      // true
console.log(set.has(unref(r))); // false
```

### Fix patterns

* Store values: `set.add(unref(r))`
* Or store refs consistently: `set.add(r)` and query with `r`

---

# **9.9 Leak Hunting with `effectScope()` (The Correct Way)**

If you create effects/watches/computeds as part of a component/view lifecycle, the easiest safe pattern is:

* Create an `effectScope()`
* Run setup inside `scope.run(...)`
* Call `scope.stop()` when unmounting

Scopes stop **disposables** in reverse order, then run scope cleanups. 

```js
import { effectScope, signal, effect, watchEffect, onScopeDispose } from "./reactivity.js";

function mountWidget() {
  const scope = effectScope();

  scope.run(() => {
    const count = signal(0);

    effect(() => {
      console.log("count is", count());
    });

    watchEffect((onCleanup) => {
      const id = setInterval(() => count.set((v) => v + 1), 250);
      onCleanup(() => clearInterval(id));
    });

    onScopeDispose(() => {
      console.log("widget disposed");
    });
  });

  return () => scope.stop();
}

const unmount = mountWidget();

// later
unmount();
```

This pattern prevents “ghost effects” running after your UI is gone.

---

# **9.10 Summary (Your Debug Checklist)**

When diagnosing “reactivity isn’t working”:

1. **Trace sets:** log `onSignalSet` (plugin).
2. **Trace scheduling:** log `onEffectSchedule` lane + queued time.
3. **Trace execution:** log `onEffectRun` and `onComputeStart/End`.
4. **Verify tracking:** ensure reads occur inside an active `effect()`/`computed()`.
5. **Validate watch intent:** remember watch callbacks are untracked; source defines dependencies.
6. **Avoid leaks:** use `effectScope()` or dispose manually.
7. **Use snapshots:** name critical signals and snapshot/restore for reproduction.

---

## **Reply: “Begin Chapter 10” to continue.**
