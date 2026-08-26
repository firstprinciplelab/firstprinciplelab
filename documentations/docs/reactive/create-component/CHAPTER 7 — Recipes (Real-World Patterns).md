# **RawNode Reactive — `createComponent.js` Documentation**

`Module:` `resources/assets/js/reactive/component/createComponent.js`

## **CHAPTER 7 — Recipes (Real-World Patterns)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter turns the raw API into production-ready usage patterns.

The recipes here are intentionally limited to behavior that `createComponent.js` itself can guarantee: one-time template materialization, setup-before-template, reactive prop/state flow, slot projection, hydration, runtime style scoping, directive rebinding, cleanup-oriented unmounting, and legacy migration. Router-aware navigation and prefetch flows exist elsewhere in the RawNode Reactive stack, but `createComponent.js` itself calls `compileAll(root, ctx)` without supplying a router instance, so this chapter stays inside patterns the module can own directly.   

---

# **2. Recipe Map**

| Recipe                                | Solves                                              | Main APIs                                         |
| ------------------------------------- | --------------------------------------------------- | ------------------------------------------------- |
| 1. Live props without rerender        | Keep existing DOM in sync with prop updates         | `ctx.props`, `ctx.effect`, `instance.update()`    |
| 2. Local state + methods              | Build interactive components without rerender loops | `setup(ctx)`, `ctx.signal`, `ctx.methods`         |
| 3. Named + default slots              | Project caller-owned DOM into component structure   | `<slot>`, `mount(..., children)`                  |
| 4. Provide/inject with a live signal  | Share reactive state across instances               | `ctx.provide`, `ctx.inject`, `parentCtx`          |
| 5. Preserve the host wrapper          | Replace only inner content, not the host element    | `childrenOnly: true`                              |
| 6. Scoped runtime CSS                 | Ship local styles without a build step              | `style`, `styleScope(...)`                        |
| 7. Hydrate server HTML in place       | Attach behavior to existing DOM                     | `hydrate: true`, `initialState`, `onMount`        |
| 8. Directive-friendly DOM             | Use `r-on:*` and `x-model` inside returned DOM      | `compileAll(...)`, method flattening              |
| 9. Async template + post-mount timing | Resolve DOM lazily without blocking the caller      | async `template()`, `ctx.onMount`, `ctx.schedule` |
| 10. Error fallback pattern            | Turn runtime failures into visible component state  | `ctx.onError`, lifecycle hooks                    |
| 11. Legacy migration                  | Keep older components running while moving forward  | `component(...)`, `.mount`, modern `setup`        |

---

# **3. Recipe 1 — Live Props Without Rerender**

### **Scenario**

You want a component instance to react to `instance.update(...)`, but you do **not** want a whole rerender pipeline.

### **Code**

```js
import { createComponent } from "/resources/assets/js/reactive/component/createComponent.js";

const host = document.createElement("div");
document.body.appendChild(host);

const Greeting = createComponent({
    name: "Greeting",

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

const inst = Greeting.mount(host, { name: "Ada" });

setTimeout(() => {
    inst.update({ name: "Grace" });
}, 1000);
```

### **Why this works**

`createComponent.js` is designed for **mount once, then stay live**. The DOM node is created one time, and the effect keeps reading `ctx.props.name`, which is backed by the instance’s internal props signal. That means `instance.update(...)` can change the visible output without rerunning `template(ctx)` as a whole. 

### **Gotchas + Best Practices**

* Do not write prop values directly into the DOM once and expect later `update()` calls to repaint the view.
* Keep the effect disposer and stop it during `onUnmount()`.
* Treat `update()` as **“replace the resolved props object”**, not **“rerender the component.”**

---

# **4. Recipe 2 — Local State + Methods Counter**

### **Scenario**

You want internal state, instance-local methods, and explicit teardown without introducing a rerender loop.

### **Code**

```js
import { createComponent } from "/resources/assets/js/reactive/component/createComponent.js";

const host = document.createElement("div");
document.body.appendChild(host);

const Counter = createComponent({
    name: "Counter",

    props: {
        start: { default: 0 }
    },

    setup(ctx) {
        const count = ctx.signal(ctx.props.start);

        return {
            state: { count },
            methods: {
                inc() {
                    count.set((v) => v + 1);
                },
                dec() {
                    count.set((v) => v - 1);
                }
            }
        };
    },

    template(ctx) {
        const wrap = document.createElement("div");
        const value = document.createElement("strong");
        const inc = document.createElement("button");
        const dec = document.createElement("button");

        dec.textContent = "-";
        inc.textContent = "+";

        wrap.appendChild(value);
        wrap.appendChild(document.createTextNode(" "));
        wrap.appendChild(dec);
        wrap.appendChild(document.createTextNode(" "));
        wrap.appendChild(inc);

        const stop = ctx.effect(() => {
            value.textContent = `Count: ${ctx.state.count()}`;
        });

        const onInc = () => ctx.methods.inc();
        const onDec = () => ctx.methods.dec();

        inc.addEventListener("click", onInc);
        dec.addEventListener("click", onDec);

        ctx.onUnmount(() => {
            stop();
            inc.removeEventListener("click", onInc);
            dec.removeEventListener("click", onDec);
        });

        return wrap;
    }
});

Counter.mount(host, { start: 3 });
```

### **Why this works**

`setup(ctx)` runs before `template(ctx)`, so the template can safely read `ctx.state` and `ctx.methods` on first render. The runtime also flattens returned methods onto `ctx` when a key is free, which is why these methods can later participate in directive bindings too. 

### **Gotchas + Best Practices**

* Use `setup(ctx)` for state and methods; use `template(ctx)` for DOM.
* Use `ctx.onUnmount(...)` for component teardown.
* Do not treat `setup().onCleanup` as your primary component teardown hook.

---

# **5. Recipe 3 — Named + Default Slots**

### **Scenario**

You want a component to define structure while letting callers supply their own DOM for specific insertion points.

### **Code**

```js
import { createComponent } from "/resources/assets/js/reactive/component/createComponent.js";

const host = document.createElement("div");
document.body.appendChild(host);

const Panel = createComponent({
    name: "Panel",

    template() {
        const root = document.createElement("section");

        const header = document.createElement("header");
        const headerSlot = document.createElement("slot");
        headerSlot.setAttribute("name", "header");

        const body = document.createElement("main");
        const defaultSlot = document.createElement("slot");

        header.appendChild(headerSlot);
        body.appendChild(defaultSlot);

        root.appendChild(header);
        root.appendChild(body);

        return root;
    }
});

Panel.mount(
    host,
    {},
    {
        header: () => {
            const h1 = document.createElement("h1");
            h1.textContent = "Account";
            return [h1];
        },
        default: () => {
            const p = document.createElement("p");
            p.textContent = "Welcome back.";
            return [p];
        }
    }
);
```

### **Why this works**

The component runtime normalizes incoming slot content into callable producers, then performs a one-time structural replacement of `<slot>` elements before directive binding begins. That means projected nodes become part of the real subtree before later lifecycle and directive work runs.  

### **Gotchas + Best Practices**

* Return **fresh nodes** from slot functions; inserted nodes are moved, not cloned.
* Slot projection here is structural, not a reactive slot diffing engine.
* Use `"default"` for unnamed slot content.

---

# **6. Recipe 4 — Provide/Inject With a Live Signal**

### **Scenario**

You want one component to expose shared state to another component without introducing a global store.

### **Code**

```js
import { createComponent } from "/resources/assets/js/reactive/component/createComponent.js";

const parentHost = document.createElement("div");
const childHost = document.createElement("div");

document.body.appendChild(parentHost);
document.body.appendChild(childHost);

const ThemeProvider = createComponent({
    name: "ThemeProvider",

    setup(ctx) {
        const theme = ctx.signal("dark");

        ctx.onMount(() => {
            setTimeout(() => theme.set("light"), 1000);
        });

        return {
            provide: { theme },
            state: { theme }
        };
    },

    template() {
        const el = document.createElement("div");
        el.textContent = "Provider mounted";
        return el;
    }
});

const ThemeConsumer = createComponent({
    name: "ThemeConsumer",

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

const parentInst = ThemeProvider.mount(parentHost);
ThemeConsumer.mount(childHost, {}, {}, { parentCtx: parentInst.ctx });
```

### **Why this works**

A child instance can inherit the parent’s provide/inject bag by receiving `parentCtx`. The most robust way to make injected values reactive is to provide the **signal itself**, not just its current value, so descendants can subscribe to the same source instead of a one-time snapshot. 

### **Gotchas + Best Practices**

* Pass `parentCtx: parentInst.ctx` explicitly; inheritance is per mount, not global.
* Provide signals for live values; provide plain objects for configuration-like values.
* Keep injection keys stable and simple.

---

# **7. Recipe 5 — Preserve the Host Wrapper With `childrenOnly`**

### **Scenario**

You are mounting into markup owned by something else—a CMS wrapper, a Blade container, or a host element with important attributes—and you want to replace only the inside.

### **Code**

```js
import { createComponent } from "/resources/assets/js/reactive/component/createComponent.js";

const host = document.createElement("div");
host.id = "card-host";
host.setAttribute("data-owned-by", "server");
host.className = "card-shell";
document.body.appendChild(host);

const CardBody = createComponent({
    name: "CardBody",

    template() {
        const frag = document.createDocumentFragment();

        const title = document.createElement("h2");
        title.textContent = "Profile";

        const body = document.createElement("p");
        body.textContent = "Only the children of the host are replaced.";

        frag.appendChild(title);
        frag.appendChild(body);
        return frag;
    }
});

CardBody.mount(host, {}, {}, { childrenOnly: true });
```

### **Why this works**

When `childrenOnly` is enabled and the target is an element, the component uses the Live DOM adapter’s morph path in a “children only” mode, preserving the target element itself while updating its inner subtree. That is a very good fit for progressively enhanced host containers.  

### **Gotchas + Best Practices**

* Use this when the **host element identity matters**.
* `unmount()` still does not remove the DOM for you.
* This mode is meaningful only when the mount target is an actual element.

---

# **8. Recipe 6 — Scoped Runtime CSS for a Single-Root Widget**

### **Scenario**

You want a component to ship its own local styles without a build step.

### **Code**

```js
import { createComponent } from "/resources/assets/js/reactive/component/createComponent.js";

const host = document.createElement("div");
document.body.appendChild(host);

const Badge = createComponent({
    name: "Badge",

    style: `
        .badge {
            display: inline-block;
            padding: 2px 8px;
            border-radius: 999px;
            border: 1px solid currentColor;
            font-size: 12px;
            font-weight: 600;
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

Badge.mount(host, { label: "Scoped" });
```

### **Why this works**

If `definition.style` exists and the resolved instance root is an `Element`, `createComponent.js` creates a runtime style scope in `attr` mode and mounts it lazily on that root. The lower-level style scope runtime mounts and unmounts non-blockingly, keeps a stable scope id, and can clean up its sheet when references drop back to zero.   

### **Gotchas + Best Practices**

* Keep scoped CSS **static or deterministic** per component factory.
* Prefer an element root; fragment roots do not automatically receive scoped style mounting.
* This module always uses `attr` mode here, even though the lower-level style scope system supports more modes. 

---

# **9. Recipe 7 — Hydrate Existing Server HTML In Place**

### **Scenario**

The server already rendered the DOM, and now the client should attach behavior without clobbering that markup.

### **Code**

```js
import { createComponent } from "/resources/assets/js/reactive/component/createComponent.js";

const host = document.createElement("div");
host.innerHTML = `
    <button data-toggle>Open</button>
    <p data-status>Collapsed</p>
`;
document.body.appendChild(host);

const HydratedToggle = createComponent({
    name: "HydratedToggle",

    setup(ctx) {
        const open = ctx.signal(!!ctx.state.open);
        let stop = () => {};
        let button = null;
        let status = null;

        const onClick = () => {
            open.set((v) => !v);
        };

        ctx.onMount(() => {
            button = ctx.el.querySelector("[data-toggle]");
            status = ctx.el.querySelector("[data-status]");

            if (button) button.addEventListener("click", onClick);

            stop = ctx.effect(() => {
                if (button) button.textContent = open() ? "Close" : "Open";
                if (status) status.textContent = open() ? "Expanded" : "Collapsed";
            });
        });

        ctx.onUnmount(() => {
            stop();
            if (button) button.removeEventListener("click", onClick);
        });

        return {
            state: { open }
        };
    },

    template() {
        // Keep existing server DOM.
        return document.createDocumentFragment();
    }
});

HydratedToggle.mount(
    host,
    {},
    {},
    {
        hydrate: true,
        initialState: { open: false }
    }
);
```

### **Why this works**

With `hydrate: true`, the component takes the hydration path instead of the normal child replacement path. The Live DOM adapter’s hydrate flow is attach-oriented, and `createComponent.js` still follows it by rebinding directives and then firing the mounted lifecycle after hydration completes.  

### **Gotchas + Best Practices**

* Query existing DOM in `onMount()`, not in `setup()`.
* Seed client state with `initialState` or `ssr.state` when hydration depends on server-known values.
* For hydration-first components, an empty fragment is often the cleanest template.

---

# **10. Recipe 8 — Directive-Friendly DOM With `r-on:*` and `x-model`**

### **Scenario**

You want the component to return plain DOM, but let the directive layer wire event handlers and two-way input binding after mount.

### **Code**

```js
import { createComponent } from "/resources/assets/js/reactive/component/createComponent.js";

const host = document.createElement("div");
document.body.appendChild(host);

const NameEditor = createComponent({
    name: "NameEditor",

    setup(ctx) {
        const name = ctx.signal("Ada");

        // Important for x-model in this stack:
        // the signal must be reachable directly on ctx by its attribute name.
        ctx.name = name;

        return {
            state: { name },
            methods: {
                reset() {
                    name.set("Ada");
                }
            }
        };
    },

    template(ctx) {
        const wrap = document.createElement("div");
        const input = document.createElement("input");
        const button = document.createElement("button");
        const preview = document.createElement("p");

        input.setAttribute("x-model", "name");
        button.setAttribute("r-on:click", "reset");
        button.textContent = "Reset";

        wrap.appendChild(input);
        wrap.appendChild(document.createTextNode(" "));
        wrap.appendChild(button);
        wrap.appendChild(preview);

        const stop = ctx.effect(() => {
            preview.textContent = `Preview: ${ctx.state.name()}`;
        });

        ctx.onUnmount(stop);
        return wrap;
    }
});

NameEditor.mount(host);
```

### **Why this works**

The component runtime flattens returned methods onto `ctx`, which makes method-name directives such as `r-on:click="reset"` work cleanly. After the DOM is attached, `createComponent.js` calls `compileAll(...)`, which then scans and binds directive behavior. In the simpler scanner path shown in the directive layer, `x-model="name"` looks up `ctx.name` directly, so exposing the signal on `ctx` is the correct integration pattern.    

### **Gotchas + Best Practices**

* For `x-model`, expose the signal directly as `ctx.name`, not only as `ctx.state.name`.
* For `r-on:*`, returning the method from `setup()` is usually enough because the runtime flattens methods onto `ctx`.
* Directive binding happens **after** attach, not during `template(ctx)` itself.

---

# **11. Recipe 9 — Async Template + Post-Mount Timing**

### **Scenario**

Your initial DOM arrives asynchronously, and you need work that runs only after the subtree is truly attached.

### **Code**

```js
import { createComponent } from "/resources/assets/js/reactive/component/createComponent.js";

const host = document.createElement("div");
document.body.appendChild(host);

const AsyncCard = createComponent({
    name: "AsyncCard",

    setup(ctx) {
        ctx.onMount(() => {
            ctx.schedule.postMeasure(() => {
                if (ctx.el && ctx.el.getBoundingClientRect) {
                    console.log("Measured after paint:", ctx.el.getBoundingClientRect());
                }
            });
        });

        return {};
    },

    async template() {
        await new Promise((resolve) => setTimeout(resolve, 100));

        const el = document.createElement("article");
        el.textContent = "Loaded asynchronously";
        return el;
    }
});

const inst = AsyncCard.mount(host);
console.log("Immediately after mount():", inst.ctx.isMounted());
```

### **Why this works**

A template may return a `Promise`, and the runtime resolves it before normalizing and attaching the result. The attach phase itself is also deferred, so `mount()` returns the instance immediately while `isMounted()` is still `false`; the mounted lifecycle runs only after attach and directive compilation finish.  

### **Gotchas + Best Practices**

* Do not assume the DOM is fully attached on the same stack frame as `mount()`.
* Use `ctx.onMount(...)` for post-attach work.
* Use `ctx.schedule.postMeasure(...)` for layout/paint-sensitive reads.

---

# **12. Recipe 10 — Local Error Handling + Visible Fallback State**

### **Scenario**

A component performs risky startup work, and you want failures to become visible UI state instead of silent console noise.

### **Code**

```js
import { createComponent } from "/resources/assets/js/reactive/component/createComponent.js";

const host = document.createElement("div");
document.body.appendChild(host);

const SafeProbe = createComponent({
    name: "SafeProbe",

    setup(ctx) {
        const failed = ctx.signal(false);
        const message = ctx.signal("");

        ctx.onError((err) => {
            failed.set(true);
            message.set(err && err.message ? err.message : String(err));
        });

        ctx.onMount(() => {
            throw new Error("Probe failed during mount");
        });

        return {
            state: { failed, message }
        };
    },

    template(ctx) {
        const el = document.createElement("p");

        const stop = ctx.effect(() => {
            el.textContent = ctx.state.failed()
                ? `Fallback: ${ctx.state.message()}`
                : "Starting probe…";
        });

        ctx.onUnmount(stop);
        return el;
    }
});

SafeProbe.mount(host);
```

### **Why this works**

`createComponent.js` keeps a local `onError` list per instance and routes runtime failures through `bubbleError(...)`. That error path runs local handlers first, then plugin-level `onError`, then logs to the console. Because the fallback UI is driven by signals, the component can switch into an error state without rerendering the whole template. 

### **Gotchas + Best Practices**

* This pattern is best for errors that flow through the component runtime: setup, async template resolution, attach/hydrate, and lifecycle callbacks.
* Manual event listeners you add yourself should still use their own `try/catch` when needed.
* Keep fallback UI reactive so the component can recover or retry later.

---

# **13. Recipe 11 — Legacy Migration Without a Rewrite**

### **Scenario**

You already have older `(props, ctx) => view` components and want to keep them working while adopting the newer mount pipeline.

### **Code**

```js
import { component } from "/resources/assets/js/reactive/component/createComponent.js";

const host = document.createElement("div");
document.body.appendChild(host);

const LegacyCounter = component(
    "LegacyCounter",
    (props, ctx) => {
        const wrap = document.createElement("div");
        const value = document.createElement("span");
        const button = document.createElement("button");

        button.textContent = "+";
        wrap.appendChild(value);
        wrap.appendChild(document.createTextNode(" "));
        wrap.appendChild(button);

        const stop = ctx.effect(() => {
            value.textContent = `Count: ${ctx.state.count()}`;
        });

        const onClick = () => ctx.methods.inc();
        button.addEventListener("click", onClick);

        ctx.onUnmount(() => {
            stop();
            button.removeEventListener("click", onClick);
        });

        return wrap;
    },
    {
        props: {
            start: { default: 0 }
        },

        setup(ctx) {
            const count = ctx.signal(ctx.props.start);

            return {
                state: { count },
                methods: {
                    inc() {
                        count.set((v) => v + 1);
                    }
                }
            };
        }
    }
);

LegacyCounter.mount(host, { start: 2 });
```

### **Why this works**

The legacy `component(...)` shim adapts the older call shape into a modern definition object, then delegates to `createComponent(...)`. That means mounted legacy components still benefit from the newer setup-before-template flow, prop resolution, scoped style forwarding, and the same instance lifecycle surface. 

### **Gotchas + Best Practices**

* Prefer `.mount(...)` for real behavior.
* Calling the returned legacy factory directly is still a **preview-style path**, not a full mount lifecycle.
* This is the best migration pattern when you want incremental modernization, not a big-bang rewrite.

---

# **14. Summary**

The strongest recipes in `createComponent.js` all follow the same core rule:

## **build the DOM once, then keep it alive through fine-grained state, directives, and lifecycle hooks**

That is why the most natural patterns are:

* prop-driven effects instead of rerenders
* setup-created signals instead of re-entering template logic
* slot projection as structural insertion
* provided signals instead of copied values
* hydration as behavior attachment
* scoped CSS as runtime decoration
* directives as a post-attach enhancement step
* cleanup as explicit lifecycle code

Use these recipes as your default playbook, and the module stays small, predictable, and powerful.

---

**Reply: “Begin Chapter 8” to continue.**
