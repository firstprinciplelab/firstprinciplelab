# **RawNode Reactive HTML — `resources/assets/js/reactive/libs/html.js` Documentation**

## **CHAPTER 9 — Debugging & Troubleshooting**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Debugging Mindset: Where Can Things Go Wrong?**

RawNode Reactive HTML (`html.js`) intentionally stays small and fast by:

* **Skipping a virtual DOM**
* Doing **direct DOM insertion**
* Binding reactivity using `effect()`
* Delegating “rich behavior” to the directive/binder pipeline (`compileAll`, `compile`, `compileOnBind`)

That means debugging becomes dramatically easier if you always ask:

### **Which stage failed?**

1. **Template planning** (cache + markers)
2. **Attribute-hole mounting** (programmatic `r-*` directive attributes like `r-on:click=${fn}`)
3. **Node/text hole binding** (`${value}`, `${() => value()}`, `${Node}`)
4. **Directive compilation** (mounting `r-*` behavior inside the resulting subtree)
5. **Disposal** (effects/listeners/observers cleaned up or leaking)

This chapter gives you **observable signals** for each stage and a **symptom → cause → fix** matrix.

---

# **2. Observability Tools Built Into This Module**

## **2.1 The `RawNodeReactiveBus` hooks (zero-cost unless installed)**

`html.js` contains several optional instrumentation taps that emit to a global bus if present. They are wrapped in `try { … } catch {}` so they never break production rendering.   

### **Emitted events (from `html.js`)**

| Event              | When it fires                                                     | Payload shape (as observed in code) |
| ------------------ | ----------------------------------------------------------------- | ----------------------------------- |
| `onTemplateCreate` | When a template plan is created and cached                        | `{ strings, plan }`                 |
| `onBindStart`      | Right before programmatic directive mounting of an attribute-hole | `{ el, desc, value }`               |
| `onBindEnd`        | After programmatic directive mounting of an attribute-hole        | `{ el, desc }`                      |
| `onMountNode`      | When a **constant Node** is inserted into a hole                  | `value` (the inserted node)         |

> Note
> These events are **not** emitted for every directive compile pass—only for the places where `html.js` explicitly calls `RawNodeReactiveBus?.emit(...)`.

### **Drop-in logger**

```js
// Put this early (before rendering)
globalThis.RawNodeReactiveBus = {
  emit(name, payload) {
    console.debug(`[RawNodeReactiveBus] ${name}`, payload);
  }
};
```

This immediately tells you:

* Are templates being created (or served from cache)?
* Are directive attribute-holes detected and mounted?
* Are holes inserting nodes?

---

## **2.2 “Hidden markers” in the DOM: comment anchors + sentinels**

RawNode Reactive HTML uses **deterministic markers** to locate and update holes:

### **Node/text holes**

Inserted into the static markup as paired comments:

* `<!--rnr:s i-->`
* `<!--rnr:e i-->`

These are later discovered with a comment `TreeWalker`. 

### **Attribute directive holes**

Only supported for **`r-*` directive attributes**. They are detected with a regex and replaced with a sentinel string like:

* `__RNR_ATTR_0__`, `__RNR_ATTR_1__`, …

Then the element is found by querying `[attr="sentinel"]`, mounted programmatically, and the attribute removed.  

> Tip
> When debugging, open DevTools → Elements and search for:
>
> * `rnr:s`
> * `__RNR_ATTR_`
>
> If you see markers but nothing updates, you’ve narrowed the failure to **binding/effects**, not template construction.

---

## **2.3 Directive lifecycle events (from the directives layer)**

While this chapter is scoped to `html.js`, you should know that **directive mounting** (`applyDirectiveAttr`) emits lifecycle phases via a `domxEmit()` bridge:

* `directive:mount:start`
* `directive:mount:end`
* `directive:update:start`
* `directive:update:end`
* `directive:unmount:start`
* `directive:unmount:end`
* `directive:error`

This comes from `directives.js` and depends on `domx.js` (external to this module). 

> Note
> If you already use DomX tooling/devtools, these directive events are often the fastest way to locate *why* a directive didn’t attach or update.

---

# **3. Troubleshooting Matrix (Symptom → Cause → Fix)**

The table below focuses on problems that are *specifically explainable* by `html.js` behavior and its integration points.

## **3.1 Rendering + binding failures**

| Symptom                                                                | Likely cause                                                                                                             | Fix                                                                            |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| **Nothing renders** (target stays empty)                               | `renderInto()` or `hydrate()` called with a falsy `target` → throws                                                      | Ensure `target` is a real DOM node. Both functions throw if missing.           |
| **Text renders once but never updates**                                | You passed a **value** instead of a **function** for live holes. Only `typeof value === "function"` becomes reactive.    | Use `${() => sig()}` (or `${sig}` if your signal is callable).                 |
| **A hole shows literal HTML entities (`&lt;div&gt;`) instead of HTML** | Strings are escaped by default (safe). Raw HTML requires `htmlUnsafe()`.                                                 | Wrap explicitly: `${htmlUnsafe("<b>hi</b>")}`.                                 |
| **A hole becomes blank / disappears after update**                     | The reactive function returns `null`/`undefined` and the engine inserts an empty text node (or clears between anchors).  | Return a string/Node, or return `""` for empty-but-present.                    |
| **Large template “partially binds”, then fills in later**              | Holes are bound in batches of **64** (`BATCH = 64`) with cooperative scheduling.                                         | This is expected. If undesirable, reduce hole count or mount smaller subtrees. |
| **Browser freezes during initial bind on huge templates**              | Binding is chunked, but directive compilation may still be heavy depending on subtree size                               | Prefer smaller islands. Also tune directive scheduler policy (see §5).         |

---

## **3.2 “My event handler / directive attribute didn’t bind”**

| Symptom                                                    | Likely cause                                                                                                                                          | Fix                                                                                                                   |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `r-on:click=${fn}` doesn’t work                            | The interpolation was **not detected as an attribute-hole** (regex only recognizes `r-*` attrs at a value boundary).                                  | Ensure the `${…}` is *exactly* in the attribute value position: `r-on:click=${handler}` or `r-on:click="${handler}"`. |
| You expected `class=${value}` to work but it breaks markup | **Only `r-*` attribute holes** are supported. Non-`r-*` attribute interpolations become comment markers, which is not valid inside attribute values.  | Use `r-bind:class=${…}` or build with `h()` props instead.                                                            |
| Event attributes vanish after render                       | Attribute-holes are mounted programmatically, then the attribute is removed to avoid re-processing.                                                   | This is expected. Use `RawNodeReactiveBus` events or directive lifecycle events to inspect binding instead.           |
| An attribute-hole logs `"[r-on:click] mount error"`        | `applyDirectiveAttr()` threw during mount; `html.js` catches and logs.                                                                                | Inspect the logged error; validate your ctx value and directive registration.                                         |

---

## **3.3 “My dynamically inserted Node isn’t reactive / directives don’t work inside it”**

| Symptom                                                                            | Likely cause                                                                                                                                                                                            | Fix                                                                                                                                                       |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| You return a Node from a reactive hole and its `r-*` directives don’t attach       | Newly inserted Nodes are compiled with `compileAll(out, ctx)` and `compileOnBind(out, ctx)` inside a deferred flush.                                                                                    | Make sure the inserted Node contains valid directive markup, and that compilation functions are present/working.                                          |
| `r-link` / router-driven directives don’t behave inside dynamically inserted Nodes | In the hole-update path, `compileAll(out, ctx)` is called **without passing `router`**.                                                                                                                 | Prefer returning a subtree built from `html(ctx)` where your directive mounting already had router context, or manually compile with router where needed. |
| You insert raw HTML (`htmlUnsafe`) and nested directives don’t bind                | Raw HTML insertion creates a fragment and inserts it, but does **not** automatically run compilation in the “object htmlUnsafe” branch unless it’s returned as a Node from the reactive function path.  | Prefer returning a Node (e.g., `html(ctx)\`...``) instead of raw HTML when you need directives inside.                                                    |

> Warning
> `htmlUnsafe()` is a DOM injection escape hatch. It is not a directive-aware template pipeline by itself—treat it as “trusted HTML only”.

---

# **4. Common Debugging Patterns (Copy/Paste)**

## **4.1 Confirm that template caching is working**

If you render the same template literal multiple times, `onTemplateCreate` should fire only once per `TemplateStringsArray` (WeakMap cache). 

```js
globalThis.RawNodeReactiveBus = {
  emit(name, payload) {
    if (name === "onTemplateCreate") {
      console.log("Template created:", payload.plan);
    }
  }
};

// Render same template multiple times:
// html`<div>${"x"}</div>`
// html`<div>${"x"}</div>`
```

If you see repeated `Template created` logs for the same callsite, you may be:

* Creating templates in different realms/bundles
* Hot-reloading and re-evaluating module scope
* Not using the same literal callsite

---

## **4.2 Confirm that directive attribute-holes are detected**

```js
globalThis.RawNodeReactiveBus = {
  emit(name, payload) {
    if (name === "onBindStart") {
      console.log("Directive hole mount:", payload.desc, payload.value, payload.el);
    }
  }
};

// Expect onBindStart to fire here:
const view = html({ handler: () => alert("hi") })`
  <button r-on:click=${() => alert("clicked")}>Click</button>
`;
```

If `onBindStart` never fires, your interpolation likely wasn’t recognized as an `r-*` attribute-hole. 

---

## **4.3 Debug “silent” directive compilation failures**

Many compile calls in `html.js` are wrapped in `try { ... } catch {}` (intentionally resilient). 

If you want failures to stop in DevTools:

```js
const origError = console.error;
console.error = (...args) => {
  debugger;          // break exactly when an error is logged
  origError(...args);
};
```

This is especially useful for catching:

* `[r-on/r-bind]` errors from the binder compiler 
* `"[r-on:click] mount error"` logs from attribute-hole mounting 

---

## **4.4 Inspect internal teardown handles**

### **`html\`...`` roots**

The returned root node is decorated with `.__rnr_dispose()` which stops the reactive hole effects created by `bindHole()`. 

```js
const view = html`<div>${() => Date.now()}</div>`;

console.log(typeof view.__rnr_dispose); // "function"
view.__rnr_dispose(); // stops hole effects
```

> Note
> In `html.js` as written, `__rnr_dispose()` tracks **hole disposers only** (from `bindHole`). Directive/binder cleanup is delegated to the directive systems themselves. 

### **`h()` nodes**

`h()` stores:

* `el.__h_ctx` (context for compile-on-bind placeholders)
* `el.__h_disposers` (reactive child text bindings) 

```js
const el = h("div", {}, () => "live");
console.log(el.__h_ctx);       // usually {}
console.log(el.__h_disposers); // array of cleanup fns
```

---

# **5. Scheduling Debug: “Why does it update later?”**

Two places in `html.js` intentionally “yield” work to keep the UI responsive:

1. **Hole binding is chunked** in groups of 64 (cooperative loop). 
2. Chunk scheduling uses the directive scheduler policy mode: `microtask` / `raf` / `idle`. 

If you observe a delay between mount and “everything becoming interactive”:

* This can be normal for very large trees.
* You can tune the directive scheduler policy in the directives layer (external to this module).

> Tip
> If you’re diagnosing “it binds only after a frame”, temporarily force `microtask` scheduling so it completes ASAP.

(Policy is fetched via `getDirectiveSchedulerPolicy()` in `html.js`.) 

---

# **6. SSR / Hydration Debugging Notes**

## **6.1 Hydration doesn’t create DOM — it compiles in place**

`hydrate(target, view, opts)` does one of two things:

* If `view` exists: it mounts via `renderInto()`
* Then it runs compile passes **on the existing `target` subtree** without recreating DOM 

```js
hydrate(document.querySelector("#app"), null, {
  ctx: { /* handlers, signals */ },
  router: myRouter
});
```

If hydration “does nothing”, confirm:

* `target` actually contains SSR HTML
* Your directives/binders exist in that HTML
* Your `ctx` contains the referenced keys

## **6.2 Target is required**

Both `renderInto()` and `hydrate()` throw if `target` is missing. 

---

# **7. Quick “First Questions” Checklist**

When something feels off, answer these in order:

1. **Did my template plan build?**
   Look for `onTemplateCreate`. 

2. **Are my holes present?**
   Search DOM for `rnr:s` / `rnr:e`.

3. **Is the hole reactive?**
   Only functions become live-bound. 

4. **Did my directive attribute-hole mount?**
   Look for `onBindStart` / `onBindEnd`. 

5. **Did compilation run?**
   Remember: compile calls may swallow errors—watch console or use `debugger` on `console.error`. 

6. **Am I leaking?**
   If you repeatedly mount/unmount, confirm you call disposal hooks (`renderInto(...).dispose()`, etc.). 

---

# **8. Summary**

In `html.js`, debugging is best done by **observing the pipeline**:

* **Template caching** (`onTemplateCreate`)
* **Directive attribute-hole mounts** (`onBindStart`/`onBindEnd`)
* **Hole updates** (comment anchors + `effect()` behavior)
* **Compilation** (which may catch errors silently)
* **Cleanup** (hole disposers via `__rnr_dispose`, with directive/binder cleanup delegated outward)

Once you know which stage is failing, the fix is usually very small and very local.

---

Reply: **“Begin Chapter 10”** to continue.
