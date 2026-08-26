# **RawNode Reactive — `resources/assets/js/reactive/libs/dom.js` Documentation**

## **CHAPTER 3 — Quick Start (Minimal Examples + Expected Behavior)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter gets you using **`rawnodelivedom`** in the smallest, most production-realistic way.

By the end, you’ll be able to:

* Morph an existing DOM subtree from an **HTML string** (recommended).
* Morph from a **detached target Node** (and understand the “target is consumed” rule).
* Use **keys** (`data-key` / `id`) to preserve node identity across reorders.
* Use **static islands** (`data-rn-nomorph`) to protect third-party DOM.
* Use **`childrenOnly`** to patch content without touching the container element.
* Know what the module **guarantees**, what is **best-effort**, and what can surprise you.

---

# **2. Quick Start Rule Zero**

## **2.1 This is a browser-DOM morphing function**

✅ Confirmed by code: calling `rawnodelivedom()` requires a real `document`. If you call it without a DOM, it throws:

* `rawnodelivedom requires a browser DOM`

If you pass a string target, parsing also requires a DOM:

* `toElement requires a DOM`

---

## **2.2 The function mutates `fromNode` and returns the final root**

✅ Confirmed by code: the return value is the final reconciled root node. It may be the same node you passed in — or a replacement if root reconciliation decides it must swap.

> Tip
> If you keep references to the old root, always reassign from the return value when root identity matters:
>
> ```js
> root = morph(root, nextHtml);
> ```

---

# **3. Example A — The Minimal “String Target” Morph**

This is the most common usage pattern: you have a **live DOM** and you want to patch it from an **HTML string** (often from SSR, navigation, or a template render).

```html
<!doctype html>
<html>
  <body>
    <div id="app">
      <h1>Old</h1>
      <p>Click the button to morph.</p>
    </div>

    <button id="swap">Morph</button>

    <script type="module">
      import morph from "/resources/assets/js/reactive/libs/dom.js";

      let app = document.getElementById("app");

      document.getElementById("swap").addEventListener("click", () => {
        app = morph(app, `
          <div id="app">
            <h1>New</h1>
            <p>✅ Same root element reused (tag matches).</p>
          </div>
        `);
      });
    </script>
  </body>
</html>
```

### **Expected behavior**

* The existing `#app` element is updated in-place to match the target markup.
* Attributes are synced and missing attributes removed.
* Children are diffed and morphed.

> Warning
> When the target is a string, `toElement(html)` only returns the **first top-level node**. If your string has multiple sibling roots, only the first is used. Wrap your markup in a single container.

---

# **4. Example B — Morphing From a Target Node (Detached DOM)**

Sometimes you already have a DOM Node target (e.g., built from a `<template>` or created programmatically).

You can pass the Node directly:

```html
<!doctype html>
<html>
  <body>
    <div id="app"><p>Old</p></div>
    <button id="swap">Morph</button>

    <template id="tpl">
      <div id="app"><p>New (from template)</p></div>
    </template>

    <script type="module">
      import morph from "/resources/assets/js/reactive/libs/dom.js";

      let app = document.getElementById("app");
      const tpl = document.getElementById("tpl");

      document.getElementById("swap").addEventListener("click", () => {
        // IMPORTANT: template.content is a DocumentFragment; we want the first child element.
        const target = tpl.content.firstElementChild.cloneNode(true);

        app = morph(app, target);
      });
    </script>
  </body>
</html>
```

## **4.1 Critical rule: the “target tree is consumed”**

✅ Confirmed by code: when new nodes are appended during reconciliation, the implementation uses operations like:

* `fromEl.appendChild(curTo)`
* `fromEl.replaceChild(curTo, curFrom)`

That means **nodes from the target tree may be moved into the live tree**.

> Warning
> If you pass a target node that you plan to reuse later, **clone it first** (`target.cloneNode(true)`), or use string input. Treat the target as *disposable*.

---

# **5. Example C — Keyed Lists That Reorder Without Recreating Nodes**

Keys are the identity mechanism. By default, keys come from:

* `data-key` (preferred)
* `id` (fallback)

This example demonstrates a reorder where existing `<li>` nodes are **moved**, not recreated.

```html
<!doctype html>
<html>
  <body>
    <ul id="list">
      <li data-key="a">A</li>
      <li data-key="b">B</li>
      <li data-key="c">C</li>
    </ul>

    <button id="reorder">Reorder (C, A, B)</button>

    <script type="module">
      import morph from "/resources/assets/js/reactive/libs/dom.js";

      const list = document.getElementById("list");

      // Attach listeners to prove node instances are preserved.
      const original = {};
      [...list.children].forEach((li) => {
        original[li.dataset.key] = li;
        li.addEventListener("click", () => console.log("clicked:", li.dataset.key));
      });

      document.getElementById("reorder").addEventListener("click", () => {
        morph(list, `
          <ul id="list">
            <li data-key="c">C</li>
            <li data-key="a">A</li>
            <li data-key="b">B</li>
          </ul>
        `);

        console.log("A preserved:", original.a === list.querySelector('[data-key="a"]'));
        console.log("B preserved:", original.b === list.querySelector('[data-key="b"]'));
        console.log("C preserved:", original.c === list.querySelector('[data-key="c"]'));
      });
    </script>
  </body>
</html>
```

### **Expected behavior**

* The `<li>` nodes are moved into the correct order.
* The strict equality checks log `true` for preserved nodes.
* Event listeners continue working, because the same DOM nodes were reused.

> Tip
> Keyed reuse is *the* performance lever for repeated list updates. If you only do one thing to improve morph stability, add stable keys.

---

# **6. Example D — Preserving Focus & Selection (Inputs/Textareas)**

By default:

* `preserveFocus: true`
* `preserveActiveValue: true`

The module snapshots the focused input/textarea selection (when possible) and restores focus + selection at the end **if the element still exists in `document.body`**.

Here’s a minimal demo:

```html
<!doctype html>
<html>
  <body>
    <div id="app">
      <input id="q" value="type here" />
      <p id="status">Focus the input, type, then click morph.</p>
    </div>

    <button id="morph">Morph</button>

    <script type="module">
      import morph from "/resources/assets/js/reactive/libs/dom.js";

      const app = document.getElementById("app");

      document.getElementById("morph").addEventListener("click", () => {
        morph(app, `
          <div id="app">
            <input id="q" value="server value" />
            <p id="status">After morph, focus is restored (best effort).</p>
          </div>
        `);
      });
    </script>
  </body>
</html>
```

## **6.1 What `preserveActiveValue` actually does (code-truth)**

✅ Confirmed by code: when the focused element is an `INPUT`, the algorithm will **skip writing `fromEl.value`** only when:

* `toEl.value === fromEl.value`, **or**
* `toEl.getAttribute("value") === fromEl.value`

If the target value differs from the live value, the module will apply the target value (even when focused).

> Note
> This means value preservation works best in **controlled-input** setups where your rendered target markup reflects the same state the user just typed (so the values match). It is not a guarantee that “user typing always wins.”

## **6.2 Forcing a value update on focused inputs**

✅ Confirmed by code: `INPUT` supports a force attribute:

```html
<input data-rn-force-value value="..." />
```

If present on the target input, it forces applying the target value even in cases where focused-input logic would skip.

---

# **7. Example E — Static Islands (`data-rn-nomorph`)**

Static islands are the built-in “don’t touch this subtree” feature.

Default:

* `staticAttr: "data-rn-nomorph"`

Mark an element **in the target markup** as static to prevent the morph from updating inside it.

```html
<!doctype html>
<html>
  <body>
    <div id="app">
      <h2>Header</h2>
      <div id="widget">
        <!-- Imagine a third-party widget renders here -->
        <strong>Widget DOM (must survive)</strong>
      </div>
      <p id="msg">Old message</p>
    </div>

    <button id="morph">Morph</button>

    <script type="module">
      import morph from "/resources/assets/js/reactive/libs/dom.js";

      const app = document.getElementById("app");

      document.getElementById("morph").addEventListener("click", () => {
        morph(app, `
          <div id="app">
            <h2>Header (updated)</h2>

            <!-- Static island: subtree should not be morphed -->
            <div id="widget" data-rn-nomorph></div>

            <p id="msg">New message</p>
          </div>
        `);
      });
    </script>
  </body>
</html>
```

### **Expected behavior**

* `#msg` updates.
* `#widget`’s internal DOM is left intact (best effort).

> Warning
> Static island skipping is position-sensitive. The algorithm skips based on the *target node* and advances pointers. For best results:
>
> * keep the static island in a stable position among siblings
> * don’t rely on morphing to “fix up” mismatched island structure

---

# **8. Example F — `childrenOnly` Mode (Patch Only Contents)**

If you want to preserve the container element exactly as-is (attributes, identity, etc.), use:

```js
{ childrenOnly: true }
```

This skips the attribute update path for the root morph step, and focuses on reconciling children.

```html
<!doctype html>
<html>
  <body>
    <div id="shell" class="do-not-touch">
      <p>Old children</p>
    </div>

    <button id="morph">Morph children only</button>

    <script type="module">
      import morph from "/resources/assets/js/reactive/libs/dom.js";

      const shell = document.getElementById("shell");

      document.getElementById("morph").addEventListener("click", () => {
        morph(shell, `
          <div>
            <p>New children ✅</p>
            <p>The #shell element keeps its own attributes.</p>
          </div>
        `, { childrenOnly: true });
      });
    </script>
  </body>
</html>
```

### **Expected behavior**

* `#shell` keeps `class="do-not-touch"`.
* Its children are replaced/morphed to match the target’s children.
* Root reconciliation (tag replacement) is bypassed.

---

# **9. Quick “Expected Behavior” Checklist**

Use this as your mental checklist when you first integrate `rawnodelivedom`:

### ✅ Guaranteed by the implementation

* **Mutates** the live DOM tree rooted at `fromNode`.
* Returns the final root node (which may differ from the original).
* Keys (`data-key`/`id` by default) enable **node reuse + moves**.
* Attribute syncing is deterministic: apply target attrs, remove missing attrs.
* Hook callbacks (later chapters) can veto updates and observe lifecycle events.

### 🟨 Best-effort behaviors

* Focus/selection restoration is best-effort and wrapped in `try/catch`.
* Scroll restoration (when enabled) is best-effort and depends on node survival.

### ⚠️ Common gotchas (code-truth)

* String targets use only the **first top-level node** from parsing.
* Target nodes may be **moved into** the live DOM (treat targets as disposable).
* Static islands skip morphing based on the **target** subtree and pointer advancement; keep them stable.

---

Reply: “Begin Chapter 4” to continue.
