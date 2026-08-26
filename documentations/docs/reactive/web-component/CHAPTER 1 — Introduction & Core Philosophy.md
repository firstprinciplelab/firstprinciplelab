# **RawNode Reactive — `webComponent.js` Documentation**

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

## **Table of Contents**

| Chapter | Title                                         |
| ------- | --------------------------------------------- |
| 1       | Introduction & Core Philosophy                |
| 2       | Mental Model, Internal Lifecycle & State Flow |
| 3       | Quick Start                                   |
| 4       | API Reference — Registration APIs             |
| 5       | API Reference — Suspense & Class Factory      |
| 6       | Configuration & Options Deep Dive             |
| 7       | SSR Islands, Hydration & Blade View Mode      |
| 8       | Recipes                                       |
| 9       | Performance Characteristics & Optimization    |
| 10      | Debugging & Troubleshooting                   |
| 11      | Security & Safety Notes                       |
| 12      | Compatibility, FAQ & Reference Appendix       |

---

# **1. Introduction**

`resources/assets/js/reactive/component/webComponent.js` is RawNode Reactive’s **Web Components bridge**.

It turns RawNode Reactive components into **real browser custom elements**. That includes:

* **component-backed custom elements** powered by `createComponent()`
* **Blade-backed custom elements** powered by lazy-loaded view execution
* **SSR islands** that can hydrate in place instead of blindly re-rendering
* **native form-associated custom elements**
* a built-in async boundary element: **`<rn-suspense>`**

This module is for developers who want **platform-native tags**—`<rn-counter>`, `<rn-user-card>`, `<rn-suspense>`—without giving up RawNode Reactive’s reactivity, lifecycle hooks, scoped styling, or isomorphic rendering model.

At a high level, this file gives you a way to package RawNode UI as:

* **reusable HTML tags**
* **SSR-friendly islands**
* **framework-agnostic widgets**
* **Shadow DOM or light DOM components**
* **streamable async UI boundaries**

> **Note**
> This file is the **client runtime** for web components. It is import-safe on the server, but actual element definition, upgrading, shadow roots, and connection lifecycles are browser behaviors.

---

# **2. What Problem Does `webComponent.js` Solve?**

Modern UI systems often have a gap between **framework components** and **browser-native custom elements**.

`webComponent.js` closes that gap.

### **✔ Challenge 1 — Turning RawNode components into platform-native tags**

Without this file, a RawNode component is just a factory or view definition.
It is not automatically a reusable tag that other pages, CMS templates, or server-rendered HTML can drop into the DOM.

### **✔ Challenge 2 — Unifying props from multiple input channels**

A serious custom element must handle all of these consistently:

* default values
* HTML attributes
* JavaScript property assignment
* SSR-embedded JSON payloads

This file does that normalization work for you.

### **✔ Challenge 3 — Hydrating SSR markup without destroying it**

Server-rendered islands should not always be replaced.
Sometimes the right move is to **bind directives and reactive behavior onto existing HTML**.

This module includes explicit SSR payload reading and hydration detection so a custom element can attach to pre-rendered DOM when appropriate.

### **✔ Challenge 4 — Supporting multiple DOM strategies**

Different components need different host strategies:

* light DOM
* open shadow root
* closed shadow root
* native slots
* manual slot extraction

This file makes those strategies configurable per element.

### **✔ Challenge 5 — Making custom elements behave like form controls**

Some elements should integrate with native forms.
This module supports **form-associated custom elements** through `ElementInternals` when available, including form value sync, reset behavior, and validity helpers.

### **✔ Challenge 6 — Treating async rendering as a first-class UI primitive**

Async UI is not just “fetch data and hope.”
The built-in suspense element supports:

* fallback content
* Blade view rendering
* dynamic module rendering
* progressive chunk application
* streamed `AsyncIterable` output

---

# **`webComponent.js` solves all of these in one browser-native runtime layer.**

It lets RawNode Reactive components behave like **real HTML elements**, not framework-only objects.

---

# **3. Core Philosophy of the Module**

`webComponent.js` is opinionated in a very specific way:

## **3.1 The browser owns the element lifecycle**

This file does not invent a fake component lifecycle when the platform already provides one.

It leans on:

* `customElements.define(...)`
* `connectedCallback()`
* `disconnectedCallback()`
* `attributeChangedCallback()`
* `attachShadow(...)`
* `ElementInternals`

The browser handles **upgrade timing** and **host lifecycle**.
RawNode Reactive handles **rendering**, **reactivity**, and **directive binding** inside that host.

---

## **3.2 SSR-safe import, browser-only activation**

The module is careful about environment boundaries.

It does not require a browser just to be imported.
Instead, browser-only work is deferred until you actually define or connect an element.

That makes it suitable for **isomorphic applications** where the same module graph may be loaded on both server and client.

---

## **3.3 Use heavier features only when needed**

The file is intentionally layered.

A simple component-backed custom element does **not** need to eagerly pay for Blade rendering logic.
Blade-related pieces are lazy-loaded only when view mode is used.

The same pattern applies to morphing and directive rebinding helpers.

This keeps the common path lightweight while still allowing advanced capabilities.

---

## **3.4 Hydration is an enhancement, not a separate product**

A common failure mode in web component runtimes is treating SSR and CSR as unrelated systems.

This file does the opposite.

If SSR markers or meaningful pre-rendered children exist, the element can choose to **hydrate in place** rather than discard that DOM.
Hydration is part of the same custom element story—not a second framework layered on top.

---

## **3.5 Configuration stays close to the host element contract**

The design is intentionally host-centric.

Options describe things the host actually controls:

* prop schema
* attribute reflection
* shadow behavior
* slot behavior
* style behavior
* hydration behavior
* form association
* scheduling hints
* Blade view mode

This keeps the API intuitive: you are defining how a **custom element host** should behave, not configuring a remote runtime.

---

# **4. Relationship to the RawNode Reactive Framework**

`webComponent.js` is not a standalone mini-framework.
It is a **bridge module** that composes other RawNode Reactive primitives into a custom-elements runtime.

The public component entry surface re-exports this module’s seven public web-component APIs, which confirms that this file is the official Web Components layer in the component subsystem. The same public entry also exposes the companion SSR helper `renderWebComponentToString()`, which is the natural server-side pairing for this client runtime. 

For component-backed elements, this module delegates rendering, lifecycle wiring, directive compilation, and optional hydration to `createComponent()`. That factory already knows how to mount a RawNode component, run setup hooks, apply scoped styles, hydrate existing DOM, and rebind directives after DOM attachment. 

For scoped CSS, the module relies on `styleScope()`. That runtime supports scoped CSS in `attr`, `shadow`, and `global` modes, rewrites selectors without a build step, supports constructable stylesheets and CSP nonces, and even provides SSR critical CSS helpers.  

So the relationship is simple:

* **`createComponent.js`** gives this module a component runtime
* **`styleScope.js`** gives it runtime style scoping
* **Blade engine + ViewLoader** give it lazy view-backed rendering
* **`compile-all.js` + Live DOM adapter** give it directive rebinding and morphing where needed
* **the browser** gives it lifecycle, upgrading, and form association

That architecture is exactly why this module feels native instead of bolted on.

---

# **5. When to Use It vs Not Use It**

## **5.1 Use it when…**

| Use `webComponent.js` when you need…                          | Why it fits well                               |
| ------------------------------------------------------------- | ---------------------------------------------- |
| reusable widgets that can be dropped into HTML anywhere       | it defines real custom elements                |
| SSR islands that later become reactive                        | it reads SSR payloads and can hydrate in place |
| a host element that accepts both attributes and JS properties | it normalizes prop schemas and reflection      |
| optional shadow encapsulation                                 | it supports open and closed shadow roots       |
| slot-aware reusable elements                                  | it supports native and manual slot strategies  |
| native form participation                                     | it supports form-associated custom elements    |
| async loading boundaries as elements                          | it includes `defineSuspenseElement()`          |

---

## **5.2 Prefer something simpler when…**

| Prefer another approach when…                                            | Why this module is overkill                                               |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| you already control one mount point and do not need a custom tag         | `createComponent().mount(...)` is simpler                                 |
| you only need server-side HTML generation                                | this file is the client runtime, not the server renderer                  |
| you need customized built-in elements like `extends: "button"`           | this file defines autonomous custom elements only                         |
| you need a built-in error boundary with dedicated error UI               | this file includes a loading boundary, not a full error-boundary UI layer |
| you want undeclared props to auto-participate in attribute/property sync | prop parsing and reflection are schema-driven                             |

> **Warning**
> Custom element tag names **must contain a dash**. That is a platform requirement, and this module enforces it.

> **Tip**
> If you do not need HTML-level portability, start with `createComponent()` first. Move to `defineWebComponent()` when you specifically want **platform-native tag semantics**.

---

# **6. Public Surface at a Glance**

This module exposes exactly **seven** public APIs.

| Export                    | Type     | Purpose                                                            | Stable?     |
| ------------------------- | -------- | ------------------------------------------------------------------ | ----------- |
| `defineWebComponent`      | function | Define and register one custom element                             | ✅ Confirmed |
| `defineBladeComponent`    | function | Convenience wrapper for Blade view-backed elements                 | ✅ Confirmed |
| `defineWebComponents`     | function | Bulk-define multiple elements from a map                           | ✅ Confirmed |
| `getWebComponent`         | function | Read a defined element class from the runtime/registry             | ✅ Confirmed |
| `hydrateWebComponents`    | function | Deterministically upgrade SSR-marked elements in a subtree         | ✅ Confirmed |
| `defineSuspenseElement`   | function | Register an async boundary custom element                          | ✅ Confirmed |
| `createWebComponentClass` | function | Build the underlying `HTMLElement` subclass without registering it | ✅ Confirmed |

## **Capability preview**

| Capability                        | Present in this file? | Notes                                                            |
| --------------------------------- | --------------------- | ---------------------------------------------------------------- |
| component-backed custom elements  | ✅ Confirmed           | accepts a `createComponent()` factory or plain definition object |
| Blade view-backed custom elements | ✅ Confirmed           | lazy-loads engine and view loader                                |
| SSR payload parsing               | ✅ Confirmed           | supports embedded JSON script/template payloads                  |
| in-place hydration                | ✅ Confirmed           | auto/always/off modes                                            |
| prop parsing + reflection         | ✅ Confirmed           | schema-driven                                                    |
| form-associated custom elements   | ✅ Confirmed           | uses `attachInternals()` when available                          |
| devtools/perf telemetry           | ✅ Confirmed           | zero-dep internal registry + window events                       |
| async boundary element            | ✅ Confirmed           | built-in suspense element                                        |
| router/navigation behavior        | ❌ Not this module     | unrelated concern                                                |
| customized built-in elements      | ❌ Not this module     | no `extends` path                                                |
| server HTML generation export     | ❌ Not from this file  | pair with SSR helper from public component entry                 |

---

# **7. High-Level Mental Model**

The simplest way to think about `webComponent.js` is:

> **It wraps a RawNode renderer inside a browser custom element host.**

That host becomes responsible for:

* receiving props
* deciding where DOM should live
* determining whether to hydrate or client-render
* syncing form state
* dispatching lifecycle and telemetry events

The renderer then does the UI work inside that host.

## **7.1 The flow**

```text
defineWebComponent(...)
        │
        ▼
customElements.define(tag, ElementClass)
        │
        ▼
browser upgrades <rn-*> instances
        │
        ▼
connectedCallback()
        │
        ├─ build root
        │    ├─ light DOM
        │    └─ shadow root
        │
        ├─ read initial data
        │    ├─ defaults
        │    ├─ attributes
        │    ├─ pre-upgrade JS properties
        │    └─ SSR JSON payload
        │
        ├─ choose mode
        │    ├─ component-backed
        │    ├─ Blade-backed
        │    └─ suspense-backed
        │
        ├─ mount or hydrate
        │
        ▼
reactive lifetime
        │
        ├─ property writes
        ├─ attribute changes
        ├─ optional reflection
        ├─ optional form value sync
        └─ devtools/perf updates
        │
        ▼
disconnectedCallback()
        │
        └─ unmount / stop / unbind / unregister
```

---

## **7.2 Three rendering modes**

This file actually supports **three distinct host patterns**:

### **A. Component-backed element**

You pass either:

* a `createComponent()` factory, or
* a plain object with `template(ctx)` that the module wraps with `createComponent()`

This is the most direct “RawNode component as custom element” path.

### **B. Blade-backed element**

You pass a `view` option.
The element then lazy-loads a Blade engine and a view loader, executes the view, and uses reactive data writes to re-render or hydrate.

### **C. Suspense element**

You register a dedicated async boundary element.
It can render a Blade view or a dynamically imported module, show fallback content while waiting, and progressively apply streamed chunks.

That separation is important:

* **component-backed** is for reusable component hosts
* **Blade-backed** is for view-driven element hosts
* **suspense-backed** is for async orchestration

---

# **8. Minimal Preview Example**

This is not the full Quick Start chapter yet.
It is the smallest accurate preview of what this module does.

## **8.1 Define a native custom element from a RawNode component definition**

```html
<rn-greeter name="Ada"></rn-greeter>

<script type="module">
  import { defineWebComponent } from "/resources/assets/js/reactive/component/webComponent.js";

  defineWebComponent(
    "rn-greeter",
    {
      template(ctx) {
        const el = document.createElement("p");
        el.textContent = `Hello ${ctx.props.name}`;
        return el;
      }
    },
    {
      props: {
        name: { type: String, default: "World", reflect: true }
      },
      shadow: false
    }
  );
</script>
```

### **What happens**

* the browser upgrades `<rn-greeter>`
* the `name` attribute is parsed as a prop
* the component definition is internally wrapped by `createComponent()`
* the rendered DOM is mounted into the host
* because `reflect: true` is enabled, JS property updates can round-trip back to the attribute when appropriate

---

## **8.2 Blade-backed preview**

```js
import { defineBladeComponent } from "/resources/assets/js/reactive/component/webComponent.js";

defineBladeComponent("rn-user-card", "components.user-card", {
  props: {
    user: "json"
  },
  shadow: true
});
```

Use this shape when the source of truth is a Blade view rather than a plain component definition.

> **Note**
> Blade mode is a real feature of this file, but the Blade engine and view loader are external dependencies that this module imports lazily. Their internal APIs are not documented here beyond what this file directly calls.

---

# **9. What This Module Guarantees — and What It Deliberately Does Not**

## **9.1 Guaranteed by the code**

### **✅ Confirmed**

* import-safe, SSR-friendly module loading
* autonomous custom element registration
* component-backed and Blade-backed element modes
* prop schema normalization
* attribute reflection
* shadow-root and light-DOM host strategies
* SSR payload reading and hydration detection
* form-associated element support
* lifecycle event dispatching
* zero-dependency devtools/performance metadata
* built-in suspense custom element with fallback and streamed chunk support

---

## **9.2 Optional or externally powered**

### **🧪 Optional / external integration**

* Blade execution depends on an engine object exposing `_executeView()`
* view-backed mode depends on a `loadView()` implementation
* directive rebinding and DOM morphing are lazy integration points
* scoped CSS behavior depends on the companion `styleScope()` runtime

These are not guesses.
They are the explicit integration seams this file uses.

---

## **9.3 Deliberate non-goals**

### **❌ Not this module**

* router state management
* page navigation
* server-side route matching
* customized built-in elements
* a dedicated error-boundary UI abstraction
* server-side string rendering export from this file itself

That restraint is a strength.
The file does one job extremely well:

> **make RawNode UI behave like native custom elements**

---

# **10. Summary**

`webComponent.js` is the point where RawNode Reactive meets the browser’s custom-elements platform.

It exists to let you define **native, reusable, SSR-aware, slot-aware, style-aware, form-aware, optionally async** HTML tags that still feel like RawNode components—not an unrelated wrapper system.

If `createComponent()` is RawNode Reactive’s component runtime, then `webComponent.js` is the layer that makes that runtime **portable at the HTML level**.

That is the core philosophy of this module:

* **platform-native hosts**
* **reactive internals**
* **SSR islands without drama**
* **lazy power features**
* **zero-dependency ergonomics**

---

## **CHAPTER 1 COMPLETE**

Reply: “Begin Chapter 2” to continue.
