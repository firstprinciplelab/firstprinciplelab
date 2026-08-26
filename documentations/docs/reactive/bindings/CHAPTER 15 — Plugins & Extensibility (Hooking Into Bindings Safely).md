# **RawNode Reactive — `bindings.js` Documentation**

## **CHAPTER 15 — Plugins & Extensibility (Hooking Into Bindings Safely)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **15.1. Introduction**

`bindings.js` is designed to be **instrumentable and extensible** without forcing you into a framework-wide plugin system or a build step.

This chapter documents the two official extension points you can use to customize behavior and add tooling:

1. **Bindings-local plugins** via `useBindingsPlugin(plugin)` — observe binding lifecycle events safely (never throws).
2. **Custom binder registry** via `registerBinder(matcher, binderFn)` — override/extend what `bind()` does for specific keys (last registered wins).

> Note
> This chapter is based on the production module source (`resources/assets/js/reactive/libs/bindings.js`). 

---

# **15.2. The Two Extension Surfaces (Know Which One You Need)**

## **A) Plugins: Observability (non-invasive)**

Use plugins when you want:

* devtools overlays
* performance timing / metrics collection
* logging of binding activity
* “idle” notifications when the queue drains

Plugins are **observers**: they do not intercept/cancel updates. They are called as side effects and their return values are ignored.

## **B) Custom binders: Behavior (invasive by design)**

Use `registerBinder()` when you want:

* a new binding key convention (e.g. `html`, `toggle:*`, `data:*`)
* to override how a built-in key behaves (example: enforce safe HTML)
* to add integration glue with other subsystems

Custom binders are resolved **before** the built-in routing logic in `bind()`.

---

# **15.3. Plugin System API**

## **15.3.1. `useBindingsPlugin(plugin)`**

### **Signature**

```js
useBindingsPlugin(plugin) -> () => void
```

### **Behavior**

* If `plugin` is not an object, it’s ignored and a no-op disposer is returned.
* Otherwise, the plugin is added to a module-local `Set`, and the returned disposer removes it.
* All plugin hook calls are wrapped in `try/catch` and **never throw** into your app.

### **Hook method names**

A plugin object may provide any of these functions:

* `onBindCreate(payload)`
* `onBindUpdate(payload)`
* `onBindError(payload)`
* `onIdle(payload)`

(Names are invoked dynamically by string key.)

---

# **15.4. Plugin Hook Reference**

## **15.4.1. Hooks table**

| Hook           | When it fires                                       | Payload                               | ✅ Confirmed notes                                                                                                                     |
| -------------- | --------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `onBindCreate` | When a reactive binding is mounted (before updates) | `{ el, key }`                         | Called from `mountReactive()` before the effect is created.                                                                           |
| `onBindUpdate` | After DOM apply runs (inside scheduled DOM work)    | `{ el, key, next, prev, durationMs }` | `durationMs` is measured from *effect evaluation start* to *after apply* → includes queue delay, not just apply time.                 |
| `onBindError`  | If the scheduled apply throws                       | `err` (or any thrown)                 | **Context object is not delivered** as written: `_plugCall()` accepts 2 args, but call site passes 3; the extra arg is ignored by JS. |
| `onIdle`       | When all lanes drain (no pending tasks)             | `{ ts }`                              | Advisory “queue drained” signal (timestamp is `Date.now()`).                                                                          |

> Warning
> **`onBindError` currently receives only the thrown error** (no `{ el, key }` payload), due to the way it is invoked. If you need element/key context for errors, implement it at the binder level (see §15.6) or wrap sources yourself.

---

# **15.5. Real Plugins You’ll Actually Want**

All examples below are **copy/paste runnable** in a browser module environment.

## **15.5.1. Plugin: Log all binds + updates**

### **Scenario**

You want to see which elements/keys are being bound and when they update.

### **Code**

```html
<div id="out"></div>

<script type="module">
  import { signal } from "./effect-shim.js";
  import { bind, useBindingsPlugin } from "./bindings.js";

  const count = signal(0);

  const disposePlugin = useBindingsPlugin({
    onBindCreate({ el, key }) {
      console.log("[bind:create]", key, el);
    },
    onBindUpdate({ key, next, prev, durationMs }) {
      console.log("[bind:update]", key, { prev, next, durationMs });
    },
    onIdle({ ts }) {
      console.log("[bind:idle]", new Date(ts).toISOString());
    },
    onBindError(err) {
      console.error("[bind:error]", err);
    }
  });

  const el = document.querySelector("#out");
  const disposeBind = bind(el, "text", () => `count = ${count()}`);

  // drive updates
  setInterval(() => count.set(count() + 1), 1000);

  // later if needed:
  // disposeBind();
  // disposePlugin();
</script>
```

### **Explanation**

* `bind()` mounts a reactive effect and schedules DOM writes through the bindings scheduler. Your plugin sees `create`, then repeated `update`s, then periodic `idle` calls after queue drain.

### **Gotchas**

* Don’t log every update in production on hot paths—your logger becomes the bottleneck.

---

## **15.5.2. Plugin: Lightweight performance telemetry (by key)**

### **Scenario**

You want aggregate timings by binding key for profiling.

### **Code**

```js
import { useBindingsPlugin } from "./bindings.js";

export function installBindingsPerfPlugin({ sampleEvery = 1 } = {}) {
  const stats = new Map();
  let n = 0;

  const off = useBindingsPlugin({
    onBindUpdate({ key, durationMs }) {
      n++;
      if (sampleEvery > 1 && (n % sampleEvery) !== 0) return;

      const rec = stats.get(key) || { count: 0, totalMs: 0, maxMs: 0 };
      rec.count++;
      rec.totalMs += durationMs;
      rec.maxMs = Math.max(rec.maxMs, durationMs);
      stats.set(key, rec);
    },

    onIdle() {
      // no-op by default; you can render an overlay here
    }
  });

  return {
    off,
    snapshot() {
      const out = [];
      stats.forEach((v, key) => {
        out.push({
          key,
          count: v.count,
          avgMs: v.count ? v.totalMs / v.count : 0,
          maxMs: v.maxMs
        });
      });
      out.sort((a, b) => b.avgMs - a.avgMs);
      return out;
    }
  };
}
```

### **Explanation**

* `durationMs` is computed in `mountReactive()` using a timestamp taken before `get()` and a timestamp taken after `apply()`. Because DOM apply runs later via scheduling, this measurement reflects “end-to-end latency” (compute + queue + apply).

### **Best practices**

* Use `sampleEvery` when bindings are very hot (class/style updates).
* Use `onIdle` to flush metrics to your UI only when the queue drains.

---

## **15.5.3. Plugin: Error capture (with realistic expectations)**

### **Scenario**

You want to surface binding errors to a centralized reporter.

### **Code**

```js
import { useBindingsPlugin } from "./bindings.js";

export function installBindingsErrorPlugin(report) {
  const off = useBindingsPlugin({
    onBindError(err) {
      try {
        report(err);
      } catch {
        // swallow by design; plugins never throw
      }
    }
  });
  return off;
}
```

### **Important limitation (✅ confirmed)**

As written, the plugin system does not pass `{ el, key }` into `onBindError`. Only the error object is passed to the hook call.

**Workaround pattern:** wrap the binding source in your own try/catch so you can enrich the error with context before it’s thrown.

---

# **15.6. Custom Binders with `registerBinder()`**

## **15.6.1. What `registerBinder()` really does**

### **Signature**

```js
registerBinder(matcher, binderFn) -> () => void
```

### **Matcher types**

| Matcher type | Example                            | Meaning            |
| ------------ | ---------------------------------- | ------------------ |
| `string`     | `"text"`                           | Exact match on key |
| `RegExp`     | `/^attr:/`                         | `test(key)`        |
| `function`   | `(key) => key.startsWith("data:")` | Any predicate      |

✅ Resolution is “**last registered wins**” because lookup scans the registry from the end.

### **Binder function signature**

```js
binderFn(el, key, get, opts) -> disposer()
```

* `get()` is always a function (the module wraps non-functions into getters).
* `opts` is the same object passed into `bind()`
* You must return a disposer (cleanup). The system will not auto-track it for you.

---

## **15.6.2. Recipe: Add a safe `html` binder (escape by default)**

### **Scenario**

You want `bind(el, "html", source)` to behave like the directives layer: default to safe text, only allow HTML when explicitly marked unsafe.

> Note
> The directives layer exposes `htmlUnsafe()` which returns `{ __htmlUnsafe: true, html: string }`.

### **Code**

```js
import { bind, registerBinder } from "./bindings.js";
import { htmlUnsafe } from "./directives.js";

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

// Register AFTER module load so it wins.
const unregister = registerBinder("html", (el, _key, get, opts) => {
  return bind(el, "innerHTML", () => {
    const v = get();
    if (v && v.__htmlUnsafe === true) return String(v.html);
    // escape + render as HTML text
    return escapeHtml(v == null ? "" : v);
  }, opts);
});

// Example usage:
const dangerous = `<img src=x onerror=alert(1)>`; // don't do this
// bind(el, "html", dangerous); // would be escaped
// bind(el, "html", htmlUnsafe(dangerous)); // would inject (explicit opt-in)
```

### **Why this works**

* `bind()` checks the **local binder registry first**, so your `"html"` key becomes a first-class binding target.
* Without this override, binding to `"innerHTML"` would set the property directly, which is unsafe by default.

---

## **15.6.3. Recipe: Override `innerHTML` directly (hardening)**

If you want **zero accidental `innerHTML` writes**, you can harden the default by overriding `innerHTML`:

```js
import { bind, registerBinder } from "./bindings.js";

const unregister = registerBinder("innerHTML", (el, _key, get, opts) => {
  // Force safe behavior: always render as text
  return bind(el, "textContent", () => String(get() ?? ""), opts);
});
```

This prevents accidental `bind(el, "innerHTML", "...")` from becoming executable HTML.
✅ The default fallback would otherwise write the property if it exists.

---

## **15.6.4. Recipe: Fix `<select multiple>` array semantics for `prop:value`**

### **What the code says (✅ confirmed)**

`prop()` contains a specialized `<select multiple>` branch — but it appears **unreachable** because the general `name === "value"` branch returns earlier.

### **Practical guidance**

* If you need robust multi-select modeling, prefer the directives `r-model` path (it explicitly supports multi-select arrays).

### **If you *must* do it via `bindings.js`: custom binder**

```js
import { registerBinder } from "./bindings.js";
import { effect } from "./effect-shim.js";

// Override just prop:value
const unregister = registerBinder(/^prop:value$/, (el, _key, get) => {
  const stop = effect(() => {
    const v = get();

    // Multi-select array support
    if (typeof HTMLSelectElement !== "undefined"
        && el instanceof HTMLSelectElement
        && el.multiple === true
        && Array.isArray(v)) {
      const set = new Set(v.map(String));
      for (let i = 0; i < el.options.length; i++) {
        el.options[i].selected = set.has(String(el.options[i].value));
      }
      return;
    }

    // Default fallback
    el.value = (v == null) ? "" : String(v);
  });

  return () => { try { stop(); } catch {} };
});
```

> Warning
> This workaround uses `effect()` directly, so it does **not** use `bindings.js`’s time-sliced scheduler for DOM writes. Use it only when needed.

---

# **15.7. Scheduler Tuning for Extensions**

Extensions are often where performance goes to die. `bindings.js` gives you a *single knob* to keep the UI responsive:

## **15.7.1. `setBindingScheduler({ mode, sliceMs, defaultPriority })`**

* `mode`: `"microtask" | "raf" | "idle"` (idle only if `requestIdleCallback` exists)
* `sliceMs`: integer time slice budget (defaults to 7ms, and can be inherited from directives policy)
* `defaultPriority`: `"high" | "normal" | "low"`

Example:

```js
import { setBindingScheduler } from "./bindings.js";

// Prefer rAF for smoother visual batching
setBindingScheduler({
  mode: "raf",
  sliceMs: 8,
  defaultPriority: "normal"
});
```

✅ DOM work is drained lane-by-lane and wrapped in `deferEffects()` so reactive flush coalesces after DOM writes.

---

# **15.8. Edge Cases & Gotchas**

## **15.8.1. Plugin hooks cannot break the app (by design)**

All plugin hook calls are swallowed on error and won’t throw into your runtime.

## **15.8.2. `onBindError` lacks context**

As covered earlier: `onBindError(err)` receives only the thrown value (no `{ el, key }`).

## **15.8.3. RegExp matchers can be stateful**

If you register a `RegExp` with the `g` flag, `.test()` advances `lastIndex`, which can cause flaky matching across calls. (`findLocalBinder()` calls `m.test(key)` directly.)

Best practice:

* Don’t use `g` on binder regexes.

## **15.8.4. UMD global is idempotent**

When loaded via `<script>`, the module publishes `globalThis.rawnodeReactiveBindings` once and won’t overwrite if it already exists.

---

# **15.9. Summary**

By design, `bindings.js` gives you **two clean extension levers**:

* **Plugins** (`useBindingsPlugin`) for safe observability: create/update/error/idle signals without risking app stability.
* **Custom binders** (`registerBinder`) for behavioral extensions and hardening: add keys, override dangerous defaults like `innerHTML`, or patch niche semantics in your app layer.

---

## **CHAPTER 15 COMPLETE ✅**

Reply: **“Begin Chapter 16”** to continue.
