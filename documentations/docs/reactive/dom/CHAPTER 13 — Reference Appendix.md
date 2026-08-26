# **RawNode Reactive — `resources/assets/js/reactive/libs/dom.js` Documentation**

## **CHAPTER 13 — Reference Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What This Appendix Contains**

This appendix is a **compact reference** for `rawnodelivedom` that you can keep open while building:

* A **glossary** of the module’s terms as they are used in the source
* A **hook + option index** (signatures, timing, return semantics)
* **Data shape snapshots** of the internal state the algorithm relies on
* A list of **module-level helper exports** (including debug surfaces)
* A clear statement about **events emitted** (spoiler: none)

---

# **2. Glossary**

### **`fromNode`**

The **live** DOM node you want to update. `rawnodelivedom` mutates this tree in-place as much as possible.

### **`toNode` / `toNodeOrHtml`**

The **target** representation of the DOM you want to end up with.

* If it’s a **string**, it is parsed into a DOM node via `toElement(html)`.
* If it’s a **Node**, it is treated as the target tree (and may be moved into the live DOM if appended/replaced).

### **Morph**

The reconciliation process:

* reuse/move nodes when compatible
* add missing nodes
* remove extra nodes
* synchronize attributes/properties for certain form controls

### **Key / keyed node**

A stable identity string returned by `getNodeKey(node)`.

Default key resolution prefers attributes:

1. `data-key`
2. `id` attribute
3. fallback `node.id`

### **Keyed diffing**

When the target child has a key, `rawnodelivedom` can:

* find the live node by key in O(1) (via `fromLookup`)
* move it into the correct position
* morph it in-place

### **Reuse**

A live node is **reused** when it’s considered compatible with a target node:

* same `nodeType`
* same tag name / node name (HTML case-insensitive, SVG case-sensitive)
* key compatibility rules allow it

### **Move**

A keyed live node may be physically moved via `insertBefore()` or `appendChild()` to match target order.

### **Discard**

A node is considered “discarded” when the algorithm decides it must be removed or replaced. Discard triggers:

* `onBeforeNodeDiscarded(node)` (veto-able)
* `onNodeDiscarded(node)` (notification)

### **Static island**

A subtree the morph algorithm intentionally skips. By default, any target element with:

```html
data-rn-nomorph
```

…is treated as a no-morph island.

You can also skip via `ignore(el)` (predicate).

### **`childrenOnly`**

When `true`, the algorithm avoids root-level reconciliation and skips attribute morphing at the current morph root, focusing on children.

### **Special element handling**

`INPUT`, `TEXTAREA`, `SELECT`, `OPTION` have extra logic to preserve user state and sync the correct properties/attributes.

---

# **3. Hook and Option Appendix**

## **3.1 Options: quick reference table**

| Option / Hook               |                              Type |             Default | Meaning                                                                               |
| --------------------------- | --------------------------------: | ------------------: | ------------------------------------------------------------------------------------- |
| `childrenOnly`              |                           boolean |             `false` | If true, don’t reconcile the root itself; focus on children.                          |
| `getNodeKey`                |        `(node) => string \| null` | `getNodeKeyDefault` | Returns a stable identity for keyed diffing.                                          |
| `ignore`                    |                 `(el) => boolean` |           *(unset)* | If true for a target element, skip morphing that subtree.                             |
| `staticAttr`                |                            string | `"data-rn-nomorph"` | Attribute name marking “static islands.”                                              |
| `preserveFocus`             |                           boolean |              `true` | Attempt to restore `document.activeElement` after morph.                              |
| `preserveActiveValue`       |                           boolean |              `true` | Preserve focused input state where possible.                                          |
| `preserveScroll`            |                           boolean |             `false` | Snapshot & restore element scroll positions (best effort).                            |
| `diffClass`                 |                           boolean |              `true` | Diff class lists via `classList` deltas when possible.                                |
| `diffStyle`                 |                           boolean |             `false` | Diff `style=""` via parsed declarations (can cost CPU).                               |
| `onBeforeMatch`             |       `(fromEl, toEl) => boolean` |           *(unset)* | If returns `false`, abort morph for this element.                                     |
| `onBeforeMorphEl`           |       `(fromEl, toEl) => boolean` |           *(unset)* | If returns `false`, skip morphing this element entirely.                              |
| `onAfterMorphEl`            |          `(fromEl, toEl) => void` |           *(unset)* | Called after this element is morphed (not guaranteed in veto paths).                  |
| `onNodeMoved`               |      `(fromNode, toNode) => void` |           *(unset)* | Called when a keyed live node is moved to match target position.                      |
| `onBeforeNodeAdded`         | `(node) => Node \| false \| void` |           *(unset)* | Called before inserting a node; can veto or replace inserted node.                    |
| `onNodeAdded`               |                  `(node) => void` |           *(unset)* | Called after insertion (also walked over descendants in insertion subtree).           |
| `onBeforeElUpdated`         |       `(fromEl, toEl) => boolean` |           *(unset)* | If returns `false`, skip attribute updates for this element.                          |
| `onElUpdated`               |                `(fromEl) => void` |           *(unset)* | Called after attributes are applied.                                                  |
| `onBeforeElChildrenUpdated` |       `(fromEl, toEl) => boolean` |           *(unset)* | If returns `false`, skip children morphing for this element.                          |
| `onBeforeNodeDiscarded`     |               `(node) => boolean` |           *(unset)* | If returns `false`, cancel removal/discard of that node.                              |
| `onNodeDiscarded`           |                  `(node) => void` |           *(unset)* | Called when a node is removed or considered discarded.                                |
| `onBeforeNodeReuse`         |   `(fromNode, toNode) => boolean` |           *(unset)* | **Undocumented but present**: if returns `false`, force replacement instead of reuse. |

> Note
> `onBeforeNodeReuse` exists in the code path and affects replacement semantics, but it is not listed in the file header comment. Treat it as “supported by implementation,” and test carefully because it changes cleanup behavior (see §3.4.6).

---

## **3.2 Hook timing diagram**

```text
morphEl(fromEl, toEl)
  ├─ skip? (staticAttr/ignore on *toEl*) → return
  ├─ onBeforeMorphEl(fromEl,toEl) === false → return
  ├─ onBeforeMatch(fromEl,toEl) === false → return
  ├─ onBeforeElUpdated(fromEl,toEl) !== false
  │     ├─ morphAttrs(fromEl,toEl)
  │     └─ onElUpdated(fromEl)
  ├─ onBeforeElChildrenUpdated(fromEl,toEl) === false
  │     └─ onAfterMorphEl(fromEl,toEl) → return
  ├─ special TEXTAREA path (sync value) → onAfterMorphEl → return
  ├─ morphChildren(fromEl,toEl)
  ├─ post-children specials (INPUT/SELECT/OPTION)
  └─ onAfterMorphEl(fromEl,toEl)
```

---

## **3.3 Hook semantics (return values that matter)**

### `onBeforeMorphEl(fromEl, toEl)`

* Return `false` → skip morph for this element entirely (no `onAfterMorphEl`).

### `onBeforeMatch(fromEl, toEl)`

* Return `false` → abort morph for this element early (no `onAfterMorphEl`).

### `onBeforeElUpdated(fromEl, toEl)`

* Return `false` → **skip attribute updates** for this element.
* Children morph can still proceed (unless children are separately vetoed).

### `onBeforeElChildrenUpdated(fromEl, toEl)`

* Return `false` → **skip children** morphing for this element.
* `onAfterMorphEl` *does* run in this veto path.

### `onBeforeNodeAdded(node)`

* Return `false` → node is not inserted.
* Return a `Node` → that node is inserted instead of the original.
* Return `void` → insert the original node.

### `onBeforeNodeDiscarded(node)`

* Return `false` → cancel removal of that node.
* Anything else → allow removal.

### `onBeforeNodeReuse(fromNode, toNode)`

* Return `false` → the algorithm replaces `fromNode` with `toNode` (instead of morphing/reusing).
* This is a **sharp edge**: replacement may bypass discard-walking for the replaced node (see §3.4.6).

---

## **3.4 Gotchas (hook-related)**

### **3.4.1 `onAfterMorphEl` is not guaranteed**

It will not run if the morph returns early due to:

* skip/island behavior (`staticAttr` / `ignore`)
* `onBeforeMorphEl === false`
* `onBeforeMatch === false`

### **3.4.2 `onNodeAdded` fires for insertion subtrees**

When a node is inserted, the implementation calls `onNodeAdded(node)` and then recurses through its descendants, calling `onNodeAdded(descendant)` for those descendants too.

However: keyed reuse inside an insertion subtree can replace placeholder children with existing keyed nodes; those reused nodes are morphed, but **not** automatically treated as “added.”

### **3.4.3 `onNodeDiscarded` can mean “discarded,” not strictly “removed”**

Example: when the root tag mismatches, the code calls `onNodeDiscarded(root)` and then moves children to a newly created root element. The original root is “discarded,” but its children survive and move.

### **3.4.4 Keyed removals can be deferred**

Keyed nodes are frequently queued for removal and deleted after reconciliation finishes. Expect discard hooks for keyed leftovers to fire later than unkeyed mismatches.

### **3.4.5 Vetoing discards can intentionally diverge DOM**

If you return `false` in `onBeforeNodeDiscarded`, you can keep nodes that no longer exist in the target. This is sometimes desired (pinned UI), but it can create “ghost DOM.”

### **3.4.6 Forcing replacement via `onBeforeNodeReuse` changes cleanup expectations**

If you force replacement, the algorithm uses DOM replacement operations and proceeds to “add” the new node. Discard hooks for the replaced node are **not guaranteed** to run through the full removal path, so you should explicitly clean up resources associated with the old node when you veto reuse.

---

# **4. State Shape Snapshots**

These are **informational snapshots** of key data structures created during a morph. They are not exposed publicly, but they explain behavior and help debugging.

## **4.1 The normalized options object**

The implementation builds an `opt` object via `Object.assign(defaults, options)`:

```js
const opt = {
  childrenOnly: false,
  getNodeKey: getNodeKeyDefault,
  staticAttr: "data-rn-nomorph",
  preserveFocus: true,
  preserveActiveValue: true,
  preserveScroll: false,
  diffClass: true,
  diffStyle: false,
  // plus any user-provided hooks/options
};
```

> Tip
> Because options are merged once, per-call, treat options objects as immutable “config snapshots” for that morph.

---

## **4.2 Key index: `fromLookup`**

A plain object mapping key → live Node:

```js
fromLookup = {
  "user:42": /* DOM node */,
  "item:99": /* DOM node */,
  // ...
}
```

* Filled by walking the `fromNode` tree.
* Entries are deleted as keys are consumed/reused.

---

## **4.3 Deferred removals: `keyedRemove`**

An array of keys queued for later removal:

```js
keyedRemove = ["item:17", "item:18", "item:19"];
```

At the end of the morph, each key is looked up in `fromLookup`; if still present, the node is removed.

---

## **4.4 Scroll snapshot map (only when `preserveScroll: true`)**

A `Map<Element, { st, sl }>`:

```js
scrollSnap = new Map([
  [elA, { st: 120, sl: 0 }],
  [elB, { st: 0,   sl: 40 }],
]);
```

Captured from the **live** tree before mutation and restored after.

Elements are included if:

* `scrollTop` or `scrollLeft` is non-zero, **or**
* the element has `data-rn-preserve-scroll`

---

## **4.5 Selection snapshot (sync morph)**

For synchronous morph, selection tracking is limited to `INPUT` and `TEXTAREA` when focused:

```js
selInfo = {
  el: HTMLInputElement,
  start: number,
  end: number,
  dir: "forward" | "backward" | "none" | undefined
};
```

Restored after the morph if the element still exists in the document.

---

# **5. Public Helpers and Debug Surfaces**

## **5.1 Exports**

| Name                                        | Kind     | Notes                                                  |
| ------------------------------------------- | -------- | ------------------------------------------------------ |
| `default`                                   | function | `rawnodelivedom(fromNode, toNodeOrHtml, options?)`     |
| `rawnodelivedom`                            | function | Named export of the same function                      |
| `rawnodelivedom.version`                    | string   | `"2.0.0"`                                              |
| `rawnodelivedom.utils`                      | object   | `{ toElement, isEqualNodeShallow, getNodeKeyDefault }` |
| `rawnodelivedom.toElement(html)`            | function | Parse HTML string into a single Node                   |
| `rawnodelivedom.createFragmentFromTemplate` | function | Exposed parse strategy (template)                      |
| `rawnodelivedom.createFragmentFromRange`    | function | Exposed parse strategy (Range)                         |
| `rawnodelivedom.createFragmentFromWrap`     | function | Exposed parse strategy (body wrapper)                  |
| `window.rawnodelivedom`                     | global   | Assigned when `window` exists                          |

---

## **5.2 `utils.isEqualNodeShallow(a, b)` meaning**

A shallow “shape check”:

* verifies node type + node name compatibility
* for elements: verifies attribute count matches
* does **not** deep compare attributes/children

Use it for tests/bench harnesses when you want a fast compatibility hint.

---

# **6. Event Names Emitted**

✅ **Confirmed:** none.

This module does **not** dispatch DOM events or emit custom events. Observability is achieved through:

* hook callbacks (options)
* return value (`root`)
* exposed `version` and `utils`

---

# **7. Lifecycle Hook Names Summary**

If you need a quick “just list them” index:

### Element-level lifecycle

* `onBeforeMatch(fromEl, toEl)`
* `onBeforeMorphEl(fromEl, toEl)`
* `onBeforeElUpdated(fromEl, toEl)`
* `onElUpdated(fromEl)`
* `onBeforeElChildrenUpdated(fromEl, toEl)`
* `onAfterMorphEl(fromEl, toEl)`

### Node-level lifecycle

* `onBeforeNodeReuse(fromNode, toNode)` *(implementation-supported)*
* `onNodeMoved(fromNode, toNode)`
* `onBeforeNodeAdded(node)`
* `onNodeAdded(node)`
* `onBeforeNodeDiscarded(node)`
* `onNodeDiscarded(node)`

---

# **8. Summary**

This appendix is your “don’t-make-me-scroll” reference:

* Keyed diffing is powered by `getNodeKey` + an internal `fromLookup`
* Static islands (`data-rn-nomorph`) and `ignore()` are ownership boundaries
* Hooks are the official lifecycle surface; return semantics matter
* Some operations are deferred (notably keyed removals)
* There are no emitted events; hooks are the instrumentation mechanism
* The public debug surface is `version`, `utils`, and parsing helpers

---

Reply: “Begin Chapter 14” to continue.
