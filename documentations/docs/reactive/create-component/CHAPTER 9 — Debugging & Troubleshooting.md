# **RawNode Reactive — `createComponent.js` Documentation**

`Module:` `resources/assets/js/reactive/component/createComponent.js`

## **CHAPTER 9 — Debugging & Troubleshooting**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter is the practical debugging guide for `createComponent.js`.

It helps you diagnose problems in:

* component definition validation
* mount timing
* prop updates
* setup/template execution
* directive binding
* hydration
* scoped styles
* slots
* lifecycle hooks
* cleanup and unmount behavior
* plugin/error flow

The main debugging rule is:

## **Always identify which phase failed.**

`createComponent.js` has a clear lifecycle:

```text
factory creation
  → mount call
  → context creation
  → setup(ctx)
  → template(ctx)
  → output normalization
  → slot filling
  → deferred DOM attach / hydrate
  → compileAll()
  → mounted hooks
  → updates
  → unmount cleanup
```

Most bugs become obvious once you locate the phase where reality diverged from expectation. 

---

# **2. Debugging Mental Model**

## **2.1 The Runtime Is Deferred**

A common first debugging mistake is assuming this:

```js
const inst = Comp.mount(target);
```

means:

```text
the DOM is fully attached, directives are compiled, and mounted hooks have fired
```

That is not the real contract.

The mount function returns an instance immediately, but the attach/hydrate/compile work runs inside a deferred effect wave. The mounted signal flips to `true` only after DOM work and directive compilation complete. 

### **Debug it like this**

```js
const inst = Comp.mount(target);

console.log("immediate isMounted:", inst.ctx.isMounted());

inst.ctx.onMount(() => {
    console.log("after mount:", inst.ctx.isMounted());
    console.log("ctx.el:", inst.ctx.el);
});
```

Expected pattern:

```text
immediate isMounted: false
after mount: true
ctx.el: ...
```

---

## **2.2 `update()` Is Not a Rerender**

Another common debugging mistake is assuming:

```js
inst.update({ title: "New title" });
```

will rerun:

```js
template(ctx) { ... }
```

It will not.

`update()` resolves the new props object, updates the internal props signal, and fires update hooks. Visible UI changes only happen if your component has reactive code that reads `ctx.props`. 

### **Correct debug check**

```js
ctx.effect(() => {
    console.log("reactive props changed:", ctx.props);
});
```

If this logs after `update()`, your props signal is working.

If the DOM still does not change, the issue is in your DOM update effect, not in `update()`.

---

## **2.3 `unmount()` Cleans Up Behavior, Not Markup**

`unmount()` stops liveness.

It does not remove the DOM subtree from the page.

It calls directive cleanup, scoped-style cleanup, local unmount hooks, and plugin unmount hooks, then sets `isMounted` to `false`. 

### **Debug it like this**

```js
inst.unmount();

console.log("still in DOM:", target.innerHTML);
console.log("is mounted:", inst.ctx.isMounted());
```

If the DOM remains, that is expected.

If listeners or effects keep running after unmount, check whether you registered manual cleanup with `ctx.onUnmount(...)`.

---

# **3. Built-In Error Flow**

`createComponent.js` has three categories of errors.

---

## **3.1 Hard Validation Errors**

These throw immediately:

| Failure                                         | Error                                                              |
| ----------------------------------------------- | ------------------------------------------------------------------ |
| `definition` missing                            | `TypeError("[createComponent] definition object is required")`     |
| `definition` not an object                      | `TypeError("[createComponent] definition object is required")`     |
| `definition.template` missing or not a function | `TypeError("[createComponent] \"Name\" requires a template(ctx)")` |
| `mount()` called without a DOM                  | `Error("[createComponent] mount() requires a DOM")`                |

These are not routed through `ctx.onError(...)` because the instance either does not exist yet or cannot mount.

---

## **3.2 Non-Fatal Warnings**

Prop validators are advisory.

If a validator returns anything other than exact `true`, the runtime attempts to log:

```text
[createComponent] invalid prop "key" in ""
```

The component still mounts or updates. 

> **Warning**
> Validators do not reject values. They only warn.

---

## **3.3 Runtime Errors**

Runtime errors are routed through `bubbleError(err)` when they happen in paths such as:

* `setup(ctx)`
* async `template()` rejection
* deferred attach/hydrate work
* directive compilation phase
* lifecycle callback execution

The local error flow is:

```text
ctx.onError handlers
  → plugin onError hook
  → console.error(`[ComponentName]`, err)
```

This makes `ctx.onError(...)` the first place to add component-local debugging. 

---

# **4. Troubleshooting Matrix**

## **4.1 Definition and Factory Errors**

| Symptom                                                             | Likely cause                                                             | Fix                         |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------ | --------------------------- |
| `TypeError: [createComponent] definition object is required`        | You called `createComponent()` with `null`, `undefined`, or a non-object | Pass a definition object    |
| `TypeError: [createComponent] "Component" requires a template(ctx)` | `template` is missing or not a function                                  | Add `template(ctx) { ... }` |
| Component name appears as `"Component"` in logs                     | `definition.name` is missing or falsy                                    | Set a stable `name`         |
| `createApp()` behaves exactly like `createComponent()`              | In this file, it has the same runtime shape                              | Use it as naming sugar only |
| `component()` throws `[component] setupOrRender must be a function` | Legacy shim received a non-function second argument                      | Pass `(props, ctx) => view` |

---

## **4.2 Mount and DOM Timing Problems**

| Symptom                                                       | Likely cause                           | Fix                                                                        |
| ------------------------------------------------------------- | -------------------------------------- | -------------------------------------------------------------------------- |
| `ctx.el` is `null` during `setup()`                           | DOM attach has not happened yet        | Read DOM in `ctx.onMount(...)`                                             |
| `ctx.isMounted()` is `false` immediately after `mount()`      | Mount attach/compile is deferred       | Use `ctx.onMount(...)`                                                     |
| Querying children immediately after `mount()` returns nothing | DOM work has not completed yet         | Query inside `onMount()` or `schedule.nextTick()`                          |
| Layout measurements are wrong                                 | Measuring before layout/paint          | Use `ctx.schedule.postMeasure(...)`                                        |
| `mount()` throws in Node/SSR                                  | `mount()` requires a real DOM          | Only create factories on SSR; mount in browser                             |
| Target contents do not change in hydrate mode                 | `hydrate: true` preserves existing DOM | Query and attach behavior to existing DOM instead of expecting replacement |

---

## **4.3 Prop and Update Problems**

| Symptom                                              | Likely cause                                           | Fix                                                             |
| ---------------------------------------------------- | ------------------------------------------------------ | --------------------------------------------------------------- |
| `inst.update(...)` does not change visible DOM       | Template wrote props once without reactive binding     | Read `ctx.props` inside `ctx.effect(...)` or directive bindings |
| Extra props disappear                                | `props` was declared as an array                       | Use object-form props or omit `props` for loose mode            |
| Extra props remain when you expected strict mode     | Object-form props preserve extra incoming keys         | Use array-form props or external validation                     |
| Default prop not applied                             | Caller passed the key with `undefined`                 | Omit the key entirely to use default                            |
| Validator warning appears but component still mounts | Validators are non-fatal                               | Enforce strict validation in `setup()` or caller code           |
| `inst.update()` resets props unexpectedly            | Calling `update()` with no argument resolves from `{}` | Pass the full intended props object                             |

---

## **4.4 Setup and Template Problems**

| Symptom                                                    | Likely cause                                                                | Fix                                                              |
| ---------------------------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `ctx.state` is missing in direct preview call              | `__call__()` uses fake context and does not run `setup()`                   | Use `.mount()` for setup-driven components                       |
| `ctx.methods.foo` is undefined                             | `setup()` did not return `methods.foo`, or setup threw                      | Check `setup()` return value and add `ctx.onError(...)`          |
| `r-on:click="foo"` does not find method                    | Method was not returned from `setup().methods` or was overwritten elsewhere | Return `methods: { foo() {} }`                                   |
| Method is in `ctx.methods` but not on `ctx.foo`            | The key already existed on `ctx`, so flattening skipped it                  | Use `ctx.methods.foo` directly or choose a non-conflicting name  |
| Template returns HTML text literally                       | Returned strings are converted to `Text` nodes                              | Return real DOM nodes or use the appropriate HTML/template layer |
| Template returns `{ view: node }` in legacy shim and fails | `component()` implementation does not unwrap `{ view }`                     | Return the node/string/fragment directly                         |

---

## **4.5 Slot Problems**

| Symptom                                 | Likely cause                                        | Fix                                                              |
| --------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------- |
| `<slot>` remains in DOM                 | No matching slot function exists for that slot name | Pass a `children` map with the correct key                       |
| Default slot not inserted               | Slot map lacks `default`                            | Pass `{ default: () => [node] }`                                 |
| Slot content appears in the wrong place | Reusing the same DOM node across mounts             | Return fresh nodes from slot functions                           |
| Slot updates do not rerender            | Slot projection is one-time structural insertion    | Put reactivity inside slotted nodes or remount at a higher layer |
| `definition.slots` does nothing         | This file does not consume it directly              | Use actual `<slot>` elements and the third `mount()` argument    |

---

## **4.6 Directive Binding Problems**

| Symptom                                                       | Likely cause                                                                                   | Fix                                                                                 |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `r-on:*` does not run                                         | Directive compilation has not happened yet or handler is missing from `ctx`                    | Wait for `onMount()` and expose handler through setup methods                       |
| `x-model` or model-like binding cannot find signal            | Signal is only inside `ctx.state`, but directive lookup expects direct `ctx` key in some paths | Assign `ctx.name = signal` in `setup()`                                             |
| Directives work on mount but not after manual DOM replacement | New DOM was inserted outside the component compile flow                                        | Call the appropriate compile helper from a higher layer or avoid manual replacement |
| Advanced directive cleanup does not happen                    | `unmount()` was not called                                                                     | Call `inst.unmount()` before discarding the instance                                |
| Duplicate directive behavior                                  | Same DOM subtree was compiled multiple times externally                                        | Avoid manually calling `compileAll()` on already-bound component roots              |

`createComponent.js` calls `compileAll(...)` after mount/hydrate. `compileAll()` normalizes shorthand attributes, mounts advanced directives first, delegates to the directive registry, and returns an `unbindAll()` cleanup function used by component unmount. 

---

## **4.7 Hydration Problems**

| Symptom                                                        | Likely cause                                                         | Fix                                                              |
| -------------------------------------------------------------- | -------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Server HTML is preserved instead of replaced                   | `hydrate: true` intentionally attaches behavior to existing DOM      | Use normal mount if you want replacement                         |
| Hydration code cannot find elements in `setup()`               | Existing DOM should be queried after attach                          | Query inside `ctx.onMount(...)`                                  |
| Hydrated component starts with wrong state                     | `runtime.ssr.state` or `runtime.initialState` not supplied correctly | Pass the expected state seed as the fourth mount argument        |
| `initialState` ignored when `ssr.state` exists                 | SSR state has precedence                                             | Remove `ssr.state` or update it                                  |
| Hydration seems to bind directives but custom handlers missing | Handler names are not present on `ctx`                               | Return methods from `setup()` or assign direct fields onto `ctx` |
| Hydration throws from adapter path                             | Invalid target or adapter error                                      | Ensure target is an `Element` and add `ctx.onError(...)`         |

The Live DOM adapter’s hydration path is attach-oriented and uses directive application on the existing root rather than destructive replacement. 

---

## **4.8 Scoped Style Problems**

| Symptom                                           | Likely cause                                                                 | Fix                                                                    |
| ------------------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Component style does not apply                    | Template returned a fragment root                                            | Return an element root when using `style`                              |
| Styles apply inconsistently across many instances | Dynamic per-instance style function overwrites shared factory `scopeFactory` | Use static or deterministic component CSS                              |
| CSP blocks injected style                         | CSP nonce is not configured at lower style-scope layer                       | Configure CSP support in the style system, not in `createComponent.js` |
| Unsafe `@import` is dropped                       | Style scope sanitizes unsafe import patterns                                 | Avoid `javascript:` imports                                            |
| Style not removed after teardown                  | Component was never mounted or `unmount()` was not called after mounted      | Call `inst.unmount()` after mount completes                            |

The style scope layer supports runtime CSS scoping, sanitizes unsafe `@import` usage, can use constructable stylesheets, and falls back to `<style>` tags. 

---

## **4.9 Cleanup and Memory Problems**

| Symptom                                     | Likely cause                                                                     | Fix                                                                       |
| ------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Click handler still fires after `unmount()` | You added a manual listener and did not remove it                                | Register removal in `ctx.onUnmount(...)`                                  |
| Effect keeps running after `unmount()`      | Effect disposer was not saved and stopped                                        | Store disposer from `ctx.effect(...)` and pass it to `ctx.onUnmount(...)` |
| Timer keeps running                         | `setInterval` / `setTimeout` cleanup missing                                     | Clear timers in `ctx.onUnmount(...)`                                      |
| Observer keeps running                      | `MutationObserver`, `ResizeObserver`, or `IntersectionObserver` not disconnected | Disconnect in `ctx.onUnmount(...)`                                        |
| DOM remains after `unmount()`               | `unmount()` does not remove DOM                                                  | Remove DOM separately if needed                                           |
| Unmount appears to do nothing               | Component had not reached mounted state yet                                      | Wait until `onMount()` fires before expecting mounted teardown behavior   |

---

# **5. Debugging Helpers You Can Add to Any Component**

## **5.1 Trace Lifecycle Order**

```js
const TraceComponent = createComponent({
    name: "TraceComponent",

    setup(ctx) {
        console.log("setup", ctx.uid);

        ctx.onBeforeUpdate(() => {
            console.log("before update", ctx.props);
        });

        ctx.onUpdate(() => {
            console.log("after update", ctx.props);
        });

        ctx.onMount(() => {
            console.log("mounted", ctx.uid, ctx.el);
        });

        ctx.onUnmount(() => {
            console.log("unmounted", ctx.uid);
        });

        ctx.onError((err) => {
            console.error("local component error", err);
        });

        return {};
    },

    template(ctx) {
        console.log("template", ctx.uid);

        const el = document.createElement("div");
        el.textContent = "Trace me";
        return el;
    }
});
```

Expected mount order:

```text
setup
template
mounted
```

Expected update order:

```text
before update
after update
```

---

## **5.2 Inspect the Public Instance**

```js
const inst = MyComponent.mount(target, props);

console.table({
    uid: inst.uid,
    name: inst.name,
    mounted: inst.ctx.isMounted(),
    hasEl: !!inst.el,
    ctxName: inst.ctx.name
});
```

Useful fields:

| Field                  | What to inspect           |
| ---------------------- | ------------------------- |
| `inst.uid`             | instance identity         |
| `inst.name`            | normalized component name |
| `inst.el`              | resolved root reference   |
| `inst.ctx`             | full component context    |
| `inst.ctx.props`       | current resolved props    |
| `inst.ctx.state`       | state bag after setup     |
| `inst.ctx.methods`     | method bag after setup    |
| `inst.ctx.isMounted()` | current mounted status    |

---

## **5.3 Inspect Props Reactively**

```js
const DebugProps = createComponent({
    name: "DebugProps",

    template(ctx) {
        const el = document.createElement("pre");

        const stop = ctx.effect(() => {
            el.textContent = JSON.stringify(ctx.props, null, 2);
        });

        ctx.onUnmount(stop);

        return el;
    }
});
```

This is useful when you are unsure whether `update()` is changing props at all.

---

## **5.4 Add an Error Boundary-Like Local Handler**

```js
const ErrorAware = createComponent({
    name: "ErrorAware",

    setup(ctx) {
        const error = ctx.signal(null);

        ctx.onError((err) => {
            error.set(err);
        });

        return {
            state: { error }
        };
    },

    template(ctx) {
        const el = document.createElement("p");

        const stop = ctx.effect(() => {
            const err = ctx.state.error();
            el.textContent = err ? `Error: ${err.message || err}` : "Ready";
        });

        ctx.onUnmount(stop);

        return el;
    }
});
```

This is useful for async templates, hydration failures, setup mistakes, and lifecycle failures that flow through `bubbleError(...)`.

---

# **6. Logging Hooks and Lifecycle Taps**

`createComponent.js` calls plugin hooks through `_callPlugins(...)`.

These are the hook names emitted by this module:

| Hook name         | When it fires                                            | Notes                                |
| ----------------- | -------------------------------------------------------- | ------------------------------------ |
| `onBeforeCreate`  | During factory creation                                  | Receives the definition              |
| `onCreate`        | After instance object is created                         | Receives instance and context        |
| `onAfterHydrate`  | After adapter hydration completes                        | Hydration path only                  |
| `onAfterMountDom` | After non-hydrate DOM attach completes                   | Normal mount path                    |
| `onMounted`       | After directives compile and mounted signal becomes true | Live phase                           |
| `onBeforeUpdate`  | Before `propsSig.set(next)`                              | Return value is ignored by this file |
| `onUpdated`       | After update hooks run                                   | Post-update tap                      |
| `onBeforeUnmount` | Before cleanup                                           | Only if currently mounted            |
| `onUnmounted`     | After cleanup and `isMounted(false)`                     | Teardown tap                         |
| `onError`         | When `bubbleError(...)` forwards runtime errors          | Error tap                            |

The plugin runtime itself supports scheduler-aware, error-isolated plugin dispatch and diagnostics, but this component file ignores plugin return values in its local `runPlugins(...)` wrapper. Treat these component hook calls as observability taps rather than enforced veto points in this module alone.  

---

## **6.1 Minimal Plugin-Style Debugger**

A full plugin installation API is owned by `plugins.js`, not by this module. But the hook names above are the relevant names to implement when using the component plugin system.

```js
const debugPlugin = {
    name: "component-debugger",

    onCreate(inst, ctx) {
        console.log("[component:create]", inst.name, inst.uid);
    },

    onMounted(inst, ctx) {
        console.log("[component:mounted]", inst.name, ctx.el);
    },

    onBeforeUpdate(inst, ctx) {
        console.log("[component:before-update]", inst.name, ctx.props);
    },

    onUpdated(inst, ctx) {
        console.log("[component:updated]", inst.name, ctx.props);
    },

    onUnmounted(inst, ctx) {
        console.log("[component:unmounted]", inst.name);
    },

    onError(inst, ctx, err) {
        console.error("[component:error]", inst && inst.name, err);
    }
};
```

> **Note**
> `definition.plugins` is present in the component definition shape, but `createComponent.js` does not directly install it during mount. Plugin registration/installation belongs to the plugin runtime or higher-level integration code.

---

# **7. Debugging Props in Detail**

## **7.1 Diagnose Prop Mode**

The quickest prop debugging question is:

```text
Which prop mode did I choose?
```

| `props` declaration | Debug meaning                                              |
| ------------------- | ---------------------------------------------------------- |
| omitted             | all incoming keys should appear                            |
| array               | only listed keys should appear                             |
| object              | declared keys get defaults/validation, extras still appear |

---

## **7.2 Debug Array Props**

```js
const Comp = createComponent({
    name: "ArrayProps",
    props: ["title"],
    template(ctx) {
        console.log(ctx.props);
        return document.createElement("div");
    }
});

Comp.mount(target, {
    title: "Hello",
    extra: "discarded"
});
```

Expected:

```js
{ title: "Hello" }
```

If `extra` is missing, that is correct.

---

## **7.3 Debug Object Props**

```js
const Comp = createComponent({
    name: "ObjectProps",
    props: {
        title: { default: "Untitled" }
    },
    template(ctx) {
        console.log(ctx.props);
        return document.createElement("div");
    }
});

Comp.mount(target, {
    extra: "preserved"
});
```

Expected:

```js
{
    title: "Untitled",
    extra: "preserved"
}
```

If `extra` appears, that is correct.

---

## **7.4 Debug Defaults**

```js
props: {
    size: { default: 24 }
}
```

These are different:

```js
Comp.mount(target, {});                  // size becomes 24
Comp.mount(target, { size: undefined }); // size becomes undefined
```

The runtime checks whether the key exists, not whether its value is useful.

---

# **8. Debugging Setup and Template**

## **8.1 Verify `setup()` Runs Before `template()`**

```js
const OrderCheck = createComponent({
    name: "OrderCheck",

    setup(ctx) {
        ctx.state.ready = true;
        console.log("setup ready:", ctx.state.ready);
        return {};
    },

    template(ctx) {
        console.log("template ready:", ctx.state.ready);
        return document.createElement("div");
    }
});
```

Expected:

```text
setup ready: true
template ready: true
```

---

## **8.2 Detect Setup Failures**

```js
const WithSetupError = createComponent({
    name: "WithSetupError",

    setup(ctx) {
        ctx.onError((err) => {
            console.error("caught locally:", err);
        });

        throw new Error("setup failed");
    },

    template() {
        return document.createElement("div");
    }
});
```

Important nuance:

`ctx.onError(...)` must be registered before the failure occurs.

If `setup()` throws before registering an error handler, the error still reaches plugin `onError` and `console.error(...)`, but not a local handler that was never registered.

---

## **8.3 Detect Template Output Problems**

Use this pattern when a template may return unexpected output:

```js
const OutputCheck = createComponent({
    name: "OutputCheck",

    template(ctx) {
        const out = buildMaybeNode();

        console.log("template output:", {
            value: out,
            type: typeof out,
            nodeType: out && out.nodeType
        });

        return out;
    }
});
```

Remember the normalization rules:

| Output               | Result                    |
| -------------------- | ------------------------- |
| `null` / `undefined` | empty `DocumentFragment`  |
| `string`             | `Text` node               |
| `Node`               | used as-is                |
| `Promise`            | resolved, then normalized |

---

# **9. Debugging Hydration**

Hydration bugs usually come from mixing two mental models:

* normal mount: create DOM and insert it
* hydrate: preserve DOM and attach behavior

---

## **9.1 Minimal Hydration Probe**

```js
const HydrationProbe = createComponent({
    name: "HydrationProbe",

    setup(ctx) {
        ctx.onMount(() => {
            console.log("hydrated el:", ctx.el);
            console.log("existing button:", ctx.el.querySelector("button"));
        });

        ctx.onError((err) => {
            console.error("hydration error:", err);
        });

        return {};
    },

    template() {
        return document.createDocumentFragment();
    }
});

HydrationProbe.mount(
    document.getElementById("server-root"),
    {},
    {},
    { hydrate: true }
);
```

If `existing button` is `null`, check the server HTML and the mount target.

---

## **9.2 Hydration State Probe**

```js
const StateProbe = createComponent({
    name: "StateProbe",

    setup(ctx) {
        console.log("state before setup merge:", ctx.state);

        return {
            state: {
                clientReady: true
            }
        };
    },

    template(ctx) {
        console.log("state in template:", ctx.state);
        return document.createDocumentFragment();
    }
});

StateProbe.mount(target, {}, {}, {
    hydrate: true,
    ssr: {
        state: { fromServer: true }
    },
    initialState: {
        fromClient: true
    }
});
```

Expected precedence:

```js
ctx.state.fromServer === true
ctx.state.fromClient === undefined
ctx.state.clientReady === true
```

because `ssr.state` wins over `initialState`.

---

# **10. Debugging Directive Binding**

`createComponent.js` delegates directive binding to `compileAll(...)`.

That means directive debugging should answer three questions:

1. Did the DOM contain the directive attribute before compile?
2. Did `compileAll()` run on the expected root?
3. Did the directive expression resolve against `ctx`?

---

## **10.1 Check Directive Context Names**

```js
const DirectiveDebug = createComponent({
    name: "DirectiveDebug",

    setup(ctx) {
        const value = ctx.signal("Ada");

        ctx.name = value;

        return {
            state: { value },
            methods: {
                reset() {
                    value.set("Ada");
                }
            }
        };
    },

    template() {
        const root = document.createElement("div");

        const input = document.createElement("input");
        input.setAttribute("x-model", "name");

        const button = document.createElement("button");
        button.setAttribute("r-on:click", "reset");
        button.textContent = "Reset";

        root.appendChild(input);
        root.appendChild(button);

        return root;
    }
});
```

Debug rule:

* `r-on:click="reset"` can resolve because setup methods are flattened onto `ctx`
* `x-model="name"` is safest when `ctx.name` directly references the signal

---

## **10.2 Confirm Compile Timing**

```js
ctx.onMount(() => {
    console.log("directives should now be compiled");
});
```

Directive compilation happens before `onMount()` callbacks fire in the component mount flow. So by the time `onMount()` runs, directive-bound handlers should already be installed. 

---

# **11. Debugging Scoped Styles**

## **11.1 Check Root Shape**

Scoped styles mount only when the resolved root is an element.

Good:

```js
template() {
    const el = document.createElement("section");
    el.className = "card";
    return el;
}
```

Risky for scoped style:

```js
template() {
    const frag = document.createDocumentFragment();
    frag.appendChild(document.createElement("section"));
    return frag;
}
```

If style is not applying, first check:

```js
ctx.onMount(() => {
    console.log("ctx.el:", ctx.el);
    console.log("inst.el:", inst.el);
});
```

---

## **11.2 Check CSS Source**

```js
const Styled = createComponent({
    name: "Styled",

    style: () => {
        const css = `.box { font-weight: 700; }`;
        console.log("style css:", css);
        return css;
    },

    template() {
        const el = document.createElement("div");
        el.className = "box";
        el.textContent = "Styled";
        return el;
    }
});
```

> **Best practice**
> Use static CSS strings or deterministic style functions. Avoid random or per-instance CSS generation for components with multiple live instances.

---

# **12. Debugging Cleanup**

Cleanup bugs usually look like “something still happens after unmount.”

Use this checklist.

---

## **12.1 Effect Cleanup**

Bad:

```js
ctx.effect(() => {
    console.log(ctx.props.title);
});
```

Good:

```js
const stop = ctx.effect(() => {
    console.log(ctx.props.title);
});

ctx.onUnmount(stop);
```

---

## **12.2 Event Listener Cleanup**

Bad:

```js
button.addEventListener("click", onClick);
```

Good:

```js
button.addEventListener("click", onClick);

ctx.onUnmount(() => {
    button.removeEventListener("click", onClick);
});
```

---

## **12.3 Timer Cleanup**

```js
const timer = setInterval(() => {
    console.log("tick");
}, 1000);

ctx.onUnmount(() => {
    clearInterval(timer);
});
```

---

## **12.4 Observer Cleanup**

```js
const observer = new ResizeObserver(() => {
    console.log("size changed");
});

ctx.onMount(() => {
    observer.observe(ctx.el);
});

ctx.onUnmount(() => {
    observer.disconnect();
});
```

---

# **13. Inspecting Internal State Safely**

The module does not expose every internal variable.

It does expose enough for most debugging.

## **13.1 Public State Snapshot**

```js
function snapshot(inst) {
    return {
        uid: inst.uid,
        name: inst.name,
        mounted: inst.ctx.isMounted(),
        el: inst.el,
        ctxEl: inst.ctx.el,
        props: inst.ctx.props,
        state: inst.ctx.state,
        methods: Object.keys(inst.ctx.methods || {}),
        slots: Object.keys(inst.ctx.slots || {})
    };
}

console.log(snapshot(inst));
```

---

## **13.2 What You Can Inspect**

| Surface                   | Inspectable? | How                                                |
| ------------------------- | ------------ | -------------------------------------------------- |
| instance id               | Yes          | `inst.uid`                                         |
| component name            | Yes          | `inst.name` / `inst.ctx.name`                      |
| mounted status            | Yes          | `inst.ctx.isMounted()`                             |
| current props             | Yes          | `inst.ctx.props`                                   |
| state bag                 | Yes          | `inst.ctx.state`                                   |
| method names              | Yes          | `Object.keys(inst.ctx.methods)`                    |
| slot names                | Yes          | `Object.keys(inst.ctx.slots)`                      |
| resolved root             | Yes          | `inst.el` / `inst.ctx.el`                          |
| provide bag               | Not public   | Internal `__bag` exists, but avoid depending on it |
| directive unbind function | Not public   | Stored internally as `unbindAll`                   |
| style scope handle        | Not public   | Stored in factory closure                          |

> **Warning**
> `ctx.__bag` is defined internally for parent-child propagation. It is not part of the clean public authoring surface. Prefer `provide()` and `inject()`.

---

# **14. Common Mistakes and Fixes**

## **14.1 Mistake: Debugging too early**

```js
const inst = Comp.mount(target);
console.log(inst.ctx.el.querySelector("button"));
```

### **Fix**

```js
const inst = Comp.mount(target);

inst.ctx.onMount(() => {
    console.log(inst.ctx.el.querySelector("button"));
});
```

---

## **14.2 Mistake: Expecting string templates to become HTML**

```js
template() {
    return "<button>Click</button>";
}
```

### **Fix**

```js
template() {
    const button = document.createElement("button");
    button.textContent = "Click";
    return button;
}
```

---

## **14.3 Mistake: Expecting direct callable preview to run setup**

```js
const node = Comp.__call__();
```

### **Fix**

```js
const inst = Comp.mount(target);
```

Use `mount()` for real component behavior.

---

## **14.4 Mistake: Losing defaults on update**

```js
inst.update({ title: "Only title" });
```

If your previous props included other keys, they are replaced by the newly resolved object.

### **Fix**

Pass the full intended props state:

```js
inst.update({
    title: "Only title",
    size: "md",
    active: true
});
```

---

## **14.5 Mistake: Forgetting that `unmount()` is idempotent**

If you call `unmount()` before the component reaches mounted state, it may return early because `isMounted()` is still `false`.

### **Fix**

When testing teardown, wait until mount has completed:

```js
ctx.onMount(() => {
    inst.unmount();
});
```

---

# **15. Debugging Checklist**

Use this when a component behaves strangely.

## **15.1 Factory Checklist**

| Question                                        | Expected   |
| ----------------------------------------------- | ---------- |
| Is `definition` an object?                      | Yes        |
| Is `template` a function?                       | Yes        |
| Is `name` explicit?                             | Prefer yes |
| Are stale JSDoc assumptions avoided?            | Yes        |
| Are legacy components returning nodes directly? | Yes        |

---

## **15.2 Mount Checklist**

| Question                            | Expected         |
| ----------------------------------- | ---------------- |
| Is a DOM available?                 | Yes              |
| Is `target` an element or fragment? | Yes              |
| Are DOM reads inside `onMount()`?   | Yes              |
| Is hydration intentional?           | Yes/no, explicit |
| Is `childrenOnly` intentional?      | Yes/no, explicit |

---

## **15.3 Reactivity Checklist**

| Question                                                                | Expected |
| ----------------------------------------------------------------------- | -------- |
| Does visible output read `ctx.props` inside an effect/directive?        | Yes      |
| Are local signals stored in `ctx.state` or direct ctx fields?           | Yes      |
| Are effect disposers saved?                                             | Yes      |
| Are prop updates tested with `console.log(ctx.props)` inside an effect? | Yes      |

---

## **15.4 Cleanup Checklist**

| Question                                            | Expected |
| --------------------------------------------------- | -------- |
| Manual event listeners removed?                     | Yes      |
| Effects stopped?                                    | Yes      |
| Timers cleared?                                     | Yes      |
| Observers disconnected?                             | Yes      |
| `inst.unmount()` called before discarding instance? | Yes      |
| DOM removal handled separately if needed?           | Yes      |

---

# **16. Summary**

Debugging `createComponent.js` is easiest when you respect the lifecycle.

The most important debugging truths are:

* factory creation validates the definition immediately
* `mount()` returns before the deferred attach/compile wave finishes
* `setup(ctx)` runs before `template(ctx)`
* returned strings become text nodes
* `update()` changes signal-backed props, not the template
* directives bind after DOM attach through `compileAll()`
* hydration preserves existing DOM and attaches behavior
* scoped styles require a suitable element root
* `unmount()` cleans up behavior, not markup
* manual effects, listeners, timers, and observers need explicit teardown
* local error handling starts with `ctx.onError(...)`

When something fails, locate the phase first.

Then inspect the correct surface:

```text
definition → factory → instance → ctx → DOM → directives → cleanup
```

That sequence turns most component bugs into straightforward, fixable mistakes.

---

**Reply: “Begin Chapter 10” to continue.**
