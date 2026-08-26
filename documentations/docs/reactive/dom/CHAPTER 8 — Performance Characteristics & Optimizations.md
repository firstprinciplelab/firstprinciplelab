# **RawNode Reactive — `resources/assets/js/reactive/libs/dom.js` Documentation**

## **CHAPTER 8 — Performance Characteristics & Optimizations**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

`rawnodelivedom` is built for **high-performance, state-safe DOM reconciliation** using:

* keyed reuse + moves
* minimal attribute churn (optional class/style delta diffing)
* best-effort UX preservation (focus/value/scroll)

This chapter explains what is actually “hot” in the implementation, what is O(n) vs “feels slow,” and which usage patterns give you the biggest wins—without inventing any new APIs.

---

# **2. Performance Mental Model**

Think of `rawnodelivedom(from, to, opts)` as doing four big categories of work:

1. **Target preparation** (parse string → DOM node)
2. **Indexing** (build keyed lookup from the live DOM)
3. **Reconciliation** (attributes + children diffing + moves/adds/removes)
4. **Preservation** (optional scroll + focus restore)

A key point:

> `rawnodelivedom` is **synchronous**.
> Very large morphs can create long tasks and cause jank. The best “optimization” is to **morph less DOM** (small outlets, islands, keys).

---

# **3. Complexity & Cost Breakdown (Real Terms)**

## **3.1 Phase costs table**

Let:

* **N** = number of nodes in the **from** subtree
* **M** = number of nodes in the **to** subtree
* **A** = total attributes processed across elements
* **K** = number of keyed nodes (`data-key`/`id`) involved

| Phase                    | What happens                                                             |                Cost profile | Notes                                                                           |
| ------------------------ | ------------------------------------------------------------------------ | --------------------------: | ------------------------------------------------------------------------------- |
| Parse target (string)    | `toElement(html)` builds DOM for the first root node                     |     ~O(size of HTML string) | Parsing cost is dominated by browser HTML parser; only first root node is used. |
| Keyed index build        | Walks the **from** tree and builds `fromLookup[key] = node`              |                    **O(N)** | Runs every morph. Your `getNodeKey()` cost matters here.                        |
| Optional scroll snapshot | If `preserveScroll`, walks **from** subtree and records scroll positions |                    **O(N)** | Captures elements with non-zero scroll or `data-rn-preserve-scroll`.            |
| Attribute morphing       | For each morphed element, applies target attrs and removes missing       |                   ~**O(A)** | `diffClass` and `diffStyle` can change the constant factors.                    |
| Children reconciliation  | Walk target children + match/move/remove from children                   | ~**O(#siblings processed)** | Pointer-based scan; typically linear in total children processed.               |
| Deferred keyed cleanup   | Removes leftover keyed nodes recorded in `keyedRemove`                   |                    **O(K)** | Keyed discards can happen late; removal cost includes subtree discard walking.  |
| Focus/selection restore  | Refocus & restore selection if possible                                  |                        O(1) | Best-effort in try/catch.                                                       |

### What this means in practice

* **Keyed lookup** turns “find the right node” into **O(1)** per keyed target child.
* Most reconciliation is **linear-ish** in how much DOM you touch.
* Biggest slowdowns come from:

  * morphing huge trees synchronously
  * heavy custom `getNodeKey()` and heavy hooks
  * forcing lots of attribute/class/style churn

---

## **3.2 The real hot paths**

### Hot path #1: `morphChildren()`

This loop decides:

* reuse vs replace
* keyed move vs append
* remove mismatches

It’s where most DOM operations happen (`insertBefore`, `appendChild`, `removeChild`, `replaceChild`).

**Optimization lever:** stable keys + avoid unnecessary removals.

---

### Hot path #2: `morphAttrs()`

This is where attribute churn happens:

* add/update target attributes
* remove missing attributes

**Optimization lever:** don’t make your render output change attributes constantly (especially `class` and inline `style`).

---

### Hot path #3: “tree walking” phases

These are full-subtree traversals:

* `indexTree(fromNode)` (always)
* `walkScroll(fromNode)` (only when `preserveScroll`)
* `walkDiscarded(...)` (during removals)

**Optimization lever:** keep the morphed subtree small; use islands for heavy third-party DOM.

---

# **4. The Biggest Wins (Ordered by Impact)**

## **4.1 Use stable keys (`data-key`) for dynamic lists**

Keys are the difference between:

* **move existing nodes** (fast, preserves listeners/state)
  vs
* **remove + insert** (slower, loses identity)

### Recommended

```html
<ul id="list">
  <li data-key="42">Item 42</li>
  <li data-key="99">Item 99</li>
</ul>
```

### Why `data-key` beats `id`

The default key resolver prefers attributes (`data-key` then `id`) to avoid surprises with `.id` mutations on detached nodes.

> Best practice
> Use `data-key` for “list identity.” Reserve `id` for document-level anchoring.

---

## **4.2 Morph smaller “outlets,” not whole documents**

Because the morph is synchronous, the safest performance habit is:

* **morph only the part that actually changed**

### Good: morph a focused outlet

```js
morph(document.getElementById("outlet"), nextOutletHtml);
```

### Risky: morph a huge root (layout + header + app + footer)

```js
morph(document.body, hugeHtml); // avoid
```

---

## **4.3 Use islands for expensive subtrees**

Static islands (`data-rn-nomorph` by default) skip morphing a target subtree.

### Great for

* maps
* rich text editors
* embedded widgets (Stripe, YouTube, etc.)
* complex canvases/WebGL

```html
<div id="map-root" data-rn-nomorph></div>
```

**What you gain:** the reconciler avoids walking/mutating that subtree (and avoids running element morph hooks inside it).

> Warning
> Islands preserve ownership boundaries, but they also mean “this subtree will not be reconciled.” Use them where you truly own the subtree elsewhere.

---

## **4.4 Keep hooks cheap (hooks run on the hot path)**

Hooks are powerful, but they’re called during morphing and can quickly dominate cost if they:

* do deep DOM queries
* do layout reads (`getBoundingClientRect`) repeatedly
* log excessively
* allocate lots of objects

### Good hook style (O(1), gated)

```js
morph(outlet, html, {
  onNodeAdded(node) {
    if (node.nodeType !== 1) return;
    if (!node.hasAttribute("data-hydrate")) return;
    // hydrate this one node
  }
});
```

### Avoid

```js
morph(outlet, html, {
  onAfterMorphEl(fromEl) {
    // expensive: runs a LOT
    fromEl.querySelectorAll("*").forEach(...);
  }
});
```

---

# **5. Option-Level Performance Trade-offs**

## **5.1 `preserveScroll`: correctness vs traversal cost**

Enabling `preserveScroll: true` adds an extra full walk of the **from** subtree to snapshot scroll positions.

### Use it when

* you have scroll containers inside the morphed subtree and scroll continuity matters

### Avoid it when

* you are morphing large content and scroll continuity is not needed
* you can instead preserve only window scroll using your own history-state logic

> Tip
> If you need scroll preservation, add `data-rn-preserve-scroll` to important containers that might sit at `0` but should always be considered. It won’t reduce the walk, but it improves correctness for containers that otherwise wouldn’t be recorded.

---

## **5.2 `diffClass` (default `true`)**

When enabled, `class` is patched using `classList` delta operations when possible:

* add missing classes
* remove extra classes

### When it helps

* class strings are long and change often
* you want to minimize full-string rewrites

### When to consider disabling

* you suspect classList operations are slower for your specific workload
* you want simplest “setAttribute” behavior for debugging

```js
morph(outlet, html, { diffClass: false });
```

> Note
> This is a “benchmark decision.” The best setting can be workload-dependent.

---

## **5.3 `diffStyle` (default `false`)**

When enabled, inline styles are diffed property-by-property via parsing.

### Trade-off

* **Pros:** less full-style attribute churn, targeted property updates
* **Cons:** parsing (`split(";")`, map comparisons) can be more CPU

```js
morph(outlet, html, { diffStyle: true });
```

> Warning (code-truth)
> `diffStyle` lowercases parsed style property names.
> If you rely on unusual casing (especially for custom properties), normalize them to lowercase for predictable behavior.

---

## **5.4 `childrenOnly`: fewer root-level operations**

`childrenOnly: true` avoids attribute morphing at the current morph root and skips root reconciliation.

This can reduce work when:

* the root has many attributes and you don’t want to touch them
* you are treating the root as a stable shell

```js
morph(shell, html, { childrenOnly: true });
```

---

# **6. DOM Shape Choices That Affect Speed**

## **6.1 Avoid frequent root tag/type changes**

If the root element tag differs from the target root tag, the implementation may create a new root and move children.

That’s more expensive and can reduce hook coverage for cleanup.

**Best practice:** keep your morph root stable across states (same element tag), and morph inside it.

---

## **6.2 Prefer reordering over re-creating**

If your app “recreates” list nodes with new keys each time, the reconciler can’t reuse anything.

**Stable key rule:** keys represent identity, not position.

---

## **6.3 Beware extremely deep DOM (recursion depth)**

Some internal operations recurse:

* keyed index build (`indexTree`)
* scroll snapshot (`walkScroll`)
* discard walk (`walkDiscarded`)

In pathological cases (extremely deep nesting), recursion can risk call-stack limits.

> Practical note
> Typical application DOM depth is not extreme. This is mostly relevant for generated markup that nests thousands of levels (usually a bug).

---

# **7. Measuring & Profiling (No Magic, Just Discipline)**

## **7.1 Hook-based counters**

A simple way to learn what your morphs are doing:

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

function countOps() {
  const c = { moved: 0, added: 0, discarded: 0, morphed: 0 };
  return {
    c,
    opts: {
      onBeforeMorphEl() { c.morphed++; },
      onNodeMoved() { c.moved++; },
      onNodeAdded() { c.added++; },
      onNodeDiscarded() { c.discarded++; },
    }
  };
}

const { c, opts } = countOps();
morph(document.getElementById("outlet"), nextHtml, opts);
console.log(c);
```

This doesn’t give you timings, but it immediately tells you:

* are nodes being reused or constantly replaced?
* are you moving keyed nodes or re-inserting everything?
* are discards unexpectedly high?

---

## **7.2 Use `utils.isEqualNodeShallow` in tests/benchmarks**

`rawnodelivedom.utils.isEqualNodeShallow(a, b)` is exposed and can be used as a cheap “shape check” in tests/bench harnesses.

> Note
> This is a shallow check (node type + tag + attribute count). It does not validate exact attribute values or deep equality.

---

# **8. “Avoid This” List (Common Performance Foot-Guns)**

1. **Morphing giant roots** (entire body/layout) for small changes
   → morph an outlet instead.

2. **No keys on dynamic lists**
   → add `data-key` to preserve identity.

3. **Unstable keys** (random keys, index keys for mutable lists)
   → keys must represent stable identity.

4. **Heavy hooks on every node**
   → gate hooks by attribute or node type, avoid deep queries.

5. **Enabling `preserveScroll` everywhere**
   → use it when needed; otherwise it adds a full tree walk.

6. **Overusing `diffStyle: true` for large trees**
   → style parsing adds CPU; use it intentionally.

7. **Cancelling removals (`onBeforeNodeDiscarded: false`) without a plan**
   → leads to “ghost DOM” that doesn’t match target and can increase future work.

8. **Vetoing reuse (`onBeforeNodeReuse: false`) without cleanup**
   → replacement can bypass discard hooks for the replaced node; handle cleanup yourself.

---

# **9. Summary**

`rawnodelivedom` is fast when you use it the way it was designed:

* morph **small, stable outlets**
* use stable **keys** for identity (especially lists)
* protect expensive third-party DOM with **static islands**
* keep hooks lean and deterministic
* enable expensive options (`preserveScroll`, `diffStyle`) only when they pay for themselves

This gives you excellent real-world performance while keeping DOM state safe and predictable.

---

Reply: “Begin Chapter 9” to continue.
