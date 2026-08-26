# **RawNode Reactive — `resources/assets/js/reactive/component/mount.js` Documentation**

## **CHAPTER 4 — Quick Start: Minimal Mount (Props, Slots, Updates, Teardown)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter gives you the **smallest useful, copy/paste-ready** example of using:

* `mount(Factory, target, options)`
* `handle.setProps(...)` for updates
* `handle.dispose()` for teardown
* **slots** (RawNode’s `<slot>` projection, not Shadow DOM)
* basic scheduler configuration (optional)

> **Note**
> `mount.js` is an **ES module** and uses top-level `await import(...)`. You must load it via ESM (e.g. `<script type="module">`).

---

# **2. The Smallest Useful Example**

## **2.1 HTML (Mount Target)**

Create a page with a root element:

```html
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>RawNode Reactive — mount() Quick Start</title>
  </head>

  <body>
    <div id="app"></div>

    <script type="module">
      // JS goes here (next section)
    </script>
  </body>
</html>
```

Expected behavior:

* `#app` will be filled with component output
* updates will morph/replace content under `#app`
* teardown will dispose bindings under `#app`

---

## **2.2 JS (A Minimal ComponentFactory + mount)**

This is intentionally “raw” and uses the **exact contract `mount()` requires**:

* `Factory.__rnr` metadata
* `Factory.__setup(props, ctx)` setup function

```js
import { mount } from "/resources/assets/js/reactive/component/mount.js";

// A minimal ComponentFactory that satisfies mount()’s validation rules.
const HelloCard = {
  __rnr: {
    name: "HelloCard",
    options: {
      // optional flags; not required for this quick start
      // scopedStyles: true,
      // suspense: true,
      // priority: "normal",
    },
  },

  __setup(props, ctx) {
    // You can register lifecycle hooks on ctx:
    ctx.onMount(() => console.log("[HelloCard] mounted (fires after render commit)"));
    ctx.onUnmount(() => console.log("[HelloCard] unmounted"));
    ctx.onError((err) => console.warn("[HelloCard] error:", err));

    // Build DOM safely as Nodes (no HTML strings needed).
    const wrap = document.createElement("div");
    wrap.setAttribute("class", "card");

    const title = document.createElement("h3");
    title.textContent = `Hello, ${props.name}!`;

    // RawNode “slots” are simple placeholders that mount.js replaces.
    // This is NOT Shadow DOM slotting—it's literal DOM replacement at render time.
    const slot = document.createElement("slot"); // <slot name="default">
    slot.setAttribute("name", "default");

    wrap.append(title, slot);
    return wrap;
  },
};

// Mount with props + a slot.
const handle = mount(HelloCard, "#app", {
  props: { name: "Ada" },

  slots: {
    // Slots can be functions or values. Values are wrapped as () => value internally.
    default: () => {
      const p = document.createElement("p");
      p.textContent = "This is slot content projected into <slot name='default'>.";
      return p;
    },
  },

  // Optional: a callback after mount lifecycle fires
  onMounted(ctx) {
    console.log("[host] onMounted(ctx.id):", ctx.id);
  },
});

// Update props later (causes a rerender)
setTimeout(() => {
  handle.setProps({ name: "Grace" });
}, 1200);

// Teardown later
setTimeout(() => {
  handle.dispose();
}, 2500);
```

### **What you should see**

1. Immediately: `Hello, Ada!` appears, plus the projected `<p>` below it.
2. Around ~1.2s: it updates to `Hello, Grace!` (via `setProps()` + rerender).
3. Around ~2.5s: unmount runs; the instance is disposed.

> **Tip**
> If you remount onto the same `#app` element, `mount()` will automatically attempt to unmount the previous instance first. This prevents “double-binding” the same root.

---

# **3. Quick Start Variant: Async Setup + Suspense Fallback Slot**

If your `__setup()` returns a Promise, `mount()` supports a “suspense-like” fallback **only when both are true**:

* `meta.options.suspense` is enabled
* `slots.fallback` exists and is a function

```js
import { mount } from "/resources/assets/js/reactive/component/mount.js";

const AsyncHello = {
  __rnr: {
    name: "AsyncHello",
    options: { suspense: true },
  },

  async __setup(props, ctx) {
    // simulate async data
    await new Promise((r) => setTimeout(r, 800));

    const el = document.createElement("div");
    el.textContent = `Loaded async: ${props.name}`;
    return el;
  },
};

mount(AsyncHello, "#app", {
  props: { name: "Async World" },

  slots: {
    fallback: () => {
      const el = document.createElement("div");
      el.textContent = "Loading...";
      return el;
    },
  },
});
```

### **Expected behavior**

* `Loading...` appears immediately
* after ~800ms, it is replaced with `Loaded async: Async World`

> **Note**
> If the async setup throws/rejects, `mount()` will:
>
> * call your `ctx.onError(...)` callbacks
> * emit an error event on its internal bus
> * render an empty text node as a safe fallback

---

# **4. Optional: Scheduler Tuning for Heavy Pages**

By default, mount scheduling starts in `"microtask"` mode with a small time slice budget.

If you are mounting **many components** or your directive pass is heavy, you can prefer yielding:

```js
import { mount } from "/resources/assets/js/reactive/component/mount.js";

mount(HelloCard, "#app", {
  props: { name: "Time-sliced" },

  scheduler: {
    mode: "raf",   // "microtask" | "raf" | "idle"
    sliceMs: 10,   // budget hint used by cooperating subsystems
  },
});
```

Practical guidance:

* `"microtask"`: best for small/medium mounts (fastest “time-to-interactive”)
* `"raf"`: yields to animation frames (friendlier during scroll/paint-heavy UIs)
* `"idle"`: yields to idle periods (best when avoiding main-thread contention)

---

# **5. Summary**

You now have a minimal, correct mental “starter kit”:

* Build a **ComponentFactory** with `__rnr` + `__setup(props, ctx)`
* Call `mount(Factory, target, { props, slots, ... })`
* Use `handle.setProps(...)` to rerender
* Use `handle.dispose()` to unmount and dispose bindings
* Use `options.scheduler` if you need cooperative yielding under load
* Use `meta.options.suspense + slots.fallback` for async setup fallback UX

---

Reply: **“Begin Chapter 5”** to continue.
