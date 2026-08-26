# **RawNode Reactive — helpers.js Documentation**

## **CHAPTER 9 — Type Guards**

*(Production-Grade, Enterprise-Level Documentation)*
*(All behaviors derived strictly from the real helpers.js source — no invented APIs.)*


---

# **1. Introduction**

Type guards in `helpers.js` allow RawNode Reactive to **identify the nature of values at runtime** without relying on external libraries (like lodash’s `is*` helpers).

These guard functions are used throughout RawNode’s:

* DOM manipulation (DomX)
* Directive system (r-bind, r-if, r-on, etc.)
* Template compiler
* Reactivity engine
* URL & attribute binding
* Error handling and event dispatch
* Hydration workflows

The goal: **never misinterpret a value** during DOM operations or reactive updates.

helpers.js offers **four core type guards**:

1. `isPromise`
2. `isNode`
3. `isElement`
4. `isSignal`

Each guard is optimized for RawNode’s environment-neutral design:

* **Works in browser**
* **Works in Node**
* **Works in Web Workers**
* **Works in SSR**
* **No DOM assumptions**

---

# **2. `isPromise(x)`**

```js id="pdt8xu"
export function isPromise(x) {
    return !!(x && typeof x.then === "function");
}
```

### **Purpose**

Determine whether a value is **Promise-like** (a thenable), even if not a native Promise.

### **Why RawNode Needs This**

RawNode’s directive and DOM operations may accept:

* Async getters
* Async reactive computations
* Async dynamic bindings

Before awaiting or chaining, the system must know whether a value is a promise.

### **Behavior**

| Input                             | Output  |
| --------------------------------- | ------- |
| Native Promise                    | `true`  |
| Thenable object (`{ then() {} }`) | `true`  |
| Signal                            | `false` |
| Node                              | `false` |
| null/undefined                    | `false` |

### **Examples**

```js id="fjey9j"
isPromise(Promise.resolve(5));         // true
isPromise({ then: () => {} });         // true
isPromise(async () => {});             // false (it's a function)
isPromise(123);                         // false
isPromise(null);                        // false
```

### **Key Point**

This is an intentionally **loose** check (duck typing).
If it has `.then`, RawNode treats it as async.

---

# **3. `isNode(x)`**

```js id="xzjhtz"
export function isNode(x) {
    if (!HAS_DOC) 
        return !!(x && typeof x === "object" && "nodeType" in x);
    return x instanceof Node;
}
```

### **Purpose**

Determine whether a value is a **DOM Node** or a **node-like object**.

### **Special Feature: SSR Compatibility**

If no `document` exists (`HAS_DOC === false`):

* RawNode falls back to checking `"nodeType" in x`
* This lets SSR environments represent nodes using mock objects
* Prevents crashes like: `ReferenceError: Node is not defined`

### **Behavior**

| Case       | Behavior                               |
| ---------- | -------------------------------------- |
| Browser    | `instanceof Node`                      |
| SSR/Worker | structural detection (`nodeType in x`) |

### **Examples**

```js id="cs1xdd"
isNode(document.createTextNode("hi"));   // true (browser)

isNode({ nodeType: 1 });                 // true (SSR-safe mock)

isNode({});                              // false
isNode("div");                           // false
isNode(null);                            // false
```

### **Where RawNode Uses It**

* DomX `.append()` — detect if argument is a node
* HTML template hydration — identify node boundaries
* Directive engine — decide whether to treat a value as a DOM child

---

# **4. `isElement(x)`**

```js id="x7k0wk"
export function isElement(x) {
    if (!HAS_DOC) 
        return !!(x && typeof x === "object" && x.nodeType === 1);
    return x instanceof Element;
}
```

### **Purpose**

Determine whether a value is an actual **DOM Element**.

### **Difference from `isNode`**

* `isNode` checks for **any node type**
* `isElement` specifically checks for **ELEMENT_NODE (1)**

### **Accuracy Across Environments**

| Environment | Behavior                                |
| ----------- | --------------------------------------- |
| Browser     | `x instanceof Element`                  |
| SSR/Worker  | structural detection (`nodeType === 1`) |

### **Examples**

```js id="rwiy7q"
isElement(document.body);            // true
isElement(document.createTextNode("x")); // false
isElement({ nodeType: 1 });          // true (SSR mock)
isElement({ nodeType: 3 });          // false
isElement("div");                    // false
```

### **Where RawNode Uses It**

* DomX `.css()`, `.attr()`, `.prop()` — ensure correct target
* List diffing — confirm valid element nodes for patching
* Bindings — normalize value types before DOM mutation

---

# **5. `isSignal(x)`**

```js id="tc9rxb"
export function isSignal(x) {
    return !!(
        (typeof x === "function" && typeof x.set === "function") ||
        (x && typeof x === "object" && typeof x.get === "function" && typeof x.set === "function")
    );
}
```

### **Purpose**

Detect whether a value is a **RawNode Reactive signal**, aka:

* `signal()`
* `ref()`
* `computed()` (in some shapes)
* Any object or function implementing `{ get(), set() }`

### **Why RawNode Needs This**

Signals are **core data primitives** in RawNode Reactive.

DomX, directives, and template systems must know:

* When to subscribe using `effect()`
* When to bind updates dynamically
* When to unwrap a value to its real underlying state

Example use cases:

* `.bindText(signal)`
* `.bindProp("value", signal)`
* `.model(signal)`
* Directive: `r-model="name"`
* Directive: `r-bind:class="state"`

### **Recognized Shapes**

#### **Function signals (primary shape)**

```js id="ederland"
const count = signal(0);
typeof count === "function";  // true
typeof count.set === "function"; // true
```

#### **Object signals (ref-like shape)**

```js id="2s1m21"
const r = { get() {}, set() {} };
```

helpers.js deliberately supports both:

* Because RawNode uses callable signals
* But compatibility with JS object-based reactive forms is valuable

### **Examples**

```js id="r5y3lp"
isSignal(signal(0));          // true
isSignal(ref(123));           // true
isSignal(computed(() => 5));  // true (computed shape fits)

isSignal({ get(){}, set(){} }) // true

isSignal(value => value)      // false
isSignal(123)                 // false
isSignal(null)                // false
```

---

# **6. Using Type Guards in Practice**

---

## **6.1 Determining DOM Append Strategy**

```js id="j9qrkz"
if (isNode(value)) {
    parent.appendChild(value);
} else {
    parent.appendChild(document.createTextNode(String(value)));
}
```

---

## **6.2 Converting Directive Values**

```js id="q7l0cg"
if (isSignal(val)) {
    bindReactive(node, val);
} else {
    applyStatic(node, val);
}
```

---

## **6.3 Promise-Aware Event Handling**

```js id="awp4y6"
const result = handler();
if (isPromise(result)) {
    await result;
}
```

---

## **6.4 SSR-Compatible Element Detection**

```js id="wkp996"
if (isElement(node)) hydrateElement(node);
```

---

# **7. Why These Guards Matter for RawNode**

### **✔ Eliminate environment-specific errors**

No more `ReferenceError: Node is not defined` in SSR.

### **✔ Ensure correct behavior in rendering**

Reactive bindings behave differently from static values.

### **✔ Prevent type confusion bugs**

E.g., accidentally treating a text node like an element.

### **✔ Support advanced RawNode features**

* Server hydration
* Live DOM streaming
* Real-time backpressure scheduling
* Two-way bindings

### **✔ Enable predictable interoperability**

RawNode modules can rely on helpers.js to detect values consistently.

---

# **8. Summary Table**

| Guard       | Checks For         | Behavior in Browser           | Behavior in SSR   | Used In            |
| ----------- | ------------------ | ----------------------------- | ----------------- | ------------------ |
| `isPromise` | Promise/thenable   | `.then in x`                  | Same              | Async ops          |
| `isNode`    | DOM node           | `x instanceof Node`           | `"nodeType" in x` | DOM ops, hydration |
| `isElement` | Element node       | `x instanceof Element`        | `nodeType === 1`  | DOM manipulation   |
| `isSignal`  | RawNode signal/ref | Callable or `{get,set}` shape | Same              | Reactive system    |

---

# **Next Chapter**

If you're ready to proceed:

👉 **Begin Chapter 10 — Timing & Measurement Tools**

This chapter covers:

* `sleep`
* `wait`
* `measure`

…all used for async control, profiling, and error-safe timing logic in RawNode Reactive.

Just say the word!
