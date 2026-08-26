# **RawNode Reactive — `webComponent.js` Documentation**

## **CHAPTER 8 — Recipes**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter turns the `webComponent.js` API into concrete production patterns.

The module supports several distinct families of use cases from the same browser-native custom-element surface: component-backed elements, Blade-backed elements, SSR islands that can be upgraded deterministically, form-associated custom elements, and the built-in async boundary element. The component public entry also re-exports the web-component APIs together with the paired server helper `renderWebComponentToString(...)`, which is what makes the SSR-island recipes below fit cleanly into the same component toolchain.   

Every recipe in this chapter is based on behavior that is explicitly present in the code. No pattern below depends on undocumented hooks or invented APIs.

---

# **2. Recipe Map**

| Recipe                                                   | Use it when you need…                                             |
| -------------------------------------------------------- | ----------------------------------------------------------------- |
| 1. Light-DOM public tag with reflected props             | a simple reusable tag that stays easy to inspect in normal DOM    |
| 2. One component factory used in two places              | the same UI both as a direct mount and as a custom element        |
| 3. Shadow-DOM widget with scoped CSS                     | style isolation and host encapsulation                            |
| 4. Safe pre-definition / pre-connection property writes  | imperative boot code that sets props before registration finishes |
| 5. Native slots inside a custom element                  | host-authored content projected into a shadow-backed element      |
| 6. Deterministic hydration after streamed HTML insertion | SSR islands arriving incrementally                                |
| 7. Blade-backed reactive island                          | a view-driven element that hydrates first and morphs later        |
| 8. Form-associated custom element                        | custom elements that submit values through native forms           |
| 9. Async module boundary with `<rn-suspense>`            | loading UI around dynamic module rendering                        |
| 10. Progressive append-mode streaming                    | streamed async chunks that accumulate over time                   |

---

# **3. Recipe 1 — Publish a Light-DOM Public Tag with Reflected Props**

## **Scenario**

You want a small, inspectable custom element that:

* renders in normal DOM
* accepts both HTML attributes and JavaScript property writes
* reflects a few public props back to attributes for easy debugging

## **Code**

```html
<rn-status-pill label="Ready" active></rn-status-pill>

<script type="module">
  import { defineWebComponent } from "/resources/assets/js/reactive/component/webComponent.js";

  defineWebComponent(
    "rn-status-pill",
    {
      template(ctx) {
        const span = document.createElement("span");
        span.textContent = `${ctx.props.label} (${ctx.props.active ? "on" : "off"})`;
        return span;
      }
    },
    {
      shadow: false,
      props: {
        label: { type: String, default: "Idle", reflect: true },
        active: { type: Boolean, default: false, reflect: true }
      }
    }
  );

  const pill = document.querySelector("rn-status-pill");
  pill.label = "Running";
</script>
```

## **Explanation**

This is the cleanest “public tag” pattern in the module. Declared props become real instance properties on the custom-element instance, and runtime prop writes pass through the same internal pipeline as attribute changes. Reflection is opt-in, so only props marked with `reflect: true` are mirrored back to attributes. Initial values are resolved from defaults, then attributes, then SSR payload props, then pre-connected JavaScript property writes.  

Because `shadow: false` is explicit here, the rendered DOM stays directly inside `<rn-status-pill>`. That makes browser inspection, CSS debugging, and host-page integration straightforward.

## **Gotchas + Best Practices**

Declare every prop you expect to use from HTML or JavaScript. Undeclared host properties still exist as normal JavaScript fields, but they do not participate in the module’s prop parsing, reflection, or update scheduling path. Reflection is best reserved for small, human-readable props such as booleans, labels, IDs, or counts—not large JSON payloads.  

---

# **4. Recipe 2 — Reuse One `createComponent()` Factory as Both a Direct Mount and a Custom Element**

## **Scenario**

You already have a RawNode Reactive component factory and want to use it:

* directly inside application boot code, and
* as a reusable custom element in HTML

## **Code**

```html
<div id="direct-mount"></div>
<rn-user-badge name="Custom element"></rn-user-badge>

<script type="module">
  import { createComponent } from "/resources/assets/js/reactive/component/createComponent.js";
  import { defineWebComponent } from "/resources/assets/js/reactive/component/webComponent.js";

  const UserBadge = createComponent({
    name: "UserBadge",

    template(ctx) {
      const strong = document.createElement("strong");
      strong.textContent = ctx.props.name || "Guest";
      return strong;
    }
  });

  // Direct mount
  UserBadge.mount(document.getElementById("direct-mount"), {
    name: "Direct mount"
  });

  // Custom-element wrapper
  defineWebComponent("rn-user-badge", UserBadge, {
    shadow: false,
    props: {
      name: { type: String, default: "Guest" }
    }
  });
</script>
```

## **Explanation**

`defineWebComponent()` accepts either a component factory with `.mount()` or a plain `{ template(ctx) { ... } }` definition. This makes it easy to keep one component implementation and expose it through two different delivery styles: direct application mounts and native HTML tags. The same public component entry surface re-exports both `createComponent` and the web-component APIs, which is exactly the ergonomics you want for shared UI building blocks.  

This pattern is the best long-term choice when the UI has a real life outside the custom-element wrapper.

## **Gotchas + Best Practices**

Keep the renderer mode unambiguous. A tag should be either component-backed or Blade-backed. Once `options.view` is set, the class factory switches into Blade mode and no longer treats the component input as the active renderer. Use this recipe when the component factory itself is the source of truth. 

---

# **5. Recipe 3 — Build a Shadow-DOM Widget with Runtime-Scoped CSS**

## **Scenario**

You want a reusable widget that:

* isolates its markup from page CSS
* ships CSS inline at runtime
* still avoids a build step

## **Code**

```html
<rn-chip label="Scoped"></rn-chip>

<script type="module">
  import { defineWebComponent } from "/resources/assets/js/reactive/component/webComponent.js";

  defineWebComponent(
    "rn-chip",
    {
      template(ctx) {
        const span = document.createElement("span");
        span.className = "chip";
        span.textContent = ctx.props.label;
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

        .chip {
          display: inline-block;
          padding: 0.25rem 0.6rem;
          border: 1px solid #cbd5e1;
          border-radius: 999px;
          font: 600 12px/1.4 system-ui, sans-serif;
        }
      `
    }
  );
</script>
```

## **Explanation**

For regular web components, omitting `shadow` already defaults to open Shadow DOM, but being explicit is clearer in production code. When `options.style` is present, the module wires in `styleScope(...)` for normal light-DOM and open-shadow cases. The style runtime is build-free, non-blocking, and security-aware: it sanitizes unsafe `@import` values, rewrites scoped CSS incrementally, supports constructable stylesheets where available, and falls back to `<style>` tags when needed. In shadow mode it adopts the style into the shadow root when possible, otherwise it clones a `<style>` tag into that root.    

This is the best default for design-system-like elements.

## **Gotchas + Best Practices**

Open shadow mode is the sweet spot for most teams. Closed shadow mode is supported, but inspection gets harder and the host runtime falls back to direct `<style>` injection instead of the normal mounted `styleScope()` path. Also note that `styleScope` is a real runtime, not a compile step, so CSS is applied during element connection rather than being baked ahead of time.  

---

# **6. Recipe 4 — Preserve Property Writes That Happen Before Definition or Connection**

## **Scenario**

Your boot order is asynchronous, and code may assign properties before the tag is defined or before the element connects.

## **Code**

```html
<rn-late-boot id="late-boot"></rn-late-boot>

<script type="module">
  const el = document.getElementById("late-boot");
  el.message = "Set before define()";

  import("/resources/assets/js/reactive/component/webComponent.js").then(({ defineWebComponent }) => {
    defineWebComponent(
      "rn-late-boot",
      {
        template(ctx) {
          const p = document.createElement("p");
          p.textContent = ctx.props.message;
          return p;
        }
      },
      {
        shadow: false,
        props: {
          message: { type: String, default: "Default message" }
        }
      }
    );
  });
</script>
```

## **Explanation**

This pattern works because the generated class does two important things. First, the constructor defines real property accessors for each declared prop. Second, `connectedCallback()` upgrades pre-set own-properties on the host and the initial prop collector applies pending JavaScript property writes after defaults, attributes, and SSR payload props. That means a value assigned “too early” is not lost—it becomes part of the first real render.  

This is a very practical recipe for apps with lazy imports, feature bundles, or incremental boot.

## **Gotchas + Best Practices**

The early-write preservation path only applies to declared props. A random property you never declared in `options.props` will not automatically gain parser, reflector, or scheduler semantics. Also, this recipe preserves values—it does not guarantee that the tag is already registered. Registration and upgrade still happen when the browser sees the definition. 

---

# **7. Recipe 5 — Use Native Slots Inside a Shadow-Backed Custom Element**

## **Scenario**

You want the host page to provide part of the markup, while the component still owns the shell around it.

## **Code**

```html
<rn-panel>
  <span slot="title">Profile</span>
  <p>This paragraph is authored by the host page.</p>
</rn-panel>

<script type="module">
  import { defineWebComponent } from "/resources/assets/js/reactive/component/webComponent.js";

  defineWebComponent(
    "rn-panel",
    {
      template() {
        const section = document.createElement("section");

        const header = document.createElement("header");
        const titleSlot = document.createElement("slot");
        titleSlot.setAttribute("name", "title");

        const body = document.createElement("div");
        const bodySlot = document.createElement("slot");

        header.appendChild(titleSlot);
        body.appendChild(bodySlot);
        section.append(header, body);

        return section;
      }
    },
    {
      shadow: true,
      slots: "native",
      compileSlots: true,
      style: `
        :host {
          display: block;
          border: 1px solid #e5e7eb;
          border-radius: 0.5rem;
        }

        header {
          padding: 0.75rem;
          border-bottom: 1px solid #e5e7eb;
          font-weight: 700;
        }

        div {
          padding: 0.75rem;
        }
      `
    }
  );
</script>
```

## **Explanation**

In component-backed mode, native slots are the correct choice when you are using Shadow DOM and want the browser’s real slot projection behavior. The wrapper passes `runtime.nativeSlots` into the component mount path so the underlying component runtime preserves real `<slot>` tags instead of trying to replace them. When `compileSlots: true` is also enabled in this native-slot path, the module performs an extra `compileAll(...)` pass on the host using the mounted component context, which is how directive-bearing light-DOM slot content can be rebound correctly. 

This recipe is ideal for “component shell + host-authored body” layouts.

## **Gotchas + Best Practices**

In component-backed mode, `compileSlots` is not a universal “compile everything” switch. Its special slot-compilation work only activates for the native-slot path shown here. Use it when slot content may contain RawNode directives. Leave it off for plain static host content to avoid unnecessary compile work. 

---

# **8. Recipe 6 — Hydrate SSR Islands After Streamed or Incremental HTML Insertion**

## **Scenario**

Your server or stream pipeline inserts HTML chunks over time, and you want web components inside those chunks to upgrade immediately instead of waiting for the browser’s normal upgrade queue.

## **Code**

### **Server**

```js
import { renderWebComponentToString } from "/resources/assets/js/reactive/component/component.js";

export function renderPriceIsland() {
  return renderWebComponentToString(
    "rn-price-pill",
    `<strong>$12.00</strong>`,
    {
      props: { amount: 12 },
      state: { amount: 12 },
      hydrate: true
    }
  );
}
```

### **Client**

```html
<div id="stream-target"></div>

<script type="module">
  import {
    defineWebComponent,
    hydrateWebComponents
  } from "/resources/assets/js/reactive/component/webComponent.js";

  defineWebComponent(
    "rn-price-pill",
    {
      template(ctx) {
        const strong = document.createElement("strong");
        strong.textContent = `$${Number(ctx.props.amount).toFixed(2)}`;
        return strong;
      }
    },
    {
      shadow: false,
      hydrate: "auto",
      props: {
        amount: { type: Number, default: 0 }
      }
    }
  );

  // Simulated streamed chunk:
  const html = `
    <rn-price-pill data-rnr-ssr>
      <strong>$12.00</strong>
      <script type="application/json" data-rnr-props>
        {"props":{"amount":12},"state":{"amount":12}}
      </script>
    </rn-price-pill>
  `;

  const container = document.getElementById("stream-target");
  container.insertAdjacentHTML("beforeend", html);

  hydrateWebComponents(container);
</script>
```

## **Explanation**

The server helper `renderWebComponentToString(...)` emits the host wrapper, adds `data-rnr-ssr` when hydration is enabled, and embeds a `data-rnr-props` JSON payload with initial props and optional state. On the client, `hydrateWebComponents(container)` scans `[data-rnr-ssr]` by default, upgrades matching custom elements in batches, and lets their normal `connectedCallback()` choose hydrate-in-place behavior from there. For component-backed elements, the wrapper passes both `hydrate` and optional SSR `state` into the underlying component runtime.    

This is the core SSR-island pattern for streamed HTML.

## **Gotchas + Best Practices**

`hydrateWebComponents()` upgrades nodes; it does not define missing tags. Register the element first. When your element code loads later than the streamed HTML, use the upgrader’s `waitForDefine` option as the barrier for upgrade attempts—not as a guarantee that every async Blade render has fully settled. Also keep the default `[data-rnr-ssr]` selector unless your SSR contract truly differs.  

---

# **9. Recipe 7 — Turn a Blade View into a Reactive, Hydratable Custom Element**

## **Scenario**

Your UI source of truth is a Blade view, but you still want:

* a real native custom element
* SSR-first markup
* prop-driven client reactivity
* explicit hydration/render lifecycle events

## **Code**

### **Registration**

```js
import { defineBladeComponent } from "/resources/assets/js/reactive/component/webComponent.js";

defineBladeComponent("rn-profile-card", "components.profile-card", {
  shadow: false,
  hydrate: "auto",
  schedule: "raf",
  props: {
    user: "json"
  }
});

const card = document.querySelector("rn-profile-card");

card.addEventListener("rnr:hydrated", (e) => {
  console.log("Hydrated in", e.detail.ms, "ms");
});

card.addEventListener("rnr:rendered", (e) => {
  console.log("Rendered in", e.detail.ms, "ms");
});

card.user = {
  name: "Grace Hopper",
  title: "Rear Admiral"
};
```

### **Blade view**

```php
<article class="profile-card">
  <h2>{{ $user['name'] ?? 'Guest' }}</h2>
  <p>{{ $user['title'] ?? 'Unknown' }}</p>
</article>
```

## **Explanation**

Blade mode is activated by `view`, either through `defineBladeComponent(...)` or through `defineWebComponent(..., { view })`. In this mode the host creates a reactive data bag, wires `$host`, `$el`, and `$emit` into that context, executes the Blade view, and then behaves differently on the first SSR pass versus later rerenders. On the first hydrated pass, if meaningful SSR HTML already exists, the runtime keeps that DOM in place, binds directives onto it, and dispatches `rnr:hydrated`. On later reactive passes it stringifies the view result, morphs the root’s children, rebinds directives, and dispatches `rnr:rendered`.  

This is the most “isomorphic view component” recipe in the module.

## **Gotchas + Best Practices**

`schedule` matters here because it controls the morphing path, not the simple component-backed microtask update path. Also, `compileSlots: true` in Blade mode is about compiling host light-DOM content in addition to the normal rendered subtree; the rendered Blade output is already rebound after hydrate or morph. Treat the Blade engine and `ViewLoader` as external integration points: this module only guarantees the contracts it calls. 

---

# **10. Recipe 8 — Build a Form-Associated Custom Element That Submits JSON**

## **Scenario**

You want a custom element to behave like a real form control and submit structured data through a native `<form>`.

## **Code**

```html
<form id="prefs-form">
  <rn-json-field name="prefs"></rn-json-field>
  <button type="submit">Submit</button>
</form>

<script type="module">
  import { defineWebComponent } from "/resources/assets/js/reactive/component/webComponent.js";

  defineWebComponent(
    "rn-json-field",
    {
      template(ctx) {
        const pre = document.createElement("pre");
        pre.textContent = JSON.stringify(ctx.props.value, null, 2);
        return pre;
      }
    },
    {
      shadow: false,
      formAssociated: true,
      formValueProp: "value",
      formValueSerializer(value) {
        return JSON.stringify(value ?? null);
      },
      props: {
        value: {
          type: Object,
          default: () => ({ selected: [] })
        }
      }
    }
  );

  const field = document.querySelector("rn-json-field");
  field.value = { selected: ["alpha", "beta"] };
  field.setCustomValidity("");

  document.getElementById("prefs-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    console.log(data.get("prefs")); // {"selected":["alpha","beta"]}
  });
</script>
```

## **Explanation**

When `formAssociated: true` is enabled, the generated class attempts to create `ElementInternals`, synchronizes a chosen prop into native form state, and exposes validity helpers such as `setValidity(...)` and `setCustomValidity(...)`. The submitted value is taken from `formValueProp`, which defaults to `"value"` unless you override it, and the serializer decides how that prop becomes the actual submitted form payload.  

This is the right recipe for rich inputs that still need native form semantics.

## **Gotchas + Best Practices**

Native form submission still expects a `name` attribute on the host element. Browser support for `ElementInternals` is also a real requirement: when that platform feature is missing, the validity helpers and native submission integration degrade safely rather than throwing. Keep the serializer deterministic and stable, especially when submitting objects or arrays. 

---

# **11. Recipe 9 — Add an Async Module Boundary with `<rn-suspense>`**

## **Scenario**

You need loading UI while a module is imported and rendered asynchronously.

## **Code**

### **Registration**

```js
import { defineSuspenseElement } from "/resources/assets/js/reactive/component/webComponent.js";

defineSuspenseElement();
```

### **Markup**

```html
<rn-suspense
  id="async-article"
  module="/demo/article-module.js"
  export="render"
  props='{"title":"Async article","summary":"Loaded from a module"}'
>
  <template data-fallback>
    <p>Loading article…</p>
  </template>
</rn-suspense>
```

### **Async module**

```js
// /demo/article-module.js
export async function render({ props }) {
  await new Promise((resolve) => setTimeout(resolve, 400));

  return `
    <article>
      <h2>${props.title}</h2>
      <p>${props.summary}</p>
    </article>
  `;
}
```

### **Event wiring**

```js
const el = document.getElementById("async-article");

el.addEventListener("rnr:suspense:pending", (e) => {
  console.log("pending", e.detail);
});

el.addEventListener("rnr:suspense:resolved", (e) => {
  console.log("resolved in", e.detail.ms, "ms");
});
```

## **Explanation**

`defineSuspenseElement()` registers the module’s built-in async boundary element. It can render a Blade view or a dynamic module, shows fallback content while awaiting the renderer, supports per-instance `view`, `module`, `export`, `props`, `schedule`, and `mode` attributes, and rebinds RawNode directives after each applied chunk. Suspense also keeps its own token-based invalidation state so stale async work does not overwrite a newer render. 

This is the simplest and cleanest recipe for asynchronous UI that still lives in normal HTML.

## **Gotchas + Best Practices**

Suspense defaults to light DOM, not shadow DOM. Also note the prop precedence: when the element has both a `props` JSON attribute and an SSR payload, suspense merges the SSR payload on top of the attribute JSON, so SSR values win on key collisions. Reserve this pattern for meaningful async boundaries rather than high-frequency local state changes. 

---

# **12. Recipe 10 — Stream Chunks Progressively with Append Mode**

## **Scenario**

You want a renderer to yield multiple async chunks over time and keep each one in the DOM instead of replacing previous output.

## **Code**

### **Registration**

```js
import { defineSuspenseElement } from "/resources/assets/js/reactive/component/webComponent.js";

defineSuspenseElement("rn-log-stream");
```

### **Markup**

```html
<rn-log-stream module="/demo/log-stream.js" export="render" mode="append">
  <template data-fallback>
    <p>Stream starting…</p>
  </template>
</rn-log-stream>
```

### **Streaming module**

```js
// /demo/log-stream.js
export async function* render() {
  yield "<p>Connected</p>";
  await new Promise((r) => setTimeout(r, 250));

  yield "<p>Receiving item 1</p>";
  await new Promise((r) => setTimeout(r, 250));

  yield "<p>Receiving item 2</p>";
}
```

## **Explanation**

Suspense explicitly supports renderers that return an `AsyncIterable`. In append mode, each chunk is appended progressively to the current root rather than morphing the existing children. Before rendering starts, suspense chooses a fallback template or snapshots the current DOM and inserts that fallback into the root. After that, append-mode chunks are added with `insertAdjacentHTML("beforeend", ...)` for strings or appended directly for nodes.  

This is the right recipe for logs, timelines, streaming commentary, progressive transcripts, or server-driven chunk feeds.

## **Gotchas + Best Practices**

Append mode is cumulative by design. Because fallback content is inserted first and append mode adds later chunks after current content, the initial fallback remains unless your stream logic accounts for it. Use the default morph mode when the latest render should replace the current visible UI instead of accumulating beneath it. Keep chunks reasonably sized, because each applied chunk is followed by a directive rebind pass. 

---

# **13. Summary**

These recipes reveal the real shape of `webComponent.js` in production:

* use **light-DOM custom elements** when you want maximum inspectability
* use **component factories** when the same UI should exist both inside and outside a custom-element host
* use **shadow-backed tags** for encapsulated widgets
* rely on the built-in **pre-definition property preservation** when boot order is messy
* use **native slots** when the host page should own part of the DOM
* pair **`renderWebComponentToString(...)`** with **`hydrateWebComponents(...)`** for SSR islands
* choose **Blade-backed mode** when the view is the source of truth
* enable **form association** when the host should participate in native forms
* choose **`<rn-suspense>`** for loading boundaries and progressive async rendering   

The best practical rule is simple:

> **stable reusable widget → normal web component**
> **SSR-driven reactive island → hydrated web component or Blade component**
> **async loading boundary → suspense element**

That mental split will keep your module usage clean and predictable.

---

## **CHAPTER 8 COMPLETE**

Reply: “Begin Chapter 9” to continue.
