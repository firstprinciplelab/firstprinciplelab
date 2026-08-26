# **RawNode Reactive — Engine.js Documentation**

## **CHAPTER 19 — Testing, Validation & Release Certification**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter turns the `resources/assets/js/reactive/core/Engine.js` documentation into a practical validation guide. It keeps the same chaptered, reference-first style used throughout the supplied documentation baseline, but focuses entirely on **how to prove your Engine integration is correct before release**. 

`Engine.js` is a high-leverage module, which means a good test strategy must cover more than one layer. The current source spans constructor-time SSR state seeding, raw template compilation, dynamic module importing, named-view loading, proxy-backed context access, Blade-style helper installation, fresh DOM rendering, SSR hydration, legacy morph hydration, component rendering, and string output. A reliable release process should validate each of those contracts explicitly. 

---

# **2. What This Chapter Tests**

The validation plan in this chapter is built around the engine’s real public behavior.

| Validation Area    | What you are proving                                                        |
| ------------------ | --------------------------------------------------------------------------- |
| Constructor boot   | SSR state, store seeding, cache creation, config wiring                     |
| Compilation        | `compile()` produces reusable JS module code                                |
| Module import      | `importCode()` turns compiled JS into executable view modules               |
| Named view loading | AOT/JIT view resolution behaves as expected                                 |
| Rendering          | `render()` produces mounted DOM and resolves layouts                        |
| Hydration          | `hydrate()` / `hydrateDom()` activate existing DOM correctly                |
| Components         | props, `$attributes`, slots, named slots, inline/file-backed components     |
| Output safety      | escaped output stays escaped, raw output stays raw                          |
| String rendering   | `renderToString()` behavior matches current source, including layout caveat |
| Regression         | future code changes do not silently alter established engine contracts      |

Those areas map directly to the current `VanillaBlade` class and its collaborators in `ViewLoader.js`, `Compiler.js`, the component bridge, the Live DOM adapter, and directive fallback binding.     

---

# **3. Testing Strategy: Layer by Layer**

The safest test strategy is to validate the engine from the inside out.

```text
1. compile source
2. import compiled module
3. execute view
4. render mounted DOM
5. resolve layouts
6. render components
7. hydrate SSR DOM
8. verify helpers, slots, attributes, and store state
```

That order matches the real pipeline:

* `compile()` runs `Lexer → Parser → Compiler`
* `importCode()` loads the generated module
* `_executeView()` normalizes direct functions and compiler-thunk views
* `render()` mounts DOM through the component bridge
* `hydrate()` / `hydrateDom()` activate existing DOM
* `renderToString()` runs the named-view string path with a layout-specific caveat   

> **Tip**
>
> Do not start with “full app” tests only. Small contract tests catch engine regressions faster and tell you *which stage* failed.

---

# **4. Minimal Test Harness**

Before writing assertions, create a tiny repeatable browser harness.

```html
<script>
  window.__RAWNODE_VIEW_BASE__ = "/build/test/views";
  window.__RAWNODE_BUILD_ID__ = "test";
  window.__RAWNODE_VIEW_AOT__ = true;
</script>

<script type="application/json" id="__RAWNODE_STATE__">
{
  "ctx": {
    "old": { "email": "ada@example.com" },
    "errors": { "email": ["Email is required"] }
  }
}
</script>

<div id="app"></div>
<div id="hydrate-root">
  <button r-on:click="save">Save</button>
</div>

<script type="module">
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

  const engine = new VanillaBlade({
    dev: true,
    components: {
      alert: `<div{{ $attributes.class('alert') }}>{{ $slot }}</div>`
    }
  });

  window.__engine = engine;
</script>
```

This harness covers the most important engine inputs: SSR state, named-view globals, an empty fresh-render root, and a pre-rendered hydration root. The constructor reads `#__RAWNODE_STATE__`, stores `config`, creates `templateCache`, adopts or creates a store, and initializes `StyleScoper`, while named-view behavior is driven by the AOT globals consumed by `ViewLoader.js`.  

---

# **5. Constructor Contract Tests**

These are the first tests worth running because many later behaviors depend on them.

## **5.1 Constructor sanity**

```js
const engine = window.__engine;

console.assert(!!engine, "Engine instance should exist");
console.assert(!!engine.config, "config should be stored");
console.assert(!!engine.templateCache, "templateCache should exist");
console.assert(!!engine.store, "store should exist");
console.assert(!!engine.scoper, "StyleScoper instance should exist");
```

## **5.2 SSR state seeding**

```js
console.assert(
  engine.store.cache.get("old").email === "ada@example.com",
  "SSR old input should be seeded into store.cache"
);

console.assert(
  engine.store.cache.get("errors").email[0] === "Email is required",
  "SSR errors should be seeded into store.cache"
);
```

These assertions are grounded in the constructor’s actual behavior: it checks `globalThis.__RAW_STATE__`, then `#__RAWNODE_STATE__`, parses `{ ctx }` or direct objects, creates store/cache state, and merges server data into `store.cache`. The helper layer later reads `old` and `errors` from that same cache. 

---

# **6. `compile()` + `importCode()` Contract Tests**

These tests prove that raw template source compilation works independently of named-view loading.

## **6.1 Basic compile/import path**

```js
const source = `
  <section>
    <h1>{{ user.name }}</h1>
    <p>{{ user.role }}</p>
  </section>
`;

const jsCode = await __engine.compile(source);
console.assert(typeof jsCode === "string" && jsCode.includes("export function render"), "compile() should return JS module code");

const mod = await __engine.importCode(jsCode);
console.assert(typeof mod.render === "function", "importCode() should expose render(ctx)");
```

## **6.2 Execution through `render()`**

```js
const mounted = await __engine.render(mod.render, {
  user: { name: "Ada", role: "Engineer" }
});

console.assert(mounted instanceof HTMLDivElement, "render() should return a wrapper div");
console.assert(mounted.getAttribute("data-rnr-mounted") === "true", "wrapper should be marked mounted");
console.assert(mounted.textContent.includes("Ada"), "rendered output should include compiled data");
```

This matches the actual engine path: `compile()` checks `templateCache`, runs `Lexer`, `Parser`, and `Compiler`, then returns JS code; `importCode()` dynamically imports that code; `render()` accepts the resulting `mod.render`, executes it through `_executeView()`, wraps the result in `DynamicView`, mounts it, and marks the wrapper container.   

---

# **7. Named View Contract Tests**

These tests validate what happens when strings are passed to `render()` and related methods.

## **7.1 A named string must mean “view name”**

```js
const bad = await __engine.render("<h1>Hello</h1>", {});
console.assert(
  bad.textContent.includes("Error loading view"),
  "render(string) should treat string as a view name, not raw template source"
);
```

## **7.2 AOT named-view path**

```js
const page = await __engine.render("pages.home", {
  user: { name: "Ada" }
});

console.assert(page.getAttribute("data-rnr-mounted") === "true", "named view render should mount successfully");
```

## **7.3 JIT fallback path**

Run the same test with:

```js
window.__RAWNODE_VIEW_AOT__ = false;
window.$raw = { dev: { enabled: true }, build: { id: "dev" } };
```

Then assert that the view still renders.

These checks reflect the current loader contract: `render(string)` routes through `loadView()`, `normalizeViewName()` canonicalizes names, `viewCache` short-circuits repeated loads, AOT imports are tried first from `__RAWNODE_VIEW_BASE__`, and browser-side JIT compilation is the fallback.  

> **Warning**
>
> Current-source behavior is asymmetric here: `engine.compile()` forwards `libPath` and custom directives into `Compiler`, but named-view JIT in `ViewLoader.js` does not. A robust test suite should include at least one case that proves your app does not accidentally depend on that missing bridge.  

---

# **8. Layout Resolution Tests**

`render()` and `renderToString()` do not currently behave the same for layouted views, so you should test both intentionally.

## **8.1 Browser-side layout resolution**

```js
const mounted = await __engine.render("pages.home", {
  user: { name: "Ada" }
});

console.assert(
  mounted.textContent.includes("Ada"),
  "layouted browser render should still include child content"
);
```

## **8.2 String rendering layout caveat**

```js
const html = await __engine.renderToString("pages.home", {
  user: { name: "Ada" }
});

console.assert(typeof html === "string", "renderToString() should return a string");
```

If the view returns layout metadata, the expected current behavior is **not** “full layout HTML.” The engine currently returns only:

```js
"\n" + (result.sections["content"] || "")
```

That behavior comes directly from `renderToString()`, while `render()` resolves the layout by loading and executing the layout view. A regression suite should lock this difference down so application behavior stays predictable.  

---

# **9. Component Contract Tests**

These tests validate the Blade-style component system, especially inline component templates, attributes, and slots.

## **9.1 Inline component render**

```js
const mounted = await __engine.render(async (ctx) => {
  return await ctx.renderComponent(
    "alert",
    { class: "success" },
    { title: "Saved" },
    "Profile updated."
  );
}, {});

console.assert(mounted.textContent.includes("Profile updated."), "component default slot should render");
console.assert(mounted.textContent.includes("Saved"), "named slot should render");
```

## **9.2 Attribute merging**

Use a component template like:

```blade
<button{{ $attributes.merge({ type: 'button' }).class('btn') }}>
  {{ $slot }}
</button>
```

Then verify:

* `type="button"` exists
* merged classes exist
* boolean attributes serialize correctly

## **9.3 Named slot alias exposure**

For a component using `<x-slot name="title">`, verify all of the following inside the component template:

* `title`
* `$title`
* `hasTitle`
* `$hasTitle`

These tests matter because `renderComponent()` is doing real context shaping: it normalizes names, chooses inline or file-backed components, builds `AttributesBag`, wraps slot content with safe HTML, creates a slot bag, and injects named slot aliases plus `hasX` booleans before executing the component view. 

> **Warning**
>
> Manual slot strings passed to `renderComponent()` are treated as trusted HTML by the receiving component. That behavior should be tested and documented in application code, especially if any slot content originates outside trusted templates. 

---

# **10. Hydration Contract Tests**

Hydration tests should always be split by method, because the methods are intentionally different.

## **10.1 `hydrateDom()`**

```js
let saved = false;

const ctx = await __engine.hydrateDom(document.getElementById("hydrate-root"), {
  save() {
    saved = true;
  }
});

document.querySelector("#hydrate-root button").click();

console.assert(saved === true, "hydrateDom() should attach click behavior");
console.assert(
  document.getElementById("hydrate-root").getAttribute("data-rnr-mounted") === "true",
  "hydrateDom() should mark the container as mounted"
);
console.assert(!!ctx, "hydrateDom() should return the proxy context");
```

## **10.2 `hydrate()`**

```js
let submitted = false;

await __engine.hydrate(document.getElementById("hydrate-root"), "pages.home", {
  save() {
    submitted = true;
  }
});

document.querySelector("#hydrate-root button").click();
console.assert(submitted === true, "hydrate() should attach click behavior");
```

## **10.3 What to assert explicitly**

For `hydrate()` in the current source, assert the following current behavior instead of assuming more:

* the named view is loaded
* the existing DOM is activated
* the method does **not** regenerate or replace HTML in its method body after loading the view
* `data-rnr-mounted="true"` is written only in the Live DOM adapter branch

Those details are visible directly in `Engine.hydrate()`, the adapter bridge, and the `compileAll()` fallback. A mature test suite should preserve that distinction until the behavior is intentionally changed.   

---

# **11. Legacy Hydration Regression Test**

`hydrateOLD()` is legacy, but if your app still depends on it, test it directly rather than assuming it behaves like modern hydration.

```js
await __engine.hydrateOLD(document.getElementById("hydrate-root"), "pages.home", {
  count: 1
});
```

What to validate:

* the view executes repeatedly inside an effect
* morphing happens when `window.rawnodelivedom` is available
* `compileAll()` is called after morphing
* the method does **not** return a disposer

This is a compatibility path, not the modern recommended path. If your app does not depend on it, keep a smoke test only and prefer heavy validation around `hydrateDom()` and `hydrate()`. 

---

# **12. Output Safety Tests**

These tests make sure the engine’s trust boundaries remain intact.

## **12.1 Escaped interpolation**

```js
const code = await __engine.compile(`<p>{{ value }}</p>`);
const mod = await __engine.importCode(code);
const mounted = await __engine.render(mod.render, {
  value: `<script>alert("x")</script>`
});

console.assert(
  mounted.innerHTML.includes("&lt;script&gt;") || mounted.textContent.includes('<script>alert("x")</script>'),
  "compiled escaped interpolation should not inject raw script HTML"
);
```

## **12.2 Raw interpolation**

```js
const code = await __engine.compile(`<p>{!! value !!}</p>`);
const mod = await __engine.importCode(code);
const mounted = await __engine.render(mod.render, {
  value: `<strong>trusted</strong>`
});

console.assert(
  mounted.querySelector("strong"),
  "raw interpolation should preserve trusted HTML"
);
```

## **12.3 Direct JS view escaping**

```js
const mounted = await __engine.render((ctx) => `
  <p>${ctx.escape('<em>unsafe</em>')}</p>
`, {});

console.assert(
  mounted.innerHTML.includes("&lt;em&gt;unsafe&lt;/em&gt;") || mounted.textContent.includes("<em>unsafe</em>"),
  "direct JS view should escape only when ctx.escape() is called"
);
```

These tests reflect three distinct engine contracts:

* compiled `{{ ... }}` escapes
* compiled `{!! ... !!}` does not
* direct JavaScript view functions must escape manually through `ctx.escape(...)`  

---

# **13. Store + Helper Integration Tests**

These tests validate the helper layer, not just rendering.

## **13.1 Flash and error helpers**

```js
const mounted = await __engine.render((ctx) => `
  <div>
    <span class="old">${ctx.escape(ctx.old("email", ""))}</span>
    <span class="error">${ctx.escape(ctx.getError("email") || "")}</span>
  </div>
`, {});

console.assert(mounted.textContent.includes("ada@example.com"), "old() should read from SSR-seeded store state");
console.assert(mounted.textContent.includes("Email is required"), "getError() should read from SSR-seeded store state");
```

## **13.2 CSRF and method helpers**

```js
const mounted = await __engine.render((ctx) => `
  <form>
    ${ctx.csrfField()}
    ${ctx.methodField("PUT")}
  </form>
`, {
  _csrf: "token"
});

console.assert(mounted.querySelector('input[name="_token"]'), "csrfField() should emit token field");
console.assert(mounted.querySelector('input[name="_method"][value="PUT"]'), "methodField() should emit spoofed method");
```

These helpers are installed in `_setupEnv()` and read directly from store/cache or data. Testing them proves the constructor, store integration, helper injection, and proxy exposure all agree. 

---

# **14. Regression Cases You Should Freeze**

These are the most valuable long-term regression checks for `Engine.js`.

| Regression Case                                                                | Why it matters                                   |
| ------------------------------------------------------------------------------ | ------------------------------------------------ |
| `render(string)` means named view                                              | Prevents accidental API ambiguity                |
| `compile()` + `importCode()` path remains stable                               | Protects playgrounds, docs, and inline templates |
| `renderToString()` layout caveat stays intentional                             | Prevents SSR surprises                           |
| `hydrateDom()` does not load a view                                            | Preserves the lightest SSR activation path       |
| `hydrate()` loads a named view but does not rerender HTML in method body       | Preserves current activation-first semantics     |
| inline components compile through engine compile path                          | Preserves directive/libPath behavior there       |
| named JIT views do not inherit engine directives unless intentionally changed  | Prevents hidden environment drift                |
| component errors are blank in production and diagnostic in dev/debug/localhost | Protects user-facing output                      |

These are not theoretical. They are exactly the kinds of behaviors that tend to drift during framework maintenance unless they are pinned by tests.  

---

# **15. Release Certification Checklist**

Before releasing an app or framework update that depends on `Engine.js`, sign off on each item below.

* [ ] Constructor reads SSR payload correctly.
* [ ] Custom store has a compatible `cache` API.
* [ ] `compile()` returns importable JS code.
* [ ] `importCode()` works in the target runtime.
* [ ] Named AOT views load from the configured base path.
* [ ] JIT fallback works in development where expected.
* [ ] Layouted browser render works through `render()`.
* [ ] `renderToString()` behavior is tested explicitly for layouted views.
* [ ] Inline components render with props, `$attributes`, and slots.
* [ ] Manual slot content is sanitized or explicitly trusted.
* [ ] `hydrateDom()` activates SSR markup correctly.
* [ ] `hydrate()` behavior is verified with and without the Live DOM adapter.
* [ ] `hydrateOLD()` is either tested for compatibility or intentionally unused.
* [ ] Direct JavaScript views escape untrusted content manually.
* [ ] Production config does not expose component diagnostics unintentionally.

That checklist is simply the engine’s real contract turned into release gates.

---

# **16. Summary**

`Engine.js` is best validated as a set of contracts, not as one giant black-box rendering function.

The most important tests prove that:

* raw template source compiles and imports correctly
* named views resolve through the expected AOT/JIT path
* `render()` creates mounted DOM and resolves layouts
* components expose `$attributes`, `$slot`, `$slots`, and named slot aliases correctly
* SSR state reaches helpers like `old()` and `getError()`
* hydration activates existing DOM without silently becoming a fresh-render path
* output-safety boundaries remain exactly where the source says they are   

The single most useful rule in this chapter is:

> **Test the engine by pipeline stage, and freeze the current asymmetries intentionally.**

That includes the named-view JIT/compiler-option gap, the `render()` vs `renderToString()` layout difference, and the `hydrate()` vs `hydrateDom()` split. When those are explicit in tests, the engine stays predictable even as the wider framework evolves.

Reply: **“Begin Chapter 20”** to continue.
