# **RawNode Reactive — `webComponent.js` Documentation**

## **CHAPTER 2 — Mental Model, Internal Lifecycle & State Flow**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter explains how `webComponent.js` actually works at runtime.

By the end of it, you should understand:

* how a RawNode Reactive custom element is constructed
* how props enter the system
* when the module hydrates vs re-renders
* how Shadow DOM, slots, SSR payloads, and form association fit together
* how the built-in suspense element differs from normal custom elements

This is the chapter that turns the API from “I can call it” into “I understand its engine.”

---

# **2. The Core Mental Model**

At its heart, `webComponent.js` is a **host-runtime adapter**.

It does **not** replace the browser’s custom element system. It uses it directly.

The browser owns:

* element definition
* upgrade timing
* attribute observation
* connection/disconnection callbacks
* shadow root attachment
* form association

RawNode Reactive then plugs rendering behavior into that host.

So the real model is:

```text
Browser Custom Element Host
          +
RawNode Reactive Renderer
          +
Optional SSR Payload / Hydration
          +
Optional Blade View Execution
          +
Optional Scoped CSS + Devtools + Form State
```

That is why the module feels native.

It is not simulating custom elements. It is **teaching real custom elements how to render RawNode UI**. The public component entry confirms that this module is the official Web Components / SSR-islands surface for the component subsystem, exporting `defineWebComponent`, `defineBladeComponent`, `defineWebComponents`, `getWebComponent`, `hydrateWebComponents`, `createWebComponentClass`, and `defineSuspenseElement`. It also exposes the paired server helper `renderWebComponentToString()` for SSR islands.  

---

# **3. The Three Runtime Modes**

`webComponent.js` supports **three distinct execution models**.

## **3.1 Component-backed custom elements**

This is the standard mode.

You pass either:

* a `createComponent()` factory, or
* a plain definition object with a `template(ctx)` function

If you pass a plain definition object, `createWebComponentClass()` wraps it with `createComponent()` internally. If neither shape is valid, the module throws a `TypeError`.  

### Mental picture

```text
<rn-counter>
   ↓
HTMLElement subclass
   ↓
createComponent(...).mount(root, props, slots, runtime)
   ↓
reactive updates flow into component handle.update(...)
```

---

## **3.2 Blade-backed custom elements**

If `options.view` is a non-empty string, the element runs in **Blade mode** instead of component mode. In that path, the element lazy-loads reactivity helpers, directive compilation, Live DOM morphing, the Blade engine, and the view loader, then keeps a reactive data bag that drives view execution and DOM updates. 

### Mental picture

```text
<rn-profile-card>
   ↓
HTMLElement subclass
   ↓
reactive data bag
   ↓
execute Blade view
   ↓
hydrate existing HTML or morph new HTML
   ↓
rebind directives after each render
```

---

## **3.3 Suspense custom elements**

`defineSuspenseElement()` defines a separate async-boundary element. The public component entry exports it alongside the main web component APIs, which signals that it is part of the supported surface, not an internal experiment. 

This element can:

* render a Blade view
* render a dynamically imported module
* show fallback content while waiting
* progressively apply streamed async chunks
* rebind directives after each chunk

It is not just “another component.” It is an **orchestrator for async rendering**.

---

# **4. Internal State Buckets Per Element Instance**

Every generated web-component class stores a set of internal fields on the instance.

These fields are not documented as public API, but they define the runtime model.

## **4.1 Main internal fields**

| Internal field      | Purpose                                                 |
| ------------------- | ------------------------------------------------------- |
| `__rnrProps`        | current prop bag for component-backed mode              |
| `__rnrPending`      | property writes received before first connection        |
| `__rnrMounted`      | whether the element is currently mounted                |
| `__rnrAttrSync`     | guard against attribute reflection loops                |
| `__rnrUpdateQueued` | prevents duplicate microtask updates                    |
| `__rnrShadow`       | stored shadow root reference                            |
| `__rnrRoot`         | actual render root (`this` or `[data-rnr-root]`)        |
| `__rnrHandle`       | component-backed renderer handle                        |
| `__rnrBlade`        | Blade-backed renderer state (`data`, `stop`, unbinders) |
| `__rnrSSR`          | parsed SSR payload from embedded JSON                   |
| `__rnrHydrate`      | hydration decision for current mount                    |
| `__rnrPerf`         | perf counters for mount/update/render timing            |
| `__rnrInternals`    | `ElementInternals` for form-associated mode             |
| `__rnrDevId`        | devtools instance identifier                            |

These fields are created in the class constructor, alongside the auto-defined property accessors for each declared prop.  

---

## **4.2 Why the split between `__rnrProps` and `__rnrBlade.data` matters**

There are really two prop stores in the system:

### **Component-backed mode**

Props live in `__rnrProps`.
Updates are staged there and then pushed into the mounted component handle.

### **Blade-backed mode**

Props live in `__rnrBlade.data`.
Property writes go directly into the reactive data object, which triggers Blade re-rendering behavior.

That means the same host element API supports two different renderer backends without exposing two different public contracts.  

---

# **5. End-to-End Lifecycle**

This module’s most important behavior is its lifecycle.

## **5.1 Lifecycle overview**

```text
defineWebComponent(...)
       ↓
customElements.define(...)
       ↓
browser upgrades matching elements
       ↓
constructor()
       ↓
connectedCallback()
       ↓
build root
       ↓
collect initial props
       ↓
decide hydrate vs render
       ↓
mount component / mount Blade / render suspense
       ↓
runtime updates
       ↓
disconnectedCallback()
       ↓
unmount / stop / unbind / unregister
```

---

## **5.2 Constructor phase**

During construction, the class:

* initializes internal state fields
* optionally attaches `ElementInternals`
* creates a convenience `emit` method based on `CustomEvent`
* defines real JavaScript properties for each declared prop so `el.foo = ...` uses the same internal prop pipeline as attributes

This is crucial because it means prop names are not treated as random expandos. They become first-class element properties. 

---

## **5.3 Connection phase**

On first `connectedCallback()` the element:

1. refuses duplicate mounting if already mounted
2. upgrades pre-set JS properties so values assigned before definition are preserved
3. builds the render root
4. applies optional styles
5. collects initial props
6. decides whether to hydrate
7. mounts either component mode or Blade mode
8. synchronizes form value if applicable
9. registers devtools metadata
10. dispatches `rnr:connected`

The code does this in exactly that order.  

---

## **5.4 Disconnection phase**

On `disconnectedCallback()` the element:

* marks itself unmounted
* clears queued-update state
* unmounts a component-backed renderer if present
* stops and unbinds a Blade-backed renderer if present
* unregisters from devtools
* dispatches `rnr:disconnected`

This is one of the most important cleanup guarantees in the file. It prevents disconnected hosts from keeping renderers, effects, or slot-compilation binders alive accidentally. 

> **Note**
> The cleanup path is intentionally defensive. Every unmount/stop/unbind call is wrapped in `try { ... } catch {}` so teardown failures do not break host cleanup.

---

# **6. Root Construction: Where the DOM Actually Lives**

Before any renderer starts, the element decides **where its DOM will live**.

## **6.1 Light DOM mode**

If shadow support is disabled, the render root is simply the host itself:

```text
<rn-thing>
  ...rendered children live directly here...
</rn-thing>
```

---

## **6.2 Shadow DOM mode**

If shadow mode is enabled, the element creates or reuses a shadow root and then ensures there is exactly one canonical child container:

```html
<div data-rnr-root></div>
```

That container becomes `__rnrRoot`.

If declarative shadow DOM already produced children, those children are moved into that canonical root so SSR markup is preserved instead of discarded. 

---

## **6.3 Closed shadow roots and style behavior**

When `options.style` is present, the module handles styles differently depending on shadow mode:

* **closed shadow root** → inserts a literal `<style>` into the private shadow root
* **other cases** → uses `styleScope(...)` and mounts the resulting scope helper

That distinction exists because `styleScope()` cannot mount through `host.shadowRoot` when the shadow root is closed. The connected lifecycle explicitly handles that branch. 

---

# **7. Prop Pipeline: How Data Enters the Element**

One of the best-designed parts of this file is the initial prop pipeline.

## **7.1 Prop precedence**

Initial props are assembled in this order:

```text
1. prop defaults
2. HTML attributes
3. SSR payload props
4. pending pre-connected JS property writes
```

That is not a guess.
It is exactly how `__collectInitialProps()` is written.  

---

## **7.2 Why this ordering matters**

It gives the element predictable behavior:

* defaults provide base values
* attributes configure markup-level state
* SSR payload can override server-known data cleanly
* direct JS writes made before connection win last

That last step is especially important for elements that are created imperatively before `connectedCallback()` runs.

---

## **7.3 Attribute parsing**

The module normalizes the prop schema and builds:

* `propDefs`
* `attrToProp`
* `propToAttr`

It supports short forms like:

* `props: ['foo']`
* `props: { count: Number }`
* `props: { user: 'json' }`

and long-form definitions with `type`, `default`, `reflect`, `attr`, `parse`, and `serialize` behavior. Normalization also derives kebab-case attributes when needed. 

That means the element has a real conversion pipeline instead of “stringly typed” attributes.

---

## **7.4 Runtime property writes**

At runtime, property writes take different paths:

### **Before first mount**

The value is placed into `__rnrPending`.
If reflection is enabled, the attribute may also be updated immediately.

### **After mount, Blade mode**

The value is written directly into `__rnrBlade.data`.

### **After mount, component mode**

The value is written into `__rnrProps`, optional reflection happens, form value sync runs, and a microtask update is queued.

That branching is one of the main reasons the module can unify multiple rendering modes behind one host contract.  

---

## **7.5 Attribute reflection**

If a prop definition uses `reflect: true`, `__reflectPropToAttr()` serializes the value and keeps the attribute synchronized.
`__rnrAttrSync` acts as a loop guard so reflection does not recursively retrigger `attributeChangedCallback()`. 

### Reflection flow

```text
property set
   ↓
serialize value
   ↓
set/remove attribute
   ↓
attributeChangedCallback ignored when __rnrAttrSync is true
```

---

# **8. Hydration Decision Tree**

Hydration in this module is not magic.
It is an explicit decision process.

## **8.1 Supported hydration modes**

The runtime normalizes `options.hydrate` into three effective behaviors:

| Mode       | Meaning                                                         |
| ---------- | --------------------------------------------------------------- |
| `false`    | never hydrate; always client-render                             |
| `"always"` | always hydrate; advanced use only                               |
| `"auto"`   | hydrate when SSR markers or meaningful existing DOM are present |

`"auto"` is the default behavior.  

---

## **8.2 What counts as hydration evidence**

In auto mode, hydration is selected when any of these are true:

* SSR payload explicitly says `hydrate: true`
* host has `data-rnr-ssr`
* host has `data-rnr-hydrate`
* host has `data-rnr-hydrated`
* the render root already contains meaningful children other than ignored JSON payload scripts

That logic is implemented directly in `__shouldHydrate()`.  

---

## **8.3 Why “meaningful children” exists**

The helper `hasMeaningfulChildren(...)` ignores:

* comments
* blank text nodes
* SSR JSON payload scripts

but treats real content as evidence that server HTML already exists. That allows the element to infer an SSR-island scenario even without explicit markers. 

---

## **8.4 SSR payload reading**

The SSR helper exported by the component entry surface, `renderWebComponentToString()`, pairs with the client runtime’s SSR payload reader so the server can embed initial props/state and the client can read them back during upgrade and hydration.  

So the server/client contract is:

```text
server:
  renderWebComponentToString(...)
    → emits <rn-foo data-rnr-ssr> ... <script data-rnr-props>...</script>

client:
  connectedCallback()
    → readSSRPayload(...)
    → __collectInitialProps()
    → __shouldHydrate()
```

---

# **9. Update Scheduling**

Normal runtime updates are intentionally cheap and coalesced.

## **9.1 Component-backed updates**

In component-backed mode, `__queueUpdate()` ensures only one queued microtask is active at a time.

When that microtask runs, it:

* creates a fresh props object
* calls `handle.update(nextProps)`
* records timing data
* updates devtools metadata
* dispatches `rnr:updated`

The fresh object reference is important because it ensures downstream reactive setters can observe a true change boundary. 

---

## **9.2 Blade-backed updates**

Blade-backed updates are not driven by `handle.update(...)`.
They are driven by a reactive effect over the internal reactive data bag. When data changes, the view is re-executed, then the root is either hydrated in place or morphed, and directives are rebound afterward.  

---

## **9.3 Suspense updates**

Suspense rendering has its own token-based invalidation model:

* each render increments a token
* pending async work checks whether its token is still current
* stale async results are ignored

That prevents late async resolutions from clobbering newer state.

---

# **10. Slot Strategy**

Slots are not one-size-fits-all here.

## **10.1 Native slots**

When shadow mode is enabled, slot mode defaults to `"native"`.

In this mode:

* light DOM content remains slot content
* the runtime tells `createComponent()` not to replace real `<slot>` tags
* optional `compileSlots` can compile directives in slot content after mount

This is the true “platform slot” path. 

---

## **10.2 Manual slots**

When native slots are not used, the runtime can extract light DOM children into slot buckets using `takeLightDomSlots(...)`.

Those buckets are grouped by `slot` attribute name, with `"default"` as the fallback bucket.

This mode is skipped during hydration so existing SSR content is not prematurely stripped away.

---

## **10.3 Slot mental model**

```text
native mode:
  browser owns slot projection

manual mode:
  runtime lifts host child nodes into buckets
  ↓
  buckets passed to component mount
```

That distinction is easy to miss, but it explains why the file has both `slots` configuration and `runtime.nativeSlots`.

---

# **11. Component-Backed Mount Path**

When the element is **not** in Blade mode, it mounts through `__mountComponent(...)`.

## **11.1 What gets passed into the component runtime**

The component factory receives:

* `root`
* initial props
* slots
* runtime metadata

The runtime object includes:

| Runtime field | Meaning                                             |
| ------------- | --------------------------------------------------- |
| `parentCtx`   | host-aware parent context with `$host` and emitters |
| `nativeSlots` | whether real Shadow DOM slots should stay intact    |
| `hydrate`     | whether this mount is an SSR hydration path         |
| `ssr`         | optional initial SSR state object                   |

This is the exact bridge between `webComponent.js` and `createComponent.js`. 

---

## **11.2 After mount**

If `compileSlots` is enabled and native slots are being used, the module lazily loads `compileAll()` and binds directives against the host using the mounted component context. It stores the resulting unbinder in `__rnrBlade.unbindSlots` for later cleanup. 

Then it dispatches:

```text
rnr:mounted
```

---

# **12. Blade-Backed Mount Path**

Blade mode is significantly more involved.

## **12.1 Blade mount is intentionally async**

`connectedCallback()` does **not** block waiting for Blade internals.
Instead, `__mountBlade(...)` launches an async mount flow that lazy-loads:

* reactivity helpers
* `compileAll`
* Live DOM adapter
* Blade engine
* view loader

This keeps the synchronous host lifecycle lightweight. 

---

## **12.2 The reactive data bag**

Blade mode creates a reactive object containing:

* initial props
* `$host`
* `$el`
* `$emit`
* optionally `$store` if the engine exposes one

This object becomes the writable prop/state surface for the host. Property writes made later go straight into this bag. 

---

## **12.3 Proxy behavior**

The Blade view proxy does three important things:

* exposes `$store`
* exposes `__env` helpers when present
* unwraps signal/computed-style functions automatically
* wraps nested objects reactively and caches those wrappers

So Blade-backed elements behave much closer to RawNode Engine expectations than a plain object would. 

---

## **12.4 Hydrate-first vs morph-first**

On the first effect run, Blade mode behaves differently depending on hydration:

### **Hydrate path**

If hydration is active and meaningful DOM already exists:

* the view still executes to establish reactive dependencies
* existing DOM is kept
* directives are bound in place with `compileAll(root, viewProxy)`
* perf data is recorded
* `rnr:hydrated` is dispatched

### **Morph path**

Otherwise:

* rendered HTML is turned into a `<template>`
* the Live DOM adapter morphs the root’s children
* directives are rebound after morph
* perf data is recorded
* `rnr:rendered` is dispatched

That is the key Blade mental model: **execute every time, but only morph when needed**. 

---

# **13. Suspense Flow**

The built-in suspense element has its own lifecycle.

## **13.1 What it reads**

It can read from:

* a JSON `props` attribute
* an SSR payload script/template
* a `view` attribute
* a `module` attribute
* an `export` attribute
* a `schedule` attribute
* a `mode` attribute

It merges explicit `props` JSON and SSR payload props into one props object before rendering.

---

## **13.2 Fallback behavior**

Fallback selection order is:

1. `<template data-fallback>`
2. `<template slot="fallback">`
3. snapshot of current root content

Then suspense dispatches:

```text
rnr:suspense:pending
```

before doing async work.

---

## **13.3 Resolve behavior**

The suspense renderer then does one of three things:

* render a Blade view
* import a module and call a chosen export
* return an empty result

If the result is an `AsyncIterable`, it processes chunks progressively.
Each chunk is either appended or morphed depending on `mode`, and directives are rebound after every chunk.

At the end it records perf/devtools data and dispatches:

```text
rnr:suspense:resolved
```

This makes suspense a streaming-aware boundary rather than a simple promise wrapper.

---

# **14. Devtools and Performance Model**

The file has an internal zero-dependency devtools registry.

## **14.1 What it tracks**

Per instance it can record:

* tag name
* creation time
* mount count
* update count
* render count
* last update duration
* last render duration
* last updated/rendered timestamps
* props snapshot
* state snapshot
* mode (`component`, `blade`, or `suspense`)

It also emits window-level custom events for devtools integration.

---

## **14.2 Why this matters to the mental model**

This is not “just diagnostics.”
It shows what the runtime considers important units of work:

* **mount**
* **update**
* **render**
* **registration / unregistration**

Those are the primary state transitions this module is built around.

---

# **15. Form-Associated Elements in the Lifecycle**

If `formAssociated` is enabled, the custom element participates in the native form lifecycle when supported.

## **15.1 Supported callbacks and helpers**

The class supports:

* `formAssociatedCallback(form)`
* `formDisabledCallback(disabled)`
* `formResetCallback()`
* `formStateRestoreCallback(state)`
* `setValidity(flags, message, anchor)`
* `setCustomValidity(message)`

The form value is derived from a configurable prop name, defaulting to `"value"`, and serialized to string/JSON unless a custom serializer is provided.  

---

## **15.2 Mental model**

```text
host prop changes
   ↓
__syncFormValue()
   ↓
ElementInternals.setFormValue(...)
   ↓
native form submission / reset / restore integration
```

This is an advanced but very real part of the module’s design. It is not an add-on afterthought.

---

# **16. Style Scoping as Part of the Lifecycle**

Scoped CSS is not a separate subsystem from the host lifecycle.
It is integrated directly into connection and root creation.

The companion `styleScope()` runtime is explicitly build-free, non-blocking, scheduler-aware, and supports `attr`, `shadow`, and `global` modes. It rewrites selectors in slices, sanitizes unsafe `@import` URLs, supports constructable stylesheets when available, falls back to `<style>` tags otherwise, and exposes `.mount()`, `.unmount()`, `.update()`, and SSR helpers.   

Within `webComponent.js`, the host uses it like this:

* light DOM → scoped attribute mode
* open shadow DOM → shadow mode
* closed shadow DOM → inline `<style>` fallback handled directly by the host

That is why style application happens **before renderer mount** in `connectedCallback()`. The host needs its styling strategy chosen before UI work begins. 

---

# **17. Complete Runtime Diagram**

```text
defineWebComponent(tag, renderer, options)
        │
        ▼
customElements.define(tag, ElementClass)
        │
        ▼
browser upgrades matching DOM
        │
        ▼
constructor()
  ├─ init internal fields
  ├─ define prop accessors
  ├─ attach internals (optional)
  └─ create emit()
        │
        ▼
connectedCallback()
  ├─ upgrade pre-set properties
  ├─ build light/shadow root
  ├─ apply styles
  ├─ collect initial props
  │    ├─ defaults
  │    ├─ attributes
  │    ├─ SSR payload
  │    └─ pending JS writes
  ├─ decide hydration
  ├─ mount component OR Blade
  ├─ sync form value
  ├─ register devtools
  └─ dispatch rnr:connected
        │
        ▼
runtime
  ├─ attributeChangedCallback()
  ├─ property setters
  ├─ reflection
  ├─ queued updates / reactive rerenders
  ├─ optional hydration-in-place
  └─ mounted/rendered/updated events
        │
        ▼
disconnectedCallback()
  ├─ unmount component handle
  ├─ stop Blade effect
  ├─ unbind directives / slots
  ├─ unregister devtools
  └─ dispatch rnr:disconnected
```

---

# **18. Summary**

The most important thing to remember is this:

> `webComponent.js` is not a renderer by itself.
> It is the **runtime shell** that hosts one of several renderers inside a real custom element.

Its job is to coordinate:

* browser lifecycle
* prop normalization
* root creation
* hydration choice
* renderer selection
* form synchronization
* scoped styling
* cleanup
* instrumentation

Once that clicks, the rest of the file becomes much easier to reason about.

The mental model is:

* **host first**
* **renderer second**
* **SSR-aware when useful**
* **async where necessary**
* **cleanup always**

---

## **CHAPTER 2 COMPLETE**

Reply: “Begin Chapter 3” to continue.
