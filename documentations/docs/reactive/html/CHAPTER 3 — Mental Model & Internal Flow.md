# **RawNode Reactive HTML — resources/assets/js/reactive/libs/html.js Documentation**

## **CHAPTER 3 — Mental Model & Internal Flow**

*(Production-Grade, Enterprise-Level Documentation)*

---

RawNode Reactive’s `html.js` is a **DOM-first template engine** that gives you:

* **Fine-grained updates** (via `effect()` — no VDOM, no diffing)
* **Deterministic template caching** (via `WeakMap<TemplateStringsArray, Plan>`)
* **Two kinds of “holes”** (text/node holes + directive-attribute holes)
* **Directive interoperability** (registry directives + legacy `r-on` / `r-bind`)
* **Cooperative scheduling** (batch binding + deferred directive compilation)

This chapter explains the mental model you need to reason about correctness, performance, and cleanup.

---

# **1. The Big Picture: “Plan → Stamp → Bind → Compile”**

When you write:

```js
const view = html(ctx)`
  <button r-on:click=${onClick}>
    Count: ${count}
  </button>
`;
```

`html.js` does **four distinct phases**:

1. **Plan** (cached): prebuild a static HTML skeleton with deterministic markers
2. **Stamp**: parse that HTML into DOM (`<template>.content`)
3. **Bind** (fine-grained): connect dynamic values to specific holes (anchors)
4. **Compile** (deferred): run directive compilers over the stamped/bound DOM

### ✅ Confirmed mental model

* Values are **not re-rendered by rebuilding a whole template**.
* Each “hole” is updated **in place** by direct DOM operations.

### The internal flow (ASCII diagram)

```text
html(ctx)`...${A}... r-on:click=${B} ...${C}...`
   |
   | 1) getTemplatePlan(strings)  [WeakMap cache]
   |    - inserts comment anchors for normal holes
   |    - inserts sentinel tokens for r-* attribute holes
   v
<template>.innerHTML = markup
   |
   | 2) frag = template.content  (DocumentFragment)
   |
   | 3a) Mount directive attribute holes (sync)
   |     - find element with [r-on:click="__RNR_ATTR_0__"]
   |     - applyDirectiveAttr(el, parseAttrDescriptor(...), localCtx, { router })
   |     - removeAttribute("r-on:click")
   |
   | 3b) Bind normal holes (batched)
   |     - locate <!--rnr:s i--> ... <!--rnr:e i-->
   |     - for functions/signals: effect(() => insertBetween(...))
   |
   | 4) deferEffects(() => compileAll + compileRegistry + compileOnBind)
   v
return Node | DocumentFragment (+ __rnr_dispose)
```

---

# **2. Core Vocabulary (What the Code Means by “Plan”, “Hole”, and “Anchor”)**

To reason about `html.js`, keep these definitions straight:

### **Template Plan**

A cached record derived from a `TemplateStringsArray` (the `strings` you get from a tagged template literal):

* `plan.markup`: the static HTML skeleton with deterministic markers
* `plan.attrHoles`: metadata for directive attribute holes (only for `r-*` attributes)

> Note
> The plan is cached in a `WeakMap`, so the GC can reclaim it if the template literal is no longer referenced.

### **Hole**

An interpolation point: `${values[i]}`.

`html.js` recognizes **two** hole types:

1. **Normal hole** (text/node hole): becomes a *pair of comment anchors*
2. **Attribute hole** (directive attribute value hole): becomes a *sentinel token inside the attribute value*

### **Anchor**

A pair of comment nodes delimiting where a hole’s dynamic content lives:

```html
<!--rnr:s 0--><!--rnr:e 0-->
```

Everything inserted for hole `0` goes **between** those two anchors.

---

# **3. Phase 1: Deterministic Template Planning + Cache**

### **What planning does**

The planner builds markup by concatenating the template strings and inserting markers:

* For normal holes: `<!--rnr:s i-->` + `<!--rnr:e i-->`
* For directive attribute holes: `__RNR_ATTR_n__` sentinel token

### **Why it matters**

This makes the engine fast and predictable:

* Parsing the template HTML is still needed per instance,
* but the **string analysis and marker placement** happens once per template literal.

### ⚠️ Gotcha: `markup.trim()`

The cached markup is trimmed at the end of planning.

That means leading/trailing whitespace in your template literal **will not survive** the plan.

> Tip
> If you rely on leading/trailing whitespace nodes, wrap content in an element instead of depending on template-edge whitespace.

---

# **4. Phase 2: Stamping DOM (No VDOM, No Diff)**

Once a plan exists, `html.js` stamps a DOM fragment:

```js
const tpl = document.createElement("template");
tpl.innerHTML = markup;
const frag = tpl.content; // DocumentFragment
```

### ✅ Confirmed behavior

* This is **always browser-DOM based** (`document`, `<template>`, `TreeWalker`)
* This module is **not SSR-runtime safe** by itself (SSR output should be generated elsewhere, then hydrated)

---

# **5. Phase 3A: Attribute Holes (Directive Attributes) — The “Sentinel Mount” Trick**

Attribute holes exist to support patterns like:

```js
html(ctx)`<button r-on:click=${onClick}>Click</button>`
```

## **5.1 How attribute holes are detected**

A heuristic regex checks the end of the preceding string segment to see if you’re inside an `r-*` attribute assignment:

* Matches things shaped like: `r-foo[:arg][.mods]*=`

✅ Confirmed: attribute holes only exist for attributes starting with `r-...`.

If the heuristic matches:

* `html.js` **does not place comment anchors**
* it injects a sentinel token into the attribute value instead:

```html
<button r-on:click="__RNR_ATTR_0__">...</button>
```

## **5.2 How the directive is mounted**

During `build()`:

1. It finds the element with `[r-on:click="__RNR_ATTR_0__"]` (safe selector escaping included).
2. It creates a shallow context overlay:

```js
const localCtx = Object.create(ctx || null);
localCtx["__rnr_val_0__"] = values[indexOfHole];
```

3. It parses the directive descriptor from the *attribute name*:

```js
const desc = parseAttrDescriptor("r-on:click", "__rnr_val_0__");
```

4. It applies the directive programmatically:

```js
applyDirectiveAttr(el, desc, localCtx, { router });
```

5. It removes the original attribute:

```js
el.removeAttribute("r-on:click");
```

### ✅ Confirmed consequences

* The directive receives the **real runtime value** (function, signal, object, etc.), not a string expression.
* Downstream scanners (like `compileOnBind`) won’t double-bind it because the attribute is removed.

### ✅ Confirmed instrumentation hooks

When mounting attribute holes, `html.js` emits:

* `RawNodeReactiveBus.emit("onBindStart", { el, desc, value })`
* `RawNodeReactiveBus.emit("onBindEnd", { el, desc })`

> Note
> `desc.expr` will be an internal temp key (like `__rnr_val_0__`), not your original JS expression.

---

# **6. Phase 3B: Normal Holes (Text/Node) — Anchors + `insertBetween()`**

Normal holes are bound via:

1. `findAnchors(root, i)` — scans comment nodes for `rnr:s i` and `rnr:e i`
2. `bindHole(root, i, value, ctx)` — wires the hole

## **6.1 `insertBetween()` — the core DOM mutation**

Before inserting new content, the engine removes everything between anchors:

```js
while (cur && cur !== end) parent.removeChild(cur);
```

Then inserts new content before the end anchor:

* `DocumentFragment` → inserted as-is
* `Node` → inserted as-is
* Other → coerced to text node

## **6.2 What kinds of values a hole supports**

### **A) Constant DOM Node**

```js
html`<div>${document.createElement("span")}</div>`
```

✅ Confirmed: the node is inserted directly.

### **B) Raw HTML opt-in**

```js
html`<div>${htmlUnsafe("<b>hi</b>")}</div>`
```

✅ Confirmed: the HTML is parsed via a temporary `<div>`, then moved into a fragment and inserted.

> Warning
> This bypasses escaping. Treat it as **trusted HTML only** (more in the Security chapter later).

### **C) Function (including signals) → live binding**

If the value is a function, `html.js` creates an `effect()`:

* It calls the function to produce `out`
* It replaces the content between anchors with the new result

✅ Confirmed: signals work naturally here because signals are callable functions in RawNode Reactive.

```js
const count = signal(0);
html`<p>Count: ${count}</p>` // count is a function → live binding
```

### **D) Primitive → safe text**

Anything else becomes a text node, escaped via `escapeText()`.

✅ Confirmed: strings are safe by default.

---

# **7. Scheduling: Why Binding Doesn’t Freeze the UI**

`html.js` binds normal holes in batches:

* Batch size: `64`
* If there are more holes, it yields using `scheduleChunk(step)`

`scheduleChunk()` uses the directives scheduler policy:

* `raf` if configured and available
* `idle` if configured and available
* otherwise microtask

✅ Confirmed intent: **large templates bind progressively** without long blocking tasks.

> Tip
> If you have very large templates or lists of interpolations, tune directive scheduler policy globally (via the directives layer), because `html.js` reads that policy for chunk binding.

---

# **8. Phase 4: Deferred Compilation (Directives Interop Pipeline)**

After binding holes, `html.js` defers directive compilation:

```js
deferEffects(() => {
  compileAll(frag, ctx || {}, router || null);
  compileRegistry(frag, ctx || {}, router || null);
  compileOnBind(frag, ctx || {});
});
```

### ✅ Confirmed compile order

1. **`compileAll`** (advanced directives first)
2. **`compileRegistry`** (registry compile helper)
3. **`compileOnBind`** (legacy `r-on` / `r-bind` compatibility)

### Why it’s deferred

`deferEffects()` batches reactive scheduling so the compilation phase doesn’t thrash the main thread with interleaved effects.

---

# **9. Cleanup & Teardown: What `html.js` Does (and Does Not) Dispose**

This section is critical for production correctness.

## **9.1 What `html.js` disposes**

During binding, each live hole (`typeof value === "function"`) creates an `effect()`.

`build()` collects the returned disposers and attaches a single method:

```js
node.__rnr_dispose = function () {
  disposers.forEach(fn => fn());
};
```

✅ Confirmed: calling `__rnr_dispose()` stops **hole effects created by `html.js`**.

## **9.2 What `renderInto(...).dispose()` does**

`renderInto()` only disposes the root’s `__rnr_dispose` if present.

✅ Confirmed:

* `renderInto(...).dispose()` **does not remove DOM nodes**
* it only stops template-hole effects created by `html.js`

## **9.3 What is NOT automatically disposed by `html.js`**

⚠️ Needs verification in *your app integration*:

* Event listeners / delegated targets created by directive systems (`compileOnBind`, registry directives)
* Observers (intersection/resize/etc) mounted by directives
* Any directive compiler cleanup function returns (because `html.js` does not store compiler return values)

### Production implication

If you are mounting directives that rely on explicit unbinding, you must ensure your app’s teardown path calls the appropriate cleanup mechanism (often provided by the directive layer or DOM utilities).

> Tip
> In a full RawNode Reactive application, teardown is typically handled at a higher level (router outlet swaps, DomX auto-dispose, etc.).
> `html.js` itself only guarantees cleanup of **its own hole effects**.

---

# **10. Mental Checklist (If You Remember Nothing Else)**

Before moving on, keep this checklist:

* ✅ Templates are **planned once** and **stamped per instance**
* ✅ Normal `${...}` holes use **comment anchors** and **insertBetween**
* ✅ `function` / `signal` holes are **live** via `effect()`
* ✅ Strings are **escaped by default**
* ✅ Raw HTML is **explicit opt-in** via `htmlUnsafe()`
* ✅ `r-*=${...}` attribute holes are mounted **synchronously** via `applyDirectiveAttr`
* ✅ Binding is chunked (64) and scheduled by directive scheduler policy
* ✅ `__rnr_dispose` covers **hole effects only** (not necessarily directive cleanup)

---

Reply: “Begin Chapter 4” to continue.
