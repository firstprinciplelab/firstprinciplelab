# **RawNode Reactive — `resources/assets/js/reactive/libs/reactivity.js` Documentation**

## **CHAPTER 5 — Proxy Reactivity: `reactive()` / `readonly()` / Collections / Ref-Unwrapping**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **5.1 Purpose (Why this chapter exists)**

RawNode Reactive has two complementary reactivity “surfaces”:

* **Fine-grained primitives** (`signal`, `computed`, `effect`, …) — explicit, dependency-tracked reads/writes.
* **Proxy-based state** (`reactive`, `readonly`, `shallowReactive`, …) — ergonomic, “Vue-style” reactive objects and collections.

This chapter documents the **Proxy side** in detail:

* How property reads/writes turn into reactive dependencies
* How **arrays, iteration, Map, and Set** are tracked
* How ref/signal values are **auto-unwrapped** (and when they are **not**)
* What “raw escape hatches” exist (`toRaw`, `markRaw`)

Everything here is implemented inside `reactivity.js` and is **not** dependent on other RawNode modules. ✅ Confirmed. 

---

# **5.2 Mental model: “Key signals” power Proxy reactivity**

Instead of storing dependency lists directly on each property, this module creates a **per-target, per-key internal signal** (a version counter). Reads subscribe; writes increment.

### What happens on a property read

1. Your code reads `state.foo`.
2. Proxy `get` trap calls `_track(target, "foo")`.
3. `_track()` reads a per-key signal: `getKeySignal(target,"foo")()` (a version counter signal).
4. Reading that signal registers the current `effect`/`computed` as a subscriber. ✅ Confirmed.

### What happens on a property write

1. Your code sets `state.foo = 123`.
2. Proxy `set` trap calls `_trigger(target, "foo", "set"|"add")`.
3. `_trigger()` increments the per-key signal: `getKeySignal(...).set(v => v+1)`.
4. Subscribers are scheduled via the core scheduler. ✅ Confirmed.

### ASCII flow diagram

```
effect() is running (CURRENT consumer)
  |
  |-- read state.foo
  |     Proxy.get -> _track(target,"foo")
  |         -> getKeySignal(target,"foo")()   // subscribe
  |
  '-- later: state.foo = 123
        Proxy.set -> _trigger(target,"foo","set")
            -> getKeySignal(target,"foo").set(v=>v+1) // notify
                -> schedules dependent effects/computeds
```

> Note
> Proxy reactivity here is implemented using the same `signal()` primitive internally, by creating a **version-counter signal per key**. ✅ Confirmed.

---

# **5.3 API surface index (Proxy utilities only)**

This chapter covers the following exports:

| Export                               | Type     | Purpose                                                             | Stable?     |             |             |
| ------------------------------------ | -------- | ------------------------------------------------------------------- | ----------- | ----------- | ----------- |
| `reactive(target)`                   | function | Deep reactive Proxy for plain objects/arrays + instrumented Map/Set | ✅ Confirmed |             |             |
| `shallowReactive(target)`            | function | Reactive Proxy, but no deep wrapping and no ref unwrapping          | ✅ Confirmed |             |             |
| `readonly(target)`                   | function | Readonly view of a reactive Proxy (writes are ignored)              | ✅ Confirmed |             |             |
| `shallowReadonly(target)`            | function | Readonly + shallow behavior                                         | ✅ Confirmed |             |             |
| `markRaw(obj)`                       | function | Marks an object to *never* be proxied                               | ✅ Confirmed |             |             |
| `toRaw(value)`                       | function | Returns the underlying raw target (if value is a proxy)             | ✅ Confirmed |             |             |
| `isReactive(value)`                  | function | Checks reactive proxy                                               | ✅ Confirmed |             |             |
| `isReadonly(value)`                  | function | Checks readonly proxy                                               | ✅ Confirmed |             |             |
| `isProxy(value)`                     | function | `isReactive                                                         |             | isReadonly` | ✅ Confirmed |
| `isShallow(value)`                   | function | Detects shallow refs *or* shallow proxies                           | ✅ Confirmed |             |             |
| `isShallowRef(value)`                | function | Detects shallow refs                                                | ✅ Confirmed |             |             |
| `proxyRefs(obj)`                     | function | Auto-unwrap refs on get; write-through to `.value`/`.set()` on set  | ✅ Confirmed |             |             |
| `reactiveRefs(target)`               | function | `proxyRefs(reactive(target))` convenience                           | ✅ Confirmed |             |             |
| `shallowReactiveRefs(target)`        | function | `proxyRefs(shallowReactive(target))` convenience                    | ✅ Confirmed |             |             |
| `proxyMapRefs(map, opts?)`           | function | Optional Map wrapper that unwraps **values** when reading/iterating | ✅ Confirmed |             |             |
| `proxySetRefs(set, opts?)`           | function | Optional Set wrapper that unwraps values during iteration/forEach   | ✅ Confirmed |             |             |
| `proxyCollectionRefs(target, opts?)` | function | Routes Map→`proxyMapRefs`, Set→`proxySetRefs`                       | ✅ Confirmed |             |             |
| `reactiveMapRefs(iterable, opts?)`   | function | `proxyMapRefs(reactive(new Map(iterable)))` convenience             | ✅ Confirmed |             |             |
| `reactiveSetRefs(iterable, opts?)`   | function | `proxySetRefs(reactive(new Set(iterable)))` convenience             | ✅ Confirmed |             |             |

Sources: reactive/readonly/proxyRefs exports, raw helpers & shallow checks, Map/Set ref wrappers.

---

# **5.4 `reactive()` and deep proxy behavior**

## Signature

```ts
function reactive<T>(target: T): T
```

✅ Confirmed export binding: `reactive(target) { return _createReactive(target, false, false) }`.

## What `reactive()` does (guarantees)

### ✅ 1) Returns the input unchanged when it isn’t proxy-eligible

* Non-objects are returned as-is.
* “Exotic” objects that are not plain objects/arrays are returned as-is (e.g. Date/RegExp), because proxying them can break internal slots / brand checks. ✅ Confirmed.

### ✅ 2) Returns a stable cached proxy for the same target

The module keeps separate WeakMap caches for:

* deep reactive
* shallow reactive
* deep readonly
* shallow readonly ✅ Confirmed.

### ✅ 3) Tracks reads, triggers writes

Object/array proxy traps include:

* `get` → `_track(t, key)`
* `has` → `_track(t, key)`
* `ownKeys` → `_track(t, ITERATE_KEY)`
* `set` / `deleteProperty` / `defineProperty` → `_trigger(...)` ✅ Confirmed.

### ✅ 4) Deeply wraps nested objects (unless shallow)

If a property value is an object, `reactive()` recursively proxies it. ✅ Confirmed.

---

## Ref auto-unwrapping rules (Vue-parity)

This proxy layer intentionally follows “Vue-grade” ref ergonomics:

### ✅ Unwrap refs inside reactive objects…

If the `get` trap sees a ref-like value, it returns the unwrapped value. ✅ Confirmed.

### ✅ …but DO NOT unwrap refs inside arrays at numeric indices

When the target is an array and the key is an integer index, refs are returned as-is. ✅ Confirmed.

> Tip
> This rule prevents surprising behavior like `arr[0]` suddenly becoming a primitive, breaking identity-sensitive code.

---

## Write-through assignment (ref “setter” semantics)

If you assign into a property that currently holds a ref, the proxy tries to **write into the ref** instead of replacing the property:

* `state.foo = 123` updates `fooRef.value` or calls `fooSignal.set(123)`
* unless:

  * the proxy is `shallow`
  * the new value is itself a ref
  * the target is an array at a numeric index ✅ Confirmed.

> Warning
> This means `state.foo = next` may *not* replace `foo`; it may mutate `foo.value` instead. This is intentional and matches Vue’s “proxyRefs-like” feel for reactive objects. ✅ Confirmed.

---

## Minimal example: deep reactive object

```js
import { reactive, effect } from "./reactivity.js";

const state = reactive({ count: 0, nested: { ok: true } });

effect(() => {
  console.log("count =", state.count, "ok =", state.nested.ok);
});

state.count++;          // triggers effect
state.nested.ok = false; // triggers effect (nested is reactive)
```

Why it works:

* `state.count` read subscribes to key-signal `"count"`
* `state.nested.ok` read subscribes to `"nested"` then `"ok"` on nested target
* writes call `_trigger(...)` which increments the key version signal ✅ Confirmed.

---

# **5.5 Shallow variants: `shallowReactive()` and `shallowReadonly()`**

## Exports

* `shallowReactive(target)` → `_createReactive(target, false, true)`
* `shallowReadonly(target)` → `_createReactive(target, true, true)` ✅ Confirmed.

## Behavior differences from deep proxies

### ✅ Shallow proxies do NOT deep-wrap nested objects

You still get tracking on top-level reads/writes, but nested objects remain raw (unless they were already reactive elsewhere). ✅ Confirmed (shallow bypasses deep wrapping)

### ✅ Shallow proxies do NOT auto-unwrap refs

The `get` trap returns the stored value directly when `shallow === true`. ✅ Confirmed.

---

## Example: shallow reactive object

```js
import { shallowReactive, effect } from "./reactivity.js";

const state = shallowReactive({ nested: { a: 1 } });

effect(() => {
  // This tracks "nested" on the top-level object:
  console.log("nested =", state.nested);
});

state.nested = { a: 2 }; // triggers (top-level write)
state.nested.a = 3;      // does NOT trigger, because nested is raw
```

---

# **5.6 Raw escape hatches: `markRaw()` and `toRaw()`**

## `markRaw(obj)`

### Signature

```ts
function markRaw<T>(obj: T): T
```

### Behavior

* If `obj` is not an object, it’s returned unchanged.
* Otherwise, it defines a hidden symbol flag (`SKIP`) to tell `_createReactive()` to return it unchanged in the future. ✅ Confirmed.

```js
import { reactive, markRaw } from "./reactivity.js";

const expensive = markRaw({ big: "thing" });

const state = reactive({
  ok: true,
  expensive,
});

// state.expensive is NOT proxied (stays raw)
```

> Note
> `markRaw()` is the “don’t proxy this” escape hatch. Use it for objects where Proxying is unsafe or costly (e.g., third‑party class instances). ✅ Confirmed by SKIP behavior.

---

## `toRaw(value)`

### Signature

```ts
function toRaw<T>(value: T): T
```

### Behavior

* Temporarily disables dependency tracking while unwrapping.
* Returns `value[RAW] || value`.
  Proxies created by this system expose the `RAW` symbol in their `get` trap so `toRaw()` can retrieve the original target. ✅ Confirmed.

```js
import { reactive, toRaw } from "./reactivity.js";

const raw = { a: 1 };
const proxy = reactive(raw);

console.log(proxy.a);        // 1
console.log(toRaw(proxy) === raw); // true
```

> Warning
> `toRaw()` disables tracking internally, so calling it inside an effect won’t accidentally register dependencies. ✅ Confirmed.

---

# **5.7 Introspection helpers: `isReactive()`, `isReadonly()`, `isProxy()`, `isShallow()`**

These helpers are intentionally “safe to call” inside reactive contexts because they temporarily disable tracking.

* `isReactive(v)` checks `v.__isReactive === true`

* `isReadonly(v)` checks `v.__isReadonly === true`

* `isProxy(v)` = `isReactive(v) || isReadonly(v)` ✅ Confirmed.

* `isShallow(v)` returns true for:

  * shallow refs (`__rn_isShallowRef` / `__v_isShallow`)
  * shallow proxies (`__isShallow`) ✅ Confirmed.

* `isShallowRef(v)` uses the ref flags. ✅ Confirmed.

```js
import {
  reactive,
  readonly,
  shallowReactive,
  isReactive,
  isReadonly,
  isProxy,
  isShallow,
} from "./reactivity.js";

const a = reactive({ x: 1 });
const b = readonly({ x: 1 });
const c = shallowReactive({ x: 1 });

console.log(isReactive(a), isReadonly(a), isProxy(a)); // true false true
console.log(isReactive(b), isReadonly(b), isProxy(b)); // false true true
console.log(isShallow(c)); // true
```

> Note
> The proxy itself responds to internal flags like `__isReactive`, `__isReadonly`, and `__isShallow` via its `get` trap. The exported helpers simply read those flags safely. ✅ Confirmed.

---

# **5.8 `proxyRefs()` + “setup-state ergonomics”**

## `proxyRefs(obj)`

### Signature

```ts
function proxyRefs<T extends object>(obj: T): T
```

### Behavior

* `get`: if property is a ref, returns `unref(ref)`; else returns value.
* `set`: if the old value is a ref and the new value is not a ref:

  * writes through into `.set()` (callable refs/signals) or `.value` (object refs)
  * returns `true` without replacing the property ✅ Confirmed.

```js
import { proxyRefs, ref } from "./reactivity.js";

const model = proxyRefs({
  name: ref("Ada"),
  age: ref(13),
});

console.log(model.name); // "Ada" (unwrapped)
model.age = 14;          // write-through to age.value
console.log(model.age);  // 14
```

> Tip
> `proxyRefs()` is perfect for “expose to templates” objects where you want `state.foo` instead of `state.foo.value`. ✅ Confirmed by get-trap behavior.

---

## `reactiveRefs()` and `shallowReactiveRefs()`

These are small convenience functions:

* `reactiveRefs(target)` = `proxyRefs(reactive(target))`
* `shallowReactiveRefs(target)` = `proxyRefs(shallowReactive(target))` ✅ Confirmed.

```js
import { reactiveRefs, ref, effect } from "./reactivity.js";

const state = reactiveRefs({
  count: ref(0),
});

effect(() => {
  // no .value needed
  console.log("count =", state.count);
});

state.count++; // write-through into ref, triggers
```

---

# **5.9 Collections: Map/Set reactivity (brand-safe instrumentation)**

Plain `Proxy(new Map())` can break built-in brand checks. This module avoids that by:

* Detecting `Map` / `Set`
* Returning a Proxy that **intercepts method access** and returns **instrumented implementations** (and also tracks `.size`). ✅ Confirmed.

## What is tracked on Map/Set

### ✅ `.size` tracks iteration

Accessing `.size` calls `_track(raw, ITERATE_KEY)` so `size` updates when the collection changes. ✅ Confirmed.

### ✅ Map `.keys()` has its own tracking key

Map key iteration uses a dedicated symbol (`MAP_KEY_ITERATE_KEY`) so that **value-only updates do not retrigger key iteration watchers**. ✅ Confirmed.

### ✅ Map `.clear()` triggers a special `CLEAR_KEY`

Readers also track a special `CLEAR_KEY` so that clearing the map can invalidate key-specific readers without iterating through every key. ✅ Confirmed.

---

## Map: behavior highlights

### Reads (`get`, `has`) track:

* `rawKey` (unwrapped key)
* `key` (proxy key), when different
* `CLEAR_KEY` ✅ Confirmed.

### Writes (`set`, `delete`, `clear`) trigger:

* per-key triggers
* iteration triggers
* `MAP_KEY_ITERATE_KEY` updates when keys are added/removed/identity-changed ✅ Confirmed.

### Special case: “proxy key” migration

If the Map already holds an entry under a **proxy object key**, and you set using the **raw object key** (or vice-versa), the code migrates to avoid duplicates. ✅ Confirmed.

---

## Set: behavior highlights

### `has` and `delete` warn in dev about ref identity mismatches

Sets are identity-based, and refs/signals are objects/functions. In dev mode, if an operation fails, RawNode Reactive tries to detect “you stored a ref but queried its unwrapped value” (or the inverse) and warns **once per Set instance**. ✅ Confirmed.

> Warning
> A Set containing `ref(1)` will not satisfy `set.has(1)`. This module warns about that pitfall (dev-only), but it does not change Set semantics. ✅ Confirmed.

---

## Example: reactive Map (core semantics)

```js
import { reactive, effect } from "./reactivity.js";

const m = reactive(new Map([["a", 1]]));

effect(() => {
  // Tracks ITERATE_KEY via Map.size
  console.log("size =", m.size);
});

m.set("b", 2); // triggers effect because size/iteration changes
m.delete("a"); // triggers effect
```

Map `.size` tracking is explicit in the collection proxy. ✅ Confirmed.

---

# **5.10 Optional: collection value ref-unwrapping (`proxyMapRefs`, `proxySetRefs`)**

By default, **refs are NOT auto-unwrapped inside collections**, matching Vue behavior. This module keeps that default in its core collection proxies.

But it provides **explicit opt-in wrappers**:

* `proxyMapRefs(map, opts?)`
* `proxySetRefs(set, opts?)`
* `proxyCollectionRefs(target, opts?)` ✅ Confirmed.

## `proxyMapRefs(map, opts?)`

### What it does

* Unwraps ref values on:

  * `.get()`
  * iteration (`values()`, `entries()`, `[Symbol.iterator]`)
  * `.forEach()`
* Optional write-through behavior on `.set()`:

  * If the *existing* value is a ref and the new value is not, write into the ref instead of replacing it. Default: `true`. ✅ Confirmed.

### Options

| Option         | Type    | Default | Meaning                                                   | Notes       |
| -------------- | ------- | ------: | --------------------------------------------------------- | ----------- |
| `shallow`      | boolean | `false` | If true, do not unwrap ref values                         | ✅ Confirmed |
| `writeThrough` | boolean |  `true` | If true, `.set()` writes into existing refs when possible | ✅ Confirmed |

### Example: “unwrap Map values” without changing core semantics

```js
import { reactive, ref, proxyMapRefs } from "./reactivity.js";

const raw = reactive(new Map());
raw.set("count", ref(0));

// Without proxyMapRefs, you'd get the ref back:
console.log(raw.get("count")); // function ref/signal

const m = proxyMapRefs(raw);

// With proxyMapRefs, you get the unwrapped value:
console.log(m.get("count")); // 0

// writeThrough default true: writes into the existing ref
m.set("count", 1);
console.log(m.get("count")); // 1
```

---

## `proxySetRefs(set, opts?)`

### What it does

* Unwraps ref values on:

  * iteration
  * `.forEach()`

### What it does NOT do

It **does not** (and should not) try to “fix” identity semantics of `has()` / `delete()` when you store refs in a Set. ✅ Confirmed.

### Options

| Option    | Type    | Default | Meaning                       | Notes       |
| --------- | ------- | ------: | ----------------------------- | ----------- |
| `shallow` | boolean | `false` | If true, do not unwrap values | ✅ Confirmed |

### Example

```js
import { reactive, ref, proxySetRefs } from "./reactivity.js";

const s = reactive(new Set([ref("x"), ref("y")]));
const u = proxySetRefs(s);

for (const v of u) {
  console.log(v); // "x", "y"
}
```

---

## `proxyCollectionRefs(target, opts?)`

Convenience dispatcher:

* If `target` (raw) is Map → `proxyMapRefs(target, opts)`
* If Set → `proxySetRefs(target, opts)`
* Else → returns `target` unchanged ✅ Confirmed.

---

# **5.11 Edge cases & gotchas (read this once, save hours)**

## 1) Readonly proxies silently ignore writes

For readonly objects:

* `set` / `deleteProperty` / `defineProperty` traps return `true` but do not mutate. ✅ Confirmed (readonly guards)

For readonly Maps/Sets:

* `set/add` return the receiver but do nothing
* `delete` returns `false`
* `clear` returns without changes ✅ Confirmed (ro guards)

> Warning
> If you expect readonly writes to throw, they won’t. Plan your invariants accordingly.

---

## 2) Array numeric indices do not unwrap refs

If you store refs/signals in arrays, `arr[0]` returns the ref itself, not its value. ✅ Confirmed.

---

## 3) Map key identity normalization can surprise you (in a good way)

If you use proxy-wrapped objects as keys, this module attempts to migrate entries so raw/proxy key usage doesn’t create duplicates. ✅ Confirmed.

**Best practice:** use raw objects as keys (or consistently use proxies), and treat key identity as a first-class concern.

---

## 4) Set identity warnings in dev are informative, not magic

If you see:

* `Set.has()` identity mismatch
* `Set.delete()` identity mismatch

…it means you’re mixing refs and unwrapped values in identity collections. The runtime warns (dev-only), but it does not change Set semantics. ✅ Confirmed.

---

# **5.12 Performance notes (what to optimize, what not to worry about)**

## Caching is built in (good)

* Object proxies are cached in WeakMaps, so repeated calls are cheap and return stable identities. ✅ Confirmed.

## Tracking granularity is per-key (also good)

* Reads only subscribe to the keys you touch.
* Iteration is tracked separately via `ITERATE_KEY` (and Map keys via `MAP_KEY_ITERATE_KEY`) to prevent unnecessary reruns. ✅ Confirmed.

## Avoid unnecessary `ownKeys` churn

Operations like `Object.keys(state)` (or `for...in`) will subscribe to `ITERATE_KEY`. Any add/delete that triggers iteration will rerun those effects. ✅ Confirmed.

> Tip
> If you only need one property, read that property directly instead of enumerating keys inside effects.

---

# **5.13 Summary**

You now have the complete, code-truth mental model for RawNode Reactive’s Proxy system:

* Proxy reads call `_track()`, which reads a per-key internal version signal.
* Writes call `_trigger()`, which increments that key signal (and sometimes iteration signals).
* `reactive()` is deep for plain objects/arrays and uses brand-safe Map/Set instrumentation.
* Ref ergonomics match Vue parity:

  * unwrap inside reactive objects
  * don’t unwrap array numeric indices
  * write-through to refs when assigning
* `proxyRefs()` and `proxyMapRefs`/`proxySetRefs` provide *explicit* “developer joy” ergonomics without breaking core semantics.

Primary module source: 

---

Reply: **“Begin Chapter 6”** to continue.
