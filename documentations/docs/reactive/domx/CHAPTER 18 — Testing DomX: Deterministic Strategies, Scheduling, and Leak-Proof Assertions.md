# **RawNode Reactive — `resources/assets/js/reactive/libs/domx.js` Documentation**

## **CHAPTER 18 — Testing DomX: Deterministic Strategies, Scheduling, and Leak-Proof Assertions**

*(Production-Grade, Enterprise-Level Documentation)*

---

> Note
> This chapter focuses on **how to test DomX reliably**—even though DomX is intentionally **cooperatively scheduled** (microtasks / rAF / idle) and heavily **cleanup-driven**. These patterns are designed to prevent flaky tests while still validating real runtime behavior.
> Source: `domx.js`  · Reactivity engine: `effect-shim.js`  · Scheduler: `reactivity.js` 

---

# **18.1. What Makes DomX “Different to Test”?**

DomX is not “just a DOM helper”. It has three behaviors that affect test design:

### **A) Cooperative scheduling**

DomX uses non-blocking scheduling in multiple places:

* **Reactive bindings** use `effect()` (from `effect-shim.js`) which schedules work via the core scheduler (microtask-driven flush loop). ✅ Confirmed  
* **Large work** (auto-dispose batches, list reconciliation, `.batch()`) can yield using `timeSlice()` and scheduling policy. ✅ Confirmed 
* **Measure/Mutate pipeline** can flush in microtask / rAF / idle depending on policy, and may time-slice for large queues. ✅ Confirmed 

**Testing implication:** you often need a “tick helper” or explicit flush calls.

---

### **B) Cleanup is first-class**

DomX tracks cleanup functions per element in a `WeakMap` and executes them when:

* you call `.remove()` (deep cleanup + physical removal),
* you call `.dispose()` (deep cleanup only),
* you call `.empty()` (deep cleanup + root cleanup),
* you replace or overwrite children (descendant cleanup).

**Testing implication:** you should test not only DOM output, but also **cleanup execution** (to prevent leaks).

---

### **C) DomX has an internal lifecycle/event bus**

DomX exposes a tiny `on/off/emit` bus intended for plugins/devtools and phase instrumentation. ✅ Confirmed 

**Testing implication:** you can assert “mutate phases”, “insert phases”, and “pipeline phases” without monkey-patching DOM APIs.

---

# **18.2. Test Tiers That Actually Work (Recommended)**

| Tier            | What you validate                                                          | Recommended runtime               | Why it’s stable           |
| --------------- | -------------------------------------------------------------------------- | --------------------------------- | ------------------------- |
| **Unit**        | Pure DOM transformations, safe insertion, attribute/class/css updates      | JSDOM / Happy DOM                 | Fast, deterministic       |
| **Integration** | Reactive bindings (`bindText`, `model`, `bindList`), cleanup, plugin hooks | JSDOM + microtask ticks           | Mirrors scheduler reality |
| **E2E**         | IntersectionObserver, real layout, animations, event capture quirks        | Real browser (Playwright/Cypress) | Only place layout is real |

> Tip
> Use unit/integration for 90% of DomX. Reserve E2E for browser-only APIs: `IntersectionObserver`, real `requestIdleCallback`, `Element.animate()`, layout measurement, and accessibility tooling.

---

# **18.3. Deterministic Scheduling: Your “No-Flakes” Toolkit**

## **18.3.1. Force policies to microtask in tests**

DomX has multiple schedulers. In tests, force them to **microtask** so nothing depends on a browser frame loop.

```js
import $, {
  configureDomxScheduler,
  configureDomxPipeline,
  configureDomxAutoDispose,
  flushDomxPipeline,
} from "./domx.js";

export function configureDomxForTests() {
  // Used by .batch(), auto-dispose budgeting, and helper syncing
  configureDomxScheduler({ mode: "microtask", sliceMs: 1 });

  // Used by domx.measure()/domx.mutate() pipeline
  configureDomxPipeline({ mode: "microtask", sliceMs: 1 });

  // Avoid background MutationObserver surprises unless you’re explicitly testing it
  configureDomxAutoDispose({ enabled: false });

  return { $, flushDomxPipeline };
}
```

✅ Confirmed: scheduler policy + pipeline policy are configurable and accept `mode: "microtask" | "raf" | "idle"` and positive `sliceMs`. 

---

## **18.3.2. A universal “tick” helper**

Reactive bindings and auto-dispose flushes commonly complete on microtasks.

```js
export async function tick(times = 2) {
  for (let i = 0; i < times; i++) await Promise.resolve();
}
```

If you want to be *maximally* aligned with the reactive scheduler, you can use `nextTick()` from the core reactive engine. ✅ Confirmed 

```js
import { nextTick } from "./reactivity.js";

export async function reactiveTick() {
  await nextTick(); // resolves when the scheduler is idle
}
```

> Note
> DomX imports `effect()` from `effect-shim.js`, which wraps the core `reactivity.js` scheduler. The core scheduler queues its flush loop via microtask. ✅ Confirmed 

---

## **18.3.3. Flush DomX’s measure/mutate pipeline explicitly**

Even if policy is microtask, the most deterministic way to test pipeline behavior is:

* enqueue work with `measure()` / `mutate()`
* call `await flushDomxPipeline()`

```js
import { measure, mutate, flushDomxPipeline } from "./domx.js";

const order = [];

await measure(() => order.push("read"));
await mutate(() => order.push("write"));
await flushDomxPipeline();

console.log(order); // ["read", "write"]
```

✅ Confirmed: pipeline flush runs reads first, then writes. 

---

# **18.4. Minimal Test Harness Patterns**

## **18.4.1. DOM reset helper**

DomX is intentionally low-magic; tests should create fresh fixtures.

```js
export function resetDOM(html = `<div id="app"></div>`) {
  document.body.innerHTML = html;
  return document.getElementById("app");
}
```

---

## **18.4.2. Assert helpers for safety**

Because DomX is **safe-by-default**, some assertions should explicitly check that strings did *not* become HTML.

```js
export function expectText(el, text) {
  if (el.textContent !== text) throw new Error(`Expected text "${text}", got "${el.textContent}"`);
}

export function expectHas(selector, root = document) {
  const found = root.querySelector(selector);
  if (!found) throw new Error(`Expected to find: ${selector}`);
  return found;
}
```

---

# **18.5. High-Value Tests (Copy/Paste Recipes)**

Below are tests that catch most regressions: safety, cleanup, scheduling, plugin hooks, and phase events.

> Tip
> These examples are written in a Jest/Vitest-friendly style, but the logic is plain JS. Swap `expect(...)` with your own assertion system as needed.

---

## **18.5.1. Safety test: `html()` is safe by default**

✅ Confirmed: `.html(v)` defaults to setting **textContent**, not `innerHTML`. 

```js
import $ from "./domx.js";

test("html() is safe by default (string becomes text)", () => {
  document.body.innerHTML = `<div id="root"></div>`;

  $("#root").html(`<span class="x">ok</span>`);

  // No span exists, because it was inserted as text
  expect(document.querySelector("span")).toBe(null);

  // The HTML is escaped in innerHTML because it’s a text node
  expect($("#root").el.innerHTML).toBe(`&lt;span class="x"&gt;ok&lt;/span&gt;`);
});
```

---

## **18.5.2. Unsafe test: `htmlUnsafe()` actually injects HTML**

✅ Confirmed: `.htmlUnsafe(v)` delegates to `.html(v, { unsafe:true })` and sets `innerHTML`. 

```js
import $ from "./domx.js";

test("htmlUnsafe() injects HTML", () => {
  document.body.innerHTML = `<div id="root"></div>`;

  $("#root").htmlUnsafe(`<span class="x">ok</span>`);

  expect(document.querySelector("span.x")?.textContent).toBe("ok");
});
```

> Warning
> Any `.htmlUnsafe()` test should also include a **security test** in your app layer (sanitization / trust boundary). DomX allows unsafe injection by design.

---

## **18.5.3. Insert-phase events: `insert:start` / `insert:end`**

✅ Confirmed: element insertions emit events `insert:start` and `insert:end` with payload `{ el, parent, op }` (for element nodes only). 

```js
import $, { on } from "./domx.js";

test("insert phases fire for element nodes", () => {
  document.body.innerHTML = `<div id="root"></div>`;

  const log = [];
  const offA = on("insert:start", (p) => log.push(["start", p.op, p.el.tagName]));
  const offB = on("insert:end", (p) => log.push(["end", p.op, p.el.tagName]));

  const node = document.createElement("span");
  $("#root").append(node);

  offA(); offB();

  expect(log).toEqual([
    ["start", "append", "SPAN"],
    ["end", "append", "SPAN"],
  ]);
});
```

> Note
> If you append **a string with `{ unsafe:true }`**, `toNode()` returns a `DocumentFragment`. Insert events are only emitted for `nodeType === 1` nodes, so the fragment itself won’t trigger `insert:*`. ✅ Confirmed 

---

## **18.5.4. Cleanup test: `.remove()` disposes event listeners**

✅ Confirmed: `.on()` registers cleanup to remove listeners later, and `.remove()` runs deep cleanups before removal. 

```js
import $ from "./domx.js";

test("remove() runs cleanups (event listener is removed)", () => {
  document.body.innerHTML = `<button id="b"></button>`;
  const b = document.getElementById("b");

  let clicks = 0;
  const dx = $(b).on("click", () => clicks++);

  b.dispatchEvent(new Event("click", { bubbles: true }));
  expect(clicks).toBe(1);

  dx.remove();

  // Even if we still hold a reference, the listener should be gone.
  b.dispatchEvent(new Event("click", { bubbles: true }));
  expect(clicks).toBe(1);
});
```

---

## **18.5.5. Reactive cleanup test: `bindText()` stops after removal**

✅ Confirmed: `bindText()` registers an `effect()` disposer via `keepCleanup()`, and `.remove()` runs cleanup tree.  

```js
import $ from "./domx.js";
import { signal } from "./effect-shim.js";

const tick = async () => { await Promise.resolve(); await Promise.resolve(); };

test("bindText stops updating after remove()", async () => {
  const count = signal(0);

  document.body.innerHTML = `<div id="x"></div>`;
  const el = document.getElementById("x");

  const dx = $(el).bindText(count);
  await tick();
  expect(el.textContent).toBe("0");

  dx.remove();

  count.set(1);
  await tick();

  // Should not update after disposal
  expect(el.textContent).toBe("0");
});
```

---

## **18.5.6. Plugin test: `use(plugin)` is idempotent + uninstallable**

✅ Confirmed: `use(plugin)` installs once per object identity, calls `plugin.install(domx)` once, and uninstaller calls `plugin.uninstall(domx)` plus any function returned by `install()`. 

```js
import $, { use } from "./domx.js";

test("use() installs once, uninstalls cleanly", () => {
  document.body.innerHTML = `<div id="r"></div>`;

  const calls = [];
  const plugin = {
    install(domx) {
      calls.push("install");
      return () => calls.push("install-disposer");
    },
    uninstall(domx) {
      calls.push("uninstall");
    },
    onUpdate(el) {
      calls.push(["update", el.id]);
    },
  };

  const off1 = use(plugin);
  const off2 = use(plugin); // idempotent: won’t reinstall

  $("#r").text("hello"); // triggers plug("onUpdate", el)

  off1(); // uninstall
  off2(); // safe no-op (already removed)

  expect(calls[0]).toBe("install");
  expect(calls).toContainEqual(["update", "r"]);
  expect(calls).toContain("uninstall");
  expect(calls).toContain("install-disposer");
});
```

---

## **18.5.7. Bus resilience test: event handlers never break the runtime**

✅ Confirmed: bus emit swallows handler errors and continues. 

```js
import { on, emit } from "./domx.js";

test("emit() never throws even if handlers throw", () => {
  const off = on("x", () => { throw new Error("boom"); });

  expect(() => emit("x", { ok: true })).not.toThrow();

  off();
});
```

---

## **18.5.8. Pipeline test: reads run before writes**

✅ Confirmed: pipeline flush copies measure queue then mutate queue, and runs them in order. 

```js
import { measure, mutate, flushDomxPipeline, configureDomxPipeline } from "./domx.js";

test("pipeline order: measure -> mutate", async () => {
  configureDomxPipeline({ mode: "microtask", sliceMs: 1 });

  const order = [];

  const p1 = measure(() => order.push("m1"));
  const p2 = mutate(() => order.push("w1"));
  const p3 = measure(() => order.push("m2"));

  await flushDomxPipeline();
  await Promise.all([p1, p2, p3]);

  expect(order).toEqual(["m1", "m2", "w1"]);
});
```

---

# **18.6. Testing Auto-Dispose (MutationObserver) Without Flakes**

Auto-dispose is **optional** and **disabled by default**. ✅ Confirmed 

When enabled, it uses a `MutationObserver` to notice removed nodes and schedules cleanup flush in a microtask.

## **18.6.1. Cleanup fires when nodes are removed outside DomX**

```js
import $, { configureDomxAutoDispose } from "./domx.js";

const tick = async () => { await Promise.resolve(); await Promise.resolve(); };

test("auto-dispose runs cleanups on removed nodes", async () => {
  document.body.innerHTML = `<div id="host"><div id="child"></div></div>`;
  const host = document.getElementById("host");
  const child = document.getElementById("child");

  let cleaned = false;
  $(child).cleanup(() => { cleaned = true; });

  const ok = configureDomxAutoDispose({ enabled: true, root: document.documentElement });
  expect(ok).toBe(true);

  // Remove outside DomX API
  host.removeChild(child);

  await tick();
  expect(cleaned).toBe(true);

  configureDomxAutoDispose({ enabled: false });
});
```

## **18.6.2. Move safety: “removed then reinserted” should not dispose**

✅ Confirmed: auto-dispose flush checks `isConnected` (or contains fallback) and skips nodes that are connected again. 

```js
import $, { configureDomxAutoDispose } from "./domx.js";

const tick = async () => { await Promise.resolve(); await Promise.resolve(); };

test("auto-dispose does NOT run if node is reinserted before flush", async () => {
  document.body.innerHTML = `<div id="host"></div>`;
  const host = document.getElementById("host");

  const el = document.createElement("div");
  el.id = "x";
  host.appendChild(el);

  let cleaned = false;
  $(el).cleanup(() => { cleaned = true; });

  configureDomxAutoDispose({ enabled: true });

  // Remove then immediately reinsert
  host.removeChild(el);
  host.appendChild(el);

  await tick();
  expect(cleaned).toBe(false);

  configureDomxAutoDispose({ enabled: false });
});
```

> Tip
> When testing auto-dispose, always end by disabling it. Otherwise a later test that removes nodes may unexpectedly trigger cleanups.

---

# **18.7. Known “Flake Sources” and How to Defuse Them**

## **18.7.1. `.onClickOutside()` is deferred**

DomX wires the document click listener inside a `setTimeout(..., 0)`.

**Testing rule:** if you need to assert it’s installed, wait one macro-task tick:

```js
const macroTick = () => new Promise((r) => setTimeout(r, 0));
```

> Warning
> If you bind `.onClickOutside()` and immediately dispose/remove in the same tick, your test may observe “late listener registration” behavior because registration is deferred.

---

## **18.7.2. `.bindList()` may reconcile asynchronously**

`bindList()` calls an internal async `reconcile()` function from inside an effect. For small lists it behaves synchronously (no awaits hit), but for large lists it can yield using `timeSlice()`.

**Testing rule:** for large lists, wait until DOM settles:

* use `await tick()` for microtask-based mode
* or force scheduler/policy to microtask and then tick

---

# **18.8. Recommended Coverage Checklist (Practical and High ROI)**

Use this list as a “done means done” test plan:

### **Core safety**

* [ ] `.text()` inserts strings as text
* [ ] `.html()` is safe by default
* [ ] `.htmlUnsafe()` injects HTML

### **Cleanup correctness**

* [ ] `.remove()` disposes effects and listeners
* [ ] `.empty()` disposes root + descendants
* [ ] `.text()` / `.html()` dispose descendants when overwriting content

### **Reactive bindings**

* [ ] `bindText()` updates and disposes
* [ ] `bindAttr()` handles boolean props vs normal attributes
* [ ] `model()` supports checkbox/radio/select[multiple]

### **Scheduling-dependent**

* [ ] `measure()/mutate()` ordering is stable
* [ ] `flushDomxPipeline()` drains tasks deterministically
* [ ] auto-dispose cleans when enabled and does not mis-fire on moves

### **Extensibility**

* [ ] `use(plugin)` install/uninstall semantics
* [ ] bus events never throw and are observable for phases

---

# **18.9. Summary**

Testing DomX well means testing it the way it runs in production:

* **Make scheduling deterministic** by forcing `mode: "microtask"` and using `tick()` / `flushDomxPipeline()`.
* **Assert safety boundaries** (`html()` safe vs `htmlUnsafe()`).
* **Treat cleanup as a feature**, not an implementation detail—verify it.
* **Use the event bus** (`on/off/emit`) to assert phase boundaries without brittle DOM monkey-patching.
* **Test auto-dispose only when you enable it**, and isolate it in dedicated tests.

---

Reply: **“Begin Chapter 19”** to continue.
