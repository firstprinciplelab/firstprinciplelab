# **RawNode Reactive — `resources/assets/js/reactive/component/mount.js` Documentation**

## **CHAPTER 13 — Reference Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This appendix is the compact reference for `mount.js`.

Use it when you need to quickly answer:

* What does this module export?
* What does the mount handle look like?
* What fields exist on `ctx`?
* Which lifecycle hooks fire?
* Which bus events are emitted?
* Which options are supported?
* What internal state does the module keep?
* Which behavior is confirmed vs adapter-dependent?

This chapter does not introduce new concepts. It condenses the production behavior documented across Chapters 1–12 into a single reference.

---

# **2. Module Identity**

| Field                       | Value                                                                 |
| --------------------------- | --------------------------------------------------------------------- |
| Module name                 | `Rawnode Reactive Mount`                                              |
| File path                   | `resources/assets/js/reactive/component/mount.js`                     |
| Runtime                     | Browser / client DOM                                                  |
| Module format               | Native ESM                                                            |
| Main purpose                | Mount a RawNode Reactive ComponentFactory into a DOM root             |
| Primary exports             | `setMountScheduler`, `mount`, `unmount`                               |
| DOM update engine           | `createLiveDomAdapter(...)`                                           |
| Directive pipeline          | `compileAll(...)` → `applyDirectivesTree(...)` → `compileOnBind(...)` |
| Cleanup primitive           | `disposeNode(root)`                                                   |
| Effect coalescing primitive | `deferEffects(...)`                                                   |

---

# **3. Public Export Reference**

## **3.1 Export table**

| Export              | Type           | Signature                                    | Purpose                                              |
| ------------------- | -------------- | -------------------------------------------- | ---------------------------------------------------- |
| `setMountScheduler` | Function       | `setMountScheduler(p = {})`                  | Configure global mount scheduling policy             |
| `mount`             | Function       | `mount(Factory, elOrSelector, options = {})` | Mount a ComponentFactory into a DOM root             |
| `unmount`           | Async function | `unmount(target)`                            | Dispose a mounted instance by handle or root element |

---

## **3.2 `setMountScheduler()` quick reference**

```js
setMountScheduler({
  mode: "microtask", // "microtask" | "raf" | "idle"
  sliceMs: 7,
});
```

| Option    | Type                             |       Default | Confirmed behavior                            |
| --------- | -------------------------------- | ------------: | --------------------------------------------- |
| `mode`    | `"microtask" \| "raf" \| "idle"` | `"microtask"` | Invalid values are ignored                    |
| `sliceMs` | `number`                         |           `7` | Must be `> 0`; truncated using `sliceMs \| 0` |

### Side effects

`setMountScheduler()` best-effort propagates policy to:

```js
setDirectiveSchedulerPolicy({
  mode: MOUNT_SCHED.mode,
  budgetMs: MOUNT_SCHED.sliceMs,
});

setBindingScheduler({
  mode: MOUNT_SCHED.mode,
  sliceMs: MOUNT_SCHED.sliceMs,
});

setDeferDomPolicy({
  mode: MOUNT_SCHED.mode === "microtask" ? "sync" : MOUNT_SCHED.mode,
  budgetMs: MOUNT_SCHED.sliceMs,
});
```

> **Note**
> `setDeferDomPolicy` is loaded through dynamic import. If that import fails, the module still works.

---

## **3.3 `mount()` quick reference**

```js
const handle = mount(Factory, "#app", {
  props: {},
  slots: {},
  scheduler: { mode: "microtask", sliceMs: 7 },
  context: {},
  plugins: [],
  hydrate: false,
  onMounted(ctx) {},
  rebindOnMorph: true,
  htmlUnsafe: false,
});
```

### Required ComponentFactory shape

```js
const Factory = {
  __rnr: {
    name: "ComponentName",
    options: {},
  },

  __setup(props, ctx) {
    return document.createElement("div");
  },
};
```

### Throws

| Condition           | Error                                                                               |
| ------------------- | ----------------------------------------------------------------------------------- |
| Invalid root target | `Error("[component.mount] invalid mount target")`                                   |
| Invalid factory     | `TypeError("[component.mount] expected a ComponentFactory created by component()")` |

---

## **3.4 `unmount()` quick reference**

```js
await unmount(handle);
await unmount(rootElement);
```

`unmount()` accepts:

* a mount handle returned by `mount()`
* a root `Element`

If the target is invalid or not currently mounted, it returns without throwing.

---

# **4. Mount Options Reference**

## **4.1 Full options table**

| Option          | Type                  |     Default | Purpose                                                  | Notes                                     |
| --------------- | --------------------- | ----------: | -------------------------------------------------------- | ----------------------------------------- |
| `props`         | `object`              |        `{}` | Initial props passed to `__setup(props, ctx)`            | Later updated with `handle.setProps(...)` |
| `slots`         | `object`              |        `{}` | Slot values/producers used for `<slot>` projection       | Values are normalized to functions        |
| `scheduler`     | `{ mode?, sliceMs? }` | `undefined` | Calls `setMountScheduler(...)` before context creation   | Global policy, not per-instance           |
| `context`       | `object`              | `undefined` | Seeds values into `ctx.provide(...)`                     | Applied after legacy `onCreate`           |
| `plugins`       | `object[]`            |        `[]` | Local mount-bus plugins                                  | Used by `createBus(...)`                  |
| `hydrate`       | `boolean`             |     `false` | Use adapter hydration path instead of replace/morph      | Returned view is not inserted             |
| `onMounted`     | `(ctx) => void`       | `undefined` | Host callback after render commit + directive pass       | Runs after every render                   |
| `rebindOnMorph` | `boolean`             |      `true` | Controls whether mount passes morph callbacks to adapter | Adapter-dependent                         |
| `htmlUnsafe`    | `boolean`             |     `false` | Forwarded into adapter replace options                   | Adapter-dependent; not a sanitizer        |

---

## **4.2 Recommended option presets**

### Standard client component

```js
mount(App, "#app", {
  props: {},
});
```

### SSR island hydration

```js
mount(Island, "#island", {
  hydrate: true,
  props: {},
});
```

### Heavy page / smoother rendering

```js
mount(App, "#app", {
  scheduler: {
    mode: "raf",
    sliceMs: 8,
  },
});
```

### Async setup with fallback slot

```js
const AsyncCard = {
  __rnr: {
    name: "AsyncCard",
    options: { suspense: true },
  },

  async __setup() {
    await new Promise((r) => setTimeout(r, 500));

    const el = document.createElement("div");
    el.textContent = "Loaded";
    return el;
  },
};

mount(AsyncCard, "#app", {
  slots: {
    fallback: () => {
      const el = document.createElement("div");
      el.textContent = "Loading...";
      return el;
    },
  },
});
```

---

# **5. Mount Handle Shape**

`mount()` returns a handle.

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

## **5.1 Handle members**

| Member            | Type               | Meaning                                    |
| ----------------- | ------------------ | ------------------------------------------ |
| `root`            | `Element`          | Mount root element                         |
| `context`         | `ComponentContext` | Runtime context passed to `__setup`        |
| `dispose()`       | `async function`   | Calls `unmount(handle)`                    |
| `rerender()`      | `async function`   | Re-runs `renderOnce()` using current props |
| `setProps(patch)` | `async function`   | Shallow-merges props and rerenders         |
| `plugin(p)`       | `function`         | Adds a local bus plugin object             |
| `on(name, fn)`    | `function`         | Subscribes to a local bus event            |

---

## **5.2 No-op handle shape when legacy `onCreate` vetoes**

If `_legacyPluginCall("onCreate", meta, ctx)` returns `false`, `mount()` returns:

```js
{
  root,
  dispose: async () => {},
  context: ctx,
  rerender: async () => {},
  setProps: async () => {},
  plugin: () => () => {},
  on: () => () => {},
}
```

This means host code can still call handle methods safely, but nothing renders.

---

# **6. Component Context (`ctx`) Reference**

`ctx` is created once per mount and passed to:

```js
Factory.__setup(ctx.props, ctx)
```

## **6.1 Context shape**

```ts
type ComponentContext = {
  name: string;
  id: string;

  root: Element;
  props: Record<string, any>;
  slots: Record<string, () => any>;

  provide(key: string, value: any): void;
  use(key: string, fallback?: any): any;

  onMount(fn: () => void): void;
  onUnmount(fn: () => void): void;
  onError(fn: (err: any) => void): void;

  emit(event: string, payload?: any): void;
  on(event: string, fn: (payload: any) => void): () => void;

  schedule: "microtask" | "raf" | "idle";
  priority: string;

  _fireMount(): void;
  _fireUnmount(): void;
  _fireError(err: any): void;
};
```

---

## **6.2 Context field table**

| Field          | Type      | Meaning                                  |
| -------------- | --------- | ---------------------------------------- |
| `ctx.name`     | `string`  | Component name from `Factory.__rnr.name` |
| `ctx.id`       | `string`  | Random id like `c_ab12cd`                |
| `ctx.root`     | `Element` | Mount root                               |
| `ctx.props`    | `object`  | Current props object                     |
| `ctx.slots`    | `object`  | Normalized slot functions                |
| `ctx.schedule` | `string`  | Current mount scheduler mode             |
| `ctx.priority` | `string`  | `meta.options.priority` or `"normal"`    |

---

## **6.3 Context methods**

| Method      | Signature              | Meaning                                          |
| ----------- | ---------------------- | ------------------------------------------------ |
| `provide`   | `provide(k, v)`        | Store value in local dependency bag              |
| `use`       | `use(k, fallback)`     | Read provided value or fallback                  |
| `onMount`   | `onMount(fn)`          | Register callback fired after render commit      |
| `onUnmount` | `onUnmount(fn)`        | Register callback fired during unmount           |
| `onError`   | `onError(fn)`          | Register callback fired when async setup rejects |
| `emit`      | `emit(event, payload)` | Emit component-local event                       |
| `on`        | `on(event, fn)`        | Subscribe to component-local event               |

---

## **6.4 Internal context methods**

| Method            | Called by              | Purpose                           |
| ----------------- | ---------------------- | --------------------------------- |
| `_fireMount()`    | `mount.js`             | Runs registered mount callbacks   |
| `_fireUnmount()`  | `unmount()`            | Runs registered unmount callbacks |
| `_fireError(err)` | async setup error path | Runs registered error callbacks   |

> **Warning**
> These internal methods are exposed on `ctx`, but application code should not call them directly.

---

# **7. Component Metadata Reference**

`mount.js` reads the following from `Factory.__rnr`.

```ts
type ComponentMeta = {
  name: string;
  options?: {
    priority?: string;
    scopedStyles?: boolean;
    suspense?: boolean;
  };
};
```

## **7.1 Metadata table**

| Field                  | Type      | Used by                         | Meaning                                    |
| ---------------------- | --------- | ------------------------------- | ------------------------------------------ |
| `name`                 | `string`  | `ctx.name`, scoped style marker | Human/runtime component name               |
| `options.priority`     | `string`  | `ctx.priority`                  | Priority hint only                         |
| `options.scopedStyles` | `boolean` | style scoping path              | Enables scoped style processing            |
| `options.suspense`     | `boolean` | async setup path                | Enables fallback slot while awaiting setup |

---

# **8. View Output Conversion Reference**

`Factory.__setup(...)` returns a “view”. `mount.js` converts it through `_toNode(...)`.

## **8.1 Conversion table**

| Input                | Output                                                                    |
| -------------------- | ------------------------------------------------------------------------- |
| `null` / `undefined` | `document.createTextNode("")`                                             |
| DOM Node / Fragment  | Returned as-is                                                            |
| `string`             | Parsed as HTML through `<template>.innerHTML`, returns `template.content` |
| `function`           | Called recursively and converted again                                    |
| Other value          | `document.createTextNode(String(value))`                                  |

---

## **8.2 Safe rendering examples**

### Safe text

```js
__setup(props) {
  const el = document.createElement("p");
  el.textContent = props.message;
  return el;
}
```

### Trusted HTML only

```js
__setup() {
  return `<strong>Trusted HTML only</strong>`;
}
```

> **Warning**
> Returning strings is HTML insertion, not text insertion.

---

# **9. Slot Projection Reference**

## **9.1 Slot normalization**

Input:

```js
slots: {
  title: "Hello",
  body: () => document.createElement("p"),
}
```

Becomes:

```js
ctx.slots = {
  title: () => "Hello",
  body: () => document.createElement("p"),
}
```

---

## **9.2 Projection rule**

`mount.js` scans the rendered node for:

```html
<slot></slot>
<slot name="header"></slot>
```

Then replaces each slot element with:

1. matching named slot (`slots[name]`)
2. otherwise default slot (`slots.default`)
3. otherwise an empty text node

## **9.3 Slot name table**

| Slot element                  | Slot lookup order        |
| ----------------------------- | ------------------------ |
| `<slot></slot>`               | `default`                |
| `<slot name="header"></slot>` | `header`, then `default` |
| `<slot name="footer"></slot>` | `footer`, then `default` |

---

# **10. Lifecycle Reference**

## **10.1 Initial mount lifecycle**

```text
mount()
  ↓
resolve root
  ↓
validate Factory
  ↓
unmount previous instance on same root, if any
  ↓
apply options.scheduler, if present
  ↓
create ctx
  ↓
legacy plugin onCreate(meta, ctx)
  ↓
apply options.context via ctx.provide(...)
  ↓
create local bus
  ↓
create Live DOM adapter
  ↓
renderOnce()
```

---

## **10.2 `renderOnce()` lifecycle**

```text
renderOnce()
  ↓
guard: if !alive or inRender, return
  ↓
Factory.__setup(ctx.props, ctx)
  ↓
if Promise:
  optional suspense fallback
  await result
  catch async error
  ↓
_toNode(view)
  ↓
projectSlots(node, ctx.slots)
  ↓
process scoped styles, if enabled
  ↓
deferEffects(DOM commit)
  ↓
hydrate OR replace
  ↓
deferEffects(directive pass)
  ↓
legacy onMount(meta, ctx)
  ↓
ctx._fireMount()
  ↓
options.onMounted(ctx)
  ↓
yield once
```

---

## **10.3 Unmount lifecycle**

```text
unmount(target)
  ↓
resolve root from handle or Element
  ↓
find instance record in WeakMap
  ↓
ctx._fireUnmount()
  ↓
legacy onUnmount(meta, ctx)
  ↓
bus.emit("onBeforeUnmount", { root, ctx })
  ↓
rec.dispose()
  ↓
bus.emit("onUnmounted", { root, ctx })
  ↓
INST.delete(root)
```

---

# **11. Bus Event Reference**

`mount.js` contains a local bus created by `createBus(options.plugins)`.

## **11.1 Confirmed bus events**

| Event             | Payload / Args              | When fired                   |            Can veto? |
| ----------------- | --------------------------- | ---------------------------- | -------------------: |
| `onDirectivePass` | `{ root, phase: "start" }`  | Before directive pass starts |                ✅ Yes |
| `onDirectivePass` | `{ root, phase: "end" }`    | After directive pass ends    |       Not meaningful |
| `onError`         | `(err, { phase: "setup" })` | Async setup Promise rejects  | Return value ignored |
| `onBeforeHydrate` | `{ root, ctx }`             | Before adapter hydration     |                ✅ Yes |
| `onBeforeUnmount` | `{ root, ctx }`             | Before disposal              | Return value ignored |
| `onUnmounted`     | `{ root, ctx }`             | After disposal               | Return value ignored |

---

## **11.2 Adapter-dependent bus events**

These are intended by `mount.js`, but depend on whether the adapter consumes the `opts.on` callbacks passed to it.

| Event          | Payload                  | Status               |
| -------------- | ------------------------ | -------------------- |
| `onHydrated`   | `{ root, ctx }`          | ⚠️ Adapter-dependent |
| `onMorphStart` | `{ root, ctx }`          | ⚠️ Adapter-dependent |
| `onMorphEnd`   | `{ root, ctx, summary }` | ⚠️ Adapter-dependent |

> **Note**
> The provided Live DOM adapter has its own hook system. If you need low-level morph hooks, verify adapter support directly.

---

## **11.3 Bus plugin shape**

```ts
type MountBusPlugin = {
  onDirectivePass?(info: { root: Element; phase: "start" | "end" }): any;
  onError?(err: any, meta: { phase: "setup" }): any;
  onBeforeHydrate?(info: { root: Element; ctx: ComponentContext }): any;
  onBeforeUnmount?(info: { root: Element; ctx: ComponentContext }): any;
  onUnmounted?(info: { root: Element; ctx: ComponentContext }): any;

  // adapter-dependent:
  onHydrated?(info: { root: Element; ctx: ComponentContext }): any;
  onMorphStart?(info: { root: Element; ctx: ComponentContext }): any;
  onMorphEnd?(info: { root: Element; ctx: ComponentContext; summary?: any }): any;
};
```

---

## **11.4 Veto behavior**

`bus.emit(...)` returns `false` if any plugin/listener returns `false`.

Confirmed veto points:

```js
if (bus.emit("onDirectivePass", { root: targetRoot, phase: "start" }) === false) return;
```

```js
if (bus.emit("onBeforeHydrate", { root, ctx }) === false) return;
```

---

# **12. Legacy Plugin Hook Reference**

`mount.js` imports:

```js
import { _callPlugins as _legacyPluginCall } from "./plugins.js";
```

## **12.1 Hooks called by `mount.js`**

| Hook        | Args          | When                                   |      Can veto? |
| ----------- | ------------- | -------------------------------------- | -------------: |
| `onCreate`  | `(meta, ctx)` | Before context extras and first render |          ✅ Yes |
| `onMount`   | `(meta, ctx)` | After render commit + directive pass   | Return ignored |
| `onUnmount` | `(meta, ctx)` | During unmount                         | Return ignored |

---

## **12.2 Legacy `onCreate` veto**

If:

```js
_legacyPluginCall("onCreate", meta, ctx) === false
```

then `mount()` returns a no-op handle and does not render.

---

# **13. Internal State Snapshot**

## **13.1 Module-global scheduler**

```js
let MOUNT_SCHED = {
  mode: "microtask",
  sliceMs: 7,
};
```

## **13.2 Instance registry**

```js
const INST = new WeakMap();
```

Shape:

```ts
WeakMap<Element, InstanceRecord>
```

## **13.3 Instance record shape**

```ts
type InstanceRecord = {
  meta: ComponentMeta;
  ctx: ComponentContext;
  adapter: LiveDomAdapter;
  bus: MountBus;
  handle: MountHandle;

  dispose(): Promise<void>;
};
```

Actual record structure:

```js
INST.set(root, {
  meta,
  ctx,
  adapter,
  bus,
  handle,

  dispose: async () => {
    try { await deferEffects(() => disposeNode(root)); } catch {}
    try {
      if (hasScoped && root && root.__rnrScope) {
        delete root.__rnrScope;
      }
    } catch {}
  },
});
```

---

## **13.4 Local render state**

Inside `mount()`:

```js
let alive = true;
let inRender = false;
let lastNode = null;

const rebindOnMorph = options.rebindOnMorph !== false;
const htmlUnsafe = options.htmlUnsafe === true;
const hasScoped = meta.options && meta.options.scopedStyles === true;
```

### Notes

| Variable        | Meaning                                                          |
| --------------- | ---------------------------------------------------------------- |
| `alive`         | Intended render guard; currently never set to `false` on unmount |
| `inRender`      | Prevents overlapping renders                                     |
| `lastNode`      | Assigned after render, but not otherwise used                    |
| `rebindOnMorph` | Controls adapter callback object                                 |
| `htmlUnsafe`    | Forwarded to adapter replace                                     |
| `hasScoped`     | Enables root scope marker + scoped style processing              |

---

# **14. Directive Pass Reference**

## **14.1 Function**

```js
async function runDirectivePass(targetRoot, dataContext)
```

## **14.2 Phase order**

```js
compileAll(targetRoot, dataContext);
applyDirectivesTree(targetRoot, dataContext);
compileOnBind(targetRoot, dataContext);
```

## **14.3 Error handling**

Each phase is wrapped in its own `try/catch`.

| Phase                      | Error log                                         |
| -------------------------- | ------------------------------------------------- |
| `compileAll(...)`          | `console.error("Advanced directives failed:", e)` |
| `applyDirectivesTree(...)` | `console.error("Core directives failed:", e)`     |
| `compileOnBind(...)`       | `console.error("Bind/On directives failed:", e)`  |

## **14.4 Yielding**

`_runPhases(...)` yields after each phase except the final one:

```js
if (i < phases.length - 1) await _yieldOnce();
```

---

# **15. DOM Commit Reference**

## **15.1 Normal render path**

```js
await adapter.replace(root, node, {
  schedule: MOUNT_SCHED.mode,
  ctx,
  htmlUnsafe,
  on: rebindOnMorph ? {
    beforeMorph() {
      bus.emit("onMorphStart", { root, ctx });
    },
    afterMorph(_mCtx) {
      bus.emit("onMorphEnd", {
        root,
        ctx,
        summary: _mCtx && _mCtx.summary,
      });
    },
  } : undefined,
});
```

## **15.2 Hydration path**

```js
await adapter.hydrate(root, ctx, {
  schedule: MOUNT_SCHED.mode,
  on: {
    afterHydrate() {
      bus.emit("onHydrated", { root, ctx });
    },
  },
});
```

## **15.3 Important hydration fact**

In hydration mode:

```js
node = _toNode(view);
```

still happens, but the rendered `node` is **not inserted**.

Hydration uses:

```js
adapter.hydrate(root, ctx, ...)
```

not:

```js
adapter.replace(root, node, ...)
```

---

# **16. Error Behavior Reference**

## **16.1 Error table**

| Error source              |     Caught by `mount.js`? | Result                                        |
| ------------------------- | ------------------------: | --------------------------------------------- |
| Invalid root              |    ✅ Throws synchronously | `Error(...)`                                  |
| Invalid factory           |    ✅ Throws synchronously | `TypeError(...)`                              |
| Legacy plugin errors      | Depends on plugin runtime | Usually isolated by plugin system             |
| Async setup rejection     |                     ✅ Yes | `ctx.onError`, bus `onError`, empty text view |
| Synchronous setup throw   |   ⚠️ Not directly wrapped | Can surface as rejected render promise        |
| Directive phase errors    |                     ✅ Yes | Logged, phase continues                       |
| Lifecycle callback errors |                     ✅ Yes | Swallowed                                     |
| Bus listener errors       |                     ✅ Yes | Swallowed                                     |
| Unmount disposal errors   |                     ✅ Yes | Swallowed                                     |

---

## **16.2 Async setup error path**

```text
Promise rejects
  ↓
ctx._fireError(e)
  ↓
bus.emit("onError", e, { phase: "setup" })
  ↓
view = document.createTextNode("")
```

---

# **17. Cleanup Reference**

## **17.1 Cleanup on unmount**

`unmount()` triggers:

```js
await rec.dispose();
```

which calls:

```js
await deferEffects(() => disposeNode(root));
```

Then removes scoped root marker:

```js
delete root.__rnrScope;
```

## **17.2 What unmount does not guarantee**

`unmount()` does not explicitly guarantee that:

* the root element is removed
* root DOM content is cleared
* scoped style handles in `root.__rnrStyleScopes` are unmounted
* returned handle becomes invalidated
* `alive` becomes `false`

If you want to clear root content:

```js
await handle.dispose();
handle.root.textContent = "";
```

If you use runtime scoped styles frequently, consider cleanup:

```js
mount(App, "#app", {
  plugins: [
    {
      onBeforeUnmount({ root }) {
        const scopes = root.__rnrStyleScopes;
        if (Array.isArray(scopes)) {
          scopes.forEach((scope) => {
            try { scope.unmount(root); } catch {}
          });
        }
      },
    },
  ],
});
```

---

# **18. Glossary**

| Term                  | Meaning                                                                     |
| --------------------- | --------------------------------------------------------------------------- |
| **ComponentFactory**  | Object with `__rnr` metadata and `__setup(props, ctx)`                      |
| **Root**              | DOM `Element` used as the mount boundary                                    |
| **Context (`ctx`)**   | Per-instance runtime object passed to setup and directives                  |
| **Mount handle**      | Object returned by `mount()` for updates and teardown                       |
| **Scheduler policy**  | Global `{ mode, sliceMs }` controlling cooperative yielding                 |
| **Directive pass**    | Post-render sequence that compiles and binds `r-*` / related directives     |
| **Hydration**         | Binding existing DOM without replacing it with setup output                 |
| **Morph / replace**   | Normal DOM commit path through the Live DOM adapter                         |
| **Slot projection**   | Literal replacement of `<slot>` elements with provided slot content         |
| **Scoped styles**     | Runtime CSS scoping triggered by `meta.options.scopedStyles === true`       |
| **Legacy plugin**     | Global component plugin runtime accessed through `_callPlugins(...)`        |
| **Mount bus**         | Local per-mount event/plugin system created by `createBus(...)`             |
| **Veto**              | Returning `false` from a hook to stop a phase                               |
| **Effect coalescing** | Grouping reactive effect scheduling via `deferEffects(...)` during DOM work |

---

# **19. Production Checklist**

Use this before shipping components mounted through `mount.js`.

## **19.1 Correctness**

* [ ] Mount target exists before calling `mount()`
* [ ] Factory exposes `__rnr` and `__setup`
* [ ] `props` are treated as render inputs
* [ ] `setProps()` calls are batched when frequent
* [ ] `handle.dispose()` is called before removing owned roots

## **19.2 Security**

* [ ] User content is rendered with `textContent`, not string HTML
* [ ] Slot strings are trusted or sanitized
* [ ] Hydrated server DOM is trusted/escaped
* [ ] Scoped CSS is not generated from untrusted input
* [ ] Plugins are trusted code

## **19.3 Performance**

* [ ] Scheduler policy is set once at app startup
* [ ] Large pages use `"raf"` or `"idle"` if needed
* [ ] Hot updates use signals/effects instead of full rerenders
* [ ] Large DOM roots are split into islands when practical
* [ ] Hydration rerenders are minimized unless directives are idempotent

## **19.4 Debugging**

* [ ] `onDirectivePass` instrumentation exists for difficult pages
* [ ] `ctx.onError(...)` is used for async setup
* [ ] `effect-shim` diagnostics are available during development
* [ ] Scoped style cleanup is verified if frequent mount/unmount happens

---

# **20. Complete Minimal Reference Example**

```html
<div id="app"></div>

<script type="module">
  import {
    mount,
    unmount,
    setMountScheduler,
  } from "/resources/assets/js/reactive/component/mount.js";

  setMountScheduler({
    mode: "microtask",
    sliceMs: 7,
  });

  const App = {
    __rnr: {
      name: "App",
      options: {
        suspense: true,
        scopedStyles: false,
        priority: "normal",
      },
    },

    async __setup(props, ctx) {
      ctx.onMount(() => console.log("mounted:", ctx.id));
      ctx.onUnmount(() => console.log("unmounted:", ctx.id));
      ctx.onError((err) => console.warn("error:", err));

      ctx.save = () => {
        ctx.emit("save", { name: ctx.props.name });
      };

      const root = document.createElement("section");

      const title = document.createElement("h1");
      title.textContent = `Hello ${ctx.props.name}`;

      const slot = document.createElement("slot");
      slot.setAttribute("name", "default");

      root.append(title, slot);
      return root;
    },
  };

  let handle = mount(App, "#app", {
    props: {
      name: "RawNode",
    },

    slots: {
      default: () => {
        const p = document.createElement("p");
        p.textContent = "Projected content.";
        return p;
      },
    },

    plugins: [
      {
        onDirectivePass({ phase }) {
          console.log("directive phase:", phase);
        },

        onBeforeUnmount({ ctx }) {
          console.log("before unmount:", ctx.name);
        },

        onUnmounted({ ctx }) {
          console.log("unmounted:", ctx.name);
        },
      },
    ],

    onMounted(ctx) {
      console.log("render committed:", ctx.id);
    },
  });

  handle.context.on("save", (payload) => {
    console.log("component save event:", payload);
  });

  await handle.setProps({
    name: "Reactive",
  });

  await unmount(handle);
  handle = null;
</script>
```

---

# **21. Final Summary**

`mount.js` is the RawNode Reactive component mounting boundary.

It is responsible for:

* validating ComponentFactories
* resolving browser DOM roots
* creating the component context
* executing sync/async setup
* normalizing view output into DOM
* projecting slots
* coordinating scoped styles
* committing DOM through the Live DOM adapter
* running directive compilation
* firing lifecycle hooks
* exposing a compact update/dispose handle
* disposing runtime bindings on unmount

The most important production facts are:

* `mount()` is **browser-only**.
* Scheduler policy is **module-global**.
* `hydrate: true` binds existing DOM and does **not** insert setup output.
* String view/slot output is parsed as HTML.
* `onMounted` / `ctx.onMount` fire after every render, not only once.
* Always call `dispose()` / `unmount()` before removing owned roots.
* Treat adapter-level morph/hydration callback events as adapter-dependent unless verified.

---

**End of documentation.**
