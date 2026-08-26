# **RawNode Reactive — `createComponent.js` Documentation**

`Module:` `resources/assets/js/reactive/component/createComponent.js`

## **CHAPTER 6 — Configuration & Options Deep Dive**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter explains every meaningful configuration surface in `createComponent.js`.

That includes:

* the **definition object** passed to `createComponent(...)` and `createApp(...)`
* the **runtime options** passed to `mount(...)`
* the **legacy options** passed to `component(...)`
* the actual semantics of `props`, `style`, `scheduler`, `hydrate`, `childrenOnly`, `initialState`, and `ssr`
* the places where an option **looks supported in the typedef** but is **not actually consumed by this file’s runtime**

This is the chapter you use when you want to answer questions like:

* “What is the default for this field?”
* “When is this option evaluated?”
* “Is this option factory-wide or per instance?”
* “Does this affect mount scheduling, update scheduling, or both?”
* “What happens when options overlap?”

---

# **2. The Configuration Map**

`createComponent.js` has **four** configuration surfaces that matter in practice.

| Surface                 | Where you pass it                                       | When it is read                                               | Scope                                               |
| ----------------------- | ------------------------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------- |
| Component definition    | `createComponent(definition)` / `createApp(definition)` | Factory creation, and again during each mount for some fields | Mostly factory-level                                |
| Runtime mount options   | `factory.mount(target, props, children, runtime)`       | Per mount                                                     | Per instance                                        |
| Legacy options          | `component(name, setupOrRender, options)`               | Legacy factory creation                                       | Mapped into the modern definition                   |
| Live scheduler mutation | `ctx.schedule.setPolicy(...)`                           | During an already mounted instance lifetime                   | **Factory-shared across instances of that factory** |

That last row is important.

> **Warning**
> `ctx.schedule` is created once at factory creation and then shared by every instance from that factory.
> Changing it in one instance changes it for sibling instances created from the same component factory.

---

## **2.1 Configuration Flow Diagram**

```text
createComponent(definition)
    │
    ├─ reads:
    │   ├─ name
    │   ├─ template
    │   ├─ setup
    │   ├─ props
    │   ├─ style
    │   └─ scheduler
    │
    ├─ builds shared factory scheduler
    │
    └─ returns factory
         │
         └─ mount(target, props, children, runtime)
              │
              ├─ resolves props
              ├─ normalizes children/slots
              ├─ seeds ctx.state from runtime.ssr.state or runtime.initialState
              ├─ runs setup(ctx)
              ├─ runs template(ctx)
              ├─ optionally mounts scoped style
              ├─ optionally hydrates
              ├─ optionally uses childrenOnly morph mode
              └─ compiles directives
```

---

# **3. Definition Object Deep Dive**

This section applies equally to:

* `createComponent(definition)`
* `createApp(definition)`

The current source uses the same runtime structure for both.

---

## **3.1 Definition Reference Table**

| Option       | Type                     |                                   Default | Meaning                                                          | Runtime status                                                 |
| ------------ | ------------------------ | ----------------------------------------: | ---------------------------------------------------------------- | -------------------------------------------------------------- |
| `name`       | `string`                 |                             `"Component"` | Component name used for metadata and labels                      | ✅ Confirmed                                                    |
| `template`   | `function`               |                                  required | Produces the initial view                                        | ✅ Confirmed                                                    |
| `setup`      | `function`               |                               `undefined` | Prepares state, methods, and provided values before `template()` | ✅ Confirmed                                                    |
| `props`      | `string[] \| object`     |                               `undefined` | Prop resolution strategy                                         | ✅ Confirmed                                                    |
| `slots`      | `string[]`               |                               `undefined` | Declared slot names                                              | ⚠️ Accepted in the typedef, not consumed directly by this file |
| `style`      | `string \| () => string` |                               `undefined` | Runtime scoped CSS source                                        | ✅ Confirmed                                                    |
| `directives` | `boolean \| object`      |                               `undefined` | Directive-related pass-through field                             | ⚠️ Not consumed directly by this file                          |
| `scheduler`  | `{ mode?, sliceMs? }`    | inherited from directive scheduler policy | Scheduler hint for `ctx.schedule`                                | ✅ Confirmed, with quirks                                       |
| `plugins`    | `Array<any>`             |                               `undefined` | Plugin-related pass-through field                                | ⚠️ Not consumed directly by this file                          |

> **Note**
> `slots`, `directives`, and `plugins` are part of the accepted shape, but this file does not branch on them in its core mount implementation.

---

## **3.2 `name`**

### **What it does**

`name` is normalized with:

```js
String(definition.name || "Component")
```

That normalized name is used for:

* `ctx.name`
* `inst.name`
* error labels such as `console.error([NAME], err)`
* style scoping metadata passed to `styleScope(...)`

### **Default**

```js
"Component"
```

### **Recommended use**

Always provide an explicit, stable name.

Good:

```js
const Badge = createComponent({
    name: "Badge",
    template() {
        return document.createElement("span");
    }
});
```

Less ideal:

```js
const Anonymous = createComponent({
    template() {
        return document.createElement("span");
    }
});
```

### **Why explicit names help**

They make:

* debugging easier
* plugin inspection easier
* scoped-style naming more stable
* console error output more readable

---

## **3.3 `template`**

### **What it does**

`template(ctx)` is required.

It is called:

* once per `mount()`
* **after** `setup(ctx)` has finished
* with a stable `ctx`

### **Allowed return types**

| Return type          | Runtime behavior                              |
| -------------------- | --------------------------------------------- |
| `Node`               | used directly                                 |
| `HTMLElement`        | used directly                                 |
| `DocumentFragment`   | used directly                                 |
| `string`             | converted to a `Text` node                    |
| `null` / `undefined` | converted to an empty `DocumentFragment`      |
| `Promise<...>`       | awaited, then normalized using the same rules |

### **Default**

None. This field is required.

### **Throws if missing**

Yes.

### **Example**

```js
const Message = createComponent({
    name: "Message",
    template(ctx) {
        const el = document.createElement("p");
        el.textContent = ctx.props.text ?? "Hello";
        return el;
    }
});
```

> **Warning**
> Returning a string does **not** produce HTML.
> It produces a text node.

---

## **3.4 `setup`**

### **What it does**

`setup(ctx)` runs before `template(ctx)`.

It may return an object containing:

* `state`
* `methods`
* `provide`

The runtime also accepts `bag.onCleanup`, but that path needs care and is explained below.

### **Default**

```js
undefined
```

### **Supported returned fields**

| Returned field | Type       | Behavior                                                                               |
| -------------- | ---------- | -------------------------------------------------------------------------------------- |
| `state`        | `object`   | Shallow-merged into `ctx.state`                                                        |
| `methods`      | `object`   | Assigned to `ctx.methods`, then flattened onto `ctx` if the key does not already exist |
| `provide`      | `object`   | Each key/value pair is passed to `ctx.provide(...)`                                    |
| `onCleanup`    | `function` | Forwarded to reactive `onCleanup(...)`                                                 |

### **Important runtime details**

#### **`ctx.state` already exists before `setup()`**

It is seeded from:

1. `runtime.ssr.state` if available
2. otherwise `runtime.initialState` if available
3. otherwise a fresh empty object

#### **The seed object is not cloned**

If `runtime.initialState` or `runtime.ssr.state` is an object, it becomes `ctx.state` directly.

Then:

```js
Object.assign(ctx.state, bag.state)
```

shallow-merges `setup().state` into that same object.

> **Note**
> This means seeded state is **user-owned** and then mutated in place by the setup merge.

#### **`methods` are flattened carefully**

If you return:

```js
methods: {
    inc() {},
    signal() {}
}
```

then:

* `ctx.methods.inc` is set
* `ctx.inc` is added if `inc` is not already on `ctx`
* `ctx.signal` is **not** overwritten, because that key already exists on the context

### **Recommended use**

Use `setup(ctx)` for:

* local signals
* methods
* dependency injection
* lifecycle registration
* initial state extension

### **Example**

```js
const Counter = createComponent({
    name: "Counter",

    setup(ctx) {
        const count = ctx.signal(0);

        return {
            state: { count },
            methods: {
                inc() {
                    count.set((v) => v + 1);
                }
            },
            provide: {
                counterId: ctx.uid
            }
        };
    },

    template(ctx) {
        const button = document.createElement("button");

        const stop = ctx.effect(() => {
            button.textContent = `Count: ${ctx.state.count()}`;
        });

        const onClick = () => ctx.methods.inc();
        button.addEventListener("click", onClick);

        ctx.onUnmount(() => {
            stop();
            button.removeEventListener("click", onClick);
        });

        return button;
    }
});
```

### **`onCleanup` caveat**

> **Warning**
> `setup()` can return `onCleanup`, and this file forwards it to reactive `onCleanup(...)`.
> But reactive `onCleanup(...)` is for a running effect/computed context, not ordinary component teardown.
> For component teardown, prefer `ctx.onUnmount(...)`.

So this:

```js
setup() {
    return {
        onCleanup() {
            console.log("not the same as component unmount");
        }
    };
}
```

should **not** be treated as the primary teardown API.

---

## **3.5 `props`**

This is one of the most important option surfaces in the module.

`props` controls how the incoming props object is resolved into `ctx.props`.

It supports **three modes**.

---

### **3.5.1 Mode A — `props` omitted (loose mode)**

```js
const Comp = createComponent({
    name: "Comp",
    template(ctx) {
        // ctx.props contains every incoming key
    }
});
```

#### **Behavior**

All incoming keys are preserved.

#### **Best for**

* internal components
* prototypes
* small local widgets
* cases where strict prop declaration is unnecessary

---

### **3.5.2 Mode B — `props` as an array**

```js
props: ["id", "name", "active"]
```

#### **Behavior**

Only those keys are kept.

If a listed key is missing, its value becomes `undefined`.

Extra incoming keys are discarded.

#### **Example**

```js
const Card = createComponent({
    name: "Card",
    props: ["title", "subtitle"],
    template(ctx) {
        const el = document.createElement("div");
        el.textContent = `${ctx.props.title} / ${ctx.props.subtitle}`;
        return el;
    }
});

const inst = Card.mount(document.getElementById("app"), {
    title: "Hello",
    subtitle: "World",
    ignored: true
});
```

In this case:

```js
ctx.props
```

effectively becomes:

```js
{
    title: "Hello",
    subtitle: "World"
}
```

#### **Best for**

* simple whitelisting
* compatibility-style APIs
* components that only need a few known keys

---

### **3.5.3 Mode C — `props` as an object spec**

```js
props: {
    size: {
        default: 24,
        validate: (v) => Number.isInteger(v) && v > 0
    },
    label: {
        default: "Untitled"
    }
}
```

#### **Behavior**

For each declared key:

* if the incoming props object has the key, use that value
* otherwise use `rule.default`

If `validate` exists and the key was present in incoming props:

* it runs
* anything other than exact `true` triggers a warning
* the value is still accepted
* the component still mounts/updates

Extra incoming keys are **still preserved**.

#### **Example**

```js
const Avatar = createComponent({
    name: "Avatar",
    props: {
        size: {
            default: 48,
            validate: (v) => Number.isInteger(v) && v > 0
        },
        label: {
            default: "Guest"
        }
    },
    template(ctx) {
        const el = document.createElement("div");
        el.textContent = `${ctx.props.label} (${ctx.props.size})`;
        return el;
    }
});

Avatar.mount(document.getElementById("app"), {
    size: 64,
    label: "Ada",
    extra: "preserved"
});
```

In this case, `ctx.props.extra` still exists.

#### **Best for**

* public reusable components
* documented component APIs
* defaults + validation
* still-permissive external input

---

### **3.5.4 `props` defaults: important edge cases**

#### **Missing vs explicit `undefined` are different**

Given:

```js
props: {
    size: { default: 24 }
}
```

Then:

```js
mount(root, {})
```

produces:

```js
ctx.props.size === 24
```

But:

```js
mount(root, { size: undefined })
```

produces:

```js
ctx.props.size === undefined
```

because the runtime checks **property presence**, not truthiness.

> **Tip**
> If you want the default, omit the key entirely.
> Passing `undefined` counts as “the caller provided a value.”

---

### **3.5.5 Validator semantics**

Validators are advisory.

That means:

* they only run when the key is present in incoming props
* defaults are **not** validated
* invalid values still pass through
* the only built-in consequence is a console warning

Also, the validator must return **exactly** `true` to count as valid.

So this warns:

```js
validate: (v) => "yes"
```

even though `"yes"` is truthy.

---

### **3.5.6 Recommended `props` mode by use case**

| Use case                              | Recommendation                                   |
| ------------------------------------- | ------------------------------------------------ |
| Private/local component               | Omit `props` or use array mode                   |
| Public reusable component             | Use object mode with defaults and validators     |
| Compatibility shim / simple whitelist | Use array mode                                   |
| Strict runtime schema enforcement     | Use another validation layer outside this module |

---

## **3.6 `style`**

`style` is the runtime CSS hook exposed by this module.

It is intentionally small.

---

### **3.6.1 Supported forms**

| Form           | Behavior                              |
| -------------- | ------------------------------------- |
| `string`       | used as CSS text                      |
| `() => string` | called during mount, then stringified |

### **Default**

```js
undefined
```

### **How it is applied**

If `definition.style` is present and the resolved root reference is an `Element`, the runtime does:

1. resolve the CSS string
2. call `styleScope(css, { mode: "attr", name: NAME })`
3. mount that scope on the element

So through `createComponent.js`, style scoping is always:

* runtime
* scoped
* `attr` mode
* named with the component name

### **What you cannot configure here**

This module does **not** expose advanced `styleScope(...)` options such as:

* `shadow` mode
* `global` mode
* nonce configuration
* direct style-scope update hooks

Those belong to the lower-level style scope module, not to `createComponent.js`.

---

### **3.6.2 Element-root requirement**

Scoped style mounting only runs when the resolved root reference is an `Element`.

That means:

* **element root** → style scope mounts
* **text root + element target** → style scope can still mount on the target fallback element
* **fragment root** → style scope does **not** mount automatically

#### **Good fit**

```js
const Badge = createComponent({
    name: "Badge",
    style: `
        .badge {
            padding: 2px 8px;
            border-radius: 999px;
            font-size: 12px;
        }
    `,
    template(ctx) {
        const el = document.createElement("span");
        el.className = "badge";
        el.textContent = ctx.props.label ?? "New";
        return el;
    }
});
```

#### **Caveat**

If your template returns a `DocumentFragment`, do not assume scoped CSS will be applied automatically by this file.

---

### **3.6.3 Static vs dynamic style functions**

A style function is called with **no arguments**:

```js
style: () => ".box { display: block; }"
```

It does **not** receive `ctx`, `props`, or `state`.

So this module does not support context-driven CSS generation directly.

> **Recommendation**
> Prefer a static string or a deterministic no-argument function.

---

### **3.6.4 Important multi-instance caution**

> **Warning**
> The factory keeps a single `scopeFactory` variable and overwrites it on later mounts.
> That means highly dynamic per-instance `style` functions are a bad fit when multiple instances from the same factory live at the same time.

In practice:

* static CSS per component factory is safe
* deterministic CSS that resolves to the same string per instance is safe
* highly dynamic per-instance CSS can make teardown behavior harder to reason about

### **Recommended style strategy**

Use `style` for **component-level static scoped CSS**, not as a runtime CSS-generation engine.

---

## **3.7 `scheduler`**

This option is subtle.

It is useful, but only if you understand exactly what it controls.

---

### **3.7.1 Scheduler option table**

| Field     | Type                             |                                                      Default | Meaning                                               | Notes                                                               |
| --------- | -------------------------------- | -----------------------------------------------------------: | ----------------------------------------------------- | ------------------------------------------------------------------- |
| `mode`    | `"microtask" \| "raf" \| "idle"` |       inherited from directive policy, usually `"microtask"` | Controls `ctx.schedule.nextTick(...)` behavior        | ✅ Confirmed                                                         |
| `sliceMs` | `number`                         | effectively inherited from directive `budgetMs`, usually `7` | Used by idle timeout and later `setPolicy(...)` calls | ⚠️ Initial factory construction has a `budgetMs`/`sliceMs` mismatch |

### **What `scheduler` actually affects**

It affects the component context’s local scheduler helper:

* `ctx.schedule.setPolicy(...)`
* `ctx.schedule.nextTick(...)`
* `ctx.schedule.postMeasure(...)`

### **What it does not directly affect**

It does **not** directly reconfigure:

* the later attach/hydrate adapter policy inside `doAttach(...)`
* the global directive scheduler policy
* the behavior of `compileAll(...)`

The mount/hydrate path re-reads the directive scheduler policy separately.

> **Warning**
> Setting `definition.scheduler.mode = "raf"` does **not** mean the whole mount pipeline now runs in `raf`.
> It primarily changes the behavior of `ctx.schedule`, not the global directive scheduler.

---

### **3.7.2 Scheduler source of truth**

At factory creation time, the module builds the shared scheduler from:

```js
Object.assign({}, basePolicy, definition.scheduler || {})
```

where `basePolicy` comes from:

```js
getDirectiveSchedulerPolicy() || { mode: "microtask", budgetMs: 7 }
```

So the initial scheduler inherits from the **current directive scheduler policy**, then applies your component-level override.

---

### **3.7.3 `mode` behavior**

#### **`mode: "microtask"`**

`nextTick(fn)` uses microtasks.

Good for:

* normal UI work
* quick follow-up state work
* default general-purpose components

#### **`mode: "raf"`**

`nextTick(fn)` uses `requestAnimationFrame` when available.

Good for:

* animation-friendly scheduling
* DOM work that should align with the next paint
* visual transitions

#### **`mode: "idle"`**

`nextTick(fn)` uses `requestIdleCallback` when available.

Good for:

* non-critical work
* low-priority follow-up tasks
* optional enhancements

Fallbacks exist:

* no `requestAnimationFrame` → falls back to microtask behavior
* no `requestIdleCallback` → falls back to microtask behavior

---

### **3.7.4 `sliceMs` behavior**

This value only matters for:

* `idle` timeout behavior in `nextTick(...)`
* later calls to `ctx.schedule.setPolicy({ sliceMs })`

It does **not** control a time-sliced rerender engine inside this file.

### **Code-truth quirk**

The scheduler typedef says:

```js
{ mode?: ..., sliceMs?: number }
```

But the initial factory scheduler builder reads:

```js
policy.budgetMs
```

not `policy.sliceMs`.

So:

* `scheduler.mode` reliably applies
* `scheduler.sliceMs` is **not** reliably honored during the initial scheduler build
* later `ctx.schedule.setPolicy({ sliceMs })` does work

> **⚠️ Needs attention**
> Treat initial `sliceMs` as effectively inherited from the directive layer unless you later update it through `ctx.schedule.setPolicy(...)`.

---

### **3.7.5 Shared-scheduler caution**

The `schedule` object is created **once per factory**, not once per instance.

That means this code:

```js
const Comp = createComponent({
    name: "Comp",
    scheduler: { mode: "microtask" },
    template(ctx) {
        return document.createElement("div");
    }
});
```

creates one shared scheduler for all `Comp.mount(...)` instances.

So this inside one instance:

```js
ctx.schedule.setPolicy({ mode: "idle" });
```

affects the other live instances from that same factory too.

> **Recommendation**
> Use `definition.scheduler` as a **factory-wide default**, not as if it were isolated per instance.

---

### **3.7.6 Scheduler example**

```js
const MeasureBox = createComponent({
    name: "MeasureBox",
    scheduler: { mode: "raf" },

    template(ctx) {
        const el = document.createElement("div");
        el.textContent = "Measure me";

        ctx.onMount(() => {
            ctx.schedule.postMeasure(() => {
                console.log(el.getBoundingClientRect());
            });
        });

        return el;
    }
});
```

This is a good fit because `postMeasure(...)` already uses a post-layout strategy and the factory-level scheduler mode makes `nextTick(...)` more paint-friendly.

---

## **3.8 `slots`, `directives`, and `plugins`**

These three fields deserve a separate section because they often look more “active” than they really are in this file.

---

### **3.8.1 `slots`**

`definition.slots` exists in the typedef, but this file does not use it to drive slot behavior.

The actual slot system works through:

* `<slot>` elements in the rendered DOM
* the `children` argument passed to `mount(...)`

So this:

```js
createComponent({
    name: "Panel",
    slots: ["header", "default"],
    template() { ... }
});
```

does not change runtime behavior by itself.

> **Reality**
> Slot names are discovered from the actual DOM structure and from the `children` map passed at mount time.

---

### **3.8.2 `directives`**

`definition.directives` is accepted as part of the shape, but the core `createComponent()` / `createApp()` logic in this file does not branch on it.

Directive work still happens, but through:

* `compileAll(...)`
* the rendered DOM subtree
* the component context

So `directives` here is a pass-through-looking field, not a directly interpreted option in this file.

---

### **3.8.3 `plugins`**

Similarly, `definition.plugins` is present in the shape and forwarded by the legacy shim, but this file does not directly consume it inside the mount pipeline.

Plugin hooks are still used, but through `_callPlugins(...)` and the global/scoped plugin bus mechanics provided elsewhere.

> **Tip**
> Do not treat `definition.plugins` as a guaranteed per-component plugin installer unless another layer in your stack wires that up.

---

# **4. Mount-Time Runtime Options Deep Dive**

The fourth parameter to `mount(...)` is the runtime options object.

```js
factory.mount(target, props, children, runtime)
```

---

## **4.1 Runtime Options Table**

| Option         | Type               |     Default | Meaning                                             | Notes                                                |
| -------------- | ------------------ | ----------: | --------------------------------------------------- | ---------------------------------------------------- |
| `parentCtx`    | `ComponentContext` | `undefined` | Parent context used for provide/inject inheritance  | ✅ Confirmed                                          |
| `hydrate`      | `boolean`          |     `false` | Hydrates existing DOM instead of replacing children | ✅ Confirmed                                          |
| `childrenOnly` | `boolean`          |     `false` | Replaces only the target’s children                 | ✅ Confirmed                                          |
| `initialState` | `object`           | `undefined` | Initial state seed for `ctx.state`                  | ✅ Confirmed in runtime, omitted from the mount JSDoc |
| `ssr`          | `object`           | `undefined` | SSR payload bag                                     | ✅ Confirmed in runtime                               |
| `ssr.state`    | `object`           | `undefined` | SSR state seed for `ctx.state`                      | ✅ Confirmed in runtime                               |

---

## **4.2 `parentCtx`**

### **What it does**

`parentCtx` creates a parent-child injection relationship.

Internally, the child’s provide bag is created as:

```js
Object.create(parentCtx.__bag)
```

That means the child can:

* inherit values from the parent
* provide its own values locally
* cache injected values locally once resolved

### **Best for**

* nested widgets
* service-like values
* theme/config inheritance
* parent-provided helpers

### **Example**

```js
const Parent = createComponent({
    name: "Parent",
    setup(ctx) {
        ctx.provide("theme", "dark");
        return {};
    },
    template() {
        return document.createElement("div");
    }
});

const Child = createComponent({
    name: "Child",
    template(ctx) {
        const el = document.createElement("p");
        el.textContent = `Theme: ${ctx.inject("theme", "light")}`;
        return el;
    }
});

const parentHost = document.createElement("div");
const childHost = document.createElement("div");
document.body.appendChild(parentHost);
document.body.appendChild(childHost);

const parentInst = Parent.mount(parentHost);
Child.mount(childHost, {}, {}, { parentCtx: parentInst.ctx });
```

### **Important nuance**

Injected values are cached locally once resolved.

That means if you rely on `inject(...)` repeatedly after changing parent-provided values dynamically, you should reason carefully about when the first lookup happened.

---

## **4.3 `hydrate`**

### **What it does**

When `hydrate: true` and the target is an `Element`, the component uses the Live DOM adapter’s hydrate path.

That means:

* existing DOM is preserved
* listeners/effects/directives are attached to that DOM
* the component does **not** do a normal child replacement pass first

### **Default**

```js
false
```

### **Best for**

* server-rendered islands
* progressively enhanced pages
* Blade-rendered markup that needs client behavior

### **Example**

```js
const Toggle = createComponent({
    name: "Toggle",

    setup(ctx) {
        const open = ctx.signal(false);
        let stop = () => {};

        ctx.onMount(() => {
            const button = ctx.el.querySelector("[data-toggle]");
            const status = ctx.el.querySelector("[data-status]");

            const onClick = () => open.set((v) => !v);
            button.addEventListener("click", onClick);

            stop = ctx.effect(() => {
                button.textContent = open() ? "Close" : "Open";
                status.textContent = open() ? "Open" : "Closed";
            });

            ctx.onUnmount(() => {
                stop();
                button.removeEventListener("click", onClick);
            });
        });

        return { state: { open } };
    },

    template() {
        return document.createDocumentFragment();
    }
});

Toggle.mount(
    document.getElementById("toggle-root"),
    {},
    {},
    { hydrate: true }
);
```

### **Caveat**

`hydrate` only matters when the target is an `Element`.

If the target is a `DocumentFragment`, the runtime falls back to the normal attach branch.

---

## **4.4 `childrenOnly`**

### **What it does**

When `childrenOnly: true`, the component preserves the target element itself and replaces/morphs only its children.

### **Default**

```js
false
```

### **Best for**

* preserving host attributes
* preserving host identity
* keeping wrapper semantics intact
* widgets that should own content, not the host element itself

### **Example**

```html
<div id="card" data-host="keep-me"></div>
```

```js
const CardBody = createComponent({
    name: "CardBody",
    template() {
        const frag = document.createDocumentFragment();
        const p = document.createElement("p");
        p.textContent = "Only inner content changes";
        frag.appendChild(p);
        return frag;
    }
});

CardBody.mount(
    document.getElementById("card"),
    {},
    {},
    { childrenOnly: true }
);
```

### **Caveat**

This only activates when:

* `childrenOnly === true`
* the target is an `Element`
* the rendered root exists

---

## **4.5 `initialState`**

### **What it does**

Seeds `ctx.state` before `setup()` runs.

### **Default**

```js
undefined
```

### **When to use it**

Use `initialState` when the mount caller already has client-side state and wants the component to start with it immediately.

### **Example**

```js
const Profile = createComponent({
    name: "Profile",

    setup(ctx) {
        return {};
    },

    template(ctx) {
        const el = document.createElement("p");
        el.textContent = `Open: ${String(ctx.state.open)}`;
        return el;
    }
});

Profile.mount(
    document.getElementById("app"),
    {},
    {},
    {
        initialState: { open: true }
    }
);
```

### **Important behavior**

If `setup()` returns:

```js
state: { count: 1 }
```

then that state is shallow-merged into the seeded object.

---

## **4.6 `ssr` and `ssr.state`**

### **What it does**

`runtime.ssr.state` is the SSR-aware version of `initialState`.

If it exists and is an object, it wins over `initialState`.

### **Precedence rule**

```text
runtime.ssr.state
    wins over
runtime.initialState
```

### **Example**

```js
MyComponent.mount(root, {}, {}, {
    initialState: { source: "client" },
    ssr: {
        state: { source: "server" }
    }
});
```

In that case:

```js
ctx.state.source === "server"
```

### **Why this matters**

It makes hydration and server-seeded state deterministic.

When both are supplied, the SSR bag wins.

---

## **4.7 State seed merge model**

This is the exact order:

```text
1. Pick runtime.ssr.state if it is an object
2. Else pick runtime.initialState if it is an object
3. Else use an empty object
4. Run setup(ctx)
5. If setup returns bag.state, shallow-merge it into ctx.state
```

### **Implication**

If you pass:

```js
initialState: { open: false, label: "A" }
```

and `setup()` returns:

```js
state: { label: "B", count: 1 }
```

then the final state is:

```js
{
    open: false,
    label: "B",
    count: 1
}
```

---

# **5. Legacy `component(...)` Options Deep Dive**

The legacy shim exists for migration, but its options deserve precise documentation because the nearby JSDoc is stale relative to the actual implementation.

---

## **5.1 Actual options table**

```js
component(name, setupOrRender, options = {})
```

| Option       | Type                     |     Default | Meaning                            | Notes                                    |
| ------------ | ------------------------ | ----------: | ---------------------------------- | ---------------------------------------- |
| `props`      | `string[] \| object`     | `undefined` | Forwarded to the modern definition | Same prop rules as `createComponent()`   |
| `style`      | `string \| () => string` | `undefined` | Forwarded scoped CSS source        | Same style rules                         |
| `directives` | `boolean \| object`      | `undefined` | Forwarded pass-through field       | Still not consumed directly by this file |
| `scheduler`  | `{ mode?, sliceMs? }`    | `undefined` | Forwarded scheduler hint           | Same scheduler quirks                    |
| `setup`      | `function`               | `undefined` | Forwarded modern `setup(ctx)` hook | Very useful for migration                |
| `plugins`    | `Array<any>`             | `undefined` | Forwarded pass-through field       | Not consumed directly here               |

### **What the legacy render function becomes**

The shim transforms:

```js
(props, ctx) => ...
```

into:

```js
template(ctx) {
    return setupOrRender(ctx.props, ctx);
}
```

So a mounted legacy component still uses the modern runtime underneath.

---

## **5.2 Recommended legacy migration pattern**

```js
const LegacyCounter = component(
    "LegacyCounter",
    (props, ctx) => {
        const button = document.createElement("button");

        const stop = ctx.effect(() => {
            button.textContent = `Count: ${ctx.state.count()}`;
        });

        const onClick = () => ctx.methods.inc();
        button.addEventListener("click", onClick);

        ctx.onUnmount(() => {
            stop();
            button.removeEventListener("click", onClick);
        });

        return button;
    },
    {
        setup(ctx) {
            const count = ctx.signal(0);

            return {
                state: { count },
                methods: {
                    inc() {
                        count.set((v) => v + 1);
                    }
                }
            };
        },
        style: `
            button { padding: 8px 12px; }
        `
    }
);
```

This lets you preserve the legacy authoring signature while still adopting:

* modern setup
* modern state
* modern unmount cleanup
* modern scoped style

---

# **6. Recommended Presets**

These are **recommended option combinations**, not built-in modes.

---

## **6.1 Development-Friendly Public Component**

Use this when you are still shaping a public API.

```js
const PublicWidget = createComponent({
    name: "PublicWidget",
    props: {
        title: {
            default: "Untitled",
            validate: (v) => typeof v === "string"
        },
        size: {
            default: "md",
            validate: (v) => v === "sm" || v === "md" || v === "lg"
        }
    },
    template(ctx) {
        const el = document.createElement("div");
        el.textContent = `${ctx.props.title} (${ctx.props.size})`;
        return el;
    }
});
```

### **Why this preset is good**

* explicit name
* documented prop defaults
* non-fatal validators during development
* simple default scheduler behavior

---

## **6.2 Production-Safe Reusable Widget**

Use this when you want predictable, low-surprise configuration.

```js
const Widget = createComponent({
    name: "Widget",
    props: {
        label: { default: "Ready" }
    },
    style: `
        .widget { display: inline-block; }
    `,
    template(ctx) {
        const el = document.createElement("div");
        el.className = "widget";
        el.textContent = ctx.props.label;
        return el;
    }
});
```

### **Why this preset is good**

* static scoped CSS
* object props with defaults
* no dynamic style risk
* no scheduler mutation surprises

---

## **6.3 Animation-Friendly UI Preset**

Use this for paint-sensitive interaction work.

```js
const AnimatedBox = createComponent({
    name: "AnimatedBox",
    scheduler: { mode: "raf" },
    template(ctx) {
        const el = document.createElement("div");
        el.textContent = "Animate me";

        ctx.onMount(() => {
            ctx.schedule.nextTick(() => {
                el.classList.add("is-ready");
            });
        });

        return el;
    }
});
```

### **Why this preset is good**

* `ctx.schedule.nextTick(...)` becomes frame-aligned when possible
* good for classes, transitions, and visual follow-up work

### **Caveat**

This does **not** globally reconfigure hydration or directive compilation scheduling.

---

## **6.4 Low-Priority Enhancement Preset**

Use this when a task is optional and can wait.

```js
const OptionalEnhancement = createComponent({
    name: "OptionalEnhancement",
    scheduler: { mode: "idle" },
    template(ctx) {
        const el = document.createElement("div");
        el.textContent = "Base UI";

        ctx.onMount(() => {
            ctx.schedule.nextTick(() => {
                el.setAttribute("data-enhanced", "true");
            });
        });

        return el;
    }
});
```

### **Why this preset is good**

* optional work can wait until idle time
* keeps critical UI fast

### **Caveat**

If `requestIdleCallback` is unavailable, it falls back to microtask timing.

---

## **6.5 Hydration Island Preset**

Use this for SSR + client attachment.

```js
const Island = createComponent({
    name: "Island",
    setup(ctx) {
        return {
            state: {
                ready: true
            }
        };
    },
    template() {
        return document.createDocumentFragment();
    }
});

Island.mount(serverRoot, {}, {}, {
    hydrate: true,
    ssr: {
        state: { ready: true }
    }
});
```

### **Why this preset is good**

* hydration path is explicit
* SSR state seed wins deterministically
* avoids destructive replace-first behavior

---

## **6.6 Host-Preserving Widget Preset**

Use this when the host element belongs to something else.

```js
Widget.mount(hostElement, props, children, {
    childrenOnly: true
});
```

### **Why this preset is good**

* host attributes remain intact
* host identity remains intact
* component only owns the inside

---

# **7. Real-World Option Interaction Examples**

This section shows how options behave together.

---

## **7.1 Props + setup + seeded state**

```js
const UserCard = createComponent({
    name: "UserCard",

    props: {
        name: { default: "Guest" }
    },

    setup(ctx) {
        return {
            state: {
                expanded: !!ctx.state.expanded
            }
        };
    },

    template(ctx) {
        const el = document.createElement("p");
        el.textContent = `${ctx.props.name} / expanded=${String(ctx.state.expanded)}`;
        return el;
    }
});

UserCard.mount(document.getElementById("app"), {}, {}, {
    initialState: { expanded: true }
});
```

### **Result**

`ctx.state.expanded` starts from `initialState`, then remains available during template execution.

---

## **7.2 Array props vs object props**

```js
const ArrayProps = createComponent({
    name: "ArrayProps",
    props: ["id", "label"],
    template(ctx) {
        const el = document.createElement("pre");
        el.textContent = JSON.stringify(ctx.props, null, 2);
        return el;
    }
});

const ObjectProps = createComponent({
    name: "ObjectProps",
    props: {
        id: { default: 0 },
        label: { default: "x" }
    },
    template(ctx) {
        const el = document.createElement("pre");
        el.textContent = JSON.stringify(ctx.props, null, 2);
        return el;
    }
});

ArrayProps.mount(document.getElementById("a"), {
    id: 1,
    label: "A",
    extra: true
});

ObjectProps.mount(document.getElementById("b"), {
    id: 1,
    label: "B",
    extra: true
});
```

### **Result**

* `ArrayProps` drops `extra`
* `ObjectProps` keeps `extra`

---

## **7.3 `hydrate` + `ssr.state` precedence**

```js
const HydratedThing = createComponent({
    name: "HydratedThing",
    template() {
        return document.createDocumentFragment();
    }
});

HydratedThing.mount(document.getElementById("hydrated-root"), {}, {}, {
    hydrate: true,
    initialState: { source: "client" },
    ssr: {
        state: { source: "server" }
    }
});
```

### **Result**

`ctx.state.source` begins as `"server"`.

---

## **7.4 `childrenOnly` + static style**

```js
const BodyOnly = createComponent({
    name: "BodyOnly",
    style: `.body { font-weight: 600; }`,
    template() {
        const el = document.createElement("div");
        el.className = "body";
        el.textContent = "Inner body";
        return el;
    }
});

BodyOnly.mount(document.getElementById("host"), {}, {}, {
    childrenOnly: true
});
```

### **Result**

The host element remains, its children are replaced, and scoped CSS still works because the resolved root is an element.

---

## **7.5 `parentCtx` + inject**

```js
const Parent = createComponent({
    name: "Parent",
    setup(ctx) {
        ctx.provide("locale", "en-US");
        return {};
    },
    template() {
        return document.createElement("div");
    }
});

const Child = createComponent({
    name: "Child",
    template(ctx) {
        const el = document.createElement("p");
        el.textContent = ctx.inject("locale", "en-GB");
        return el;
    }
});

const parentInst = Parent.mount(document.getElementById("parent"));
Child.mount(document.getElementById("child"), {}, {}, {
    parentCtx: parentInst.ctx
});
```

---

## **7.6 Legacy shim + modern options**

```js
const LegacyBadge = component(
    "LegacyBadge",
    (props) => {
        const el = document.createElement("span");
        el.className = "badge";
        el.textContent = props.label;
        return el;
    },
    {
        props: {
            label: { default: "New" }
        },
        style: `.badge { border-radius: 999px; padding: 2px 8px; }`
    }
);
```

This is a good production migration pattern.

---

# **8. Edge Cases and Gotchas**

## **8.1 `scheduler.sliceMs` is not a perfect initial override**

The initial scheduler builder reads `budgetMs`, not `sliceMs`.

### **Practical advice**

If slice timing matters, set it after mount with:

```js
ctx.schedule.setPolicy({ sliceMs: 12 });
```

---

## **8.2 `ctx.schedule` is shared across instances**

Changing schedule policy in one mounted instance affects siblings from the same factory.

### **Practical advice**

Treat scheduler policy as factory-level.

---

## **8.3 Dynamic per-instance `style` is risky**

Because the factory stores one `scopeFactory` reference, highly dynamic CSS generation per instance is not the safest pattern for many simultaneous instances.

### **Practical advice**

Prefer static or deterministic component-level CSS.

---

## **8.4 `hydrate` only matters for element targets**

Passing `hydrate: true` does not force special behavior for a `DocumentFragment` target.

---

## **8.5 `childrenOnly` is conditional**

It only activates in the element-target path.

---

## **8.6 `definition.slots` does not configure actual slots**

Real slot projection depends on:

* `<slot>` elements in the template output
* the third `mount(...)` argument

---

## **8.7 `directives` and `plugins` are not interpreted here**

They may matter elsewhere in the stack, but this file’s core mount path does not branch on them directly.

---

## **8.8 Defaults do not apply when the caller passes `undefined`**

Missing key and explicit `undefined` are different in object-form props.

---

## **8.9 Validators do not block invalid values**

They warn. They do not reject.

---

# **9. Performance Notes**

Configuration affects performance in a few important ways.

## **9.1 Best-performance choices**

| Goal                      | Recommended choice                                 |
| ------------------------- | -------------------------------------------------- |
| Fastest general behavior  | keep default scheduler mode                        |
| Predictable prop behavior | object-form props with defaults                    |
| Stable teardown           | static `style` string                              |
| Cheap updates             | reactive DOM bindings that read `ctx.props`        |
| Host preservation         | `childrenOnly: true` when wrapper identity matters |

## **9.2 Avoid these for scale**

* highly dynamic per-instance `style` values
* assuming `scheduler` reconfigures the whole mount pipeline
* using object-form props as if they were strict schemas
* heavy per-instance schedule mutation across many siblings

---

# **10. Security and Safety Notes**

Configuration choices affect safety too.

## **10.1 Safe defaults**

* returned strings become text, not HTML
* CSS scoping is runtime-scoped by default
* hydration is attachment-oriented, not destructive replace-first by default

## **10.2 Safer configuration habits**

* prefer static `style` strings over runtime-generated CSS
* use object-form props for documented public inputs
* avoid treating `undefined` as “same as omitted”
* keep teardown explicit with `ctx.onUnmount(...)`

## **10.3 Remember what this module does not expose**

This file does not expose a “make raw HTML safe” switch in its configuration.
That is by design.

---

# **11. Summary**

`createComponent.js` configuration is small, but it is not trivial.

The most important truths are:

* `name`, `template`, `setup`, `props`, `style`, and `scheduler` are the real active definition options
* `slots`, `directives`, and `plugins` are accepted shape fields, but not directly interpreted here
* `runtime.ssr.state` wins over `runtime.initialState`
* `setup().state` shallow-merges into that seeded state
* `scheduler` mainly configures `ctx.schedule`, not the whole mount pipeline
* `ctx.schedule` is shared across instances of the same factory
* `style` is best used as static component-level scoped CSS
* the legacy `component(...)` shim forwards modern options and remains a strong migration path

If you internalize those rules, the module becomes very predictable.

---

**Reply: “Begin Chapter 7” to continue.**
