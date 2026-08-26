# **RawNode Reactive — `resources/assets/js/reactive/libs/dom.js` Documentation**

## **CHAPTER 4 — API Reference (Exports, Signatures, Options, Helpers)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter is the **formal API reference** for the `dom.js` module.

It documents **every public export and public helper** that exists in the source:

* ESM exports (`default`, `{ rawnodelivedom }`)
* Global attachment (`window.rawnodelivedom`)
* Helper APIs (`toElement`, parsing helpers, `utils`, `version`)
* The full `options` object surface (including lifecycle hooks and veto points)

✅ **Confirmed**: Everything here is grounded in the code you provided for `resources/assets/js/reactive/libs/dom.js`.

---

# **2. Export Surface**

## **2.1 Export table**

| Export                                      | Type       | Purpose                                                                       | Stable?                      |
| ------------------------------------------- | ---------- | ----------------------------------------------------------------------------- | ---------------------------- |
| `default`                                   | `function` | Main DOM morphing function (mutates `fromNode` to match `toNodeOrHtml`).      | ✅ Stable                     |
| `rawnodelivedom`                            | `function` | Named export alias of the default morph function.                             | ✅ Stable                     |
| `window.rawnodelivedom`                     | `function` | Global alias attached when `window` exists (backward compatibility).          | ✅ Stable (legacy-friendly)   |
| `rawnodelivedom.toElement`                  | `function` | Parse an HTML string into a single `Node` (first root node).                  | ✅ Stable                     |
| `rawnodelivedom.createFragmentFromTemplate` | `function` | Low-level parse helper using `<template>` when supported.                     | ✅ Stable (debug/test helper) |
| `rawnodelivedom.createFragmentFromRange`    | `function` | Low-level parse helper using `Range#createContextualFragment` when supported. | ✅ Stable (debug/test helper) |
| `rawnodelivedom.createFragmentFromWrap`     | `function` | Low-level parse helper using a `<body>` wrapper as fallback.                  | ✅ Stable (debug/test helper) |
| `rawnodelivedom.utils`                      | `object`   | Utility bundle: `{ toElement, isEqualNodeShallow, getNodeKeyDefault }`.       | ✅ Stable                     |
| `rawnodelivedom.version`                    | `string`   | Version string: `"2.0.0"`.                                                    | ✅ Stable                     |

---

## **2.2 Import patterns**

### ESM (recommended)

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";
// or
import { rawnodelivedom } from "/resources/assets/js/reactive/libs/dom.js";
```

### Global (available when `window` exists)

✅ **Confirmed**: On module evaluation in the browser:

```js
window.rawnodelivedom = rawnodelivedom;
```

So you may also do:

```js
window.rawnodelivedom(fromNode, "<div>...</div>");
```

> Note
> The ESM module still assigns `window.rawnodelivedom` when `window` exists. This is intentional for backward compatibility.

---

# **3. `rawnodelivedom(fromNode, toNodeOrHtml, options?)`**

## **3.1 Signature**

```ts
function rawnodelivedom(
  fromNode: Node,
  toNodeOrHtml: Node | string,
  options?: MorphOptions
): Node
```

## **3.2 What it does**

`rawnodelivedom()` **mutates** `fromNode` (the live DOM subtree) so it matches the structure/content of `toNodeOrHtml` (the target), while attempting to:

* reuse existing nodes whenever compatible
* move keyed nodes into correct positions
* preserve focus/typing state for active inputs (best effort)
* optionally preserve scroll positions (best effort)
* allow you to intercept almost every major step via hooks

## **3.3 Parameters**

### `fromNode: Node` (required)

The **live DOM node** that will be morphed in place.

✅ **Confirmed supported root types (by code paths):**

* `Element` (`nodeType === 1`)
* `Text` (`nodeType === 3`)
* `Comment` (`nodeType === 8`)
* `DocumentFragment` (`nodeType === 11`) *(supported in parts of the algorithm, especially tree walking)*

> Tip
> If `fromNode` might be replaced (root reconciliation), capture the return value:
>
> ```js
> fromNode = rawnodelivedom(fromNode, nextHtml);
> ```

---

### `toNodeOrHtml: Node | string` (required)

The **target** you want the DOM to match.

* If you pass a **string**, it is parsed via `toElement()` (see §4).
* If you pass a **Node**, it’s treated as the target tree.

> Warning — target nodes can be *moved* into the live DOM
> The algorithm appends/replaces using operations like `appendChild()` and `replaceChild()` with `curTo`.
> If you pass a target `Node` that you need to reuse later, **clone it first**:
>
> ```js
> rawnodelivedom(from, target.cloneNode(true));
> ```

---

### `options?: MorphOptions` (optional)

Controls behavior and hooks.

✅ **Confirmed**: options are merged with defaults using:

```js
Object.assign(defaults, options || {})
```

So unknown fields are simply ignored by the implementation.

---

## **3.4 Return value**

Returns the final **root node** used after reconciliation.

✅ **Confirmed**: The root may be replaced when:

* `childrenOnly` is `false` (default), **and**
* the root node types/tags don’t match target requirements

If the root changes and `fromNode.parentNode` exists, the function swaps it into the parent via `replaceChild()`.

---

## **3.5 Side effects (what it can mutate)**

✅ **Confirmed** (depending on options and DOM shape):

* Mutates attributes and properties on existing elements
* Mutates text/comment `nodeValue`
* Moves keyed nodes around (`insertBefore`, `appendChild`)
* Inserts nodes into the live DOM (consuming target nodes)
* Removes nodes from the live DOM (`removeChild`)
* May replace the root node in its parent
* May restore focus + input selection (best effort)
* May restore scroll positions (best effort)
* Calls lifecycle hooks (your code may run during morph)

---

## **3.6 Throws / errors**

✅ **Confirmed**:

* Throws if the browser DOM is not available:

  * `Error("rawnodelivedom requires a browser DOM")`

* If `toNodeOrHtml` is a string, parsing uses `toElement()`, which throws:

  * `Error("toElement requires a DOM")`

> Note
> Most “restore” behaviors (scroll/focus/selection) are wrapped in `try { ... } catch {}` blocks, so they fail silently instead of throwing.

---

## **3.7 Runtime environment**

* ✅ Import is SSR-safe (it guards `document` access during module initialization)
* ✅ Calling `rawnodelivedom()` is **browser-only**
* ✅ Calling `toElement()` is **browser-only**

---

## **3.8 Examples (copy/paste runnable)**

### Example 1 — Minimal morph from HTML string

```html
<div id="app">
  <h1>Old</h1>
</div>

<script type="module">
  import morph from "/resources/assets/js/reactive/libs/dom.js";

  let app = document.getElementById("app");

  app = morph(app, `
    <div id="app">
      <h1>New</h1>
      <p>Updated in place.</p>
    </div>
  `);
</script>
```

---

### Example 2 — Morph from a target node (clone-first rule)

```html
<div id="app"><p>Old</p></div>

<template id="tpl">
  <div id="app"><p>New (from template)</p></div>
</template>

<script type="module">
  import { rawnodelivedom } from "/resources/assets/js/reactive/libs/dom.js";

  const app = document.getElementById("app");
  const tpl = document.getElementById("tpl");

  const target = tpl.content.firstElementChild.cloneNode(true);
  rawnodelivedom(app, target);
</script>
```

---

### Example 3 — Keyed moves (preserve node identity across reorder)

```html
<ul id="list">
  <li data-key="a">A</li>
  <li data-key="b">B</li>
  <li data-key="c">C</li>
</ul>

<script type="module">
  import morph from "/resources/assets/js/reactive/libs/dom.js";

  const list = document.getElementById("list");

  const saved = {};
  [...list.children].forEach((li) => (saved[li.dataset.key] = li));

  morph(list, `
    <ul id="list">
      <li data-key="c">C</li>
      <li data-key="a">A</li>
      <li data-key="b">B</li>
    </ul>
  `);

  console.log(saved.a === list.querySelector('[data-key="a"]')); // true
  console.log(saved.b === list.querySelector('[data-key="b"]')); // true
  console.log(saved.c === list.querySelector('[data-key="c"]')); // true
</script>
```

---

### Example 4 — Use hooks to instrument moves + block specific removals

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

morph(document.getElementById("app"), nextHtml, {
  onNodeMoved(fromEl, toEl) {
    console.log("moved existing node:", fromEl, "to match:", toEl);
  },
  onBeforeNodeDiscarded(node) {
    // Example: prevent a specific node from being removed
    if (node.nodeType === 1 && node.id === "never-remove") return false;
    return true;
  },
});
```

> Warning
> If you cancel discards (`onBeforeNodeDiscarded` returns `false`) you may end up with DOM that no longer matches the target. Use this sparingly and intentionally.

---

# **4. `MorphOptions` (Full Options Reference)**

This is the complete options surface used by `rawnodelivedom()`.

## **4.1 Options table**

| Option                      | Type                                                  |             Default | Meaning                                                                                                                     | Notes                                                                                                         |
| --------------------------- | ----------------------------------------------------- | ------------------: | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `childrenOnly`              | `boolean`                                             |             `false` | If `true`, skips root reconciliation + skips attribute updates at the current morph root, and focuses on children morphing. | Also bypasses `onBeforeElUpdated`, `onElUpdated`, `onBeforeElChildrenUpdated` for that morph root (see §5.3). |
| `getNodeKey`                | `(node: Node) => string \| null`                      | `getNodeKeyDefault` | Returns a stable key used for keyed diffing/moves.                                                                          | Must handle non-elements safely (text/comments) → return `null`.                                              |
| `ignore`                    | `(el: Element) => boolean`                            |           *(unset)* | If it returns `true` for a target element, the subtree is skipped (“static island”).                                        | Applied to **target nodes**, not the live nodes.                                                              |
| `staticAttr`                | `string`                                              | `"data-rn-nomorph"` | Attribute name that marks a target element as “do not morph this subtree”.                                                  | Set to `null`/`""` to disable attribute-based skipping.                                                       |
| `preserveFocus`             | `boolean`                                             |              `true` | Attempts to restore focus after morph.                                                                                      | Focus restore only occurs if the old active element still exists in `document.body`.                          |
| `preserveActiveValue`       | `boolean`                                             |              `true` | Attempts to avoid clobbering user typing in focused `<input>` / `<textarea>`.                                               | `<input>` logic is more nuanced; `data-rn-force-value` overrides.                                             |
| `preserveScroll`            | `boolean`                                             |             `false` | Snapshots/restores scrollTop/scrollLeft for elements in the `fromNode` subtree (best effort).                               | Captures elements with non-zero scroll OR `data-rn-preserve-scroll`.                                          |
| `diffClass`                 | `boolean`                                             |              `true` | If `true`, attempts classList delta patching instead of rewriting the full class attribute.                                 | Falls back to attribute set when classList is unavailable.                                                    |
| `diffStyle`                 | `boolean`                                             |             `false` | If `true`, diffs `style=""` as property deltas.                                                                             | Parses style text and applies/removes individual properties.                                                  |
| `onBeforeMatch`             | `(fromEl: Node, toEl: Node) => boolean \| void`       |           *(unset)* | Called early in `morphEl()` as a quick reject hook.                                                                         | Return `false` to stop morphing this subtree.                                                                 |
| `onBeforeMorphEl`           | `(fromEl: Node, toEl: Node) => boolean \| void`       |            *(noop)* | Called before morphing an element/subtree.                                                                                  | Return `false` to skip morphing this subtree entirely.                                                        |
| `onAfterMorphEl`            | `(fromEl: Node, toEl: Node) => void`                  |            *(noop)* | Called after morphing an element/subtree.                                                                                   | Called after children + special handlers.                                                                     |
| `onBeforeElUpdated`         | `(fromEl: Element, toEl: Element) => boolean \| void` |            *(noop)* | Called before attribute morphing.                                                                                           | Return `false` to skip attribute updates for this element.                                                    |
| `onElUpdated`               | `(fromEl: Element) => void`                           |            *(noop)* | Called after attributes are morphed.                                                                                        | Only runs if attribute morphing ran.                                                                          |
| `onBeforeElChildrenUpdated` | `(fromEl: Element, toEl: Element) => boolean \| void` |            *(noop)* | Called before morphing children.                                                                                            | Return `false` to skip children morphing for this element.                                                    |
| `onBeforeNodeAdded`         | `(node: Node) => Node \| false \| void`               |            *(noop)* | Called before inserting an unmatched target node into the live DOM.                                                         | Return `false` to skip insertion. Return a `Node` to insert that node instead.                                |
| `onNodeAdded`               | `(node: Node) => void`                                |            *(noop)* | Called after a node is inserted into the live DOM.                                                                          | The implementation then recursively calls it for descendants.                                                 |
| `onNodeMoved`               | `(fromNode: Node, toNode: Node) => void`              |            *(noop)* | Called when an existing keyed node is moved to match the target ordering.                                                   | `toNode` is the *target node it matched*, not the live node.                                                  |
| `onBeforeNodeReuse`         | `(fromNode: Node, toNode: Node) => boolean \| void`   |           *(unset)* | Called right before reusing a compatible node.                                                                              | Return `false` to force replace (falls back to node-add flow).                                                |
| `onBeforeNodeDiscarded`     | `(node: Node) => boolean \| void`                     |            *(noop)* | Called before removing a live node.                                                                                         | Return `false` to cancel removal.                                                                             |
| `onNodeDiscarded`           | `(node: Node) => void`                                |            *(noop)* | Called after a node is removed (and for discarded descendants).                                                             | Keyed nodes may be discarded later (deferred cleanup).                                                        |

---

## **4.2 Default values (confirmed)**

When you omit `options`, these defaults apply:

```js
{
  childrenOnly: false,
  getNodeKey: getNodeKeyDefault,
  staticAttr: "data-rn-nomorph",
  preserveFocus: true,
  preserveActiveValue: true,
  preserveScroll: false,
  diffClass: true,
  diffStyle: false
}
```

Everything else (hooks like `ignore`, `onBeforeMatch`, etc.) is optional.

---

## **4.3 Behavioral notes that matter in real apps**

### `childrenOnly` changes which hooks run

✅ **Confirmed**: When `childrenOnly: true`, the following hook points are bypassed for that element:

* `onBeforeElUpdated`
* `onElUpdated`
* `onBeforeElChildrenUpdated`

But these still run:

* `onBeforeMorphEl`
* `onBeforeMatch`
* `onAfterMorphEl`
* child-level hooks during `morphChildren()` (node add/move/discard hooks, etc.)

---

### “Static” skipping applies to **target nodes**

✅ **Confirmed**: the skip decision is computed using the **target element** (`toEl` / `curTo`), via:

* `el.hasAttribute(staticAttr)`
* `ignore(el)`

So you must mark static islands in the target markup (or implement `ignore` to detect them in the target).

---

### `onBeforeNodeAdded` can replace the inserted node

✅ **Confirmed**:

```js
const addRes = onBeforeNodeAdded(curTo);
if (addRes !== false) {
  if (addRes) curTo = addRes;
  fromEl.appendChild(curTo);
}
```

This enables advanced patterns like:

* sanitizing a target node before insertion
* swapping a placeholder node for a prebuilt node
* blocking insertion conditionally

---

# **5. Helper APIs Attached to `rawnodelivedom`**

## **5.1 `rawnodelivedom.toElement(html)`**

### Signature

```ts
toElement(html: unknown): Node
```

### Behavior (confirmed)

* Requires DOM (`document`) or throws.
* Coerces `html` to string, trims it.
* If empty after trim → returns `document.createTextNode("")`.
* Otherwise parses into DOM using the best available strategy:

  1. `<template>` when supported
  2. `Range#createContextualFragment` when supported
  3. `<body>.innerHTML` wrapper fallback

> Warning
> `toElement()` returns **only the first parsed node** (`childNodes[0]`).
> If your HTML contains multiple roots, wrap them in a container.

### Example

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

const node = morph.toElement("<div><b>Hi</b></div>");
document.body.appendChild(node);
```

---

## **5.2 Parsing helpers**

These are attached for debugging/testing and mirror the internal parse strategies:

* `rawnodelivedom.createFragmentFromTemplate(str): Node`
* `rawnodelivedom.createFragmentFromRange(str): Node`
* `rawnodelivedom.createFragmentFromWrap(str): Node`

> Note
> These helpers do not sanitize HTML. They parse literally.

---

## **5.3 `rawnodelivedom.version`**

✅ **Confirmed**:

```js
rawnodelivedom.version === "2.0.0";
```

---

## **5.4 `rawnodelivedom.utils`**

### Shape (confirmed)

```ts
rawnodelivedom.utils = {
  toElement: (html: unknown) => Node,
  isEqualNodeShallow: (a: Node, b: Node) => boolean,
  getNodeKeyDefault: (node: Node) => string | null
}
```

### `utils.getNodeKeyDefault(node)`

✅ **Confirmed** default key selection order:

1. `data-key` attribute
2. `id` attribute
3. `node.id` property
4. else `null`

### `utils.isEqualNodeShallow(a, b)`

✅ **Confirmed** shallow equality rules:

* If node types or tag names differ → `false`
* If not an element → compares `nodeValue`
* If elements → only checks attribute **count** equality (not values)

  * attribute values are reconciled later by `morphAttrs`

> Tip
> `isEqualNodeShallow` is useful as a fast “shape check” in tests or benchmarks, but it does **not** guarantee nodes are fully equal.

---

# **6. Summary**

You now have the complete API contract for `dom.js`:

* How to import and call `rawnodelivedom()`
* Exactly what it accepts, mutates, returns, and can throw
* Every `options` field and what it does (including hook return semantics)
* Public helper APIs (`toElement`, `utils`, parse helpers, version, global alias)

---

Reply: “Begin Chapter 5” to continue.
