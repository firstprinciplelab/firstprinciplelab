# **RawNode Reactive — `resources/assets/js/reactive/libs/html.js` Documentation**

## **CHAPTER 17 — Production Checklist, Validation Matrix & Maintenance Guide**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter gives you a **final production readiness checklist** for `html.js`.

Use it before shipping RawNode Reactive HTML into:

* Laravel / RawNode Blade-style pages
* SSR → hydration flows
* SPA / SDSPA route outlets
* embedded widgets
* CMS or WordPress-like environments
* zero-build browser modules

The goal is simple:

> Make sure every template is safe, bindable, disposable, performant, and predictable.

---

# **2. Production Readiness Checklist**

## **2.1 Template authoring checklist**

Before shipping any `html\`...`` template, verify:

| Check                                                                         | Required? | Why                                                    |
| ----------------------------------------------------------------------------- | :-------: | ------------------------------------------------------ |
| Dynamic text is interpolated as a function/signal when it must update         |     ✅     | Only function-valued holes become live bindings        |
| Dynamic attributes use `r-bind:*` or `h()` props                              |     ✅     | Normal attribute interpolation is not supported        |
| Event handlers use `r-on:*=${handler}` or `h(..., { "on:*": handler })`       |     ✅     | Direct function passing avoids string lookup ambiguity |
| User-provided text is rendered as normal text, not raw HTML                   |     ✅     | Normal interpolation is safe-by-default                |
| `htmlUnsafe()` is used only for trusted/sanitized HTML                        |     ✅     | It uses raw HTML insertion semantics                   |
| Templates with multiple top-level nodes account for `DocumentFragment` return |     ✅     | `html()` may return a fragment instead of an element   |

### Recommended template style

```js
const view = html(ctx)`
  <section>
    <h1 r-bind:textContent=${ctx.title}></h1>

    <button r-on:click=${ctx.save}>
      Save
    </button>
  </section>
`;
```

### Avoid this

```js
// ❌ Normal attribute interpolation is not the supported model.
const view = html`
  <section class="${() => active() ? "active" : ""}">
    ...
  </section>
`;
```

### Use this instead

```js
// ✅ Directive-driven dynamic class binding.
const view = html`
  <section r-bind:class=${() => active() ? "active" : ""}>
    ...
  </section>
`;
```

---

# **3. Runtime Validation Matrix**

Use this matrix when reviewing a page or app using `html.js`.

| Area              | What to validate                      | Good signal                                       | Problem signal                                |
| ----------------- | ------------------------------------- | ------------------------------------------------- | --------------------------------------------- |
| DOM availability  | Browser DOM exists before rendering   | `document.getElementById(...)` returns an element | `renderInto: target is required`              |
| Template holes    | Dynamic values are functions/signals  | Updates happen after `.set(...)`                  | Text renders once and never changes           |
| Attribute binding | `r-*=${...}` used for directive holes | `onBindStart` fires if bus is installed           | Directive attribute remains as sentinel       |
| Directives        | Required directive modules are loaded | Events/binders work                               | `r-on`/`r-bind` attributes remain inert       |
| Disposal          | Mount handle is retained              | `mount.dispose()` is called on teardown           | Effects continue after route/page replacement |
| Raw HTML          | Unsafe HTML is sanitized upstream     | Only trusted HTML reaches `htmlUnsafe()`          | User content is inserted as HTML              |
| Hydration         | SSR markup has matching ctx keys      | Existing DOM becomes interactive                  | Buttons/inputs remain unbound                 |

---

# **4. Mounting Checklist**

## **4.1 Always keep the mount handle**

`renderInto()` returns an object with `dispose()`.

Keep it:

```js
const mount = renderInto(document.getElementById("app"), view);

// later, before replacing/removing the app:
mount.dispose();
```

This is especially important for:

* route transitions
* modal teardown
* tabs with dynamic mount/unmount
* embedded widgets
* test cleanup

> Note
> `renderInto(...).dispose()` stops template-hole effects registered by `html.js`. Directive cleanup may depend on the directive/DOM disposal system used by the rest of the app.

---

## **4.2 Replace vs append intentionally**

Default behavior clears the target first:

```js
renderInto(app, view);
```

Append behavior keeps existing children:

```js
renderInto(app, view, { append: true });
```

Use `append: true` only when you truly want accumulating DOM, such as:

* logs
* feeds
* incremental fragments
* progressive enhancement islands

Avoid accidental append in route outlets.

---

# **5. Hydration Checklist**

Use `hydrate()` when the DOM already exists and you want to bind it in place.

## **5.1 SSR-safe markup pattern**

Server-rendered HTML should reference ctx keys by string:

```html
<div id="app">
  <button r-on:click="inc">+</button>
  <span r-bind:textContent="count"></span>
</div>
```

Client:

```js
import { signal } from "./reactivity.js";
import { hydrate } from "./html.js";

const count = signal(0);

hydrate(document.getElementById("app"), null, {
  ctx: {
    count,
    inc() {
      count.set((n) => n + 1);
    },
  },
});
```

## **5.2 Hydration validation**

| Check                                                     | Why                                              |
| --------------------------------------------------------- | ------------------------------------------------ |
| `target` exists                                           | `hydrate()` throws if missing                    |
| `ctx` contains every referenced handler/signal            | Directive lookup depends on ctx                  |
| `router` is passed if router-aware directives exist       | `r-link` / `r-prefetch` need router capabilities |
| SSR HTML is already sanitized                             | `hydrate()` does not sanitize existing DOM       |
| Comment stripping does not affect client-rendered anchors | Hole anchors are comment nodes                   |

---

# **6. Security Checklist**

## **6.1 Safe defaults**

`html.js` is safe by default for text:

```js
const view = html`
  <p>${userInput}</p>
`;
```

This inserts escaped text.

## **6.2 Dangerous escape hatch**

This is intentionally unsafe:

```js
const view = html`
  <article>${htmlUnsafe(userContent)}</article>
`;
```

Use only when:

* the HTML is authored by trusted developers, or
* it has been sanitized by a proven sanitizer, or
* it comes from a strictly controlled server pipeline

## **6.3 Capability boundary: `ctx`**

Treat `ctx` like a permission object.

Avoid exposing sensitive functions to templates that might contain untrusted markup:

```js
// ❌ Too much power in one context
const ctx = {
  deleteUser,
  chargeCard,
  logout,
  count,
};
```

Prefer narrow contexts:

```js
// ✅ Only expose what this view needs
const ctx = {
  count,
  increment,
};
```

---

# **7. Performance Checklist**

## **7.1 Prefer `r-bind:*` for hot updates**

For frequently changing text:

```js
// Good for occasional simple text:
html`<span>${count}</span>`;
```

Prefer this for hot paths:

```js
html`
  <span r-bind:textContent=${count}></span>
`;
```

Why:

* `r-bind:textContent` updates an existing element
* function holes replace content between anchors

---

## **7.2 Keep live hole functions small**

Good:

```js
html`
  <p>${() => count()}</p>
`;
```

Avoid expensive computation inside the template hole:

```js
html`
  <p>${() => hugeArray().filter(expensive).map(format).join(", ")}</p>
`;
```

Prefer computed/memoized state outside the template:

```js
const summary = () => hugeArray().length;

const view = html`
  <p>${summary}</p>
`;
```

---

## **7.3 Avoid frequent raw HTML parsing**

Avoid:

```js
html`
  <div>${() => htmlUnsafe(renderMarkdown(editorText()))}</div>
`;
```

For high-frequency editor previews, consider:

* debouncing upstream
* sanitizing/rendering less frequently
* rendering structured DOM instead of repeated `innerHTML`

---

## **7.4 Tune scheduling for large trees**

If your app renders or hydrates large templates, configure directive scheduling outside `html.js`:

```js
import { setDirectiveSchedulerPolicy } from "./directives.js";

setDirectiveSchedulerPolicy({
  mode: "raf",
  budgetMs: 8,
});
```

Recommended presets:

| Use case                                    | Suggested mode |
| ------------------------------------------- | -------------- |
| Small widgets                               | `microtask`    |
| Large UI updates                            | `raf`          |
| Background hydration / non-critical binding | `idle`         |

---

# **8. Testing Checklist**

## **8.1 Basic render test**

```js
const view = html`<h1>Hello</h1>`;

console.assert(view.nodeType != null, "html() should return a DOM node or fragment");
```

## **8.2 Reactive update test**

```js
const count = signal(0);

const view = html`
  <span>${count}</span>
`;

document.body.appendChild(view);

count.set(1);

setTimeout(() => {
  console.assert(document.body.textContent.includes("1"), "count should update");
});
```

## **8.3 Directive attribute-hole test**

```js
let clicked = false;

const view = html`
  <button r-on:click=${() => { clicked = true; }}>
    Click
  </button>
`;

document.body.appendChild(view);
view.click();

setTimeout(() => {
  console.assert(clicked === true, "r-on:click should bind handler");
});
```

## **8.4 Hydration test**

```html
<div id="app">
  <button r-on:click="inc">+</button>
</div>
```

```js
let clicked = false;

hydrate(document.getElementById("app"), null, {
  ctx: {
    inc() {
      clicked = true;
    },
  },
});

document.querySelector("button").click();

setTimeout(() => {
  console.assert(clicked === true, "hydrated button should be interactive");
});
```

---

# **9. Operational Monitoring Checklist**

In development or staging, install a minimal bus:

```js
globalThis.RawNodeReactiveBus = {
  emit(name, payload) {
    console.debug(`[html.js] ${name}`, payload);
  },
};
```

Watch for:

| Event              | What it confirms                                 |
| ------------------ | ------------------------------------------------ |
| `onTemplateCreate` | Template planning/cache path is active           |
| `onBindStart`      | `r-*` attribute holes are being detected         |
| `onBindEnd`        | Programmatic directive mount finished            |
| `onMountNode`      | Constant DOM nodes are being inserted into holes |

> Tip
> Remove or gate noisy instrumentation in production unless you specifically need runtime diagnostics.

---

# **10. Code Review Checklist**

When reviewing a PR that uses `html.js`, ask:

1. **Are dynamic attributes expressed as `r-bind:*` or `h()` props?**
2. **Are event handlers passed as real functions, not inline strings?**
3. **Does every mount site have a teardown path?**
4. **Is `htmlUnsafe()` absent, or justified with sanitization?**
5. **Does hydration receive the correct `ctx` and `router`?**
6. **Are large lists delegated to list directives or stable DOM patterns?**
7. **Are repeated templates written as stable template literals?**
8. **Does the code avoid exposing privileged functions through broad ctx objects?**

---

# **11. Maintenance Guide**

## **11.1 When changing templates**

Changing static template shape affects:

* hole indexes
* anchor placement
* directive attribute-hole detection
* `attrHoles` metadata

So after template refactors, test:

* all event handlers
* all bound text/attributes
* all conditional/rendered subtrees
* hydration behavior if SSR is involved

---

## **11.2 When adding directives**

If a new directive should accept direct JS values, make sure it can be mounted through:

```js
applyDirectiveAttr(el, desc, ctx, { router });
```

This allows:

```js
html(ctx)`
  <div r-your-directive=${someValue}></div>
`;
```

to work through the attribute-hole path.

---

## **11.3 When changing scheduler policy**

Scheduler changes can affect perceived timing:

* microtask: fastest, can bunch work together
* rAF: smoother under visual updates
* idle: best for non-critical/background binding

Test with:

* low-end devices
* large SSR pages
* route transitions
* animation-heavy screens

---

# **12. Final Production Gate**

Before marking a feature as production-ready, verify:

| Gate          | Pass condition                                                    |
| ------------- | ----------------------------------------------------------------- |
| Rendering     | View mounts without throwing                                      |
| Reactivity    | Signals update the expected DOM only                              |
| Directives    | `r-on`, `r-bind`, `r-model`, and custom directives bind correctly |
| Hydration     | SSR DOM becomes interactive without full remount                  |
| Security      | No unsanitized `htmlUnsafe()`                                     |
| Cleanup       | Route/widget teardown calls disposal                              |
| Performance   | No long-task jank under realistic data size                       |
| Observability | Debug hooks can trace template/directive lifecycle when enabled   |

---

# **13. Summary**

`html.js` is small, but production usage depends on discipline:

* use directive attribute holes for dynamic behavior
* keep ctx narrow
* prefer in-place binding for hot updates
* treat `htmlUnsafe()` like `innerHTML`
* keep mount handles and dispose them
* tune scheduler policy for large pages
* validate hydration with real SSR markup

When these practices are followed, `html.js` gives RawNode Reactive a powerful rendering layer: **real DOM, no VDOM, fine-grained updates, directive interop, and zero build dependency**.

---

Reply: **“Begin Chapter 18”** to continue.
