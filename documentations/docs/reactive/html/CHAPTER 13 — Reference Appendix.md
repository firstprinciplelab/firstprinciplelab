# **RawNode Reactive — `resources/assets/js/reactive/libs/html.js` Documentation**

## **CHAPTER 13 — Reference Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **13.1 Glossary (Module-Specific Terms)**

This glossary focuses on vocabulary that appears *implicitly* in the `html.js` implementation: cache records, dynamic “holes”, directive mounting, and lifecycle/cleanup markers. 

| Term                                  | Meaning in `html.js`                                                                                                                                                                    | Where You’ll See It                                             |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| **Template plan**                     | The cached “static skeleton” of a template literal: `{ markup, attrHoles }`. The plan is derived from `TemplateStringsArray` and reused across renders.                                 | `TPL_CACHE` / `getTemplatePlan()`                               |
| **Markup skeleton**                   | The concatenated template strings plus deterministic markers inserted for interpolations. It’s stored as a trimmed string.                                                              | `rec = { markup: markup.trim(), attrHoles }`                    |
| **Hole**                              | A single `${...}` interpolation point in a template literal. Holes are either **node/text holes** (comment anchors) or **attribute holes** (sentinel values).                           | `MARK_S(i)/MARK_E(i)` or `ATTR_SENT(...)`                       |
| **Node/Text hole**                    | A hole that becomes a pair of comment anchors: `<!--rnr:s i--> ... <!--rnr:e i-->`. Dynamic values render between these anchors.                                                        | `MARK_S(i) + MARK_E(i)` / `findAnchors()`                       |
| **Attribute hole**                    | A hole *only* recognized when it appears at an `r-*` attribute value boundary (e.g. `r-on:click=${handler}`). It is represented by a sentinel string inserted into the attribute value. | `RX_ATTR_SUFFIX` / `attrHoles.push({ name, sentinel, index })`  |
| **Sentinel**                          | A deterministic token like `__RNR_ATTR_0__` inserted into an attribute value so the owning element can be found and wired programmatically.                                             | `ATTR_SENT()` / `findByAttr(...)`                               |
| **Directive mounting (programmatic)** | For attribute holes, `html.js` does *not* leave the directive attribute in the DOM for the scanner; it calls `applyDirectiveAttr(...)` directly, then removes the attribute.            | `applyDirectiveAttr(...)` + `el.removeAttribute(...)`           |
| **Chunked binding**                   | Binding many holes is time-sliced into small batches (`BATCH = 64`) using a scheduler policy (microtask / rAF / idle).                                                                  | `scheduleChunk(step)` / `BATCH = 64`                            |
| **Disposer**                          | A function that stops live bindings (effects) for dynamic holes. `html.js` collects disposers and attaches a single cleanup hook to the returned root.                                  | `node.__rnr_dispose = function () {...}`                        |
| **Raw HTML injection object**         | An explicit opt-in wrapper `{ __html: string }` created by `htmlUnsafe(str)`. When encountered in a hole, it’s inserted via `innerHTML` parsing into a fragment.                        | `export function htmlUnsafe(str) { return { __html: ... } }`    |
| **`h()` element factory context**     | A tiny per-element context stored as `el.__h_ctx` to allow `compileOnBind/compileAll/compileRegistry` to resolve placeholder symbols created by `h()`.                                  | `el.__h_ctx[...] = ...`                                         |

---

# **13.2 Emitted Events & Instrumentation Hooks**

`html.js` includes **optional “bus taps”** via `globalThis.RawNodeReactiveBus?.emit?.(...)`. These are wrapped in `try/catch`, so they never break rendering if the bus is absent or misbehaves. ✅ Confirmed.

> Note
> `RawNodeReactiveBus` is **not defined** in this module. It’s an **external optional dependency** whose only assumed behavior is: `emit(eventName: string, payload: any)`. ⚠️ External dependency. 

## **13.2.1 Event Reference Table**

| Event name         | When it fires                                                                            | Payload shape                                            | Stability       |
| ------------------ | ---------------------------------------------------------------------------------------- | -------------------------------------------------------- | --------------- |
| `onTemplateCreate` | When a new template plan is created and cached for a `TemplateStringsArray`.             | `{ strings, plan }` where `plan = { markup, attrHoles }` | 🧪 Internal tap |
| `onBindStart`      | Right before an attribute-hole directive is mounted via `applyDirectiveAttr`.            | `{ el, desc, value }`                                    | 🧪 Internal tap |
| `onBindEnd`        | Immediately after `applyDirectiveAttr` finishes (or errors) for an attribute-hole mount. | `{ el, desc }`                                           | 🧪 Internal tap |
| `onMountNode`      | When a **constant Node** (non-function) is inserted into a node/text hole.               | `Node` (the inserted node)                               | 🧪 Internal tap |

All four are emitted via optional chaining + try/catch.

---

## **13.2.2 Payload Details (Exact Shapes)**

### **`onTemplateCreate`**

Emitted from `getTemplatePlan(strings)` right after caching the plan. 

```ts
type TemplatePlan = {
  markup: string; // trimmed skeleton HTML
  attrHoles: Array<{
    name: string;     // e.g. "r-on:click" or "r-bind:textContent"
    sentinel: string; // e.g. "__RNR_ATTR_0__"
    index: number;    // interpolation index in values[]
  }>;
};

type OnTemplateCreatePayload = {
  strings: TemplateStringsArray;
  plan: TemplatePlan;
};
```

Confirmed by: `{ strings, plan: rec }` where `rec = { markup: markup.trim(), attrHoles }`. 

---

### **`onBindStart` / `onBindEnd`**

These events cover the programmatic attribute-hole mounting path.

```ts
type OnBindStartPayload = {
  el: Element;           // the element with the sentinel attribute value
  desc: AttrDescriptor;  // returned by parseAttrDescriptor(rec.name, key)
  value: any;            // the actual interpolated value placed into localCtx[key]
};

type OnBindEndPayload = {
  el: Element;
  desc: AttrDescriptor;
};
```

✅ Confirmed details:

* `desc` is built from the **attribute name** (`rec.name`) and a temp symbol key (`__rnr_val_${j}__`) passed as the descriptor’s `expr`. 
* `value` is `localCtx[key]`, where `localCtx` overlays the provided `ctx` via `Object.create(ctx || null)`. 
* The directive attribute is then removed to prevent downstream compilers from re-processing it. 

---

### **`onMountNode`**

Emitted when a hole value is a Node (not a function/signal). 

```ts
type OnMountNodePayload = Node;
```

This is emitted *after* insertion between anchors. 

---

## **13.2.3 Example: Logging All html.js Bus Events**

This example is intentionally “drop-in”: it defines a minimal bus with `emit()`. ✅ Confirmed the module uses `RawNodeReactiveBus.emit(name, payload)` when present.

```js
// Define an optional bus BEFORE you start creating templates:
globalThis.RawNodeReactiveBus = {
  emit(name, payload) {
    console.log(`[RawNodeReactiveBus] ${name}`, payload);
  }
};

// Now use html.js as usual:
import { html } from "./html.js";
import { signal } from "./reactivity.js";

const count = signal(0);

const view = html`
  <button r-on:click=${() => count.set(c => c + 1)}>
    Count: ${count}
  </button>
`;
document.body.appendChild(view);
```

> Tip
> If you already have a bus object, you can “monkey-patch” `emit` to keep compatibility with other subsystems. `html.js` only cares that `.emit` exists. 

---

# **13.3 Lifecycle Phases (Hook Points You Can Rely On)**

This appendix treats “lifecycle hooks” as **observable phases** in the `build()` pipeline and teardown behavior.

## **13.3.1 Build & Mount Timeline**

This is the actual runtime sequence used by `build(strings, values, ctx, router)`. ✅ Confirmed.

```
html`...` / html(ctx)`...`
        |
        v
getTemplatePlan(strings)  --> cache plan (WeakMap)
        |                        |
        |                        +--> emit "onTemplateCreate" (optional)
        v
<template>.innerHTML = plan.markup
        |
        v
frag = tpl.content  (DocumentFragment)
        |
        +--> 1) Attribute holes:
        |       findByAttr(... sentinel ...)
        |       parseAttrDescriptor(...)
        |       emit onBindStart (optional)
        |       applyDirectiveAttr(...)
        |       emit onBindEnd (optional)
        |       removeAttribute(rec.name)
        |
        +--> 2) Node/Text holes:
        |       bindHole(...)  (chunked in groups of 64)
        |         - constants insert immediately
        |         - functions create effects
        |         - raw html inserts fragment
        |
        +--> 3) Defer compilation (single flush):
                compileAll(frag, ctx, router)
                compileRegistry(frag, ctx, router)
                compileOnBind(frag, ctx)
        |
        v
return (single child ? child : frag) + attach node.__rnr_dispose()
```

Key guarantees:

* **Attribute-hole directive mounting happens synchronously** before deferred compilation so sentinels are cleared early. ✅ Confirmed by the inline comment and structure. 
* **Non-attribute holes are bound chunked** (`BATCH = 64`) with `scheduleChunk(...)`, which follows directive scheduler policy mode (`microtask`/`raf`/`idle`). ✅ Confirmed.
* **Compilation is deferred** via `deferEffects(() => { ...compilers... })`. ✅ Confirmed. 

---

## **13.3.2 Teardown (Cleanup Lifecycle)**

The module’s primary cleanup contract is:

* `build()` attaches a `__rnr_dispose()` function to the returned root node (or fragment), which runs all live-hole disposers it collected. ✅ Confirmed. 
* `renderInto(...)` collects that disposer (if present) and returns `{ dispose() }` that calls it. ✅ Confirmed. 
* `hydrate(...)` returns `{ dispose() }` that calls `mounted.dispose()` if a `view` was mounted via `renderInto`. ✅ Confirmed. 

> Warning
> `__rnr_dispose()` only covers **disposers created by `html.js` hole binding**. Directive-related cleanup is delegated to the directives system (via `compileAll/compileRegistry/compileOnBind`) and whatever cleanup mechanisms those modules use. This is a design boundary, not a bug. ✅ Confirmed separation of responsibilities in `build()` and `hydrate()`.

---

# **13.4 Internal State & Metadata Snapshots**

This section lists internal shapes you may observe on nodes for debugging, testing, or tooling. Treat these as **internal** (`🧪`) unless explicitly part of public API.

## **13.4.1 Template Plan Cache Record**

```ts
type TemplatePlan = {
  markup: string;
  attrHoles: Array<{
    name: string;
    sentinel: string;
    index: number;
  }>;
};
```

* Stored in `TPL_CACHE: WeakMap<TemplateStringsArray, TemplatePlan>`. ✅ Confirmed. 
* `markup` is `trim()`med before caching. ✅ Confirmed. 

---

## **13.4.2 Hole Marker Comments (DOM Snapshot)**

For each non-attribute hole index `i`, the markup skeleton contains:

* `<!--rnr:s i-->`
* `<!--rnr:e i-->`

Then `findAnchors(...)` discovers them by scanning **comment nodes** and matching:

* `node.nodeValue === "rnr:s i"`
* `node.nodeValue === "rnr:e i"` ✅ Confirmed. 

> Note
> If you inspect the DOM, you’ll see actual HTML comments. Internally, `.nodeValue` omits the `<!-- -->` wrapper and contains only the text. ✅ Confirmed by `findAnchors()` logic. 

---

## **13.4.3 Root Disposal Hook**

The node returned from `build(...)` is either:

* the single root child (`frag.firstChild`), OR
* the full `DocumentFragment` if multiple root nodes exist. ✅ Confirmed. 

In both cases, `build()` attaches:

```ts
type HtmlJsRoot = (Node | DocumentFragment) & {
  __rnr_dispose?: () => void;
};
```

Where `__rnr_dispose()` runs every disposer collected from live holes. ✅ Confirmed. 

---

## **13.4.4 `h()` Context & Disposers (Internal Debug Shape)**

`h(tag, props, ...children)` may attach:

```ts
type HElementInternals = HTMLElement & {
  __h_ctx?: Record<string, any>;          // placeholder values for compileOnBind/compileAll/compileRegistry
  __h_disposers?: Array<() => void>;      // disposers for reactive text-children created by h()
};
```

Confirmed:

* Event and bind placeholders are stored under `el.__h_ctx["__h_on_${evt}"]` / `el.__h_ctx["__h_bind_${key}"]`.
* Reactive function children create `effect(...)` and push a disposer into `el.__h_disposers`.
* After creation, compilation is deferred and run only on that node: `compileOnBind(el, el.__h_ctx || {})`, then `compileAll`, then `compileRegistry`.

> Warning
> `h()` stores disposers in `el.__h_disposers`, but this module does **not** automatically call them. If you create many `h()` elements with reactive children and remove them manually, you should ensure your overall system disposes effects appropriately (e.g., via directive cleanup, an owning scope, or your own disposal convention). ✅ Confirmed by presence of the disposer array and absence of an auto-call in `h()` itself. 

---

## **13.4.5 Raw HTML Injection Shape (Public Helper)**

`htmlUnsafe(str)` returns:

```ts
type HtmlUnsafe = { __html: string };
```

When such a value is found in a hole, `html.js` parses it via `innerHTML` into a `DocumentFragment` and inserts it between anchors. ✅ Confirmed.

---

# **13.5 Global Namespace Appendix (UMD / Script-Tag Mode)**

In browser-like environments with a `globalThis/window/global`, `html.js` publishes:

```js
globalThis.RawNodeReactiveHTML = {
  html,
  h,
  renderInto,
  hydrate,
  htmlUnsafe
}
```

✅ Confirmed. 

This is **idempotent** (`|| { ... }`) and does not overwrite an existing namespace object. 

---

# **13.6 Safe Selector Helpers Appendix (Why `:` in Attributes Doesn’t Break You)**

When mounting **attribute holes**, `html.js` must locate an element whose attribute name might contain characters like `:` (e.g. `r-on:click`). It uses:

* `CSS.escape()` when available (preferred)
* a conservative fallback escaping implementation
* a manual `TreeWalker` fallback if `querySelector` fails. ✅ Confirmed.

In particular:

* `findByAttr(root, name, value)` tries `root.querySelector([escapedName="escapedValue"])`, and if that throws, it scans elements via a `TreeWalker`.

> Tip
> This design is intentionally “belt and suspenders”: it avoids edge-case selector parsing issues while still taking the fast path when possible. ✅ Confirmed by try/catch querySelector + TreeWalker fallback. 

---

# **13.7 Summary**

In this appendix you now have:

* A glossary for how `html.js` thinks about template compilation (plans, holes, anchors, sentinels). 
* A complete list of optional emitted events (`RawNodeReactiveBus`) and their payload shapes (`onTemplateCreate`, `onBindStart`, `onBindEnd`, `onMountNode`).
* Teardown guarantees (`__rnr_dispose`, `renderInto().dispose`, `hydrate().dispose`).
* Practical internal state snapshots you can use for tooling and debugging (`TemplatePlan`, anchor comments, `__h_ctx`, `__h_disposers`).
* The exact global UMD namespace shape (`RawNodeReactiveHTML`). 

---

## ✅ **CHAPTER 13 COMPLETE — Reference Appendix**

Reply: **“Begin Chapter 14”** to continue.
