# **RawNode Reactive — `createComponent.js` Documentation**

`Module:` `resources/assets/js/reactive/component/createComponent.js`

## **CHAPTER 13 — Reference Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Appendix**

This appendix is the compact reference companion for the full `createComponent.js` documentation.

Use it when you need to quickly check:

* exported APIs
* factory shape
* instance shape
* context shape
* lifecycle hook order
* plugin hook names
* runtime option shape
* prop resolution behavior
* slot behavior
* hydration behavior
* state snapshots
* glossary terms
* confirmed caveats and code-truth mismatches

The appendix is intentionally dense, but still tied to the runtime behavior of the provided source. The source module exports `createComponent`, `createApp`, and `component`, creates a signal-backed context per mount, attaches or hydrates DOM through the Live DOM adapter, compiles directives through `compileAll()`, scopes CSS through `styleScope()`, and dispatches component lifecycle taps through the plugin runtime.     

---

# **2. Public Export Appendix**

## **2.1 Export Inventory**

| Export            | Type     | Primary purpose                                                                  | Runtime status |
| ----------------- | -------- | -------------------------------------------------------------------------------- | -------------- |
| `createComponent` | function | Primary modern component factory                                                 | ✅ Active       |
| `createApp`       | function | App-named factory with the same current runtime structure as `createComponent()` | ✅ Active       |
| `component`       | function | Legacy compatibility shim                                                        | ✅ Active       |

---

## **2.2 Recommended Usage**

| Situation                                                | Recommended export                                            |
| -------------------------------------------------------- | ------------------------------------------------------------- |
| New component code                                       | `createComponent`                                             |
| Root app shell naming                                    | `createApp`                                                   |
| Existing legacy `(props, ctx) => view` code              | `component`                                                   |
| Selector-based convenience mounting                      | `component/index.js` bridge, not this file directly           |
| Inline child component insertion in `html`...` templates | `slot(...)` from `component/index.js`, not this file directly |

The direct `createComponent.js` API expects real DOM targets for `mount()`. The separate `component/index.js` bridge adds conveniences such as selector resolution and inline child slots. 

---

# **3. Factory Shape Appendix**

## **3.1 Factory Returned by `createComponent()` / `createApp()`**

```ts
type ComponentFactory = {
    mount(
        target: Element | DocumentFragment,
        props?: Record<string, any>,
        children?: Record<string, any>,
        runtime?: ComponentRuntimeOptions
    ): ComponentInstance;

    __call__(
        props?: Record<string, any>,
        children?: Record<string, any>
    ): Node | DocumentFragment | HTMLElement | string | Promise<any>;

    readonly name: string;
};
```

---

## **3.2 Factory Members**

| Member     | Type     | Meaning                                   | Notes                                 |
| ---------- | -------- | ----------------------------------------- | ------------------------------------- |
| `mount`    | function | Creates a real mounted instance           | Browser DOM required                  |
| `__call__` | function | Preview / legacy-compatible template call | Uses fake context; does not run setup |
| `name`     | getter   | Returns normalized component name         | Defaults to `"Component"`             |

---

## **3.3 Factory Creation Errors**

| Condition                                       | Error                                                              |
| ----------------------------------------------- | ------------------------------------------------------------------ |
| `definition` missing                            | `TypeError("[createComponent] definition object is required")`     |
| `definition` not an object                      | `TypeError("[createComponent] definition object is required")`     |
| `definition.template` missing or not a function | `TypeError("[createComponent] \"Name\" requires a template(ctx)")` |

---

# **4. Mounted Instance Appendix**

## **4.1 Instance Shape**

```ts
type ComponentInstance = {
    uid: string;
    name: string;

    readonly el: Element | DocumentFragment | null;
    readonly ctx: ComponentContext;

    update(nextProps?: Record<string, any>): void;
    unmount(): void;
};
```

---

## **4.2 Instance Members**

| Member               | Type     | Meaning                     | Important note                                                |
| -------------------- | -------- | --------------------------- | ------------------------------------------------------------- |
| `uid`                | string   | Unique id for this instance | Generated as `"c_" + counter.toString(36)`                    |
| `name`               | string   | Normalized component name   | Same as `ctx.name`                                            |
| `el`                 | getter   | Resolved root reference     | Can be an `Element`, `DocumentFragment`, or `null` at runtime |
| `ctx`                | getter   | Stable component context    | Main author-facing runtime object                             |
| `update(nextProps?)` | function | Replaces resolved props     | Does not rerun `template()`                                   |
| `unmount()`          | function | Cleans up live behavior     | Does not remove DOM nodes                                     |

---

## **4.3 Instance State Machine**

```text
created by mount()
  │
  ├─ ctx exists
  ├─ props signal exists
  ├─ setup has run
  ├─ template has run
  │
  ▼
deferred attach/hydrate pending
  │
  ▼
directives compiled
  │
  ▼
mounted = true
  │
  ├─ update(nextProps)
  │    └─ props signal replaced
  │
  └─ unmount()
       ├─ directive cleanup
       ├─ style scope cleanup
       ├─ local unmount hooks
       └─ mounted = false
```

---

# **5. Component Definition Appendix**

## **5.1 Definition Shape**

```ts
type ComponentDefinition = {
    name?: string;

    template: (
        ctx: ComponentContext
    ) =>
        | Node
        | DocumentFragment
        | HTMLElement
        | string
        | Promise<Node | DocumentFragment | HTMLElement | string>;

    setup?: (
        ctx: ComponentContext
    ) => {
        state?: any;
        methods?: any;
        provide?: Record<string, any>;
        onCleanup?: () => void;
    } | void;

    props?:
        | string[]
        | Record<string, {
            default?: any;
            validate?: (v: any) => boolean;
        }>;

    slots?: string[];
    style?: string | (() => string);
    directives?: boolean | Record<string, any>;
    scheduler?: {
        mode?: "microtask" | "raf" | "idle";
        sliceMs?: number;
    };
    plugins?: any[];
};
```

---

## **5.2 Definition Option Table**

| Option       | Active in this file? | Default          | Meaning                                 |
| ------------ | -------------------- | ---------------- | --------------------------------------- |
| `name`       | ✅ Yes                | `"Component"`    | Component identity label                |
| `template`   | ✅ Yes                | required         | Produces initial view                   |
| `setup`      | ✅ Yes                | `undefined`      | Prepares state, methods, provide values |
| `props`      | ✅ Yes                | `undefined`      | Controls prop resolution                |
| `slots`      | ⚠️ Shape only        | `undefined`      | Not consumed directly by this file      |
| `style`      | ✅ Yes                | `undefined`      | Runtime scoped CSS source               |
| `directives` | ⚠️ Shape only        | `undefined`      | Not consumed directly by this file      |
| `scheduler`  | ✅ Yes                | directive policy | Configures `ctx.schedule`               |
| `plugins`    | ⚠️ Shape only        | `undefined`      | Not directly installed by this file     |

---

## **5.3 Template Return Matrix**

| `template(ctx)` returns | Runtime result            |
| ----------------------- | ------------------------- |
| `null`                  | empty `DocumentFragment`  |
| `undefined`             | empty `DocumentFragment`  |
| `string`                | `Text` node               |
| `Node`                  | used as-is                |
| `HTMLElement`           | used as-is                |
| `DocumentFragment`      | used as-is                |
| `Promise<T>`            | resolved, then normalized |

> **Warning**
> Returned strings are **not parsed as HTML**. They become text nodes.

---

# **6. Runtime Mount Options Appendix**

## **6.1 Runtime Shape**

```ts
type ComponentRuntimeOptions = {
    parentCtx?: ComponentContext;
    hydrate?: boolean;
    childrenOnly?: boolean;

    // Code-confirmed, although not fully listed in this file's mount JSDoc:
    initialState?: object;
    ssr?: {
        state?: object;
    };
};
```

---

## **6.2 Runtime Option Table**

| Option         | Type               | Default     | Meaning                                                 |
| -------------- | ------------------ | ----------- | ------------------------------------------------------- |
| `parentCtx`    | `ComponentContext` | `undefined` | Parent context for provide/inject inheritance           |
| `hydrate`      | `boolean`          | `false`     | Attach behavior to existing target DOM                  |
| `childrenOnly` | `boolean`          | `false`     | Preserve target element and replace/morph only children |
| `initialState` | `object`           | `undefined` | Client-side state seed for `ctx.state`                  |
| `ssr.state`    | `object`           | `undefined` | SSR state seed for `ctx.state`                          |

---

## **6.3 State Seed Precedence**

```text
runtime.ssr.state
  wins over
runtime.initialState
  wins over
empty object
```

Then `setup(ctx)` may return `state`, which is shallow-merged into the chosen state object.

```js
MyComponent.mount(root, {}, {}, {
    initialState: { source: "client", open: false },
    ssr: {
        state: { source: "server" }
    }
});
```

Effective initial state:

```js
{
    source: "server"
}
```

If setup then returns:

```js
return {
    state: {
        open: true
    }
};
```

Final `ctx.state` becomes:

```js
{
    source: "server",
    open: true
}
```

---

# **7. Component Context Appendix**

## **7.1 Runtime Context Shape**

```ts
type ComponentContext = {
    name: string;
    uid: string;
    el: Element | null;

    isMounted: (() => boolean) & {
        set(next: boolean): void;
    };

    readonly props: Readonly<Record<string, any>>;
    slots: Record<string, () => Node[]>;

    state: Record<string, any>;
    methods: Record<string, Function>;

    provide(key: string, value: any): void;
    inject(key: string, fallback?: any): any;

    signal: typeof signal;
    computed: typeof computed;
    effect: typeof effect;
    memo: typeof memo;
    batch: typeof batch;
    onCleanup: typeof onCleanup;

    onError(fn: (err: any) => void): void;
    onMount(fn: () => void): void;
    onUnmount(fn: () => void): void;
    onBeforeUpdate(fn: () => void): void;
    onUpdate(fn: () => void): void;

    schedule: {
        setPolicy(opts: { mode?: "microtask" | "raf" | "idle"; sliceMs?: number }): void;
        nextTick(fn: Function): void;
        postMeasure(fn: Function): void;
    };

    // Internal:
    __bag?: object;
};
```

---

## **7.2 Context Field Reference**

| Field            | Kind              | Meaning                                          |
| ---------------- | ----------------- | ------------------------------------------------ |
| `name`           | value             | Component name                                   |
| `uid`            | value             | Instance id                                      |
| `el`             | mutable reference | Resolved element reference after materialization |
| `isMounted`      | signal            | Mount status                                     |
| `props`          | getter            | Current resolved props                           |
| `slots`          | object            | Normalized slot producers                        |
| `state`          | object            | Component state bag                              |
| `methods`        | object            | Component method bag                             |
| `provide`        | function          | Writes to dependency bag                         |
| `inject`         | function          | Reads from dependency bag / parent chain         |
| `signal`         | function          | Reactive signal creator                          |
| `computed`       | function          | Computed getter creator                          |
| `effect`         | function          | Reactive effect creator                          |
| `memo`           | function          | Memo helper                                      |
| `batch`          | function          | Batched writes                                   |
| `onCleanup`      | function          | Reactive cleanup registrar                       |
| `onError`        | function          | Local error handler registration                 |
| `onMount`        | function          | Mount hook registration                          |
| `onUnmount`      | function          | Unmount hook registration                        |
| `onBeforeUpdate` | function          | Pre-update hook registration                     |
| `onUpdate`       | function          | Post-update hook registration                    |
| `schedule`       | object            | Local scheduler helper                           |

---

## **7.3 Context Caveats**

| Caveat                                                                                     | Meaning                                                          |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| `ctx.state` and `ctx.methods` exist at runtime even though the original typedef omits them | ✅ Code-confirmed                                                 |
| `ctx.props` is a getter backed by a signal                                                 | Effects can react to `update()` when they read it                |
| `ctx.__bag` exists internally                                                              | Use `provide()` / `inject()`, not direct bag mutation            |
| `ctx.schedule` is shared per factory                                                       | `setPolicy()` can affect sibling instances from the same factory |
| `ctx.onCleanup` is reactive cleanup, not primary component teardown                        | Prefer `ctx.onUnmount()` for component-level cleanup             |

The reactivity methods exposed on `ctx` come through `effect-shim.js`, which wraps the core reactivity engine and provides `signal`, `computed`, `memo`, `effect`, `batch`, `onCleanup`, `deferEffects`, and related helpers. 

---

# **8. Lifecycle Hook Appendix**

## **8.1 Local Lifecycle Hooks**

| Hook          | Register with            | Fires when                                                         |
| ------------- | ------------------------ | ------------------------------------------------------------------ |
| Mount         | `ctx.onMount(fn)`        | After attach/hydrate, directive compilation, and `isMounted(true)` |
| Unmount       | `ctx.onUnmount(fn)`      | During `inst.unmount()` after directive/style cleanup starts       |
| Before update | `ctx.onBeforeUpdate(fn)` | Synchronously before props signal replacement                      |
| Update        | `ctx.onUpdate(fn)`       | Synchronously after props signal replacement                       |
| Error         | `ctx.onError(fn)`        | When `bubbleError(err)` routes runtime errors                      |

---

## **8.2 Mount Lifecycle Order**

```text
mount(target, props, children, runtime)
  │
  ├─ create uid
  ├─ create mounted signal
  ├─ create props signal
  ├─ normalize slots
  ├─ create provide/inject bag
  ├─ create ctx
  ├─ create instance
  ├─ plugin: onCreate
  ├─ setup(ctx)
  ├─ template(ctx)
  ├─ normalize template output
  ├─ optional style scope mount
  ├─ fill slots
  ├─ defer attach/hydrate work
  │    ├─ hydrate OR mount/morph
  │    ├─ plugin: onAfterHydrate OR onAfterMountDom
  │    ├─ compileAll(...)
  │    ├─ mounted.set(true)
  │    ├─ local onMount hooks
  │    └─ plugin: onMounted
  │
  └─ return instance immediately
```

---

## **8.3 Update Lifecycle Order**

```text
inst.update(nextProps)
  │
  ├─ resolve next props
  ├─ plugin: onBeforeUpdate
  ├─ local onBeforeUpdate hooks
  ├─ propsSig.set(next)
  ├─ local onUpdate hooks
  └─ plugin: onUpdated
```

---

## **8.4 Unmount Lifecycle Order**

```text
inst.unmount()
  │
  ├─ if isMounted() is false: return
  ├─ plugin: onBeforeUnmount
  ├─ style scope unmount
  ├─ directive unbindAll()
  ├─ local onUnmount hooks
  ├─ mounted.set(false)
  └─ plugin: onUnmounted
```

---

## **8.5 Error Lifecycle Order**

```text
bubbleError(err)
  │
  ├─ local ctx.onError handlers
  ├─ plugin: onError
  └─ console.error(`[${NAME}]`, err)
```

---

# **9. Plugin Hook Appendix**

`createComponent.js` dispatches plugin hooks through `_callPlugins(...)`.

## **9.1 Hook Name Table**

| Hook name         | Trigger point                              | Arguments from this module |
| ----------------- | ------------------------------------------ | -------------------------- |
| `onBeforeCreate`  | During factory creation                    | `definition`               |
| `onCreate`        | After instance handle is created           | `inst`, `ctx`              |
| `onAfterHydrate`  | After adapter hydration completes          | `inst`, `ctx`              |
| `onAfterMountDom` | After non-hydrate DOM attach completes     | `inst`, `ctx`              |
| `onMounted`       | After mounted signal and local mount hooks | `inst`, `ctx`              |
| `onBeforeUpdate`  | Before props signal update                 | `inst`, `ctx`              |
| `onUpdated`       | After local update hooks                   | `inst`, `ctx`              |
| `onBeforeUnmount` | Before unmount cleanup                     | `inst`, `ctx`              |
| `onUnmounted`     | After mounted signal becomes false         | `inst`, `ctx`              |
| `onError`         | Runtime error path                         | `inst`, `ctx`, `err`       |

---

## **9.2 Plugin Caveats**

| Caveat                                                                         | Meaning                                                 |
| ------------------------------------------------------------------------------ | ------------------------------------------------------- |
| Plugin return values are ignored by this file’s `runPlugins(...)` helper       | Treat hooks as observability taps here                  |
| `definition.plugins` is not directly installed by this file                    | Plugin installation is handled elsewhere                |
| Plugin errors are swallowed by the runtime                                     | Plugin failures should not crash component mount/update |
| Hook names emitted by this module are broader than the plugin typedef examples | Implement methods by exact hook name                    |

The plugin runtime itself provides scheduler-aware execution, capabilities, diagnostics, scoped usage, and error isolation, but this component file uses only `_callPlugins(...)` as its bridge. 

---

# **10. Prop Resolution Appendix**

## **10.1 Prop Modes**

| `definition.props` | Result                                                                 |
| ------------------ | ---------------------------------------------------------------------- |
| omitted            | all incoming props preserved                                           |
| array              | only listed props preserved                                            |
| object spec        | declared props get defaults/validators; extra incoming props preserved |

---

## **10.2 Array Props**

```js
props: ["title", "active"]
```

Incoming:

```js
{
    title: "Docs",
    active: true,
    extra: "ignored"
}
```

Resolved:

```js
{
    title: "Docs",
    active: true
}
```

---

## **10.3 Object Props**

```js
props: {
    title: { default: "Untitled" },
    active: {
        default: false,
        validate: (v) => typeof v === "boolean"
    }
}
```

Incoming:

```js
{
    extra: "preserved"
}
```

Resolved:

```js
{
    title: "Untitled",
    active: false,
    extra: "preserved"
}
```

---

## **10.4 Validator Rules**

| Rule                               | Behavior                     |
| ---------------------------------- | ---------------------------- |
| Runs only when incoming key exists | Defaults are not validated   |
| Must return exact `true`           | Truthy values are not enough |
| Invalid value warns                | Does not throw               |
| Invalid value still passes through | Validators are advisory      |

---

## **10.5 Default Rules**

| Incoming value               | Default applied? |
| ---------------------------- | ---------------- |
| missing key                  | ✅ Yes            |
| key exists with `undefined`  | ❌ No             |
| key exists with `null`       | ❌ No             |
| key exists with `false`      | ❌ No             |
| key exists with empty string | ❌ No             |

---

# **11. Slot Appendix**

## **11.1 Slot Input Shape**

```ts
type SlotMap = Record<string, (() => Node[]) | Node[] | Node>;
```

Runtime normalizes this into:

```ts
Record<string, () => Node[]>
```

---

## **11.2 Slot Projection Rules**

| Template placeholder          | Slot key    |
| ----------------------------- | ----------- |
| `<slot></slot>`               | `"default"` |
| `<slot name="header"></slot>` | `"header"`  |
| `<slot name="footer"></slot>` | `"footer"`  |

---

## **11.3 Slot Runtime Behavior**

```text
rendered root
  │
  ├─ find root <slot> if root itself is a slot
  ├─ find descendant <slot> elements
  ├─ for each slot:
  │    ├─ name = slot.getAttribute("name") || "default"
  │    ├─ call slotsMap[name]()
  │    ├─ insert returned nodes before <slot>
  │    └─ remove <slot>
  │
  └─ continue to directive compilation
```

---

## **11.4 Slot Caveats**

| Caveat                                      | Meaning                                                   |
| ------------------------------------------- | --------------------------------------------------------- |
| Slot projection is one-time                 | It is not reactive slot diffing                           |
| Nodes are inserted, not cloned              | Reusing nodes moves them                                  |
| `definition.slots` is not consumed directly | Real projection uses `<slot>` plus `mount(..., children)` |
| Slots fill before directive compilation     | Directives see projected subtree                          |

---

# **12. Scheduler Appendix**

## **12.1 Scheduler Shape**

```ts
type SchedulerOpts = {
    mode?: "microtask" | "raf" | "idle";
    sliceMs?: number;
};
```

Runtime context:

```js
ctx.schedule.setPolicy({ mode: "raf", sliceMs: 12 });
ctx.schedule.nextTick(() => {});
ctx.schedule.postMeasure(() => {});
```

---

## **12.2 Scheduler Methods**

| Method            | Behavior                                                |
| ----------------- | ------------------------------------------------------- |
| `setPolicy(opts)` | Updates scheduler `mode` and `sliceMs`                  |
| `nextTick(fn)`    | Schedules using active mode                             |
| `postMeasure(fn)` | Runs after layout/paint using double-rAF when available |

---

## **12.3 Mode Matrix**

| Mode          | Preferred primitive     | Fallback                      |
| ------------- | ----------------------- | ----------------------------- |
| `"microtask"` | `queueMicrotask`        | `Promise.resolve().then(...)` |
| `"raf"`       | `requestAnimationFrame` | microtask                     |
| `"idle"`      | `requestIdleCallback`   | microtask                     |

---

## **12.4 Scheduler Caveats**

| Caveat                                                                 | Meaning                                                           |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `ctx.schedule` is created once per factory                             | Shared across all instances of that component factory             |
| initial `scheduler.sliceMs` has a `budgetMs` mismatch                  | Initial constructor reads `policy.budgetMs`, not `policy.sliceMs` |
| `definition.scheduler` does not control entire attach/hydrate pipeline | DOM attach re-reads directive scheduler policy                    |
| `postMeasure()` ignores active mode                                    | It always uses double-rAF or nested timers                        |

---

# **13. Hydration Appendix**

## **13.1 Hydration Trigger**

```js
Component.mount(target, props, children, {
    hydrate: true
});
```

Hydration only takes the explicit hydration branch when:

* `runtime.hydrate === true`
* `target` exists
* `target.nodeType === 1`

---

## **13.2 Hydration Flow**

```text
template(ctx) still runs
  │
  ▼
runtime.hydrate === true
  │
  ▼
adapter.hydrate(target, ctx, { schedule: policy.mode })
  │
  ▼
plugin: onAfterHydrate
  │
  ▼
compileAll(ctx.el or target, ctx)
  │
  ▼
mounted.set(true)
```

The Live DOM adapter’s hydrate path applies behavior to the existing root and uses directive application rather than a destructive replace-first flow. 

---

## **13.3 Hydration Caveats**

| Caveat                               | Meaning                                |
| ------------------------------------ | -------------------------------------- |
| Hydration does not skip `template()` | The template still materializes output |
| Existing DOM is preserved            | Do not expect replacement              |
| Hydration is not sanitization        | Unsafe server HTML remains unsafe      |
| Query DOM in `onMount()`             | It is the safest post-attach timing    |
| `ssr.state` can seed state           | It wins over `initialState`            |

---

# **14. Style Scope Appendix**

## **14.1 Style Trigger**

```js
const Styled = createComponent({
    name: "Styled",
    style: `.box { font-weight: 700; }`,
    template() {
        const el = document.createElement("div");
        el.className = "box";
        return el;
    }
});
```

When `definition.style` exists and the resolved root is an element, this module calls:

```js
makeStyleScope(css, { mode: "attr", name: NAME });
```

and mounts the scope to `ctx.el`. 

---

## **14.2 Style Scope Behavior**

| Behavior                        | Status                       |
| ------------------------------- | ---------------------------- |
| Runtime CSS scoping             | ✅ Supported                  |
| `attr` mode through this module | ✅ Confirmed                  |
| static CSS string               | ✅ Supported                  |
| `() => string` CSS source       | ✅ Supported                  |
| context-aware style function    | ❌ Not supported by this file |
| shadow mode configuration       | ❌ Not exposed here           |
| global mode configuration       | ❌ Not exposed here           |

The lower-level style scope module supports non-blocking rewriting, constructable stylesheet fallback, CSP nonce handling, and unsafe `@import` sanitization. 

---

## **14.3 Style Caveats**

| Caveat                               | Meaning                                     |
| ------------------------------------ | ------------------------------------------- |
| Fragment root may not scope          | Prefer an element root when using `style`   |
| Dynamic per-instance CSS is risky    | Factory stores one `scopeFactory` reference |
| CSS is not an authorization boundary | Do not generate CSS from untrusted input    |
| `url(...)` is not rewritten          | Avoid unsafe dynamic CSS URLs               |

---

# **15. Directive Compilation Appendix**

## **15.1 Compilation Trigger**

After DOM attach or hydration, the module calls:

```js
compileAll(ctx.el, ctx);
```

or falls back to:

```js
compileAll(target, ctx);
```

when `ctx.el` is not available.

---

## **15.2 `compileAll()` Behavior**

`compileAll()`:

* returns a cleanup function
* normalizes shorthand attributes like `@click`, `:title`, and `@model`
* mounts advanced directives first
* delegates to the directive registry
* optionally attaches router page transitions when a router is supplied
* cleans up advanced, registry, transition, and legacy bind behavior through `unbindAll()` 

---

## **15.3 Directive Caveats in `createComponent.js`**

| Caveat                                                  | Meaning                                               |
| ------------------------------------------------------- | ----------------------------------------------------- |
| `compileAll(root, ctx)` is called without router        | Router-aware directives need higher-level integration |
| `definition.directives` is not read directly            | It does not enable/disable compilation in this file   |
| Manual DOM inserted later is not automatically compiled | Use a higher-level compile/rebind path if needed      |
| `unmount()` is required for cleanup                     | The cleanup function is called only during unmount    |

---

# **16. Legacy Shim Appendix**

## **16.1 Legacy Signature**

```ts
function component(
    name: string,
    setupOrRender: (props: any, ctx: any) => any,
    options?: {
        props?: any;
        style?: string | (() => string);
        directives?: boolean | Record<string, any>;
        scheduler?: SchedulerOpts;
        setup?: (ctx: ComponentContext) => any;
        plugins?: any[];
    }
): LegacyCallableFactory;
```

---

## **16.2 Legacy Factory Shape**

```ts
type LegacyCallableFactory = {
    (userProps?: object, userSlots?: object): any;

    mount: ComponentFactory["mount"];

    __rnr: {
        name: string;
        options: object;
    };

    __setup: Function;
};
```

---

## **16.3 Legacy Behavior**

| Behavior                                         | Meaning                                     |
| ------------------------------------------------ | ------------------------------------------- |
| Mounted path delegates to `createComponent(def)` | Modern lifecycle is used through `.mount()` |
| Direct call uses fake context                    | Preview only                                |
| `options.setup` is forwarded                     | Enables migration to modern setup           |
| `options.props` is forwarded                     | Same prop rules as modern factory           |
| `options.style` is forwarded                     | Same style rules as modern factory          |
| `{ view: ... }` return is not unwrapped          | Return node/string/fragment directly        |

---

# **17. State Snapshot Appendix**

## **17.1 Factory Snapshot**

```js
{
    name: "ComponentName",
    mount: Function,
    __call__: Function
}
```

No DOM has been touched yet.

---

## **17.2 Fresh Instance Snapshot**

Immediately after `mount()` returns:

```js
{
    uid: "c_1",
    name: "ComponentName",
    ctx: {
        name: "ComponentName",
        uid: "c_1",
        el: null,              // or set during output normalization
        isMounted: false,
        props: { /* resolved props */ },
        state: { /* seeded + setup merged */ },
        methods: { /* setup methods */ },
        slots: { /* normalized slot functions */ }
    }
}
```

The DOM attach wave may still be pending.

---

## **17.3 Mounted Snapshot**

After attach/hydrate and directive compilation:

```js
{
    uid: "c_1",
    name: "ComponentName",
    el: ElementOrFragment,
    ctx: {
        el: ElementOrTarget,
        isMounted: true,
        props: { /* current resolved props */ },
        state: { /* live state bag */ },
        methods: { /* method bag */ }
    }
}
```

---

## **17.4 After Update Snapshot**

After:

```js
inst.update({ title: "Next" });
```

the template has **not** rerun.

```js
{
    ctx: {
        props: {
            title: "Next"
        }
    }
}
```

Reactive effects or directives that read `ctx.props` may update visible DOM.

---

## **17.5 After Unmount Snapshot**

After:

```js
inst.unmount();
```

the instance is no longer live:

```js
{
    ctx: {
        isMounted: false
    }
}
```

But DOM nodes may still exist in the document.

---

# **18. Event and Hook Reference**

## **18.1 Local Component Lifecycle Hooks**

| Hook             | Registered by            | Fired by             |
| ---------------- | ------------------------ | -------------------- |
| `onMount`        | `ctx.onMount(fn)`        | component mount path |
| `onUnmount`      | `ctx.onUnmount(fn)`      | `inst.unmount()`     |
| `onBeforeUpdate` | `ctx.onBeforeUpdate(fn)` | `inst.update()`      |
| `onUpdate`       | `ctx.onUpdate(fn)`       | `inst.update()`      |
| `onError`        | `ctx.onError(fn)`        | `bubbleError(err)`   |

---

## **18.2 Plugin Hook Names**

| Hook              | Emitted? |
| ----------------- | -------- |
| `onBeforeCreate`  | ✅        |
| `onCreate`        | ✅        |
| `onAfterHydrate`  | ✅        |
| `onAfterMountDom` | ✅        |
| `onMounted`       | ✅        |
| `onBeforeUpdate`  | ✅        |
| `onUpdated`       | ✅        |
| `onBeforeUnmount` | ✅        |
| `onUnmounted`     | ✅        |
| `onError`         | ✅        |

---

## **18.3 DOM Events Emitted by This File**

`createComponent.js` itself does **not** dispatch browser `CustomEvent`s.

It uses:

* local lifecycle arrays
* plugin hook calls
* reactive signals
* directive compilation

Some advanced directives may dispatch DOM events, but those are owned by directive modules, not this component factory.

---

# **19. Error Reference**

## **19.1 Hard Errors**

| Error                                               | Trigger                                                |
| --------------------------------------------------- | ------------------------------------------------------ |
| `[createComponent] definition object is required`   | Invalid `createComponent()` / `createApp()` definition |
| `[createComponent] "Name" requires a template(ctx)` | Missing or invalid `template`                          |
| `[createComponent] mount() requires a DOM`          | `mount()` called without `document`                    |
| `[component] setupOrRender must be a function`      | Invalid legacy shim second argument                    |

---

## **19.2 Soft Warnings**

| Warning                                    | Trigger                                        |
| ------------------------------------------ | ---------------------------------------------- |
| `[createComponent] invalid prop "k" in ""` | Object-form prop validator returned non-`true` |

The invalid prop warning currently does not include the component name because `resolveProps(...)` only receives the prop spec, not the full component definition.

---

## **19.3 Error Handling Paths**

| Error source                  | Routed through `bubbleError`? |
| ----------------------------- | ----------------------------- |
| `setup(ctx)` throw            | ✅ Yes                         |
| async template rejection      | ✅ Yes                         |
| deferred attach/hydrate error | ✅ Yes                         |
| lifecycle hook error          | ✅ Yes                         |
| invalid definition            | ❌ Throws immediately          |
| missing DOM on mount          | ❌ Throws immediately          |

---

# **20. Security Reference**

## **20.1 Safe Defaults**

| Area              | Safe default                             |
| ----------------- | ---------------------------------------- |
| returned strings  | Text nodes                               |
| hydration         | attaches behavior to existing DOM        |
| directive cleanup | stored cleanup runs on unmount           |
| scoped CSS        | delegated to sanitizer-aware style scope |
| plugin errors     | isolated                                 |

---

## **20.2 Unsafe Patterns to Avoid**

| Pattern                                | Risk                                     |
| -------------------------------------- | ---------------------------------------- |
| `el.innerHTML = userInput`             | HTML injection                           |
| dynamic directive names from props     | unintended behavior activation           |
| unsafe URLs assigned to `href` / `src` | dangerous navigation or resource loading |
| untrusted plugins                      | arbitrary code execution                 |
| user-generated CSS                     | external loading or CSS injection        |
| unvalidated SSR state                  | hydration/state poisoning                |
| skipped `unmount()`                    | leaked listeners/effects                 |

---

# **21. Compatibility Reference**

## **21.1 Environment Matrix**

| Operation              | Browser             | SSR / Node without DOM |
| ---------------------- | ------------------- | ---------------------- |
| import file            | ✅                   | ✅                      |
| `createComponent(def)` | ✅                   | ✅                      |
| `createApp(def)`       | ✅                   | ✅                      |
| `component(name, fn)`  | ✅                   | ✅                      |
| `factory.name`         | ✅                   | ✅                      |
| `factory.__call__()`   | depends on template | depends on template    |
| `factory.mount(...)`   | ✅                   | ❌                      |
| hydration              | ✅                   | ❌                      |
| directive compilation  | ✅                   | ❌                      |
| style scoping          | ✅                   | ❌                      |

---

## **21.2 Browser Feature Reference**

| Feature                                 | Required by                            |
| --------------------------------------- | -------------------------------------- |
| `document`                              | mounting                               |
| `Element` / `Node` / `DocumentFragment` | template output and targets            |
| `querySelectorAll`                      | slot filling and directive scans       |
| `Element.matches`                       | root slot detection                    |
| `Promise`                               | async templates and microtask fallback |
| `queueMicrotask`                        | preferred microtask scheduling         |
| `requestAnimationFrame`                 | optional scheduler/post-measure        |
| `requestIdleCallback`                   | optional idle scheduling               |
| constructable stylesheets               | optional style-scope optimization      |

---

# **22. Glossary**

## **Component Definition**

The object passed to `createComponent()` or `createApp()`.

It contains `name`, `template`, optional `setup`, optional `props`, optional `style`, and other shape fields.

---

## **Factory**

The object returned by `createComponent()` or `createApp()`.

It exposes `mount()`, `__call__()`, and `name`.

---

## **Instance**

The object returned by `factory.mount(...)`.

It exposes `uid`, `name`, `el`, `ctx`, `update()`, and `unmount()`.

---

## **Context / `ctx`**

The stable per-instance object passed to `setup(ctx)` and `template(ctx)`.

It contains identity, props, state, methods, slots, lifecycle registration, provide/inject, scheduler helpers, and reactivity primitives.

---

## **Props Signal**

The internal signal that stores resolved props.

`ctx.props` reads from this signal.

`inst.update(nextProps)` writes to this signal.

---

## **Resolved Props**

The object produced by `resolveProps(definition.props, incomingProps)`.

Its shape depends on whether props were omitted, declared as an array, or declared as an object spec.

---

## **Setup Bag**

The object optionally returned by `setup(ctx)`.

Supported fields are `state`, `methods`, `provide`, and code-confirmed `onCleanup`.

---

## **State Bag**

`ctx.state`.

A mutable object seeded before setup from `runtime.ssr.state`, `runtime.initialState`, or an empty object.

---

## **Methods Bag**

`ctx.methods`.

An object assigned from `setup().methods`. Its methods are also flattened onto `ctx` when the names do not conflict with existing context fields.

---

## **Provide/Inject Bag**

The internal object used by `ctx.provide()` and `ctx.inject()`.

Child instances can inherit a parent bag through `runtime.parentCtx`.

---

## **Slot Producer**

A normalized slot function:

```js
() => Node[]
```

All incoming slot values are normalized into this callable shape.

---

## **Hydration**

The attach mode activated by:

```js
{ hydrate: true }
```

It binds behavior to existing target DOM instead of replacing the target contents first.

---

## **Children-Only Mount**

The mode activated by:

```js
{ childrenOnly: true }
```

It preserves the target element and updates only its children through the Live DOM adapter.

---

## **Directive Compilation**

The post-attach phase where `compileAll(root, ctx)` scans and binds `r-*` / shorthand directive behavior.

---

## **Scoped Style**

Runtime CSS scoping created from `definition.style` through `styleScope(css, { mode: "attr", name })`.

---

## **Preview Call**

A call to `factory.__call__(props, children)` or the direct function returned by `component(...)`.

It uses a fake context and does not perform real mount behavior.

---

## **Fake Context**

The context created by `makeFakeCtx(...)` for preview calls.

It includes props, slots, lifecycle no-ops, and reactivity primitives, but it does not run `setup()` and does not include mounted-instance behavior.

---

## **Deferred Attach Wave**

The async work scheduled through `deferEffects(...)` that performs attach/hydrate, directive compilation, and mount lifecycle completion.

---

# **23. Confirmed Caveats and Code-Truth Notes**

## **23.1 Critical Caveats**

| Caveat                                              | Correct interpretation                                 |
| --------------------------------------------------- | ------------------------------------------------------ |
| `update()` does not rerun `template()`              | Use effects/directives for live updates                |
| returned strings are text                           | Construct real DOM for structure                       |
| `unmount()` does not remove DOM                     | Remove DOM separately if needed                        |
| `__call__()` is not real mount                      | Use `.mount()` for real lifecycle                      |
| `setup().onCleanup` is not component teardown       | Use `ctx.onUnmount()`                                  |
| `definition.plugins` is not directly installed here | Use plugin runtime / higher layer                      |
| `definition.directives` is not read here            | Directive compilation still happens via `compileAll()` |
| `definition.slots` is not read here                 | Slot behavior depends on `<slot>` and mount children   |
| style scoping prefers element roots                 | Avoid fragment roots for styled components             |
| scheduler is shared per factory                     | Mutating policy affects sibling instances              |

---

## **23.2 Runtime / Typedef Mismatches**

| Topic                         | Typedef / comment                                | Runtime truth                                                                           |
| ----------------------------- | ------------------------------------------------ | --------------------------------------------------------------------------------------- |
| `ctx.state`                   | omitted from typedef                             | exists                                                                                  |
| `ctx.methods`                 | omitted from typedef                             | exists                                                                                  |
| `runtime.initialState`        | omitted from mount JSDoc                         | supported                                                                               |
| `runtime.ssr.state`           | omitted from mount JSDoc                         | supported                                                                               |
| `inst.el`                     | documented as `Element \| null`                  | can be a fragment                                                                       |
| `component()` options JSDoc   | mentions stale `scopedStyles` / `schedule` shape | implementation forwards `props`, `style`, `directives`, `scheduler`, `setup`, `plugins` |
| `{ view: ... }` legacy return | mentioned in comment                             | not unwrapped by implementation                                                         |

---

# **24. Minimal Reference Examples**

## **24.1 Modern Component**

```js
import { createComponent } from "/resources/assets/js/reactive/component/createComponent.js";

const Hello = createComponent({
    name: "Hello",

    props: {
        name: { default: "world" }
    },

    template(ctx) {
        const el = document.createElement("p");

        const stop = ctx.effect(() => {
            el.textContent = `Hello ${ctx.props.name}`;
        });

        ctx.onUnmount(stop);
        return el;
    }
});

const inst = Hello.mount(document.getElementById("app"), {
    name: "RawNode"
});

inst.update({ name: "Reactive" });
```

---

## **24.2 Hydrated Island**

```js
const Island = createComponent({
    name: "Island",

    setup(ctx) {
        const open = ctx.signal(!!ctx.state.open);

        ctx.onMount(() => {
            const button = ctx.el.querySelector("[data-toggle]");
            const panel = ctx.el.querySelector("[data-panel]");

            const onClick = () => open.set((v) => !v);
            button.addEventListener("click", onClick);

            const stop = ctx.effect(() => {
                panel.hidden = !open();
            });

            ctx.onUnmount(() => {
                stop();
                button.removeEventListener("click", onClick);
            });
        });

        return {
            state: { open }
        };
    },

    template() {
        return document.createDocumentFragment();
    }
});

Island.mount(document.getElementById("island"), {}, {}, {
    hydrate: true,
    ssr: {
        state: { open: false }
    }
});
```

---

## **24.3 Legacy Component**

```js
import { component } from "/resources/assets/js/reactive/component/createComponent.js";

const LegacyHello = component(
    "LegacyHello",
    (props) => {
        const el = document.createElement("p");
        el.textContent = `Hello ${props.name ?? "world"}`;
        return el;
    },
    {
        props: ["name"]
    }
);

LegacyHello.mount(document.getElementById("app"), {
    name: "Legacy path"
});
```

---

## **24.4 Scoped Style Component**

```js
const Badge = createComponent({
    name: "Badge",

    style: `
        .badge {
            display: inline-block;
            padding: 0.25rem 0.5rem;
            border-radius: 999px;
            border: 1px solid currentColor;
        }
    `,

    props: {
        label: { default: "New" }
    },

    template(ctx) {
        const el = document.createElement("span");
        el.className = "badge";
        el.textContent = ctx.props.label;
        return el;
    }
});
```

---

# **25. Production Checklist**

Use this checklist before shipping a component built with `createComponent.js`.

| Check                                                              | Expected |
| ------------------------------------------------------------------ | -------- |
| Component has explicit `name`                                      | ✅        |
| Template returns real DOM or safe text                             | ✅        |
| Untrusted strings use `textContent`                                | ✅        |
| Prop-driven DOM updates read `ctx.props` inside effects/directives | ✅        |
| Effect disposers are registered with `ctx.onUnmount()`             | ✅        |
| Manual event listeners are removed                                 | ✅        |
| Timers and observers are cleaned up                                | ✅        |
| `update()` is not treated as rerender                              | ✅        |
| `unmount()` is not treated as DOM removal                          | ✅        |
| Hydration uses trusted server DOM                                  | ✅        |
| SSR state is safely serialized and validated                       | ✅        |
| Scoped CSS is static or deterministic                              | ✅        |
| Styled components return element roots                             | ✅        |
| Dynamic directive attributes are not user-controlled               | ✅        |
| Plugins are trusted                                                | ✅        |
| `inst.unmount()` is called before discarding instances             | ✅        |

---

# **26. Final Summary**

`createComponent.js` is a compact but serious component runtime.

Its full contract can be summarized as:

```text
create a factory
  → mount a real instance
  → prepare ctx through setup
  → materialize DOM once
  → attach or hydrate
  → compile directives
  → update through fine-grained reactivity
  → clean up explicitly
```

The module’s most important production truths are:

* `createComponent()` is the primary modern API.
* `createApp()` currently follows the same implementation shape.
* `component()` keeps legacy call shapes alive.
* `setup(ctx)` runs before `template(ctx)`.
* `template(ctx)` runs once per mount.
* strings become text nodes.
* `ctx.props` is signal-backed.
* `update()` pushes new props, not a rerender.
* slots are structurally filled once.
* hydration preserves existing DOM.
* directives bind after attach/hydrate.
* scoped CSS is runtime-applied when the root is suitable.
* `unmount()` cleans up behavior, not markup.
* plugin hooks observe lifecycle moments.
* factory creation is SSR-safe, but mounting requires a browser DOM.

That is the complete reference contract for `resources/assets/js/reactive/component/createComponent.js`.

---

**Documentation complete.**
