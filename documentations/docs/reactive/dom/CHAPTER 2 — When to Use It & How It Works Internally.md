# **RawNode Reactive — `resources/assets/js/reactive/libs/dom.js` Documentation**

## **CHAPTER 2 — When to Use It & How It Works Internally**

*(Production-Grade, Enterprise-Level Documentation)*

---

### Chapter 2 contents

* **§1** When to use `rawnodelivedom`
* **§2** When *not* to use it (anti-patterns)
* **§3** The mental model (DOM morphing, not a Virtual DOM)
* **§4** Lifecycle & flow (what happens during a morph)
* **§5** Core concepts (keys, static islands, reuse vs replace)
* **§6** What the code guarantees vs what it assumes
* **§7** Practical integration guidance (SSR/hydration, reactive updates)

---

# **1. When to Use `rawnodelivedom`**

`rawnodelivedom(fromNode, toNodeOrHtml, options?)` is designed for the “patch DOM to match new markup” problem — efficiently and *without breaking user state* (focus, typing, selection) in common cases.

Use it when you have **existing DOM** (the “from” tree) and you want to update it to match a **target DOM** (the “to” tree) while preserving as much of the existing DOM instances as possible.

### ✅ Best-fit scenarios (confirmed by code behavior)

* **SSR → hydration-style patching (markup reconciliation)**

  * You have server-rendered HTML and need to bring it in sync with client-side “truth” by morphing an existing subtree rather than nuking it.
  * The module is explicitly state-preserving for focus/selection and form values (see §4.6 and §5.5).

* **SPA navigation / partial page updates**

  * You get fresh HTML for a page region (or a fragment) and want to morph a container element in place.

* **“Live” updates without losing event listeners**

  * If a node is **reused** (same instance kept), browser event listeners attached to that DOM node remain intact.
  * Keyed reconciliation strongly increases reuse (see §5.2).

* **Large lists where keyed moves matter**

  * With stable keys (`id` / `data-key` by default), the algorithm can **move** existing DOM nodes into new positions instead of destroying + recreating them.

* **Islands / third-party widgets that must not be touched**

  * Mark “do not morph” islands using the default static attribute: `data-rn-nomorph` (see §5.3).

---

# **2. When *Not* to Use It**

`rawnodelivedom` is fast, but it is still a **DOM mutation engine**. If your problem isn’t “sync existing DOM to target markup,” you may not need it.

### 🚫 Anti-patterns (and what to do instead)

* **You want to generate DOM from scratch**

  * If you don’t already have a “from” subtree, you can just create nodes directly.
  * `rawnodelivedom` shines when it can *reuse* existing nodes.

* **You need to preserve *all* non-DOM state automatically**

  * This module preserves **focus/selection** and **some form element behaviors** (INPUT/TEXTAREA/SELECT/OPTION).
  * It does **not** manage higher-level application state, subscriptions, observers, timers, or custom JS objects.

* **Your “target” is multiple sibling root nodes**

  * When `toNode` is a string, the module parses it using `toElement()`, which returns **only the first top-level node**.
  * If you need multiple roots, wrap them in a single container (see §6.3).

* **You are mixing multiple DOM owners without clear boundaries**

  * If another library aggressively rewrites the same DOM subtree concurrently, you’ll get unpredictable results. Use “islands” (static attr) to establish ownership.

> Warning
> `rawnodelivedom` does not automatically “dispose” external resources (observers, timers, third-party widget state) when nodes are discarded. If you attach side effects to nodes, use the lifecycle hooks (`onBeforeNodeDiscarded`, `onNodeDiscarded`) to clean up (documented in later chapters).

---

# **3. Mental Model: Morphing Existing DOM to Match a Target**

This module is **not a Virtual DOM**. It doesn’t build a VDOM tree and diff it. It works directly with **real DOM nodes**.

Think of it as:

> “Given an existing DOM subtree (`fromNode`) and a target subtree (`toNode`), mutate the existing tree until it structurally matches the target — reusing nodes whenever possible.”

### The key idea

* Nodes are matched by:

  1. **Identity** (same node instance) when possible
  2. **Key** (`getNodeKey(node)`) when configured (default: `data-key` or `id`)
  3. **Node type + tag name** (case-insensitive for HTML; SVG is case-sensitive)

* Reused nodes:

  * Keep event listeners
  * Keep object identity (useful for references)
  * Keep some state

* Discarded nodes:

  * Are removed from DOM
  * Trigger discard hooks (if provided)

---

# **4. Internal Flow & Lifecycle**

Below is the internal lifecycle as implemented by the source code.

## **4.1 High-level flow**

```text
(fromNode + toNodeOrHtml)
          |
          v
 [1] normalize target (string -> Node)
          |
          v
 [2] snapshot focus/selection (optional)
 [3] snapshot scroll (optional)
          |
          v
 [4] index keyed nodes in "from" tree
          |
          v
 [5] reconcile root node (may replace)
          |
          v
 [6] morph element:
     - attrs (optional)
     - children (keyed/unkeyed diff)
     - special handlers (input/select/textarea)
          |
          v
 [7] remove leftover nodes (including deferred keyed removals)
          |
          v
 [8] restore scroll (optional)
 [9] restore focus/selection (optional)
          |
          v
        return root
```

## **4.2 Target normalization**

If you pass a string:

* `toNode = toElement(toNodeString)`
* `toElement()` parses HTML and returns **the first** resulting node.
* Empty string becomes a **Text** node: `document.createTextNode("")`.

> Note
> Because `toElement()` returns `childNodes[0]`, only the first root node is used. Always wrap multiple nodes in a single container element.

## **4.3 Key indexing (the “fromLookup” map)**

Before morphing children, the algorithm walks the “from” subtree and builds:

* `fromLookup: { [key: string]: Node }`

This enables O(1)-ish keyed reuse:

* When a target child has key `K`, the algorithm can fetch the existing node with key `K` and **move it** into position instead of creating/replacing.

## **4.4 Root reconciliation**

If `options.childrenOnly` is **false** (default):

* If both roots are elements but their tag names don’t match:

  * It calls `onNodeDiscarded(root)` for the old root
  * Creates a new root element of the target tag/namespace
  * Moves children from the old root into the new root (`moveChildren`)
  * Continues morphing against the target root

* If root types differ (element ↔ text/comment), it replaces root with the target node.

If the root instance changes and `fromNode.parentNode` exists:

* It replaces `fromNode` in its parent: `fromNode.parentNode.replaceChild(root, fromNode)`

✅ Implication: `rawnodelivedom()` may return a **different root node** than the one you passed.

## **4.5 Attribute updates**

Attributes are morphed by `morphAttrs(fromEl, toEl, opt)` unless:

* `onBeforeElUpdated(fromEl, toEl) === false`

The attribute strategy:

1. **Add/update** attributes present on `toEl`
2. **Remove** attributes present on `fromEl` but missing from `toEl`

Special handling:

* `diffClass` (default **true**) tries to patch class lists incrementally via `classList` when available
* `diffStyle` (default **false**) optionally diffs style declarations as property deltas

> Tip
> If your UI produces large inline styles frequently, enabling `diffStyle: true` can reduce churn — but it adds parsing work (`style=""` is parsed into maps). Benchmark for your case.

## **4.6 Child reconciliation**

Children are reconciled in a single pass over `toEl.childNodes`, advancing through `fromEl.childNodes` as it matches.

Key behaviors:

* If the target node has a key and the current from node doesn’t match, it attempts keyed lookup and may **move** an existing node into place.
* Unmatched nodes are removed; keyed removals are sometimes deferred to avoid disrupting keyed matching later.

## **4.7 Special element behavior (forms & selection)**

The module includes explicit handlers for:

* `INPUT`

  * Syncs `checked` and `disabled` as **boolean prop + attribute**
  * Preserves focused input value unless target forces a change (`data-rn-force-value`)
  * Removes `value` attribute if target does not include it

* `TEXTAREA`

  * Syncs `.value` and its child text node
  * Attempts to avoid pointless resets (caret-friendly)

* `SELECT`

  * For single-select only: sets `selectedIndex` based on the first `OPTION[selected]` in the target

* `OPTION`

  * Syncs `.selected`

Additionally:

* If `preserveFocus` is true (default), it snapshots the active element + selection for INPUT/TEXTAREA and restores it if the element still exists in `document.body`.

---

# **5. Core Concepts You Must Understand**

## **5.1 “From” vs “To” trees**

* **From tree**: the live DOM you are updating in place (mutated)
* **To tree**: the desired shape you want to reach (read-only reference)

Important: target nodes may be appended into the live DOM (e.g., when adding new children). The module will physically move those nodes into `fromEl`.

## **5.2 Keys: stable identity across renders**

Default key strategy (`getNodeKeyDefault(node)`):

1. `node.getAttribute("data-key")`
2. else `node.getAttribute("id")`
3. else `node.id`
4. else `null`

So by default, any element with either:

* `data-key="…"` or
* `id="…"`
  is treated as keyed.

### Why keys matter

Keys enable:

* **moves** (reorder without recreate)
* **reuse** (keep node instance, preserve listeners/state)

### Key rule of thumb

* Keys must be **stable**, **unique among siblings**, and ideally unique across the reconciled subtree.

> Warning
> Duplicated keys in a subtree will cause “last write wins” behavior in the keyed index (`fromLookup[key] = node`). Avoid duplicates.

## **5.3 Static islands: `data-rn-nomorph` by default**

The module can skip morphing subtrees when the *target* node is marked static:

* `staticAttr` default: `"data-rn-nomorph"`
* `shouldSkip(el, options)` returns true if:

  * `el.hasAttribute(staticAttr)`, or
  * `options.ignore(el)` returns true (if provided)

**Observed behavior in children reconciliation**:

* If a target child is static and there is no corresponding `from` node, it is appended as-is.
* If a corresponding `from` node exists, the algorithm advances without mutating it (best-effort “leave it alone”).

This is how you protect third-party DOM, client-only widgets, or manually-managed sections.

## **5.4 Lifecycle hooks are your resource management tool**

Even though the module is “no deps,” it provides many hooks to integrate cleanly:

* `onBeforeNodeAdded`, `onNodeAdded`
* `onBeforeNodeDiscarded`, `onNodeDiscarded`
* `onBeforeMorphEl`, `onAfterMorphEl`
* `onBeforeElUpdated`, `onElUpdated`
* `onBeforeElChildrenUpdated`
* `onNodeMoved`
* `onBeforeMatch`
* `onBeforeNodeReuse` (present in code even if not listed in the header comment)

Hooks are the right place to:

* detach observers
* unregister events
* cancel async work tied to nodes
* instrument performance

(Full hook reference and signatures are documented in later chapters.)

## **5.5 `childrenOnly`: patch children without touching the container**

If `childrenOnly: true`:

* Root-level attribute updates are skipped in the `morphEl()` path
* Child morphing still happens

This is useful when:

* the container element is owned by something else
* you only want to reconcile its content

---

# **6. What the Code Guarantees vs What It Assumes**

This section is about precision: what you can rely on, and where you must be careful.

## **6.1 Environment guarantees**

✅ Confirmed:

* Importing this module is *safe* in non-browser environments (it guards `document`).

* Calling `rawnodelivedom()` requires a browser DOM. If `document` is missing, it throws:

* `rawnodelivedom requires a browser DOM`

* `toElement requires a DOM` (when parsing strings)

## **6.2 Mutation guarantees**

✅ Confirmed:

* `fromNode` (or its replacement root) is mutated to match `toNode`.
* The function returns the final root node, which may be:

  * the original `fromNode`, or
  * a new node that replaced it.

✅ Confirmed:

* Attribute synchronization is deterministic:

  * target attrs are applied
  * missing attrs are removed

## **6.3 Parsing assumptions (`toElement`)**

✅ Confirmed:

* String parsing returns only the first resulting node.
* Whitespace-only strings produce an empty text node.

**Practical implication:** Always provide a single-root HTML string.

## **6.4 State preservation is “best effort”**

✅ Confirmed:

* Focus restoration only runs if:

  * `preserveFocus` is true, and
  * the original `activeElement` still exists in `document.body`

✅ Confirmed:

* Scroll preservation only runs if:

  * `preserveScroll` is true, and
  * the algorithm captured scroll positions pre-morph

> Note
> Focus/selection/scroll restoration is wrapped in `try/catch` blocks. Failures will be swallowed instead of throwing.

## **6.5 About the `morphAsync()` function you might notice**

🧪 Experimental / internal:

* The file contains a `morphAsync(from, to, opts = {})` implementation that references helpers not included in this module (`createMorphIterator`, `scheduleNext`, `emitOnSlice`, etc.).
* It is **not attached to the exported API** (`rawnodelivedom.morphAsync` does not exist in the provided code).

**Bottom line:** treat it as internal/unreleased code unless/until it’s exported.

---

# **7. Practical Integration Guidance**

Even without documenting other modules, there are stable “integration patterns” implied by this module’s design.

## **7.1 SSR / hydration-style usage**

* Morph a server-rendered container to match client-rendered markup.
* Use stable keys for lists.
* Use `data-rn-nomorph` for interactive islands that should not be touched.

## **7.2 Reactive update usage**

A common pattern is:

* whenever state changes, regenerate target markup (or a target node) and call `rawnodelivedom(container, target, opts)`.

> Tip
> If you are doing frequent updates, enable keyed nodes (`id` / `data-key`) wherever possible to maximize reuse and minimize DOM churn.

## **7.3 Third-party widget safety**

If a subtree is managed by a third-party library (maps, editors, charts):

* Mark the container in the target markup:

  ```html
  <div data-rn-nomorph id="chart-root"></div>
  ```
* This keeps morphing from rewriting it while still allowing the rest of the page to update.

---

# **8. Summary**

In this chapter you learned how to decide whether `rawnodelivedom` is the right tool, and how it works internally:

* It’s a **real DOM morphing** engine, not a Virtual DOM.
* It relies on **keyed lookup + node-type/tag matching** to maximize reuse.
* It includes careful handling for **form controls**, focus, and (optionally) scroll.
* It supports “islands” via a **static attribute** to avoid morphing sensitive subtrees.
* It may replace the root node (so always use the return value if root identity matters).

---

**Reply: “Begin Chapter 3” to continue.**
