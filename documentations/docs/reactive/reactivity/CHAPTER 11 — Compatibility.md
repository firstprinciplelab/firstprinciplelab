# **RawNode Reactive — `reactivity.js` Documentation**

## **CHAPTER 11 — Compatibility**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Compatibility Targets (What This Module Is Designed To Run On)**

`resources/assets/js/reactive/libs/reactivity.js` is written to be **zero-dependency** and **environment-tolerant** by design.

### ✅ Confirmed

* It uses a **global shim** to work across `globalThis`, `window`, and Node’s `global`.
* Its scheduler prefers `requestIdleCallback` when available, otherwise `requestAnimationFrame`, otherwise `setTimeout` (via a fallback `requestAnimationFrame` shim).
* Microtask scheduling uses `queueMicrotask` when available, otherwise `Promise.resolve().then(...)` (with a guarded `.catch`).
* “Dev mode” auto-detection is guarded and works in:

  * Node-like environments via `process.env.NODE_ENV` (if present),
  * browsers via `globalThis.__RAWNODE_DEV__`,
  * browsers via a **localhost heuristic** (`location.hostname`) — all wrapped in `try/catch` so missing globals do not crash the module.

### ⚠️ Needs verification

The header comment says:

> “Build-free: ESM exports below; IIFE/UMD wrapper follows at end.”

In the provided source, the file clearly uses **ES module exports** (`export function ...`). If an IIFE/UMD wrapper exists in your repository, it is not visible in the excerpts retrieved here. Treat “script-tag UMD usage” as **not guaranteed** unless you confirm the wrapper exists in your exact deployed build artifact.

---

# **2. JavaScript Feature Requirements**

This module is “modern JS” by necessity. Some features are required **at import/evaluation time**, others are required only if you use certain APIs.

## **2.1 Hard requirements (module must be able to load)**

The module constructs multiple weak containers at module scope (for dev tracking/caches), which means these must exist **just to import the module**:

| Feature      | Why it’s required                         | Evidence                                                                         |
| ------------ | ----------------------------------------- | -------------------------------------------------------------------------------- |
| `WeakSet`    | dev weak-tracking registries              | `new WeakSet()` is used for `ALL_SIGNALS`, `ALL_COMPUTEDS`, `ALL_EFFECTS`        |
| `WeakMap`    | proxy caches / dep stores                 | proxy/ref caches use `new WeakMap()` in multiple places                          |
| `Map`, `Set` | core registries + dependency sets         | signals/computeds/effects store subscribers in `Set`, global registry uses `Map` |
| `Symbol`     | internal keys (`RAW`, iterate keys, etc.) | iterators and internal markers use `Symbol(...)` and `Symbol.iterator`           |
| `Promise`    | microtask fallback                        | `Promise.resolve().then(...)` fallback for microtasks                            |

> **Note**
> If you need to support environments without `WeakMap` / `WeakSet` (very old browsers), this module cannot be imported without shimming those features.

## **2.2 Conditional requirements (only needed for certain APIs)**

| Feature               | Needed for                                                                                                                   | What happens if missing                                                                                                             |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `Proxy`               | `reactive()`, `readonly()`, `shallowReactive()`, `shallowReadonly()`, collection proxies, `proxyMapRefs()`, `proxySetRefs()` | Those APIs will throw when invoked (they instantiate `new Proxy(...)`). Proxy is used for both objects and Map/Set instrumentation. |
| `Reflect`             | proxy traps (get/set/defineProperty/etc.)                                                                                    | Proxy-based APIs depend on `Reflect.*` calls inside traps; without `Reflect`, those APIs will fail at runtime.                      |
| `queueMicrotask`      | scheduling optimization                                                                                                      | Falls back to a Promise microtask safely.                                                                                           |
| `requestIdleCallback` | smoother scheduling under load                                                                                               | Falls back to rAF/timeout automatically.                                                                                            |
| `performance.now`     | better scheduler timing                                                                                                      | Falls back to `Date.now()` automatically.                                                                                           |

---

# **3. Browser Compatibility**

## **3.1 Modern browsers (recommended)**

This module expects **modern evergreen browsers** because it relies on:

* ES modules (`export ...`)
* `Proxy`, `WeakMap`, `WeakSet`, `Map`, `Set`, `Symbol`, `Promise`

### Scheduler behavior in browsers

* If `requestIdleCallback` exists, it will be used for yielding between work slices.
* Otherwise, the scheduler yields via `requestAnimationFrame`.
* If rAF doesn’t exist, `_raf` falls back to `setTimeout(fn, 0)`.

> Tip
> On low-end devices, the `requestIdleCallback` path typically keeps the UI more responsive, but the engine remains functional without it.

## **3.2 Legacy browsers**

### ❌ Browsers without `Proxy` / `WeakMap` / `WeakSet`

* **No reliable support**.
* `WeakMap`/`WeakSet` are required at import-time (so the file cannot even load without them).

### Partial fallback strategy (only if you can load the module)

If you somehow have `WeakMap`/`WeakSet` but do not have `Proxy`:

* You *may* still use `signal()`, `effect()`, `computed()`, scheduling utilities, etc.
* You must avoid proxy-based APIs:

  * `reactive()` and family
  * collection proxies
  * `ref()` with **object values** (because it wraps objects with `reactive(...)`)

---

# **4. SSR / Node Compatibility**

## **4.1 SSR-safe by design (no DOM required)**

This file does not depend on `document` or DOM APIs. Instead it:

* selects `_g` from `globalThis` / `window` / `global`, safely
* uses timer/scheduler primitives (`setTimeout`, optional rAF/idle callback)
* guards browser-only globals like `location` in `try/catch`

This makes it suitable for:

* Node SSR rendering
* pre-rendering
* hydration pipelines (as a reactive engine beneath a renderer)

## **4.2 Dev-mode detection in Node**

Dev mode detection checks `process.env.NODE_ENV !== "production"` if `process.env.NODE_ENV` exists and is a string—but it’s wrapped in `try/catch`, so it won’t crash in runtimes where `process` is absent.

### Minimal Node ESM smoke test

```js
// node --input-type=module
import { signal, effect, nextTick } from "./reactivity.js";

const count = signal(0);
effect(() => {
  console.log("count =", count());
});

count.set(1);

// nextTick resolves after scheduler reaches idle (or immediately if no work)
await nextTick();
console.log("idle reached");
```

> Note
> `nextTick()` resolves immediately on the next microtask if the scheduler is already idle; otherwise it resolves when the scheduler drains all queued work (by design).

---

# **5. Web Workers & Non-Window Runtimes**

Because `_g` prefers `globalThis` when available and falls back to `setTimeout` if rAF is missing, this module is typically compatible with:

* Web Workers
* Service Workers (subject to your bundling/module format)
* other JS runtimes that provide ES built-ins

### What to watch for

* Many Workers do not provide `requestAnimationFrame`. The scheduler will fall back cleanly.
* `requestIdleCallback` is usually absent. That’s fine; it is optional.
* `Proxy` must exist if you use proxy-based reactivity.

---

# **6. Multi-Realm Compatibility (iframes, multiple globals)**

Some logic uses `instanceof Map` / `instanceof Set` checks for collection detection and traversal.

In multi-realm scenarios (e.g., Maps created in an iframe), `instanceof Map` can fail because each realm has its own `Map` constructor.

### Practical guidance

* Prefer to keep reactive state and collections **within one realm**.
* If you must cross realms:

  * treat cross-realm Maps/Sets as plain objects from the engine’s perspective (collection instrumentation may not apply),
  * avoid relying on deep `watch(..., { deep: true })` to traverse cross-realm Map/Set structures (it uses `instanceof`).

---

# **7. WordPress & RawNode Integration Notes**

This module is compatible with “hosted script environments” (including WordPress pages) **as long as the runtime supports modern JS features** and you load it in a format the browser can parse.

### ✅ Confirmed

* It is written as an ES module (`export function ...`) in the provided source and should be loaded via module-aware tooling or `<script type="module">` style usage. (The presence of ESM exports is explicit throughout the file.)

### ⚠️ Needs verification: “no-module / script-tag mode”

The file header mentions an “IIFE/UMD wrapper”, but that wrapper was not visible in the excerpts here. If you need WordPress-style `<script src="..."></script>` inclusion without modules:

* verify your shipped build actually contains a UMD global export,
* otherwise, bundle/transpile to your target (or use `<script type="module">`).

---

# **8. Compatibility Self-Test Snippet**

This is a quick “can this runtime load and use everything?” check.

```js
export function assertReactivityCompat() {
  const required = [
    ["Map", typeof Map !== "undefined"],
    ["Set", typeof Set !== "undefined"],
    ["WeakMap", typeof WeakMap !== "undefined"],
    ["WeakSet", typeof WeakSet !== "undefined"],
    ["Symbol", typeof Symbol !== "undefined"],
    ["Promise", typeof Promise !== "undefined"],
  ];

  const missingHard = required.filter(([, ok]) => !ok).map(([name]) => name);
  if (missingHard.length) {
    throw new Error(
      `[reactivity.js] Missing hard requirements: ${missingHard.join(", ")}`
    );
  }

  // Optional / feature-scoped
  const optional = [
    ["Proxy (needed for reactive()/readonly())", typeof Proxy !== "undefined"],
    ["Reflect (needed for Proxy traps)", typeof Reflect !== "undefined"],
    ["queueMicrotask (nice-to-have)", typeof queueMicrotask !== "undefined"],
  ];

  return {
    ok: true,
    optional: Object.fromEntries(optional.map(([k, ok]) => [k, ok])),
  };
}
```

---

# **9. Summary**

* **Import-time requirements:** `WeakMap`, `WeakSet`, `Map`, `Set`, `Symbol`, `Promise` must exist. The module uses weak registries/caches immediately.
* **Proxy-based features:** `reactive()` (and friends) depend on `Proxy` and `Reflect`. Collection instrumentation also uses `Proxy` and iterator symbols.
* **Scheduling is resilient:** it uses best-effort `requestIdleCallback` / `requestAnimationFrame` with safe fallbacks to `setTimeout` and Promise microtasks.
* **SSR/Node friendliness:** no DOM dependency; browser-only globals are guarded.

---

Reply: **“Begin Chapter 12”** to continue.
