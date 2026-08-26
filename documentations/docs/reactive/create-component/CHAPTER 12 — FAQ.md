# **RawNode Reactive — `createComponent.js` Documentation**

`Module:` `resources/assets/js/reactive/component/createComponent.js`

## **CHAPTER 12 — FAQ**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter answers the most common production questions about `createComponent.js`.

It focuses on practical misunderstandings developers usually hit when adopting this module:

* “Why did my component not rerender?”
* “Why is my HTML string displayed as text?”
* “When does `setup()` run?”
* “What exactly does `unmount()` clean up?”
* “How does hydration work?”
* “What is `createApp()` actually for?”
* “Why do slots only fill once?”
* “Are `plugins` and `directives` options active here?”

Each answer is grounded in the module’s actual runtime behavior.

---

# **2. General Questions**

## **FAQ 1 — What is `createComponent.js` in one sentence?**

`createComponent.js` is RawNode Reactive’s **DOM-first component factory**: it turns a component definition object into a factory that can mount, hydrate, update props, expose lifecycle hooks, compile directives, and clean up live behavior. 

---

## **FAQ 2 — Is this a virtual DOM component system?**

No.

`createComponent.js` does not create a virtual DOM tree, diff virtual nodes, or rerun `template(ctx)` on every state change.

It creates real DOM once, then relies on:

* signals
* effects
* directives
* event handlers
* manual DOM updates

to keep the subtree live.

The correct model is:

```text
mount once → update fine-grained
```

not:

```text
state changed → rerender entire component
```

---

## **FAQ 3 — What does `createComponent()` return?**

It returns a **component factory object** with:

```js
{
    mount(target, props, children, runtime) { ... },
    __call__(props, children) { ... },
    get name() { ... }
}
```

The actual mounted instance is returned later by `factory.mount(...)`. 

---

## **FAQ 4 — What does `mount()` return?**

`mount()` returns an **instance handle** with:

```js
{
    uid,
    name,
    update(nextProps) { ... },
    unmount() { ... },
    get el() { ... },
    get ctx() { ... }
}
```

`ctx` is the most important object for component authors because it contains props, state, methods, lifecycle registration, reactivity primitives, slots, provide/inject, and scheduler helpers. 

---

## **FAQ 5 — Can I define components during SSR?**

Yes.

Factory creation is import-safe and SSR-safe because this file avoids top-level DOM work.

This is safe:

```js
export const Hello = createComponent({
    name: "Hello",
    template(ctx) {
        return "Hello";
    }
});
```

This is **not** safe in a DOM-less SSR runtime:

```js
Hello.mount(null);
```

`mount()` requires a browser DOM and throws when no `document` exists. 

---

# **3. Template and Rendering Questions**

## **FAQ 6 — What can `template(ctx)` return?**

`template(ctx)` can return:

| Return value         | Runtime behavior                               |
| -------------------- | ---------------------------------------------- |
| `Node`               | used directly                                  |
| `HTMLElement`        | used directly                                  |
| `DocumentFragment`   | used directly                                  |
| `string`             | converted to a `Text` node                     |
| `null` / `undefined` | converted to an empty `DocumentFragment`       |
| `Promise<...>`       | resolved, then normalized using the same rules |

The template is called once per mount. 

---

## **FAQ 7 — Why is my HTML string displayed as text?**

Because returned strings are intentionally safe-by-default.

This:

```js
const Example = createComponent({
    name: "Example",
    template() {
        return "<strong>Hello</strong>";
    }
});
```

renders literal text:

```text
<strong>Hello</strong>
```

It does **not** create a `<strong>` element.

To render structure, construct DOM nodes:

```js
const Example = createComponent({
    name: "Example",
    template() {
        const strong = document.createElement("strong");
        strong.textContent = "Hello";
        return strong;
    }
});
```

This is one of the module’s core security defaults. 

---

## **FAQ 8 — Can I return raw HTML from a component?**

Not through `createComponent.js` string returns.

This module does not parse returned strings as HTML.

If you intentionally need trusted HTML, use a higher-level HTML-capable layer or construct it explicitly. The `html.js` module has an explicit `htmlUnsafe(str)` opt-in, and the directive layer also has explicit unsafe HTML paths for binding. Those are separate safety contracts, not automatic behavior in this file.  

---

## **FAQ 9 — Does `template(ctx)` run before or after `setup(ctx)`?**

`setup(ctx)` runs **before** `template(ctx)` during `mount()`.

That means the template can read state and methods prepared by setup:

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
            }
        };
    },

    template(ctx) {
        const button = document.createElement("button");

        const stop = ctx.effect(() => {
            button.textContent = `Count: ${ctx.state.count()}`;
        });

        ctx.onUnmount(stop);
        return button;
    }
});
```

The runtime explicitly runs setup before materializing the template. 

---

## **FAQ 10 — Does `template(ctx)` run again when props change?**

No.

`instance.update(nextProps)` updates the internal props signal and fires update hooks. It does not rerun `setup()` or `template()`. 

This will **not** update visibly after `update()`:

```js
const StaticLabel = createComponent({
    name: "StaticLabel",
    template(ctx) {
        const el = document.createElement("p");
        el.textContent = ctx.props.label;
        return el;
    }
});
```

This will update:

```js
const LiveLabel = createComponent({
    name: "LiveLabel",
    template(ctx) {
        const el = document.createElement("p");

        const stop = ctx.effect(() => {
            el.textContent = ctx.props.label;
        });

        ctx.onUnmount(stop);
        return el;
    }
});
```

---

# **4. Props and Update Questions**

## **FAQ 11 — How do props work?**

Props are resolved once during mount and again during `update(nextProps)`.

The resolved props are stored in a signal. `ctx.props` is a getter that reads that signal.

That is why code inside an effect can react to prop changes:

```js
ctx.effect(() => {
    el.textContent = ctx.props.title;
});
```

When `inst.update({ title: "New" })` runs, the props signal changes and the effect can update. 

---

## **FAQ 12 — What are the three prop modes?**

| `props` declaration            | Behavior                                                                     |
| ------------------------------ | ---------------------------------------------------------------------------- |
| omitted                        | all incoming keys are preserved                                              |
| `["a", "b"]`                   | only listed keys are kept                                                    |
| `{ a: { default, validate } }` | declared keys get defaults/validation, and extra incoming keys are preserved |

Example:

```js
const UserCard = createComponent({
    name: "UserCard",

    props: {
        name: { default: "Guest" },
        role: { default: "user" }
    },

    template(ctx) {
        const el = document.createElement("p");
        el.textContent = `${ctx.props.name} (${ctx.props.role})`;
        return el;
    }
});
```

---

## **FAQ 13 — Are prop validators strict?**

No.

Validators are advisory only.

If a validator returns anything other than exact `true`, the runtime attempts to log a warning, but the value still passes through and the component continues mounting or updating. 

```js
props: {
    size: {
        default: 24,
        validate: (v) => Number.isInteger(v) && v > 0
    }
}
```

Use validators for development hints, not security enforcement.

---

## **FAQ 14 — Why did my default prop not apply?**

Because the runtime checks whether the key exists, not whether the value is useful.

Given:

```js
props: {
    size: { default: 24 }
}
```

This applies the default:

```js
Comp.mount(root, {});
```

This does not:

```js
Comp.mount(root, { size: undefined });
```

Passing `undefined` still counts as providing the prop.

---

## **FAQ 15 — Why did `inst.update()` reset my props?**

Because `update(nextProps)` replaces the resolved props object.

If you call:

```js
inst.update({ title: "New" });
```

you are not merging into the previous props. You are resolving a new props object from `{ title: "New" }`.

For predictable behavior, pass the full intended prop state:

```js
inst.update({
    title: "New",
    size: "md",
    active: true
});
```

---

# **5. State, Methods, and Context Questions**

## **FAQ 16 — Where should I put local component state?**

Put local state in `setup(ctx)` and return it through `state`.

```js
setup(ctx) {
    const open = ctx.signal(false);

    return {
        state: { open }
    };
}
```

Then read it from `ctx.state` in your template or effects:

```js
ctx.effect(() => {
    panel.hidden = !ctx.state.open();
});
```

`ctx.state` is created before setup runs, so templates do not see it as `undefined`. 

---

## **FAQ 17 — Where should I put component methods?**

Return methods from `setup(ctx)`:

```js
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
}
```

The runtime assigns them to `ctx.methods` and also flattens them onto `ctx` when the method name does not conflict with an existing context key. This is useful for directive expressions such as `r-on:click="inc"`. 

---

## **FAQ 18 — Can a method overwrite built-in context fields?**

No, not through automatic flattening.

If a method key already exists on `ctx`, the runtime does not overwrite it.

For example, a method named `signal` will exist at:

```js
ctx.methods.signal
```

but it will not replace:

```js
ctx.signal
```

because `ctx.signal` already exists.

---

## **FAQ 19 — How does `provide()` / `inject()` work?**

Each mounted instance gets a provide/inject bag.

When a child is mounted with:

```js
Child.mount(childTarget, {}, {}, {
    parentCtx: parentInst.ctx
});
```

the child’s bag inherits from the parent’s internal bag.

Use it like this:

```js
const Parent = createComponent({
    name: "Parent",

    setup(ctx) {
        const theme = ctx.signal("dark");

        return {
            provide: { theme }
        };
    },

    template() {
        return document.createElement("div");
    }
});

const Child = createComponent({
    name: "Child",

    template(ctx) {
        const theme = ctx.inject("theme", ctx.signal("fallback"));
        const el = document.createElement("p");

        const stop = ctx.effect(() => {
            el.textContent = `Theme: ${theme()}`;
        });

        ctx.onUnmount(stop);
        return el;
    }
});
```

Provide signals when descendants need live reactive values.

---

# **6. Lifecycle Questions**

## **FAQ 20 — When does `onMount()` fire?**

`ctx.onMount(fn)` fires after:

1. template output has been normalized
2. DOM has been attached or hydrated
3. directives have been compiled
4. `isMounted` has been set to `true`

The attach/compile work is deferred, so `onMount()` does not fire inside the same immediate stack frame as `mount()`. 

---

## **FAQ 21 — Why is `ctx.isMounted()` false right after `mount()`?**

Because `mount()` returns the instance before the deferred attach/hydrate/compile wave completes.

This is expected:

```js
const inst = Comp.mount(target);

console.log(inst.ctx.isMounted()); // often false immediately
```

Use `onMount()` for post-attach work:

```js
setup(ctx) {
    ctx.onMount(() => {
        console.log("mounted:", ctx.isMounted());
    });

    return {};
}
```

---

## **FAQ 22 — What does `onBeforeUpdate()` do?**

`ctx.onBeforeUpdate(fn)` registers a callback that runs synchronously inside `instance.update(...)` before the props signal is replaced.

```js
setup(ctx) {
    ctx.onBeforeUpdate(() => {
        console.log("before:", ctx.props);
    });

    ctx.onUpdate(() => {
        console.log("after:", ctx.props);
    });

    return {};
}
```

The update hooks are lifecycle notifications. They do not rerender the template.

---

## **FAQ 23 — What does `unmount()` actually do?**

`unmount()` cleans up the component’s live behavior.

It:

* returns early if already unmounted
* runs plugin unmount hooks
* unmounts scoped CSS when applicable
* calls directive cleanup returned by `compileAll()`
* runs local `onUnmount` hooks
* sets `isMounted` to `false`
* fires plugin unmounted hooks

It does **not** remove the DOM subtree from the page. 

---

## **FAQ 24 — Does `unmount()` remove DOM nodes?**

No.

This is expected:

```js
const inst = Comp.mount(target);

inst.unmount();

console.log(target.innerHTML); // DOM may still be there
```

If you need physical DOM removal, do it yourself or let a higher-level host/router/view layer own that responsibility.

---

## **FAQ 25 — Are effects automatically cleaned up on unmount?**

Effects created by directive compilation are cleaned up through the unbind function returned by `compileAll()`.

Effects you create manually in component code should be explicitly disposed:

```js
const stop = ctx.effect(() => {
    el.textContent = ctx.props.label;
});

ctx.onUnmount(stop);
```

This is the safest production pattern. The `effect-shim.js` effect API returns a disposer, and the component runtime does not wrap every component in an automatic effect scope.  

---

# **7. Slots Questions**

## **FAQ 26 — How do slots work in this module?**

Slots are passed as the third argument to `mount(...)`.

```js
Panel.mount(root, {}, {
    header: () => [document.createTextNode("Header")],
    default: () => [document.createTextNode("Body")]
});
```

The template must contain real `<slot>` elements:

```js
template() {
    const root = document.createElement("section");

    const slot = document.createElement("slot");
    slot.setAttribute("name", "header");

    root.appendChild(slot);
    return root;
}
```

The runtime replaces matching `<slot>` elements with nodes from the slot function. 

---

## **FAQ 27 — Are slots reactive?**

Not by default.

Slot filling is a one-time structural insertion pass before directive binding.

If slot content should update later, put reactivity inside the slotted nodes themselves or manage slot replacement at a higher layer.

---

## **FAQ 28 — What is the default slot called?**

The default slot is named:

```js
"default"
```

A `<slot>` without a `name` attribute maps to `"default"`.

```js
Component.mount(root, {}, {
    default: () => [document.createTextNode("Default content")]
});
```

---

## **FAQ 29 — Should slot functions return fresh nodes?**

Yes.

Slots insert real DOM nodes. They do not clone them.

Good:

```js
default: () => {
    const p = document.createElement("p");
    p.textContent = "Fresh node";
    return [p];
}
```

Risky:

```js
const reused = document.createElement("p");

default: () => [reused];
```

Reusing the same node can move it from one place to another.

---

# **8. Hydration Questions**

## **FAQ 30 — How do I hydrate existing server-rendered DOM?**

Pass `{ hydrate: true }` as the fourth `mount()` argument:

```js
MyComponent.mount(
    document.getElementById("island"),
    {},
    {},
    { hydrate: true }
);
```

In hydration mode, the component delegates to the Live DOM adapter’s `hydrate(...)` path and attaches behavior to existing DOM rather than clearing and replacing the target first.  

---

## **FAQ 31 — Does hydration skip `template()`?**

No.

`template(ctx)` still runs.

But when `hydrate: true` is active and the target is an element, the attach path hydrates the existing target DOM instead of appending the newly materialized root into the target.

For hydration-first components, this pattern is often clean:

```js
template() {
    return document.createDocumentFragment();
}
```

Then query the server-rendered DOM in `onMount()`.

---

## **FAQ 32 — When should I use `runtime.initialState`?**

Use `initialState` when the caller has client-side state to seed into `ctx.state` before `setup()` runs.

```js
MyComponent.mount(root, {}, {}, {
    initialState: {
        open: true
    }
});
```

`setup(ctx)` can then read:

```js
ctx.state.open
```

immediately.

---

## **FAQ 33 — When should I use `runtime.ssr.state`?**

Use `ssr.state` when state comes from an SSR/hydration payload.

```js
MyComponent.mount(root, {}, {}, {
    hydrate: true,
    ssr: {
        state: {
            open: true
        }
    }
});
```

If both `ssr.state` and `initialState` are present, `ssr.state` wins. 

---

## **FAQ 34 — Is hydration a sanitizer?**

No.

Hydration attaches behavior to DOM that already exists.

If the server rendered unsafe markup, hydration preserves that unsafe markup. Sanitize and escape on the server or before inserting markup.

---

# **9. Directive Questions**

## **FAQ 35 — When are directives compiled?**

After mount or hydration.

The runtime calls `compileAll(...)` after the DOM attach/hydrate path completes, then stores the returned cleanup function for unmount.  

---

## **FAQ 36 — Can I use `r-on:click` inside a component template?**

Yes.

Example:

```js
const Button = createComponent({
    name: "Button",

    setup(ctx) {
        return {
            methods: {
                save() {
                    console.log("saved");
                }
            }
        };
    },

    template() {
        const button = document.createElement("button");
        button.textContent = "Save";
        button.setAttribute("r-on:click", "save");
        return button;
    }
});
```

Because setup methods are flattened onto `ctx` when possible, `r-on:click="save"` can resolve the handler after `compileAll()` runs.  

---

## **FAQ 37 — Why does `x-model` or `r-model` not find my signal?**

Some directive paths resolve names directly from `ctx`.

If your signal is only inside `ctx.state`, expose it directly too:

```js
setup(ctx) {
    const name = ctx.signal("Ada");

    ctx.name = name;

    return {
        state: { name }
    };
}
```

Then markup like this can resolve `name`:

```js
input.setAttribute("x-model", "name");
```

The directive and binding layers resolve directive expressions from the provided context.  

---

## **FAQ 38 — Are router directives automatically wired by `createComponent.js`?**

Not fully by this file alone.

`compileAll(root, ctx, router?)` can accept a router, and the broader directive layer contains router-aware helpers such as link/prefetch behavior. But `createComponent.js` calls `compileAll(root, ctx)` without passing a router argument.

So router-aware directive behavior depends on a higher-level integration that supplies router context.  

---

# **10. Style Questions**

## **FAQ 39 — How do scoped styles work?**

If `definition.style` exists and the resolved root is an element, the runtime creates a style scope:

```js
styleScope(css, { mode: "attr", name: NAME })
```

and mounts it onto the component element.

```js
const Badge = createComponent({
    name: "Badge",

    style: `
        .badge {
            font-weight: 700;
        }
    `,

    template() {
        const el = document.createElement("span");
        el.className = "badge";
        el.textContent = "Badge";
        return el;
    }
});
```

The lower-level style scope system handles runtime selector scoping, constructable stylesheet support, fallback `<style>` tags, and unsafe `@import` sanitization.  

---

## **FAQ 40 — Why did my scoped style not apply?**

The most common reason is a fragment root.

Scoped style mounting in this file happens only when the resolved root path supports an element root.

Prefer:

```js
template() {
    const el = document.createElement("section");
    el.className = "card";
    return el;
}
```

over:

```js
template() {
    const frag = document.createDocumentFragment();
    frag.appendChild(document.createElement("section"));
    return frag;
}
```

when `style` matters.

---

## **FAQ 41 — Can `style` be a function?**

Yes.

```js
style: () => `
    .box {
        display: block;
    }
`
```

But the function receives no `ctx`, no props, and no state.

For production, prefer static or deterministic CSS.

---

## **FAQ 42 — Should I generate per-instance CSS inside `style()`?**

Usually no.

The factory keeps a shared style-scope handle in its closure. Static component-level CSS is the safest pattern.

For per-instance visual differences, prefer:

* classes
* CSS variables
* reactive `style` property updates
* directive bindings

instead of generating new CSS per instance.

---

# **11. Scheduler Questions**

## **FAQ 43 — What does `definition.scheduler` control?**

It controls the component-local scheduler helper exposed at:

```js
ctx.schedule
```

That helper has:

```js
ctx.schedule.nextTick(fn)
ctx.schedule.postMeasure(fn)
ctx.schedule.setPolicy(opts)
```

The initial scheduler inherits from the directive scheduler policy and applies the component’s scheduler option.  

---

## **FAQ 44 — Does `scheduler` control the entire mount pipeline?**

No.

`definition.scheduler` mainly controls `ctx.schedule`.

The attach/hydrate path separately reads the directive scheduler policy when it performs DOM work.

So this:

```js
scheduler: { mode: "raf" }
```

does not guarantee the whole component mount pipeline runs through `requestAnimationFrame`.

---

## **FAQ 45 — What scheduler modes are supported?**

The component scheduler supports:

| Mode          | Meaning                                                 |
| ------------- | ------------------------------------------------------- |
| `"microtask"` | schedule soon through microtasks                        |
| `"raf"`       | schedule through `requestAnimationFrame` when available |
| `"idle"`      | schedule through `requestIdleCallback` when available   |

Fallbacks exist when `requestAnimationFrame` or `requestIdleCallback` is unavailable. 

---

## **FAQ 46 — Is `ctx.schedule` per instance?**

No.

The scheduler object is created once per factory and reused by instances from that factory.

That means:

```js
ctx.schedule.setPolicy({ mode: "idle" });
```

inside one instance can affect sibling instances from the same factory.

Use `setPolicy(...)` carefully.

---

## **FAQ 47 — Why does `scheduler.sliceMs` feel inconsistent at initial creation?**

Because the definition type uses `sliceMs`, but the initial scheduler builder reads `budgetMs` from the merged policy.

The directive scheduler policy uses `budgetMs`, while `ctx.schedule.setPolicy(...)` later accepts `sliceMs`.

Practical rule:

* `scheduler.mode` is reliable at initial creation
* initial `scheduler.sliceMs` has a mismatch caveat
* `ctx.schedule.setPolicy({ sliceMs })` works later

---

# **12. Legacy and Compatibility Questions**

## **FAQ 48 — What is `component(name, setupOrRender, options?)` for?**

It is a legacy compatibility shim.

It preserves the older call shape:

```js
const Hello = component("Hello", (props, ctx) => {
    return document.createTextNode(`Hello ${props.name}`);
});
```

and still gives you:

```js
Hello.mount(target, props);
```

Internally, it adapts the legacy function into a modern component definition and delegates to `createComponent(...)`. 

---

## **FAQ 49 — Should new code use `component()` or `createComponent()`?**

Use `createComponent()` for new code.

Use `component()` when:

* migrating older code
* preserving legacy call shape
* keeping existing factories callable

Modern definition-object style is clearer and documents setup, props, style, and template behavior more explicitly.

---

## **FAQ 50 — Does the legacy callable run the full mount lifecycle?**

No.

Calling a legacy component directly:

```js
const node = LegacyHello({ name: "Ada" });
```

uses a fake preview context.

It does not run the full mount pipeline.

Use:

```js
LegacyHello.mount(target, { name: "Ada" });
```

for real lifecycle, setup, directive compilation, scoped styles, hydration, and cleanup. 

---

## **FAQ 51 — What is `__call__()` for?**

`__call__(props, children)` is a preview/legacy-compatible path that calls `template(...)` with a fake context.

It is not equivalent to `mount()`.

It does not run:

* `setup()`
* DOM attach
* hydration
* directive compilation
* scoped style mounting
* mounted lifecycle

Only use it for simple preview-like templates that do not depend on setup-populated state or methods. 

---

## **FAQ 52 — What is `createApp()` for?**

In the provided source, `createApp(definition)` has the same implementation shape as `createComponent(definition)`.

Use it when “app” naming reads better for a root component.

Do not expect it to add a separate app container, global provider layer, or root-only lifecycle behavior in this file. 

---

## **FAQ 53 — Can I pass a selector string directly to `factory.mount()`?**

Not directly through `createComponent.js`.

The direct factory API expects an `Element` or `DocumentFragment`.

This is correct:

```js
const target = document.querySelector("#app");

if (target) {
    App.mount(target);
}
```

The separate `component/index.js` bridge includes a `mount(...)` helper that can resolve selector strings before delegating to a component factory. 

---

# **13. Options and Integration Questions**

## **FAQ 54 — Does `definition.slots` configure slot behavior?**

Not in this file.

`definition.slots` appears in the typedef, but the runtime slot behavior comes from:

1. actual `<slot>` elements returned by the template
2. the `children` map passed to `mount(...)`

So this field is documentation/shape metadata here, not an active runtime switch. 

---

## **FAQ 55 — Does `definition.directives` enable or disable directive compilation?**

Not directly in this file.

`createComponent.js` calls `compileAll(...)` after mount/hydrate regardless of `definition.directives`.

The `directives` field exists in the typedef and is forwarded by the legacy shim, but this file’s mount path does not branch on it directly. 

---

## **FAQ 56 — Does `definition.plugins` install per-component plugins?**

Not directly in this file.

The field exists in the component definition shape, and the legacy shim forwards it into the definition object, but `createComponent.js` itself does not install those plugins during mount.

Plugin dispatch still happens through `_callPlugins(...)`, but registration/scoping belongs to the plugin runtime or a higher-level integration.  

---

## **FAQ 57 — Are plugin hooks veto-aware here?**

The plugin runtime can support hook return values, but this component file wraps plugin calls and ignores the return value in its local helper.

So component lifecycle plugin calls should be treated as **observability hooks**, not guaranteed veto points, in this module alone.  

---

## **FAQ 58 — What plugin hook names does this module emit?**

The module calls plugin hooks such as:

* `onBeforeCreate`
* `onCreate`
* `onAfterHydrate`
* `onAfterMountDom`
* `onMounted`
* `onBeforeUpdate`
* `onUpdated`
* `onBeforeUnmount`
* `onUnmounted`
* `onError`

These are emitted through `_callPlugins(...)`. 

---

# **14. Error Handling Questions**

## **FAQ 59 — How do I catch component errors?**

Use `ctx.onError(...)`.

```js
const SafeComponent = createComponent({
    name: "SafeComponent",

    setup(ctx) {
        ctx.onError((err) => {
            console.error("local error:", err);
        });

        return {};
    },

    template() {
        return document.createElement("div");
    }
});
```

Runtime errors routed through the module’s `bubbleError(...)` path call local handlers, plugin error hooks, and then `console.error(...)`. 

---

## **FAQ 60 — Which errors throw immediately?**

These throw immediately:

| Condition                                              | Error type  |
| ------------------------------------------------------ | ----------- |
| invalid definition object                              | `TypeError` |
| missing or invalid `template`                          | `TypeError` |
| `mount()` without DOM                                  | `Error`     |
| legacy `component()` with non-function second argument | `TypeError` |

These are hard API errors, not lifecycle errors. 

---

## **FAQ 61 — Are async template errors caught?**

Yes.

If `template(ctx)` returns a promise, the runtime attaches:

```js
templateOut.then(doAttach).catch(bubbleError);
```

So rejected async templates flow into the component error path. 

---

## **FAQ 62 — Why did my `ctx.onError()` not catch a setup error?**

A local error handler must be registered before the error happens.

This can catch later errors:

```js
setup(ctx) {
    ctx.onError((err) => {
        console.error(err);
    });

    throw new Error("setup failed");
}
```

But if setup throws before registering the handler, there is no local handler yet.

---

# **15. Cleanup and Memory Questions**

## **FAQ 63 — What do I need to clean up manually?**

Anything you create manually outside directive-managed behavior:

* effects created with `ctx.effect(...)`
* event listeners added with `addEventListener`
* timers
* observers
* subscriptions
* network callbacks
* WebSocket listeners

Use:

```js
ctx.onUnmount(() => {
    // cleanup here
});
```

---

## **FAQ 64 — Does `compileAll()` cleanup happen automatically?**

It happens when you call `inst.unmount()`.

`compileAll()` returns an unbind function. `createComponent.js` stores that function and calls it during unmount.  

So this is important:

```js
const inst = Comp.mount(target);

// Later:
inst.unmount();
```

If you discard the instance without calling `unmount()`, cleanup may not run.

---

## **FAQ 65 — Can I call `unmount()` more than once?**

Yes.

`unmount()` is idempotent.

If the component is already unmounted, it returns immediately. 

---

## **FAQ 66 — What happens if I call `unmount()` before mount finishes?**

Because the mounted signal is still `false` until the deferred attach/compile wave completes, an early `unmount()` may return before cleanup work is registered.

For tests and integration code, wait for `onMount()` before asserting mounted teardown behavior.

---

# **16. Practical “Which API?” Questions**

## **FAQ 67 — Which export should I use for new components?**

Use:

```js
createComponent(...)
```

It is the primary modern API.

---

## **FAQ 68 — Which export should I use for the root app?**

Use either:

```js
createComponent(...)
```

or:

```js
createApp(...)
```

`createApp()` is fine for naming readability, but in this file it does not add extra runtime behavior. 

---

## **FAQ 69 — Which export should I use for old code?**

Use:

```js
component(name, setupOrRender, options)
```

when you need to preserve legacy `(props, ctx) => view` authoring.

---

## **FAQ 70 — Should I use `component/index.js` instead of importing this file directly?**

Use `component/index.js` when you want higher-level convenience helpers such as selector-based `mount(...)`, inline `slot(...)`, web component exports, or default grouped exports.

Use `createComponent.js` directly when you want the exact low-level factory documented here. 

---

# **17. Production Readiness Questions**

## **FAQ 71 — Is this module safe for production?**

Yes, when used with its intended model.

Production-safe usage means:

* return real DOM nodes or text
* avoid unsafe `innerHTML`
* use effects/directives for live updates
* clean up manual resources in `onUnmount()`
* call `unmount()` before discarding instances
* use hydration only with trusted server markup
* keep scoped CSS static or deterministic
* do not treat validators as security gates

The module’s default string behavior and cleanup pipeline are conservative, but production safety still depends on how component authors handle user data and manual DOM work. 

---

## **FAQ 72 — What is the most production-safe component pattern?**

Use this pattern:

```js
const SafeWidget = createComponent({
    name: "SafeWidget",

    props: {
        label: {
            default: "Ready",
            validate: (v) => typeof v === "string"
        }
    },

    style: `
        .widget {
            display: inline-flex;
            align-items: center;
        }
    `,

    template(ctx) {
        const el = document.createElement("span");
        el.className = "widget";

        const stop = ctx.effect(() => {
            el.textContent = ctx.props.label;
        });

        ctx.onUnmount(stop);

        return el;
    }
});
```

This is strong because it uses:

* explicit name
* documented props
* static scoped CSS
* text-safe rendering
* fine-grained updates
* explicit cleanup

---

# **18. Summary**

The most important FAQ answers are:

* `createComponent()` is the primary modern API.
* `createApp()` currently behaves like the same factory model.
* `component()` is the legacy compatibility shim.
* `template(ctx)` runs once per mount.
* `setup(ctx)` runs before `template(ctx)`.
* Returned strings become text nodes, not HTML.
* `update()` updates signal-backed props; it does not rerender.
* `unmount()` cleans up live behavior; it does not remove DOM.
* Slots are projected once.
* Hydration preserves existing DOM and attaches behavior.
* Directives compile after mount/hydrate through `compileAll()`.
* Manual effects, listeners, timers, and observers need explicit cleanup.
* `definition.directives`, `definition.plugins`, and `definition.slots` are not directly interpreted by this file’s core mount path.
* Factory creation is SSR-safe; mounting is browser-DOM-only.

The short version for production authors:

```text
Return safe DOM.
Prepare state in setup.
Bind live changes with effects/directives.
Hydrate existing DOM when needed.
Clean up explicitly.
```

---

**Reply: “Begin Chapter 13” to continue.**
