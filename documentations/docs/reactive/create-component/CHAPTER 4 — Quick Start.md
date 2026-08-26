# **RawNode Reactive — `createComponent.js` Documentation**

`Module:` `resources/assets/js/reactive/component/createComponent.js`

## **CHAPTER 4 — Quick Start**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter gets you from **zero** to a **working mounted component** as quickly as possible, without hiding how the runtime actually behaves.

By the end of this chapter, you will know how to:

* import the module with **no build step**
* define a component with `createComponent(...)`
* mount it into the DOM
* pass props correctly
* use `setup(ctx)` for local reactive state
* project slot content
* hydrate existing server-rendered HTML
* avoid the most common first-day mistakes

This chapter is intentionally practical.

Everything below is designed to be **copy/paste-ready** and aligned with the real runtime model in `createComponent.js`.

---

# **2. What You Need Before You Start**

`createComponent.js` is **build-free**, but `mount()` is still a **DOM operation**.

So the minimum setup is:

* a browser that supports ES modules
* a real DOM element to mount into
* the RawNode Reactive files being served from their project path
* a `type="module"` script

---

## **2.1 Minimal HTML Shell**

Start with a page like this:

```html
<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8" />
    <title>RawNode Reactive — createComponent Quick Start</title>
</head>
<body>
    <div id="app"></div>

    <script type="module">
        import { createComponent } from "/resources/assets/js/reactive/component/createComponent.js";

        console.log("createComponent loaded:", typeof createComponent === "function");
    </script>
</body>
</html>
```

> **Note**
> The import path above matches the module path used in this documentation.
> If your app serves assets from a different public root, adjust the leading path accordingly.

---

## **2.2 The 4 Things You Will Use Most Often**

| Thing                                                | What it does                                                   |
| ---------------------------------------------------- | -------------------------------------------------------------- |
| `createComponent(definition)`                        | Creates a mountable component factory                          |
| `factory.mount(target, props?, children?, runtime?)` | Mounts a fresh instance into a DOM target                      |
| `instance.update(nextProps?)`                        | Replaces the resolved props object for that instance           |
| `instance.unmount()`                                 | Cleans up bindings, hooks, and scoped styles for that instance |

---

## **2.3 One Important Rule Before You Begin**

This file is **not** a rerender-on-update system.

That means:

* `template(ctx)` runs once per mount
* later changes should be driven by:

  * signals
  * effects
  * directives
  * event handlers
  * DOM code that reads `ctx.props` reactively

That rule affects almost every quick-start example below.

---

# **3. Your First Working Component**

This is the smallest useful example.

```html
<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8" />
    <title>First RawNode Component</title>
</head>
<body>
    <div id="app"></div>

    <script type="module">
        import { createComponent } from "/resources/assets/js/reactive/component/createComponent.js";

        const Hello = createComponent({
            name: "Hello",
            template(ctx) {
                const el = document.createElement("p");
                el.textContent = "Hello RawNode Reactive";
                return el;
            }
        });

        Hello.mount(document.getElementById("app"));
    </script>
</body>
</html>
```

---

## **3.1 What This Does**

The code above:

1. imports `createComponent`
2. defines a component named `Hello`
3. returns a real DOM node from `template(ctx)`
4. mounts that node into `#app`

---

## **3.2 Expected Behavior**

After the page loads, the DOM inside `#app` becomes:

```html
<div id="app">
    <p>Hello RawNode Reactive</p>
</div>
```

---

## **3.3 Why This Example Matters**

This first example already shows three core truths about the module:

### **1. Templates can return native DOM nodes**

No compiler is required.

### **2. Mounting happens through a factory**

`createComponent(...)` returns a mountable object.

### **3. The module is build-free**

You can use it directly from a browser module script.

---

## **3.4 Smallest Useful JavaScript-Only Version**

If you already have your HTML page ready, this is the minimal JS:

```js
import { createComponent } from "/resources/assets/js/reactive/component/createComponent.js";

const Hello = createComponent({
    name: "Hello",
    template() {
        return document.createTextNode("Hello RawNode Reactive");
    }
});

Hello.mount(document.getElementById("app"));
```

> **Tip**
> Use `document.createElement(...)` or `document.createTextNode(...)` freely.
> This module is designed to work naturally with browser-native DOM APIs.

---

# **4. Passing Props the Right Way**

Props are available through `ctx.props`.

The important part is this:

**if you want the DOM to react to later prop updates, read `ctx.props` inside an effect or another reactive path.**

---

## **4.1 A Prop-Driven Greeting**

```html
<div id="greeting"></div>

<script type="module">
    import { createComponent } from "/resources/assets/js/reactive/component/createComponent.js";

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

    const inst = Greeting.mount(
        document.getElementById("greeting"),
        { name: "Ada" }
    );

    setTimeout(() => {
        inst.update({ name: "Grace" });
    }, 1500);
</script>
```

---

## **4.2 Expected Behavior**

When the page loads, the user sees:

```text
Hello Ada
```

About 1.5 seconds later, it changes to:

```text
Hello Grace
```

---

## **4.3 Why This Works**

`instance.update(...)` does **not** rerun `template(ctx)`.

Instead, it updates the internal props signal.

Because the effect reads `ctx.props.name`, the existing DOM node updates in place when the props change.

---

## **4.4 The Safe Cleanup Pattern**

Notice this line:

```js
ctx.onUnmount(stop);
```

That is important.

`ctx.effect(...)` gives you a disposer.

For component-authored effects, the production-safe pattern is:

```js
const stop = ctx.effect(() => {
    // reactive work
});

ctx.onUnmount(stop);
```

> **Warning**
> Do not assume component-created effects are automatically tied to `unmount()` for you.
> If you create an effect in your component code, keep its disposer and stop it during unmount.

---

## **4.5 The Wrong Way to Think About Props**

This looks reasonable, but it is not update-safe:

```js
const BrokenGreeting = createComponent({
    name: "BrokenGreeting",
    template(ctx) {
        const el = document.createElement("p");
        el.textContent = `Hello ${ctx.props.name}`;
        return el;
    }
});
```

Why not?

Because the text is written **once** during initial template execution.

If you later call:

```js
inst.update({ name: "Grace" });
```

the DOM will **not** change unless something reactive is reading `ctx.props`.

---

# **5. Adding Local State with `setup(ctx)`**

`setup(ctx)` runs **before** `template(ctx)`.

That makes it the right place to prepare:

* local signals
* methods
* values you want to `provide(...)`
* mount/unmount hooks
* initial state merged with SSR or runtime state

---

## **5.1 A Real Counter Component**

```html
<div id="counter"></div>

<script type="module">
    import { createComponent } from "/resources/assets/js/reactive/component/createComponent.js";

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

            inc.textContent = "+";
            dec.textContent = "-";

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

    Counter.mount(document.getElementById("counter"), { start: 3 });
</script>
```

---

## **5.2 Expected Behavior**

The user initially sees:

```text
Count: 3
```

Clicking `+` increases the count.

Clicking `-` decreases the count.

---

## **5.3 What This Example Teaches**

### **`setup(ctx)` is where local reactive state starts**

The `count` signal is created once for the mounted instance.

### **`template(ctx)` gets access to prepared state**

Because setup runs first, `ctx.state.count` already exists by the time the template runs.

### **Methods can live in `ctx.methods`**

This makes event handlers easy to organize.

### **Manual DOM listeners should be removed on unmount**

That keeps the component predictable and leak-free.

---

## **5.4 A Good Rule of Thumb**

Use this split:

| Put it in…      | When it belongs there                            |
| --------------- | ------------------------------------------------ |
| `props`         | external input from the caller                   |
| `setup(ctx)`    | local state, methods, provides, lifecycle wiring |
| `template(ctx)` | the actual DOM nodes and bindings                |

That mental separation scales well.

---

# **6. Using Slots**

This module supports simple slot projection through real `<slot>` elements in the rendered tree.

Slots are filled **once** before directives are bound.

---

## **6.1 A Layout Component with Named and Default Slots**

```html
<div id="layout"></div>

<script type="module">
    import { createComponent } from "/resources/assets/js/reactive/component/createComponent.js";

    const Layout = createComponent({
        name: "Layout",

        template() {
            const root = document.createElement("section");

            const header = document.createElement("header");
            const headerSlot = document.createElement("slot");
            headerSlot.setAttribute("name", "header");

            const main = document.createElement("main");
            const defaultSlot = document.createElement("slot");

            header.appendChild(headerSlot);
            main.appendChild(defaultSlot);

            root.appendChild(header);
            root.appendChild(main);

            return root;
        }
    });

    Layout.mount(
        document.getElementById("layout"),
        {},
        {
            header: () => {
                const h1 = document.createElement("h1");
                h1.textContent = "Dashboard";
                return [h1];
            },
            default: () => {
                const p = document.createElement("p");
                p.textContent = "Welcome to the dashboard.";
                return [p];
            }
        }
    );
</script>
```

---

## **6.2 Expected Behavior**

The rendered structure becomes conceptually like this:

```html
<section>
    <header>
        <h1>Dashboard</h1>
    </header>
    <main>
        <p>Welcome to the dashboard.</p>
    </main>
</section>
```

---

## **6.3 What This Example Teaches**

### **Slots are passed into `mount(...)`**

The third argument is the children/slots map.

### **Slot values are normalized to functions**

The runtime is happiest when each slot name returns an array of nodes.

### **Projection is structural**

The slot nodes are inserted into the tree before directive compilation.

> **Note**
> Slot projection in this file is a structural insertion step, not a rerendering slot engine.

---

## **6.4 Best Practice for Slot Content**

Return **fresh nodes** from your slot functions.

Good:

```js
default: () => {
    const p = document.createElement("p");
    p.textContent = "Fresh node";
    return [p];
}
```

Less safe:

```js
const reused = document.createElement("p");
reused.textContent = "I get moved around";

default: () => [reused]
```

Because slot insertion moves actual nodes, reusing the same node instance across different mounts can lead to confusing DOM movement.

---

# **7. Hydrating Existing Server-Rendered HTML**

This file supports a hydration-style mount path.

The key idea is:

**keep the DOM that already exists, then attach behavior to it.**

For a quick start, the safest hydration example is to preserve the server HTML and bind behavior after mount.

---

## **7.1 Server HTML**

Imagine the server already rendered this:

```html
<div id="profile-card">
    <button data-toggle>Open</button>
    <p data-status>Collapsed</p>
</div>
```

Now you want to hydrate that existing DOM.

---

## **7.2 Hydration Example**

```html
<script type="module">
    import { createComponent } from "/resources/assets/js/reactive/component/createComponent.js";

    const HydratedProfileCard = createComponent({
        name: "HydratedProfileCard",

        setup(ctx) {
            const open = ctx.signal(false);

            let button = null;
            let status = null;
            let stop = () => {};

            const onClick = () => {
                open.set((v) => !v);
            };

            ctx.onMount(() => {
                button = ctx.el.querySelector("[data-toggle]");
                status = ctx.el.querySelector("[data-status]");

                if (button) {
                    button.addEventListener("click", onClick);
                }

                stop = ctx.effect(() => {
                    if (button) {
                        button.textContent = open() ? "Close" : "Open";
                    }
                    if (status) {
                        status.textContent = open() ? "Expanded" : "Collapsed";
                    }
                });
            });

            ctx.onUnmount(() => {
                stop();
                if (button) {
                    button.removeEventListener("click", onClick);
                }
            });

            return {
                state: { open }
            };
        },

        template() {
            // Keep the existing server-rendered DOM.
            return document.createDocumentFragment();
        }
    });

    HydratedProfileCard.mount(
        document.getElementById("profile-card"),
        {},
        {},
        {
            hydrate: true,
            initialState: { open: false }
        }
    );
</script>
```

---

## **7.3 Expected Behavior**

The existing server markup stays in place.

After hydration:

* clicking the button toggles the local signal
* the button label switches between `Open` and `Close`
* the status text switches between `Collapsed` and `Expanded`

---

## **7.4 Why This Is a Good First Hydration Pattern**

This pattern avoids a common beginner mistake:

trying to rebuild the DOM during hydration when the goal is really to **attach behavior to DOM that already exists**.

It also works nicely with the runtime’s `hydrate: true` path and keeps `ctx.el` centered on the real mount target.

> **Tip**
> For hydration-first components, start simple:
>
> * preserve server HTML
> * query the existing nodes in `onMount()`
> * attach listeners and effects there

---

# **8. Other Valid Entry Points**

`createComponent()` is the primary entry point, but this file exports two more.

---

## **8.1 `createApp()` for App-Root Naming**

If you prefer top-level naming that reads like an app shell, you can use `createApp()`.

```js
import { createApp } from "/resources/assets/js/reactive/component/createComponent.js";

const App = createApp({
    name: "App",
    template() {
        const el = document.createElement("main");
        el.textContent = "Application shell";
        return el;
    }
});

App.mount(document.getElementById("app"));
```

In the current source, `createApp()` follows the same runtime model as `createComponent()`.

---

## **8.2 `component()` for Legacy Compatibility**

If you are migrating older code, the legacy shim still works.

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

LegacyHello.mount(document.getElementById("app"), { name: "Migration path" });
```

> **Note**
> For new code, prefer `createComponent()`.
> Use `component()` when compatibility matters more than adopting the newer definition-object style immediately.

---

# **9. Quick Start Reference**

## **9.1 Small Decision Table**

| You want to…                                   | Start with…                               |
| ---------------------------------------------- | ----------------------------------------- |
| Write new component code                       | `createComponent(...)`                    |
| Name the root factory as an app                | `createApp(...)`                          |
| Keep older `(props, ctx)` component code alive | `component(...)`                          |
| Push new props into an existing instance       | `instance.update(...)`                    |
| Stop a component’s live behavior               | `instance.unmount()`                      |
| Attach to already-rendered DOM                 | `mount(..., ..., ..., { hydrate: true })` |

---

## **9.2 What `mount()` Gives You Back**

```js
const inst = MyComponent.mount(target, props, children, runtime);
```

The returned instance gives you:

| Property / method        | Meaning                                       |
| ------------------------ | --------------------------------------------- |
| `inst.update(nextProps)` | Replaces the resolved props object            |
| `inst.unmount()`         | Cleans up live behavior for the instance      |
| `inst.el`                | The resolved element reference when available |
| `inst.ctx`               | The live component context                    |

This is useful for integration code, tests, widget wrappers, and external controllers.

---

# **10. Common Quick Start Mistakes**

These are the mistakes that cause most early confusion.

---

## **10.1 Mistake: Returning a string and expecting HTML**

```js
const Wrong = createComponent({
    name: "Wrong",
    template() {
        return "<strong>Hello</strong>";
    }
});
```

Actual behavior:

```text
<strong>Hello</strong>
```

Returned strings become **text nodes**, not parsed HTML.

---

## **10.2 Mistake: Expecting `update()` to rerun `template()`**

```js
const Wrong = createComponent({
    name: "Wrong",
    template(ctx) {
        const el = document.createElement("p");
        el.textContent = ctx.props.name;
        return el;
    }
});
```

This will not update automatically after `inst.update(...)`.

### **Use this instead**

```js
const Right = createComponent({
    name: "Right",
    template(ctx) {
        const el = document.createElement("p");
        const stop = ctx.effect(() => {
            el.textContent = ctx.props.name;
        });
        ctx.onUnmount(stop);
        return el;
    }
});
```

---

## **10.3 Mistake: Forgetting to clean up effects**

Bad:

```js
ctx.effect(() => {
    // reactive work
});
```

Better:

```js
const stop = ctx.effect(() => {
    // reactive work
});

ctx.onUnmount(stop);
```

---

## **10.4 Mistake: Forgetting to remove event listeners**

Bad:

```js
button.addEventListener("click", onClick);
```

Better:

```js
button.addEventListener("click", onClick);

ctx.onUnmount(() => {
    button.removeEventListener("click", onClick);
});
```

---

## **10.5 Mistake: Assuming `mount()` means “fully mounted right now”**

The runtime defers the attach wave.

So this assumption is fragile:

```js
const inst = MyComponent.mount(target);
// assume every DOM side effect is already complete here
```

### **Safer pattern**

```js
setup(ctx) {
    ctx.onMount(() => {
        // safe post-mount work
    });

    return {};
}
```

Or, when you need layout measurement after paint:

```js
ctx.onMount(() => {
    ctx.schedule.postMeasure(() => {
        console.log(ctx.el.getBoundingClientRect());
    });
});
```

---

## **10.6 Mistake: Expecting `unmount()` to remove DOM nodes**

`unmount()` stops live behavior and cleanup-managed resources.

It does **not** automatically remove the DOM subtree from the page.

If you need removal, remove the nodes yourself or let a higher-level system manage the host container.

---

## **10.7 Mistake: Using preview/callable behavior as if it were a real mount**

This file exposes preview/callable paths for compatibility and tooling, but they are **not** the same as a real mounted instance.

For real component behavior, use:

```js
factory.mount(target, props, children, runtime);
```

not a preview-only call path.

---

# **11. A Good First-Day Workflow**

If you are just getting started, this is the safest progression:

### **Step 1 — Start with a plain DOM-returning component**

```js
createComponent({
    name: "Simple",
    template() {
        return document.createElement("div");
    }
});
```

### **Step 2 — Add props**

Read them through `ctx.props`.

### **Step 3 — Add local state in `setup(ctx)`**

Use `ctx.signal(...)`.

### **Step 4 — Use `ctx.effect(...)` for reactive DOM changes**

Keep the disposer and stop it during unmount.

### **Step 5 — Add listeners and remove them in `onUnmount()`**

Keep teardown explicit.

### **Step 6 — Add slots or hydration only when the basic mount path is already clear**

That keeps your learning curve smooth.

---

# **12. Summary**

You now have everything needed to start using `createComponent.js` productively.

The most important takeaways are:

* start with `createComponent(...)`
* return real DOM from `template(ctx)`
* use `setup(ctx)` for state and methods
* read `ctx.props` reactively if updates should affect the DOM
* keep effect disposers and listener cleanup explicit
* use `hydrate: true` when behavior should attach to existing DOM
* remember that strings are text, not HTML
* remember that `unmount()` cleans up behavior, not necessarily markup

That is the correct quick-start mindset for this module.

---

**Reply: “Begin Chapter 5” to continue.**
