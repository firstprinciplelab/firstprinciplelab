# **RawNode Reactive — helpers.js Documentation**

## **CHAPTER 6 — DOM-lite Utilities**

*(Production-Grade, Enterprise-Level Documentation)*
*(Accurate to the real helpers.js source — no invented APIs.)*


---

# **1. Introduction**

RawNode Reactive embraces **zero dependencies** and **maximum environment portability**. That means the core runtime must function in:

* Modern browsers
* Older browsers
* Web Workers
* Node.js (SSR)
* Hybrid runtimes (e.g., Cloudflare Workers, service workers)

Most DOM utility libraries (jQuery, Zepto, cash.js) break immediately in SSR or non-window contexts because they assume:

* `document` always exists
* DOM nodes always exist
* Elements always support event methods

Helpers.js solves this by implementing **DOM-lite utilities**—minimal, safe abstractions over the DOM that:

* **Never throw errors in SSR**
* **Gracefully degrade in DOM-less environments**
* **Expose a predictable API to higher-level modules like DomX and RawNode View**
* **Protect against event-related memory leaks by returning cleanup functions**

These utilities form the “DOM foundation layer” for RawNode Reactive.

---

# **2. Environment Detection (`HAS_DOC`)**

Everything begins with:

```js id="93wfqd"
const HAS_DOC = typeof document !== "undefined" && !!document;
```

This determines whether we have a real DOM context.

### **If `HAS_DOC` is false (SSR/Web Worker):**

* `qs()` returns `null`
* `qsa()` returns `[]`
* `on()` returns a no-op cleanup function
* `off()` is a no-op
* `delegate()` returns a no-op cleanup function

### **Why this matters**

RawNode Reactive renders server-side without errors, and same application code can run in:

* Browser hydration
* Edge runtime
* Worker threads

You never need to wrap DOM code in `if (typeof window !== 'undefined')`.

---

# **3. Query Utilities**

---

## **3.1 `qs(root, selector)` — Query Single Element**

```js id="jcy8zo"
export function qs(root, sel) {
    if (!HAS_DOC || !root || !root.querySelector) return null;
    return root.querySelector(sel);
}
```

### **Purpose**

SSR-safe wrapper around `querySelector`.

### **Behavior**

| Situation           | Result                              |
| ------------------- | ----------------------------------- |
| DOM available       | Acts like `root.querySelector(sel)` |
| No DOM              | Returns `null`                      |
| Root not an element | Returns `null`                      |

### **Examples**

```js id="694ho2"
qs(document, "#app");        // <div id="app">...</div>
qs(null, "#app");            // null
qs({}, "#app");              // null
```

### **Used By**

* DomX’s `$().find()` and `$().closest()`
* RawNode View directive parsing
* Hydration routines that must run in environments without DOM

---

## **3.2 `qsa(root, selector)` — Query All Elements**

```js id="cxpv2z"
export function qsa(root, sel) {
    if (!HAS_DOC || !root || !root.querySelectorAll) return [];
    return Array.prototype.slice.call(root.querySelectorAll(sel));
}
```

### **Purpose**

Return a real array of elements, safely and consistently.

### **Behavior**

| Situation     | Result            |
| ------------- | ----------------- |
| DOM available | Array of elements |
| SSR           | `[]`              |
| Invalid root  | `[]`              |

### **Examples**

```js id="06z5qg"
qsa(document, ".item");       // [<div.item>, <div.item>, ...]
qsa({}, ".item");             // []
qsa(null, ".item");           // []
```

### **Why return Array, not NodeList?**

Because RawNode’s DOM tooling relies on:

* `.map()`
* `.forEach()`
* Safe transformations without mutating NodeList
* Predictable behavior across browsers

NodeLists are inconsistent across implementations, but arrays are universal.

---

# **4. Event Utilities**

Events in RawNode must be:

* **Safe**
* **Leak-free**
* **SSR-compatible**
* **Composable**
* **Consistent across environments**

helpers.js provides the minimal but essential tools.

---

## **4.1 `on(el, type, fn, opts)` — Add Event Listener**

```js id="anh72c"
export function on(el, type, fn, opts) {
    if (!HAS_DOC || !el || !el.addEventListener) return () => {};
    el.addEventListener(type, fn, opts);
    return () => {
        try { el.removeEventListener(type, fn, opts); } 
        catch {}
    };
}
```

### **Purpose**

SSR-safe wrapper around `addEventListener` that **always returns a cleanup function**, similar to React’s `useEffect`.

### **Cleanup Guarantee**

RawNode Reactive modules (DomX, directives, Live updates, list diffing) rely on the returned function to:

* Remove event listeners when nodes disappear
* Prevent zombie listeners during hydration/mount/unmount
* Avoid memory leaks

### **Examples**

```js id="h9sj2t"
const off = on(button, "click", handler);
// later:
off();
```

### **SSR Behavior**

Returns a no-op function.

---

## **4.2 `off(el, type, fn, opts)` — Remove Listener**

```js id="upy307"
export function off(el, type, fn, opts) {
    if (!HAS_DOC || !el || !el.removeEventListener) return;
    try { el.removeEventListener(type, fn, opts); } 
    catch {}
}
```

Primarily used internally by DomX, but exposed for completeness.

---

# **5. Event Delegation — `delegate(root, type, selector, handler, opts)`**

```js id="tc2lxw"
export function delegate(root, type, selector, handler, opts) {
    if (!HAS_DOC || !root) return () => {};

    const wrap = (e) => {
        let n = e.target;
        while (n && n !== root) {
            if (n.matches && n.matches(selector)) {
                handler.call(n, e, n);
                break;
            }
            n = n.parentNode;
        }
    };

    root.addEventListener(type, wrap,
        Object.assign({ capture: true, passive: true }, opts || {})
    );

    return () => {
        try {
            root.removeEventListener(type, wrap,
                Object.assign({ capture: true }, opts || {})
            );
        } catch {}
    };
}
```

### **Purpose**

Efficiently attach event listeners to **containers** instead of individual children.

This is vital for RawNode because:

* Reactive lists often create/destroy elements dynamically
* Binding events to each node individually would leak memory
* Delegation allows O(1) binding no matter how many children exist

### **Behavior**

* Listens at the container level (capture phase by default)
* Walks up `e.target` → ancestors until it finds a `selector` match
* Invokes handler with `this = matchedElement`

### **Example**

```js id="9t9dpd"
delegate(list, "click", ".item", (e, el) => {
    console.log("Clicked item:", el);
});
```

### **Advantages**

* Only one listener, even for 10,000 items
* Automatically supports dynamic elements
* Zero overhead during list diffing
* Predictable behavior across browsers

---

# **6. SSR Behavior Summary**

| Function   | SSR Result |
| ---------- | ---------- |
| `qs`       | `null`     |
| `qsa`      | `[]`       |
| `on`       | `() => {}` |
| `off`      | no-op      |
| `delegate` | `() => {}` |

SSR never throws, never crashes, and produces predictable, inert behavior.

This makes helpers.js ideal for full-stack rendering pipelines in RawNode.

---

# **7. Why DOM-lite Utilities Exist Separately From DomX**

DomX is the **high-level DOM manipulation library** used by RawNode Reactive.
helpers.js provides the **low-level primitives DomX relies on**.

### **helpers.js primitives are:**

* Small
* Safe
* Environment-agnostic
* Stability-focused

### **DomX builds on them to:**

* Wrap nodes into chainable collections
* Bind reactivity
* Track cleanup
* Manipulate DOM structures

helpers.js must work even **before DomX is loaded**, in environments where DomX may not execute (SSR, Worker, etc.)

---

# **8. Practical Usage Patterns**

---

## **8.1 Conditional Execution in SSR vs Browser**

```js id="rw6m7f"
if (hasDoc()) {
    on(window, "resize", updateLayout);
}
```

---

## **8.2 Fast DOM Query with Fallback**

```js id="ezj0xf"
const app = qs(document, "#app") || createFallbackApp();
```

---

## **8.3 Delegated Click Listeners for List Items**

```js id="5nlkzc"
delegate($("#list").el, "click", ".item", (e, item) => {
    selectItem(item.dataset.id);
});
```

---

## **8.4 Auto-cleanup Patterns**

DomX integrates with `on()` cleanup functions so removing an element automatically cleans listeners.

```js id="3rh6fy"
const off = on(el, "mousemove", track);

// later, when node unmounts:
off();
```

This keeps RawNode memory usage predictable.

---

# **9. Summary of DOM-lite Utilities**

helpers.js provides the **minimum viable and maximum safety** DOM utilities:

| Utility    | Purpose                           | Safe in SSR? |
| ---------- | --------------------------------- | ------------ |
| `qs`       | Find first DOM match              | ✔            |
| `qsa`      | Find all DOM matches              | ✔            |
| `on`       | Add event listener (with cleanup) | ✔            |
| `off`      | Remove listener                   | ✔            |
| `delegate` | Event delegation                  | ✔            |
| `hasDoc`   | Detect DOM availability           | ✔            |

These utilities power RawNode’s:

* DOM rendering
* Reactive bindings
* Directive system
* Component hydration
* Event infrastructure

with **zero dependencies** and **universal environmental compatibility**.

---

# **Next Chapter**

If you're ready:

👉 **Begin Chapter 7 — Object & Collection Utilities**

This is one of the most important chapters, covering:

* `shallowMerge`
* `deepMergeShallowLeaf`
* `stableStringify`
* `memoWeak`
* `LRU`
* `Ring`

Let me know when to begin!
