# **RawNode Reactive — component/component.js Documentation**

## **CHAPTER 7 — Recipes & Real-World Patterns**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter turns the API surface from Chapters 3–6 into **practical patterns you can ship**.

The recipes below are intentionally ordered from **simple** to **advanced**:

1. local state in a modern component
2. external prop updates
3. slot composition
4. dependency injection
5. compatibility/legacy mounting
6. host-shell preservation
7. shared runtime CSS scoping
8. SSR island upgrade
9. plugin instrumentation
10. async boundaries with `<rn-suspense>`

Every recipe includes:

* a real scenario
* copy/paste-ready code
* why it works
* the gotchas that matter in this module

---

# **2. Recipe Progression Map**

| Recipe | Scenario                                                      | Main exports used                                                                                     |
| ------ | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| 1      | Local component state                                         | `createComponent`, `html`                                                                             |
| 2      | Push prop changes from outside                                | `createComponent`, `html`                                                                             |
| 3      | Named slot composition                                        | `createComponent`, `html`                                                                             |
| 4      | Share values between mounts                                   | `createComponent`, `html`                                                                             |
| 5      | Keep a legacy widget alive                                    | `component`, `mount`, `unmount`, `html`                                                               |
| 6      | Preserve a server-rendered host shell                         | `createComponent`, `html`                                                                             |
| 7      | Reuse scoped CSS across many roots                            | `styleScope`                                                                                          |
| 8      | Upgrade a streamed SSR island                                 | `renderWebComponentToString`, `defineWebComponent`, `hydrateWebComponents`, `createComponent`, `html` |
| 9      | Add lifecycle instrumentation without touching component code | `usePlugin`, `createComponent`, `html`                                                                |
| 10     | Load async UI behind a fallback boundary                      | `defineSuspenseElement`                                                                               |

> **Note**
>
> All imports below use the public entry surface:
>
> `resources/assets/js/reactive/component/component.js`

---

# **3. Recipe 1 — Build a Local-State Counter with the Modern Runtime**

## **Scenario**

You want the cleanest possible “new code” component:

* local state
* local methods
* no rerender loop
* direct signal-driven DOM updates

This is the recommended baseline for modern RawNode Reactive components.

---

## **Code**

```html
<div id="app"></div>

<script type="module">
  import {
    createComponent,
    html
  } from "/resources/assets/js/reactive/component/component.js";

  const Counter = createComponent({
    name: "Counter",

    setup(ctx) {
      const count = ctx.signal(0);
      const inc = () => count.set(count() + 1);
      const dec = () => count.set(count() - 1);

      return {
        state: { count },
        methods: { inc, dec }
      };
    },

    template(ctx) {
      return html`
        <div class="counter">
          <button r-on:click=${ctx.dec}>-</button>
          <strong>${ctx.state.count}</strong>
          <button r-on:click=${ctx.inc}>+</button>
        </div>
      `;
    }
  });

  Counter.mount(document.getElementById("app"));
</script>
```

---

## **Why This Works**

`setup(ctx)` runs before `template(ctx)`, so by the time the template is created:

* `ctx.state.count` already exists
* `ctx.inc` and `ctx.dec` already exist

The important detail is this line:

```js
<strong>${ctx.state.count}</strong>
```

`ctx.state.count` is a signal getter function, so the `html()` hole treats it as a **live reactive source**.

No full template rerender is needed.

---

## **Gotchas + Best Practices**

* Pass the **signal itself** into the template hole when you want live text:

  ```js
  ${ctx.state.count}
  ```

  not:

  ```js
  ${ctx.state.count()}
  ```

  unless you are intentionally taking a one-time snapshot.

* Use `methods` in `setup()` when the template needs direct event handlers such as `ctx.inc`.

* This is the best pattern for new code because it keeps state, behavior, and rendering in one predictable lifecycle.

---

# **4. Recipe 2 — Update Props from the Outside the Right Way**

## **Scenario**

You mount a component once, then later update it from outside:

* a parent controller pushes new props
* a dashboard refresh changes labels
* a server response updates a mounted card

In the modern runtime, the critical rule is:

# **use `ctx.props` reactively inside function holes**

---

## **Code**

```html
<div id="greeting"></div>

<script type="module">
  import {
    createComponent,
    html
  } from "/resources/assets/js/reactive/component/component.js";

  const Greeting = createComponent({
    name: "Greeting",

    props: {
      name: { default: "World" },
      excited: { default: false }
    },

    template(ctx) {
      return html`
        <h1>
          ${() => `Hello ${ctx.props.name}${ctx.props.excited ? "!" : "."}`}
        </h1>
      `;
    }
  });

  const inst = Greeting.mount(
    document.getElementById("greeting"),
    { name: "Ada", excited: true }
  );

  setTimeout(() => {
    inst.update({ name: "Grace", excited: false });
  }, 1000);
</script>
```

---

## **Why This Works**

`inst.update(nextProps)` replaces the component’s prop bag with a newly resolved one.

Because the template reads props inside a function hole:

```js
() => `Hello ${ctx.props.name}${ctx.props.excited ? "!" : "."}`
```

the DOM re-reads the latest `ctx.props` on update.

---

## **Gotchas + Best Practices**

> **Warning**
>
> `instance.update(nextProps)` is **not** a patch merge API.

This:

```js
inst.update({ name: "Grace" });
```

does not behave like compatibility `setProps(...)`.

It replaces/resolves the next prop bag. Pass every value you still care about, or rely on defaults.

Also avoid this pattern in the modern runtime:

```js
template(ctx) {
  return html`<h1>Hello ${ctx.props.name}</h1>`;
}
```

That is a one-time snapshot at template creation.

Use:

```js
template(ctx) {
  return html`<h1>${() => `Hello ${ctx.props.name}`}</h1>`;
}
```

when later prop updates must affect the DOM.

---

# **5. Recipe 3 — Compose a Component with Named Slots**

## **Scenario**

You want a reusable shell component with placeholders for:

* a title area
* a body area
* optional future extension points

This module supports `<slot>` replacement in the modern runtime, but it is **not** browser Shadow DOM slotting.

It is a straightforward projection step performed before directive compilation.

---

## **Code**

```html
<div id="panel-root"></div>

<script type="module">
  import {
    createComponent,
    html
  } from "/resources/assets/js/reactive/component/component.js";

  const Panel = createComponent({
    name: "Panel",

    template() {
      return html`
        <section class="panel">
          <header class="panel__header">
            <slot name="title"></slot>
          </header>

          <div class="panel__body">
            <slot></slot>
          </div>
        </section>
      `;
    }
  });

  Panel.mount(
    document.getElementById("panel-root"),
    {},
    {
      title: html`<strong>Settings</strong>`,
      default: html`
        <p>Change your preferences here.</p>
      `
    }
  );
</script>
```

---

## **Why This Works**

Modern slot input is normalized into a map of functions returning arrays of nodes.

That means both of these shapes are valid:

```js
{
  title: html`<strong>Settings</strong>`
}
```

and:

```js
{
  title: () => [document.createTextNode("Settings")]
}
```

Internally, the runtime finds each `<slot>` element and replaces it with the produced nodes before calling `compileAll(...)`.

---

## **Gotchas + Best Practices**

* Slot content is inserted **once** during mount. It is not live browser slot redistribution.

* If you reuse the same DOM node instance in multiple places, it will move rather than clone.

* For modern component composition, passing `html\`...`` fragments directly is a clean and readable default.

> **Tip**
>
> Use this slot system for ordinary component composition.
>
> Use real native slots inside shadow-root Web Components when you need browser-native slot semantics.

---

# **6. Recipe 4 — Share Values Between Separately Mounted Components with `provide()` / `inject()`**

## **Scenario**

You have two separately mounted components that should share context:

* a theme
* a store-like object
* a service handle
* a router-like helper

The important detail is that dependency injection in the modern runtime is based on **`parentCtx`**, not on DOM nesting.

---

## **Code**

```html
<div id="parent-root"></div>
<div id="child-root"></div>

<script type="module">
  import {
    createComponent,
    html
  } from "/resources/assets/js/reactive/component/component.js";

  const Parent = createComponent({
    name: "Parent",

    setup(ctx) {
      const theme = ctx.signal("dark");

      ctx.provide("theme", theme);

      const toggleTheme = () => {
        theme.set(theme() === "dark" ? "light" : "dark");
      };

      return {
        state: { theme },
        methods: { toggleTheme }
      };
    },

    template(ctx) {
      return html`
        <section>
          <p>Parent theme: ${() => ctx.state.theme()}</p>
          <button r-on:click=${ctx.toggleTheme}>Toggle theme</button>
        </section>
      `;
    }
  });

  const Child = createComponent({
    name: "Child",

    setup(ctx) {
      const theme = ctx.inject("theme", ctx.signal("light"));

      return {
        state: { theme }
      };
    },

    template(ctx) {
      return html`
        <p>Child sees theme: ${() => ctx.state.theme()}</p>
      `;
    }
  });

  const parent = Parent.mount(document.getElementById("parent-root"));

  Child.mount(
    document.getElementById("child-root"),
    {},
    {},
    {
      parentCtx: parent.ctx
    }
  );
</script>
```

---

## **Why This Works**

The parent provides a **signal**, not a plain string:

```js
ctx.provide("theme", theme);
```

The child injects that same signal:

```js
const theme = ctx.inject("theme", ctx.signal("light"));
```

So when the parent toggles the signal, the child is still reading the same live reactive source.

---

## **Gotchas + Best Practices**

> **Warning**
>
> If you provide a primitive snapshot instead of a signal or stable object, children can cache that inherited value and stop seeing later changes.

Prefer this:

```js
ctx.provide("theme", themeSignal);
```

over this:

```js
ctx.provide("theme", themeSignal());
```

Also remember:

* DOM nesting does **not** automatically create a DI chain here.
* You must pass:

  ```js
  { parentCtx: parent.ctx }
  ```

  when manually mounting a child that should inherit from a parent context.

---

# **7. Recipe 5 — Keep a Legacy Selector-Based Widget Alive**

## **Scenario**

You already have a legacy widget that depends on:

* `component(name, render)`
* selector-based mounting
* `setProps(...)`
* rerender semantics

You want to preserve that code without rewriting it into the modern runtime yet.

---

## **Code**

```html
<div id="legacy-root"></div>

<script type="module">
  import {
    component,
    html,
    mount,
    unmount
  } from "/resources/assets/js/reactive/component/component.js";

  const UserCard = component("UserCard", (props) => {
    return html`
      <article class="user-card">
        <h2>${props.name}</h2>
        <p>${props.role}</p>
      </article>
    `;
  });

  const app = mount(UserCard, "#legacy-root", {
    props: {
      name: "Ada Lovelace",
      role: "Mathematician"
    },
    onMounted(ctx) {
      console.log("Rendered with props:", ctx.props);
    }
  });

  setTimeout(() => {
    app.setProps({ role: "Programmer" });
  }, 1000);

  window.disposeLegacyCard = async () => {
    await unmount(app);
  };
</script>
```

---

## **Why This Works**

The compatibility runtime:

1. resolves the selector `#legacy-root`
2. calls the original legacy render callback
3. replaces/morphs the root content
4. compiles directives
5. returns a handle with:

   * `setProps(patch)`
   * `rerender()`
   * `dispose()`

Later:

```js
app.setProps({ role: "Programmer" });
```

shallow-merges the patch into the existing prop bag and reruns the render pipeline.

---

## **Gotchas + Best Practices**

* This mount path only works with factories created by `component(...)`, not `createComponent(...)`.

* The returned handle is available immediately, but the first render runs asynchronously.

* `onMounted` is called after each compatibility render cycle, not only the first one.

> **Warning**
>
> In the compatibility runtime, plain strings returned by the render function are treated as **HTML**, not text.
>
> Prefer `html\`...`` or trusted strings only.

### **Useful variation**

If your legacy render is async, you can enable temporary fallback rendering with:

```js
const AsyncWidget = component("AsyncWidget", async () => {
  await new Promise((r) => setTimeout(r, 300));
  return html`<div>Loaded</div>`;
}, {
  suspense: true
});

mount(AsyncWidget, "#legacy-root", {
  slots: {
    fallback: () => html`<div>Loading…</div>`
  }
});
```

---

# **8. Recipe 6 — Preserve an Existing Host Shell with `childrenOnly`**

## **Scenario**

You already have a host element with important attributes that must remain untouched:

* analytics hooks
* ARIA attributes
* data attributes
* third-party ownership of the outer wrapper

You want your component to replace only the **children**, not the host element itself.

---

## **Code**

```html
<section
  id="shell"
  data-theme="dark"
  aria-live="polite"
  data-owner="cms"
>
  <p>Server placeholder...</p>
</section>

<script type="module">
  import {
    createComponent,
    html
  } from "/resources/assets/js/reactive/component/component.js";

  const ShellContent = createComponent({
    name: "ShellContent",

    props: {
      title: { default: "Dashboard" },
      status: { default: "Ready" }
    },

    template(ctx) {
      return html`
        <h2>${() => ctx.props.title}</h2>
        <p>${() => ctx.props.status}</p>
      `;
    }
  });

  ShellContent.mount(
    document.getElementById("shell"),
    {
      title: "Dashboard",
      status: "Client connected"
    },
    {},
    {
      childrenOnly: true
    }
  );
</script>
```

---

## **Why This Works**

When you pass:

```js
{ childrenOnly: true }
```

the modern runtime keeps the target element itself and morphs only its child content.

That preserves host-level attributes like:

* `data-theme`
* `aria-live`
* `data-owner`

while still letting the component own the inside of the shell.

---

## **Gotchas + Best Practices**

* `childrenOnly` belongs to the **modern** runtime:

  ```js
  Factory.mount(..., ..., ..., { childrenOnly: true })
  ```

  not compatibility `mount(...)`.

* A fragment-style template is often the clearest fit for this mode:

  ```js
  html`<h2>...</h2><p>...</p>`
  ```

* If you want to keep the DOM exactly as rendered by the server and only bind behavior in place, use:

  ```js
  { hydrate: true }
  ```

  instead of `childrenOnly`.

> **Tip**
>
> Reach for `childrenOnly` when the wrapper belongs to someone else.
>
> Reach for `hydrate: true` when the wrapper **and** its children already match the intended live DOM.

---

# **9. Recipe 7 — Reuse One Runtime CSS Scope Across Multiple Roots**

## **Scenario**

You want one shared CSS scope that can be mounted on several independent roots:

* progressive enhancement blocks
* CMS content islands
* repeated server-injected panels
* utility UI rendered outside a single component tree

This is a strong fit for manual `styleScope(...)`.

---

## **Code**

```html
<div id="notice-a"></div>
<div id="notice-b"></div>

<script type="module">
  import {
    styleScope
  } from "/resources/assets/js/reactive/component/component.js";

  const scope = styleScope(`
    .notice {
      padding: 1rem;
      border: 1px solid #ccc;
      border-radius: 8px;
      margin-bottom: 1rem;
    }

    .notice strong {
      display: block;
      margin-bottom: .25rem;
    }
  `, {
    name: "Notice"
  });

  const a = document.getElementById("notice-a");
  const b = document.getElementById("notice-b");

  a.innerHTML = `
    <div class="notice">
      <strong>Alpha</strong>
      First notice block
    </div>
  `;

  b.innerHTML = `
    <div class="notice">
      <strong>Beta</strong>
      Second notice block
    </div>
  `;

  scope.mount(a);
  scope.mount(b);

  setTimeout(() => {
    scope.update(`
      .notice {
        padding: 1rem;
        border: 2px dashed #666;
        border-radius: 8px;
        margin-bottom: 1rem;
      }

      .notice strong {
        display: block;
        margin-bottom: .25rem;
        text-transform: uppercase;
      }
    `);
  }, 1000);
</script>
```

---

## **Why This Works**

In attribute mode, `styleScope(...)` rewrites selectors to a stable host prefix and mounts the scope onto each root.

That lets one scope handle style multiple separate enhancement roots without requiring a build step or CSS Modules.

---

## **Gotchas + Best Practices**

* `mount()` and `unmount()` are deferred. They schedule real work; they do not block.

* Attribute mode only makes sense on real element roots. On fragments, there is no host attribute to apply.

* Manual `styleScope(...)` is the better choice when one scope should be shared across many roots.

> **Note**
>
> Component-level `style` is still the easiest option for a simple one-off component.
>
> Manual `styleScope(...)` becomes more attractive when you want deliberate multi-root reuse.

---

# **10. Recipe 8 — Upgrade a Streamed SSR Island After Insertion**

## **Scenario**

Your server streams or injects HTML later, and you want to upgrade it into a live custom element island **after** it lands in the DOM.

This recipe uses:

* `renderWebComponentToString(...)` on the server
* `defineWebComponent(...)` on the client
* `hydrateWebComponents(...)` after insertion

It is especially useful when you want deterministic upgrade timing for streamed content.

---

## **Server-Side Markup Generation**

```js
import {
  renderWebComponentToString
} from "/resources/assets/js/reactive/component/component.js";

export function renderProfileActionIsland(user) {
  return renderWebComponentToString(
    "rn-profile-action",
    `
      <article class="profile-card">
        <h2>${user.name}</h2>
        <button r-on:click="openProfile">Open profile</button>
      </article>
    `,
    {
      props: {
        userId: user.id,
        name: user.name
      },
      attrs: {
        class: "profile-action-island"
      }
    }
  );
}
```

---

## **Client-Side Upgrade**

```html
<div id="stream-target"></div>

<script type="module">
  import {
    createComponent,
    defineWebComponent,
    hydrateWebComponents,
    html
  } from "/resources/assets/js/reactive/component/component.js";

  const ProfileAction = createComponent({
    name: "ProfileAction",

    setup(ctx) {
      const openProfile = () => {
        console.log("open profile for user:", ctx.props.userId);
      };

      return {
        methods: { openProfile }
      };
    },

    template(ctx) {
      return html`
        <article class="profile-card">
          <h2>${() => ctx.props.name}</h2>
          <button r-on:click=${ctx.openProfile}>Open profile</button>
        </article>
      `;
    }
  });

  defineWebComponent("rn-profile-action", ProfileAction, {
    props: {
      userId: { type: Number, default: 0 },
      name: { type: String, default: "" }
    },
    shadow: false,
    hydrate: "auto"
  });

  const target = document.getElementById("stream-target");

  target.insertAdjacentHTML("beforeend", `
    <rn-profile-action data-rnr-ssr class="profile-action-island">
      <article class="profile-card">
        <h2>Ada Lovelace</h2>
        <button r-on:click="openProfile">Open profile</button>
      </article>
      <script type="application/json" data-rnr-props>
        {"props":{"userId":7,"name":"Ada Lovelace"},"state":null}
      <\/script>
    </rn-profile-action>
  `);

  hydrateWebComponents(target);
</script>
```

---

## **Why This Works**

The server emits:

* a custom element host
* SSR marker attributes
* a JSON payload script
* meaningful child markup

After insertion, `hydrateWebComponents(target)` upgrades the island.

Because the server HTML already contains a directive-bearing button:

```html
<button r-on:click="openProfile">Open profile</button>
```

the hydration pass can bind that existing DOM in place using the component context created by the custom element.

---

## **Gotchas + Best Practices**

> **Warning**
>
> `renderWebComponentToString(...)` only wraps **already rendered HTML**.
>
> It does **not** render your component definition for you.

Also remember:

* your custom element tag must contain a dash
* if you use `shadow: false`, the existing light DOM is the hydration target
* `hydrateWebComponents(...)` is especially useful for streamed or late-inserted islands, even though some already-defined custom elements may also auto-upgrade through the browser

### **Best practice for real in-place hydration**

If you expect existing SSR HTML to remain interactive after upgrade, make sure that HTML already contains the directive-bearing attributes or structure you want rebound.

---

# **11. Recipe 9 — Add Scoped Instrumentation with `usePlugin()`**

## **Scenario**

You want lifecycle logging or instrumentation without modifying every component directly.

This is a strong fit for a scoped plugin.

---

## **Code**

```html
<div id="audit-root"></div>

<script type="module">
  import {
    createComponent,
    html,
    usePlugin
  } from "/resources/assets/js/reactive/component/component.js";

  const stopUsing = usePlugin({
    name: "audit-profile-card",

    onMounted(inst, ctx, pluginCtx) {
      pluginCtx.log("mounted:", ctx.name, ctx.props);
    },

    onBeforeUpdate(inst, ctx, pluginCtx) {
      pluginCtx.log("before update:", ctx.name, ctx.props);
    },

    onUpdated(inst, ctx, pluginCtx) {
      pluginCtx.log("updated:", ctx.name, ctx.props);
    },

    onUnmounted(inst, ctx, pluginCtx) {
      pluginCtx.log("unmounted:", ctx.name);
    }
  });

  const ProfileCard = createComponent({
    name: "ProfileCard",

    props: {
      title: { default: "Draft" }
    },

    template(ctx) {
      return html`
        <article>
          <h2>${() => ctx.props.title}</h2>
        </article>
      `;
    }
  });

  const inst = ProfileCard.mount(
    document.getElementById("audit-root"),
    { title: "Reviewed" }
  );

  setTimeout(() => {
    inst.update({ title: "Published" });
  }, 1000);

  setTimeout(() => {
    inst.unmount();
    stopUsing();
  }, 2000);
</script>
```

---

## **Why This Works**

`usePlugin(...)` adds the plugin to the current scope and returns a disposer.

The modern runtime emits these hook names:

* `onMounted`
* `onBeforeUpdate`
* `onUpdated`
* `onBeforeUnmount`
* `onUnmounted`

So you can instrument mount/update/unmount behavior without altering the component source.

---

## **Gotchas + Best Practices**

* If you need `onBeforeCreate`, call `usePlugin(...)` **before** `createComponent(...)`.

* The disposer returned by `usePlugin(...)` removes the plugin from the current scope, but it does not “rewind” already-created instances.

* Hook names differ between runtimes.

> **Warning**
>
> For modern components, use hook names like:
>
> * `onMounted`
> * `onBeforeUpdate`
> * `onUpdated`
>
> For compatibility `mount(...)`, the relevant plugin hook is `onMount`.

### **Practical guidance**

Use `usePlugin(...)` for feature-scoped instrumentation.
Use `registerPlugin(...)` when you want a named plugin registered more broadly across the application.

---

# **12. Recipe 10 — Load Async UI Behind `<rn-suspense>`**

## **Scenario**

You want an async boundary that can:

* show fallback UI immediately
* load a module later
* render when ready
* optionally stream chunks

This is what `defineSuspenseElement(...)` is for.

---

## **Code**

### **Page code**

```html
<script type="module">
  import {
    defineSuspenseElement
  } from "/resources/assets/js/reactive/component/component.js";

  defineSuspenseElement("rn-suspense", {
    schedule: "raf"
  });
</script>

<rn-suspense
  module="/assets/renderUserCard.js"
  props='{"name":"Ada Lovelace"}'
>
  <template data-fallback>
    <div>Loading profile…</div>
  </template>
</rn-suspense>
```

### **Async module**

```js
// /assets/renderUserCard.js
export default async function ({ props, host, el }) {
  await new Promise((r) => setTimeout(r, 300));

  return `
    <article class="user-card">
      <h2>${props.name}</h2>
      <p>Loaded asynchronously.</p>
    </article>
  `;
}
```

---

## **Why This Works**

The suspense element:

1. renders fallback content first
2. loads the requested module
3. calls the exported renderer
4. morphs or appends the result into the host root
5. recompiles directives after each applied chunk

The default module contract is straightforward:

```js
export default async function ({ props, host, el }) {
  return "...";
}
```

---

## **Gotchas + Best Practices**

* `props` must be valid JSON in the attribute.
* The default render mode is `"morph"`.
* Use `mode="append"` only when you intentionally want progressive chunk appends.

> **Tip**
>
> If your module returns an `AsyncIterable`, `<rn-suspense>` can consume it chunk by chunk.

Example shape:

```js
export async function* defaultExport({ props }) {
  yield `<p>Chunk 1</p>`;
  yield `<p>Chunk 2</p>`;
}
```

paired with:

```html
<rn-suspense
  module="/assets/streamFeed.js"
  export="defaultExport"
  mode="append"
></rn-suspense>
```

> **Warning**
>
> The current implementation exposes public `pending` and `resolved` events, but it does not expose a dedicated normalized public error event.
>
> Always provide a meaningful fallback.

---

# **13. Chapter Summary**

These recipes show how `component/component.js` is meant to be used in real projects:

### **For new UI**

Use:

* `createComponent(...)`
* signal-driven state
* function holes for reactive props
* slots for straightforward composition

### **For cross-component sharing**

Use:

* `provide()`
* `inject()`
* `parentCtx` when mounting manually

### **For older code**

Keep:

* `component(...)`
* selector-based `mount(...)`
* `setProps(...)`
* `rerender()`

### **For host-preserving enhancement**

Use:

* `childrenOnly: true`
* or `hydrate: true`, depending on whether the existing DOM should be replaced or rebound

### **For build-free styling**

Use:

* component `style` for simple cases
* `styleScope(...)` when one CSS scope should be shared deliberately

### **For SSR islands and custom elements**

Use:

* `renderWebComponentToString(...)`
* `defineWebComponent(...)`
* `hydrateWebComponents(...)`

### **For cross-cutting behavior**

Use:

* `usePlugin(...)`
* or `registerPlugin(...)`

### **For async UI boundaries**

Use:

* `defineSuspenseElement(...)`

The most practical high-level rule from this chapter is:

# **choose the recipe by runtime model, not by convenience alone**

That means:

* modern component work → `createComponent(...)`
* compatibility widget work → `component(...)` + exported `mount(...)`
* host-preserving enhancement → `childrenOnly` or `hydrate`
* SSR island upgrade → custom element APIs
* async boundary → suspense element

That is how the module stays powerful without becoming confusing.

---

Reply: “Begin Chapter 8” to continue.
