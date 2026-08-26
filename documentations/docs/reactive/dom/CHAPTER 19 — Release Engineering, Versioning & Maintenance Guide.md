# **RawNode Reactive — `resources/assets/js/reactive/libs/dom.js` Documentation**

## **CHAPTER 19 — Release Engineering, Versioning & Maintenance Guide**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter explains how to maintain, ship, test, and upgrade `resources/assets/js/reactive/libs/dom.js` responsibly in production projects.

`rawnodelivedom` is a small module, but it sits at a sensitive point in the application stack:

```text
server/client markup
        |
        v
rawnodelivedom()
        |
        v
real browser DOM mutations
```

Because it directly mutates live DOM, changes to this file can affect:

* navigation
* hydration-like flows
* form behavior
* keyed list identity
* third-party widgets
* cleanup hooks
* accessibility attributes
* security posture

This chapter gives maintainers a clear release contract.

---

# **2. Current Version Surface**

✅ **Confirmed by source code**

The module exposes:

```js
rawnodelivedom.version = "2.0.0";
```

You can inspect it at runtime:

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

console.log(morph.version); // "2.0.0"
```

The version is attached to the function object itself, not exported as a separate named binding.

---

# **3. Public API Stability Contract**

The public surface of this module is:

```js
export default rawnodelivedom;
export { rawnodelivedom };
```

Plus properties attached to the exported function:

```js
rawnodelivedom.toElement
rawnodelivedom.createFragmentFromTemplate
rawnodelivedom.createFragmentFromRange
rawnodelivedom.createFragmentFromWrap
rawnodelivedom.version
rawnodelivedom.utils
```

And browser global bridge:

```js
window.rawnodelivedom
```

## **3.1 Stable public APIs**

| API                                                | Stability recommendation            |
| -------------------------------------------------- | ----------------------------------- |
| `rawnodelivedom(fromNode, toNodeOrHtml, options?)` | Treat as stable                     |
| `default` export                                   | Treat as stable                     |
| named `{ rawnodelivedom }` export                  | Treat as stable                     |
| `window.rawnodelivedom`                            | Treat as backward-compatible bridge |
| `rawnodelivedom.toElement(html)`                   | Treat as stable helper              |
| `rawnodelivedom.utils.getNodeKeyDefault`           | Treat as stable debug/test helper   |
| `rawnodelivedom.utils.isEqualNodeShallow`          | Treat as stable debug/test helper   |
| `rawnodelivedom.version`                           | Treat as stable introspection field |

---

# **4. Non-Public Implementation Areas**

The following should **not** be treated as stable API:

* `morphAttrs`
* `morphChildren`
* `morphEl`
* `indexTree`
* `walkDiscarded`
* `removeNode`
* `handleNodeAdded`
* `specialElHandlers`
* `matchChild`
* `moveChildren`
* `compareNodeNames`
* internal constants such as `ELEMENT_NODE`, `TEXT_NODE`, `DOCUMENT_FRAGMENT_NODE`

They are implementation details.

## **4.1 Internal async code**

The source includes a non-exported `morphAsync()` function, but it references missing symbols and is not attached to `rawnodelivedom`.

Do **not** depend on it in production:

```js
morph.morphAsync; // undefined in this module as provided
```

---

# **5. What Counts as a Breaking Change**

Because this module is a DOM reconciliation primitive, breaking changes are not limited to signature changes.

A change should be considered breaking if it alters any of the following:

## **5.1 Import/export behavior**

Breaking examples:

```js
// Removing either of these would be breaking:
export default rawnodelivedom;
export { rawnodelivedom };
```

Changing or removing the browser global bridge may also break legacy integrations:

```js
window.rawnodelivedom = rawnodelivedom;
```

---

## **5.2 Default option values**

These defaults are part of the module’s behavior contract:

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

Changing any of these should be treated as a breaking or at least highly visible release change.

Examples:

* Changing `preserveFocus` from `true` to `false` would affect form UX.
* Changing `staticAttr` would affect all static islands.
* Changing `diffClass` would affect class update behavior.

---

## **5.3 Default key behavior**

Current key behavior:

```text
data-key → id attribute → node.id → null
```

Changing this order is breaking because it changes identity resolution.

For example, if `id` were preferred over `data-key`, existing apps could suddenly reuse/move different nodes.

---

## **5.4 Hook timing and return semantics**

The following are behavior contracts:

* `onBeforeNodeAdded(node)` can return `false` to block insertion.
* `onBeforeNodeAdded(node)` can return a replacement `Node`.
* `onBeforeNodeDiscarded(node)` can return `false` to cancel removal.
* `onBeforeElUpdated(fromEl, toEl)` can return `false` to skip attributes.
* `onBeforeElChildrenUpdated(fromEl, toEl)` can return `false` to skip children.
* `onBeforeMorphEl(fromEl, toEl)` can return `false` to skip a subtree.
* `onBeforeMatch(fromEl, toEl)` can return `false` to skip a subtree.
* `onBeforeNodeReuse(fromNode, toNode)` can return `false` to force replacement.

Changing hook order or veto behavior can break framework integrations.

---

## **5.5 Form element behavior**

The special handlers for these elements are user-visible:

```js
OPTION
INPUT
TEXTAREA
SELECT
```

Breaking examples:

* Changing when focused input values are overwritten.
* Removing `data-rn-force-value`.
* Changing single-select `selectedIndex` handling.
* Changing whether `value` attributes are removed from inputs when target lacks `value`.

---

## **5.6 Static island behavior**

Static island behavior is part of the framework contract:

```html
data-rn-nomorph
```

Current behavior is target-side:

```js
shouldSkip(toEl, opt)
```

Changing skip evaluation from target-side to live-side would be a breaking change.

---

# **6. Recommended Versioning Policy**

The source exposes `"2.0.0"`, so projects can adopt SemVer-style expectations.

## **6.1 Patch release**

Use a patch bump for:

* bug fixes that preserve behavior
* performance improvements that do not change hook order
* safer internal handling that does not change public options
* improved compatibility that does not alter output semantics

Example:

```text
2.0.0 → 2.0.1
```

---

## **6.2 Minor release**

Use a minor bump for:

* adding new options with safe defaults
* adding new helper methods
* adding new hooks that do not alter existing hook timing
* exposing additional debug metadata
* expanding compatibility without changing old behavior

Example:

```text
2.0.0 → 2.1.0
```

---

## **6.3 Major release**

Use a major bump for:

* changing default options
* changing key resolution
* changing skip behavior
* changing hook order
* changing target parsing behavior
* removing global bridge
* changing import/export shape
* changing root replacement semantics
* changing form-control preservation semantics

Example:

```text
2.0.0 → 3.0.0
```

---

# **7. Release Checklist**

Before publishing a new version of `dom.js`, run through this checklist.

## **7.1 API checklist**

* [ ] Default export still exists.
* [ ] Named `rawnodelivedom` export still exists.
* [ ] `window.rawnodelivedom` still attaches in browser contexts.
* [ ] `rawnodelivedom.version` is updated.
* [ ] `rawnodelivedom.toElement` still exists.
* [ ] `rawnodelivedom.utils` still contains:

  * `toElement`
  * `isEqualNodeShallow`
  * `getNodeKeyDefault`

---

## **7.2 Behavior checklist**

* [ ] String targets still parse into one target node.
* [ ] Empty string still becomes an empty text node.
* [ ] `data-key` still takes precedence over `id`.
* [ ] `data-rn-nomorph` still skips target subtrees by default.
* [ ] `childrenOnly: true` still avoids root attribute reconciliation.
* [ ] Focus restoration still runs when `preserveFocus` is true.
* [ ] Scroll preservation still only runs when `preserveScroll` is true.
* [ ] `diffClass` default remains true.
* [ ] `diffStyle` default remains false.

---

## **7.3 Hook checklist**

Verify these with tests:

* [ ] `onBeforeNodeAdded` can block insertion.
* [ ] `onBeforeNodeAdded` can replace inserted node.
* [ ] `onNodeAdded` fires for inserted nodes.
* [ ] `onNodeMoved` fires for keyed moves.
* [ ] `onBeforeNodeDiscarded` can cancel removal.
* [ ] `onNodeDiscarded` fires for removed nodes.
* [ ] `onBeforeElUpdated` can block attribute updates.
* [ ] `onBeforeElChildrenUpdated` can block child morphing.
* [ ] `onBeforeMorphEl` can skip a subtree.
* [ ] `onBeforeMatch` can skip a subtree.
* [ ] `onBeforeNodeReuse` replacement behavior is tested if retained.

---

## **7.4 Security checklist**

* [ ] No change claims that HTML is sanitized.
* [ ] No new code path inserts untrusted HTML differently without documentation.
* [ ] Attribute synchronization behavior is reviewed.
* [ ] URL-bearing attributes are not implicitly trusted in documentation.
* [ ] Static islands are not described as security boundaries.

---

## **7.5 Performance checklist**

* [ ] Large keyed list reorder is benchmarked.
* [ ] Large unkeyed replacement is benchmarked.
* [ ] `preserveScroll: true` overhead is checked.
* [ ] `diffClass` behavior is checked.
* [ ] `diffStyle` behavior is checked.
* [ ] Hook-heavy morph scenarios are checked.

---

# **8. Suggested Conformance Suite Before Release**

Use the conformance harness from Chapter 15 and ensure it still validates:

* single-root parsing
* `childrenOnly`
* keyed reuse
* keyed moves
* static islands
* `ignore(el)`
* `diffClass`
* `diffStyle`
* `onBeforeNodeAdded`
* `onBeforeNodeDiscarded`
* `preserveScroll`

A minimal release gate could be:

```text
All Chapter 15 conformance tests pass in:
- Chromium
- Firefox
- Safari
```

> Note
> The module uses browser DOM APIs. Cross-browser testing matters more here than it would for a pure data utility.

---

# **9. Documentation Update Checklist**

Every release should update documentation when behavior changes.

## **9.1 Update these sections when options change**

* Chapter 4 — API Reference
* Chapter 5 — Configuration & Options Deep Dive
* Chapter 13 — Reference Appendix
* Chapter 14 — Cheat Sheet & Production Readiness Checklist

## **9.2 Update these sections when lifecycle behavior changes**

* Chapter 6 — Lifecycle Hooks Deep Dive
* Chapter 9 — Debugging & Troubleshooting
* Chapter 13 — Reference Appendix
* Chapter 15 — Conformance Tests

## **9.3 Update these sections when security behavior changes**

* Chapter 10 — Security & Safety Notes
* Chapter 16 — Known Limitations
* Chapter 19 — Release Engineering

---

# **10. Runtime Version Guard Pattern**

Applications can check the version at startup.

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

function assertMorphVersion(expectedMajor) {
  const version = morph.version || "0.0.0";
  const major = Number(version.split(".")[0]);

  if (major !== expectedMajor) {
    console.warn(
      `[rawnodelivedom] Expected major ${expectedMajor}, got ${version}. ` +
      `Review migration notes before continuing.`
    );
  }
}

assertMorphVersion(2);
```

This does not change behavior. It simply makes version mismatches visible.

---

# **11. Feature Detection Pattern**

Instead of assuming helpers exist, you can feature-detect them.

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

if (typeof morph.toElement !== "function") {
  throw new Error("Expected rawnodelivedom.toElement to exist");
}

if (!morph.utils || typeof morph.utils.getNodeKeyDefault !== "function") {
  throw new Error("Expected rawnodelivedom.utils.getNodeKeyDefault to exist");
}
```

This is useful in:

* mixed deployments
* CDN/cache-heavy setups
* plugin ecosystems
* test suites

---

# **12. Safe Upgrade Procedure**

Use this procedure when upgrading `dom.js` in a production app.

## **12.1 Step 1 — Check version**

```js
console.log("rawnodelivedom version:", morph.version);
```

## **12.2 Step 2 — Run conformance tests**

Run Chapter 15’s test page in your target browsers.

## **12.3 Step 3 — Test your highest-risk views**

Focus especially on:

* forms
* sortable lists
* keyed dashboards
* SPA navigation outlets
* SSR/hydration pages
* third-party widget islands

## **12.4 Step 4 — Enable temporary tracing**

```js
const stats = { added: 0, moved: 0, discarded: 0 };

morph(outlet, nextHtml, {
  onNodeAdded() {
    stats.added++;
  },
  onNodeMoved() {
    stats.moved++;
  },
  onNodeDiscarded() {
    stats.discarded++;
  },
});

console.log(stats);
```

Unexpectedly high `discarded` counts often indicate key or tag mismatch issues.

## **12.5 Step 5 — Verify UX manually**

Manually test:

* focused input typing during morph
* textarea editing during morph
* select/option state
* scroll containers
* browser back/forward navigation
* static islands

---

# **13. Maintainer Notes for Future Enhancements**

The current implementation is synchronous and compact. Future changes should preserve that clarity.

## **13.1 If adding async morphing**

Do not silently expose the current internal `morphAsync()` without resolving its missing dependencies.

A production-ready async API would need:

* complete iterator implementation
* documented scheduler modes
* cancellation behavior
* hook ordering guarantees
* scroll/focus preservation semantics
* tests for partially completed morphs
* error handling semantics

## **13.2 If adding sanitizer support**

Keep sanitization explicit.

Avoid implying that morphing is safe for untrusted HTML by default.

Potential safe direction:

```js
morph(from, to, {
  onBeforeNodeAdded(node) {
    // app-level policy
  }
});
```

But a true sanitizer should be documented separately, because sanitization is a security product, not a morphing side effect.

## **13.3 If changing key logic**

Treat key behavior as a major-version concern.

Even small key changes can alter:

* node reuse
* event listener preservation
* form stability
* hook counts
* move/discard behavior

---

# **14. Summary**

A healthy `rawnodelivedom` release process protects the behaviors developers rely on most:

* stable import/export shape
* stable defaults
* stable key resolution
* stable hook semantics
* predictable form preservation
* explicit non-sanitization stance
* synchronous real-DOM reconciliation

The module’s small API is a strength. Preserve that strength by treating behavior as part of the public contract—not just the function signature.

---

Reply: “Begin Chapter 20” to continue.
