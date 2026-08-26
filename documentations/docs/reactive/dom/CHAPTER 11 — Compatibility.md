# **RawNode Reactive — `resources/assets/js/reactive/libs/dom.js` Documentation**

## **CHAPTER 11 — Compatibility**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This module (`dom.js`) exports **`rawnodelivedom`**, a synchronous DOM morphing engine that **mutates real DOM nodes** in place.

Compatibility is not just “does it run?” — it also includes:

* what environments can **execute** morphs safely
* what browser APIs are assumed
* what happens in SSR / Node contexts
* what breaks (or degrades) in iframes, Shadow DOM, or strict security environments

This chapter is grounded strictly in what `dom.js` actually does: it caches the global `document` at module evaluation time, parses HTML using DOM APIs, and throws if no DOM is present.

---

# **2. Runtime Environments**

## **2.1 Browser DOM (primary supported environment)**

✅ **Confirmed**

`rawnodelivedom()` explicitly requires a real DOM:

* If `document` is not available, calling `rawnodelivedom()` throws:

  * `Error("rawnodelivedom requires a browser DOM")`

The helper `toElement()` also throws without a DOM:

* `Error("toElement requires a DOM")`

### Practical meaning

* This is a **browser-first** module.
* It is suitable for SPAs, SDSPAs, and SSR → client patching (hydration-like flows) **on the client**.

---

## **2.2 SSR (Server-Side Rendering)**

✅ **Confirmed**

* Importing the module in an SSR build is generally safe because it uses guards like `typeof document === "undefined"`.
* **Executing** `rawnodelivedom()` or `rawnodelivedom.toElement()` in SSR will throw, because `HAS_DOC` is false.

### SSR-safe usage pattern (do not call on the server)

```js
// ssr-safe: only run in the browser
let morph = null;

export async function ensureMorph() {
  if (typeof window === "undefined") return null;
  if (morph) return morph;

  const mod = await import("/resources/assets/js/reactive/libs/dom.js");
  morph = mod.default;
  return morph;
}
```

> Note
> Because `doc` and `HAS_DOC` are computed at module evaluation, if you’re using a DOM shim in Node, you must ensure the shim’s `globalThis.document` exists **before importing** `dom.js`.

---

## **2.3 Node.js + DOM shims (JSDOM, happy-dom, etc.)**

🧪 **Experimental / optional**

The code’s stance is “browser DOM required,” but it will work in a Node process **only if**:

* a global `document` exists **before** the module is imported, and
* that `document` provides enough DOM APIs used by the module (`createElement`, `body`, `createRange` optional, etc.)

### Why this is experimental

* The module uses DOM behavior that can vary across shims (HTML parsing, selection APIs, focus behavior).
* Focus/selection restoration reads from the global `document`, which may be incomplete in shims.

---

# **3. JavaScript Language Requirements**

✅ **Confirmed by syntax usage**

This file uses modern JavaScript features, including:

* `const` / `let`
* arrow functions
* default parameters (`opts = {}`)
* `Promise`
* `Map`
* `Object.assign`
* **optional catch binding** (`catch {}`) → requires modern JS engines

### Implication

* This is **not IE11-compatible** without transpilation/polyfills.
* Target “modern browsers” (evergreen Chromium, Firefox, Safari) or transpile if needed.

---

# **4. DOM API Requirements**

## **4.1 Required: “baseline DOM”**

✅ **Confirmed**

To run `rawnodelivedom()`, the environment must support at least:

* `document`
* `document.createElement`
* `document.body`
* `Node` / `Element` primitives (nodeType, nodeName, namespaceURI, attributes)
* `appendChild`, `insertBefore`, `removeChild`, `replaceChild`
* `getAttribute`, `setAttribute`, `removeAttribute`
* `getAttributeNS`, `setAttributeNS`, `removeAttributeNS`
* `classList` (used when `diffClass` is enabled, default `true`)
* `style.setProperty` / `style.removeProperty` (used when `diffStyle: true`)
* `Element#hasAttribute`, `hasAttributeNS`
* `document.activeElement`, `Element#focus` (for focus preservation; best-effort)

If some features are missing (e.g., focus options), the module often wraps operations in `try/catch` and degrades gracefully — but the baseline DOM must exist.

---

## **4.2 HTML parsing strategies**

✅ **Confirmed**

When you pass a **string** target, the module parses it into a node using:

1. **`<template>` parsing**, if supported (`"content" in document.createElement("template")`)
2. **Range contextual fragment parsing**, if supported (`document.createRange().createContextualFragment`)
3. **`<body>.innerHTML` fallback** otherwise

### Consequences

* Very broad browser support *for parsing*, because it has fallbacks.
* The result is always **only the first top-level node** (`childNodes[0]`).

> Warning
> Multi-root HTML strings will be truncated to the first root node. Wrap in a single root element.

---

# **5. Namespace & SVG Compatibility**

✅ **Confirmed**

The morph algorithm is namespace-aware:

* Element name comparison:

  * **HTML is case-insensitive** (fast case folding)
  * **SVG is case-sensitive** and must match exactly
* Attribute sync supports namespaces:

  * `getAttributeNS` / `setAttributeNS` paths are used when namespace URIs exist
* Root replacement (when tags differ) creates elements with `createElementNS` if needed

### Practical guidance

* If you morph SVG subtrees, ensure the target markup uses correct SVG tag casing.
* Avoid switching between SVG and HTML elements with the same apparent tag name — namespaces matter.

---

# **6. Cross-Document Nodes (iframes, `ownerDocument` mismatches)**

⚠️ **Needs verification in your environment (code makes assumptions)**

✅ **Confirmed behavior in code:**

* The module captures `doc` from the global `document` once at import time.
* It uses that `doc` for:

  * parsing (`toElement`)
  * `doc.activeElement` for focus
  * `doc.createElement` for new root element creation

### What this implies

If you try to morph nodes that belong to a different document (e.g., inside an iframe):

* Parsing a string target will produce nodes in the **top-level document**, not the iframe document.
* Focus preservation uses **top-level** `document.activeElement`, not the iframe’s.
* New root element creation uses the top-level `doc`.

### Recommended pattern for iframes

* Run `rawnodelivedom` **inside the iframe context**, so its `document` is the iframe document at import time.
* Or avoid string targets; pass nodes created from the same `ownerDocument` as `fromNode`.

---

# **7. Shadow DOM Considerations**

⚠️ **Needs verification in your environment**

✅ **Confirmed by what the module reads/writes:**

* Focus preservation uses `document.activeElement` and `document.body.contains(activeEl)`

In Shadow DOM, the “active element” may be:

* the shadow host in `document.activeElement`, while the real focused element is in `shadowRoot.activeElement`

### Practical meaning

* Morphing inside Shadow DOM can still work for DOM patching itself.
* **Focus/selection restoration may not perfectly track deep shadow focus.**

> Tip
> If you rely heavily on Shadow DOM focus correctness, consider setting `preserveFocus: false` and managing focus explicitly in your app for those roots.

---

# **8. Security Features That Can Affect Compatibility**

## **8.1 Trusted Types (strict environments)**

⚠️ **Needs verification (depends on your CSP/Trusted Types settings)**

✅ **Confirmed:** parsing string HTML uses `innerHTML` (template/body fallback).

If your environment enforces Trusted Types for `innerHTML` assignments, string parsing may throw unless a Trusted Types policy is in place.

### Workarounds (code-compatible)

* Prefer passing a **Node** target rather than an HTML string when running under strict Trusted Types.
* Or ensure your environment provides a TT policy compatible with your HTML generation flow (application-level concern).

---

## **8.2 CSP (Content Security Policy)**

✅ **General compatibility**

* CSP doesn’t usually block DOM mutation itself.
* However, CSP can restrict execution of inline event handlers (which is good), and can restrict loading of scripts/resources.

`rawnodelivedom` does not generate scripts; it mutates markup.

---

# **9. Module Format & Loading**

## **9.1 ES module export (primary)**

✅ **Confirmed**

The file contains:

* `export default rawnodelivedom;`
* `export { rawnodelivedom };`

So it must be loaded via:

* ESM import (native modules), or
* bundler tooling that understands ESM.

### Example

```html
<script type="module">
  import morph from "/resources/assets/js/reactive/libs/dom.js";
  morph(document.getElementById("outlet"), "<div id='outlet'>Hi</div>");
</script>
```

---

## **9.2 Global bridge (`window.rawnodelivedom`)**

✅ **Confirmed**

If `window` exists, the module assigns:

```js
window.rawnodelivedom = rawnodelivedom;
```

### Important nuance

This does **not** make the file compatible with classic `<script>` (non-module) usage, because `export` syntax would still be a parse error.

It *does* mean:

* once loaded as a module (or via a bundler), you also get a global alias for legacy integration.

---

## **9.3 UMD wrapper note**

✅ **Confirmed**

A UMD wrapper exists in the file as commented-out code.

That indicates a build system *may* exist elsewhere in your project that outputs a UMD variant — but **this source file as provided is ESM**.

---

# **10. Compatibility Checklist (Quick Reference)**

| Area                  | Requirement / assumption                           | Status                |
| --------------------- | -------------------------------------------------- | --------------------- |
| Browser DOM available | `document` must exist at runtime                   | ✅ Confirmed           |
| SSR execution         | Calling morph/toElement on server throws           | ✅ Confirmed           |
| Import in SSR         | Importing module is typically safe                 | ✅ Confirmed           |
| HTML parsing          | template → Range → body fallback                   | ✅ Confirmed           |
| Modern JS features    | const/let, Promise, Map, `catch {}`                | ✅ Confirmed           |
| SVG support           | namespace-aware + case sensitivity                 | ✅ Confirmed           |
| Iframes               | best if imported/run inside iframe                 | ⚠️ Needs verification |
| Shadow DOM focus      | focus/selection restoration may degrade            | ⚠️ Needs verification |
| Trusted Types         | `innerHTML` parsing may throw under TT enforcement | ⚠️ Needs verification |

---

# **11. Summary**

`rawnodelivedom` is intentionally optimized for the environment it was built for:

* **Modern browsers**
* **real DOM mutation**
* **SSR outputs patched on the client** (but not executed on the server)

If you stay within these constraints—stable outlets, same-document nodes, and module-based loading—you get predictable behavior and excellent performance. If you go beyond them (iframes, Shadow DOM, Trusted Types enforcement), the morphing core will still work in many cases, but you should validate focus/parsing behavior in your target runtime.

---

Reply: “Begin Chapter 12” to continue.
