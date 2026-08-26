# **RawNode Reactive — `resources/assets/js/reactive/libs/dom.js` Documentation**

## **CHAPTER 5 — Configuration & Options Deep Dive**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

`rawnodelivedom(fromNode, toNodeOrHtml, options?)` has a deliberately small surface area: **one function + one options object**.

This chapter explains, in production detail:

* Every option field (behavior, defaults, and how it’s actually used)
* How defaults are computed and merged
* Which options affect *matching*, *moving*, *removing*, *state preservation*, and *attribute diffing*
* Recommended presets for common real-world scenarios (forms, large lists, widgets, SSR-ish patches)
* The most important “gotchas” you only learn by reading the source

✅ **Confirmed**: Options are merged via `Object.assign(defaults, options || {})`, so anything you don’t provide falls back to defaults.

---

# **2. The Default Options Object**

If you pass no options, `rawnodelivedom` behaves as if you passed:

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

Everything else (hooks like `onNodeAdded`, `onBeforeNodeDiscarded`, `ignore`, etc.) is optional and defaults to either:

* `noop` (a do-nothing function), or
* `null` (for hooks the code checks with `typeof === "function"`)

> Tip
> Because defaults are applied with `Object.assign`, your `options` object is never mutated by the library. But **function references you pass will be called** during morphing, so treat hooks as part of your runtime logic.

---

# **3. Options at a Glance (Categorized)**

## **3.1 Behavior & identity options**

| Option             |             Default | What it controls                                                                                           |
| ------------------ | ------------------: | ---------------------------------------------------------------------------------------------------------- |
| `childrenOnly`     |             `false` | Whether the current morph root’s attributes/root type are reconciled, or only its children are reconciled. |
| `getNodeKey(node)` | `getNodeKeyDefault` | Identity function for keyed reuse + moves (`data-key` / `id` by default).                                  |

## **3.2 Skipping / “island” options**

| Option       |             Default | What it controls                                                         |
| ------------ | ------------------: | ------------------------------------------------------------------------ |
| `staticAttr` | `"data-rn-nomorph"` | Attribute on **target** elements that marks a subtree as “do not morph.” |
| `ignore(el)` |           *(unset)* | Function on **target** elements that can skip a subtree dynamically.     |

## **3.3 State preservation options**

| Option                | Default | What it controls                                                                                                     |
| --------------------- | ------: | -------------------------------------------------------------------------------------------------------------------- |
| `preserveFocus`       |  `true` | Restores focus after morph (best-effort). Also enables capturing selection for focused INPUT/TEXTAREA (best-effort). |
| `preserveActiveValue` |  `true` | Special-case logic for INPUT/TEXTAREA to avoid clobbering live values (best-effort).                                 |
| `preserveScroll`      | `false` | Captures/restores scrollTop/scrollLeft within `fromNode` subtree (best-effort).                                      |

## **3.4 Diff strategy options (attributes)**

| Option      | Default | What it controls                                                   |
| ----------- | ------: | ------------------------------------------------------------------ |
| `diffClass` |  `true` | Uses `classList` delta patching when possible (reduces churn).     |
| `diffStyle` | `false` | Diffs inline `style=""` as property deltas (parses style strings). |

## **3.5 Lifecycle hooks (the “power tools”)**

Hooks fall into three classes:

* **Veto hooks**: return `false` to prevent a step
* **Transform hooks**: return a `Node` to insert instead
* **Notification hooks**: observe what happened

(Full ordering is covered in Chapter 6, but semantics are explained here.)

---

# **4. `childrenOnly` — Patch Only the Children**

## **4.1 What it means**

`childrenOnly: true` tells `rawnodelivedom`:

> “Don’t reconcile the current element’s own attributes/root type — only reconcile its child nodes.”

This is useful when the container element is owned by something else (layout system, third-party wrapper) but you want to morph its contents.

### Example

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

const shell = document.getElementById("shell");

morph(shell, `
  <div>
    <p>New content</p>
  </div>
`, { childrenOnly: true });
```

✅ **Confirmed**: In `morphEl(fromEl, toEl, childrenOnly)` the attribute update block is wrapped by `if (!childrenOnly) { ... }`.

---

## **4.2 Subtle but important: `staticAttr` skipping is bypassed on the morph root**

✅ **Confirmed**: `morphEl()` skips static/ignored subtrees like this:

```js
if (!childrenOnly && shouldSkip(toEl, opt)) return;
```

So if you call morph with `childrenOnly: true`, the **target root node’s** `data-rn-nomorph` will **not** prevent the morph from running.

However:

* child nodes are still evaluated for skipping inside `morphChildren()`.

> Warning
> If you rely on `data-rn-nomorph` to protect a subtree, don’t make that subtree the *direct morph root* under `childrenOnly: true`. Instead, protect a nested node, or use `ignore()` / `onBeforeMorphEl()` to skip.

---

## **4.3 When to use it vs when not to**

Use `childrenOnly` when:

* The wrapper element has externally-managed attributes/classes
* You’re patching an “outlet” container and don’t want the outlet element itself touched

Avoid `childrenOnly` when:

* You need attribute reconciliation on the root (including `class`, `style`, ARIA)
* You want tag-name reconciliation at the root (element type mismatch handling)

---

# **5. `getNodeKey(node)` — Identity, Reuse, and Moves**

## **5.1 Default key function (what counts as a “key”)**

By default, the module uses `getNodeKeyDefault(node)`:

* Prefer `node.getAttribute("data-key")`
* Else `node.getAttribute("id")`
* Else `node.id`
* Else `null`

✅ **Confirmed**: This is intentionally attribute-first to avoid surprises when `node.id` is mutated on detached nodes.

---

## **5.2 Why keys matter (in real performance terms)**

Keys enable:

* **Reuse**: keep the same DOM node instance when the “same item” still exists
* **Move**: reorder existing nodes instead of delete+create
* **Stability**: preserve event listeners tied to the node instance

In the implementation:

* A keyed lookup table (`fromLookup`) is built once from the “from” subtree
* During child reconciliation, a keyed target may cause the existing keyed node to be **inserted into the right position**

---

## **5.3 Designing good keys**

Good keys are:

* stable across renders
* unique within the reconciled subtree (ideally unique among siblings at minimum)
* string-like identifiers (IDs, database keys, stable slugs)

Bad keys:

* array indices (break reuse on inserts/removes)
* random strings (guarantee churn)
* duplicated keys

> Warning
> Duplicated keys cause collisions because the keyed index is `fromLookup[key] = node`. The last seen node wins, and other duplicates become unpredictable.

---

## **5.4 Custom key function example**

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

morph(fromNode, toHtml, {
  getNodeKey(node) {
    if (!node || node.nodeType !== 1) return null; // elements only
    return node.getAttribute("data-id") || null;
  }
});
```

> Tip
> Make your key function cheap. It runs a lot during indexing and child matching.

---

# **6. Skipping Subtrees: `staticAttr` and `ignore(el)`**

Skipping is how you create **DOM ownership boundaries**.

## **6.1 `staticAttr` (default: `data-rn-nomorph`)**

If `options.staticAttr` is set and the **target element** has that attribute, the subtree is treated as static.

✅ **Confirmed**: This is evaluated by:

```js
if (options.staticAttr && el.hasAttribute(options.staticAttr)) return true;
```

### Disable static attribute skipping

Set `staticAttr` to a falsy value (e.g. `""` or `null`):

```js
morph(from, to, { staticAttr: "" });
```

---

## **6.2 `ignore(el)` (dynamic skipping)**

If you supply:

```js
ignore: (el) => boolean
```

and it returns `true` for a **target** element, that subtree is skipped.

This is more flexible than `staticAttr` because you can match patterns, selectors, or conditions:

```js
morph(from, to, {
  ignore(el) {
    return el.matches?.("[data-third-party], .no-morph");
  }
});
```

---

## **6.3 What “skip” actually does (code-truth)**

Skipping is *not* a guarantee that the live DOM will match the target for that subtree.

Instead, the algorithm does something closer to:

* “Don’t morph inside this target node.”

In child reconciliation (`morphChildren`), for a skipped target child:

* If there is **no** corresponding `curFrom` node, it may be appended (after `onBeforeNodeAdded`)
* If there **is** a corresponding `curFrom`, the algorithm mostly advances pointers without rewriting the subtree

> Warning
> Skipping is best used when the live subtree is already correct or intentionally controlled elsewhere (editors, maps, portals). It is not meant to “keep it consistent” with target markup.

---

# **7. State Preservation Options**

This module’s state-safety features are one of its biggest differentiators.

## **7.1 `preserveFocus` (default: `true`)**

When enabled, the algorithm captures:

* the current `document.activeElement`
* if the active element is `INPUT` or `TEXTAREA`, it attempts to capture selection:

  * `selectionStart`
  * `selectionEnd`
  * `selectionDirection`

At the end, if the active element still exists in the document body, it attempts to restore focus and selection.

✅ **Confirmed**: Restoration uses `{ preventScroll: true }` when focusing, inside a try/catch.

### Practical notes

* Focus restore only happens if:

  * `preserveFocus` is true, and
  * the same element instance is still present in `document.body`

If a focused input was replaced (new node instance), it will not “transfer” focus automatically.

---

## **7.2 `preserveActiveValue` (default: `true`)**

This option controls special handling for:

* `INPUT`
* `TEXTAREA`

### INPUT behavior (confirmed)

When the input is currently focused and `preserveActiveValue !== false`:

* it tries to avoid pointless resets
* but it **will still apply the target value** when it differs meaningfully

There is also a force attribute:

* ✅ Confirmed: if the target input has `data-rn-force-value`, the value is applied even if focused.

> Note
> This is best-effort “don’t clobber the user.” It is not a promise that user typing always wins. Your target markup still matters.

---

## **7.3 `preserveScroll` (default: `false`)**

When enabled, the algorithm walks the `fromNode` subtree before morphing and records scroll positions into a `Map`:

* `scrollTop`
* `scrollLeft`

It records elements when:

* scrollTop or scrollLeft is non-zero, **or**
* the element has `data-rn-preserve-scroll`

After morphing, it restores recorded positions.

✅ **Confirmed**: Restoration is wrapped in try/catch.

### Example

```js
morph(document.getElementById("app"), nextHtml, {
  preserveScroll: true
});
```

> Tip
> Add `data-rn-preserve-scroll` on scroll containers that are often at 0/0 but still matter (e.g., horizontally scrollable galleries). Otherwise they may not be captured.

---

# **8. Attribute Diff Strategy: `diffClass` and `diffStyle`

These options only affect how **attributes** are synchronized (the `morphAttrs` step).

## **8.1 `diffClass` (default: `true`)**

When enabled and a `class` attribute is encountered, the module attempts to patch class lists incrementally:

* add missing classes
* remove extra classes

This avoids rewriting the full class attribute when possible.

✅ **Confirmed**: It uses `fromEl.classList` / `toEl.classList` if available; otherwise it falls back to normal attribute setting.

### When to disable

Disable `diffClass` if:

* you have extremely large class lists and classList operations are slower in your environment
* you want the simplest “setAttribute” behavior for debugging

```js
morph(from, to, { diffClass: false });
```

---

## **8.2 `diffStyle` (default: `false`)**

When enabled, inline `style=""` is diffed as a map of properties:

* set changed/added props via `style.setProperty`
* remove missing props via `style.removeProperty`

✅ **Confirmed**: Property names are lowercased during parsing.

### Trade-off

* **Pros**: can reduce attribute churn and preserve stable properties
* **Cons**: parsing style strings adds CPU work (`split(";")`, map comparisons)

Enable when:

* your UI produces large inline styles frequently
* you want minimal “full style string replacement” churn

```js
morph(from, to, { diffStyle: true });
```

> Warning
> This only applies to inline styles (`style=""`). It does not diff computed styles or CSS rulesheets (by design).

---

# **9. Hook Options (Semantics + Return Contracts)**

This section describes what each hook can do (not full ordering — that’s Chapter 6).

## **9.1 Hook return-value semantics (master table)**

| Hook type | Return                                | Meaning                                                         |
| --------- | ------------------------------------- | --------------------------------------------------------------- |
| Veto      | `false`                               | Cancel/skip the associated step (exact effect depends on hook). |
| Veto      | anything else / `undefined`           | Proceed normally.                                               |
| Transform | `Node` (only for `onBeforeNodeAdded`) | Insert this node instead of the target node.                    |
| Notify    | `void`                                | Observation only.                                               |

---

## **9.2 Element-level hooks**

### `onBeforeMatch(fromEl, toEl) → boolean|void`

Called early in `morphEl()` as a quick reject.
✅ **Confirmed**: if it returns `false`, morphing of that subtree stops immediately.

### `onBeforeMorphEl(fromEl, toEl) → boolean|void`

Called before any attribute/children work.
✅ **Confirmed**: return `false` to skip morphing this subtree.

### `onAfterMorphEl(fromEl, toEl) → void`

Called after morphing an element’s subtree, including children and special handlers.

---

### `onBeforeElUpdated(fromEl, toEl) → boolean|void`

Runs right before attribute morphing.

* ✅ Confirmed: return `false` to skip `morphAttrs` for that element.

### `onElUpdated(fromEl) → void`

Runs after attributes are morphed (only if attribute morphing ran).

---

### `onBeforeElChildrenUpdated(fromEl, toEl) → boolean|void`

Runs before morphing children.

* ✅ Confirmed: if it returns `false`, children are not morphed and `onAfterMorphEl` is called immediately (if provided).

---

## **9.3 Node insertion hooks**

### `onBeforeNodeAdded(node) → Node | false | void`

Called right before inserting a target node into the live DOM.

* return `false` to skip insertion
* return a `Node` to insert that node instead

### `onNodeAdded(node) → void`

Called after insertion, then recursively for descendants.

✅ **Confirmed**: the implementation walks inserted subtrees and calls `onNodeAdded` for each node.

> Note
> Inserted nodes that contain keyed children may be “upgraded” to reuse existing keyed nodes from the live tree during `handleNodeAdded()`. This reuse path does not emit `onNodeMoved` for those child reuses.

---

## **9.4 Node reuse / move hooks**

### `onBeforeNodeReuse(fromNode, toNode) → boolean|void`

✅ **Confirmed** (present in implementation): called right before reusing a compatible node.

* return `false` to force replacement instead of reuse

> Warning (important gotcha)
> In the “force replacement” path (`onBeforeNodeReuse === false`), the code uses `replaceChild()` directly and does **not** call `onNodeDiscarded` for the replaced node.
> If you depend on discard hooks for cleanup, handle cleanup yourself when vetoing reuse.

### `onNodeMoved(fromNode, toNode) → void`

Called when an existing keyed node is moved into a new position to match the target ordering.

✅ **Confirmed**: the second argument is the *target node it matched*, not the live node.

---

## **9.5 Node discard hooks**

### `onBeforeNodeDiscarded(node) → boolean|void`

Called before removing a node.

* return `false` to cancel removal

### `onNodeDiscarded(node) → void`

Called after removing a node, and also walked through discarded descendants.

✅ **Confirmed**: Some removals are **deferred** for keyed nodes (`keyedRemove`) and may happen later in the morph than the moment a mismatch is detected.

> Warning
> If you cancel discards (`onBeforeNodeDiscarded` returns `false`), the DOM may no longer match the target tree. This is powerful, but it’s also a foot-gun.

---

# **10. Recommended Presets (Copy/Paste)**

These are not magic modes — just solid starting points using **only confirmed options**.

## **10.1 Default “production stable” preset**

This is already the default behavior:

```js
morph(fromNode, toHtml);
```

Use it when:

* your keys are stable
* you want focus/value safety on by default
* you want minimal configuration

---

## **10.2 Form-heavy preset (maximize UX safety)**

```js
morph(fromNode, toHtml, {
  preserveFocus: true,
  preserveActiveValue: true,
  diffClass: true,
  diffStyle: false
});
```

Pair with the force attribute when you *must* override focused input value:

```html
<input data-rn-force-value value="server-corrected" />
```

---

## **10.3 “Scroll continuity” preset (feeds, chat, sidebars)**

```js
morph(fromNode, toHtml, {
  preserveScroll: true
});
```

Add `data-rn-preserve-scroll` to containers that should be restored even when at 0:

```html
<div class="scroller" data-rn-preserve-scroll></div>
```

---

## **10.4 “Third-party widget islands” preset**

```js
morph(fromNode, toHtml, {
  staticAttr: "data-rn-nomorph",
  ignore(el) {
    // Example: never touch known widget mount points
    return el.id === "map-root" || el.matches?.("[data-widget]");
  }
});
```

---

## **10.5 Debug/instrumentation preset (dev-only usage pattern)**

```js
morph(fromNode, toHtml, {
  onNodeMoved(fromEl, toEl) {
    console.log("[morph] moved:", fromEl, "to match:", toEl);
  },
  onNodeAdded(node) {
    if (node.nodeType === 1) console.log("[morph] added:", node.tagName, node);
  },
  onNodeDiscarded(node) {
    if (node.nodeType === 1) console.log("[morph] discarded:", node.tagName, node);
  }
});
```

> Tip
> Logging inside hot hooks can slow morphing down dramatically. Prefer sampling (log only some nodes) when patching large subtrees.

---

# **11. Edge Cases & Gotchas (Options-Related)**

* **`childrenOnly: true` bypasses skip-at-root logic**
  Root-level `data-rn-nomorph` won’t prevent morphing when childrenOnly is true.

* **`onBeforeNodeReuse: false` can bypass discard hooks**
  Replacement uses `replaceChild()` without emitting `onNodeDiscarded` for the removed node.

* **Keyed discards can be deferred**
  If you rely on discard hooks for cleanup, be aware that keyed nodes may be removed at the end of the morph, not immediately.

* **Skipping (`staticAttr`/`ignore`) preserves, but does not reconcile**
  Skipped islands are “hands off,” not “kept matching.”

---

# **12. Performance Notes (Options That Matter Most)**

If you care about speed on big DOM updates, these options are the highest leverage:

* **Keys (`getNodeKey`)**: biggest reuse win, fewer node creations/removals
* **Skipping islands**: can dramatically cut work (but must be used intentionally)
* **`diffStyle: true`**: can reduce churn but adds style parsing overhead
* **Hooks**: powerful but can become your hottest path if heavy

Practical “avoid this” list:

* Avoid heavy DOM queries inside `ignore()` (it runs a lot)
* Avoid expensive logging in `onNodeAdded` for huge trees
* Avoid unstable keys (they destroy reuse and turn morphing into replace-everything)

---

# **13. Security & Safety Notes (Options-Aware)**

* **HTML strings are parsed as HTML**
  If your `toNodeOrHtml` comes from untrusted input, this module does not sanitize it.

* **Use `onBeforeNodeAdded` to sanitize** (advanced)
  If you must accept dynamic HTML, the only safe approach is to sanitize **before** it becomes DOM. You can also intercept nodes at insertion time, but sanitizing strings *before parsing* is usually safer.

* **Static islands can reduce risk surface**
  Skipping sensitive widget subtrees prevents accidental DOM rewriting, but it does not “secure” untrusted HTML. It only changes where morphing happens.

---

# **14. Summary**

You now have a complete, code-accurate understanding of `rawnodelivedom` configuration:

* Defaults and how option merging works
* How `childrenOnly` changes the morph contract
* How keys drive reuse and stability
* How skipping creates safe “islands”
* How focus/value/scroll preservation works (and its limits)
* How diff strategies affect performance
* Hook semantics, veto rules, and the most important gotchas

---

Reply: “Begin Chapter 6” to continue.
