# **RawNode Reactive — `webComponent.js` Documentation**

## **CHAPTER 7 — SSR Islands, Hydration & Blade View Mode**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter explains the part of `webComponent.js` that makes RawNode Reactive custom elements feel **isomorphic** instead of merely client-rendered.

It covers three tightly related concerns:

* **SSR islands** — server-rendered HTML wrapped in a custom-element host
* **hydration** — attaching runtime behavior to that existing HTML instead of destroying it
* **Blade view mode** — a view-backed custom-element path that can hydrate first, then morph on later reactive updates

If Chapter 6 was about options, this chapter is about the **runtime contract between server markup and client activation**.

---

# **2. What This Part of the Module Solves**

Without a deliberate SSR strategy, custom elements often fall into one of two bad patterns:

### **Pattern A — “Always re-render on connect”**

The browser upgrades the custom element, and the client wipes out perfectly good server-rendered HTML.

### **Pattern B — “Leave SSR HTML alone and hope it becomes interactive somehow”**

The markup looks correct, but no listeners, directives, or reactive behavior are actually attached.

`webComponent.js` avoids both problems.

It gives you a clear model:

* server can emit **ready-to-display island HTML**
* client can **read props/state payloads**
* client can **choose hydration or client render**
* component-backed elements can pass SSR state into `createComponent()`
* Blade-backed elements can **bind in place on the first run**, then morph on later updates

That is the difference between “SSR as decoration” and “SSR as a real first-class runtime path.”

---

# **3. Core Concepts**

Before getting into the mechanics, these terms matter.

| Term                      | Meaning in this module                                                                                              |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **SSR island**            | A custom element that already contains meaningful server-rendered HTML when it reaches the browser                  |
| **SSR payload**           | Embedded JSON inside `<script type="application/json" data-rnr-props>` or `<template data-rnr-props>`               |
| **Hydration**             | Attaching reactive behavior to existing DOM rather than replacing it                                                |
| **Blade mode**            | A web component whose renderer comes from a Blade view instead of a `createComponent()` factory                     |
| **Render root**           | The DOM node the runtime treats as the canonical mount target (`this` or `[data-rnr-root]`)                         |
| **Meaningful children**   | Existing DOM content other than comments, blank text nodes, or ignored JSON payload scripts                         |
| **Deterministic upgrade** | Calling `hydrateWebComponents(...)` to force custom-element upgrade timing instead of waiting for the browser queue |

---

# **4. The SSR Island Contract**

At the heart of the module is a simple contract:

```html
<rn-example data-rnr-ssr>
  ...server-rendered HTML...
  <script type="application/json" data-rnr-props>
    {"props":{"...": "..."},"state":{"...":"..."}}
  </script>
</rn-example>
```

That is the shape the client runtime knows how to understand.

---

## **4.1 What the client reads**

The internal SSR payload reader accepts either of these:

```html
<script type="application/json" data-rnr-props>...</script>
```

or

```html
<template data-rnr-props>...</template>
```

Inside that payload, the runtime understands these fields:

| Field     | Meaning                                            |
| --------- | -------------------------------------------------- |
| `props`   | initial props object                               |
| `state`   | initial SSR state object                           |
| `hydrate` | when strictly `true`, counts as hydration evidence |

A subtle but useful detail:

### **If `props` is missing entirely, the payload object itself is treated as the props object.**

So both of these are accepted:

```json
{"props":{"name":"Ada"}}
```

```json
{"name":"Ada"}
```

The first is clearer and more explicit.
The second is still supported.

---

## **4.2 What gets removed after reading**

By default, the payload node is **consumed**.

That means after the client reads the payload, the `<script data-rnr-props>` or `<template data-rnr-props>` node is removed from the DOM.

This default keeps final markup cleaner, but it also means SSR debugging can feel confusing if you expected to inspect the payload after hydration.

> **Tip**
> Set `consumeSSRProps: false` while debugging SSR payload issues.

---

## **4.3 Server helper pairing**

`webComponent.js` itself does **not** export the server renderer.
The paired SSR helper is `renderWebComponentToString(...)`, re-exported by the component public entry.

That helper wraps pre-rendered HTML into the expected custom-element shell and, when hydration is enabled, adds:

* `data-rnr-ssr`
* a `data-rnr-props` JSON payload script

### **Important nuance**

The helper’s payload contains:

* `props`
* `state`

but it does **not** automatically include `hydrate: true` in the JSON payload.

That is okay because the client runtime also treats the host’s `data-rnr-ssr` marker as hydration evidence.

So in the standard helper flow:

* **hydration intent** is carried by the **host attribute**
* **props/state transfer** is carried by the **payload script**

That distinction matters if you hand-author payloads and expect the JSON alone to force hydration.

---

## **4.4 SSR markers understood by the client**

| Marker / source                     | What it means                     |
| ----------------------------------- | --------------------------------- |
| `data-rnr-ssr`                      | standard SSR island marker        |
| `data-rnr-hydrate`                  | manual hydration hint             |
| `data-rnr-hydrated`                 | manual / alternate hydration hint |
| payload JSON with `"hydrate": true` | payload-level hydration hint      |
| existing meaningful DOM children    | auto-detected SSR evidence        |

---

# **5. Hydration Decision Tree**

The client does not blindly hydrate everything.
It decides based on configuration plus DOM evidence.

---

## **5.1 `hydrate` option modes**

The effective modes are:

| Option value | Behavior                              |
| ------------ | ------------------------------------- |
| `false`      | never hydrate; always client-render   |
| `"always"`   | always take the hydration path        |
| `true`       | normalized to `"auto"`                |
| `"auto"`     | hydrate only when SSR evidence exists |
| omitted      | defaults to `"auto"`                  |

This default is intentionally conservative and practical.

---

## **5.2 Auto-detection rules**

In auto mode, hydration happens when any of these are true:

* SSR payload explicitly says `hydrate: true`
* host has `data-rnr-ssr`
* host has `data-rnr-hydrate`
* host has `data-rnr-hydrated`
* the resolved render root already contains meaningful children

That last rule is important:

> existing DOM alone can trigger hydration, even if you did not include an explicit SSR marker

That is usually what you want for real SSR islands.
It can be surprising if you inserted placeholder markup and expected a fresh client render.

---

## **5.3 What counts as “meaningful children”**

The runtime intentionally ignores:

* comments
* blank whitespace text nodes
* JSON payload scripts used only for state transfer

Everything else counts as meaningful content.

So this host **does not** look like SSR content:

```html
<rn-card>
  <script type="application/json" data-rnr-props>{"props":{"id":1}}</script>
</rn-card>
```

But this one **does**:

```html
<rn-card>
  <article>Server HTML</article>
  <script type="application/json" data-rnr-props>{"props":{"id":1}}</script>
</rn-card>
```

---

## **5.4 Initial props precedence**

When the element first connects, the runtime builds initial props in this order:

```text
1. prop defaults
2. HTML attributes
3. SSR payload props
4. pre-connected JS property assignments
```

That is one of the most valuable guarantees in the file.

It means you can safely do this before the element connects:

```js
const el = document.createElement("rn-card");
el.user = { name: "Ada" };
document.body.appendChild(el);
```

and that explicit property write will still win over the attribute and SSR payload.

---

# **6. Hydration vs Upgrade: Two Different Steps**

A common source of confusion is mixing up these two concepts:

| Step        | What it does                                                      |
| ----------- | ----------------------------------------------------------------- |
| **upgrade** | the browser turns a plain DOM node into a custom-element instance |
| **hydrate** | the element’s own runtime chooses to bind to existing SSR DOM     |

`hydrateWebComponents(...)` helps with **upgrade timing**.
It does **not** itself do rendering or view execution.

What it does is:

* find matching nodes, default selector: `[data-rnr-ssr]`
* call `customElements.upgrade(...)` immediately when possible
* optionally wait for future definition with `whenDefined(...)`
* batch work to avoid long tasks

So the flow is:

```text
server HTML exists
        ↓
hydrateWebComponents(container)
        ↓
browser upgrades discovered <rn-*> nodes
        ↓
connectedCallback() runs
        ↓
element chooses hydrate or render
```

> **Warning**
> `hydrateWebComponents({ waitForDefine: true })` waits for upgrade attempts.
> It does **not** wait for a Blade element’s later async view mount to fully finish.

---

# **7. Component-Backed SSR Islands**

When the element is **not** in Blade mode, `webComponent.js` mounts through `createComponent()`.

This path supports SSR too.

---

## **7.1 What the web-component wrapper passes into `createComponent()`**

The wrapper passes a runtime object that includes:

| Runtime field | Meaning                                                                    |
| ------------- | -------------------------------------------------------------------------- |
| `parentCtx`   | host-aware context with `$host` and event emitters                         |
| `nativeSlots` | prevents real `<slot>` tags from being replaced in shadow/native-slot mode |
| `hydrate`     | boolean telling the component runtime to hydrate in place                  |
| `ssr`         | optional `{ state }` object from the SSR payload                           |

That is the bridge between `webComponent.js` and `createComponent.js`.

---

## **7.2 What `createComponent()` does with SSR state**

The component runtime shallowly restores that SSR state into `ctx.state`.

Then, if the component has a `setup(ctx)` function that also returns `state`, the setup state is **merged into the existing SSR state** rather than replacing it.

That behavior matters because it allows server-initialized state and client setup logic to coexist.

---

## **7.3 What component hydration actually does**

On the component side, hydration is a real attach-in-place path:

* the runtime materializes the component template
* it chooses hydrate mode when `runtime.hydrate === true`
* it uses the Live DOM adapter’s hydration path
* it compiles directives after hydration
* it marks the component mounted

So component-backed hydration is not “skip the renderer entirely.”
It still runs the component runtime, but it uses **attach to existing DOM** semantics instead of a full DOM replacement.

---

## **7.4 Safe-by-default string behavior**

This distinction is easy to miss:

### **Component-backed templates**

If a component template returns a string, `createComponent()` treats that string as a **Text node**, not HTML.

### **Blade-backed views**

Blade mode always turns the result into a string of HTML and parses/morphs it.

That difference is one reason the server helper exists: SSR islands are meant to transport already-rendered HTML into the client runtime, not to make plain component string returns behave like server HTML.

---

## **7.5 Component-backed hydration events**

For component-backed elements, the web-component layer emits:

* `rnr:connected`
* `rnr:mounted`
* `rnr:disconnected`

But there is **no dedicated `rnr:hydrated` event** for component-backed mode in `webComponent.js`.

That is an important API truth.

> **Note**
> If you need a distinct “hydration happened” signal today, Blade-backed mode gives you `rnr:hydrated`. Component-backed mode does not expose that same host-level event.

---

# **8. Blade View Mode**

Blade mode is the more specialized SSR/hydration path in this module.

It is enabled simply by providing:

```js
{ view: "some.view.name" }
```

or by using:

```js
defineBladeComponent(tag, viewName, options)
```

---

## **8.1 What Blade mode depends on**

These are **external dependencies** from the point of view of `webComponent.js`.

This module only documents the contracts it actually uses.

| External dependency         | What this module expects                                                                         |
| --------------------------- | ------------------------------------------------------------------------------------------------ |
| `../core/Engine.js`         | exports `VanillaBlade`, `default`, or `Engine`; resulting instance must support `_executeView()` |
| `../core/ViewLoader.js`     | exports `loadView(viewName)`                                                                     |
| `../libs/reactivity.js`     | provides `reactive`, `effect`, and `untrack`                                                     |
| `../libs/compile-all.js`    | provides `compileAll(root, ctx)`                                                                 |
| `../libs/liveDomAdapter.js` | provides `createLiveDomAdapter()` returning an adapter with `morph(...)`                         |

### **Shared engine behavior**

If you do **not** provide `options.engine`, the runtime creates a Blade engine lazily and caches it on a global symbol.

So by default, Blade-backed custom elements share one lazily created engine instance per global runtime.

That is efficient and intentional.

---

## **8.2 Blade mode is async by design**

Blade mount does not block `connectedCallback()`.

Instead, the element starts an internal async bootstrap that:

1. lazy-loads reactivity helpers
2. lazy-loads directive compilation
3. lazy-loads the Live DOM adapter
4. resolves the engine
5. loads the view
6. builds a reactive data bag
7. starts a reactive effect to render and rerender the view

This keeps initial connection lightweight while still allowing rich view-backed behavior.

---

## **8.3 The reactive data bag**

Blade mode builds a reactive object from:

* initial props
* `$host`
* `$el`
* `$emit`

If the engine exposes a `store`, Blade mode also places it on `$store`.

That reactive bag becomes the writable surface for host property updates.

So in Blade mode:

```js
el.user = { name: "Ada" };
```

does **not** queue a component handle update.
It writes directly into the reactive Blade data object, and the Blade render effect reacts to that change.

---

## **8.4 The view proxy**

Blade mode does not pass the raw reactive object directly to the view.
It builds a proxy that adds framework-like behavior:

* `$store` is exposed explicitly
* `__env` helpers are bridged when present
* signal/computed-style functions are auto-invoked on read
* nested objects are wrapped reactively and cached

This makes the Blade view context feel closer to an Engine-native reactive environment than a plain object would.

---

## **8.5 Minimal layout support**

Blade mode includes a small but real layout pass.

If the resolved view result looks like:

```js
{
  layout: "layouts.app",
  sections: { ... }
}
```

the runtime:

1. loads the layout view
2. creates a layout context whose prototype is the original view proxy
3. assigns `__sections`
4. executes the layout

That is confirmed behavior in this file, not an assumption.

---

# **9. First Blade Run vs Later Blade Renders**

This is the most important part of Blade mode.

---

## **9.1 First run: hydrate in place when SSR DOM already exists**

On the first effect run, Blade mode still executes the view function to establish reactive dependencies.

But if all of these are true:

* hydration is enabled
* the first hydration pass has not already happened
* the root already has meaningful children

then Blade mode **does not morph the DOM**.

Instead, it:

* leaves the existing SSR HTML in place
* runs `compileAll(root, viewProxy)` against that existing DOM
* records render timing
* emits `rnr:hydrated`

This is a very elegant behavior.

The DOM stays stable.
The runtime becomes live.

---

## **9.2 Later renders: morph, then rebind**

After the first pass, Blade mode becomes a morph-driven renderer.

It:

1. executes the view
2. coerces the result to HTML with `String(res)`
3. parses that HTML through a `<template>`
4. calls the Live DOM adapter with `childrenOnly: true`
5. re-runs `compileAll(root, viewProxy)` after the morph
6. emits `rnr:rendered`

So the runtime pattern is:

```text
first SSR pass:
  execute view
  bind in place
  no morph

later reactive passes:
  execute view
  morph root children
  rebind directives
```

---

## **9.3 Why `childrenOnly: true` matters**

Blade mode morphs the **children** of the root rather than replacing the root element itself.

That matters because it preserves:

* the custom-element host
* root attributes
* native slot semantics inside shadow DOM
* the general identity of the render root

This is the right choice for a custom-element container.

---

## **9.4 Blade lifecycle events**

| Event              | When it fires                                         | Applies to         |
| ------------------ | ----------------------------------------------------- | ------------------ |
| `rnr:mounted`      | after the async Blade bootstrap successfully finishes | Blade mode         |
| `rnr:hydrated`     | first successful in-place hydration pass              | Blade mode         |
| `rnr:rendered`     | after a later morph/render pass                       | Blade mode         |
| `rnr:connected`    | after host setup and mount start                      | all web components |
| `rnr:disconnected` | after teardown                                        | all web components |

> **Tip**
> If you are instrumenting Blade-backed islands, `rnr:hydrated` is the cleanest “SSR became live” signal.

---

# **10. Compile Behavior in Blade Mode**

A frequent misunderstanding is assuming `compileSlots` controls whether the Blade-rendered DOM gets directives.

It does **not**.

### **Blade-rendered DOM**

Blade mode always recompiles the rendered root after hydration or morph.

### **`compileSlots: true` in Blade mode**

This additionally compiles directives on the **host light DOM** itself using the Blade view proxy.

So `compileSlots` in Blade mode is about **host/light-DOM content**, not about the normal rendered Blade subtree, which is already compiled automatically.

---

# **11. Shadow DOM SSR and Declarative Shadow DOM**

This module supports SSR islands inside shadow DOM too.

---

## **11.1 Server-side shadow output**

The paired SSR helper can emit declarative shadow DOM like this:

```html
<rn-avatar data-rnr-ssr>
  <template shadowrootmode="open">
    <div data-rnr-root>
      ...server-rendered shadow HTML...
    </div>
  </template>
  <script type="application/json" data-rnr-props>...</script>
</rn-avatar>
```

That is the server-side shape used when the helper’s `shadow` option is enabled.

---

## **11.2 Client-side adoption**

On connection, the runtime:

* reuses the existing shadow root if present
* looks for `[data-rnr-root]`
* if it does not exist, creates one
* moves existing shadow-root child nodes into that canonical root

That is why SSR shadow markup survives connection instead of being discarded.

---

## **11.3 Important nuance about `rootAttr`**

The SSR helper allows a custom `rootAttr` for the inner shadow container.

However, `webComponent.js` itself only searches for:

```html
[data-rnr-root]
```

as its canonical root marker.

So if you customize `rootAttr`, the runtime still preserves the declarative shadow content, but it may wrap that content inside a newly created canonical `[data-rnr-root]` container on connect.

> **Warning**
> For the smoothest server/client alignment, keep the default `data-rnr-root` when generating shadow SSR islands.

---

# **12. Practical Examples**

## **12.1 Example — Component-backed SSR island**

### **Server**

```js
import { renderWebComponentToString } from "/resources/assets/js/reactive/component/component.js";

const html = renderWebComponentToString(
  "rn-counter",
  `<button type="button">Count: 1</button>`,
  {
    props: { count: 1 },
    state: { count: 1 },
    hydrate: true
  }
);
```

### **Client**

```js
import {
  defineWebComponent,
  hydrateWebComponents
} from "/resources/assets/js/reactive/component/webComponent.js";

defineWebComponent(
  "rn-counter",
  {
    template(ctx) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = `Count: ${ctx.state.count ?? ctx.props.count ?? 0}`;
      return button;
    }
  },
  {
    props: {
      count: { type: Number, default: 0 }
    },
    shadow: false,
    hydrate: "auto"
  }
);

// After server HTML is in the DOM:
hydrateWebComponents(document);
```

### **What to expect**

* the browser upgrades `<rn-counter>`
* the runtime reads `props` and `state`
* auto hydration sees `data-rnr-ssr`
* `createComponent()` hydrates in place instead of replacing the HTML
* the component becomes interactive without a visible DOM reset

---

## **12.2 Example — Blade-backed SSR island**

### **Registration**

```js
import {
  defineBladeComponent,
  hydrateWebComponents
} from "/resources/assets/js/reactive/component/webComponent.js";

defineBladeComponent("rn-profile-card", "components.profile-card", {
  props: {
    user: "json"
  },
  shadow: false,
  hydrate: "auto",
  schedule: "raf"
});

hydrateWebComponents(document);
```

### **Server HTML**

```html
<rn-profile-card data-rnr-ssr>
  <article class="profile-card">
    <h2>Ada Lovelace</h2>
    <p>Mathematician</p>
  </article>

  <script type="application/json" data-rnr-props>
    {
      "props": {
        "user": {
          "name": "Ada Lovelace",
          "role": "Mathematician"
        }
      },
      "state": {
        "loaded": true
      }
    }
  </script>
</rn-profile-card>
```

### **What to expect**

On the first run:

* the view executes
* reactive dependencies are established
* existing DOM is kept
* directives are bound in place
* `rnr:hydrated` fires

On later prop changes:

* the view re-executes
* the root’s children are morphed
* directives are rebound
* `rnr:rendered` fires

---

## **12.3 Example — Declarative Shadow DOM island**

### **Server**

```js
import { renderWebComponentToString } from "/resources/assets/js/reactive/component/component.js";

const html = renderWebComponentToString(
  "rn-avatar",
  `<img src="/images/ada.png" alt="Ada">`,
  {
    props: { src: "/images/ada.png", alt: "Ada" },
    hydrate: true,
    shadow: { mode: "open" }
  }
);
```

### **Client**

```js
import { defineWebComponent } from "/resources/assets/js/reactive/component/webComponent.js";

defineWebComponent(
  "rn-avatar",
  {
    template(ctx) {
      const img = document.createElement("img");
      img.src = ctx.props.src || "";
      img.alt = ctx.props.alt || "";
      return img;
    }
  },
  {
    props: {
      src: String,
      alt: String
    },
    shadow: true,
    hydrate: "auto"
  }
);
```

### **Why this example matters**

It demonstrates that the SSR story is not limited to light DOM.
The module can preserve and hydrate a shadow-root island too.

---

## **12.4 Example — Streamed HTML chunk upgrade**

```js
import {
  defineBladeComponent,
  hydrateWebComponents
} from "/resources/assets/js/reactive/component/webComponent.js";

defineBladeComponent("rn-feed-item", "components.feed-item", {
  props: {
    item: "json"
  },
  shadow: false,
  hydrate: "auto"
});

const container = document.getElementById("stream-target");

container.insertAdjacentHTML("beforeend", `
  <rn-feed-item data-rnr-ssr>
    <article>Server item...</article>
    <script type="application/json" data-rnr-props>
      {"props":{"item":{"title":"Server item"}}}
    </script>
  </rn-feed-item>
`);

hydrateWebComponents(container);
```

### **Why this is useful**

This is the intended deterministic-upgrade path for streamed or incrementally injected DOM.

---

# **13. Edge Cases and Gotchas**

| Symptom                                                                             | Real cause                                                                             | Fix                                                                                  |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| SSR HTML gets replaced instead of hydrated                                          | no marker, no payload hydrate hint, and no meaningful existing children                | add `data-rnr-ssr`, or use `hydrate: "always"` only when markup is guaranteed        |
| auto hydration happens when you expected a fresh client render                      | existing children counted as meaningful SSR content                                    | set `hydrate: false` or start from an empty host                                     |
| payload disappears during debugging                                                 | `consumeSSRProps` defaults to `true`                                                   | set `consumeSSRProps: false`                                                         |
| `hydrateWebComponents()` runs but nothing upgrades                                  | the selector did not match, or the tag was never defined                               | define the tag first, or widen `selector`                                            |
| `hydrateWebComponents({ waitForDefine: true })` resolves before the UI looks “done” | it waits for upgrade attempts, not for async Blade completion                          | treat it as an upgrade barrier, not a full render-complete signal                    |
| Blade rerender output becomes `[object Object]`                                     | Blade mode stringifies non-layout object results                                       | return HTML strings, or layout objects of the supported `{ layout, sections }` shape |
| `compileSlots: true` did not affect Blade-rendered content                          | Blade content is already compiled automatically; `compileSlots` targets host/light DOM | leave it off unless you specifically need host light-DOM compilation                 |
| manual slots seem missing during hydration                                          | the runtime intentionally skips manual slot extraction while hydrating                 | prefer native slots in shadow mode, or design light-DOM SSR carefully                |
| shadow SSR with custom `rootAttr` behaves strangely                                 | client runtime only treats `[data-rnr-root]` as canonical                              | keep the default root marker                                                         |

---

# **14. Performance Notes**

SSR and hydration are about correctness first, but the file makes several performance-conscious choices.

### **What is optimized here**

* **Blade internals are lazy-loaded** — no eager cost unless view mode is used
* **hydration avoids unnecessary DOM replacement** on the first SSR pass
* **`hydrateWebComponents()` batches upgrade work** to avoid long tasks
* **Blade later updates morph only root children**
* **existing engine instances are reused** through a global cache when you do not provide one manually

### **What still costs real work**

* Blade mode re-executes the view on each reactive effect pass
* Blade mode recompiles directives after each morph
* streamed or chunked progressive hydration can trigger multiple compile passes
* large numbers of SSR islands still cost scan + upgrade time

### **Practical guidance**

* Prefer `hydrateWebComponents(container)` over rescanning the full document repeatedly
* Use light DOM for SSR islands that need simple inspection and interop
* Use shadow SSR only when encapsulation genuinely helps
* Keep first-pass SSR DOM close to the expected client shape to minimize later morph work

---

# **15. Security & Safety Notes**

SSR and Blade mode are the two places where HTML handling becomes most important.

## **15.1 Component-backed mode stays safer by default**

In `createComponent()`, plain string template results become **Text nodes**, not HTML.

That is a strong safe-by-default behavior.

## **15.2 Blade mode is HTML mode**

Blade mode turns rendered output into HTML via `String(res)`, parses it through a `<template>`, then morphs the root.

So Blade output should be treated as trusted view output.

## **15.3 SSR helper wraps HTML you already rendered**

`renderWebComponentToString(...)` wraps `innerHTML` as provided.

That means the helper is for **already-rendered trusted HTML**, not for sanitizing unknown input.

## **15.4 Suspense is not the same as component hydration**

The built-in suspense element also parses HTML strings, but that is its own async-boundary path.
Do not confuse it with the component-backed safe-string behavior.

> **Warning**
> When your pipeline involves Blade output or pre-rendered `innerHTML`, think in terms of trusted HTML contracts, not “safe text node” behavior.

---

# **16. Summary**

This chapter is the key to understanding why `webComponent.js` is more than a thin custom-elements wrapper.

It has a real isomorphic story:

* **server** emits an island
* **client** reads props and state
* **upgrade** can be forced deterministically
* **hydration** can preserve existing DOM
* **component-backed elements** pass SSR state into `createComponent()`
* **Blade-backed elements** can bind in place first, then morph later
* **shadow-root islands** are supported too

The most important takeaways are:

1. **SSR islands are explicit**
2. **hydration is evidence-driven by default**
3. **Blade mode has a distinct first-pass hydrate behavior**
4. **`hydrateWebComponents()` upgrades nodes; it does not itself render them**
5. **server helper + client runtime are designed to pair cleanly**

Once you understand that contract, the module’s SSR behavior becomes predictable instead of mysterious.

---

## **CHAPTER 7 COMPLETE**

Reply: “Begin Chapter 8” to continue.
