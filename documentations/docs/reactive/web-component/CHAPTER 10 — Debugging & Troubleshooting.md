# **RawNode Reactive — `webComponent.js` Documentation**

## **CHAPTER 10 — Debugging & Troubleshooting**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter is the practical debugging guide for `resources/assets/js/reactive/component/webComponent.js`.

It focuses on what you can actually observe at runtime:

* custom-element registration state
* lifecycle events
* prop parsing and reflection
* Shadow DOM / light DOM root behavior
* SSR payload and hydration decisions
* Blade view loading and render failures
* suspense pending/resolved behavior
* form-associated custom-element issues
* devtools/performance metadata

The module is intentionally defensive: many internal operations are wrapped in `try { ... } catch {}` blocks so failed cleanup, reflection, directive binding, or rendering work usually does **not** crash the whole page. That is good for resilience, but it also means debugging often requires listening to lifecycle events, checking the element class/registry, inspecting attributes and props, and watching console output for the few paths that explicitly log errors. Component-backed mount failures are logged as `[webComponent:<tag>] mount failed`, Blade mount failures are logged as `[webComponent:<tag>] blade mount failed`, and suspense render failures may reject internally without a dedicated `rnr:suspense:error` event.  

---

# **2. Debugging Philosophy**

The right debugging order for this module is:

```text
1. Is the tag defined?
2. Did the browser upgrade the element?
3. Did connectedCallback() run?
4. Which renderer mode is active?
5. Were props collected correctly?
6. Was hydration selected?
7. Did mount / render / morph / compile succeed?
8. Did cleanup run on disconnect?
```

Use this flow instead of jumping straight to the renderer.

Most issues in web components are not “render bugs.”
They are usually one of these:

* the tag was never registered
* the tag name is invalid
* Shadow DOM is hiding the rendered DOM from the place you are inspecting
* props were not declared, so accessors were never installed
* SSR payload was consumed before you inspected it
* `hydrateWebComponents()` scanned the wrong root or selector
* Blade view loading failed asynchronously
* suspense module export resolution did not find a callable function

---

# **3. Quick Diagnostic Checklist**

Use this when something “does not work” and you need a fast signal.

```js
import {
  getWebComponent,
  hydrateWebComponents
} from "/resources/assets/js/reactive/component/webComponent.js";

const tag = "rn-example";
const el = document.querySelector(tag);

console.log("class from helper:", getWebComponent(tag));
console.log("class from browser:", customElements.get(tag));
console.log("element exists:", !!el);
console.log("element upgraded:", el instanceof (customElements.get(tag) || HTMLElement));
console.log("attributes:", el ? Object.fromEntries([...el.attributes].map(a => [a.name, a.value])) : null);
console.log("shadow root:", el?.shadowRoot);
console.log("light DOM:", el?.innerHTML);

hydrateWebComponents(document, {
  selector: "[data-rnr-ssr], [data-rnr-hydrate]",
  waitForDefine: true,
  timeoutMs: 2000
}).then(() => {
  console.log("upgrade attempt finished");
});
```

## **What this tells you**

| Check                       | What it proves                                     |
| --------------------------- | -------------------------------------------------- |
| `getWebComponent(tag)`      | whether the module/browser registry has a class    |
| `customElements.get(tag)`   | whether the browser knows the tag                  |
| `el instanceof class`       | whether the element has upgraded                   |
| `el.shadowRoot`             | whether DOM may be inside open Shadow DOM          |
| `el.innerHTML`              | whether light DOM / SSR payload still exists       |
| `hydrateWebComponents(...)` | whether deterministic SSR upgrade finds your nodes |

`getWebComponent()` first checks the browser `customElements` registry and falls back to the module registry only when `customElements` is unavailable. `hydrateWebComponents()` scans `[data-rnr-ssr]` by default, can include the root element itself, de-duplicates matches, upgrades already-defined tags synchronously, and can optionally wait for future definitions with `customElements.whenDefined(...)`.  

---

# **4. Runtime Events You Can Listen To**

The generated custom elements emit several host-local lifecycle events.

These events are intentionally not global application events. Most of them use:

```js
bubbles: false
composed: false
```

That means you usually listen directly on the host element.

---

## **4.1 Component / Blade element lifecycle events**

| Event              | Renderer mode     | When it fires                                                  | Detail          |
| ------------------ | ----------------- | -------------------------------------------------------------- | --------------- |
| `rnr:connected`    | component + Blade | after host setup and mount start                               | `{ tag }`       |
| `rnr:mounted`      | component + Blade | after component mount or after async Blade bootstrap completes | none            |
| `rnr:updated`      | component only    | after a queued component prop update flushes                   | `{ props, ms }` |
| `rnr:hydrated`     | Blade only        | after first in-place SSR hydration pass                        | `{ ms }`        |
| `rnr:rendered`     | Blade only        | after Blade morph/render pass                                  | `{ ms }`        |
| `rnr:disconnected` | component + Blade | after teardown                                                 | none            |

The component-backed update event is dispatched after `handle.update(nextProps)` completes and includes the fresh props snapshot and measured duration. Blade mode instead dispatches `rnr:hydrated` on the first in-place hydration pass and `rnr:rendered` after later morph/render passes.  

---

## **4.2 Suspense events**

| Event                   | When it fires                                       | Detail             |
| ----------------------- | --------------------------------------------------- | ------------------ |
| `rnr:suspense:pending`  | after fallback is shown, before async work resolves | `{ view, module }` |
| `rnr:suspense:resolved` | after the final result/chunk has been applied       | `{ ms }`           |

Suspense observes `view`, `module`, `export`, `props`, `schedule`, and `mode`; every observed attribute change calls `__render()` again. The suspense runtime shows fallback content first, then loads `compileAll()` and the Live DOM adapter, resolves a Blade view or module renderer, applies the result, rebinds directives, updates perf metadata, and emits the resolved event.  

---

## **4.3 Event listener example**

```js
const el = document.querySelector("rn-profile-card");

for (const name of [
  "rnr:connected",
  "rnr:mounted",
  "rnr:updated",
  "rnr:hydrated",
  "rnr:rendered",
  "rnr:disconnected",
  "rnr:suspense:pending",
  "rnr:suspense:resolved"
]) {
  el.addEventListener(name, (event) => {
    console.log(name, event.detail || null);
  });
}
```

---

# **5. DevTools Event Stream**

`webComponent.js` includes a small zero-dependency devtools registry.

When enabled, the registry tracks instance metadata and emits a global event:

```text
rnr:wc:devtools
```

The event is dispatched on `window`.

---

## **5.1 Listen to web-component devtools events**

```js
window.addEventListener("rnr:wc:devtools", (event) => {
  const { type, rec } = event.detail;

  console.log("[web-component devtools]", type, {
    id: rec.id,
    tag: rec.tag,
    mode: rec.mode,
    mountCount: rec.mountCount,
    updateCount: rec.updateCount,
    renderCount: rec.renderCount,
    lastUpdateMs: rec.lastUpdateMs,
    lastRenderMs: rec.lastRenderMs,
    props: rec.props,
    state: rec.state
  });
});
```

## **5.2 Event types**

| Type         | Meaning                                                      |
| ------------ | ------------------------------------------------------------ |
| `register`   | an instance was registered or refreshed in devtools metadata |
| `update`     | perf/props/state metadata changed                            |
| `unregister` | an instance disconnected and was removed from the registry   |

The devtools metadata includes instance id, tag, creation time, mount/update/render counters, last update/render timing, props, state, and mode. Regular elements use mode `"component"` or `"blade"`; suspense uses mode `"suspense"`.  

> **Tip**
> Set `devtools: false` only after you are done debugging. The default devtools stream is one of the easiest ways to confirm whether an element is mounting, updating, rendering, and disconnecting.

---

# **6. Troubleshooting Matrix**

## **6.1 Registration and upgrade problems**

| Symptom                                       | Likely cause                                                 | How to confirm                                      | Fix                                             |
| --------------------------------------------- | ------------------------------------------------------------ | --------------------------------------------------- | ----------------------------------------------- |
| `defineWebComponent()` throws: tag is invalid | tag does not contain a dash                                  | check the exact tag string                          | rename `card` to `rn-card`                      |
| `defineWebComponent()` returns `null`         | no browser DOM is available                                  | run `typeof window`, `typeof document`              | only call it in browser activation code         |
| `customElements is not available`             | browser/runtime lacks Custom Elements registry               | run `typeof customElements`                         | use a supported browser/runtime                 |
| second registration appears ignored           | tag was already defined                                      | compare return value with `customElements.get(tag)` | first registration wins; avoid redefining       |
| SSR element stays inert                       | tag is not defined before upgrade attempt                    | `customElements.get(tag)` returns `undefined`       | import/register the element before hydration    |
| `hydrateWebComponents()` does nothing         | no matching selector or unsupported `customElements.upgrade` | test `root.querySelectorAll("[data-rnr-ssr]")`      | use correct root/selector and define tags first |

`defineWebComponent()` validates the dash requirement, returns `null` in non-DOM environments, throws if `customElements` is unavailable, returns an existing class when already defined, and otherwise calls `customElements.define(...)`. 

---

## **6.2 Component input problems**

| Symptom                                                                               | Likely cause                                 | How to confirm                                            | Fix                                                         |
| ------------------------------------------------------------------------------------- | -------------------------------------------- | --------------------------------------------------------- | ----------------------------------------------------------- |
| `TypeError: expects a createComponent() factory or a {template(ctx){...}} definition` | component-backed mode received invalid input | inspect `componentOrDefinition`                           | pass a `.mount()` factory or an object with `template(ctx)` |
| component never mounts                                                                | `template` missing or not a function         | `typeof definition.template`                              | add a valid template function                               |
| Blade element ignores component factory                                               | `options.view` is set                        | check `options.view`                                      | choose either component mode or Blade mode                  |
| mount fails but page does not crash                                                   | mount error was caught and logged            | browser console shows `[webComponent:<tag>] mount failed` | fix template/factory/runtime issue                          |

The class factory selects Blade mode when `options.view` is a non-empty string. Otherwise it requires either a `.mount()` component factory or an object with `template(ctx)` and wraps the latter through `createComponent(...)`. 

---

## **6.3 Props and attributes problems**

| Symptom                                              | Likely cause                                               | How to confirm                                       | Fix                                                |
| ---------------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------- | -------------------------------------------------- |
| `el.foo = ...` does not update UI                    | `foo` was not declared in `props`                          | inspect `Object.getOwnPropertyDescriptor(el, "foo")` | add `foo` to `options.props`                       |
| attribute changes do not update prop                 | attribute name does not match normalized/kebab/`attr` name | inspect `RawElement.observedAttributes`              | use correct attribute name or set `attr`           |
| prop updates do not reflect to HTML                  | `reflect: true` missing                                    | inspect prop definition                              | set `reflect: true`                                |
| boolean attribute removal gives `false`, not default | runtime boolean parser treats absence as false on changes  | remove attribute and inspect `el.enabled`            | set prop explicitly if you want a default restored |
| JSON prop becomes `undefined` / default              | invalid JSON attribute                                     | try `JSON.parse(attributeValue)`                     | provide valid JSON or use JS property assignment   |
| custom parser failure silently falls back            | `parse()` threw                                            | temporarily wrap parser with logging                 | fix parser or provide safe default                 |

Declared props become real instance properties in the constructor. Initial props are collected from defaults, attributes, SSR payload props, and pending JS property writes. Runtime component-backed writes update `__rnrProps`, optionally reflect attributes, sync form state, and queue a microtask update.  

---

## **6.4 Shadow DOM and styling problems**

| Symptom                                           | Likely cause                                                                  | How to confirm           | Fix                                                                             |
| ------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------- |
| rendered DOM “missing” in Elements panel          | default open Shadow DOM is active                                             | inspect `el.shadowRoot`  | look inside shadow root or set `shadow: false`                                  |
| suspense renders in light DOM unexpectedly        | suspense defaults to `shadow: false`                                          | inspect `el.shadowRoot`  | pass `defineSuspenseElement("rn-suspense", { shadow: true })`                   |
| styles do not affect slotted light DOM            | Shadow DOM style scoping does not style external slotted content the same way | inspect slot placement   | style slotted content from host/page or use `::slotted(...)` in supported cases |
| cannot inspect closed shadow root                 | `shadow: { mode: "closed" }`                                                  | `el.shadowRoot === null` | use open shadow while debugging                                                 |
| styleScope behavior differs in closed shadow mode | closed mode uses direct `<style>` injection                                   | inspect option           | prefer open shadow if you need normal styleScope behavior                       |

Regular web components default to open Shadow DOM because `normalizeShadowOption(options.shadow)` treats `undefined` like enabled/open. Suspense intentionally passes `false` as the default when `options.shadow` is omitted. Closed shadow roots are handled specially: the web component host directly appends a `<style>` tag to the private shadow root instead of using the normal `styleScope().mount(...)` path.  

---

## **6.5 SSR and hydration problems**

| Symptom                                                     | Likely cause                                                          | How to confirm                                              | Fix                                                                                   |
| ----------------------------------------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| SSR HTML is replaced instead of hydrated                    | hydration evidence missing or `hydrate: false`                        | inspect host attrs and options                              | add `data-rnr-ssr`, `data-rnr-hydrate`, meaningful children, or use `hydrate: "auto"` |
| hydration happens when you expected client render           | existing meaningful children triggered auto hydration                 | inspect host/root children before connect                   | set `hydrate: false`                                                                  |
| payload disappeared                                         | `consumeSSRProps` defaults to `true`                                  | inspect before/after connect                                | set `consumeSSRProps: false` while debugging                                          |
| payload props do not apply                                  | invalid JSON or wrong script/template marker                          | inspect payload node selector                               | use `script[type="application/json"][data-rnr-props]` or `template[data-rnr-props]`   |
| streamed elements remain plain DOM                          | `hydrateWebComponents()` scanned wrong container                      | log `container.querySelectorAll("[data-rnr-ssr]")`          | call `hydrateWebComponents(container)` after insertion                                |
| `waitForDefine` resolves but Blade UI is not fully rendered | it waits for upgrade attempts, not full Blade async render completion | listen for `rnr:mounted`, `rnr:hydrated`, or `rnr:rendered` | use lifecycle events as render-completion signals                                     |

`hydrateWebComponents()` is an upgrade helper, not a renderer. It upgrades matching nodes so their normal `connectedCallback()` can run and decide whether to hydrate. Its default selector is `[data-rnr-ssr]`, which matches the SSR helper’s emitted marker when hydration is enabled.  

---

## **6.6 Blade mode problems**

| Symptom                                                | Likely cause                                                        | How to confirm                                                    | Fix                                                           |
| ------------------------------------------------------ | ------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------- |
| Blade element logs `blade mount failed`                | lazy import, engine, view loading, or render error                  | inspect browser console                                           | verify `Engine.js`, `ViewLoader.js`, and view path            |
| view not found                                         | `ViewLoader.loadView(viewName)` could not resolve AOT/JIT candidate | check normalized view name                                        | use dot/slash-safe view names and ensure file exists          |
| Blade rerenders but DOM does not match expected output | view returns non-string object that is not supported layout shape   | log view result                                                   | return HTML string or supported `{ layout, sections }` object |
| `rnr:hydrated` never fires                             | Blade mode did not choose hydration on first pass                   | inspect `data-rnr-ssr`, meaningful children, and `hydrate` option | add SSR evidence or use correct hydration config              |
| `rnr:rendered` fires repeatedly                        | reactive dependencies are changing repeatedly                       | log prop writes and view data                                     | reduce write frequency or move hot state to component mode    |

Blade mode lazy-loads reactivity, `compileAll`, the Live DOM adapter, the Blade engine, and the view loader. The `ViewLoader` normalizes view names, tries an AOT import base first when configured, then falls back to fetching and compiling template files from `/resources/views/...`; if no source is found, it throws `[ViewLoader] View '<name>' not found.`  

---

## **6.7 Suspense problems**

| Symptom                                      | Likely cause                                         | How to confirm                                              | Fix                                                    |
| -------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------ |
| fallback stays forever                       | module import/view execution is unresolved or failed | listen for `rnr:suspense:resolved`; inspect Network/console | verify `module`, `view`, and export path               |
| wrong export is called                       | `export` attr is preference, not strict-only         | inspect module exports                                      | export the named function, or use `default` / `render` |
| both `view` and `module` set, module ignored | suspense prioritizes `view`                          | inspect attributes                                          | use one renderer source per suspense host              |
| streamed output duplicates or accumulates    | `mode="append"` appends chunks                       | inspect `mode` attr                                         | use default morph mode when replacing UI               |
| invalid JSON `props` ignored                 | `safeJsonParse` fallback                             | run `JSON.parse(el.getAttribute("props"))`                  | fix JSON syntax                                        |
| no error event fires                         | module has no built-in `rnr:suspense:error` event    | inspect implementation/event list                           | wrap renderer logic or build external error UI         |

Suspense resolves module renderers by dynamically importing the `module` attribute and then trying `mod[exportName]`, `mod.default`, or `mod.render`. If it cannot find a callable function, it throws an error inside the async render path. It supports streamed `AsyncIterable` output and rebinds directives after each applied chunk.  

---

## **6.8 Form-associated element problems**

| Symptom                                | Likely cause                                            | How to confirm                                             | Fix                                   |
| -------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------- |
| form submission does not include value | browser lacks `ElementInternals`, or host has no `name` | inspect `el.__rnrInternals` only in dev, check `name` attr | use supported browser and add `name`  |
| submitted value is `[object Object]`   | no custom serializer for object value                   | inspect `FormData` output                                  | provide `formValueSerializer`         |
| reset does not restore expected value  | default missing for `formValueProp`                     | inspect prop definition                                    | define a `default` for the value prop |
| validity helper appears to do nothing  | internals unavailable                                   | check `typeof el.attachInternals`                          | feature-test target browsers          |

The generated class attempts `attachInternals()` only when `formAssociated: true`; `setValidity(...)` and `setCustomValidity(...)` are safe no-ops when internals are unavailable. Form reset restores the configured value prop to its declared default or `null`. 

---

# **7. Inspecting Internal State Safely**

The internal `__rnr*` fields are not public API, but they are useful during local debugging.

Use them for inspection, not production logic.

```js
const el = document.querySelector("rn-example");

console.table({
  mounted: el.__rnrMounted,
  hydrate: el.__rnrHydrate,
  hasRoot: !!el.__rnrRoot,
  hasShadowRef: !!el.__rnrShadow,
  hasComponentHandle: !!el.__rnrHandle,
  hasBladeState: !!el.__rnrBlade,
  devId: el.__rnrDevId
});

console.log("props:", el.__rnrProps);
console.log("SSR payload:", el.__rnrSSR);
console.log("perf:", el.__rnrPerf);
```

## **Internal state shape**

| Field            | Debugging use                                                |
| ---------------- | ------------------------------------------------------------ |
| `__rnrMounted`   | confirms whether `connectedCallback()` mounted the element   |
| `__rnrRoot`      | shows the actual render root                                 |
| `__rnrShadow`    | private reference to shadow root, including closed roots     |
| `__rnrProps`     | current component prop bag, or Blade reactive data reference |
| `__rnrHandle`    | component-backed mount handle                                |
| `__rnrBlade`     | Blade renderer state                                         |
| `__rnrSSR`       | parsed SSR payload                                           |
| `__rnrHydrate`   | final hydration decision                                     |
| `__rnrPerf`      | mount/update/render counters and timings                     |
| `__rnrInternals` | form internals when available                                |
| `__rnrDevId`     | devtools id                                                  |

> **Warning**
> These fields are intentionally prefixed as internal. Do not build app features around them. Prefer public events, props, `getWebComponent()`, and `window` devtools events.

---

# **8. Debugging Prop Flow**

Prop bugs are among the most common issues in this module.

The initial collection order is:

```text
defaults
  ↓
attributes
  ↓
SSR payload props
  ↓
pending JavaScript property writes
```

Use this helper to inspect what the element thinks its public inputs are.

```js
function inspectProps(el, propNames) {
  const attrs = Object.fromEntries([...el.attributes].map((a) => [a.name, a.value]));

  console.group(el.tagName.toLowerCase());
  console.log("attributes:", attrs);

  for (const name of propNames) {
    console.log(`${name}:`, {
      property: el[name],
      own: Object.prototype.hasOwnProperty.call(el, name),
      descriptor: Object.getOwnPropertyDescriptor(el, name)
        || Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), name)
    });
  }

  console.log("internal props:", el.__rnrProps);
  console.groupEnd();
}

inspectProps(document.querySelector("rn-user-card"), ["user", "name", "active"]);
```

## **What to look for**

| Observation                           | Meaning                                          |
| ------------------------------------- | ------------------------------------------------ |
| descriptor missing                    | prop was not declared in `options.props`         |
| attribute present but property wrong  | parser/type mismatch                             |
| property correct but attribute absent | `reflect: true` not set                          |
| internal props differ from property   | Blade mode may be reading from `__rnrBlade.data` |
| SSR payload missing                   | payload was consumed or invalid                  |

---

# **9. Debugging Hydration**

Hydration has two separate layers:

```text
browser upgrade
        ↓
element hydration decision
```

Do not confuse them.

---

## **9.1 Check upgrade candidates**

```js
const root = document.getElementById("stream-target") || document;

const nodes = [
  ...(root.matches?.("[data-rnr-ssr]") ? [root] : []),
  ...root.querySelectorAll("[data-rnr-ssr]")
];

console.log(nodes.map((el) => ({
  tag: el.tagName.toLowerCase(),
  defined: !!customElements.get(el.tagName.toLowerCase()),
  hasPayload: !!el.querySelector('script[type="application/json"][data-rnr-props], template[data-rnr-props]'),
  innerHTML: el.innerHTML.slice(0, 200)
})));
```

## **9.2 Run deterministic upgrade with logging**

```js
import { hydrateWebComponents } from "/resources/assets/js/reactive/component/webComponent.js";

await hydrateWebComponents(root, {
  selector: "[data-rnr-ssr]",
  includeRoot: true,
  waitForDefine: true,
  timeoutMs: 3000
});

console.log("SSR custom element upgrade pass completed.");
```

## **9.3 Confirm hydration result**

```js
const el = document.querySelector("rn-profile-card");

console.log({
  hydrateDecision: el.__rnrHydrate,
  ssrPayload: el.__rnrSSR,
  rootHasContent: !!el.__rnrRoot?.childNodes?.length
});
```

---

# **10. Debugging Blade Mode**

Blade mode is async, so debug it with events and explicit view-loader checks.

## **10.1 Confirm view loading independently**

```js
import { loadView } from "/resources/assets/js/reactive/core/ViewLoader.js";

try {
  const viewFn = await loadView("components.profile-card");
  console.log("View loaded:", viewFn);
} catch (error) {
  console.error("View loading failed:", error);
}
```

`ViewLoader.loadView()` normalizes the view name, checks its cache, attempts AOT module imports when `__RAWNODE_VIEW_BASE__` is configured, and then falls back to fetching `.rnv`, `.blade.rnv`, `.blade.php`, or `.html` files from `/resources/views/<canonicalName>...`. 

---

## **10.2 Listen to Blade-specific render phases**

```js
const el = document.querySelector("rn-profile-card");

el.addEventListener("rnr:mounted", () => {
  console.log("Blade bootstrap completed");
});

el.addEventListener("rnr:hydrated", (event) => {
  console.log("Blade hydrated existing DOM:", event.detail.ms, "ms");
});

el.addEventListener("rnr:rendered", (event) => {
  console.log("Blade morphed DOM:", event.detail.ms, "ms");
});
```

## **10.3 Inspect Blade data**

```js
const el = document.querySelector("rn-profile-card");

console.log("Blade state:", el.__rnrBlade);

if (el.__rnrBlade?.data) {
  console.log("name:", el.__rnrBlade.data.name);
  console.log("user:", el.__rnrBlade.data.user);
}
```

> **Tip**
> If `__rnrBlade` is still `null` immediately after connection, remember that Blade mount is asynchronous. Listen for `rnr:mounted` before inspecting Blade runtime state.

---

# **11. Debugging Suspense**

Suspense is easiest to debug by treating it like a small async state machine.

```text
connected / attribute changed
        ↓
fallback shown
        ↓
rnr:suspense:pending
        ↓
view or module resolved
        ↓
chunk(s) applied
        ↓
directives rebound
        ↓
rnr:suspense:resolved
```

---

## **11.1 Add complete suspense logging**

```js
const el = document.querySelector("rn-suspense");

el.addEventListener("rnr:suspense:pending", (event) => {
  console.log("pending:", event.detail);
});

el.addEventListener("rnr:suspense:resolved", (event) => {
  console.log("resolved:", event.detail);
});

window.addEventListener("error", (event) => {
  console.error("global error:", event.error || event.message);
});

window.addEventListener("unhandledrejection", (event) => {
  console.error("unhandled rejection:", event.reason);
});
```

## **11.2 Confirm module export resolution**

```js
const moduleRef = el.getAttribute("module");
const exportName = el.getAttribute("export") || "default";

const mod = await import(moduleRef);
const fn = mod[exportName] || mod.default || mod.render;

console.log({
  moduleRef,
  exportName,
  availableExports: Object.keys(mod),
  resolved: fn,
  callable: typeof fn === "function"
});
```

## **11.3 Avoid hidden rerender loops**

Because suspense observes `view`, `module`, `export`, `props`, `schedule`, and `mode`, changing any of those attributes retriggers a render.

```js
// This triggers a suspense rerender:
el.setAttribute("props", JSON.stringify({ page: 2 }));

// This also triggers a rerender:
el.setAttribute("mode", "append");
```

Use property/state inside your rendered module for high-frequency updates. Use suspense attributes for meaningful boundary-level changes.

---

# **12. Debugging Slots**

Slots can fail for two different reasons depending on mode.

## **12.1 Native slot debugging**

Native slots are used by default when shadow is enabled.

```js
const el = document.querySelector("rn-panel");

console.log("shadow:", el.shadowRoot);
console.log("slots:", el.shadowRoot?.querySelectorAll("slot"));

for (const slot of el.shadowRoot?.querySelectorAll("slot") || []) {
  console.log(slot.name || "default", slot.assignedNodes({ flatten: true }));
}
```

## **12.2 Manual slot debugging**

Manual slot extraction is used by default when shadow is disabled.

```html
<rn-card>
  <h2 slot="title">Title</h2>
  <p>Default body</p>
</rn-card>
```

Manual slots are extracted from the host’s light DOM and grouped by `slot` attribute name. But during hydration, manual slot extraction is skipped so existing SSR DOM is not stripped before hydration. If manual slot content appears missing only in SSR mode, inspect `__rnrHydrate` first.

---

# **13. Debugging Form-Associated Elements**

Use this checklist when native form behavior does not work.

```js
const el = document.querySelector("rn-json-field");
const form = el.closest("form");

console.log({
  hasAttachInternals: typeof el.attachInternals === "function",
  internalsCreated: !!el.__rnrInternals,
  name: el.getAttribute("name"),
  value: el.value
});

const data = new FormData(form);
console.log([...data.entries()]);
```

## **Common form debugging notes**

* The host needs a `name` attribute to show up in `FormData`.
* `formAssociated: true` must be set at class creation time.
* Browser support for `ElementInternals` is required.
* Object values should use `formValueSerializer`.
* `setCustomValidity(...)` is safe but does nothing if internals are unavailable.

---

# **14. Debugging Styles**

## **14.1 Confirm whether styles are scoped or inline**

```js
const el = document.querySelector("rn-chip");

console.log("shadowRoot:", el.shadowRoot);
console.log("light style tags:", [...document.querySelectorAll("style")].filter(s => s.textContent.includes("chip")));
console.log("shadow style tags:", [...(el.shadowRoot?.querySelectorAll("style") || [])]);
```

## **14.2 Confirm closed shadow mode**

```js
const el = document.querySelector("rn-secret-card");

console.log(el.shadowRoot); // null when closed
console.log(el.__rnrShadow); // internal debugging reference, not public API
```

> **Warning**
> `__rnrShadow` may expose a private closed shadow root during local debugging. Do not rely on this in production code.

---

# **15. Console Errors and What They Mean**

| Console output                                                       | Meaning                                                    | Fix                                       |
| -------------------------------------------------------------------- | ---------------------------------------------------------- | ----------------------------------------- |
| `[webComponent] "<tag>" is not a valid custom element tag`           | tag lacks a dash                                           | use `rn-*` or another dashed name         |
| `[webComponent] customElements is not available in this environment` | registration was attempted without Custom Elements support | guard browser-only code                   |
| `[webComponent] HTMLElement is not available`                        | class creation attempted in non-browser DOM-like context   | use browser environment or SSR no-op path |
| `[webComponent] defineWebComponent(<tag>) expects...`                | invalid component input in component mode                  | pass factory or `{ template(ctx) {} }`    |
| `[webComponent:<tag>] mount failed`                                  | component-backed mount threw                               | debug component factory/template          |
| `[webComponent:<tag>] blade mount failed`                            | Blade async bootstrap or render failed                     | debug engine, view loader, view output    |
| `[rn-suspense] module '<path>' has no export ...`                    | module renderer was not callable                           | export named/default/render function      |

---

# **16. Debugging Patterns by Scenario**

## **16.1 “The element exists, but nothing rendered”**

Check:

```js
const el = document.querySelector("rn-widget");

console.log({
  defined: customElements.get("rn-widget"),
  mounted: el.__rnrMounted,
  root: el.__rnrRoot,
  handle: el.__rnrHandle,
  blade: el.__rnrBlade,
  shadow: el.shadowRoot
});
```

Likely causes:

* inspecting light DOM while content is in shadow DOM
* invalid component input
* mount failed and logged
* Blade mount still pending
* template returned empty content
* SSR hydration preserved existing empty DOM

---

## **16.2 “The prop changed, but UI did not update”**

Check:

```js
const el = document.querySelector("rn-widget");

el.addEventListener("rnr:updated", (e) => {
  console.log("updated", e.detail.props);
});

el.someProp = "next";

queueMicrotask(() => {
  console.log("after microtask", el.__rnrProps);
});
```

Likely causes:

* prop was not declared
* component handle has no `update(...)`
* you are in Blade mode and should listen for `rnr:rendered`, not `rnr:updated`
* property write happened before class upgrade and prop was not declared, so `upgradeProperty(...)` could not normalize it

---

## **16.3 “SSR markup disappears”**

Check:

```js
const el = document.querySelector("rn-island");

console.log({
  hydrateOptionExpected: "auto",
  hasMarker: el.hasAttribute("data-rnr-ssr"),
  hasHydrateMarker: el.hasAttribute("data-rnr-hydrate"),
  payload: el.querySelector('[data-rnr-props]'),
  before: el.innerHTML
});
```

Fixes:

* keep `hydrate: "auto"`
* add `data-rnr-ssr`
* ensure SSR HTML has meaningful children
* avoid `hydrate: false`
* call `hydrateWebComponents(container)` after streamed insertion
* keep payload valid JSON

---

## **16.4 “The view works in SSR but not in Blade custom element mode”**

Check:

```js
import { loadView } from "/resources/assets/js/reactive/core/ViewLoader.js";

const viewName = "components.user-card";

console.log("AOT base:", globalThis.__RAWNODE_VIEW_BASE__);
console.log("AOT enabled:", globalThis.__RAWNODE_VIEW_AOT__);

const viewFn = await loadView(viewName);
console.log("view function:", viewFn);
```

Likely causes:

* view name normalizes differently than expected
* AOT base is not configured
* JIT fetch path is missing the template
* view returns unsupported object shape
* engine dependency failed to load

---

## **16.5 “Suspense keeps showing fallback”**

Check:

```js
const el = document.querySelector("rn-suspense");

console.log({
  view: el.getAttribute("view"),
  module: el.getAttribute("module"),
  exportName: el.getAttribute("export"),
  props: el.getAttribute("props"),
  mode: el.getAttribute("mode"),
  schedule: el.getAttribute("schedule")
});
```

Then test module manually:

```js
const mod = await import(el.getAttribute("module"));
console.log(Object.keys(mod));
```

Likely causes:

* module path is wrong
* export is missing
* renderer never resolves
* renderer throws
* invalid `props` JSON
* both `view` and `module` are set, and `view` wins

---

# **17. Logging Hooks You Can Add in App Code**

## **17.1 Global lifecycle logger**

```js
function installWebComponentLogger(root = document) {
  const events = [
    "rnr:connected",
    "rnr:mounted",
    "rnr:updated",
    "rnr:hydrated",
    "rnr:rendered",
    "rnr:disconnected",
    "rnr:suspense:pending",
    "rnr:suspense:resolved"
  ];

  for (const eventName of events) {
    root.addEventListener(eventName, (event) => {
      console.log(`[${eventName}]`, {
        target: event.target,
        detail: event.detail || null
      });
    }, true);
  }

  window.addEventListener("rnr:wc:devtools", (event) => {
    console.log("[rnr:wc:devtools]", event.detail.type, event.detail.rec);
  });
}

installWebComponentLogger();
```

> **Note**
> Because built-in lifecycle events are usually not bubbling, a root-level listener may not catch all of them in every browser/event path. For the most reliable diagnostics, attach listeners directly to the host or use the `rnr:wc:devtools` window event stream.

---

## **17.2 Per-element logger**

```js
function traceWebComponent(el) {
  const names = [
    "rnr:connected",
    "rnr:mounted",
    "rnr:updated",
    "rnr:hydrated",
    "rnr:rendered",
    "rnr:disconnected",
    "rnr:suspense:pending",
    "rnr:suspense:resolved"
  ];

  for (const name of names) {
    el.addEventListener(name, (event) => {
      console.log(el.tagName.toLowerCase(), name, event.detail || null);
    });
  }

  return el;
}

traceWebComponent(document.querySelector("rn-profile-card"));
```

---

# **18. Safe Debugging Presets**

## **18.1 Development preset for component-backed elements**

```js
defineWebComponent("rn-debug-widget", Widget, {
  shadow: false,
  hydrate: "auto",
  consumeSSRProps: false,
  devtools: true,
  props: {
    id: { type: String, reflect: true },
    data: "json"
  }
});
```

### **Why this helps**

* light DOM is easy to inspect
* SSR payload remains visible
* lifecycle/perf metadata is emitted
* small public props are reflected

---

## **18.2 Development preset for Blade-backed elements**

```js
defineBladeComponent("rn-debug-view", "components.debug-view", {
  shadow: false,
  hydrate: "auto",
  schedule: "microtask",
  consumeSSRProps: false,
  devtools: true,
  compileSlots: true,
  props: {
    payload: "json"
  }
});
```

### **Why this helps**

* view hydration is visible in ordinary DOM
* payload stays in place for inspection
* `rnr:hydrated` / `rnr:rendered` events can be observed
* light-DOM directives can be compiled when needed

---

## **18.3 Development preset for suspense**

```js
defineSuspenseElement("rn-suspense", {
  shadow: false,
  schedule: "microtask",
  consumeSSRProps: false,
  devtools: true
});
```

### **Why this helps**

* fallback and resolved DOM are easy to inspect
* props payload remains visible
* pending/resolved events are available
* devtools stream tracks render count and timing

---

# **19. Production Hardening After Debugging**

Once the issue is fixed, tighten configuration again.

| Debug setting                               | Production adjustment                                       |
| ------------------------------------------- | ----------------------------------------------------------- |
| `consumeSSRProps: false`                    | restore default `true`                                      |
| `shadow: false` for inspection              | switch back to `shadow: true` when encapsulation is desired |
| verbose event logging                       | remove listeners                                            |
| global `unhandledrejection` console logging | replace with app-level error reporting                      |
| `devtools: true`                            | keep if useful, disable if you want leanest bookkeeping     |
| reflected debug props                       | reflect only public, useful, small props                    |

> **Tip**
> Keep a debug preset in source control, but do not ship every element in its most inspectable form. Use light DOM and retained SSR payloads while diagnosing; use the production topology that best fits the component once stable.

---

# **20. Summary**

Debugging `webComponent.js` is predictable when you follow the runtime order:

1. **registration**
2. **upgrade**
3. **connection**
4. **root creation**
5. **prop collection**
6. **hydration decision**
7. **renderer mount**
8. **runtime updates**
9. **disconnect cleanup**

The best tools are already built into the module:

* `getWebComponent(tag)`
* `hydrateWebComponents(root, options)`
* lifecycle events like `rnr:mounted`, `rnr:updated`, `rnr:hydrated`, and `rnr:rendered`
* suspense events like `rnr:suspense:pending` and `rnr:suspense:resolved`
* the global `rnr:wc:devtools` event stream
* internal `__rnr*` fields for local-only inspection

The most important debugging rule is:

> **Do not debug the renderer before confirming the host upgraded and connected.**

Most confusing behavior becomes obvious once you know whether the browser has defined the tag, whether the host is mounted, whether the DOM is in shadow or light mode, and whether hydration was selected.

---

## **CHAPTER 10 COMPLETE**

Reply: “Begin Chapter 11” to continue.
