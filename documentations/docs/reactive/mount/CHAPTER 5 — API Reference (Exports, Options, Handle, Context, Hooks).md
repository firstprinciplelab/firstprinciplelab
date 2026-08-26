# **RawNode Reactive — `resources/assets/js/reactive/component/mount.js` Documentation**

## **CHAPTER 5 — API Reference (Exports, Options, Handle, Context, Hooks)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter documents **every public API surface** exposed by `mount.js`, including:

* Module exports: `setMountScheduler()`, `mount()`, `unmount()`
* The **returned Mount Handle** (`dispose`, `setProps`, `rerender`, `plugin`, `on`)
* The **Component Context** object (`ctx`) passed into `Factory.__setup(props, ctx)`
* The **mount bus** (events + plugin contract)

You’ll also see “truth labels” where behavior is dependency-dependent:

* **✅ Confirmed** — guaranteed by the `mount.js` source you provided
* **⚠️ Needs verification** — forwarded to dependencies or depends on external behavior
* **🧪 Experimental / optional** — opt-in features or soft contracts

---

# **2. Exported API Surface**

| Export              | Type             | Purpose                                                                                     | Stable?     |
| ------------------- | ---------------- | ------------------------------------------------------------------------------------------- | ----------- |
| `setMountScheduler` | `function`       | Configure global mount scheduling and propagate the policy to directives/bindings/defer-dom | ✅ Confirmed |
| `mount`             | `function`       | Mount a ComponentFactory into a DOM root and return a handle                                | ✅ Confirmed |
| `unmount`           | `async function` | Unmount a previously mounted root/handle and dispose bindings                               | ✅ Confirmed |

> **Note**
> `mount.js` is written for the browser (`/* eslint-env browser */`) and uses `document`, `requestAnimationFrame`, etc.
> It also uses **top-level `await import(...)`**, so it must run as ESM.

---

# **3. Core Contracts (Types & Shapes)**

## **3.1 ComponentFactory contract (required by `mount()`)**

A “ComponentFactory” is any object that satisfies:

```ts
type ComponentMeta = {
  name: string;
  options?: {
    priority?: string;        // used to set ctx.priority (no validation)
    scopedStyles?: boolean;   // enables scoped style processing + root.__rnrScope
    suspense?: boolean;       // enables fallback slot during async setup
  };
};

type ComponentFactory = {
  __rnr: ComponentMeta;
  __setup: (props: any, ctx: ComponentContext) => any | Promise<any>;
};
```

✅ **Confirmed**: `mount()` will throw unless `Factory.__rnr` exists and `Factory.__setup` is a function.

---

## **3.2 Scheduler policy**

```ts
type ScheduleMode = "microtask" | "raf" | "idle";

type MountSchedulerPolicy = {
  mode?: ScheduleMode;
  sliceMs?: number; // > 0, truncated to int
};
```

✅ **Confirmed**

* Default is `{ mode: "microtask", sliceMs: 7 }`
* Policy is **module-global** (affects all mounts using this module instance)

---

## **3.3 Slots contract**

Slots are a plain object. Each value may be:

* a function returning DOM/HTML/text (`() => any`)
* a direct value (auto-wrapped into a function)

```ts
type SlotValue =
  | Node
  | DocumentFragment
  | string
  | number
  | boolean
  | null
  | undefined
  | (() => SlotValue);

type SlotMap = Record<string, SlotValue | (() => SlotValue)>;
```

✅ **Confirmed**

* Slot projection is done by replacing `<slot name="...">` elements in the rendered node **before insertion** (non-Shadow-DOM, literal DOM replacement).

---

## **3.4 View output normalization (`__setup` return value)**

`mount.js` converts whatever `__setup()` returns into a DOM node via `_toNode()`:

✅ **Confirmed conversions**

* `null` / `undefined` → empty text node
* DOM Node (Element/Text/Fragment/etc) → used as-is
* `string` → parsed as HTML via `<template>.innerHTML` and returned as a `DocumentFragment`
* `function` → called recursively until it becomes one of the above
* other values → converted to `Text` node via `String(value)`

> **Warning (XSS risk)**
> Returning a **string** from `__setup()` is treated as **raw HTML** (parsed with `innerHTML`).
> Do **not** return user-controlled strings unless you sanitize them yourself.

---

# **4. `setMountScheduler(p?)`**

## **4.1 Signature**

```js
setMountScheduler(p = {}) => void
```

## **4.2 Parameters**

| Parameter   | Type                             |       Default | Meaning                                                                   |     |
| ----------- | -------------------------------- | ------------: | ------------------------------------------------------------------------- | --- |
| `p.mode`    | `"microtask" \| "raf" \| "idle"` | `"microtask"` | Yield strategy used between phases and passed into cooperating subsystems |     |
| `p.sliceMs` | `number`                         |           `7` | Budget hint; coerced to a positive integer (`p.sliceMs                    | 0`) |

✅ **Confirmed validation rules**

* `mode` only updates if it is exactly `"microtask"`, `"raf"`, or `"idle"`
* `sliceMs` only updates if it’s a number `> 0`, then truncated to int

## **4.3 Side effects (important)**

✅ **Confirmed**

* Updates the module-global scheduler (`MOUNT_SCHED`)
* Best-effort propagates the policy to:

  * `setDirectiveSchedulerPolicy({ mode, budgetMs })` (directives layer)
  * `setBindingScheduler({ mode, sliceMs })` (bindings layer)
  * `setDeferDomPolicy({ mode, budgetMs })` (defer-dom; optional dynamic import)

✅ **Confirmed**

* When propagating to `defer-dom`, `"microtask"` becomes `"sync"` (everything else stays `"raf"`/`"idle"`)

> **Note**
> All propagation calls are wrapped in `try { ... } catch {}`.
> If a subsystem isn’t present or rejects the policy, `setMountScheduler()` **will not throw**.

## **4.4 Runtime environment**

✅ **Confirmed**

* Browser-safe. Uses `requestAnimationFrame` / `requestIdleCallback` only indirectly through mount scheduling.
* `defer-dom` integration is optional (dynamic import may fail silently).

## **4.5 Examples**

### Example A — Prefer rAF yielding for heavy pages

```js
import { setMountScheduler } from "/resources/assets/js/reactive/component/mount.js";

setMountScheduler({ mode: "raf", sliceMs: 10 });
```

### Example B — Idle mode for background-heavy UIs

```js
import { setMountScheduler } from "/resources/assets/js/reactive/component/mount.js";

setMountScheduler({ mode: "idle", sliceMs: 12 });
```

---

# **5. `mount(Factory, elOrSelector, options?)`**

## **5.1 Signature**

```js
mount(Factory, elOrSelector, options = {}) => MountHandle
```

## **5.2 Parameters**

| Parameter      | Type                | Required | Meaning                                          |
| -------------- | ------------------- | :------: | ------------------------------------------------ |
| `Factory`      | `ComponentFactory`  |     ✅    | Must have `__rnr` meta and `__setup(props, ctx)` |
| `elOrSelector` | `string \| Element` |     ✅    | Mount target selector or a DOM Element           |
| `options`      | `MountOptions`      |     ❌    | Props/slots/plugins/hydration/scheduling         |

## **5.3 Throws / Errors**

✅ **Confirmed**

* Throws `Error("[component.mount] invalid mount target")` if `elOrSelector` doesn’t resolve to an element
* Throws `TypeError("[component.mount] expected a ComponentFactory created by component()")` if `Factory` is missing the required shape

⚠️ **Important nuance (setup errors)**

* If `Factory.__setup()` is **async (returns a Promise)** and rejects/throws, `mount()` catches it and:

  * calls `ctx.onError(...)` handlers
  * emits `bus.emit("onError", error, { phase: "setup" })`
  * renders an empty text node
* If `Factory.__setup()` throws **synchronously before returning**, `mount.js` does **not** wrap it in a try/catch. That becomes a rejected `renderOnce()` promise and may surface as an unhandled rejection.

> **Tip**
> If your setup might throw, make it `async` even if you return synchronously—so errors become promise rejections and are caught by mount’s async error handling path.

---

## **5.4 `MountOptions`**

```ts
type MountOptions = {
  props?: Record<string, any>;
  slots?: SlotMap;

  scheduler?: MountSchedulerPolicy;

  context?: Record<string, any>;

  plugins?: object[];

  hydrate?: boolean;

  onMounted?: (ctx: ComponentContext) => void;

  rebindOnMorph?: boolean;

  htmlUnsafe?: boolean;
};
```

### Options table

| Option          | Type                  |     Default | Meaning                                                                  | Notes                                                     |
| --------------- | --------------------- | ----------: | ------------------------------------------------------------------------ | --------------------------------------------------------- |
| `props`         | `object`              |        `{}` | Initial props passed to `__setup(props, ctx)`                            | `ctx.props` starts here                                   |
| `slots`         | `object`              |        `{}` | Slot values/producers used to replace `<slot>` nodes                     | Values are wrapped to functions                           |
| `scheduler`     | `{ mode?, sliceMs? }` | `undefined` | Calls `setMountScheduler()` before ctx creation                          | **Global policy**, not per-instance                       |
| `context`       | `object`              | `undefined` | Seeds `ctx.provide(k, v)` before first render                            | Added **after** legacy `onCreate` hook                    |
| `plugins`       | `object[]`            |        `[]` | Pre-installed bus plugins (objects with hook methods)                    | These run once per emit (see §7)                          |
| `hydrate`       | `boolean`             |     `false` | Use `adapter.hydrate(root, ctx)` instead of replacing DOM                | **View output is not inserted** (see below)               |
| `onMounted`     | `(ctx) => void`       | `undefined` | Called after mount lifecycle fires                                       | Runs **every render**                                     |
| `rebindOnMorph` | `boolean`             |      `true` | If true, mount passes “morph hook callbacks” into `adapter.replace(...)` | ⚠️ Adapter-dependent; does **not** disable directive pass |
| `htmlUnsafe`    | `boolean`             |     `false` | Forwarded into `adapter.replace(...)`                                    | ⚠️ Adapter-dependent; does not affect `_toNode(string)`   |

### Hydration behavior (must understand)

✅ **Confirmed**

* When `options.hydrate === true`, `mount.js` calls:

```js
await adapter.hydrate(root, ctx, ...)
```

…and **does not** call `adapter.replace(root, node, ...)`.

That means:

* ✅ The existing DOM under `root` remains intact
* ✅ `__setup(props, ctx)` still runs (so signals/hooks can be created)
* ✅ Directive passes still run afterwards
* ⚠️ The view returned by `__setup()` is effectively ignored for DOM output in hydrate mode

> **Warning**
> `hydrate: true` assumes the DOM is already server-rendered (SSR) and “correct”.
> If you expect your `__setup()` output to appear, do **not** use hydrate mode.

---

## **5.5 Return value: `MountHandle`**

```ts
type MountHandle = {
  root: Element;
  context: ComponentContext;

  dispose(): Promise<void>;
  rerender(): Promise<void | undefined>;
  setProps(patch?: object): Promise<void | undefined>;

  plugin(pluginObject: object): () => void;
  on(name: string, fn: (...args: any[]) => any): () => void;
};
```

### Handle API table

| Member                   | Type                  | Purpose                           | Notes                                       |
| ------------------------ | --------------------- | --------------------------------- | ------------------------------------------- |
| `handle.root`            | `Element`             | The mount root element            | Stable reference                            |
| `handle.context`         | `ComponentContext`    | The ctx passed into `__setup`     | See §6                                      |
| `handle.dispose()`       | `async () => void`    | Unmount + dispose bindings        | Calls `unmount(handle)`                     |
| `handle.rerender()`      | `async () => void`    | Re-run `__setup()` and commit DOM | No queueing; may no-op if already rendering |
| `handle.setProps(patch)` | `async () => void`    | Shallow-merge props and rerender  | Creates a new props object                  |
| `handle.plugin(p)`       | `() => void` disposer | Attach a bus plugin object        | ⚠️ See duplication gotcha in §7.4           |
| `handle.on(name, fn)`    | `() => void` disposer | Subscribe to bus events           | Safe; errors swallowed                      |

### Concurrency / re-entrancy rules

✅ **Confirmed**

* `mount()` starts the first render immediately, but returns the handle **without awaiting render completion**.
* There is an internal `inRender` lock:

  * if a render is already in progress, `rerender()` / `setProps()` **do nothing** (they do not queue).

> **Tip**
> To know when the initial mount finished committing, use:
>
> * `options.onMounted(ctx)`
> * or `ctx.onMount(fn)` inside setup
>   There is no “await mount completion” promise.

### ⚠️ Post-dispose handle usage (important)

✅ **Confirmed by current source**

* `dispose()` / `unmount()` removes the instance record from the internal WeakMap, and disposes node bindings.
* But the handle closure does **not** flip an `alive = false` flag.

That means: **don’t treat the handle as a safe reusable controller after disposal.**

> **Warning**
> After `handle.dispose()` you should consider the handle **invalid** and stop using it.
> If you keep multiple handles for the same `root`, they can interfere with each other.

---

## **5.6 What `mount()` does internally (observable side effects)**

✅ **Confirmed**

* Resolves `elOrSelector` via `document.querySelector` if it’s a string
* If the same `root` is already mounted (tracked by internal `WeakMap`), it tries to `unmount()` it first
* Applies scheduling policy:

  * `options.scheduler` (if provided) first
  * then synchronizes with the directives scheduler policy via `getDirectiveSchedulerPolicy()`

✅ **Confirmed DOM mutations**

* If `Factory.__rnr.options.scopedStyles === true`:

  * sets `root.__rnrScope = { name: meta.name }`
  * later removes it on unmount

✅ **Confirmed**

* Creates a Live DOM adapter (`createLiveDomAdapter(...)`) and commits updates via:

  * `adapter.replace(root, node, ...)` (default)
  * or `adapter.hydrate(root, ctx, ...)` (hydrate mode)

✅ **Confirmed**

* After DOM commit, runs directive compilation pass on `root` (best-effort):

  1. `compileAll(root, ctx)`
  2. `applyDirectivesTree(root, ctx)`
  3. `compileOnBind(root, ctx)`

  * errors are swallowed and logged via `console.error(...)`

---

## **5.7 Examples**

### Example A — Minimal mount + update + teardown

```js
import { mount } from "/resources/assets/js/reactive/component/mount.js";

const Hello = {
  __rnr: { name: "Hello" },
  __setup(props) {
    const el = document.createElement("div");
    el.textContent = `Hello ${props.name}`;
    return el;
  },
};

const h = mount(Hello, "#app", { props: { name: "Ada" } });

setTimeout(() => h.setProps({ name: "Grace" }), 500);
setTimeout(() => h.dispose(), 1500);
```

### Example B — Slots + local ctx events

```js
import { mount } from "/resources/assets/js/reactive/component/mount.js";

const Card = {
  __rnr: { name: "Card" },
  __setup(props, ctx) {
    // local ctx event bus (NOT the mount bus)
    ctx.on("ping", (payload) => console.log("[Card] ping:", payload));

    const wrap = document.createElement("section");
    wrap.innerHTML = `<h3></h3><slot name="default"></slot>`;
    wrap.querySelector("h3").textContent = props.title;

    // emit once per render (after mount lifecycle in this implementation)
    ctx.onMount(() => ctx.emit("ping", { at: Date.now() }));

    return wrap;
  },
};

mount(Card, "#app", {
  props: { title: "Slot Demo" },
  slots: {
    default: () => {
      const p = document.createElement("p");
      p.textContent = "Projected content";
      return p;
    },
  },
});
```

---

# **6. Component Context (`ctx`)**

The context object is constructed by `mount.js` and passed into every `__setup(props, ctx)` call.

```ts
type ComponentContext = {
  name: string;
  id: string;

  root: Element;
  props: Record<string, any>;
  slots: Record<string, () => any>;

  provide(key: string, value: any): void;
  use<T = any>(key: string, fallback?: T): any | T;

  onMount(fn: () => void): void;
  onUnmount(fn: () => void): void;
  onError(fn: (err: any) => void): void;

  emit(event: string, payload?: any): void;
  on(event: string, fn: (payload: any) => void): () => void;

  schedule: "microtask" | "raf" | "idle";
  priority: string;

  // internal runtime methods (avoid calling directly)
  _fireMount(): void;
  _fireUnmount(): void;
  _fireError(err: any): void;
};
```

## **6.1 Key behaviors**

✅ **Confirmed**

* `ctx.id` is generated as `c_${Math.random().toString(36).slice(2, 8)}`
* `ctx.slots` is normalized so every slot is a function
* `ctx.provide()` stores in an internal “bag” (`Object.create(null)`)
* `ctx.use(key, fallback)` returns:

  * the provided value if the key exists (even if it’s `undefined`)
  * otherwise the fallback

## **6.2 Lifecycle hooks**

✅ **Confirmed execution order per render**

1. DOM commit (hydrate or replace)
2. directive pass (`compileAll` → `applyDirectivesTree` → `compileOnBind`)
3. legacy plugin call: `_callPlugins("onMount", meta, ctx)`
4. `ctx._fireMount()` → runs every `ctx.onMount(fn)`
5. `options.onMounted(ctx)` if provided

> **Warning**
> Despite the name, `ctx.onMount(fn)` runs on **every successful render**, not just the first mount.
> If you need “run once” behavior, gate it yourself (e.g., `let ran = false; if (!ran) { ran = true; ... }`).

✅ **Confirmed**

* `ctx.onUnmount(fn)` runs once during unmount
* `ctx.onError(fn)` runs when async setup rejects (and only in that specific path)

---

# **7. Mount Bus (handle.on / handle.plugin)**

The mount bus is an internal event system exposed via:

* `handle.on(name, fn)` — subscribe a callback
* `handle.plugin(pluginObject)` — attach a plugin object

## **7.1 Subscribe with `handle.on(name, fn)`**

```js
const off = handle.on("onBeforeUnmount", ({ root, ctx }) => {
  console.log("unmounting", root, ctx.name);
});
```

✅ **Confirmed**

* Returns an `off()` function
* Errors inside listeners are swallowed

## **7.2 Plugin objects via `options.plugins`**

```js
mount(Comp, "#app", {
  plugins: [
    {
      onDirectivePass(info) {
        console.log("directive pass:", info.phase);
      },
    },
  ],
});
```

✅ **Confirmed**

* Plugins passed in `options.plugins` are called in insertion order
* If a plugin hook returns `false`, it stops propagation and causes `bus.emit(...)` to return `false`

## **7.3 Built-in bus event names (mount.js)**

| Event name        | Payload / Args                      | Fired when                                |       Veto-able?      |                   Status                  |
| ----------------- | ----------------------------------- | ----------------------------------------- | :-------------------: | :---------------------------------------: |
| `onDirectivePass` | `{ root, phase: "start" \| "end" }` | Before/after directive compilation pass   |     ✅ (start only)    |                ✅ Confirmed                |
| `onError`         | `(error, { phase: "setup" })`       | Async setup promise rejects               | ❌ (ignored by caller) |                ✅ Confirmed                |
| `onBeforeHydrate` | `{ root, ctx }`                     | Right before `adapter.hydrate(...)`       |           ✅           |                ✅ Confirmed                |
| `onBeforeUnmount` | `{ root, ctx }`                     | Right before disposal begins              | ❌ (ignored by caller) |                ✅ Confirmed                |
| `onUnmounted`     | `{ root, ctx }`                     | After disposal completes                  |           ❌           |                ✅ Confirmed                |
| `onHydrated`      | `{ root, ctx }`                     | Intended after hydrate completes          |           ⚠️          | ⚠️ Needs verification (adapter-dependent) |
| `onMorphStart`    | `{ root, ctx }`                     | Intended before morph                     |           ⚠️          | ⚠️ Needs verification (adapter-dependent) |
| `onMorphEnd`      | `{ root, ctx, summary }`            | Intended after morph (with patch summary) |           ⚠️          | ⚠️ Needs verification (adapter-dependent) |

> **Why “adapter-dependent”?**
> `mount.js` passes callback hooks into `adapter.replace(..., { on: {...} })` and `adapter.hydrate(..., { on: {...} })`.
> In the provided `createLiveDomAdapter` implementation, those `opts.on.*` callbacks are **not invoked**, so these bus events may never fire.

## **7.4 Gotcha: `handle.plugin(p)` may invoke handlers twice**

✅ **Confirmed by `createBus()` implementation**

* `handle.plugin(p)` internally:

  1. pushes `p` into a plugin list (`plugs`)
  2. **also** calls `on(name, p[name])` for each function property, registering it as a listener

Since `emit(name)` calls:

* plugin methods via the plugin list **and then**
* listener set callbacks via the listener map

…the **same function** can run twice for a single event.

> **Best practice**
>
> * Prefer `options.plugins: [...]` for plugin objects (single invocation).
> * Prefer `handle.on(...)` for simple subscriptions.
> * Use `handle.plugin(...)` only if you understand and accept the duplication behavior.

---

# **8. `unmount(target)`**

## **8.1 Signature**

```js
unmount(target) => Promise<void>
```

## **8.2 Parameters**

| Parameter | Type                     | Meaning                                                            |
| --------- | ------------------------ | ------------------------------------------------------------------ |
| `target`  | `MountHandle \| Element` | Either the handle returned by `mount()` or the root element itself |

✅ **Confirmed**

* If you pass a handle, it unmounts `handle.root`
* If you pass an element, it unmounts that element
* If it can’t resolve a valid root or the root is not mounted, it’s a no-op

## **8.3 Unmount sequence**

✅ **Confirmed order**

1. `ctx._fireUnmount()` (runs `ctx.onUnmount(...)` callbacks)
2. legacy plugin call: `_callPlugins("onUnmount", meta, ctx)`
3. `bus.emit("onBeforeUnmount", { root, ctx })`
4. dispose:

   * `disposeNode(root)` (best-effort, wrapped in `deferEffects`)
   * remove `root.__rnrScope` if present
5. `bus.emit("onUnmounted", { root, ctx })`
6. remove internal instance record from the WeakMap

## **8.4 Examples**

### Example A — Unmount via handle

```js
import { mount, unmount } from "/resources/assets/js/reactive/component/mount.js";

const h = mount(MyComp, "#app");
await unmount(h);
```

### Example B — Unmount via root element

```js
import { unmount } from "/resources/assets/js/reactive/component/mount.js";

const root = document.querySelector("#app");
await unmount(root);
```

---

# **9. Summary**

You now have the full API surface for `mount.js`:

* **Global scheduling control** via `setMountScheduler()`
* **Instance creation** via `mount()` with:

  * props, slots, context bag
  * best-effort directive compilation
  * optional hydration mode (SSR-friendly but **does not insert view output**)
* **Clean teardown** via `unmount()` / `handle.dispose()`
* An **event bus** via `handle.on()` and `handle.plugin()`, with clear veto points and known adapter-dependent hooks

---

Reply: **“Begin Chapter 6”** to continue.
