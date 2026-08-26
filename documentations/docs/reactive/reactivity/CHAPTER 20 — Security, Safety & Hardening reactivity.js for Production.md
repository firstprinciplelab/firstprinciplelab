# **RawNode Reactive — `resources/assets/js/reactive/libs/reactivity.js` Documentation**

## **CHAPTER 20 — Security, Safety & Hardening `reactivity.js` for Production**

*(Production-Grade, Enterprise-Level Documentation)*

---

`reactivity.js` is not a DOM renderer. It’s a **fine-grained reactive runtime** that executes your functions (effects, computed getters, watchers), schedules them cooperatively, and optionally instruments the system via a plugin bus.

That means your “security posture” here is less about XSS and more about:

* **Code execution boundaries** (what runs, when, and under what trust assumptions)
* **Data exposure surfaces** (plugins, named-signal snapshots)
* **Safe state boundaries** (readonly/toRaw, raw mutation bypass)
* **Denial-of-service / runaway graph safety** (infinite loops, scheduling storms)
* **SSR/multi-request isolation hazards** (module-level globals + context stacks)

This chapter is a pragmatic hardening guide, based strictly on the behaviors implemented in this module.

---

# **20.1 What `reactivity.js` Guarantees (and What It Explicitly Does Not)**

### ✅ Confirmed guarantees (from source behavior)

* **Zero external dependencies**: the module does not import third-party code.
* **No string evaluation**: there is no `eval()`/`new Function()` style execution surface provided by this module.
* **Errors from user callbacks are contained**:

  * Effects, watchers, computed evaluation, scheduled tasks, and `nextTick()` callbacks are wrapped in `try/catch` and routed to a shared error funnel.
* **Plugin failures do not crash the runtime**:

  * Hook failures are swallowed; the runtime continues running.

### ⚠️ Not provided (by design)

* **No sandboxing / isolation**: if you pass untrusted code into `effect()`, `computed()`, `watch()`, etc., it runs with full JS privileges.
* **No security boundary via `readonly()`**:

  * `readonly()` prevents mutation *through that proxy*, but the raw target can still be mutated if leaked (see §20.6).
* **No validation of snapshot restore input**:

  * `restoreSignals(snapshot)` accepts any object and sets any matching named signal.

> **Warning**
> Treat `reactivity.js` as a **trusted application runtime**, not a secure execution container.

---

# **20.2 Attack Surface Overview (Production Threat Model)**

| Surface                            | Risk Type                                 | How It Manifests                                                                                        | APIs / Mechanism                                                       | Hardening Strategy                                                                         |
| ---------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| User callbacks                     | Arbitrary code execution                  | Your effect/getter/watch callback runs; can do anything JS can do                                       | `effect()`, `computed()`, `watchEffect()`, `watch()`, `nextTick()`     | Only run trusted app code; wrap sensitive logic; avoid running user-supplied functions     |
| Plugin bus                         | Data exfiltration + mutation              | Plugin sees signal nodes and next values; can log/ship data; can mutate node internals                  | `install()` hooks                                                      | Only install trusted plugins; treat plugins as privileged; audit hook usage                |
| Named signals registry             | Secret leakage + state injection          | Named signals can be snapshotted/restored; snapshot may expose sensitive data                           | `signal(...,{name})`, `getActiveSignalsSnapshot()`, `restoreSignals()` | Don’t name secrets; whitelist keys; never restore from untrusted input                     |
| `toRaw()` escape hatch             | Integrity bypass                          | Mutating raw objects bypasses proxy triggers; state becomes inconsistent                                | `toRaw()`, proxy internals                                             | Don’t leak raw references; treat as “advanced escape hatch” only                           |
| `readonly()`                       | False sense of safety                     | Writes silently do nothing through readonly proxy; raw may still mutate elsewhere                       | `readonly()`, `shallowReadonly()`                                      | Use for developer ergonomics, not security; avoid passing readonly across trust boundaries |
| Reactive proxy + untrusted objects | Prototype pollution / getter side effects | Reading a property can trigger getters with side effects; writing can set `__proto__` keys if you do it | `reactive()` + normal JS semantics                                     | Sanitize untrusted JSON; never blindly merge into reactive objects                         |

---

# **20.3 “Untrusted Code” Rule: Effects/Computeds/Watchers Execute Immediately (Sometimes Later, But Always Fully)**

### Where code executes

Your functions run in these contexts:

* **Signal writes** may immediately schedule effects/computeds.
* **Effects** run either:

  * synchronously (`effect(fn, _, { sync: true })`), or
  * via the cooperative scheduler (default).
* **Computed getters** execute lazily on read when dirty.
* **Watch callbacks** run in a controlled job, optionally `post`-flushed using `nextTick()`.

### Security implication

If a third party can supply:

* an effect function,
* a computed getter,
* a watch callback,
* a plugin hook,

…they effectively have “run arbitrary JS” privileges in your app.

> **Warning**
> Do **not** treat reactive callbacks as “configuration.” They are executable code.

### Hardening pattern: keep side effects explicit and centralized

```js
import { signal, effect, untrack } from "./reactivity.js";

// ✅ Safe-ish pattern: effects only call your internal, audited functions.
const session = signal({ userId: "u1", token: "SECRET" });

effect(() => {
  const s = session();

  // Keep sensitive logic in internal code paths.
  untrack(() => auditSessionAccess(s.userId));
});

function auditSessionAccess(userId) {
  // ...your controlled side-effect logic
}
```

---

# **20.4 Plugin Bus Hardening: Treat Plugins as Privileged Instrumentation**

`install(plugin)` registers a plugin globally. Plugins can be:

1. a **plain object** with hook methods
2. a **factory function** that is called and expected to return an object-like plugin

## **20.4.1 Hook surface (data exposure map)**

The plugin system is powerful because it is close to internals.

Here are the hooks this module advertises and triggers:

| Hook               | Payload Shape             | What It Exposes                | Why It Matters                                       |
| ------------------ | ------------------------- | ------------------------------ | ---------------------------------------------------- |
| `onSignalCreate`   | `{ node }`                | Signal node (includes `value`) | Plugin can observe initial state                     |
| `onSignalSet`      | `{ node, next, forced? }` | New value and signal node      | Plugin can see sensitive values                      |
| `onEffectSchedule` | `{ task, lane }`          | Scheduled runner + lane index  | Profiling; also reveals scheduling patterns          |
| `onEffectRun`      | `{ node }`                | Effect node internals          | Observability; can infer app behavior                |
| `onEffectDispose`  | `{ node }`                | Disposed effect node           | Debugging lifecycle                                  |
| `onComputeStart`   | `{ node }`                | Computed node                  | Profiling                                            |
| `onComputeEnd`     | `{ node }`                | Computed node (now updated)    | Profiling; may reveal `_value` if inspected          |
| `onIdle`           | `{ at }`                  | Timestamp                      | “Scheduler idle” instrumentation                     |
| `onError`          | `err` *(single argument)* | Error object only              | Global error signal, but without structured metadata |

> **Note**
> Hook handlers are invoked with **one payload argument**.
> The runtime *attempts* to pass extra info in some places, but the hook call site only forwards a single payload value.

## **20.4.2 Plugin errors are isolated (but that can hide failures)**

A plugin hook throwing does **not** break the runtime. This is good for resilience, but it also means plugin failures can be silent.

### Production-safe plugin pattern: aggregate, redact, and flush on idle

```js
import { install } from "./reactivity.js";

const off = install({
  onSignalSet({ node, next }) {
    // 🚫 Never log raw secrets in production
    if (node?.name === "authToken") return;

    // ✅ Aggregate metrics instead
    metrics.signalSets++;
  },
  onIdle() {
    // ✅ Flush aggregated metrics once the scheduler is idle
    if (metrics.signalSets > 0) {
      sendMetrics({ signalSets: metrics.signalSets });
      metrics.signalSets = 0;
    }
  },
  onError(err) {
    // ✅ Redact error messages if needed (app policy)
    reportError(sanitizeError(err));
  },
});

const metrics = { signalSets: 0 };

function sendMetrics(payload) {
  // your analytics pipeline
}

function reportError(err) {
  // your error pipeline
}

function sanitizeError(err) {
  return {
    name: String(err?.name || "Error"),
    message: "redacted",
  };
}

// Later, if needed:
off();
```

> **Warning**
> Plugins can observe signal values (`onSignalSet`) by design.
> Only install plugins you fully trust and audit.

---

# **20.5 Named Signals + Snapshot/Restore: Powerful Debug Feature, Potential Data Leak**

This module includes a **global named-signal registry**:

* When you create a signal with `signal(initial, { name: "…" })`, that signal getter is stored in a global `Map`.
* `getActiveSignalsSnapshot()` reads **all named signals** and returns `{ [name]: value }`.
* `restoreSignals(snapshot)` sets any registry matches from the object entries.

## **20.5.1 The risk: accidental secret exposure**

If you name a signal that contains:

* auth tokens
* PII
* server secrets embedded in hydration state

…then `getActiveSignalsSnapshot()` becomes a “dump my secrets” API.

### ✅ Safe rule: never name secrets

```js
import { signal } from "./reactivity.js";

// ✅ Fine: public-ish app state
const theme = signal("dark", { name: "ui.theme" });

// 🚫 Risky: don’t do this
const authToken = signal("SECRET_TOKEN", { name: "auth.token" });
```

## **20.5.2 The risk: untrusted restore input becomes state injection**

`restoreSignals(snapshot)` does not validate:

* key whitelist
* value types
* expected ranges

So: **never restore from untrusted input** (URL params, localStorage without validation, third-party postMessage, etc.).

### Hardening pattern: whitelist + validate before restore

```js
import { restoreSignals } from "./reactivity.js";

const ALLOWED = new Set(["ui.theme", "router.path", "ui.locale"]);

export function safeRestoreSignals(snapshot) {
  if (!snapshot || typeof snapshot !== "object") return;

  const filtered = {};
  for (const [k, v] of Object.entries(snapshot)) {
    if (!ALLOWED.has(k)) continue;

    // Minimal validation example:
    if (k === "ui.theme" && v !== "light" && v !== "dark") continue;
    filtered[k] = v;
  }

  restoreSignals(filtered);
}
```

> **Warning**
> If you restore from untrusted input, you are effectively letting attackers mutate your live reactive state.

## **20.5.3 Operational risk: registry growth**

The registry is global and string-keyed. If you dynamically generate many names, the Map can grow indefinitely.

**Production rule:** only name a small, stable set of signals.

---

# **20.6 `toRaw()` / `markRaw()` / `readonly()`: Safety Boundaries vs Security Boundaries**

## **20.6.1 `toRaw()` is an escape hatch (integrity bypass)**

`toRaw(proxy)` returns the underlying raw object (or returns the value if it’s not a proxy). This is useful for:

* comparing identity
* passing raw values into libraries that don’t like proxies
* avoiding tracking while inspecting state

But it also means:

* code can mutate the raw object without triggering reactive updates
* “readonly protection” can be bypassed if raw is leaked

### Hardening rule

> **Warning**
> Never pass `toRaw(state)` across a trust boundary (plugins, extensions, untrusted components).
> If someone can mutate your raw object, they can silently desync your app.

## **20.6.2 `markRaw()` prevents reactivity (safe, but can hide changes)**

`markRaw(obj)` marks an object to skip proxying.

Good for:

* large immutable objects
* class instances / exotic objects you don’t want proxied
* third-party instances (e.g., a Date-like object, SDK client, etc.)

But it also means:

* updates won’t trigger reactivity
* watchers depending on its internals won’t re-run

### Pattern: only mark raw for objects you truly treat as immutable

```js
import { reactive, markRaw } from "./reactivity.js";

const state = reactive({
  sdk: markRaw(createSdkClient()), // ✅ safe if you treat it as non-reactive
});

function createSdkClient() {
  return { call() {} };
}
```

## **20.6.3 `readonly()` prevents writes through the proxy (but is not a security shield)**

`readonly(obj)` returns a proxy that refuses mutations.

However:

* writes are **silently ignored** (they don’t throw)
* raw mutation is still possible if the raw object is accessible

**Use `readonly()` to prevent accidental writes by trusted code**, not to secure against hostile code.

---

# **20.7 Context API Safety: Stack-Based Values Can Leak Across Boundaries If You Don’t Pop**

`createContext(defaultValue)` returns an object shaped like:

```js
{ _default: any, _stack: [] }
```

`provide(ctx, value)` pushes to `_stack`, and `useContext(ctx)` returns the top of stack (or default).

## The risk

This module does **not** provide an `unprovide()` / `pop()` helper.

So if you do:

* `provide(ctx, value)`
* then forget to pop
* or reuse the same context across multiple “sessions” (SSR requests, multiple roots)

…you can leak values across unrelated execution.

### Hardening pattern: always pop in a `finally`

```js
import { createContext, provide, useContext } from "./reactivity.js";

const UserCtx = createContext({ id: null });

export function withUser(user, fn) {
  provide(UserCtx, user);
  try {
    return fn();
  } finally {
    // ✅ Manual stack cleanup (supported because ctx shape is explicit)
    UserCtx._stack.pop();
  }
}

withUser({ id: "u1" }, () => {
  console.log(useContext(UserCtx).id); // "u1"
});
```

> **Warning**
> In SSR-like environments, stack leaks can become cross-request data exposure.
> Always treat context stacks as **scoped resources** that must be cleaned up.

---

# **20.8 Denial-of-Service & Runaway Graph Safety (Scheduling Storms, Infinite Loops)**

This module includes several mitigations:

### ✅ Built-in mitigations

* **Task de-duplication**: lane queues are `Set`s; scheduling the same runner repeatedly before it runs won’t enqueue duplicates.
* **Cooperative slicing**:

  * normal/low lanes run with a time budget
  * work yields via `requestIdleCallback` (if available) or `requestAnimationFrame` fallback
* **Back-pressure guard**: per-slice run counts are bounded.

### What it cannot protect you from

* **Infinite synchronous loops inside your own callbacks**
* **Effects that constantly write signals they read** (self-triggering oscillation)
* **Heavy work per effect run** (expensive JSON stringify, deep traversal, large DOM work outside this module)

### Hardening checklist

* Use `batch()` for clustered writes.
* Prefer equality checks (`equals`) for high-frequency signals.
* Prefer transitions (`startTransition`) for non-urgent updates.
* Avoid self-triggering patterns:

```js
import { signal, effect } from "./reactivity.js";

const n = signal(0);

// 🚫 Dangerous: this can oscillate endlessly depending on logic.
effect(() => {
  n.set(n() + 1);
});
```

---

# **20.9 Error Handling & PII Hygiene: Don’t Leak Secrets to Console/Error Pipelines**

This module’s error funnel ultimately logs:

* `console.error("[rawnode-reactive] error", err)` as a last resort.

Hardening options:

* Provide `opts.onError` for effects/watchers you consider sensitive.
* Wrap computed getters if you need redaction (computed does not take an `onError` option here).

### Example: redacted effect error handling

```js
import { effect } from "./reactivity.js";

effect(
  () => {
    // ...code that may throw
    throw new Error("Contains sensitive context");
  },
  null,
  {
    onError(err) {
      // ✅ prevent default console path (the runtime returns early after calling onError)
      reportError({ message: "redacted", name: String(err?.name || "Error") });
    },
  }
);

function reportError(payload) {
  // your pipeline
}
```

> **Note**
> A plugin `onError(err)` hook can see errors too, but it receives **only the error object** (no structured metadata payload).

---

# **20.10 XSS / HTML Injection: Not Applicable Here (But Still Your App’s Responsibility)**

✅ Confirmed: `reactivity.js` does not inject HTML, set `innerHTML`, or touch DOM APIs.

However:

* Reactive state often *drives* DOM updates elsewhere.
* If another layer turns state strings into HTML, **that layer** must handle XSS hardening.

This module’s role is strictly:

* state tracking
* scheduling
* proxying objects/collections

---

# **20.11 Summary (Production Hardening Rules)**

### ✅ Safe-by-design traits

* Zero dependency surface area
* Cooperative scheduling to avoid long-task freezes
* Global plugin errors are isolated so runtime stays alive
* Escape hatches (`toRaw`, `markRaw`) are explicit

### 🚧 Your production responsibilities

* Treat plugins as privileged; never install untrusted plugins
* Don’t name signals that contain secrets
* Never call `restoreSignals()` on untrusted snapshot input
* Avoid leaking `toRaw()` references across boundaries
* Clean up context stacks by popping values (especially in SSR-like flows)
* Keep reactive callbacks small, fast, and predictable to prevent DoS via heavy work

---

# 🎉 **CHAPTER 20 COMPLETE**

Reply: **“Begin Chapter 21”** to continue.
