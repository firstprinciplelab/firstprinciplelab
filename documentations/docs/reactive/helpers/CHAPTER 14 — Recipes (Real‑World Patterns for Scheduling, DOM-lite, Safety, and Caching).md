# **RawNode Reactive — `resources/assets/js/reactive/libs/helpers.js` Documentation**

## **CHAPTER 14 — Recipes (Real‑World Patterns for Scheduling, DOM-lite, Safety, and Caching)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter is a cookbook: **practical, copy/paste patterns** built directly on `helpers.js`.

These recipes are intentionally scoped to what this module actually provides:

* Cooperative scheduling (`timeSlice`, `withBudget`, `raf`, `idle`, `microtask`, `nextFrame`)
* DOM-lite binding and delegation (`qs`, `qsa`, `on`, `delegate`)
* Safety primitives (`escapeHtml`, `escapeAttr`, `safeUrl`)
* Small caches (`LRU`, `Ring`, `memoWeak`, `once`)
* Timing utilities (`sleep` / `wait`, `measure`)

> Note
> Recipes that integrate with routers, directives, or rendering engines include minimal stubs so they remain runnable without documenting other modules.



---

# **2. Recipe Index**

1. **Time-sliced large loop (UI-safe)**
2. **Chunked list “renderer” pattern**
3. **Idle-mode background warming (best-effort)**
4. **After-paint DOM measurement (double rAF)**
5. **SPA link interception (delegate + safeUrl + passive control)**
6. **Abortable delay / cancellation pattern**
7. **Deterministic debug tracing (Ring + stableStringify)**
8. **Per-element lazy initialization (once + memoWeak)**
9. **Bounded cache for compiled artifacts (LRU)** *(bonus)*

---

# **3. Recipe 1 — Time-sliced large loop (UI-safe)**

## **Scenario**

You need to process a large dataset (10k–1M items) without freezing the UI.

## **Code (copy/paste)**

```js
import { timeSlice } from "./helpers.js";

function* processItems(items) {
  for (let i = 0; i < items.length; i++) {
    // ✅ do small chunk of work
    items[i].score = items[i].value * 2;

    // ✅ yield occasionally (tune this)
    if ((i % 500) === 0) yield;
  }
  return items.length;
}

const items = Array.from({ length: 200_000 }, (_, i) => ({ value: i }));

const count = await timeSlice(processItems(items), { mode: "raf", sliceMs: 7 });
console.log("Processed:", count);
```

## **Explanation**

* `timeSlice()` advances a generator by calling `.next()` repeatedly until `sliceMs` is exceeded, then yields (by `mode`) and continues.
* The generator’s body must do the real work; `yield` marks safe “pause points”.

## **Gotchas + best practices**

* **Yield frequency matters:** too rare → still freezes; too frequent → slower total completion.
* **Use `mode: "raf"` for UI work:** it yields to frames when possible.
* **Don’t pass an array of thunks expecting auto-execution.** `timeSlice()` advances iterators; it doesn’t invoke yielded values.



---

# **4. Recipe 2 — Chunked list “renderer” pattern (minimal DOM)**

## **Scenario**

You want to append many DOM nodes, but keep the main thread responsive.

## **Code (copy/paste)**

```js
import { timeSlice, qs, hasDoc } from "./helpers.js";

function* appendMany(container, rows) {
  for (let i = 0; i < rows.length; i++) {
    const el = document.createElement("div");
    el.textContent = rows[i];
    container.appendChild(el);

    // yield every N inserts
    if ((i % 200) === 0) yield;
  }
  return rows.length;
}

if (hasDoc()) {
  const app = qs(document, "#app");
  const rows = Array.from({ length: 20_000 }, (_, i) => `Row ${i}`);

  const inserted = await timeSlice(appendMany(app, rows), { mode: "raf", sliceMs: 8 });
  console.log("Inserted:", inserted);
}
```

## **Explanation**

* This is the simplest “cooperative renderer”: build nodes, append in chunks, yield periodically.
* It’s intentionally framework-neutral.

## **Gotchas + best practices**

* Creating many nodes still costs memory. If you don’t need them all at once, consider virtualization.
* Yield based on real cost (e.g., `i % 50` for heavier nodes).
* In SSR/no DOM, `hasDoc()` prevents calling DOM APIs.



---

# **5. Recipe 3 — Idle-mode background warming (best-effort)**

## **Scenario**

You want to warm a cache / precompute data “when the browser has time”.

## **Code (copy/paste)**

```js
import { timeSlice, idle, LRU } from "./helpers.js";

const cache = LRU(100);

function* warm(keys) {
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];

    if (!cache.has(k)) {
      // fake "expensive" compile
      cache.set(k, { k, compiledAt: Date.now() });
    }

    if ((i % 100) === 0) yield;
  }
}

function warmLater(keys) {
  // Schedule the start in idle time (or fallback microtask if idle is unavailable)
  idle(() => {
    timeSlice(warm(keys), { mode: "idle", sliceMs: 10 });
  }, { timeout: 50 });
}

warmLater(Array.from({ length: 10_000 }, (_, i) => `key:${i}`));
```

## **Explanation**

* `idle(cb)` uses `requestIdleCallback` when available; otherwise it runs quickly (microtask fallback).
* `timeSlice(..., { mode: "idle" })` yields via idle when possible; otherwise it degrades to microtasks.

## **Gotchas + best practices**

* **Idle is not guaranteed.** On busy pages or unsupported browsers, it may run sooner than you expect.
* Passing `{ timeout: 0 }` does **not** mean “immediately”—it becomes `50` due to `|| 50`.
* If you must avoid interfering with paint, prefer `mode: "raf"` and a smaller `sliceMs`.



---

# **6. Recipe 4 — After-paint DOM measurement (double rAF)**

## **Scenario**

You need to measure layout after a DOM update and want to reduce “measuring too early” bugs.

## **Code (copy/paste)**

```js
import { nextFrame, measure } from "./helpers.js";

const box = document.querySelector("#box");

// change layout
box.style.width = "420px";

// measure after likely layout+paint (double rAF)
nextFrame(async () => {
  const m = await measure("measure rect", () => box.getBoundingClientRect());
  console.log(m.durationMs, m.result.width, m.result.height);
});
```

## **Explanation**

* `nextFrame(cb)` schedules two animation frames back-to-back when rAF exists.
* This increases the chance the browser has performed layout and paint before `cb` runs.

## **Gotchas + best practices**

* This is a *heuristic*, not a spec guarantee.
* Avoid chaining `nextFrame` repeatedly; use it as a boundary when needed.



---

# **7. Recipe 5 — SPA link interception (delegate + safeUrl + passive control)**

## **Scenario**

You want to intercept internal navigation clicks for an SPA router, without binding listeners to every link.

## **Code (copy/paste)**

```js
import { delegate, safeUrl } from "./helpers.js";

// Minimal router stub (replace with your real router)
function navigate(url) {
  console.log("[router] navigate:", url);
}

const stop = delegate(
  document,
  "click",
  "a[data-spa]",
  (e, a) => {
    // IMPORTANT: delegate() is passive by default; override passive below.
    const href = a.getAttribute("href");
    const url = safeUrl(href);

    // refuse unsafe schemes
    if (!url || url === "about:blank") return;

    // ignore modified clicks / new tabs
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

    e.preventDefault();
    navigate(url);
  },
  { passive: false } // ✅ required if you call preventDefault()
);

// later teardown
// stop();
```

## **Explanation**

* `delegate()` walks up from `e.target` to the root, matching `selector` via `.matches()`.
* It attaches with `{ capture: true, passive: true }` by default for robustness; we override `passive: false`.

## **Gotchas + best practices**

* `delegate()` does **not** match the root itself—only descendants.
* `safeUrl()` is a **scheme allow-list**, not same-origin enforcement. If you need same-origin-only navigation, wrap it with a `URL` policy.



---

# **8. Recipe 6 — Abortable delay / cancellation pattern**

## **Scenario**

You want a delay that can be cancelled (route changes, component unmount, etc.).

## **Code (copy/paste)**

```js
import { sleep } from "./helpers.js";

const ac = new AbortController();

async function doLater() {
  try {
    await sleep(5_000, ac.signal);
    console.log("ran after 5s");
  } catch (e) {
    // In browsers, abort rejects with DOMException name "AbortError"
    console.log("cancelled:", e && e.name);
  }
}

doLater();

// cancel after 250ms
setTimeout(() => ac.abort(), 250);
```

## **Explanation**

* `sleep(ms, signal)` listens for `"abort"` and rejects with `DOMException("Aborted", "AbortError")`.

## **Gotchas + best practices**

* If your runtime doesn’t have `DOMException` (some SSR/test setups), aborting may not behave as expected—wrap `sleep()` if you need consistent cross-runtime behavior.
* If you need “abort immediately if already aborted”, check `signal.aborted` before calling `sleep()`.



---

# **9. Recipe 7 — Deterministic debug tracing (Ring + stableStringify)**

## **Scenario**

You need lightweight observability: “what were the last N events?” without spamming logs.

## **Code (copy/paste)**

```js
import { Ring, stableStringify } from "./helpers.js";

const trace = Ring(30);

function log(type, payload) {
  trace.push({
    at: Date.now(),
    type,
    payload: stableStringify(payload, 250),
  });
}

function dump() {
  console.table(trace.toArray());
}

// Example usage:
log("route:start", { url: "/home", params: { a: 1, b: 2 } });
log("route:done", { ok: true });

dump();
```

## **Explanation**

* `Ring(cap)` stores the last `cap` items and overwrites older ones.
* `stableStringify()` sorts keys, replaces circulars with `"[Circular]"`, and can truncate output.

## **Gotchas + best practices**

* Truncation with `limit` makes the string non-JSON (log-only).
* Don’t store sensitive payloads in traces unless you redact first.



---

# **10. Recipe 8 — Per-element lazy initialization (once + memoWeak)**

## **Scenario**

You want to attach a one-time setup to elements, but also want a per-element cache of derived resources.

## **Code (copy/paste)**

```js
import { once, memoWeak, on } from "./helpers.js";

// once(): per-object identity cache when first arg is an object
const initEl = once((el) => {
  el.dataset.inited = "1";
  return on(el, "click", () => console.log("clicked:", el.id));
});

// memoWeak(): cache by object identity
const getInfo = memoWeak((el) => {
  return { id: el.id, tag: el.tagName, createdAt: Date.now() };
});

document.querySelectorAll("[data-init]").forEach((el) => {
  const stop = initEl(el);          // runs once per element
  console.log(getInfo(el));         // stable cached object per element
  // later, call stop() if you want explicit cleanup
});
```

## **Explanation**

* `once(fn)` has special behavior: when called with an object first arg, it memoizes by identity using `WeakMap`.
* `memoWeak(fn)` also memoizes by identity for object keys, and by `String(first)` for primitive keys.

## **Gotchas + best practices**

* `once(fn)` with primitive first args is **not per-value**; it becomes “run once globally” after first call. Use `memoWeak` (or your own `Map`) for per-primitive caching.
* Keep init side effects idempotent (safe even if called twice by mistake).



---

# **11. Recipe 9 — Bounded cache for compiled artifacts (LRU) (bonus)**

## **Scenario**

You compile templates / parse selectors / compute derived objects and want a bounded cache.

## **Code (copy/paste)**

```js
import { LRU } from "./helpers.js";

const compileCache = LRU(64);

function compile(key, source) {
  const hit = compileCache.get(key);
  if (hit) return hit;

  // pretend compile is expensive
  const compiled = { key, len: source.length, render: () => source };
  compileCache.set(key, compiled);
  return compiled;
}

compile("home", "<h1>Home</h1>");
compile("home", "<h1>Home</h1>"); // cache hit
console.log("cache size:", compileCache.size());
```

## **Gotchas + best practices**

* LRU keys are compared by Map semantics (`SameValueZero`). Use stable keys (strings, numbers, symbols, or stable object references).
* If you cache sensitive material, clear the cache on session boundaries.



---

# **12. Summary**

These recipes demonstrate the core “developer joy” promise of `helpers.js`:

* You can build **non-blocking** workflows using generators + `timeSlice()`.
* You can safely connect “DOM-lite” patterns without crashing SSR.
* You can harden common security surfaces with `safeUrl()` and escaping helpers.
* You can keep performance predictable using `LRU`, `Ring`, `memoWeak`, and disciplined initialization.

---

Reply: **“Begin Chapter 15”** to continue.

