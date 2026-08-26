# **RawNode Reactive — `webComponent.js` Documentation**

## **CHAPTER 3 — Quick Start**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter gets you from **zero** to a working RawNode Reactive custom element as quickly as possible.

You will build:

* a **component-backed custom element**
* a **factory-backed reusable element**
* a **Shadow DOM + styled element**
* a **Blade view-backed element**
* an **SSR-ready island**
* an **async suspense boundary**

These are the primary quick-start paths because `webComponent.js` exposes `defineWebComponent`, `defineBladeComponent`, `defineWebComponents`, `getWebComponent`, `hydrateWebComponents`, `createWebComponentClass`, and `defineSuspenseElement`, and the component public entry re-exports the same surface for app-level usage. 

---

# **2. Choose Your Starting Path**

Use this table first, then jump to the example that matches your use case.

| Start here                  | Use when                                                          | Main API                                     |
| --------------------------- | ----------------------------------------------------------------- | -------------------------------------------- |
| Fastest possible element    | you want a tag working in minutes                                 | `defineWebComponent()`                       |
| Reusable component factory  | you already use `createComponent()` elsewhere                     | `createComponent()` + `defineWebComponent()` |
| Blade view element          | your source of truth is a view file                               | `defineBladeComponent()`                     |
| SSR / streaming HTML island | markup is already in the DOM and should upgrade deterministically | `hydrateWebComponents()`                     |
| Async loading boundary      | UI must wait on a module or view                                  | `defineSuspenseElement()`                    |

`defineWebComponent()` registers a real custom element, validates that the tag contains a dash, returns the existing class if the tag is already registered, and internally builds the element class through `createWebComponentClass()`. For component-backed elements, that class accepts either a `createComponent()` factory or a plain `{ template(ctx){...} }` definition; if you pass the plain definition shape, the module wraps it with `createComponent()` for you.  

> **Tip**
> For first experiments, start with a plain `{ template(ctx) { ... } }` object. Move to a `createComponent()` factory when you want to reuse the same component outside the custom-element wrapper.

---

# **3. The Smallest Useful Example**

This is the fastest correct way to create a RawNode Reactive web component.

## **3.1 HTML**

```html
<rn-hello name="World"></rn-hello>
<rn-hello id="hello-js"></rn-hello>
```

## **3.2 JavaScript**

```js
import { defineWebComponent } from "/resources/assets/js/reactive/component/webComponent.js";

defineWebComponent(
  "rn-hello",
  {
    template(ctx) {
      const p = document.createElement("p");
      p.textContent = `Hello ${ctx.props.name}!`;
      return p;
    }
  },
  {
    props: {
      name: { type: String, default: "World" }
    }
  }
);

const el = document.getElementById("hello-js");
el.name = "RawNode";
```

## **3.3 What this does**

* registers the autonomous custom element `rn-hello`
* parses the `name` prop from attributes and defaults
* defines `name` as a real JavaScript property on the element instance
* mounts the wrapped RawNode component when the element connects
* when `el.name = "RawNode"` runs, the internal prop setter schedules an update for the mounted component handle on a microtask

That behavior comes directly from the module’s registration path, prop accessor generation, and queued component update flow.   

---

# **4. Recommended Baseline for Real Applications**

The previous example is great for learning.
For production code, the most common pattern is:

1. define a reusable component factory with `createComponent()`
2. expose it as a custom element with `defineWebComponent()`

## **4.1 Component factory**

```js
import { createComponent } from "/resources/assets/js/reactive/component/createComponent.js";
import { defineWebComponent } from "/resources/assets/js/reactive/component/webComponent.js";

const UserBadge = createComponent({
  name: "UserBadge",

  template(ctx) {
    const strong = document.createElement("strong");
    strong.textContent = ctx.props.label || "Guest";
    return strong;
  }
});

defineWebComponent("rn-user-badge", UserBadge, {
  props: {
    label: { type: String, default: "Guest" }
  }
});
```

## **4.2 Usage**

```html
<rn-user-badge label="Ada Lovelace"></rn-user-badge>
```

## **4.3 Why this is the better long-term pattern**

A `createComponent()` factory already has a stable `mount(target, props, children, runtime)` surface, and `webComponent.js` accepts that factory directly in component-backed mode. That lets one component serve both:

* standard DOM mounts elsewhere in your app
* custom-element usage in HTML

So you are not maintaining two implementations of the same UI.  

> **Note**
> If you use the component public entry in this codebase, the web-component APIs are re-exported there too, including `defineWebComponent`, `defineBladeComponent`, `hydrateWebComponents`, `createWebComponentClass`, and `defineSuspenseElement`. 

---

# **5. Shadow DOM + Scoped Styling**

One of the nicest quick wins in this module is getting encapsulated DOM and scoped styles with almost no ceremony.

## **5.1 Example**

```js
import { defineWebComponent } from "/resources/assets/js/reactive/component/webComponent.js";

defineWebComponent(
  "rn-pill",
  {
    template(ctx) {
      const span = document.createElement("span");
      span.className = "pill";
      span.textContent = ctx.props.label || "Untitled";
      return span;
    }
  },
  {
    props: {
      label: { type: String, default: "Untitled" }
    },

    shadow: true,

    style: `
      :host {
        display: inline-block;
      }

      .pill {
        display: inline-block;
        padding: 0.25rem 0.65rem;
        border-radius: 999px;
        border: 1px solid #cbd5e1;
        font: 600 12px/1.4 system-ui, sans-serif;
      }
    `
  }
);
```

## **5.2 Usage**

```html
<rn-pill label="Scoped"></rn-pill>
```

## **5.3 What happens internally**

When Shadow DOM is enabled, the element builds or reuses a shadow root and keeps a canonical `[data-rnr-root]` container inside it before mounting the renderer. For styling, this module delegates to the companion `styleScope()` runtime, which supports `attr`, `shadow`, and `global` modes, rewrites attr-mode CSS non-blockingly, and mounts styles using constructable stylesheets when possible with a `<style>` fallback otherwise.    

> **Tip**
> `shadow: true` is the easiest “ship-ready” default when you want native slot projection, DOM isolation, and style isolation together.

---

# **6. Blade View-Backed Element**

If your UI source of truth is a Blade-style view, use `defineBladeComponent()`.

## **6.1 Registration**

```js
import { defineBladeComponent } from "/resources/assets/js/reactive/component/webComponent.js";

defineBladeComponent("rn-user-card", "components.user-card", {
  props: {
    name: { type: String, default: "Guest" }
  },
  shadow: true
});
```

## **6.2 Minimal view file**

Create a view such as:

```php
{{-- resources/views/components/user-card.blade.php --}}
<div class="user-card">
  <strong>{{ $name }}</strong>
</div>
```

## **6.3 Usage**

```html
<rn-user-card name="Grace Hopper"></rn-user-card>
```

## **6.4 Why this works**

`defineBladeComponent(tag, viewName, options)` is just a convenience wrapper that forwards to `defineWebComponent(..., { view: viewName })`. In Blade mode, the element lazily loads reactivity helpers, the compile pass, the Live DOM adapter, the Blade engine, and the view loader, then creates a reactive data bag for prop-driven rerendering.  

> **Warning**
> Blade mode is a runtime integration path. It depends on external modules such as the Blade engine and `ViewLoader`. This module documents only the contract it calls, not the full internal API of those dependencies.

---

# **7. SSR Island Upgrade in Place**

A major strength of `webComponent.js` is that it can upgrade already-rendered HTML instead of blindly replacing it.

## **7.1 Client-only demo of the SSR contract**

```html
<div id="shell"></div>

<script type="module">
  import {
    defineWebComponent,
    hydrateWebComponents
  } from "/resources/assets/js/reactive/component/webComponent.js";

  defineWebComponent(
    "rn-hello",
    {
      template(ctx) {
        const p = document.createElement("p");
        p.textContent = `Hello ${ctx.props.name}!`;
        return p;
      }
    },
    {
      props: {
        name: { type: String, default: "World" }
      }
    }
  );

  document.getElementById("shell").innerHTML = `
    <rn-hello data-rnr-ssr>
      <p>Hello SSR!</p>
      <script type="application/json" data-rnr-props>
        {"props":{"name":"SSR!"},"hydrate":true}
      </script>
    </rn-hello>
  `;

  hydrateWebComponents(document.getElementById("shell"));
</script>
```

## **7.2 What this demonstrates**

The client runtime recognizes SSR islands using markers like `data-rnr-ssr` and the embedded `data-rnr-props` JSON payload. `hydrateWebComponents()` scans `[data-rnr-ssr]` by default, upgrades matching elements deterministically, and the SSR helper paired with this runtime emits exactly that contract when rendering web-component islands on the server. In auto-hydration mode, the element also treats existing meaningful DOM and markers like `data-rnr-hydrate` / `data-rnr-hydrated` as hydration evidence.   

## **7.3 When to use this pattern**

Use it when:

* HTML is streamed into the page
* server-rendered chunks arrive incrementally
* you want upgrade timing now, not “whenever the browser gets to it”

That is exactly the use case `hydrateWebComponents(container)` was built for. 

---

# **8. Built-In Async Boundary: `<rn-suspense>`**

You do not need to build an async boundary yourself.
This module already includes one.

## **8.1 Registration**

```js
import { defineSuspenseElement } from "/resources/assets/js/reactive/component/webComponent.js";

defineSuspenseElement();
```

## **8.2 Async module example**

```html
<rn-suspense
  module="/demo/hello-module.js"
  export="render"
  props='{"name":"Ada"}'
>
  <p>Loading…</p>
</rn-suspense>
```

```js
// /demo/hello-module.js
export async function render({ props }) {
  await new Promise((resolve) => setTimeout(resolve, 500));
  return `<p>Hello ${props.name}</p>`;
}
```

## **8.3 Why this is useful**

The built-in suspense element can render either a Blade view or a dynamic module, accepts `view`, `module`, `export`, `props`, `schedule`, and `mode` as observed attributes, shows fallback content while awaiting, and can progressively process streamed `AsyncIterable` output. 

---

# **9. A Practical “First Day” Setup**

If you want one quick setup that already feels production-oriented, this is the best starting point.

## **9.1 Boot file**

```js
import {
  defineWebComponent,
  defineBladeComponent,
  defineSuspenseElement
} from "/resources/assets/js/reactive/component/webComponent.js";

defineWebComponent(
  "rn-alert",
  {
    template(ctx) {
      const div = document.createElement("div");
      div.className = "alert";
      div.textContent = ctx.props.message || "Done.";
      return div;
    }
  },
  {
    props: {
      message: { type: String, default: "Done." }
    },
    shadow: true,
    style: `
      .alert {
        padding: 0.75rem 1rem;
        border: 1px solid #d1d5db;
        border-radius: 0.5rem;
        font: 500 14px/1.4 system-ui, sans-serif;
      }
    `
  }
);

defineBladeComponent("rn-user-card", "components.user-card", {
  props: {
    name: { type: String, default: "Guest" }
  }
});

defineSuspenseElement();
```

## **9.2 HTML**

```html
<rn-alert message="Saved successfully."></rn-alert>

<rn-user-card name="Ada"></rn-user-card>

<rn-suspense module="/demo/hello-module.js" export="render" props='{"name":"Grace"}'>
  <p>Loading profile…</p>
</rn-suspense>
```

This setup already gives you:

* a plain component-backed element
* a Blade-backed element
* an async boundary
* optional Shadow DOM styling
* an easy upgrade path to SSR islands

That is the shortest path to using the full personality of the module.  

---

# **10. Common First-Run Mistakes**

| Symptom                                                  | Cause                                                            | Fix                                                                                        |
| -------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `defineWebComponent()` throws on your tag                | custom-element tags must contain a dash                          | rename `card` → `rn-card`                                                                  |
| nothing registers during SSR                             | the module is import-safe, but actual definition is browser work | call registration in the browser                                                           |
| your pre-rendered HTML gets replaced instead of hydrated | SSR markers/payload are missing                                  | add `data-rnr-ssr` and a `data-rnr-props` JSON payload, then call `hydrateWebComponents()` |
| your element connects but styles feel global             | you are in light DOM without a shadow root                       | enable `shadow: true`, or intentionally use light DOM with scoped CSS                      |
| the same tag is registered twice in app boot             | tag already exists in the registry                               | this module returns the existing class instead of redefining it                            |

Those behaviors come directly from the registration guard, SSR upgrade flow, and hydration markers in the runtime.   

---

# **11. Summary**

The fastest honest summary of `webComponent.js` is:

* use **`defineWebComponent()`** for the normal case
* use **`createComponent()` + `defineWebComponent()`** when you want reuse
* use **`defineBladeComponent()`** when your source is a view
* use **`hydrateWebComponents()`** when HTML already exists
* use **`defineSuspenseElement()`** when rendering is async

That is the module’s quick-start map.

Once these examples feel natural, the next step is the full registration API reference: signatures, parameters, return values, lifecycle events, and behavior guarantees for every export. 

---

## **CHAPTER 3 COMPLETE**

Reply: “Begin Chapter 4” to continue.
