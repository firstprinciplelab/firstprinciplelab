# **RawNode Reactive — component/component.js Documentation**

## **CHAPTER 8 — Performance, Debugging, Security, Compatibility, FAQ & Reference Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This is the final chapter of the `resources/assets/js/reactive/component/component.js` documentation set.

The earlier chapters explained:

* what the module exports
* how the modern and compatibility runtimes differ
* how SSR and Web Components fit into the same public surface
* how to configure each runtime path correctly
* how to apply the APIs in real-world recipes

This chapter closes the loop with the practical material you need for production work:

* **performance characteristics**
* **optimization guidance**
* **debugging and troubleshooting**
* **security and safety notes**
* **runtime compatibility**
* **direct FAQ answers**
* **appendix reference tables**

The most important mindset for this final chapter is:

# **this module is powerful because it exposes multiple runtime models—but that also means you should debug, optimize, and secure each model on its own terms**

The modern fine-grained runtime, the compatibility rerender runtime, SSR string output, Web Components, and suspense boundaries do **not** all have the same costs, risks, or debugging surfaces.

That is why this chapter is organized by operational reality rather than by export name alone.

---

# **2. Performance Characteristics & Optimizations**

# **2.1 Real-World Complexity Guide**

The table below does not pretend every operation has a single perfect Big-O in isolation. Instead, it translates the implementation into the terms that matter during actual application work.

| Operation                                              | Real-world complexity                                                                   | What actually drives the cost                                          |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `createComponent(definition)`                          | effectively **O(1)**                                                                    | definition validation, scheduler helper creation, plugin hook dispatch |
| modern prop resolution in array mode                   | **O(number of declared props)**                                                         | copies only declared keys                                              |
| modern prop resolution in object-spec mode             | **O(spec keys + incoming keys)**                                                        | applies defaults/validators, then copies undeclared extras             |
| modern initial mount                                   | **O(rendered subtree + slot replacement + directive compile + optional style rewrite)** | template size, directive density, slot count, CSS length               |
| modern `instance.update(nextProps)`                    | **O(prop resolution + affected reactive consumers)**                                    | no full template rerun by default                                      |
| compatibility `handle.rerender()`                      | **O(full render output + DOM reconcile + compile pass)**                                | render cost, morph/replace cost, directive rebinding                   |
| compatibility `handle.setProps(patch)`                 | **O(full rerender path)**                                                               | shallow merge is cheap; rerender dominates                             |
| `html\`...`` first use of a template shape             | **O(template length + hole count)**                                                     | template planning and initial parse                                    |
| `html\`...`` repeated use of the same template shape   | cheaper than first use                                                                  | template plan is cached by template-string identity                    |
| `h(tag, props, ...children)`                           | **O(prop count + child count)**                                                         | event/bind shorthand translation and child appends                     |
| `compileAll(root, ...)`                                | **O(subtree size + advanced directive count)**                                          | subtree scan, registry compile, optional fallback binding              |
| `styleScope(css)` initial rewrite                      | **O(CSS text length)**                                                                  | selector rewriting and sheet/tag creation                              |
| `styleScope.mount(root)` after existing sheet is ready | near **O(1)** plus host work                                                            | attribute application or shadow attach dominates                       |
| `styleScope.update(nextCss)`                           | **O(new CSS length + mounted scope reuse work)**                                        | CSS rewrite plus shared sheet update                                   |
| `hydrateWebComponents(root, ...)`                      | **O(number of matched custom elements)**                                                | selector scan and upgrade scheduling                                   |
| `renderToString(view, options)`                        | **O(output string size + head/meta/link/preload count + CSS extraction)**               | HTML length dominates                                                  |
| `renderWebComponentToString(tag, innerHTML, options)`  | **O(innerHTML size + payload size)**                                                    | wrapper creation and JSON serialization                                |

---

# **2.2 Where the Hot Paths Really Are**

There are five hot zones in this module.

---

## **A. Initial template materialization**

The first time a template shape is used through `html`, the engine must:

* build the static plan
* parse the template skeleton
* locate attribute holes
* bind live holes
* schedule compile passes

Repeated calls with the same template shape are cheaper because the plan is cached.

### **Practical consequence**

Do not fear reusable templates. Reusing the same template shape is the intended fast path.

---

## **B. Directive compilation**

After mount, hydration, or manual subtree insertion, directive binding is one of the most expensive parts of the component layer.

This shows up in:

* modern component mount
* compatibility rerender
* manual `compileAll(...)`
* Blade-backed custom element rerenders
* suspense chunk application

### **Practical consequence**

Compile the **smallest subtree you actually changed**.

Do this:

```js
compileAll(cardBody, ctx);
```

Not this:

```js
compileAll(document.body, ctx);
```

unless you truly need to rescan the entire page.

---

## **C. Compatibility rerendering**

The compatibility runtime is intentionally more expensive for frequent small changes because it is rerender-oriented.

Every `setProps(...)` or `rerender()` can trigger:

* render callback execution
* DOM replacement or morphing
* directive recompilation

### **Practical consequence**

Do not use compatibility `setProps(...)` for high-frequency values like counters, clocks, cursor positions, or typing mirrors unless you specifically want the rerender model.

---

## **D. Scoped CSS rewriting**

Runtime CSS scoping is build-free, but it is not free.

The expensive part is:

* parsing and rewriting selector groups
* attaching constructable stylesheets or `<style>` fallback tags

### **Practical consequence**

Reuse scopes when you can, especially when many roots share the same CSS.

---

## **E. Web Component upgrade waves**

`hydrateWebComponents(...)` is intentionally chunked, but it still scales with the number of matched SSR islands.

### **Practical consequence**

Set a realistic `batchSize` for large streamed pages instead of relying on the default everywhere.

---

# **2.3 The Fastest Patterns in This Module**

These are the patterns that align best with the current implementation.

---

## **Pattern 1 — Prefer signals for frequently changing local values**

For a value that changes many times per second, the modern runtime is much cheaper than compatibility rerendering.

### **Good**

```js
const Counter = createComponent({
  name: "Counter",
  setup(ctx) {
    const count = ctx.signal(0);
    return { state: { count } };
  },
  template(ctx) {
    return html`<span>${ctx.state.count}</span>`;
  }
});
```

### **Avoid for hot values**

```js
const Counter = component("Counter", (props) => {
  return html`<span>${props.count}</span>`;
});

// then repeatedly:
handle.setProps({ count: next });
```

---

## **Pattern 2 — Batch multiple signal writes**

When several signals change together, batch them.

```js
import {
  signal,
  batch
} from "/resources/assets/js/reactive/component/component.js";

const first = signal("Ada");
const last = signal("Lovelace");
const role = signal("Mathematician");

batch(() => {
  first.set("Grace");
  last.set("Hopper");
  role.set("Computer Scientist");
});
```

### **Why**

`batch(...)` reduces redundant downstream propagation waves.

---

## **Pattern 3 — Rebind only the subtree you inserted**

If you manually insert HTML into a dashboard card, compile that card, not the whole app.

```js
import {
  compileAll
} from "/resources/assets/js/reactive/component/component.js";

cardBody.innerHTML = `
  <button r-on:click="save">Save</button>
`;

compileAll(cardBody, {
  save() {
    console.log("saved");
  }
});
```

---

## **Pattern 4 — Reuse style scopes for repeated enhancement roots**

```js
import {
  styleScope
} from "/resources/assets/js/reactive/component/component.js";

const scope = styleScope(`
  .notice { padding: 1rem; border: 1px solid #ccc; }
`, {
  name: "Notice"
});

scope.mount(rootA);
scope.mount(rootB);
scope.mount(rootC);
```

### **Why**

One scope id and one stylesheet path are generally cheaper than generating many unique CSS strings per instance.

---

## **Pattern 5 — Tune `hydrateWebComponents()` for large pages**

```js
import {
  hydrateWebComponents
} from "/resources/assets/js/reactive/component/component.js";

hydrateWebComponents(document, {
  batchSize: 32
});
```

### **Why**

Smaller chunks can keep upgrade waves responsive on pages with many SSR islands.

---

# **2.4 Avoid This**

These patterns work against the module’s design.

| Avoid this                                                                               | Why it hurts                                                                 |
| ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| using compatibility `setProps(...)` for rapid-fire updates                               | full rerender cost dominates                                                 |
| rebuilding unique scoped CSS text per instance unnecessarily                             | stylesheet churn increases                                                   |
| calling `compileAll(document, ...)`                                                      | current runtime ignores `Document` roots and large rescans are costly anyway |
| forcing `hydrate: "always"` on DOM that does not actually match the intended live output | hydration bugs become harder to diagnose                                     |
| reading `ctx.props.foo` once and expecting `instance.update(...)` to refresh the DOM     | modern runtime does not rerun the template by default                        |
| generating huge numbers of anonymous scoped plugins without disposing them               | plugin scope bookkeeping accumulates                                         |

---

# **2.5 Memory Considerations**

| Area                    | Memory behavior                                             | Recommendation                                                                         |
| ----------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `html()` template plans | cached by template-string identity                          | reuse template shapes rather than generating many equivalent literal forms dynamically |
| plugin scope            | global/scoped plugin metadata persists until removed        | dispose scoped plugins when you no longer need them                                    |
| style scopes            | sheets/tags are ref-counted and reused                      | prefer stable CSS text and shared scopes                                               |
| compatibility instances | root → instance bookkeeping persists until unmount          | unmount roots you no longer use                                                        |
| Web Component devtools  | extra counters and tracking exist when `devtools !== false` | disable in production when you do not need tooling                                     |
| SSR payload scripts     | can remain in DOM unless consumed                           | keep `consumeSSRProps: true` when possible                                             |

---

# **3. Debugging & Troubleshooting**

# **3.1 First Things to Inspect**

When something behaves strangely, do not start with internals. Start with the public state the module actually exposes.

---

## **Modern runtime inspection**

```js
const inst = App.mount(root, { title: "Hello" });

console.log("element:", inst.el);
console.log("ctx name:", inst.ctx.name);
console.log("mounted:", inst.ctx.isMounted());
console.log("props:", inst.ctx.props);
console.log("state:", inst.ctx.state);
console.log("methods:", inst.ctx.methods);
```

### **What this tells you**

* whether the instance thinks it mounted
* what the current resolved props are
* whether `setup()` actually populated state/methods

---

## **Compatibility runtime inspection**

```js
const handle = mount(App, "#app", {
  props: { title: "Hello" }
});

console.log("root:", handle.root);
console.log("ctx:", handle.context);
console.log("props:", handle.context.props);
console.log("priority:", handle.context.priority);
```

### **Why this matters**

The compatibility runtime uses a different context shape. Inspect the returned handle directly instead of assuming modern `ctx` semantics.

---

## **Custom element inspection**

```js
const el = document.querySelector("rn-counter");

console.log("attribute count:", el.getAttribute("count"));
console.log("property count:", el.count);

el.addEventListener("rnr:mounted", () => {
  console.log("mounted");
});

el.addEventListener("rnr:updated", (e) => {
  console.log("updated:", e.detail);
});
```

### **Why this matters**

Web Component state is often easiest to reason about through:

* reflected attributes
* generated instance properties
* host events

---

## **Compatibility local bus inspection**

```js
const handle = mount(App, "#app", { props: { title: "Hello" } });

handle.on("onDirectivePass", (payload) => {
  console.log("directive pass:", payload);
});

handle.on("onBeforeUnmount", (payload) => {
  console.log("before unmount:", payload);
});
```

This is often the fastest way to see where a compatibility mount flow is stalling.

---

# **3.2 Structured Troubleshooting Matrix**

| Symptom                                                                  | Likely cause                                                                           | Fix                                                                                                       |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `"[createComponent] mount() requires a DOM"`                             | you called a DOM mount API on the server or before a browser DOM exists                | use `renderToString(...)` on the server, or guard mount calls until the DOM exists                        |
| `"[component.mount] invalid mount target"`                               | selector matched nothing or you passed a non-element                                   | ensure the root exists before calling `mount(...)`                                                        |
| `"[component.mount] expected a ComponentFactory created by component()"` | you passed a modern `createComponent(...)` factory into compatibility `mount(...)`     | call `Factory.mount(...)` for modern factories                                                            |
| `instance.update(...)` changed props but not the DOM                     | your template took a snapshot instead of a reactive read                               | use `ctx.props` inside a function hole or reactive binder                                                 |
| a plain string rendered as text instead of HTML                          | you are in the modern runtime, where plain strings become text nodes                   | return DOM/`html\`...`` instead of raw strings when you need markup                                       |
| untrusted content became HTML                                            | you returned a string in a compatibility render or string-based SSR path               | treat strings as trusted markup only in those paths, or route content through escaped `html()` text holes |
| `compileAll(document, ctx)` did nothing                                  | current runtime expects an `Element` or `DocumentFragment`, not `Document`             | use `document.body` or a specific container element                                                       |
| `false` appeared in the DOM                                              | `false` is stringified in this layer                                                   | use `null` or `undefined` to render nothing                                                               |
| custom element prop changed but attribute did not                        | prop schema did not set `reflect: true`                                                | add `reflect: true` to that prop                                                                          |
| custom element did not hydrate existing SSR markup                       | hydration auto-detection found no SSR marker/payload/meaningful children               | include `data-rnr-ssr`, SSR payload markup, or use the appropriate hydrate mode                           |
| `hydrateWebComponents(...)` returned `undefined`                         | `waitForDefine` defaults to `false`                                                    | pass `{ waitForDefine: true }` if you need a Promise                                                      |
| compatibility `onMounted` fired more than once                           | compatibility mount calls it after each render cycle                                   | guard it in userland if you need one-time behavior                                                        |
| `slot(...)` returned an empty host immediately                           | `slot(...)` mounts on the next microtask                                               | wait a microtask, or use explicit mount handles instead                                                   |
| signal cleanup did not run                                               | you returned a cleanup function from an effect instead of using the provided registrar | register cleanup with the effect callback argument or `onCleanup(...)`                                    |
| style scoping did not apply in a modern component                        | the template root was not an `Element`, or SSR/client scope assumptions did not match  | return an element root or mount a scope manually                                                          |
| compatibility local plugin hooks seemed duplicated                       | `handle.plugin(plugin)` stores the plugin object and also subscribes its methods       | use `handle.on(name, fn)` when you want single-subscription semantics                                     |
| a Blade-backed custom element kept rerendering unexpectedly              | a reactive prop bag changed and retriggered the view effect                            | inspect which props are reactive and whether morphing is being driven by frequent external writes         |

---

# **3.3 Console Messages You Can Rely On**

These messages are especially useful in development because they come from real error paths.

| Message                                                                | When it appears                                    |
| ---------------------------------------------------------------------- | -------------------------------------------------- |
| `[createComponent] definition object is required`                      | invalid or missing modern component definition     |
| `[createComponent] "<Name>" requires a template(ctx)`                  | `template` missing or not a function               |
| `[createComponent] invalid prop "<key>" in "<name>"`                   | object-spec prop validator returned non-`true`     |
| `[component.mount] invalid mount target`                               | bad selector/element in compatibility mount        |
| `[component.mount] expected a ComponentFactory created by component()` | wrong factory type passed into compatibility mount |
| `[webComponent:<tag>] mount failed`                                    | component-backed custom element mount failed       |
| `[webComponent:<tag>] blade mount failed`                              | Blade-backed custom element mount failed           |

Modern component errors are also logged as:

```js
[ComponentName] <error>
```

after local error hooks and plugin error hooks are attempted.

---

# **3.4 Observable Lifecycle Hooks and Events**

There are several different observability surfaces in this module. Keeping them separate makes debugging much easier.

---

## **Modern component lifecycle callbacks**

These are registered on `ctx` inside the modern runtime.

| Hook                     | When it runs                                                      |
| ------------------------ | ----------------------------------------------------------------- |
| `ctx.onMount(fn)`        | after attach/hydrate and directive compilation complete           |
| `ctx.onUnmount(fn)`      | during modern teardown                                            |
| `ctx.onBeforeUpdate(fn)` | right before `instance.update(nextProps)` writes the new prop bag |
| `ctx.onUpdate(fn)`       | right after the new prop bag is written                           |
| `ctx.onError(fn)`        | when an error is bubbled through the modern runtime               |

---

## **Compatibility local bus events**

These are observed through `handle.on(name, fn)`.

| Event             | Status                                                         | Meaning                                       |
| ----------------- | -------------------------------------------------------------- | --------------------------------------------- |
| `onDirectivePass` | confirmed                                                      | start/end of the compatibility directive pass |
| `onBeforeHydrate` | confirmed                                                      | before compatibility hydration path           |
| `onError`         | confirmed                                                      | async setup/render rejection path             |
| `onBeforeUnmount` | confirmed                                                      | compatibility unmount start                   |
| `onUnmounted`     | confirmed                                                      | compatibility unmount end                     |
| `onHydrated`      | intended but not reliably observed in the current adapter path | after hydration                               |
| `onMorphStart`    | intended but not reliably observed in the current adapter path | before morph                                  |
| `onMorphEnd`      | intended but not reliably observed in the current adapter path | after morph                                   |

---

## **Custom element host events**

These are real DOM `CustomEvent`s dispatched from the element.

| Event              | Mode                                       | Meaning                             |
| ------------------ | ------------------------------------------ | ----------------------------------- |
| `rnr:connected`    | all Web Component modes                    | host connected and setup started    |
| `rnr:mounted`      | component-backed and Blade-backed elements | initial live mount completed        |
| `rnr:updated`      | component-backed elements                  | prop push/update completed          |
| `rnr:hydrated`     | Blade-backed mode                          | existing SSR DOM was bound in place |
| `rnr:rendered`     | Blade-backed mode                          | morph/render cycle completed        |
| `rnr:disconnected` | all Web Component modes                    | host disconnected and teardown ran  |

---

## **Suspense element events**

| Event                   | Meaning                          |
| ----------------------- | -------------------------------- |
| `rnr:suspense:pending`  | async work began                 |
| `rnr:suspense:resolved` | final async resolution completed |

> **Note**
>
> The current suspense implementation does not expose a separate normalized public error event.

---

## **Internal tooling event**

When Web Component devtools are enabled, internal tooling may also observe:

```js
window.addEventListener("rnr:wc:devtools", ...)
```

Treat that as tooling-oriented, not as your primary app contract.

---

# **4. Security & Safety Notes**

# **4.1 Safe Defaults in This Module**

A lot of the module’s day-to-day safety comes from choosing the safer default behavior up front.

| Surface                                       | Safe default                                                     |
| --------------------------------------------- | ---------------------------------------------------------------- |
| `html()` text holes                           | escaped text unless you deliberately insert DOM/raw HTML objects |
| `h()` primitive children                      | escaped text via `String(...)`                                   |
| modern component plain string return          | becomes a **Text node**, not parsed HTML                         |
| `renderWebComponentToString()` payload script | JSON is safely escaped for script embedding                      |
| `renderToString()` default JSON serializer    | escapes `<`, `-->`, `U+2028`, `U+2029`                           |

These defaults are a big part of why the modern runtime is the safest place to start.

---

# **4.2 The High-Risk Paths**

The riskiest paths in this module all have one thing in common:

# **they treat strings as HTML**

That happens here:

| Path                                                      | Why it is risky                                              |
| --------------------------------------------------------- | ------------------------------------------------------------ |
| compatibility `component(... )` render returning a string | compatibility mount parses it through `<template>.innerHTML` |
| non-legacy `renderToString()` string-producing view path  | your returned string becomes output HTML directly            |
| Blade-backed custom element rendering                     | view output becomes HTML and is morphed into the DOM         |
| suspense module/view renderers                            | returned strings become HTML content                         |
| `renderWebComponentToString(tag, innerHTML, ...)`         | `innerHTML` is assumed to already be trusted rendered markup |

> **Warning**
>
> Never feed untrusted user input directly into those string-based paths.

---

# **4.3 The Single Biggest Security Rule**

Use the modern runtime and escaped text holes whenever possible.

### **Safer**

```js
template(ctx) {
  return html`<p>${ctx.props.message}</p>`;
}
```

### **Riskier**

```js
component("Legacy", (props) => {
  return `<p>${props.message}</p>`;
});
```

The first path makes the string text.
The second path creates HTML.

That distinction matters.

---

# **4.4 Hardening Matrix**

| Surface                                    | Risk                                                  | Recommended hardening                                                         |
| ------------------------------------------ | ----------------------------------------------------- | ----------------------------------------------------------------------------- |
| modern `html()`/`h()` usage                | low by default                                        | keep using text holes and signal getters rather than string concatenation     |
| compatibility render strings               | DOM injection/XSS if input is untrusted               | use `html\`...`` or sanitize/escape inputs before producing strings           |
| `renderToString()` non-legacy path         | raw HTML output if view returns unsanitized strings   | treat the returned string as final HTML; sanitize earlier                     |
| custom `serialize()` in `renderToString()` | script-breakout risk if serializer is unsafe          | only return safe JSON text                                                    |
| `renderWebComponentToString()` inner HTML  | island wrapper does not sanitize your markup          | pre-render or sanitize before wrapping                                        |
| custom element reflected props             | sensitive values may end up as visible DOM attributes | do not use `reflect: true` for secrets/tokens                                 |
| `compileAll()` on external markup          | directives/events can become active in live DOM       | only compile trusted subtrees and trusted contexts                            |
| Blade/view mode                            | string HTML is morphed repeatedly                     | keep template data escaped/sanitized before render time                       |
| strict CSP with SSR                        | inline scripts/styles may be blocked                  | provide `nonce`, avoid inline critical CSS when CSP forbids nonce-less styles |

---

# **4.5 CSP Notes**

The module has useful CSP support, but it is not uniform across all paths.

### **What supports a nonce directly**

* `renderToString(..., { nonce })` applies the nonce to:

  * the `#rnr-data` JSON script
  * the inline bootstrap script
* `styleScope(..., { nonce })` applies the nonce to runtime `<style>` fallback tags

### **Important caveat**

`inlineCriticalCss: true` in `renderToString()` generates:

```html
<style data-rn-critical>...</style>
```

without a nonce.

> **Warning**
>
> If your CSP requires nonce-bearing styles, keep:
>
> ```js
> inlineCriticalCss: false
> ```
>
> unless you are intentionally allowing that inline style block.

---

# **4.6 Event Interception Pitfall in SSR Pages**

The page-level SSR output from `renderToString()` includes an inline event-capture stub intended to buffer user interaction until hydration.

That is useful, but it means:

* there is extra inline script behavior on the page
* strict CSP must be configured correctly
* global capture listeners from other libraries may interact with it

### **Recommendation**

Test SSR pages that combine:

* analytics capture
* third-party event delegation
* strict CSP
* island hydration

especially when the page is interactive before full client boot.

---

# **5. Compatibility**

# **5.1 Environment Matrix**

| Export family                               | Safe to import on server?     | Callable on server?             | Browser/host assumptions                                                                         |
| ------------------------------------------- | ----------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------ |
| `html`, `h`, `compileAll`                   | Yes                           | No practical DOM-free execution | need `document`, template parsing, tree walking, elements/fragments                              |
| `createComponent(...)` factory creation     | Yes                           | Yes                             | DOM only required later when `Factory.mount(...)` runs                                           |
| `Factory.mount(...)`                        | import-safe                   | No                              | needs live DOM, element or fragment target                                                       |
| compatibility `mount(...)` / `unmount(...)` | No practical server execution | No                              | browser DOM and real root element required                                                       |
| `styleScope(...)` creation                  | Yes                           | partially                       | DOM-free creation is possible, but real mounting needs document/shadow support depending on mode |
| `renderToString(...)`                       | Yes                           | Yes                             | designed for server/string rendering                                                             |
| `renderWebComponentToString(...)`           | Yes                           | Yes                             | pure string wrapper                                                                              |
| `defineWebComponent(...)`                   | Yes                           | browser only                    | needs `HTMLElement` and `customElements`                                                         |
| `createWebComponentClass(...)`              | Yes                           | browser-oriented                | returns a fallback `class {}` without DOM                                                        |
| `hydrateWebComponents(...)`                 | import-safe                   | browser only                    | requires `customElements.upgrade(...)` for eager upgrade behavior                                |
| `defineSuspenseElement(...)`                | import-safe                   | browser only                    | needs `HTMLElement`, `customElements`, DOM                                                       |
| `slot(...)`                                 | Yes                           | partially                       | returns a stub without `document`, but real usefulness is browser-only                           |

---

# **5.2 Browser Feature Assumptions**

| Feature                                        | Required?                                       | Used for                                            | Fallback / note                                      |
| ---------------------------------------------- | ----------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------- |
| ES modules / modern JS                         | effectively yes                                 | importing the public entry surface                  | this is a modern browser-first module                |
| `document` and standard DOM APIs               | yes for DOM builders/mounting                   | `html`, `h`, mount, compile, hydration              | server-safe import does not imply DOM-safe execution |
| `CustomEvent`                                  | yes for Web Component and suspense events       | host lifecycle events                               | broadly standard in modern browsers                  |
| `customElements`                               | yes for Web Components                          | definition and registration                         | without it, Web Component APIs cannot work           |
| `customElements.upgrade`                       | yes for eager `hydrateWebComponents()` behavior | SSR island upgrade                                  | when missing, eager upgrade helper is limited        |
| `attachShadow`                                 | only when shadow mode is enabled                | shadow-root custom elements and shadow style scopes | if you need light DOM, set `shadow: false`           |
| `adoptedStyleSheets` + `CSSStyleSheet.replace` | optional                                        | fast stylesheet mounting                            | falls back to real `<style>` tags                    |
| `requestAnimationFrame`                        | optional                                        | raf scheduling                                      | falls back to timers/microtasks where applicable     |
| `requestIdleCallback`                          | optional                                        | idle scheduling                                     | falls back safely                                    |
| `attachInternals` / `ElementInternals`         | optional                                        | form-associated custom elements                     | form features degrade gracefully when unavailable    |
| `template` element / `DocumentFragment`        | effectively yes                                 | DOM parsing, string-to-fragment conversion          | widely standard in modern browsers                   |

---

# **5.3 SSR and Node Behavior**

The entry module is intentionally import-safe across server and browser environments, but not every export is meaningful everywhere.

### **Safe SSR/server usage**

* `renderToString(...)`
* `renderWebComponentToString(...)`
* factory creation with `createComponent(...)`
* import-time access to the default export object

### **DOM-only usage**

* `html()`
* `h()`
* `compileAll()`
* `Factory.mount(...)`
* compatibility `mount(...)`
* Web Component registration and upgrade APIs

### **Special cases**

* `defineWebComponent(...)` returns `null` when no DOM is available
* `createWebComponentClass(...)` returns a fallback empty class without DOM
* `slot(...)` returns a stub object without `document`, but that is only a compatibility convenience, not real SSR rendering

> **Tip**
>
> “Safe to import” is not the same as “safe to execute.”
>
> Keep SSR code on the string-rendering side of the API unless you know you have a real DOM.

---

# **5.4 RawNode / WordPress / CMS Integration Notes**

This module is especially friendly to build-free environments, but there are a few practical constraints.

---

## **Use ES modules or the browser global bridge**

You can either:

* import from the entry module directly in a `<script type="module">`
* or import it once and use the guarded browser-global attach:

  * `globalThis.RawNodeReactive.component`

That fits well in:

* RawNode view pages
* WordPress themes
* CMS-managed progressive enhancement pages
* non-bundled dashboards

---

## **Compile or hydrate after late HTML insertion**

If a CMS or plugin injects HTML after load:

* use `compileAll(...)` for directive-bearing ordinary DOM
* use `hydrateWebComponents(...)` for SSR island markup

Do not assume late HTML becomes interactive by itself.

---

## **Be explicit about asset paths in Blade/view mode**

Blade-backed custom elements rely on the view engine and view loader being available in the browser runtime.

That means your environment must correctly serve whatever those pieces need.

This is especially important when:

* moving between local and production paths
* integrating with CMS asset pipelines
* using non-standard base URLs

---

## **Test CSP early**

If your environment uses a strict CSP:

* pass `nonce` into SSR output where needed
* avoid nonce-less inline critical CSS when disallowed
* test Web Component and island hydration on real pages, not only in isolated dev pages

---

# **6. FAQ**

# **6.1 Should new components start with `createComponent(...)` or `component(...)`?**

Start with `createComponent(...)` for new work.

Use `component(...)` when you are preserving older authoring style or need compatibility bridging.

---

# **6.2 Why does `instance.update(...)` change props but not the DOM?**

Because the modern runtime does not rerun the template automatically.

Use reactive reads such as:

```js
${() => ctx.props.title}
```

or signal-driven state.

---

# **6.3 Can I pass a selector string to `Factory.mount(...)`?**

No.

Selector strings belong to compatibility `mount(...)`.

Modern `Factory.mount(...)` expects an `Element` or `DocumentFragment`.

---

# **6.4 Why does a string become text in one path and HTML in another?**

Because the runtimes are different.

* modern runtime plain strings → **Text nodes**
* compatibility runtime plain strings → **HTML fragments**
* string-based SSR paths → **HTML output**

This is one of the most important runtime differences in the module.

---

# **6.5 Can I use `renderToString()` with a modern `createComponent(...)` factory?**

Not as a general server renderer for that factory.

`renderToString()` is a string-oriented SSR API. It works best with:

* plain string-producing view functions
* legacy `component(...)` factories that return strings

---

# **6.6 Do I need to call `compileAll()` after every `html()` or `h()` call?**

Usually no.

`html()` and `h()` already defer their own compile passes.

Call `compileAll()` when you manually insert or mutate DOM outside those normal paths.

---

# **6.7 Can I hydrate custom elements after HTML is inserted later?**

Yes.

That is exactly what `hydrateWebComponents(root, options)` is for.

It is especially useful for:

* streamed SSR chunks
* CMS-inserted islands
* delayed DOM injection

---

# **6.8 Can I use `slot()` with a modern `createComponent(...)` factory?**

No.

`slot()` is a legacy compatibility helper built around compatibility `mount(...)`.

Use it only with factories created by `component(...)`.

---

# **6.9 How do I make a custom element prop reflect back to its attribute?**

Declare the prop with:

```js
reflect: true
```

Example:

```js
props: {
  count: {
    type: Number,
    default: 0,
    reflect: true
  }
}
```

---

# **6.10 Does `unmount()` remove DOM nodes?**

Do not rely on it for structural DOM removal.

The public contract is primarily about **teardown and disposal**:

* directive cleanup
* lifecycle cleanup
* style-scope cleanup
* mount bookkeeping cleanup

If you need the DOM removed, remove it explicitly.

---

# **6.11 Is `compileAll(document, ctx)` supported?**

Not in the current runtime contract.

Use:

* a specific `Element`
* `document.body`
* or a `DocumentFragment`

---

# **6.12 Should I use `reflect: true` for every Web Component prop?**

No.

Reflect only when it is useful for:

* styling
* SSR debugging
* host-state visibility
* interoperability with attribute-driven code

Do not reflect sensitive or noisy values unnecessarily.

---

# **7. Reference Appendix**

# **7.1 Glossary**

| Term                      | Meaning                                                                                                      |
| ------------------------- | ------------------------------------------------------------------------------------------------------------ |
| **modern runtime**        | the `createComponent(...).mount(...)` / `component(...).mount(...)` path with fine-grained updates           |
| **compatibility runtime** | the exported `mount(componentFactory, ...)` path with rerender/morph semantics                               |
| **children-only mount**   | modern mount mode that preserves the host element and replaces only its children                             |
| **hydration**             | attaching behavior to already existing SSR or pre-rendered DOM without rebuilding it first                   |
| **slot projection**       | the module’s runtime replacement of `<slot>` placeholders with provided nodes                                |
| **native slots**          | browser Shadow DOM slotting used by shadow-root Web Components                                               |
| **manual slots**          | host child extraction and explicit slot-bucket passing used in light-DOM/custom handling                     |
| **scope id**              | stable id used by runtime CSS scoping, typically through `data-rn-scope="..."`                               |
| **SSR payload**           | JSON embedded in `<script type="application/json" data-rnr-props>` for Web Component hydration               |
| **plugin scope**          | the current set of active plugins affecting component creation/mount/update behavior                         |
| **local mount bus**       | compatibility mount’s local event/plugin channel exposed through `handle.on(...)` and `handle.plugin(...)`   |
| **meaningful children**   | existing non-empty DOM children that can cause Web Component auto-hydration to treat the host as SSR content |

---

# **7.2 Event Names Emitted**

## **A. Web Component host events**

| Event              | Emitted by                           | Meaning                          |
| ------------------ | ------------------------------------ | -------------------------------- |
| `rnr:connected`    | Web Component / Blade-backed element | host connected and setup started |
| `rnr:mounted`      | Web Component / Blade-backed element | initial mount completed          |
| `rnr:updated`      | component-backed Web Component       | prop update completed            |
| `rnr:hydrated`     | Blade-backed element                 | SSR DOM was bound in place       |
| `rnr:rendered`     | Blade-backed element                 | morph/render cycle completed     |
| `rnr:disconnected` | Web Component / Blade-backed element | teardown completed               |

## **B. Suspense element events**

| Event                   | Meaning              |
| ----------------------- | -------------------- |
| `rnr:suspense:pending`  | async work started   |
| `rnr:suspense:resolved` | async work completed |

## **C. Compatibility local bus events**

| Event             | Meaning                          | Reliability                                                    |
| ----------------- | -------------------------------- | -------------------------------------------------------------- |
| `onDirectivePass` | directive pass start/end         | confirmed                                                      |
| `onBeforeHydrate` | before hydrate path              | confirmed                                                      |
| `onError`         | async setup/render error channel | confirmed                                                      |
| `onBeforeUnmount` | before teardown                  | confirmed                                                      |
| `onUnmounted`     | after teardown                   | confirmed                                                      |
| `onHydrated`      | after hydration                  | intended but not reliably observed in the current adapter path |
| `onMorphStart`    | before morph                     | intended but not reliably observed in the current adapter path |
| `onMorphEnd`      | after morph                      | intended but not reliably observed in the current adapter path |

## **D. Internal tooling event**

| Event             | Meaning                                                                |
| ----------------- | ---------------------------------------------------------------------- |
| `rnr:wc:devtools` | internal Web Component devtools update event when devtools are enabled |

---

# **7.3 Lifecycle Hooks**

## **Modern component context hooks**

| Hook                     | Register from                               | Purpose                        |
| ------------------------ | ------------------------------------------- | ------------------------------ |
| `ctx.onMount(fn)`        | `setup(ctx)` or elsewhere in modern context | after attach/hydrate + compile |
| `ctx.onUnmount(fn)`      | modern context                              | component teardown             |
| `ctx.onBeforeUpdate(fn)` | modern context                              | before prop replacement        |
| `ctx.onUpdate(fn)`       | modern context                              | after prop replacement         |
| `ctx.onError(fn)`        | modern context                              | local error handling           |

## **Compatibility context hooks**

| Hook                | Register from                  | Purpose                             |
| ------------------- | ------------------------------ | ----------------------------------- |
| `ctx.onMount(fn)`   | legacy render callback context | after compatibility render pipeline |
| `ctx.onUnmount(fn)` | compatibility context          | teardown                            |
| `ctx.onError(fn)`   | compatibility context          | error sink                          |

## **Plugin hooks actually emitted by the modern component runtime**

| Hook              | Meaning                           |
| ----------------- | --------------------------------- |
| `onBeforeCreate`  | factory creation                  |
| `onCreate`        | instance/context created          |
| `onAfterHydrate`  | hydration path finished           |
| `onAfterMountDom` | non-hydration DOM attach finished |
| `onMounted`       | mounted and compiled              |
| `onBeforeUpdate`  | before prop update                |
| `onUpdated`       | after prop update                 |
| `onBeforeUnmount` | before teardown                   |
| `onUnmounted`     | after teardown                    |
| `onError`         | error bridge                      |

## **Plugin hooks actually emitted by compatibility mount**

| Hook        | Meaning                              |
| ----------- | ------------------------------------ |
| `onCreate`  | compatibility context created        |
| `onMount`   | compatibility render/mount completed |
| `onUnmount` | compatibility teardown               |
| `onError`   | partial compatibility error bridge   |

---

# **7.4 Public State Shape Snapshots**

## **Modern mounted instance**

```js
{
  update(nextProps) { ... },
  unmount() { ... },
  get el() { ... },
  get ctx() { ... }
}
```

## **Modern component context**

```js
{
  name,
  uid,
  el,
  isMounted,      // signal-like getter
  props,          // getter-backed prop bag
  slots,
  state,
  methods,
  provide,
  inject,
  signal,
  computed,
  effect,
  memo,
  batch,
  onCleanup,
  onError,
  onMount,
  onUnmount,
  onBeforeUpdate,
  onUpdate,
  schedule
}
```

## **Compatibility mount handle**

```js
{
  root,
  context,
  dispose,
  rerender,
  setProps,
  plugin,
  on
}
```

## **Compatibility context**

```js
{
  name,
  id,
  root,
  props,
  slots,
  provide,
  use,
  onMount,
  onUnmount,
  onError,
  emit,
  on,
  schedule,
  priority
}
```

## **Web Component SSR payload**

```json
{
  "props": { "...": "..." },
  "state": { "...": "..." }
}
```

## **`renderToString()` non-legacy return shape**

```js
{
  html: "...",
  head: "...",   // optional
  css: "...",    // optional
  data: { ... }  // optional
}
```

## **`renderToString()` legacy component return shape**

```js
{
  html: "..."
}
```

---

# **7.5 Common Error and Warning Strings**

| String                                                                 | Meaning                                        |
| ---------------------------------------------------------------------- | ---------------------------------------------- |
| `[createComponent] definition object is required`                      | invalid modern definition                      |
| `[createComponent] "<Name>" requires a template(ctx)`                  | missing template                               |
| `[createComponent] mount() requires a DOM`                             | DOM-only mount attempted without a browser DOM |
| `[component.mount] invalid mount target`                               | root resolution failed                         |
| `[component.mount] expected a ComponentFactory created by component()` | wrong factory type for compatibility mount     |
| `[createComponent] invalid prop "<key>" in "<name>"`                   | prop validator warned                          |
| `[webComponent:<tag>] mount failed`                                    | component-backed custom element mount failed   |
| `[webComponent:<tag>] blade mount failed`                              | Blade-backed custom element mount failed       |

---

# **8. Final Summary**

`component/component.js` is best understood as a **public contract layer** over several focused runtimes:

* declarative DOM templating
* modern fine-grained components
* legacy compatibility components
* runtime CSS scoping
* SSR string rendering
* Web Component islands
* async suspense boundaries
* thin reactivity interop

That breadth is what makes the module powerful.

It is also why the right production mindset is:

### **pick the correct runtime model first**

### **configure it explicitly**

### **optimize it according to its actual hot paths**

### **debug it through the public state and events it really exposes**

### **treat string-to-HTML paths as trusted-input only**

If you do that, the module gives you a rare combination:

* build-free usage
* multiple rendering models
* SSR friendliness
* browser-native custom elements
* strong backward compatibility
* and a surprisingly small public mental surface once the runtime split is understood

That is the real shape of the module:

# **one entry surface, several intentional runtime contracts, all designed to stay additive rather than destructive**

---

**Documentation complete.**
