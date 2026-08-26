# **RawNode Reactive — `resources/assets/js/reactive/libs/dom.js` Documentation**

## **CHAPTER 14 — Consolidated Cheat Sheet & Production Readiness Checklist**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Why This Chapter Exists**

After you’ve read the full documentation, you want one place you can return to when you’re:

* wiring a morph into a router/outlet
* tuning keys and islands
* deciding which options are “safe defaults” for your app
* diagnosing a bug in minutes, not hours

This chapter is a **single-page operational reference**: presets, checklists, and high-signal reminders—grounded strictly in what `dom.js` implements.

---

# **2. Full Table of Contents (Chapters 1 → 13)**

Use this as the navigation spine for the whole doc set:

* **CHAPTER 1 — Introduction & Core Philosophy**
* **CHAPTER 2 — When to Use It vs Not Use It**
* **CHAPTER 3 — Mental Model (How It Works Internally)**
* **CHAPTER 4 — Quick Start (Minimal Example)**
* **CHAPTER 5 — API Reference (Exhaustive)**
* **CHAPTER 6 — Configuration & Options Deep Dive**
* **CHAPTER 7 — Recipes (Real-World Patterns)**
* **CHAPTER 8 — Performance Characteristics & Optimizations**
* **CHAPTER 9 — Debugging & Troubleshooting**
* **CHAPTER 10 — Security & Safety Notes**
* **CHAPTER 11 — Compatibility**
* **CHAPTER 12 — FAQ**
* **CHAPTER 13 — Reference Appendix**

---

# **3. Copy/Paste Cheat Sheet**

## **3.1 The one-line import**

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";
```

If you need a named import too:

```js
import morph, { rawnodelivedom } from "/resources/assets/js/reactive/libs/dom.js";
// morph === rawnodelivedom
```

---

## **3.2 The minimal morph call**

```js
morph(document.getElementById("outlet"), "<div id='outlet'>Hello</div>");
```

> Note
> If you pass a string, only the **first root node** is used. Wrap multi-root HTML in one container.

---

## **3.3 Static island (no-morph) marker**

Default attribute name is:

```html
data-rn-nomorph
```

Example:

```html
<div id="editor" data-rn-nomorph></div>
```

---

## **3.4 Keys for lists**

Prefer `data-key`:

```html
<li data-key="todo:42">Buy milk</li>
```

Default key selection is:

1. `data-key`
2. `id` attribute
3. fallback `node.id`

---

# **4. Recommended Presets**

These are **userland option presets** (not new APIs). Each preset only uses real options/hooks implemented in `dom.js`.

## **4.1 Preset: “Balanced Default” (recommended starting point)**

This matches the module’s defaults and is a good baseline for most apps:

```js
const balanced = {
  childrenOnly: false,
  staticAttr: "data-rn-nomorph",
  preserveFocus: true,
  preserveActiveValue: true,
  preserveScroll: false,
  diffClass: true,
  diffStyle: false,
  // getNodeKey defaults to data-key/id
};
```

Use:

```js
morph(outlet, nextHtml, balanced);
```

---

## **4.2 Preset: “Form-Safe UI” (inputs are sacred)**

Use when your outlet contains active inputs and you want the most predictable UX:

```js
const formSafe = {
  preserveFocus: true,
  preserveActiveValue: true,
  diffClass: true,
  diffStyle: false,
};
```

> Tip
> If you must override a focused `<input>` value from the target markup, use `data-rn-force-value` on the target `<input>`.

---

## **4.3 Preset: “List-Heavy / Reorder-Friendly”**

Use when you render large keyed lists and want max reuse + predictable moves:

```js
const listHeavy = {
  getNodeKey(node) {
    // Prefer explicit keys for list identity
    return (node?.getAttribute?.("data-key")) || null;
  },
  diffClass: true,
  diffStyle: false,
  preserveScroll: false,
};
```

**What this does:**

* forces you to use `data-key` explicitly (prevents accidental reuse via `id`)
* improves long-term stability in list-heavy UIs

---

## **4.4 Preset: “Strict Islands” (protect expensive subtrees)**

Use when you have third-party DOM (editors, maps, embedded widgets) you do not want reconciled:

```js
const strictIslands = {
  staticAttr: "data-rn-nomorph",
  ignore(el) {
    // Example: skip anything explicitly marked or in a known widget zone
    return el.hasAttribute("data-rn-nomorph") || el.closest?.("[data-rn-widget]") != null;
  },
};
```

> Warning
> Skip/islands are ownership boundaries, not security sandboxes. They reduce morph work; they don’t sanitize.

---

## **4.5 Preset: “Scroll Preservation”**

Use when you have scrollable containers inside the morphed subtree:

```js
const preserveScroll = {
  preserveScroll: true,
};
```

And mark critical containers if needed:

```html
<div class="results" data-rn-preserve-scroll></div>
```

---

## **4.6 Preset: “Strict Attribute Policy” (basic hardening)**

This is a **defensive pattern** when you control markup but still want to guard against accidental inline handlers:

```js
const strictAttrs = {
  onBeforeElUpdated(fromEl, toEl) {
    // Strip inline event handler attributes (onclick, onerror, ...)
    for (const a of Array.from(toEl.attributes || [])) {
      if (/^on/i.test(a.name)) toEl.removeAttribute(a.name);
    }
  },
};
```

> Warning
> This does not make untrusted HTML “safe.” It only reduces a common class of accidental hazards.

---

# **5. The “First 60 Seconds” Debug Checklist**

When a morph “does nothing” or “does the wrong thing,” follow this exact order:

## **5.1 Confirm target shape**

If you pass a string, make sure it has **one root**:

```js
const node = morph.toElement(nextHtml);
console.log(node && node.nodeName, node);
```

If you expected multiple siblings, you must wrap them:

```html
<div id="outlet">
  <!-- siblings here -->
</div>
```

---

## **5.2 Confirm you’re not skipping your own subtree**

Check whether your **target markup** contains:

* `data-rn-nomorph` (default staticAttr)
* an `ignore(el)` predicate that returns `true`

Remember: skip checks are evaluated on the **target** nodes.

---

## **5.3 Confirm keys are stable and unique**

If list state is “jumping,” it’s almost always keys:

* missing keys
* duplicate keys
* unstable keys

Quick audit approach:

* ensure each repeated item has exactly one stable `data-key`
* never use array index as key if items can reorder

---

## **5.4 Add minimal tracing hooks**

Start with these (cheap, high-signal):

```js
morph(outlet, nextHtml, {
  onNodeMoved(n) { console.log("moved", n); },
  onNodeAdded(n) { /* count or log selectively */ },
  onNodeDiscarded(n) { /* count or log selectively */ },
});
```

---

# **6. Production Readiness Checklist**

Use this before shipping a large feature that relies on morphing.

## **6.1 Correctness**

* [ ] Your morph root is a stable container (same element type across renders).
* [ ] Dynamic list items have stable, unique `data-key` values.
* [ ] You are not accidentally passing live target Nodes that get moved (use strings or clones).

## **6.2 UX stability**

* [ ] If the outlet contains forms, you have tested focused-input behavior with `preserveFocus` / `preserveActiveValue`.
* [ ] If scroll continuity matters, `preserveScroll` is enabled and containers are stable.

## **6.3 Performance**

* [ ] You morph only an outlet (not `document.body`) unless absolutely necessary.
* [ ] Expensive third-party DOM is behind `data-rn-nomorph` islands.
* [ ] Hook logic is gated and cheap (no deep queries per node, no excessive logging).

## **6.4 Safety**

* [ ] You do not morph untrusted HTML without a sanitization layer.
* [ ] You have a clear policy for `href/src/action/style` if any input can be user-influenced.
* [ ] You understand that keys can move existing DOM nodes into new positions.

---

# **7. Quick “Do / Don’t” Summary**

### ✅ Do

* morph small, stable outlets
* use `data-key` for identity
* use islands for expensive/foreign subtrees
* instrument with hooks when debugging
* treat HTML strings as trusted or sanitized upstream

### ❌ Don’t

* pass multi-root HTML strings without wrapping
* morph huge roots for small updates
* rely on `id` for list identity unless it’s truly stable
* veto reuse (`onBeforeNodeReuse`) without planning cleanup
* assume the module sanitizes HTML (it doesn’t)

---

# **8. Summary**

You now have a **production field guide** for `rawnodelivedom`:

* the minimal call forms
* option presets that map to real behavior
* rapid debugging steps
* a deployment-ready checklist

This chapter is intentionally practical: it’s what you keep open while you’re building.

---

Reply: “Begin Chapter 15” to continue.
