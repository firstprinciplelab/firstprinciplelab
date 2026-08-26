# **RawNode Reactive — resources/assets/js/reactive/libs/reactivity.js Documentation**

## **CHAPTER 10 — Security & Safety Notes**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **10.1 What “Security” Means for This Module**

`reactivity.js` is a **reactivity runtime** (signals, effects, computeds, proxies, scheduling, watchers, etc.). It **does not** implement DOM rendering, templating, HTML sanitization, URL parsing, network calls, or permission systems. So “security” here is mostly about:

* **Trust boundaries** (what code can observe/mutate reactive state)
* **Data exposure** (what can be read via global registries or dev tooling hooks)
* **Escape hatches** that can bypass invariants (`toRaw`, `markRaw`, etc.)
* **Availability / stability risks** (runaway effects, plugin exceptions)

> Note
> If your application’s threat model includes untrusted scripts (3rd-party tags, ads, injected extensions, etc.), treat the entire JS runtime as compromised. This chapter focuses on **best-effort hardening** and **footgun prevention** within a normal application trust model.

---

# **10.2 Trust Boundaries**

## **10.2.1 Plugins are “trusted code” by definition**

This module exposes a plugin bus via `install(plugin)`, and internally calls plugin hooks like `onSignalCreate`, `onSignalSet`, `onEffectSchedule`, `onEffectRun`, `onComputeStart`, `onComputeEnd`, `onIdle`, and `onError`. Plugins are stored in a Set and invoked whenever hooks fire. Plugin errors are intentionally swallowed so they can’t crash the runtime. 

**Security implication:**
A plugin can observe internal payloads (signal nodes, effect runners, computed nodes, scheduled tasks) and can run arbitrary code. Treat plugins as **fully privileged**.

> Warning
> Do not load plugin code from untrusted sources. If a plugin can run, it can exfiltrate state, modify global behavior, or degrade availability. 

### Recommended hardening

* Only install plugins from your own codebase or audited packages.
* In production builds, keep plugin usage minimal and well-documented.
* Use plugins for **observability** and **profiling**, not for enforcing “security rules”.

---

## **10.2.2 `readonly()` is not an access-control boundary**

`readonly(target)` creates a proxy mode where mutation traps (`set`, `deleteProperty`, `defineProperty`) return early (no write) when `ro === true`. Importantly:

* the traps return `true`, meaning mutation attempts can appear “successful” at the language level even though nothing was written. 

Additionally, the internal proxy factory returns early if the input is **already a proxy**:

```js
// Inside _createReactive(...)
if (isProxy(target)) return target;
```



**Security implication:**

* `readonly()` is about **developer ergonomics** and “don’t mutate this” guidance.
* It is **not** a sandbox. Anyone who holds a mutable reference to the original object (or can obtain raw access) can still mutate it.

### Safe usage pattern

* Construct `readonly()` views from **raw objects** (or from `toRaw()` when appropriate).
* Don’t assume `readonly(reactiveObj)` will “lock it down” — it returns the same proxy unchanged. 

---

# **10.3 Escape Hatches and Their Risks**

## **10.3.1 `toRaw()` bypasses proxy traps (and can bypass reactivity)**

`toRaw(v)` returns `v[RAW] || v`, while temporarily disabling tracking during the access. 

That means:

* If you mutate the returned raw object directly, **no proxy trap runs**.
* Without traps, there is **no `_trigger()`**, so effects/watchers/computeds may **not update**.

> Warning
> Treat `toRaw()` as a **read-only escape hatch** (interop, serialization, debugging). Mutating raw state can create “ghost updates” (state changed, reactive graph not notified). 

### Example: why mutating raw is dangerous

```js
import { reactive, readonly, toRaw, effect } from "./reactivity.js";

const raw = { count: 0 };
const state = reactive(raw);
const ro = readonly(raw);

effect(() => {
  console.log("count =", state.count);
});

// ✅ Reactive update (triggers)
state.count = 1;

// ❌ Non-reactive update (bypasses proxy traps → no trigger)
const dangerous = toRaw(ro);
dangerous.count = 2;

// At this point, raw.count is 2, but the effect may not re-run automatically.
```

---

## **10.3.2 `markRaw()` permanently opts an object out of proxying**

`markRaw(obj)` defines a `SKIP` symbol on the object, and the proxy factory checks `target[SKIP] === true` to skip creating reactive proxies. 

**Implications:**

* Mutations inside a `markRaw()` object will not be reactive.
* This is *good* for:

  * large immutable blobs
  * “brand-sensitive” objects you don’t want proxied
* This is *unsafe* if you expected reactive updates (silent staleness).

> Tip
> Use `markRaw()` intentionally and document the reason. It’s a correctness tool more than a performance tool.

---

# **10.4 Global State Exposure Risks**

## **10.4.1 Named signals are stored in a global registry**

If you create a signal with `opts.name` (string), the module adds it to a global Map:

```js
_GLOBAL_SIGNAL_REGISTRY.set(opts.name, read);
```



Then two exported functions operate on that registry:

* `getActiveSignalsSnapshot()` builds an object `{ [name]: currentValue }` by calling each registered signal. 
* `restoreSignals(snapshot)` iterates object entries and sets matching signals. 

### Security implication

If you use named signals for devtools/hydration/debugging:

* Any code that can call `getActiveSignalsSnapshot()` can read all named signal values. 
* Any code that can call `restoreSignals()` can mutate named signals (within whatever constraints your app logic has). 

> Warning
> Do not store secrets (tokens, passwords, private user data) in **named** signals if your runtime includes untrusted code or you log snapshots. Named signals are intentionally discoverable. 

### Hardening recommendations

* **Namespace** signal names (e.g. `app.theme`, `router.currentPath`) and keep a clear allowlist.
* Avoid naming security-sensitive state.
* Never call `restoreSignals()` on untrusted JSON (e.g. from a query string or third-party storage) without validation.

### Example: allowlisted snapshot/restore

```js
import { signal, getActiveSignalsSnapshot, restoreSignals } from "./reactivity.js";

const theme = signal("light", { name: "app.theme" });
const locale = signal("en", { name: "app.locale" });
const authToken = signal("SECRET", { name: "auth.token" }); // ⚠️ Avoid naming secrets

// ✅ Snapshot
const all = getActiveSignalsSnapshot();

// ✅ Allowlist only what you actually want to persist
const safeSnapshot = {
  "app.theme": all["app.theme"],
  "app.locale": all["app.locale"],
};

// ✅ Restore only safe keys (restoreSignals ignores unknown names, but you should still validate values)
restoreSignals(safeSnapshot);
```

---

# **10.5 Collection Semantics “Safety”: Map/Set Identity Footguns**

## **10.5.1 Set identity mismatch warnings in dev**

The module includes a dev-only warning for common surprises when mixing refs/signals with identity-based Sets (e.g., storing a ref but querying with its unwrapped value). It warns once per Set instance and temporarily disables tracking while scanning. 

**Why it matters for safety:**
This is not a “security vulnerability”, but it prevents subtle logic bugs that can look like inconsistent state or “phantom membership” in Sets.

> Note
> The warning is gated by `__DEV__` and is not meant to enforce runtime correctness in production. It is a guardrail for developer sanity. 

---

# **10.6 Error Handling, Reporting, and Information Leakage**

Errors in effects/computeds/watchers are funneled through `handleError(err, info)`:

* It attempts to call the plugin hook `"onError"` first. 
* If an `info.onError` callback exists, it’s called and the function returns early. 
* Otherwise it falls back to `console.error("[rawnode-reactive] error", err)`. 

### Security implications

* In production, console logs can expose stack traces, error messages, or data included in thrown errors (depending on what you throw).
* If you want to avoid leaking sensitive data through errors, provide `onError` in options for `effect()`, `watch()`, etc., or install a plugin that handles `onError`.

> Warning
> Don’t throw errors that contain sensitive data (tokens, raw server payloads, PII). This module will log unhandled errors to the console as a last resort. 

### Example: “redacting” plugin logger

```js
import { install } from "./reactivity.js";

const uninstall = install(() => ({
  onError(err, meta) {
    // NOTE: Runtime errors call onError(err) (meta may be undefined).
    // Plugin hook errors call onError(err, { hook, payload }).
    const msg = err instanceof Error ? err.message : String(err);

    // Redact obvious patterns (example only — tailor to your app)
    const redacted = msg.replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/g, "Bearer [REDACTED]");

    // Send to your logger (or no-op in prod)
    console.warn("[reactivity]", redacted, meta ? { hook: meta.hook } : null);
  },
}));

// Later: uninstall();
```

---

# **10.7 Availability Risks (Runaway Updates / Infinite Loops)**

Even though this is “performance-shaped”, it is also an availability concern: a runaway effect loop can degrade the app.

This module’s scheduler uses:

* multiple priority lanes
* slice budgets and back-pressure (e.g. `maxRunsPerSlice`) to reduce long tasks and starvation risks

…but it cannot prevent **logical infinite loops** such as:

* an effect that writes to a signal it reads every time it runs
* a watcher callback that always causes its own dependency to change

### Defensive patterns

* When writing effects, avoid unconditional “read → write same signal” loops.
* Use `untrack()` for writes that must not create reactive feedback loops.
* In complex updates, wrap multiple signal sets in `batch()` to avoid intermediate states triggering cascades.

> Tip
> If you suspect a loop, temporarily install a plugin and log `onEffectSchedule` / `onEffectRun` to locate the hot path, then refactor with `untrack()` or structural guards.

---

# **10.8 Security & Safety Checklist**

Use this as a production review list:

* [ ] **Plugins**: only install trusted/audited plugins. 
* [ ] **Named signals**: don’t name secrets; assume snapshots can expose state. 
* [ ] **restoreSignals()**: never restore from untrusted objects without validation. 
* [ ] **toRaw()**: do not mutate raw state; use for interop and debugging only. 
* [ ] **readonly()**: treat as guardrail, not access control; remember it’s a no-op on already-proxied inputs. 
* [ ] **Errors**: ensure you provide `onError` handlers in production paths where sensitive data might leak. 

---

# **10.9 Summary**

* This module’s primary “security” concerns are **trust boundaries** (plugins), **data exposure** (named signals + snapshots), and **escape hatches** that bypass proxy traps (`toRaw`, `markRaw`). 
* `readonly()` is for ergonomics and safety—not access control—and it does not wrap an already-proxied object. 
* For production hardening, focus on:

  * minimizing privileged extension points
  * controlling what state becomes globally discoverable
  * avoiding raw mutations and silent no-ops

---

Reply: **“Begin Chapter 11”** to continue.
