# **RawNode Reactive — helpers.js Documentation**

## **CHAPTER 7 — Object & Collection Utilities**

*(Production-Grade, Enterprise-Level Documentation)*
*(All details derived strictly from the real helpers.js code — no invented APIs.)*


---

# **1. Introduction**

In RawNode Reactive, object manipulation and collection handling must be:

* **Fast**
* **Deterministic**
* **Memory-efficient**
* **Immutable by default** (unless explicitly mutating)
* **Safe across browser + SSR + worker environments**
* **Zero-dependency**

helpers.js provides a suite of **object & collection utilities** that power:

* RawNode’s diffing logic
* Directive attribute merging
* DOM update batching
* Plugin systems
* Template compilation
* Reactive state snapshots
* Internal caches and memo computation

Every utility in this chapter has been engineered specifically for RawNode Reactive’s performance and predictability requirements.

---

# **2. `shallowMerge(a, b)`**

```js id="iluywo"
export function shallowMerge(a, b) {
    return Object.assign({}, a || {}, b || {});
}
```

### **Purpose**

Create a *new* object by shallowly merging two inputs.

This is RawNode’s equivalent of:

```js
{ ...a, ...b }
```

…but without requiring modern syntax and with consistent defensive defaults (`a || {}`, `b || {}`).

### **Behavior**

* Does **not** mutate `a` or `b`
* Returns a fresh object
* Shallow only — nested objects are not merged

### **Example**

```js id="nx5c8e"
shallowMerge({ x: 1 }, { y: 2 })
// → { x: 1, y: 2 }
```

### **Where Used**

* Directive normalization
* Internal configuration merging
* Default options resolution

---

# **3. `deepMergeShallowLeaf(a, b, depth = 1)`**

```js id="1uuxeq"
export function deepMergeShallowLeaf(a, b, depth = 1) { ... }
```

### **Purpose**

Perform a **deep merge up to a specified depth**, but overwrite beyond that depth.

This is a hybrid between:

* Full deep merge (expensive)
* Pure shallow merge (too limited)

RawNode uses this for configuration objects where:

* First-level or second-level keys should merge
* Deep nested structures should not incur recursion costs

### **Behavior Summary**

* If `depth <= 0`, **overwrite** (`return b`)
* Arrays are **copied**, not merged
* Plain objects are **merged recursively** until depth runs out
* Non-objects or null → overwrite

### **Example**

```js id="p1lqyk"
deepMergeShallowLeaf(
  { a: { x: 1, y: 2 }, b: 9 },
  { a: { y: 3, z: 4 }, c: 10 },
  1
);

// → { a: { x: 1, y: 3, z: 4 }, b: 9, c: 10 }
```

### **Performance Benefit**

Because RawNode’s reactivity engine must avoid expensive deep merges inside high-frequency paths, `deepMergeShallowLeaf` gives:

* Controlled recursion
* Optimal speed
* Predictable leaf overwriting behavior

---

# **4. `stableStringify(x, limit)` — Deterministic JSON**

```js id="q4bf8b"
export function stableStringify(x, limit) { ... }
```

### **Purpose**

Perform **stable**, deterministic JSON serialization:

* Keys sorted alphabetically
* Circular references replaced with `"[Circular]"`
* Arrays preserved
* Optionally limit output length

### **Why RawNode Needs This**

This function is used for:

* Debugging and logs
* Devtools integrations
* Cache keys (LRU, memoWeak, computed dependencies)
* Hash computation for change detection
* Plugin inspection

### **Behavior**

1. Tracks visited objects via `WeakSet`
2. Sorts keys alphabetically
3. Automatically abbreviates output if `limit` is provided

### **Example — Sorting**

```js id="qftuuz"
stableStringify({ b: 2, a: 1 }) 
// → '{"a":1,"b":2}'
```

### **Example — Circular Handling**

```js id="vopxjq"
const o = {};
o.self = o;

stableStringify(o);
// → '{"self":"[Circular]"}'
```

### **With Length Limit**

```js id="ezw4x1"
stableStringify(largeObj, 80);
// → '..."'
```

---

# **5. `memoWeak(fn)` — Hybrid WeakMap/Map Memoization**

```js id="b8yx23"
export function memoWeak(fn) { ... }
```

### **Purpose**

Memoize a function based on its **first argument**, using:

* `WeakMap` for object keys
* `Map` for primitive keys (strings)

### **Why This Matters**

RawNode uses memoization for:

* Template caching
* Style/class computation
* Attribute normalization
* Performance-sensitive string manipulation

### **Behavior**

```js id="3eis5p"
const cachedFn = memoWeak(fn);

cachedFn(obj) === cachedFn(obj)  // true
cachedFn("x") === cachedFn("x")  // true
```

* Objects → stored weakly, avoiding memory leaks
* Primitives → stored strongly, as strings

### **Example**

```js id="fmxjdu"
const parse = memoWeak(JSON.parse);

const obj = { a: 1 };
parse(obj); // parsed and cached
parse(obj); // returned from WeakMap
```

### **Important Note**

Memoization applies only to the **first parameter**, mimicking patterns in React, Solid, Svelte, and Vue’s internal caching strategies.

---

# **6. `LRU(cap = 256)` — Lightweight Least-Recently-Used Cache**

```js id="9c33cx"
export function LRU(cap = 256) { ... }
```

### **Purpose**

Provide a **tiny, fast LRU cache** implemented via ES6 `Map`, which inherently maintains insertion order.

### **Methods**

| Method      | Meaning                                            |
| ----------- | -------------------------------------------------- |
| `get(k)`    | Retrieve item and move it to the end (most recent) |
| `set(k, v)` | Insert/update and evict LRU if over capacity       |
| `has(k)`    | Check existence                                    |
| `delete(k)` | Remove entry                                       |
| `clear()`   | Clear all                                          |
| `size()`    | Current size                                       |
| `keys()`    | Key iterator                                       |

### **Eviction Behavior**

When capacity exceeded:

```js id="oc8kfh"
map.delete(map.keys().next().value);
```

Evicts the **oldest** (least recently used) entry.

### **Example**

```js id="4mvnkq"
const cache = LRU(2);
cache.set("a", 1);
cache.set("b", 2);
cache.get("a");      // "a" becomes most recent
cache.set("c", 3);   // evicts "b"
```

### **Use Cases in RawNode**

* Template compilation caching
* DOM node memoization
* Directive normalization
* Transient state caching
* Route prefetch caches

LRU is deeply integrated into reactive + DOM layers for guaranteed memory bounds.

---

# **7. `Ring(cap = 32)` — Fixed-Size Ring Buffer**

```js id="vn90b6"
export function Ring(cap = 32) { ... }
```

### **Purpose**

Store the **last N items** in a cyclic buffer.

### **Structure**

Internal state:

```js id="4gsv7u"
let arr = new Array(cap);
let i = 0;  // next write index
let n = 0;  // number of items stored
```

### **Methods**

| Method       | Description                                   |
| ------------ | --------------------------------------------- |
| `push(v)`    | Inserts element, overwriting oldest when full |
| `toArray()`  | Returns array in chronological order          |
| `clear()`    | Resets internal buffer                        |
| `size()`     | Number of valid items                         |
| `capacity()` | Max items stored                              |

### **Example**

```js id="4j8exr"
const ring = Ring(3);
ring.push(1);
ring.push(2);
ring.push(3);
ring.push(4);

ring.toArray();   // [2, 3, 4]
```

### **Used For**

* Debug logs with fixed size
* Reactive signal history
* Measuring frame deltas
* Tracking user interactions
* Diagnostics tooling

---

# **8. Why These Utilities Are Essential to RawNode**

### ✔ **They ensure deterministic behavior**

Stable merge + stable stringify = predictable DOM and reactive behavior.

### ✔ **They keep memory usage under control**

WeakMap memoization, ring buffers, bounded LRU caches.

### ✔ **They accelerate the entire RawNode system**

Many helpers are used in “hot paths” where performance matters:

* Directive resolution
* DOM patching
* Attribute diffing
* List reconciliation

### ✔ **They enforce zero-dependency purity**

RawNode never imports lodash, underscore, ramda, or other utility libraries.
helpers.js replaces all of that with highly optimized primitives.

---

# **9. Summary Table**

| Utility                | Purpose                   | Immutable? | Notes                      |
| ---------------------- | ------------------------- | ---------- | -------------------------- |
| `shallowMerge`         | Simple merge              | ✔          | No deep merge              |
| `deepMergeShallowLeaf` | Deep merge with max depth | ✔          | Prevents costly recursion  |
| `stableStringify`      | Deterministic JSON        | ✔          | Sorted keys, circular-safe |
| `memoWeak`             | Memoize by first arg      | ✔          | WeakMap + Map hybrid       |
| `LRU`                  | Bounded key/value cache   | ✖          | Efficient Map-based        |
| `Ring`                 | Circular buffer           | ✖          | Fixed capacity             |

---

# **Next Chapter**

If you're ready, we continue to:

👉 **Begin Chapter 8 — String & Case Utilities**

This chapter covers:

* `kebabToCamel`
* `camelToKebab`
* `trimNullish`

Short but foundational for directive parsing, attribute normalization, and template transformation.

Just give the word!
