# **RawNode Reactive — `resources/assets/js/reactive/component/mount.js` Documentation**

## **CHAPTER 12 — FAQ**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter answers the most common questions about `mount.js` in practical, direct terms.

The focus is strictly the `resources/assets/js/reactive/component/mount.js` module:

* what it expects
* what it returns
* how it renders
* how hydration works
* how props/slots/context behave
* what is safe
* what is adapter-dependent
* what should be avoided in production

---

# **2. Frequently Asked Questions**

---

## **FAQ 1 — What exactly does `mount()` do?**

`mount()` takes a valid **ComponentFactory**, resolves a DOM root, creates a component context (`ctx`), runs the factory’s setup function, commits the returned view into the DOM, runs directive compilation, and returns a handle for updates and teardown.

Minimal shape:

```js
const handle = mount(Factory, "#app", {
  props: {},
  slots: {},
});
```

The full pipeline is:

```text
resolve root
→ validate factory
→ create ctx
→ run setup
→ normalize output to Node
→ project slots
→ process scoped styles if enabled
→ hydrate or replace DOM
→ compile directives
→ fire mount hooks
→ return/update through handle
```

---

## **FAQ 2 — What kind of component can I pass to `mount()`?**

You must pass a factory object with:

```js
Factory.__rnr
Factory.__setup
```

`mount.js` validates both.

A minimal compatible factory looks like this:

```js
const Hello = {
  __rnr: {
    name: "Hello",
    options: {},
  },

  __setup(props, ctx) {
    const el = document.createElement("div");
    el.textContent = `Hello ${props.name}`;
    return el;
  },
};
```

If the factory is invalid, `mount()` throws:

```txt
[component.mount] expected a ComponentFactory created by component()
```

> **Note**
> In normal RawNode usage, this factory is usually produced by a component creation helper. `mount.js` itself only cares about the `__rnr` and `__setup` contract.

---

## **FAQ 3 — Can I pass a selector string as the mount target?**

Yes.

```js
mount(App, "#app");
```

Internally, selector strings are resolved with:

```js
document.querySelector(selector)
```

You can also pass an actual DOM element:

```js
const root = document.getElementById("app");
mount(App, root);
```

If the target cannot be resolved to an Element, `mount()` throws:

```txt
[component.mount] invalid mount target
```

---

## **FAQ 4 — Does `mount()` replace the root element itself?**

No.

The root element remains the ownership boundary. `mount()` updates the contents under that root through the Live DOM adapter.

Example:

```html
<div id="app"></div>
```

After mounting, `#app` still exists:

```js
const handle = mount(App, "#app");

console.log(handle.root.id); // "app"
```

---

## **FAQ 5 — What does `mount()` return?**

It returns a **mount handle**:

```js
const handle = mount(App, "#app");
```

The handle includes:

```js
handle.root
handle.context
handle.dispose()
handle.rerender()
handle.setProps(patch)
handle.plugin(plugin)
handle.on(name, fn)
```

Typical use:

```js
const handle = mount(App, "#app", {
  props: { title: "Initial" },
});

await handle.setProps({ title: "Updated" });
await handle.dispose();
```

---

## **FAQ 6 — Is `mount()` synchronous or asynchronous?**

The `mount()` function itself returns a handle synchronously.

However, the actual render pipeline is async internally.

That means this:

```js
const handle = mount(App, "#app");
```

does **not** mean the render has fully completed by the next line.

To run code after commit, use:

```js
mount(App, "#app", {
  onMounted(ctx) {
    console.log("mounted:", ctx.id);
  },
});
```

Or inside setup:

```js
__setup(props, ctx) {
  ctx.onMount(() => {
    console.log("component committed");
  });

  return document.createElement("div");
}
```

---

## **FAQ 7 — Does `onMounted` run once or after every render?**

It runs after every successful render.

This includes:

* initial mount
* `handle.rerender()`
* `handle.setProps(...)`

Example:

```js
mount(App, "#app", {
  onMounted() {
    console.log("called after each render");
  },
});
```

If you need “run once” behavior, guard it manually:

```js
let didRun = false;

mount(App, "#app", {
  onMounted(ctx) {
    if (didRun) return;
    didRun = true;

    console.log("first commit only:", ctx.id);
  },
});
```

---

## **FAQ 8 — How do I update props?**

Use `handle.setProps(patch)`.

```js
const handle = mount(Profile, "#app", {
  props: {
    name: "Ada",
    role: "Engineer",
  },
});

await handle.setProps({
  role: "Architect",
});
```

`setProps()` performs a shallow merge:

```js
ctx.props = Object.assign({}, ctx.props, patch || {});
```

So this:

```js
await handle.setProps({ role: "Architect" });
```

produces:

```js
{
  name: "Ada",
  role: "Architect"
}
```

> **Warning**
> `setProps()` is not a deep merge. Nested objects are replaced, not recursively merged.

---

## **FAQ 9 — What is the difference between `setProps()` and `rerender()`?**

`setProps()` changes `ctx.props` and then re-renders.

```js
await handle.setProps({ name: "Grace" });
```

`rerender()` re-runs setup using the current props.

```js
await handle.rerender();
```

Use `setProps()` when external inputs changed.

Use `rerender()` when:

* the component reads external non-prop data
* you want to force a re-run of setup
* a host integration needs to refresh the component manually

---

## **FAQ 10 — Are renders queued if I call `setProps()` many times quickly?**

No.

`mount.js` has an `inRender` guard. If a render is already running, another render call simply returns.

That means this is not ideal:

```js
handle.setProps({ a: 1 });
handle.setProps({ b: 2 });
handle.setProps({ c: 3 });
```

Prefer batching:

```js
let pending = {};
let scheduled = false;

function setPropsBatched(patch) {
  Object.assign(pending, patch);

  if (scheduled) return;
  scheduled = true;

  queueMicrotask(async () => {
    scheduled = false;

    const next = pending;
    pending = {};

    await handle.setProps(next);
  });
}

setPropsBatched({ a: 1 });
setPropsBatched({ b: 2 });
setPropsBatched({ c: 3 });
```

---

## **FAQ 11 — What can `__setup()` return?**

`__setup()` can return:

* a DOM `Node`
* a `DocumentFragment`
* a string
* a function returning one of those
* a Promise resolving to one of those
* `null` / `undefined`

Examples:

```js
__setup() {
  return document.createElement("div");
}
```

```js
__setup() {
  return "<p>Hello</p>";
}
```

```js
async __setup() {
  await loadSomething();
  return document.createElement("section");
}
```

> **Warning**
> String output is parsed as HTML. Do not return user-controlled strings unless you sanitize them first.

---

## **FAQ 12 — Are strings escaped by default?**

No.

In this specific module, strings returned by `__setup()` are parsed as HTML using a `<template>` element.

This is real HTML insertion:

```js
__setup() {
  return "<strong>Hello</strong>";
}
```

For untrusted text, build a node and use `textContent`:

```js
__setup(props) {
  const p = document.createElement("p");
  p.textContent = props.userProvidedText;
  return p;
}
```

---

## **FAQ 13 — How do slots work?**

Slots are plain functions or values passed through `options.slots`.

`mount.js` finds `<slot>` elements in the rendered output and replaces them with matching slot content.

Component:

```js
const Card = {
  __rnr: { name: "Card" },

  __setup() {
    const el = document.createElement("article");
    el.innerHTML = `
      <header><slot name="header"></slot></header>
      <main><slot></slot></main>
    `;
    return el;
  },
};
```

Mount:

```js
mount(Card, "#app", {
  slots: {
    header: () => {
      const h = document.createElement("h2");
      h.textContent = "Profile";
      return h;
    },

    default: () => {
      const p = document.createElement("p");
      p.textContent = "Main content";
      return p;
    },
  },
});
```

> **Note**
> This is not Shadow DOM slotting. It is literal DOM replacement before commit.

---

## **FAQ 14 — What is the `fallback` slot for?**

The `fallback` slot is used for async setup when the component metadata enables suspense:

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

The fallback appears while the setup Promise is pending.

---

## **FAQ 15 — What happens if async setup fails?**

If `__setup()` returns a Promise and that Promise rejects, `mount.js`:

1. calls `ctx.onError(...)` handlers
2. emits the mount-bus `onError` event
3. renders an empty text node

Example:

```js
const Broken = {
  __rnr: { name: "Broken" },

  async __setup(props, ctx) {
    ctx.onError((err) => {
      console.warn("setup failed:", err);
    });

    throw new Error("Failed to load");
  },
};

mount(Broken, "#app", {
  plugins: [
    {
      onError(err, meta) {
        console.warn("bus error:", meta.phase, err);
      },
    },
  ],
});
```

> **Important**
> The built-in catch path applies to async setup rejection. For uniform behavior, prefer `async __setup()` if setup can fail.

---

## **FAQ 16 — What does `hydrate: true` do?**

`hydrate: true` tells `mount()` to call:

```js
adapter.hydrate(root, ctx, ...)
```

instead of:

```js
adapter.replace(root, node, ...)
```

That means:

* existing DOM is kept
* setup still runs
* directives still compile afterward
* the returned view is not inserted into the DOM

Use hydration for server-rendered islands:

```html
<div id="app">
  <button r-on:click="save">Save</button>
</div>
```

```js
const Island = {
  __rnr: { name: "Island" },

  __setup(props, ctx) {
    ctx.save = () => console.log("saved");
    return null;
  },
};

mount(Island, "#app", {
  hydrate: true,
});
```

---

## **FAQ 17 — Why doesn’t my returned view appear when using `hydrate: true`?**

Because hydration mode does not insert the setup output.

This will not render `<p>Hello</p>` into the root:

```js
mount(App, "#app", {
  hydrate: true,
});
```

```js
__setup() {
  return "<p>Hello</p>";
}
```

Hydration assumes the DOM already exists.

If you want the returned view to appear, use normal mount mode:

```js
mount(App, "#app");
```

---

## **FAQ 18 — Can I veto hydration?**

Yes, with the mount bus event `onBeforeHydrate`.

```js
mount(App, "#app", {
  hydrate: true,

  plugins: [
    {
      onBeforeHydrate({ root, ctx }) {
        if (!root.hasChildNodes()) {
          return false;
        }
      },
    },
  ],
});
```

If the handler returns `false`, hydration is skipped.

---

## **FAQ 19 — What directives does `mount()` compile?**

`mount.js` does not define directives itself. It delegates to imported modules.

After DOM commit, it runs:

```js
compileAll(root, ctx);
applyDirectivesTree(root, ctx);
compileOnBind(root, ctx);
```

That means the exact directive set depends on:

* `compile-all.js`
* `directives.js`
* `directives-on-bind.js`
* any registered directives/plugins

Common examples from the provided ecosystem include:

```html
<button r-on:click="save">Save</button>
<input x-model="name" />
<div r-bind:class="classes"></div>
```

Your component must put referenced handlers/signals on `ctx`:

```js
__setup(props, ctx) {
  ctx.save = () => console.log("save");
  ctx.name = signal("");

  return null;
}
```

---

## **FAQ 20 — Where should event handlers live for directives?**

For directive attributes that reference names, handlers should be accessible on `ctx`.

Example HTML:

```html
<button r-on:click="submit">Submit</button>
```

Setup:

```js
__setup(props, ctx) {
  ctx.submit = (event) => {
    console.log("submitted", event);
  };

  return null;
}
```

If the handler is missing, the directive layer may warn or silently no-op depending on the directive implementation.

---

## **FAQ 21 — Does `mount()` clean up event listeners and effects?**

On unmount, `mount.js` calls:

```js
disposeNode(root)
```

inside `deferEffects(...)`.

That gives the directive / DomX / binding layers a chance to clean up registered disposers.

Use:

```js
await handle.dispose();
```

or:

```js
await unmount(handle);
```

> **Warning**
> Do not simply remove the root element from the DOM without disposing the component. Always call `dispose()` when you own the lifecycle.

---

## **FAQ 22 — Does `dispose()` remove the DOM content?**

Not necessarily.

`dispose()` unmounts the component runtime and disposes bindings/effects. It does not promise to empty the root element.

If you also want to clear the DOM:

```js
await handle.dispose();
handle.root.textContent = "";
```

---

## **FAQ 23 — Can I mount a new component on the same root?**

Yes.

If the root already has a mounted instance, `mount()` attempts to unmount the previous instance first.

```js
mount(PageA, "#app");

// Later:
mount(PageB, "#app"); // previous root instance is unmounted first
```

This makes `mount()` useful for SPA-style outlet swapping.

---

## **FAQ 24 — Can I use `mount()` for routing?**

Yes, but `mount.js` itself is not a router.

A router can use `mount()` as the rendering primitive:

```js
async function renderRoute(Factory, route) {
  return mount(Factory, "#app", {
    props: { route },
  });
}
```

For route guards, prefetching, history integration, and SDSPA fallback, use a router module or your own routing layer.

---

## **FAQ 25 — How do I inject services into a component?**

Use `options.context`.

```js
mount(App, "#app", {
  context: {
    api: {
      get: (url) => fetch(url).then((r) => r.json()),
    },
  },
});
```

Inside setup:

```js
__setup(props, ctx) {
  const api = ctx.use("api");

  const el = document.createElement("div");
  el.textContent = api ? "API available" : "No API";

  return el;
}
```

You can also provide values manually:

```js
ctx.provide("theme", "dark");
```

And read them:

```js
const theme = ctx.use("theme", "light");
```

---

## **FAQ 26 — When is `options.context` applied?**

It is applied after the legacy global plugin `onCreate` hook.

Order:

```text
create ctx
→ legacy onCreate(meta, ctx)
→ apply options.context via ctx.provide(...)
→ render
```

So legacy `onCreate` plugins do not see `options.context` values yet.

If a global plugin needs access to a value during `onCreate`, inject it through the plugin system itself instead of `options.context`.

---

## **FAQ 27 — What is `ctx.emit()` for?**

`ctx.emit()` is a component-local event emitter.

Inside setup:

```js
__setup(props, ctx) {
  const button = document.createElement("button");
  button.textContent = "Notify";

  button.addEventListener("click", () => {
    ctx.emit("notify", { message: "Clicked" });
  });

  return button;
}
```

From the host:

```js
const handle = mount(Notifier, "#app");

handle.context.on("notify", (payload) => {
  console.log(payload.message);
});
```

> **Note**
> `ctx.emit()` is separate from the mount bus used by `handle.on(...)`.

---

## **FAQ 28 — What is the difference between `ctx.on(...)` and `handle.on(...)`?**

They are different event systems.

### `ctx.on(...)`

Component-local events emitted by:

```js
ctx.emit("event", payload)
```

Use it for component-to-host communication.

### `handle.on(...)`

Mount-bus events emitted internally by `mount.js`, such as:

```txt
onDirectivePass
onError
onBeforeHydrate
onBeforeUnmount
onUnmounted
```

Use it for lifecycle instrumentation.

Example:

```js
const handle = mount(App, "#app");

handle.on("onDirectivePass", ({ phase }) => {
  console.log("directive phase:", phase);
});

handle.context.on("submit", (payload) => {
  console.log("component event:", payload);
});
```

---

## **FAQ 29 — What is `handle.plugin(...)` for?**

`handle.plugin(pluginObject)` installs a plugin object onto the local mount bus.

Example:

```js
const off = handle.plugin({
  onBeforeUnmount({ ctx }) {
    console.log("unmounting", ctx.name);
  },
});
```

However, prefer:

```js
mount(App, "#app", {
  plugins: [
    {
      onBeforeUnmount({ ctx }) {
        console.log("unmounting", ctx.name);
      },
    },
  ],
});
```

or:

```js
handle.on("onBeforeUnmount", fn);
```

> **Warning**
> In the current `createBus()` implementation, `handle.plugin(p)` both adds the plugin object and registers its function properties as listeners. That can make the same handler run twice. Prefer `options.plugins` or `handle.on(...)` for predictable behavior.

---

## **FAQ 30 — What scheduler modes are supported?**

`mount.js` supports:

```js
"microtask"
"raf"
"idle"
```

Configure globally:

```js
setMountScheduler({
  mode: "raf",
  sliceMs: 8,
});
```

Or through mount options:

```js
mount(App, "#app", {
  scheduler: {
    mode: "idle",
    sliceMs: 10,
  },
});
```

> **Important**
> The scheduler is module-global. Treat scheduler changes as app-level policy.

---

## **FAQ 31 — Which scheduler mode should I use?**

Use this as a practical guide:

| Mode          | Best for                                                 |
| ------------- | -------------------------------------------------------- |
| `"microtask"` | Default, small and medium mounts                         |
| `"raf"`       | Large DOM updates where you want smoother paint behavior |
| `"idle"`      | Non-urgent hydration or background-heavy binding         |

Recommended defaults:

```js
setMountScheduler({ mode: "microtask", sliceMs: 7 });
```

For large page-level mounts:

```js
setMountScheduler({ mode: "raf", sliceMs: 8 });
```

For background-friendly hydration:

```js
setMountScheduler({ mode: "idle", sliceMs: 10 });
```

---

## **FAQ 32 — Does `mount()` support scoped styles?**

Yes, if the component metadata enables it:

```js
const Styled = {
  __rnr: {
    name: "Styled",
    options: {
      scopedStyles: true,
    },
  },

  __setup() {
    return `
      <style scoped>
        .box { color: red; }
      </style>

      <div class="box">Scoped text</div>
    `;
  },
};
```

When enabled, `mount.js`:

* marks the root with `root.__rnrScope`
* calls `processScopedStyles(root, node, meta.name)`

> **Security note**
> Do not generate scoped CSS from untrusted user input.

---

## **FAQ 33 — Does `mount()` pass a CSP nonce to scoped styles?**

No.

`mount.js` calls:

```js
processScopedStyles(root, node, meta.name);
```

It passes the component name as a string, not an options object with a nonce.

If strict CSP requires nonces for inline styles:

* prefer external CSS
* avoid component-emitted `<style scoped>`
* or manage style scopes manually through `styleScope(css, { nonce })`

---

## **FAQ 34 — Is `htmlUnsafe` a sanitizer option?**

No.

`htmlUnsafe` is read by `mount.js` and forwarded into the Live DOM adapter:

```js
htmlUnsafe: options.htmlUnsafe === true
```

It does not sanitize anything.

In the provided adapter implementation, this option is not clearly consumed by the adapter code shown, so treat it as adapter-dependent.

Security rule:

> Never rely on `htmlUnsafe` for safety. Sanitize before insertion, or render untrusted values with `textContent`.

---

## **FAQ 35 — Can I use `mount()` in Node.js or during server rendering?**

No, not directly.

`mount.js` is browser-only. It uses:

* `document.querySelector`
* `document.createElement`
* DOM nodes
* browser scheduling APIs

Use server rendering elsewhere, then call `mount()` or `mount(..., { hydrate: true })` in the browser.

---

## **FAQ 36 — Can I use `mount()` in WordPress, RawPress, Laravel Blade-like pages, or CMS pages?**

Yes.

The best pattern is **island mounting**:

```html
<div id="cart-widget"></div>

<script type="module">
  import { mount } from "/resources/assets/js/reactive/component/mount.js";
  import CartWidget from "/components/CartWidget.js";

  mount(CartWidget, "#cart-widget", {
    props: { cartId: "current" },
  });
</script>
```

Avoid mounting over large regions that a CMS or third-party script also mutates.

Good:

```html
<div data-rnr-island id="comments-widget"></div>
```

Risky:

```html
<main id="content">
  <!-- CMS and RawNode both mutate this -->
</main>
```

---

## **FAQ 37 — What happens if a legacy plugin returns `false` from `onCreate`?**

Mount is aborted.

`mount()` returns a no-op handle:

```js
{
  root,
  dispose: async () => {},
  context: ctx,
  rerender: async () => {},
  setProps: async () => {},
  plugin: () => () => {},
  on: () => () => {}
}
```

This is useful for global policies, feature gates, or environment checks.

---

## **FAQ 38 — Which events can I listen to on the mount bus?**

Confirmed events emitted by `mount.js` include:

| Event             | When                               |
| ----------------- | ---------------------------------- |
| `onDirectivePass` | before/after directive compilation |
| `onError`         | async setup rejection              |
| `onBeforeHydrate` | before hydration starts            |
| `onBeforeUnmount` | before disposal                    |
| `onUnmounted`     | after disposal                     |

Example:

```js
const handle = mount(App, "#app");

handle.on("onDirectivePass", ({ phase }) => {
  console.log("directive pass:", phase);
});

handle.on("onBeforeUnmount", ({ ctx }) => {
  console.log("before unmount:", ctx.name);
});
```

Adapter-dependent events may include:

| Event          | Status            |
| -------------- | ----------------- |
| `onHydrated`   | adapter-dependent |
| `onMorphStart` | adapter-dependent |
| `onMorphEnd`   | adapter-dependent |

---

## **FAQ 39 — Why don’t `onMorphStart` or `onMorphEnd` fire?**

Because these events depend on whether the Live DOM adapter consumes the `opts.on.beforeMorph` and `opts.on.afterMorph` callbacks that `mount.js` passes into `adapter.replace(...)`.

In the provided adapter implementation, the adapter has its own hook system, and the `opts.on.*` callbacks from mount are not clearly invoked.

Reliable alternative:

```js
mount(App, "#app", {
  plugins: [
    {
      onDirectivePass({ phase }) {
        console.log("post-commit directive phase:", phase);
      },
    },
  ],
});
```

For adapter-level instrumentation, use the adapter’s own plugin/hook system if you are working directly with `createLiveDomAdapter()`.

---

## **FAQ 40 — How do I debug a mount?**

Use a local plugin:

```js
const DebugPlugin = {
  onDirectivePass(info) {
    console.log("[directive]", info.phase);
  },

  onError(err, meta) {
    console.warn("[error]", meta, err);
  },

  onBeforeUnmount({ ctx }) {
    console.log("[before unmount]", ctx.name, ctx.id);
  },

  onUnmounted({ ctx }) {
    console.log("[unmounted]", ctx.name, ctx.id);
  },
};

mount(App, "#app", {
  plugins: [DebugPlugin],
});
```

You can also inspect:

```js
console.log(handle.root);
console.log(handle.context);
console.log(handle.context.props);
console.log(handle.context.slots);
```

---

## **FAQ 41 — Why do event handlers sometimes appear duplicated?**

There are two common causes.

### Cause 1 — `handle.plugin(...)` double registration behavior

As described earlier, `handle.plugin(p)` can register the same function twice.

Prefer:

```js
mount(App, "#app", {
  plugins: [plugin],
});
```

or:

```js
handle.on("onBeforeUnmount", fn);
```

### Cause 2 — repeated directive compilation on persistent DOM

If DOM nodes persist and directive binding is repeated, handlers can accumulate if the directive layer is not idempotent.

Mitigations:

* use current directive modules that mark bound nodes
* avoid frequent rerenders in hydration mode
* dispose before replacing externally
* keep RawNode-owned roots isolated

---

## **FAQ 42 — Should I use `mount()` for every small DOM update?**

No.

Use `mount()` for component lifecycle and structure.

For hot, frequent updates, use signals/effects/directives.

Good:

```js
ctx.count = signal(0);

effect(() => {
  value.textContent = String(ctx.count());
});
```

Avoid repeatedly doing:

```js
handle.setProps({ count: count + 1 });
```

for every tiny UI change if a signal can update a single node directly.

---

## **FAQ 43 — Can I manually call `ctx._fireMount()` or `ctx._fireUnmount()`?**

No.

Those are internal methods.

They exist on `ctx`, but app code should use:

```js
ctx.onMount(fn);
ctx.onUnmount(fn);
ctx.onError(fn);
```

Let `mount.js` call the internal fire methods at the correct time.

---

## **FAQ 44 — Can I keep using a handle after `dispose()`?**

Do not.

Although the current source removes the internal instance record during unmount, the handle object itself is not invalidated in a strict way.

Best practice:

```js
await handle.dispose();
handle = null;
```

If you remount:

```js
let handle = mount(App, "#app");

await handle.dispose();

handle = mount(App, "#app");
```

---

## **FAQ 45 — What is the safest way to render user content?**

Use DOM nodes and `textContent`.

```js
__setup(props) {
  const article = document.createElement("article");

  const title = document.createElement("h1");
  title.textContent = props.title;

  const body = document.createElement("p");
  body.textContent = props.body;

  article.append(title, body);
  return article;
}
```

Avoid:

```js
return `<h1>${props.title}</h1><p>${props.body}</p>`;
```

unless all values are trusted and sanitized.

---

# **3. FAQ Summary**

The most important answers:

* `mount()` requires a `ComponentFactory` with `__rnr` and `__setup`.
* The root element is preserved.
* `mount()` returns immediately; rendering continues asynchronously.
* `setProps()` shallow-merges props and rerenders.
* `onMounted` runs after every render, not only once.
* String output is parsed as HTML.
* `hydrate: true` binds existing DOM; it does not insert setup output.
* Always call `dispose()` when removing a mounted component.
* Scheduler policy is effectively global.
* Plugins are trusted code and can affect lifecycle behavior.

---

Reply: **“Begin Chapter 13”** to continue.
