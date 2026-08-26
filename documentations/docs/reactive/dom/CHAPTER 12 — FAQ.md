# **RawNode Reactive — `resources/assets/js/reactive/libs/dom.js` Documentation**

## **CHAPTER 12 — FAQ**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. FAQ Scope**

This FAQ answers the most common “what happens if…?” questions about **`rawnodelivedom(fromNode, toNodeOrHtml, options?)`** as implemented in `resources/assets/js/reactive/libs/dom.js`.

All answers below are grounded in the **actual code behavior** of this module.

---

# **2. Usage & Inputs**

## **2.1 “Can I pass a full HTML document string?”**

✅ **Confirmed**

You *can* pass a full HTML string, but `rawnodelivedom.toElement(html)` returns only the **first top-level node** (`childNodes[0]`). That means:

* If your HTML string contains multiple top-level nodes, only the first is used.
* If you pass a full document (`<html>...</html>`), you’ll be morphing to the `<html>` element (or whatever the parser yields first).

**Best practice:** extract and morph a stable container (an `outlet`) rather than the whole document.

---

## **2.2 “Why did my target Node disappear from its old place?”**

✅ **Confirmed**

If you pass a real DOM `Node` as `toNode`, the algorithm may **append** or **replace** using that node. Native DOM operations like `appendChild()` and `replaceChild()` **move** nodes—so the `toNode` you passed can be removed from its previous parent.

**Fix:** pass a string target, or pass a clone:

```js
morph(fromNode, toNode.cloneNode(true));
```

---

## **2.3 “Does `rawnodelivedom` work without a browser DOM (SSR)?”**

✅ **Confirmed**

* Importing the module is typically safe in SSR because it guards `typeof document === "undefined"`.
* **Calling** `rawnodelivedom()` throws if there is no DOM:

  * `Error("rawnodelivedom requires a browser DOM")`
* Calling `rawnodelivedom.toElement()` also throws without a DOM:

  * `Error("toElement requires a DOM")`

---

## **2.4 “Can I morph just children, leaving the root attributes alone?”**

✅ **Confirmed**

Yes: use `childrenOnly: true`.

* Root reconciliation (tag/type swap) is skipped.
* Attribute morphing for that element is skipped.
* Child reconciliation still runs.

```js
morph(shellEl, nextHtml, { childrenOnly: true });
```

> Note
> With `childrenOnly: true`, the module’s “static island” skip check at the morph-root level is bypassed (because it only runs when `childrenOnly` is false). Child-level skipping still applies inside `morphChildren()`.

---

# **3. Keys, Reuse, and “Why did it replace?”**

## **3.1 “What is a ‘key’ in this module?”**

✅ **Confirmed**

A key is whatever `getNodeKey(node)` returns. By default (`getNodeKeyDefault`), it is:

1. `node.getAttribute("data-key")`, else
2. `node.getAttribute("id")`, else
3. `node.id`, else
4. `null`

Keys are used for:

* reusing nodes across updates
* moving nodes into the right order
* preventing “destroy + recreate” churn

---

## **3.2 “Do I need keys everywhere?”**

✅ **Confirmed (practically)**

You don’t need keys for static DOM, but you *should* use keys for:

* lists that reorder
* lists where items are inserted/removed
* repeated components that hold internal state (inputs, widgets, listeners)

Without keys, matching is primarily by **nodeType + tagName**, and mismatches can cause extra removals/reinsertions.

---

## **3.3 “What happens if keys are duplicated?”**

✅ **Confirmed**

Duplicate keys are a correctness hazard.

Internally, the keyed index is essentially:

```js
fromLookup[key] = node;
```

So the last node seen with a given key overwrites previous ones. This can cause:

* wrong node reused
* unexpected moves
* “vanishing” items

**Fix:** ensure `data-key`/`id` values are unique within the morphed subtree.

---

## **3.4 “Why did my event listeners disappear after a morph?”**

✅ **Confirmed (common cause)**

Listeners “disappear” when nodes are **replaced** instead of **reused**.

Typical causes:

* no keys (list updates replace nodes)
* unstable keys (keys change between renders)
* tag mismatch (e.g., `<div>` became `<span>`)
* you forced replacement with `onBeforeNodeReuse(...) === false`

**Fix:** stable keys + stable tags. Only veto reuse intentionally (and handle cleanup yourself when you do).

---

# **4. Hooks & Lifecycle**

## **4.1 “What is the safest hook to run hydration / bindings for newly inserted nodes?”**

✅ **Confirmed**

Use `onNodeAdded(node)`.

It fires after a node is inserted, and the implementation walks descendants for you via `handleNodeAdded()`.

```js
morph(outlet, nextHtml, {
  onNodeAdded(node) {
    if (node.nodeType === 1) {
      // hydrate/initialize this element
    }
  }
});
```

---

## **4.2 “Does `onAfterMorphEl` always run?”**

✅ **Confirmed: No**

`onAfterMorphEl(fromEl, toEl)` runs in many normal cases, but it is **not a guaranteed `finally`**.

It will **not** run if:

* the target subtree is skipped (`data-rn-nomorph` / `ignore()` on the target element)
* `onBeforeMorphEl(...)` returns `false`
* `onBeforeMatch(...)` returns `false`

It **does** run if:

* `onBeforeElChildrenUpdated(...)` returns `false`
* the element is a `TEXTAREA` (special-case path)

---

## **4.3 “If I block reuse with `onBeforeNodeReuse`, do discard hooks run for the old node?”**

✅ **Confirmed: Not necessarily**

When `onBeforeNodeReuse(curFrom, curTo) === false`, the code can replace the live node using `replaceChild(curTo, curFrom)` and then treat `curTo` as “added.”

In that replacement path, discard hooks for `curFrom` are **not guaranteed** to fire automatically.

**Best practice:** if you veto reuse, perform any cleanup you require *inside* the veto logic.

---

## **4.4 “Why do keyed removals sometimes happen late?”**

✅ **Confirmed**

Keyed nodes are often queued for deferred cleanup via an internal `keyedRemove[]` list. Actual removal can occur near the end of the morph, when leftovers are processed.

If you rely on discard hooks for cleanup, expect:

* **unkeyed** discards often happen immediately
* **keyed** discards may happen after reconciliation (late)

---

# **5. Forms, Focus, Selection, and Scroll**

## **5.1 “Does it preserve focus?”**

✅ **Confirmed (best effort)**

With `preserveFocus: true` (default), it stores `document.activeElement` and attempts to refocus it at the end if it still exists in `document.body`.

```js
morph(outlet, html, { preserveFocus: true });
```

If the focused element was replaced (new DOM node instance), it may not be refocusable by reference.

---

## **5.2 “Does it preserve input caret / selection?”**

✅ **Confirmed (limited)**

For the exported synchronous morph:

* It captures and restores selection **only** for focused `INPUT` and `TEXTAREA` (via `selectionStart`, `selectionEnd`, `selectionDirection`).
* For other focused elements (including `contenteditable`), it may restore focus but not the exact selection range.

> Note
> The file contains internal contenteditable selection snapshot/restore helpers, but they are wired to a non-exported async morph path and are not part of the exported API behavior.

---

## **5.3 “Will it preserve user typing in a focused input?”**

✅ **Confirmed (with caveats)**

With `preserveActiveValue: true` (default), the `INPUT` handler tries to avoid needless value resets when the input is focused. However:

* If the target’s `value` materially differs, it can still overwrite.
* If the target input has `data-rn-force-value`, it will overwrite the live value to match the target.

```html
<input data-rn-force-value value="Server wins">
```

**Also confirmed:** if the target input does *not* have a `value` attribute, the live input’s `value` attribute is removed.

---

## **5.4 “What about `<textarea>`—does it preserve typing?”**

✅ **Confirmed**

The `TEXTAREA` handler synchronizes `.value` (and the child text node) to match the target value when different, even if focused.

So: focus may be preserved, but user typing can still be overwritten if the target value differs.

---

## **5.5 “Does it preserve scroll positions?”**

✅ **Confirmed (best effort)**

* Default is `preserveScroll: false`.
* If enabled, it walks the `fromNode` subtree, snapshots `scrollTop/scrollLeft`, then restores them after the morph.
* It snapshots elements with non-zero scroll **or** elements marked `data-rn-preserve-scroll`.

```js
morph(outlet, html, { preserveScroll: true });
```

**Important:** restoration is by element reference; if a scroll container is replaced, its scroll state cannot be restored onto a new element instance.

---

# **6. Skipping / Islands**

## **6.1 “How do I prevent morphing a subtree?”**

✅ **Confirmed**

Use either:

1. `staticAttr` on the **target** markup (default: `data-rn-nomorph`), or
2. `ignore(el)` function that returns `true` for elements you want skipped.

```html
<div data-rn-nomorph>
  <!-- this subtree will not be morphed -->
</div>
```

```js
morph(outlet, html, {
  ignore(el) {
    return el.matches?.(".third-party-widget");
  }
});
```

---

## **6.2 “Does skipping preserve the subtree exactly?”**

✅ **Confirmed (behavioral consequence)**

When the target subtree is skipped, `rawnodelivedom` avoids morphing it. Many element-level hooks do not run for that subtree, and child matching can advance without mutation.

Skipping is an **ownership boundary**: “this is not yours to reconcile.”

---

# **7. SVG, Comments, and Odd Nodes**

## **7.1 “Does it support SVG?”**

✅ **Confirmed**

Yes, but tag-name matching is:

* case-insensitive for HTML
* case-sensitive for SVG (must match exactly)

If your SVG casing differs between `from` and `to`, nodes may be treated as incompatible.

---

## **7.2 “Does it handle text nodes and comment nodes?”**

✅ **Confirmed**

Yes. For matching `TEXT_NODE` and `COMMENT_NODE`, it updates `nodeValue` when different.

Root nodes that are text or comment are also reconciled when `childrenOnly` is false.

---

# **8. Security**

## **8.1 “Does `rawnodelivedom` sanitize HTML?”**

✅ **Confirmed: No**

* String targets are parsed using `innerHTML` (template/range/body strategies).
* Attributes are applied directly from the target element.
* Hooks can be used to block/transform insertions, but the module itself is not a sanitizer.

**Rule of thumb:** only morph trusted HTML, or sanitize before morphing.

---

# **9. Summary**

* `rawnodelivedom` is **browser-DOM-required**, synchronous, and optimized for stable outlets.
* Keys (`data-key`/`id`) drive reuse and moves—use them for dynamic lists.
* Hooks are powerful, but veto paths can bypass “nice” guarantees (like always firing `onAfterMorphEl`).
* Focus/value/scroll features are best-effort and intentionally conservative.
* The module does **not** sanitize HTML—treat input trust boundaries seriously.

---

Reply: “Begin Chapter 13” to continue.
