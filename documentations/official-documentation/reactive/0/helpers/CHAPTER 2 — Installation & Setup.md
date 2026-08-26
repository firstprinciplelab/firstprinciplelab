# **RawPress Reactive — helpers.js Documentation**

## **CHAPTER 2 — Installation & Setup**

*(Production-Grade, Enterprise-Level Documentation)*
*(Accurate to the real helpers.js implementation — no invented APIs.)*


---

# **1. File Location & Module Structure**

In the RawPress Reactive project, `helpers.js` lives at:

```
/resources/assets/js/reactive/libs/helpers.js
```

It is a **zero-dependency, build-free ES module** that can run:

* Directly in modern browsers (ESM)
* Inside Node.js (SSR mode)
* In Web Workers
* As a UMD global via script tag

### **Export Surface**

`helpers.js` exports **named functions** and a **default export object** that contains all helpers:

```js
import helpers from "./helpers.js";
```

or individual imports:

```js
import { timeSlice, escapeHtml, LRU } from "./helpers.js";
```

The default export (`__bundle`) contains every function defined in the file.

---

# **2. Using helpers.js in the Browser (ES Module)**

### **Recommended for RawPress Reactive frontends**

```html
<script type="module">
    import {
        timeSlice,
        escapeHtml,
        qs,
        on,
        shallowMerge
    } from "/resources/assets/js/reactive/libs/helpers.js";

    console.log( escapeHtml("<script>") );
</script>
```

### Requirements

* Browser must support ES modules (standard in all modern browsers).
* File must be served with correct MIME type (`application/javascript`).

---

# **3. Using helpers.js in the Browser (UMD / Script Tag)**

`helpers.js` includes a **UMD attach block** at the end of the file, publishing all helpers under a single global object:

### **Global Variable:**

```
window.__bundle
```

### Example:

```html
<script src="/resources/assets/js/reactive/libs/helpers.js"></script>
<script>
    const { escapeHtml, timeSlice, LRU } = window.__bundle;

    console.log( escapeHtml("<b>safe</b>") );
</script>
```

This mode is ideal for:

* Environments without ES modules
* Legacy systems
* Embedding RawPress widgets in third-party pages

---

# **4. Using helpers.js in Node.js / SSR**

`helpers.js` is designed to be **SSR-safe**:

* All DOM operations are guarded behind `hasDoc()`
* Event methods (`on`, `delegate`, etc.) become no-ops if `document` is unavailable
* Scheduling functions (`raf`, `nextFrame`) fall back to `setTimeout`

### Example (Node):

```js
import {
    timeSlice,
    stableStringify,
    shallowMerge,
    hasDoc
} from "./helpers.js";

console.log(hasDoc()); // false in Node
```

### Usage in SSR:

Helpers.js is used internally by:

* RawPress templating during hydration
* Reactive computations for pre-rendering
* Non-DOM utility functionality (merge, stringify, timing, collections)

**No polyfills required.**

---

# **5. Importing helpers.js in Web Workers**

Web Workers do not expose `document` or DOM APIs.

helpers.js detects this environment automatically:

```js
const HAS_DOC = typeof document !== "undefined" && !!document;
```

Meaning:

* DOM helpers (`qs`, `on`, etc.) safely return no-ops
* All other helpers work normally (scheduling, merging, memoization, etc.)

### Example (Worker):

```js
importScripts("/resources/assets/js/reactive/libs/helpers.js");

const { timeSlice, measure } = self.__bundle;

measure("heavy", async () => {
    await timeSlice(function* () {
        for (let i = 0; i < 1e6; i++) yield;
    });
});
```

---

# **6. Integration with RawPress Reactive**

helpers.js is used internally by:

* **domx.js** for scheduling and HTML safety
* **reactivity.js** for cooperative scheduler implementation
* **directives.js** for non-blocking updates in loops and bindings
* **html.js** for safe HTML escaping and URL sanitization
* **RawPress Router** for animation-friendly transitions

You typically do **not** need special configuration when using helpers.js inside RawPress Reactive—it is auto-imported by internal modules.

---

# **7. Configuring the Global Helpers Policy**

helpers.js includes a global scheduling policy controller:

### **Set Policy**

```js
import { setHelpersPolicy } from "./helpers.js";

setHelpersPolicy({
    mode: "raf",     // "microtask" | "raf" | "idle"
    sliceMs: 12
});
```

### **Get Policy**

```js
import { getHelpersPolicy } from "./helpers.js";

console.log(getHelpersPolicy());
// { mode: "raf", sliceMs: 12 }
```

The policy affects:

* `timeSlice()`
* `withBudget()`
* Any scheduling-aware RawPress modules

---

# **8. Browser Compatibility**

helpers.js requires **ES2020+**.

It uses:

* Optional chaining
* `Promise`
* `Map`, `WeakMap`, `Set`
* `requestAnimationFrame` (if available)
* `requestIdleCallback` (if available)

If APIs are missing, helpers.js falls back automatically:

| API                     | Fallback             |
| ----------------------- | -------------------- |
| `requestAnimationFrame` | `setTimeout`         |
| `requestIdleCallback`   | Microtask simulation |
| DOM methods             | No-ops in SSR/worker |

---

# **9. Hello World Example**

```html
<script type="module">
import { qs, escapeHtml, timeSlice } from "./helpers.js";

console.log( qs(document, "body") ); // <body>...</body>

console.log( escapeHtml("<div>") );  // "&lt;div&gt;"

await timeSlice(function* () {
    for (let i = 0; i < 10; i++) {
        console.log("step", i);
        yield;
    }
});
</script>
```

---

# **Next Chapter**

If you're ready, the next chapter begins the deep exploration of how helpers.js works internally:

👉 **“Begin Chapter 3 — Core Concepts”**

Ready when you are.
