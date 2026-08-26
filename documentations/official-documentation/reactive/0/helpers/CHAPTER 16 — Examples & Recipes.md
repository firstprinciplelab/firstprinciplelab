# **RawNode Reactive — helpers.js Documentation**

## **CHAPTER 16 — Examples & Recipes**

*(Production-Grade, Enterprise-Level Documentation)*
*(All examples rely strictly on real helpers.js APIs — no invented features.)*


---

# **1. Introduction**

This chapter provides **practical, real-world examples and recipes** showing how to use the helpers.js library effectively inside:

* RawNode Reactive components
* DomX-powered DOM systems
* Real-time UIs (WebSocket-driven)
* SSR + hydration workflows
* Worker and multi-threaded systems
* High-performance rendering loops
* Security-sensitive contexts

Each example demonstrates **core patterns** that RawNode developers use to craft scalable, reactive, secure, and high-performance applications.

---

# **2. Scheduling & Time-Slicing Recipes**

These examples demonstrate how to use `timeSlice()`, `withBudget()`, `raf()`, `idle()`, and related primitives for smooth UIs and non-blocking operations.

---

## **2.1 Smoothly Process a Large Dataset Without Freezing the UI**

```js
import { timeSlice } from "./helpers.js";

async function processLargeList(list) {
    await timeSlice(function* () {
        for (const item of list) {
            heavyProcess(item);
            yield; // yield every iteration
        }
    });
}
```

### **Why this matters**

* UI remains responsive
* No long tasks
* Great for large dynamic lists or hydration

---

## **2.2 Layout-safe DOM updates using nextFrame()**

```js
import { nextFrame } from "./helpers.js";

async function animateEnter(el) {
    el.classList.add("pre-enter");

    await nextFrame(); // ensures style is applied
    el.classList.add("enter-active");

    await sleep(300);
    el.classList.remove("pre-enter", "enter-active");
}
```

### **Benefit**

No animation glitches due to layout not being ready.

---

## **2.3 Background cleanup with idle()**

```js
import { idle } from "./helpers.js";

idle(() => {
    cache.clear();
    console.log("Cleanup done during idle time");
});
```

### **Benefit**

Cleanup never disrupts UI responsiveness.

---

## **2.4 CPU-heavy algorithm under time budget (withBudget)**

```js
import { withBudget } from "./helpers.js";

await withBudget(() => function* () {
    for (let i = 0; i < 1000000; i++) {
        compute(i);
        yield;
    }
});
```

### **Benefit**

No frame stalls, even for enormous workloads.

---

# **3. Safety & Sanitization Recipes**

---

## **3.1 Safely display user-generated text**

```js
import { escapeHtml } from "./helpers.js";

const safeHTML = escapeHtml(userComment);
$("#comment").html(safeHTML); // safe
```

Or simply:

```html
<div r-text="comment"></div>
```

RawNode’s templates will escape automatically.

---

## **3.2 Prevent XSS via dangerous URLs**

```js
import { safeUrl } from "./helpers.js";

$("#profile-link").attr("href", safeUrl(userProvidedLink));
```

If user inserts:

```
javascript:alert(document.cookie)
```

Result:

```html
href="about:blank"
```

---

## **3.3 Safe attribute binding**

```js
import { escapeAttr } from "./helpers.js";

el.setAttribute("title", escapeAttr(userInput));
```

This prevents attribute injection like:

```
" onmouseover="stealCookies()
```

---

# **4. DOM-lite Utility Recipes**

---

## **4.1 Safe SSR-compatible DOM querying**

```js
import { qs } from "./helpers.js";

const el = qs(document, "#app") || fallbackElement();
```

SSR returns `null` — no crashes.

---

## **4.2 Delegated event listener**

```js
import { delegate } from "./helpers.js";

delegate(listEl, "click", ".item", (ev, item) => {
    item.classList.toggle("selected");
});
```

### Benefits:

* Only one listener
* Works for dynamic children
* Much faster than binding individual listeners

---

## **4.3 Add/remove events with cleanup**

```js
import { on } from "./helpers.js";

const off = on(button, "click", handle);

// later:
off(); // prevents memory leaks
```

---

# **5. Object & Collection Recipes**

---

## **5.1 Merge config objects safely**

```js
import { shallowMerge } from "./helpers.js";

const final = shallowMerge(defaults, overrides);
```

---

## **5.2 Deep merge up to one level**

```js
import { deepMergeShallowLeaf } from "./helpers.js";

const combined = deepMergeShallowLeaf(a, b, 1);
```

Useful for:

* Inline styles
* Attribute sets
* Directive merging

---

## **5.3 Stable stringify for cache keys**

```js
import { stableStringify } from "./helpers.js";

const key = stableStringify({ a: 1, b: 2 });
cache.set(key, expensiveResult);
```

This ensures **same output regardless of object key order**.

---

## **5.4 Memoizing expensive operations with memoWeak**

```js
import { memoWeak } from "./helpers.js";

const normalize = memoWeak(obj => {
    return {
        id: obj.id,
        lowerName: obj.name.toLowerCase()
    };
});

normalize(user1); // cached
normalize(user1); // retrieved from WeakMap
```

---

## **5.5 Using LRU cache for bounded memory usage**

```js
import { LRU } from "./helpers.js";

const cache = LRU(256);
cache.set("a", 1);
cache.set("b", 2);

cache.get("a"); // "a" becomes most recent
cache.set("c", 3); // evicts "b"
```

---

## **5.6 Tracking recent history with Ring()**

```js
import { Ring } from "./helpers.js";

const recent = Ring(5);

recent.push("A");
recent.push("B");
recent.push("C");

console.log(recent.toArray()); 
// ["A", "B", "C"]

recent.push("D");
recent.push("E");
recent.push("F");

console.log(recent.toArray()); 
// ["B", "C", "D", "E", "F"]
```

Great for:

* Debug logs
* Command history
* Recent signals
* FPS tracking

---

# **6. Type Guard Recipes**

---

## **6.1 Distinguish between DOM nodes and plain values**

```js
import { isNode } from "./helpers.js";

if (isNode(val)) {
    parent.appendChild(val);
} else {
    parent.appendChild(document.createTextNode(String(val)));
}
```

---

## **6.2 Detect if a directive value is a signal**

```js
import { isSignal } from "./helpers.js";

if (isSignal(value)) {
    bindReactive(value);
} else {
    applyStatic(value);
}
```

---

## **6.3 Detect promises in async workflows**

```js
import { isPromise } from "./helpers.js";

const result = handler();
if (isPromise(result)) {
    await result;
}
```

---

# **7. Timing & Measurement Recipes**

---

## **7.1 Create cancellable timeouts**

```js
import { sleep } from "./helpers.js";

const controller = new AbortController();

sleep(5000, controller.signal)
  .then(() => console.log("done"))
  .catch(err => console.log(err.name));

controller.abort();
```

---

## **7.2 Measure performance of hydration**

```js
import { measure } from "./helpers.js";

const stats = await measure("hydrate", () => hydrateTree(root));
console.log(stats.durationMs + "ms");
```

---

## **7.3 Combine scheduling + timing**

```js
const stats = await measure("big-render", () =>
    timeSlice(() => renderList(items))
);

console.log(stats);
```

---

# **8. Worker Integration Recipes**

---

## **8.1 Offload heavy work into a Worker**

```js
// worker.js
importScripts("helpers.js");

const { timeSlice } = self.__bundle;

onmessage = async (e) => {
    const result = [];
    await timeSlice(function* () {
        for (const item of e.data) {
            result.push(transform(item));
            yield;
        }
    });
    postMessage(result);
};
```

---

## **8.2 Measure heavy worker tasks**

```js
const { measure } = self.__bundle;

onmessage = async () => {
    const stats = await measure("compute", () => heavyWork());
    postMessage(stats);
};
```

---

# **9. SSR Examples**

---

## **9.1 Safe SSR DOM stubs**

```js
import { hasDoc, qsa } from "./helpers.js";

if (!hasDoc()) {
    console.log("Running in SSR");
}

const els = qsa({}, ".item"); // []
```

---

## **9.2 Template sanitization server-side**

```js
import { escapeHtml } from "./helpers.js";

html += `<div>${escapeHtml(userInput)}</div>`;
```

---

# **10. Real-World End-to-End Example**

This example combines scheduling, safety, DOM-lite utilities, and collections.

---

## **Reactive Live-Filtered List (Large Dataset)**

```js
import {
  timeSlice,
  escapeHtml,
  qs,
  delegate,
  LRU,
  stableStringify
} from "./helpers.js";

const cache = LRU(1000);
const root = qs(document, "#results");

async function renderList(filtered) {
    await timeSlice(function* () {
        root.innerHTML = "";

        for (const item of filtered) {
            const key = stableStringify(item);
            let node = cache.get(key);

            if (!node) {
                node = document.createElement("div");
                node.textContent = escapeHtml(item.name);
                cache.set(key, node);
            }
            root.appendChild(node);
            yield;
        }
    });
}

// Delegated click handler
delegate(root, "click", "div", (e, el) => {
    console.log("Clicked:", el.textContent);
});
```

### **What This Demonstrates**

✔ Using `timeSlice` to render thousands of items
✔ Using `escapeHtml` to sanitize data
✔ Using `LRU` to cache DOM nodes for reuse
✔ Using `stableStringify` to compute cache keys
✔ Using `delegate` for high-performance event handling

This pattern is *exactly* how RawNode Reactive remains fast and scalable under heavy datasets.

---

# **11. Conclusion**

helpers.js may appear small, but it is the **essential underpinning** of:

* RawNode's scheduling
* DOM behavior
* Reactive updates
* Safety
* Consistency
* Portability
* Performance

Mastering these patterns enables developers to build **highly performant**, **secure**, and **scalable** RawNode applications without ever depending on external libraries.

---

# **Next Chapter**

If you're ready:

👉 **Begin Chapter 17 — Testing helpers.js**

This chapter covers:

* Writing high-quality tests
* SSR tests
* Worker tests
* Microtask vs RAF timing tests
* Generator & timeSlice tests
* Event delegation tests
* Safety function tests

Just say **“Begin Chapter 17.”**
