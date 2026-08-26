# **RawNode Reactive — `resources/assets/js/reactive/libs/dom.js` Documentation**

## **CHAPTER 6 — Lifecycle Hooks Deep Dive (Ordering, Guarantees, Veto Rules)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

`rawnodelivedom` is intentionally “just one function,” but the **hook system** is what makes it production-grade.

This chapter explains:

* **Exactly when** each hook is called (real ordering from source code)
* Which hooks can **veto** or **rewrite** behavior (and what happens next)
* The difference between **element morph hooks** vs **node add/move/discard hooks**
* The **non-obvious edge cases**: missing hook calls, deferred removals, and “replace without discard”
* How to build reliable patterns on top of these guarantees

> Tip
> If you haven’t read them yet:
>
> * Chapter 4 defines the full hook API surface (signatures/options).
> * Chapter 5 explains the options and presets.
>   This chapter focuses on **execution order + hard behavioral truths**.

---

# **2. Hook Taxonomy**

`rawnodelivedom` has three broad hook families.

## **2.1 Element morph hooks (subtree-level)**

These fire when a compatible element is being morphed in place:

* `onBeforeMorphEl(fromEl, toEl)`
* `onBeforeMatch(fromEl, toEl)`
* `onBeforeElUpdated(fromEl, toEl)`
* `onElUpdated(fromEl)`
* `onBeforeElChildrenUpdated(fromEl, toEl)`
* `onAfterMorphEl(fromEl, toEl)`
* `onBeforeNodeReuse(fromEl, toEl)` *(present in code)*

These hooks are where you control:

* whether an element is allowed to morph
* whether its attributes are allowed to change
* whether its children are allowed to morph
* whether node reuse is allowed

---

## **2.2 Node-level structural hooks (diff-level)**

These fire when nodes are physically inserted/moved/removed:

* `onBeforeNodeAdded(node)` → can return `Node | false | void`
* `onNodeAdded(node)`
* `onNodeMoved(fromNode, toNode)`
* `onBeforeNodeDiscarded(node)` → veto removal
* `onNodeDiscarded(node)`

These hooks are where you implement:

* cleanup / unmount logic
* DOM ownership boundaries
* instrumentation
* “block removal” or “block insertion” policies

---

## **2.3 Skipping hooks (islands)**

These are not “hooks,” but they change whether hooks run:

* `staticAttr` (default `data-rn-nomorph`)
* `ignore(el)`

**Critical reality**: if a target subtree is “skipped,” many hooks never run for it.

(See §5.4 for the exact short-circuit behavior.)

---

# **3. The Morph Lifecycle Timeline (Big Picture)**

Here is the *actual* high-level flow in execution order:

```text
[0] normalize options + parse target (string -> Node)
[1] snapshot focus/selection (optional)
[2] snapshot scroll (optional)
[3] build keyed index from "from" tree (fromLookup)

[4] reconcile root type/tag (may swap root)

[5] morphEl(root, toRoot)
      ├─ element hooks (before/attrs/children/after)
      └─ morphChildren() loop
           ├─ node added/moved/discarded hooks
           └─ recursive morphEl() calls

[6] remove deferred keyed nodes (keyedRemove pass)
      └─ discard hooks may fire here (late)

[7] replace root in parent (if changed)
[8] restore scroll (optional)
[9] restore focus/selection (optional)

return root
```

> Note
> The hook system is entirely synchronous. The module contains an internal `morphAsync()` function in the file, but it is **not exported** and references missing internals; hooks described here apply to the exported synchronous morph.

---

# **4. Element Morph Hook Ordering (Exact Call Order)**

Whenever `morphEl(fromEl, toEl)` runs (i.e., the algorithm decided to reuse an element and morph it), this is the order:

## **4.1 Per-element call order**

```text
A) (skip check) shouldSkip(toEl)?  → return early (no hooks)
B) delete fromLookup[toKey]       (internal bookkeeping)

1) onBeforeMorphEl(fromEl, toEl)
   - if returns false → STOP (no further hooks)

2) onBeforeMatch(fromEl, toEl)
   - if returns false → STOP (no further hooks)

3) onBeforeElUpdated(fromEl, toEl)
   - if returns false → skip attribute morphing
   - else:
       morphAttrs(fromEl, toEl)
       onElUpdated(fromEl)

4) onBeforeElChildrenUpdated(fromEl, toEl)
   - if returns false:
       onAfterMorphEl(fromEl, toEl)
       STOP

5) Special-case: TEXTAREA
   - specialElHandlers.TEXTAREA(fromEl, toEl)
   - onAfterMorphEl(fromEl, toEl)
   STOP

6) morphChildren(fromEl, toEl)
   - (node-level hooks occur in this step)

7) Post-children special handlers
   - OPTION / INPUT / SELECT handlers (depending on nodeName)

8) onAfterMorphEl(fromEl, toEl)
```

---

## **4.2 Which early exits still call `onAfterMorphEl`?**

✅ **Confirmed by code paths:**

| Early exit cause                                           | `onAfterMorphEl` called? | Why                                                      |
| ---------------------------------------------------------- | :----------------------: | -------------------------------------------------------- |
| `shouldSkip(toEl)` is true (static/ignored target subtree) |           ❌ No           | Returns before hook dispatch.                            |
| `onBeforeMorphEl(...) === false`                           |           ❌ No           | Immediate return.                                        |
| `onBeforeMatch(...) === false`                             |           ❌ No           | Immediate return.                                        |
| `onBeforeElChildrenUpdated(...) === false`                 |           ✅ Yes          | Code explicitly calls `onAfterMorphEl` before returning. |
| `TEXTAREA` special-case return                             |           ✅ Yes          | Code explicitly calls `onAfterMorphEl` before returning. |

> Tip
> If you rely on `onAfterMorphEl` as a “finally” hook, be aware: it is **not guaranteed** to run in several important stop paths (skip + onBeforeMorphEl + onBeforeMatch).

---

# **5. Node Diff Hook Ordering (Adds, Moves, Removals)**

Node-level hooks happen inside `morphChildren(fromEl, toEl)`.

This is where **most of the structural work** occurs.

## **5.1 Key concept: the loop walks the target (`to`) and tries to find a compatible node in the live DOM (`from`)**

At a high level:

* For each `curTo` child:

  * try to match an existing `curFrom`
  * if not compatible, remove `curFrom` until something matches
  * if no `curFrom` remains, append the target node (or move keyed node in)

---

## **5.2 `onBeforeNodeAdded` → insertion gate (and transform)**

Whenever the algorithm is about to insert a new node into the live DOM, it does:

```js
const res = onBeforeNodeAdded(curTo);
if (res !== false) {
  if (res) curTo = res; // transform
  fromEl.appendChild(curTo);
  handleNodeAdded(curTo);
}
```

So ordering is:

```text
onBeforeNodeAdded(node)
  ├─ return false → do not insert
  ├─ return Node  → insert that Node instead
  └─ return void  → insert original target node

append/replace happens

handleNodeAdded(insertedNode)
  ├─ onNodeAdded(insertedNode)
  └─ recursively for descendants
```

### Non-obvious behavior: “keyed adoption” during `handleNodeAdded()`

✅ **Confirmed**: After a node is inserted, `handleNodeAdded()` walks its subtree. If a newly inserted descendant has a key and there is an existing keyed node in `fromLookup` with the same key and compatible tag, it does:

* replace the inserted keyed node with the existing keyed node
* then morph the existing keyed node to match the inserted node

**Important consequences:**

* This move does **not** call `onNodeMoved`.
* The original inserted keyed child does **not** receive `onNodeAdded`.
* The moved existing keyed node also does **not** receive `onNodeAdded`.

> Warning
> If you need to detect “a keyed node got relocated into an inserted subtree,” `onNodeMoved` is not sufficient. You’ll need to instrument via key strategy + `onAfterMorphEl` or external observation.

---

## **5.3 `onNodeMoved` → keyed moves during reconciliation

`onNodeMoved(fromNode, toNode)` is emitted when:

* a keyed live node is inserted before a different live node to match target ordering, or
* a keyed live node is appended at the end to satisfy a target node

Ordering in those cases:

```text
DOM move occurs (insertBefore / appendChild)
onNodeMoved(movedLiveNode, targetNode)
morphEl(movedLiveNode, targetNode)
```

> Note
> The second argument is the **target node it matched**, not a “destination container.” Use it to read key/tag/attributes that motivated the move.

---

## **5.4 Discard hooks: immediate vs deferred removals**

This is the biggest “hook correctness” detail.

### Immediate removals (unkeyed nodes)

If an unmatched **unkeyed** `curFrom` node is removed, the code calls:

```text
onBeforeNodeDiscarded(node)
  ├─ if false → do not remove (node remains)
removeChild(node)
onNodeDiscarded(node)
walkDiscarded(node, skipKeyed=true)
  └─ onNodeDiscarded(descendants) for unkeyed descendants
```

### Deferred removals (keyed nodes)

If an unmatched `curFrom` node **has a key**, the algorithm often does **not remove it immediately**. Instead it queues its key:

* `keyedRemove.push(key)`

At the end of the morph, it performs a cleanup pass:

```text
for each key in keyedRemove:
  doomed = fromLookup[key]
  if doomed:
    removeNode(doomed, doomed.parentNode, skipKeyed=false)
```

Which results in:

```text
onBeforeNodeDiscarded(doomed)
removeChild(doomed)
onNodeDiscarded(doomed)
walkDiscarded(doomed, skipKeyed=false)
  └─ onNodeDiscarded(descendants) (including keyed descendants)
```

✅ **Practical implication**: **keyed node discards may happen late** — after most of the morphing is done.

> Tip
> If you’re doing cleanup (tearing down observers, cancelling fetches, detaching widgets), do it in `onNodeDiscarded`. Expect it to run **later** for keyed nodes than for unkeyed nodes.

---

# **6. Veto Hooks: What You Can Stop (and What Breaks When You Do)**

Hooks give you control. They also let you create DOM states that no longer match the target.

This section is intentionally blunt: it tells you the cost of each veto.

## **6.1 `onBeforeMorphEl(fromEl, toEl) === false`**

Stops morphing that subtree *entirely*.

* No attrs update
* No child reconciliation
* No `onAfterMorphEl`

Use when:

* you own a subtree manually and want to permanently exclude it
* you are implementing “hard islands” beyond `data-rn-nomorph`

Risk:

* live subtree may drift permanently from target markup

---

## **6.2 `onBeforeMatch(fromEl, toEl) === false`**

This is a “quick reject” stop that occurs **after** `onBeforeMorphEl`.

Same consequences as `onBeforeMorphEl === false`:

* no more work
* no `onAfterMorphEl`

Use when:

* you want a very cheap “bail out” check (e.g., if a subtree is too big or too hot)
* you want conditional skipping without using `ignore()` / static attributes

---

## **6.3 `onBeforeElUpdated(fromEl, toEl) === false`**

Skips attribute reconciliation **but continues child morphing** (unless later vetoed).

Use when:

* attributes are controlled elsewhere (CSS frameworks, animation states, external systems)
* you only trust child content updates

Risk:

* DOM may differ in ARIA, dataset, id/class/style, etc.

---

## **6.4 `onBeforeElChildrenUpdated(fromEl, toEl) === false`**

Skips morphing children for that element.

✅ **Confirmed**: `onAfterMorphEl` still runs in this stop path.

Use when:

* you want attrs to update but children to remain stable (rare, but sometimes useful)

Risk:

* subtree structure won’t match the target

---

## **6.5 `onBeforeNodeReuse(fromNode, toNode) === false`**

This one has a sharp edge.

✅ **Confirmed**: returning `false` forces **replacement** of the live node with the target node via:

* `fromEl.replaceChild(curTo, curFrom)`
* then `handleNodeAdded(curTo)` runs

### The gotcha: replacement does **not** emit discard hooks for the replaced node

When replacing this way, the code does *not* call:

* `onBeforeNodeDiscarded(curFrom)`
* `onNodeDiscarded(curFrom)`

So if you were relying on discard hooks to clean up resources attached to `curFrom`, you must handle cleanup yourself (inside `onBeforeNodeReuse`, or by other means).

Use when:

* you want to prevent reuse for correctness reasons (e.g., specific components should always reinitialize)

Risk:

* potential leaks if the replaced node held external resources and you don’t manually clean them up

> Warning
> If you need deterministic cleanup, prefer letting reuse happen and using `onBeforeElUpdated`/`onBeforeElChildrenUpdated` to constrain updates — or implement cleanup explicitly when vetoing reuse.

---

## **6.6 `onBeforeNodeAdded(node) === false`**

Prevents insertion of a target node.

Use when:

* you’re implementing a policy layer (e.g., “don’t allow scripts/iframes/widgets”)
* you want to keep certain regions empty even if the target includes content

Risk:

* the live DOM will not match the target
* later sibling matching may behave differently because the target node wasn’t inserted

---

## **6.7 `onBeforeNodeDiscarded(node) === false`**

Cancels a removal.

✅ **Confirmed**: if you cancel removal, the algorithm still advances its internal pointer, leaving the node in place. It will not be “re-visited” later in that pass.

Use when:

* you have DOM nodes that must never be removed (e.g., long-lived mounts)
* you’re implementing a “pin this node” policy

Risk:

* extra nodes remain (“ghost nodes”)
* the DOM diverges from target markup

---

# **7. Skipping and Hooks: `staticAttr` / `ignore(el)` Short-Circuit Rules**

Skipping (`data-rn-nomorph` by default or `ignore(el)`) is implemented as an early return:

* `morphEl()` checks `shouldSkip(toEl)` **before calling hooks**
* `morphChildren()` checks `shouldSkip(curTo)` and may avoid matching logic

✅ **Confirmed consequences:**

* If a target element is skipped at the element-morph level:

  * **none** of `onBeforeMorphEl`, `onBeforeMatch`, `onBeforeElUpdated`, `onAfterMorphEl`, etc. run for that subtree.

* In child reconciliation, if a target child is skipped:

  * If there is no corresponding `curFrom`, it may be appended (so `onBeforeNodeAdded` / `onNodeAdded` can run)
  * If a `curFrom` exists, it advances without mutation and **does not emit hooks** for that skip event

> Tip
> If you need “skip subtree” behavior *but still want hooks*, use `onBeforeMorphEl` / `onBeforeMatch` instead of `data-rn-nomorph`.

---

# **8. Root Replacement: Hook Coverage Limitations**

Root reconciliation happens before the normal `morphEl()` flow.

✅ **Confirmed**: when the root element tag differs from the target root tag (and `childrenOnly` is false), the code:

* calls `onNodeDiscarded(oldRoot)` *(without calling `onBeforeNodeDiscarded`)*
* creates a new root element
* moves children over

✅ **Also confirmed**: when the root is replaced with a text/comment node, the code calls:

* `onNodeDiscarded(fromNode)` *(again without `onBeforeNodeDiscarded` and without walking descendants)*

### What this means in practice

* `onBeforeNodeDiscarded` is **not guaranteed** to run for root replacement cases.
* `onNodeDiscarded` is **not guaranteed** to run for descendants in root replacement cases.

> Best practice
> In most real applications, you should treat the **morphed container** as stable (same tag) and morph inside it. Avoid morphing scenarios where your root flips between element and text/comment, or where root tag differs, unless you truly want replacement behavior.

---

# **9. Building a Reliable Hook Tracer (Debug Pattern)**

A solid way to understand behavior in your app is to add a lightweight tracer.

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

function traceHooks(label = "morph") {
  const counts = {
    moved: 0,
    added: 0,
    discarded: 0,
    morphed: 0,
    updated: 0,
  };

  const opts = {
    onBeforeMorphEl(fromEl, toEl) {
      counts.morphed++;
    },
    onElUpdated(fromEl) {
      counts.updated++;
    },
    onNodeMoved(fromNode, toNode) {
      counts.moved++;
      // console.log(`[${label}] moved`, fromNode, "=>", toNode);
    },
    onNodeAdded(node) {
      counts.added++;
    },
    onNodeDiscarded(node) {
      counts.discarded++;
    },
    onAfterMorphEl() {
      // Called a lot; keep it cheap.
    },
  };

  return { opts, counts };
}

const { opts, counts } = traceHooks("app");

morph(document.getElementById("app"), nextHtml, opts);
console.log(counts);
```

> Tip
> Avoid heavy logging inside hooks on large trees. Logging can become the dominant cost.

---

# **10. Performance Notes for Hooks**

Hooks are executed on the hot path. To keep morphs fast:

* Keep hooks **O(1)** where possible (no deep queries inside per-node hooks)
* Avoid layout-triggering operations inside hooks (e.g., reading geometry repeatedly)
* Prefer **selector precompilation** (like `el.matches()` checks) over repeated `querySelectorAll`
* If you must do heavy work, gate it:

  * only run it when `node.nodeType === 1`
  * only run it when a specific attribute exists (`data-debug`, `data-widget`, etc.)

---

# **11. Security & Safety Notes (Hook-Relevant)**

Hooks can be used as enforcement points — but only if you understand what you are intercepting.

* `onBeforeNodeAdded(node)` is the primary place to **block insertion** of dangerous nodes (iframes, scripts, etc.).
* However, by the time this hook runs, the HTML string has already been parsed into DOM nodes (if you used string input).

  * If you need real XSS safety, the safest approach is to sanitize **before parsing**, not after.

> Warning
> `rawnodelivedom` does not sanitize HTML. Hooks can help enforce policies, but they are not a substitute for sanitizing untrusted HTML.

---

# **12. Summary**

You now have the real, source-accurate lifecycle model for `rawnodelivedom` hooks:

* Element morph hooks have a strict call order and **not all stop paths call `onAfterMorphEl`**
* Node-level hooks govern adds/moves/discards, with **deferred keyed removals**
* `onBeforeNodeReuse` can force replacements, but **may bypass discard hooks**
* Skip/island behavior (`data-rn-nomorph` / `ignore`) short-circuits most hook dispatch
* Root replacement paths have **limited hook coverage**

This should give you the confidence to build reliable cleanup, instrumentation, and policy layers on top of morphing.

---

Reply: “Begin Chapter 7” to continue.
