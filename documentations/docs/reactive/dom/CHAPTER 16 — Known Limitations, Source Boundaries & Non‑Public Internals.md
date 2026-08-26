# **RawNode Reactive — `resources/assets/js/reactive/libs/dom.js` Documentation**

## **CHAPTER 16 — Known Limitations, Source Boundaries & Non‑Public Internals**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter documents the **hard boundaries** of `resources/assets/js/reactive/libs/dom.js`.

`rawnodelivedom` is powerful because it directly mutates real DOM with keyed reconciliation and lifecycle hooks. That also means there are places where the implementation intentionally does **less** than a full framework would do.

This chapter answers:

* What is confirmed public API?
* What is present in the file but **not exported**?
* Which behaviors are best-effort?
* Which edge cases should production teams design around?
* Where should application/framework code take responsibility?

---

# **2. Public API Boundary**

The confirmed public API from this module is:

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";
import { rawnodelivedom } from "/resources/assets/js/reactive/libs/dom.js";
```

And attached helpers/properties:

```js
rawnodelivedom.toElement
rawnodelivedom.createFragmentFromTemplate
rawnodelivedom.createFragmentFromRange
rawnodelivedom.createFragmentFromWrap
rawnodelivedom.version
rawnodelivedom.utils
```

When `window` exists:

```js
window.rawnodelivedom
```

Everything else inside the file should be treated as **implementation detail** unless it is attached to `rawnodelivedom` or exported.

---

# **3. Important Internal Code That Is Not Public API**

## **3.1 `morphAsync()` exists in the file but is not exported**

The source contains an internal function:

```js
function morphAsync(from, to, opts = {}) {
  // ...
}
```

However, it is **not attached** to:

```js
rawnodelivedom.morphAsync
```

and it is **not exported**.

So this does **not** exist as a usable public API:

```js
import morph from "./dom.js";

await morph.morphAsync(...); // ❌ Not provided by this module
```

---

## **3.2 `morphAsync()` references missing symbols**

Inside the file, `morphAsync()` references functions that are **not defined** in the provided module:

```js
snapshotScroll(from, opts)
createMorphIterator(from, normalizeToNode(to), opts)
now()
emitOnSlice(...)
scheduleNext(...)
```

The file also contains selection helpers that reference related internal functions:

```js
findKeyedAncestor(...)
charOffset(...)
resolveKeyedAncestor(...)
nodeAtCharOffset(...)
```

Those symbols are not provided in this module.

### Status

| Item                                           | Status                                                                        |
| ---------------------------------------------- | ----------------------------------------------------------------------------- |
| `morphAsync()`                                 | 🧪 Internal / non-public                                                      |
| Async chunked morphing                         | ⚠️ Not available from this module as provided                                 |
| Contenteditable selection preservation helpers | ⚠️ Present in partial internal form, not part of exported sync morph behavior |
| Scheduling modes (`microtask`, `rAF`, `idle`)  | ⚠️ Referenced internally, not exposed by this file                            |

> Warning
> Do not document or build application code around `morphAsync()` unless the missing functions are provided elsewhere and the function is explicitly exported in your build.

---

# **4. Commented UMD Wrapper Is Not Runtime Behavior**

At the top of the file, there is a commented UMD wrapper:

```js
// (function (global, factory) {
//     typeof exports === "object" && typeof module !== "undefined"
//       ? (module.exports = factory())
//       : ...
// })(this, function () {
//     "use strict";
```

Because it is commented out, it does **not** affect runtime behavior.

The provided source is an **ES module** because it ends with:

```js
export default rawnodelivedom;
export { rawnodelivedom };
```

### Practical meaning

This file should be loaded as:

```html
<script type="module">
  import morph from "/resources/assets/js/reactive/libs/dom.js";
</script>
```

Not as:

```html
<script src="/resources/assets/js/reactive/libs/dom.js"></script>
```

The second form will fail in browsers because classic scripts cannot parse `export` syntax.

---

# **5. Root Replacement Limitations**

Root reconciliation is intentionally pragmatic, not a full teardown lifecycle.

## **5.1 Root tag mismatch can create a new root**

When:

* `childrenOnly` is `false`
* the current root is an element
* the target root is an element
* their node names do not match

the implementation creates a new root element and moves children into it:

```js
root = moveChildren(root, createElementNS(toNode.nodeName, toNode.namespaceURI));
```

Then it morphs the new root against the target.

---

## **5.2 Root discard hook coverage is limited**

In some root replacement paths, the code calls:

```js
onNodeDiscarded(root);
```

but does not necessarily call:

```js
onBeforeNodeDiscarded(root);
```

and does not necessarily walk all descendants through the normal discard lifecycle.

### Production recommendation

Keep your morph root stable:

```html
<main id="outlet">
  <!-- morph children/content here -->
</main>
```

Avoid changing the morph root between unrelated types:

```html
<!-- Avoid flipping root shape across renders -->
<div id="outlet">...</div>
<!-- then later -->
<section id="outlet">...</section>
```

If you must change the root type, always capture the return value:

```js
outlet = morph(outlet, nextHtml);
```

---

# **6. Single-Root Parsing Limitation**

`rawnodelivedom.toElement(html)` parses a string and returns:

```js
childNodes[0]
```

That means only the first parsed top-level node becomes the target.

## **6.1 Example**

```js
const node = morph.toElement(`
  <h1>Title</h1>
  <p>Body</p>
`);

console.log(node.nodeName); // "H1"
```

The `<p>` is not returned as part of the target root.

## **6.2 Correct pattern**

Wrap multiple siblings:

```js
morph(outlet, `
  <main id="outlet">
    <h1>Title</h1>
    <p>Body</p>
  </main>
`);
```

---

# **7. Target Node Consumption Limitation**

When the target is a real `Node`, the algorithm may physically insert it into the live DOM using native DOM operations.

Confirmed operations include:

```js
appendChild(curTo)
replaceChild(curTo, curFrom)
```

Native DOM insertion **moves** nodes.

## **7.1 Risky pattern**

```js
const target = document.querySelector("#template-output");

morph(outlet, target);

// target may have been moved into outlet
```

## **7.2 Safe pattern**

Clone the target first:

```js
const target = document.querySelector("#template-output");

morph(outlet, target.cloneNode(true));
```

Or pass a string:

```js
morph(outlet, target.outerHTML);
```

---

# **8. Focus, Selection & Value Preservation Boundaries**

`rawnodelivedom` includes strong best-effort behavior for common form cases, but it does not provide a universal browser focus manager.

## **8.1 Confirmed sync morph focus behavior**

When `preserveFocus` is true:

* the module captures `document.activeElement`
* for focused `INPUT` / `TEXTAREA`, it attempts to capture selection range
* after morphing, it refocuses the same element if it still exists in `document.body`

## **8.2 Not guaranteed**

The sync exported morph does **not** guarantee:

* transferring focus to a newly replaced equivalent node
* preserving deep Shadow DOM focus
* preserving full `contenteditable` selection
* preserving selection for arbitrary elements
* preserving focus if the active node was removed/replaced

### Best practice

If a focused control must survive a morph:

* keep the same tag
* keep stable keys / ids
* avoid forced replacement
* avoid changing the focused node’s root ownership

```html
<input id="email" data-key="email-field" value="alice@example.com">
```

---

# **9. Form Control Behavior Boundaries**

The module has special handlers for:

```js
OPTION
INPUT
TEXTAREA
SELECT
```

These handlers improve correctness, but they are not equivalent to a full form state manager.

## **9.1 `INPUT`**

Confirmed behavior:

* syncs `checked`
* syncs `disabled`
* updates `.value` based on target and preservation rules
* supports target-side `data-rn-force-value`
* removes the `value` attribute if the target lacks it

### Important limitation

`preserveActiveValue` is not “always keep whatever the user typed.”

If the target value differs materially, the live input value can still be overwritten.

---

## **9.2 `TEXTAREA`**

Confirmed behavior:

* syncs `.value`
* syncs first child text node when present

### Important limitation

The handler may still set `.value` when target value differs, including when focused.

---

## **9.3 `SELECT`**

Confirmed behavior:

* for single-select only, sets `selectedIndex` based on the first target `OPTION[selected]`

### Important limitation

The handler does not implement a full multi-select synchronization strategy beyond child/option morphing.

For complex multi-select cases, ensure your target `<option selected>` markup is accurate and test the resulting behavior.

---

# **10. Static Island Boundaries**

Static islands are controlled by:

```js
staticAttr: "data-rn-nomorph"
```

and:

```js
ignore(el)
```

Both are evaluated on the **target** element.

## **10.1 What static islands are good for**

Use them for:

* rich text editors
* maps
* charts
* payment widgets
* embedded media
* manually mounted client widgets

```html
<div id="map-root" data-rn-nomorph></div>
```

## **10.2 What static islands are not**

They are not:

* sanitizers
* security sandboxes
* lifecycle managers
* state synchronization mechanisms

They simply tell morphing:

> “Do not reconcile this target subtree.”

---

# **11. Hook Coverage Boundaries**

Hooks are the public lifecycle surface, but not every internal path goes through every hook.

## **11.1 `onAfterMorphEl` is not a guaranteed finally hook**

It does not run when morphing stops early due to:

* `shouldSkip(toEl, opt)`
* `onBeforeMorphEl(...) === false`
* `onBeforeMatch(...) === false`

## **11.2 `onBeforeNodeDiscarded` is not guaranteed for root replacement**

Some root replacement paths call `onNodeDiscarded(root)` without calling `onBeforeNodeDiscarded(root)`.

## **11.3 `onBeforeNodeReuse` replacement can bypass discard cleanup**

When `onBeforeNodeReuse(...)` returns `false`, replacement can occur via:

```js
fromEl.replaceChild(curTo, curFrom);
```

In that path, discard hooks for `curFrom` are not guaranteed to run.

### Safe pattern

```js
morph(outlet, nextHtml, {
  onBeforeNodeReuse(fromNode, toNode) {
    if (fromNode.nodeType === 1 && fromNode.hasAttribute("data-force-remount")) {
      // cleanupFromNode(fromNode); // app-level cleanup here
      return false;
    }
  }
});
```

---

# **12. Security Boundary**

`rawnodelivedom` does not sanitize.

Confirmed behavior:

* string HTML is parsed as HTML
* attributes are copied from target to live DOM
* URLs are not validated
* inline event handler attributes are not removed automatically
* styles are not sanitized
* keys can move existing DOM nodes

## **12.1 Safe rule**

Only pass:

* trusted server-rendered HTML
* trusted client-rendered HTML
* sanitized user content

Do not pass raw untrusted HTML directly into:

```js
morph(outlet, userProvidedHtml);
```

---

# **13. Performance Boundary**

`rawnodelivedom` is synchronous.

Even though it is optimized, very large morphs can still block the main thread.

## **13.1 Avoid**

```js
morph(document.body, hugeFullDocumentHtml);
```

## **13.2 Prefer**

```js
morph(document.getElementById("outlet"), nextOutletHtml);
```

Use:

* stable keys
* smaller morph roots
* static islands
* cheap hooks

---

# **14. Compatibility Boundary**

The module is browser-DOM-first.

## **14.1 Importing vs executing**

Importing can be SSR-safe because the code checks for `document`.

Executing is not SSR-safe:

```js
morph(from, to);      // throws without DOM
morph.toElement(""); // throws without DOM
```

## **14.2 Same-document assumption**

Because `doc` is captured from global `document` at module load time, cross-document morphing can be surprising.

For iframes or alternate documents:

* import/run the module inside that document context, or
* pass nodes created by the same `ownerDocument` as the live tree

---

# **15. Practical Production Boundary Checklist**

Before relying on `rawnodelivedom` in a production feature, verify:

* [ ] The morph root is stable and has a single root target.
* [ ] Dynamic repeated nodes have stable `data-key` values.
* [ ] You do not pass untrusted HTML without sanitization.
* [ ] Third-party widgets are outside the outlet or marked with `data-rn-nomorph`.
* [ ] Hooks are cheap and do not rely on guaranteed “finally” behavior.
* [ ] If you veto reuse, you clean up the replaced node manually.
* [ ] If root replacement is possible, you capture the return value.
* [ ] If scroll matters, you enable `preserveScroll` and keep scroll containers stable.
* [ ] If focused inputs matter, you test focused typing behavior in real browsers.

---

# **16. Summary**

`rawnodelivedom` is intentionally focused:

* It morphs real DOM.
* It preserves common interactive state.
* It supports keyed reuse, static islands, and lifecycle hooks.
* It exposes a compact, stable public API.

Its limitations are also intentional:

* no sanitization
* no async exported morph
* no full framework lifecycle
* no universal focus manager
* no multi-root string target handling

Treat it as a **sharp, reliable DOM reconciliation primitive**, and layer application policy on top.

---

Reply: “Begin Chapter 17” to continue.
