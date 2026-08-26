# **RawNode Reactive — `resources/assets/js/reactive/libs/helpers.js` Documentation**

## **CHAPTER 7 — Objects & Collections (Merging, Caching, Stable Serialization)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter documents the **Objects & Collections** utilities in `helpers.js`.

These exports exist to solve a recurring framework problem:

> You need **small, predictable, dependency-free primitives** for merging, memoizing, caching, and logging — without pulling in lodash-style packages or building custom helpers in every subsystem.

The APIs covered here:

* `shallowMerge(a, b)`
* `deepMergeShallowLeaf(a, b, depth?)`
* `stableStringify(x, limit?)`
* `memoWeak(fn)`
* `LRU(cap?)`
* `Ring(cap?)`

They are all **zero-dependency**, **ESM-friendly**, and designed to be usable in both browser and SSR contexts (with normal ES2020 runtime expectations like `Map`/`WeakMap`/`WeakSet`).

---

# **2. What This Chapter Solves (When You Reach for These APIs)**

## **2.1 Merging configuration safely**

Framework modules often merge config like:

* defaults + user overrides
* route meta + computed meta
* directive options + per-node overrides

You want merges that are:

* deterministic
* simple
* *intentionally limited* (so you don’t accidentally deep-merge huge graphs)

✅ Use:

* `shallowMerge()` for flat merges
* `deepMergeShallowLeaf()` when you want “some depth, but not a recursive monster”

---

## **2.2 Caching without memory leaks**

UI systems churn objects:

* DOM nodes
* component instances
* route contexts
* directive state objects

You want memoization keyed by object identity, but without preventing garbage collection.

✅ Use:

* `memoWeak(fn)` for “cache by object identity (WeakMap)”
* `LRU(cap)` when you need bounded caching by key
* `Ring(cap)` when you need a tiny “recent history” buffer

---

## **2.3 Stable, debuggable serialization**

Debug logs and cache keys are painful when JSON output changes key order.

✅ Use:

* `stableStringify(x, limit)` for stable key ordering + circular handling + optional truncation

---

# **3. API Overview**

| Export                 | Type     | Purpose                                                                        | Stable?     |
| ---------------------- | -------- | ------------------------------------------------------------------------------ | ----------- |
| `shallowMerge`         | function | Shallow merge two objects into a new object                                    | ✅ Confirmed |
| `deepMergeShallowLeaf` | function | Merge objects to a limited depth; arrays copied; deeper leaves overwritten     | ✅ Confirmed |
| `stableStringify`      | function | Deterministic JSON stringify (sorted keys), circular-safe, optional truncation | ✅ Confirmed |
| `memoWeak`             | function | Memoize by first arg (WeakMap for objects, Map for primitives)                 | ✅ Confirmed |
| `LRU`                  | function | Tiny Map-based LRU cache with a fixed capacity                                 | ✅ Confirmed |
| `Ring`                 | function | Fixed-size ring buffer for recent values                                       | ✅ Confirmed |

---

# **4. `shallowMerge(a, b)`**

## **4.1 Signature**

```js
shallowMerge(a, b) => object
```

## **4.2 Parameters**

| Parameter | Type                          | Required | Meaning                 |
| --------- | ----------------------------- | :------: | ----------------------- |
| `a`       | `object \| null \| undefined` |    no    | Base object (left-hand) |
| `b`       | `object \| null \| undefined` |    no    | Overrides (right-hand)  |

## **4.3 Behavior**

* Returns a **new** object.
* Equivalent to:

```js
Object.assign({}, a || {}, b || {})
```

Meaning:

* properties in `b` overwrite properties in `a`
* neither `a` nor `b` are mutated

## **4.4 Return value**

A new plain object.

## **4.5 Side effects**

None.

## **4.6 Throws**

None in normal use.

## **4.7 Runtime environment**

SSR-safe.

## **4.8 Examples**

### Example A — Merge defaults + overrides

```js
import { shallowMerge } from "./helpers.js";

const defaults = { mode: "microtask", sliceMs: 7 };
const user = { sliceMs: 12 };

const out = shallowMerge(defaults, user);
console.log(out); // { mode: "microtask", sliceMs: 12 }
```

### Example B — Be aware: nested objects are not merged

```js
import { shallowMerge } from "./helpers.js";

const a = { meta: { title: "A", theme: "dark" } };
const b = { meta: { title: "B" } };

console.log(shallowMerge(a, b));
// -> { meta: { title: "B" } }   (theme is NOT preserved)
```

> Tip
> Use `shallowMerge()` when your option objects are flat (or when you *want* nested overrides to replace wholesale).

---

# **5. `deepMergeShallowLeaf(a, b, depth = 1)`**

## **5.1 Signature**

```js
deepMergeShallowLeaf(a, b, depth = 1) => any
```

## **5.2 Parameters**

| Parameter | Type     | Default | Meaning                       | Notes                                                                |
| --------- | -------- | ------: | ----------------------------- | -------------------------------------------------------------------- |
| `a`       | `any`    |       — | Base value                    | Only merged if both `a` and `b` are non-null objects and `depth > 0` |
| `b`       | `any`    |       — | Override value                | Returned directly when merging is not possible                       |
| `depth`   | `number` |     `1` | How many levels deep to merge | When `depth <= 0`, the function returns `b` immediately              |

## **5.3 Mental model**

This is a **controlled merge**:

* It merges objects **only up to `depth` levels**
* **Arrays are copied** (`slice()`)
* **Leaves beyond `depth` are overwritten** rather than deeply merged

### A simple way to think about it

* `depth = 0` → always return `b`
* `depth = 1` → merge only first-level keys; nested objects become leaf replacements unless both sides are objects and you still have depth left
* `depth = 2` → merge two levels deep, etc.

## **5.4 Return value**

* If it can merge: returns a new merged object/array
* Otherwise: returns `b`

That means this is both:

* a merge helper
* and a “prefer override value” resolver when deep merge rules don’t apply

## **5.5 Side effects**

None (creates new containers; does not mutate inputs).

## **5.6 Throws**

None in normal use.

## **5.7 Runtime environment**

SSR-safe.

## **5.8 Examples**

### Example A — Depth-limited merge (depth 1)

```js
import { deepMergeShallowLeaf } from "./helpers.js";

const a = { a: 1, meta: { title: "A", theme: "dark" } };
const b = { meta: { title: "B" } };

console.log(deepMergeShallowLeaf(a, b, 1));
// depth=1 means it merges "meta" as a leaf overwrite:
// -> { a: 1, meta: { title: "B" } }
```

### Example B — Depth 2 merges nested objects one level deeper

```js
import { deepMergeShallowLeaf } from "./helpers.js";

const a = { meta: { title: "A", theme: "dark" } };
const b = { meta: { title: "B" } };

console.log(deepMergeShallowLeaf(a, b, 2));
// -> { meta: { title: "B", theme: "dark" } }
```

### Example C — Arrays are always copied from `b`

```js
import { deepMergeShallowLeaf } from "./helpers.js";

const a = { items: [1, 2, 3] };
const b = { items: [9] };

const out = deepMergeShallowLeaf(a, b, 3);
out.items.push(10);

console.log(a.items); // [1,2,3]  (not mutated)
console.log(b.items); // [9]      (not mutated)
console.log(out.items); // [9,10]
```

## **5.9 Edge cases & gotchas**

### Gotcha A — “Object vs array” type mismatches can still merge

The merge condition is based on `typeof === "object"` — arrays also satisfy that.
If `av` is an array and `bv` is a plain object (or vice versa), they may still be treated as mergeable in the recursive branch (because both are objects), except when `bv` is an array (arrays are handled first and copied).

> Best practice
> For option merges, keep shapes consistent (object merges with object, array replaces array). If your schema can vary, validate first.

### Gotcha B — `for...in` enumerates enumerable properties

It merges enumerable properties in `b` (guarded by `hasOwnProperty`). If `b` is created with a prototype containing enumerable keys (unusual), only its own props are merged.

---

# **6. `stableStringify(x, limit?)`**

## **6.1 Signature**

```js
stableStringify(x, limit) => string
```

## **6.2 Parameters**

| Parameter | Type                  | Required | Meaning                                                                   |
| --------- | --------------------- | :------: | ------------------------------------------------------------------------- |
| `x`       | `any`                 |    yes   | Value to stringify                                                        |
| `limit`   | `number \| undefined` |    no    | Max output length; if exceeded, output is truncated and suffixed with `…` |

## **6.3 Behavior**

`stableStringify()` is a deterministic JSON stringifier with:

* **sorted keys** for plain objects (`Object.keys(v).sort()`)
* **circular reference handling** using a `WeakSet`

  * circular references become the literal string `"[Circular]"`
* **array support**

  * arrays are shallow-copied (`slice()`)
  * array order is preserved (no sorting)
* optional truncation:

  * when `limit > 0` and output length is greater than `limit`
  * returns: `s.slice(0, limit) + "…"` (note the ellipsis character)

## **6.4 Return value**

A JSON string (or truncated JSON string).

## **6.5 Side effects**

None.

## **6.6 Throws**

* In normal use, none.
* Like `JSON.stringify`, it can throw on BigInt values or custom replacer behavior in exotic cases.

## **6.7 Runtime environment**

SSR-safe, but expects ES2020 runtime features (`WeakSet`).

## **6.8 Examples**

### Example A — Stable ordering for logs and cache keys

```js
import { stableStringify } from "./helpers.js";

const a = { b: 2, a: 1 };
const b = { a: 1, b: 2 };

console.log(JSON.stringify(a) === JSON.stringify(b)); // not guaranteed
console.log(stableStringify(a) === stableStringify(b)); // true (stable key order)
```

### Example B — Circular handling

```js
import { stableStringify } from "./helpers.js";

const obj = { name: "x" };
obj.self = obj;

console.log(stableStringify(obj));
// includes: "self":"[Circular]"
```

### Example C — Truncate noisy output safely

```js
import { stableStringify } from "./helpers.js";

const big = { items: Array.from({ length: 200 }, (_, i) => ({ i, ok: true })) };

console.log(stableStringify(big, 120));
// -> a truncated JSON prefix + "…"
```

## **6.9 Gotchas & best practices**

* Truncation makes the output **not valid JSON** (it’s cut mid-string). That’s intended for logs, not parsing.
* Circular markers are string literals, not references (obviously). Use for debugging, not structural equality.

---

# **7. `memoWeak(fn)`**

## **7.1 Signature**

```js
memoWeak(fn) => function memo(first, ...rest)
```

## **7.2 Behavior**

Returns a wrapper function that memoizes based on the **first argument only**:

* If `first` is a non-null object:

  * caches by identity using a `WeakMap`
* Otherwise:

  * caches by key `String(first)` using a `Map`

Important: `...rest` is **not** part of the cache key. If you call:

```js
memo(thing, 1)
memo(thing, 999)
```

…the second call returns the cached value from the first call.

## **7.3 Side effects**

None.

## **7.4 Throws**

None (unless `fn` throws).

## **7.5 Runtime environment**

SSR-safe, requires `WeakMap`.

## **7.6 Examples**

### Example A — Cache by DOM node identity (perfect use case)

```js
import { memoWeak } from "./helpers.js";

const expensive = memoWeak((el) => {
  // pretend this is costly
  return el.getBoundingClientRect();
});

const box = document.querySelector("#box");
console.log(expensive(box));
console.log(expensive(box)); // cached
```

### Example B — Primitive keys use String coercion (be careful)

```js
import { memoWeak } from "./helpers.js";

const m = memoWeak((x) => ({ x, at: Date.now() }));

console.log(m(1));    // key: "1"
console.log(m("1"));  // also key: "1" -> collision, returns cached from first call
```

> Warning
> Because primitive keys use `String(first)`, collisions are possible (`1` vs `"1"`, etc.). Use object keys for correctness-critical caches, or wrap `memoWeak` with your own keying strategy.

---

# **8. `LRU(cap = 256)`**

## **8.1 Signature**

```js
LRU(cap = 256) => {
  get(k), set(k, v), has(k), delete(k),
  clear(), size(), keys()
}
```

## **8.2 Purpose**

A tiny Map-based **Least Recently Used** cache:

* recently accessed keys stay “hot”
* oldest keys are evicted when capacity is exceeded

## **8.3 Parameters**

| Parameter | Type     | Default | Meaning                   | Notes                                                |
| --------- | -------- | ------: | ------------------------- | ---------------------------------------------------- |
| `cap`     | `number` |   `256` | Maximum number of entries | Not clamped; `cap <= 0` effectively prevents storing |

## **8.4 Methods**

### `get(k) => any`

* Returns `undefined` if missing
* If present:

  * marks entry as most-recent by deleting and re-setting it

### `set(k, v) => this`

* Inserts or updates
* If capacity exceeded:

  * deletes the oldest entry: `map.keys().next().value`

### `has(k) => boolean`

Checks existence.

### `delete(k) => boolean`

Deletes a key.

### `clear() => void`

Clears all entries.

### `size() => number`

Returns number of cached entries.

### `keys() => IterableIterator<any>`

Returns `map.keys()` iterator in LRU order (oldest → newest).

## **8.5 Examples**

### Example A — Basic LRU behavior

```js
import { LRU } from "./helpers.js";

const cache = LRU(2);

cache.set("a", 1);
cache.set("b", 2);

// Touch "a" so it becomes most recent
cache.get("a");

// Insert "c" -> evicts "b"
cache.set("c", 3);

console.log(cache.has("b")); // false
console.log([...cache.keys()]); // ["a", "c"]
```

### Example B — Cache rendered templates (common framework use)

```js
import { LRU } from "./helpers.js";

const tplCache = LRU(50);

function compileTemplate(key, source) {
  const hit = tplCache.get(key);
  if (hit) return hit;

  // expensive compile
  const compiled = { key, render: () => source };
  tplCache.set(key, compiled);
  return compiled;
}
```

## **8.6 Gotchas**

* `keys()` returns an iterator, not an array. Use `[...cache.keys()]` if you need a snapshot.
* If `cap` is `0`, every `set()` will immediately evict (size stays 0).

---

# **9. `Ring(cap = 32)`**

## **9.1 Signature**

```js
Ring(cap = 32) => {
  push(v), toArray(), clear(),
  size(), capacity()
}
```

## **9.2 Purpose**

A fixed-size ring buffer for “recent values”:

* stores only the last `cap` pushes
* overwrites old entries automatically
* cheap memory footprint

## **9.3 Parameters**

| Parameter | Type     | Default | Meaning              | Notes                                                  |
| --------- | -------- | ------: | -------------------- | ------------------------------------------------------ |
| `cap`     | `number` |    `32` | Capacity of the ring | Coerced to int via `cap \| 0`, clamped to at least `1` |

## **9.4 Methods**

### `push(v) => number`

* Inserts `v`
* Returns the current stored item count (`<= capacity`)

### `toArray() => any[]`

Returns the stored values ordered **oldest → newest**.

### `clear() => void`

Resets storage; keeps capacity.

### `size() => number`

How many items are currently stored (up to capacity).

### `capacity() => number`

Actual ring capacity (after coercion/clamp).

## **9.5 Examples**

### Example A — Track a small debug history

```js
import { Ring } from "./helpers.js";

const history = Ring(3);

history.push("A");
history.push("B");
history.push("C");
console.log(history.toArray()); // ["A", "B", "C"]

history.push("D");
console.log(history.toArray()); // ["B", "C", "D"]
```

### Example B — Capture last N route changes (router integration pattern)

```js
import { Ring } from "./helpers.js";

const recentRoutes = Ring(10);

function onRouteChange(url) {
  recentRoutes.push({ url, at: Date.now() });
}

function debugRecentRoutes() {
  console.table(recentRoutes.toArray());
}
```

## **9.6 Gotchas**

* `clear()` does not shrink the ring — it preserves capacity.
* Capacity is clamped to at least 1. Passing `0` results in a 1-slot ring.

---

# **10. Performance Characteristics & Optimizations**

## **10.1 Complexity (real-world)**

* `shallowMerge`: O(k) where k = number of keys across `a` and `b`
* `deepMergeShallowLeaf`: roughly O(k) across merged levels; bounded by `depth`
* `stableStringify`: O(n log n) in the number of keys processed due to sorting
* `memoWeak`: O(1) average for cache hits/misses (Map/WeakMap)
* `LRU`:

  * `get`: O(1) average (Map ops), includes delete+set
  * `set`: O(1) average, plus eviction O(1)
* `Ring`: O(1) `push`, O(n) `toArray`

## **10.2 Hot-path advice**

* Use `stableStringify` for logging / debug keys, not for high-frequency rendering loops.
* Prefer `memoWeak` keyed by object identity for DOM nodes and state objects — it’s GC-friendly.
* Prefer `Ring` over arrays for “recent history” to avoid unbounded growth.

---

# **11. Safety & Correctness Notes**

## **11.1 Memoization correctness**

* `memoWeak` caches by **first argument only**.
* If your function depends on multiple inputs, wrap them into a single object key (or build a multi-key memo layer).

✅ Pattern: pack the key object

```js
import { memoWeak } from "./helpers.js";

const m = memoWeak(({ a, b }) => a + b);

const key = { a: 1, b: 2 };
console.log(m(key)); // 3
```

## **11.2 `stableStringify` is for diagnostics, not security**

It does not sanitize secrets. It will stringify everything accessible. Use it responsibly in logs.

---

# **12. Summary**

In `helpers.js`, the Objects & Collections utilities give you a tight toolkit:

* `shallowMerge` for predictable, flat merges
* `deepMergeShallowLeaf` for **bounded** deep merges that don’t explode
* `stableStringify` for stable debug output with circular handling
* `memoWeak` for GC-safe memoization keyed by object identity
* `LRU` for bounded key/value caching with eviction
* `Ring` for small histories without unbounded array growth

---

Reply: **“Begin Chapter 8”** to continue.

