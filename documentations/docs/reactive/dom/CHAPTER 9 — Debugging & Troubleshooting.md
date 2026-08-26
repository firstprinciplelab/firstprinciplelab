# **RawNode Reactive — `resources/assets/js/reactive/libs/dom.js` Documentation**

## **CHAPTER 9 — Debugging & Troubleshooting**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

When `rawnodelivedom()` “doesn’t do what you expected,” the root cause is almost always one of these:

* **The target wasn’t what you thought it was** (parsing rules, single-root behavior, target nodes being *moved* into the DOM).
* **The morph was intentionally short-circuited** (static islands, `ignore()`, or hook vetoes).
* **The reconciler couldn’t reuse nodes** (missing/unstable/duplicate keys, tag mismatch, namespace mismatch).
* **State safety features are doing their job** (focused inputs preserve live value, selection, scroll preservation best-effort).

This chapter gives you a production-grade debugging toolkit:

* A **Symptom → Cause → Fix** troubleshooting matrix
* Hook-based logging and “diff tracing” patterns
* How to validate keys, skip rules, and root behavior
* Common mistakes that look like library bugs but are code-accurate outcomes

---

# **2. First Principles: What You Can and Cannot Observe**

## **2.1 There are no emitted DOM events**

`dom.js` does **not** dispatch custom DOM events (no `dispatchEvent()` anywhere in the public path). The designed observability mechanism is:

* **options hooks** (`onNodeAdded`, `onNodeMoved`, `onNodeDiscarded`, etc.)
* **public helpers** (`rawnodelivedom.version`, `rawnodelivedom.utils`)

If you want logs/metrics, you must attach them via hooks.

---

## **2.2 Internal state (like `fromLookup`) is not exposed**

The keyed lookup table and removal queues are internal:

* `fromLookup` (key → live node)
* `keyedRemove` (keys queued for deferred cleanup)

You can’t read them directly from the public API.

**What you can do instead:**

* compute keys with `getNodeKeyDefault()` (or your own `getNodeKey`) and build your own debug index
* use hooks to observe adds/moves/discards as they happen

---

# **3. “Debug Preset” — Turn Morphs Into Visible Diagnostics**

Drop this into your app when debugging:

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

export function debugMorph(fromNode, to, label = "morph") {
  const stats = {
    morphed: 0,
    moved: 0,
    added: 0,
    discarded: 0,
    updated: 0,
    skippedReuse: 0,
    blockedAdd: 0,
    blockedDiscard: 0,
  };

  const root = morph(fromNode, to, {
    onBeforeMorphEl(fromEl, toEl) {
      stats.morphed++;
    },
    onElUpdated() {
      stats.updated++;
    },
    onNodeMoved(fromNode, toNode) {
      stats.moved++;
      console.log(`[${label}] moved`, fromNode, "to match", toNode);
    },
    onBeforeNodeAdded(node) {
      // Example: log only elements
      if (node && node.nodeType === 1) console.log(`[${label}] add?`, node.tagName, node);
    },
    onNodeAdded(node) {
      stats.added++;
    },
    onBeforeNodeDiscarded(node) {
      // If you ever return false, track it
      const res = true; // change if you add logic
      if (res === false) stats.blockedDiscard++;
      return res;
    },
    onNodeDiscarded(node) {
      stats.discarded++;
    },
    onBeforeNodeReuse(fromNode, toNode) {
      // If you decide to block reuse, record it
      // return false; // if you do this, remember cleanup implications (see §6.4)
      return true;
    },
  });

  console.log(`[${label}] stats`, { ...stats, version: morph.version });
  return root;
}
```

> Tip
> For very large morphs, logging every node is too slow. Gate logs by attribute:
>
> ```js
> if (node.nodeType === 1 && node.hasAttribute("data-debug")) { ... }
> ```

---

# **4. Troubleshooting Matrix (Symptom → Cause → Fix)**

Use this as your “first stop” checklist.

## **4.1 Rendering / update issues**

| Symptom                                           | Likely cause                                                                                                         | Fix                                                                            |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Only the first root node from HTML string appears | `toElement()` returns `childNodes[0]` only (single-root behavior)                                                    | Wrap your HTML in one root element (e.g. `<div>...</div>`).                    |
| Nothing changes after calling `morph()`           | The morph was short-circuited: `data-rn-nomorph` / `ignore()` / `onBeforeMorphEl` / `onBeforeMatch` returned `false` | Remove/adjust skip rules; add debug hooks to confirm which veto fired.         |
| Attributes (class/id/style/etc.) didn’t update    | `childrenOnly: true` (skips attrs at morph root) OR `onBeforeElUpdated` returned `false`                             | Set `childrenOnly: false` (default), or don’t veto `onBeforeElUpdated`.        |
| Children didn’t update but attributes did         | `onBeforeElChildrenUpdated` returned `false`                                                                         | Remove the veto; or use it intentionally as an “island-like” boundary.         |
| Target subtree is not being morphed               | Target element has `data-rn-nomorph` (default) or `ignore(el)` matched it                                            | Confirm the attribute exists on the **target markup** (not just the live DOM). |

---

## **4.2 Identity / reuse issues (keys, moves, replacements)**

| Symptom                                                        | Likely cause                                                                              | Fix                                                                                                                                            |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Event listeners “disappear” after morph                        | Nodes are being replaced instead of reused (no keys, tag mismatch, or forced replacement) | Use stable `data-key` (or stable `id`) for list items; keep tags consistent; avoid `onBeforeNodeReuse: () => false` unless you handle cleanup. |
| Items reorder but lose internal state                          | Reorder happened via remove+insert, not move+reuse                                        | Add stable keys (`data-key`) and keep them unique.                                                                                             |
| Some items vanish unpredictably                                | Duplicate keys (last one wins in keyed index)                                             | Ensure keys are unique within the subtree.                                                                                                     |
| A node you passed as a target “disappeared” from its old place | DOM nodes are *moved* when appended/replaced (`appendChild` / `replaceChild`)             | Pass a string target, or pass `target.cloneNode(true)` instead.                                                                                |

---

## **4.3 Forms / UX preservation issues**

| Symptom                                   | Likely cause                                                                               | Fix                                                                                                                                   |
| ----------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| Focus is lost                             | The active element was replaced (new node instance), or `preserveFocus: false`             | Keep nodes stable (keys, consistent tags), keep `preserveFocus: true` (default).                                                      |
| Input caret jumps / typing gets clobbered | Target value differs and morph applies it; or you’re forcing replacement                   | Keep `preserveActiveValue: true` (default). If you *must* overwrite focused input, include `data-rn-force-value` on the target input. |
| Checkbox / selected option looks wrong    | Special element handlers sync `checked/disabled/selectedIndex` and may override attributes | Ensure your target markup reflects the desired state (`checked`, `selected`, etc.).                                                   |
| `value` attribute disappears              | INPUT handler removes the `value` attribute if target doesn’t include it                   | If you need a persistent `value=""` attribute, include it in the target markup.                                                       |

---

## **4.4 Scroll preservation issues**

| Symptom                                         | Likely cause                                                                            | Fix                                                                                     |
| ----------------------------------------------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Scroll positions not preserved                  | `preserveScroll` is `false` (default), or the scroller was replaced                     | Enable `preserveScroll: true`. Ensure scroll containers are stable and not replaced.    |
| A scroll container at 0/0 doesn’t restore later | Scroll snapshot only records elements with non-zero scroll OR `data-rn-preserve-scroll` | Add `data-rn-preserve-scroll` to containers you always want tracked.                    |
| Scroll restore is inconsistent                  | Restore is best-effort, wrapped in try/catch                                            | Reduce replacement of scroll nodes; keep the subtree smaller; prefer stable containers. |

---

## **4.5 Hook behavior surprises**

| Symptom                                      | Likely cause                                                                                            | Fix                                                                                                                                     |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `onAfterMorphEl` didn’t run                  | Morph stopped early: skip island, `onBeforeMorphEl === false`, or `onBeforeMatch === false`             | Treat `onAfterMorphEl` as “post hook,” not a guaranteed `finally`. If you need a guaranteed tracer, instrument higher-level call sites. |
| Keyed removals happen “later” than expected  | Keyed nodes are often queued for deferred cleanup                                                       | Expect discard hooks for keyed nodes to fire near the end of the morph (after reconciliation).                                          |
| A replaced node didn’t trigger discard hooks | `onBeforeNodeReuse` veto triggers `replaceChild()` without emitting discard hooks for the replaced node | If you veto reuse, handle cleanup explicitly (see §6.4).                                                                                |

---

# **5. Debugging Workflow (Recommended Order)**

When something looks wrong, don’t guess—follow this order.

## **5.1 Confirm you’re morphing what you think you’re morphing**

### If you pass a string target

* Remember: only the **first root node** is used.

```js
console.log(morph.toElement("<div>A</div><div>B</div>").outerHTML);
// -> "<div>A</div>"  (B is ignored)
```

### If you pass a Node target

* Remember: the node may be *moved* into the live DOM.

```js
morph(from, target.cloneNode(true)); // safest
```

---

## **5.2 Confirm skip/island rules**

Skips are evaluated on the **target node**, not the live node.

If your live DOM has `data-rn-nomorph` but your target HTML does not, the subtree is **not** protected.

Quick check:

```js
const parsed = morph.toElement(nextHtml);
console.log(parsed.querySelector("[data-rn-nomorph]"));
```

---

## **5.3 Confirm keys are stable and unique**

A quick key audit helper:

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

function auditKeys(root, getKey = morph.utils.getNodeKeyDefault) {
  const seen = new Map();
  const dupes = [];

  const walk = (n) => {
    if (!n) return;
    if (n.nodeType === 1) {
      const k = getKey(n);
      if (k) {
        if (seen.has(k)) dupes.push([k, seen.get(k), n]);
        else seen.set(k, n);
      }
    }
    for (let c = n.firstChild; c; c = c.nextSibling) walk(c);
  };

  walk(root);
  return { totalKeys: seen.size, dupes };
}

// Example:
const outlet = document.getElementById("outlet");
const report = auditKeys(outlet);
console.log(report.totalKeys, report.dupes);
```

---

## **5.4 Use hook tracing to locate where divergence begins**

Enable only a few hooks at first:

* `onNodeAdded`
* `onNodeMoved`
* `onNodeDiscarded`
* `onBeforeMorphEl` (counter only)

Then zoom in.

---

# **6. “Sharp Edge” Troubleshooting Deep Dives**

These are code-accurate behaviors that often surprise teams.

## **6.1 “Static islands don’t work” (because they’re on the wrong side)**

✅ **Confirmed**: `data-rn-nomorph` and `ignore()` are evaluated on **target elements**.

**Fix:** ensure your server/target template includes the attribute.

```html
<!-- Must exist in the HTML you morph TO -->
<div id="map-root" data-rn-nomorph></div>
```

---

## **6.2 “I set `childrenOnly: true` and now my skip attribute doesn’t stop morphing”**

✅ **Confirmed**: the skip check at the morph root is gated by `!childrenOnly`.

So when you call `morph(root, to, { childrenOnly: true })`, the root skip check does not short-circuit.

**Fix options:**

* don’t make the skipped element be the morph root
* use `ignore(el)` or `onBeforeMorphEl` to enforce root skipping

---

## **6.3 “Why did my SVG node get replaced?”**

✅ **Confirmed**: tag-name matching is case-insensitive for HTML, but **case-sensitive** for SVG (it must match exactly in that namespace).

**Fix:**

* ensure your target SVG uses the correct casing/tag names
* avoid mixing HTML and SVG incorrectly at the same level

---

## **6.4 “I blocked reuse and now I have leaks”**

If `onBeforeNodeReuse(from, to) === false`, the algorithm replaces the live node with the target node (via `replaceChild`) and proceeds to treat the target as “added.”

**But:** discard hooks are not emitted for the replaced live node in that replacement path.

**Safe pattern when vetoing reuse:**

```js
morph(outlet, html, {
  onBeforeNodeReuse(fromNode, toNode) {
    // If you veto reuse, perform cleanup here for fromNode
    // because discard hooks may not fire for it.
    // cleanupFromNode(fromNode);

    return false; // force replace
  },
  onNodeAdded(node) {
    // re-hydrate / re-bind here
  }
});
```

> Warning
> Only veto reuse when you truly need replacement semantics, and treat it as a “manual cleanup required” path.

---

# **7. Test Harness Patterns (Confidence Without Guessing)**

## **7.1 “Morph and compare” smoke test**

This helps catch regressions in templates and keys.

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

function normalizeHtml(html) {
  return String(html).replace(/\s+/g, " ").trim();
}

export function morphSmokeTest(fromNode, toHtml) {
  const clone = fromNode.cloneNode(true);
  const root = morph(clone, toHtml);

  // Compare shapes as a fast check
  const toRoot = morph.toElement(toHtml);
  const shallowOk = morph.utils.isEqualNodeShallow(root, toRoot);

  // Compare outerHTML as a stronger (but still imperfect) check
  const htmlOk = normalizeHtml(root.outerHTML) === normalizeHtml(toRoot.outerHTML);

  return { shallowOk, htmlOk, root };
}
```

> Note
> `outerHTML` comparison can be sensitive to attribute ordering and browser serialization quirks. Use it as a smoke test, not a formal proof.

---

# **8. Summary**

When debugging `rawnodelivedom`, the winning habits are:

* Confirm what you’re actually morphing (string parsing, single-root, node movement).
* Instrument with hooks (they’re the official observability channel).
* Make keys stable and unique (this fixes half of “bugs”).
* Treat skip/islands as target-side ownership boundaries.
* Understand “sharp edges” (deferred keyed removals, replacement paths, `childrenOnly` semantics).

---

Reply: “Begin Chapter 10” to continue.
