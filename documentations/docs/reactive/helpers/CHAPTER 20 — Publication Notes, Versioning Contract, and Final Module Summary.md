# **RawNode Reactive — `resources/assets/js/reactive/libs/helpers.js` Documentation**

## **CHAPTER 20 — Publication Notes, Versioning Contract, and Final Module Summary**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This final chapter defines how `helpers.js` should be treated as a published module inside RawNode Reactive.

It covers:

* the module’s official role
* what is considered public API
* what is intentionally private
* versioning and maintenance expectations
* compatibility promises
* final production summary

This chapter is useful for maintainers, contributors, documentation authors, and developers integrating `helpers.js` into larger RawNode Reactive systems.

---

# **2. Official Module Role**

`helpers.js` is the **shared foundational utility layer** for RawNode Reactive.

It is not a rendering engine, router, store, compiler, or directive processor.

Instead, it provides the small primitives those systems can safely compose:

* cooperative scheduling
* safe escaping
* URL scheme filtering
* SSR-safe DOM access
* event cleanup helpers
* small caches
* stable serialization
* timing helpers
* type heuristics
* configuration policy for sliced work

In production architecture terms:

```txt
Higher-level RawNode modules
  ├─ router
  ├─ directives
  ├─ bindings
  ├─ DOM helpers
  ├─ hydration logic
  ├─ storage/cache layers
  └─ rendering utilities
        │
        ▼
resources/assets/js/reactive/libs/helpers.js
        │
        ▼
Browser / SSR / Worker-compatible primitives
```

`helpers.js` should remain small, stable, dependency-free, and easy to reason about.

---

# **3. Public API Contract**

The following exports are part of the public module contract.

## **3.1 Scheduling and policy**

```js
setHelpersPolicy
getHelpersPolicy
now
raf
idle
microtask
nextFrame
timeSlice
withBudget
timeSliceFallback
```

These APIs control or perform scheduling, timing, and cooperative work execution.

---

## **3.2 Safety**

```js
escapeHtml
escapeAttr
safeUrl
```

These APIs are safe string/URL helpers, but they are intentionally minimal.

They should not be documented as full sanitizers.

---

## **3.3 Core utilities**

```js
noop
once
assert
```

These APIs provide no-op defaults, once/per-object initialization, and runtime assertions.

---

## **3.4 DOM-lite utilities**

```js
hasDoc
qs
qsa
on
off
delegate
```

These APIs provide guarded browser DOM access and event binding.

They must remain SSR-safe.

---

## **3.5 Object and collection utilities**

```js
shallowMerge
deepMergeShallowLeaf
stableStringify
memoWeak
LRU
Ring
```

These APIs provide small merge, serialization, memoization, and cache primitives.

---

## **3.6 String helpers**

```js
kebabToCamel
camelToKebab
trimNullish
```

These APIs provide predictable low-level string normalization.

---

## **3.7 Type guards**

```js
isPromise
isNode
isElement
isSignal
```

These APIs are pragmatic runtime checks.

`isSignal()` is explicitly heuristic, not a strict type proof.

---

## **3.8 Timing**

```js
sleep
wait
measure
```

These APIs provide delay, back-compat delay aliasing, and sync/async measurement.

---

## **3.9 Default bundle**

```js
export default __bundle
```

The default export is a namespace object containing the public helpers.

It is not automatically attached to `window`, `globalThis`, or another global name.

---

# **4. Private Implementation Details**

The following symbols and concepts are implementation details and should not be treated as public API:

```js
G
HAS_DOC
HAS_RAF
HAS_RIC
qMicro
_now
_policy
_yieldOnce
__bundle
```

## **4.1 Why these are private**

They are internal mechanisms used to support the public helpers.

For example:

* `HAS_DOC` powers `hasDoc()` and DOM-lite guards.
* `_policy` powers `setHelpersPolicy()` / `getHelpersPolicy()`.
* `_yieldOnce()` powers `timeSlice()`.
* `qMicro` normalizes microtask behavior.

Callers should use exported functions rather than reaching into internals.

---

# **5. Versioning Contract**

Because `helpers.js` is foundational, changes should be classified carefully.

## **5.1 Patch-level changes**

Patch-level changes should be limited to:

* bug fixes that preserve API shape
* documentation clarifications
* internal cleanup that does not change observable behavior
* better error handling that does not remove documented behavior
* adding missing entries to the default export bundle when a named export is already public

Examples:

```txt
PATCH: Fix typo in documentation
PATCH: Clarify safeUrl limitations
PATCH: Preserve cleanup behavior while simplifying implementation
```

---

## **5.2 Minor-level changes**

Minor-level changes may include:

* new helper exports
* new options with safe defaults
* additional allowed behavior that does not break existing users
* new convenience wrappers

Examples:

```txt
MINOR: Add a new string helper
MINOR: Add optional stricter URL helper
MINOR: Add new cache helper
```

When adding a new public export, maintainers should also add it to the default bundle if namespace import parity is expected.

---

## **5.3 Major-level changes**

Major-level changes include anything that breaks documented behavior.

Examples:

```txt
MAJOR: Change safeUrl("") to return fallback
MAJOR: Make timeSlice() execute yielded functions
MAJOR: Change delegate() default passive behavior
MAJOR: Change once() primitive caching semantics
MAJOR: Remove wait alias
MAJOR: Make hasDoc() dynamic instead of import-time snapshot
```

These behaviors are sharp edges, but they are documented sharp edges. Changing them can break real integrations.

---

# **6. Backward Compatibility Expectations**

## **6.1 `wait` should remain an alias**

`wait` exists as a back-compat alias of `sleep`.

This is useful for older code that imported:

```js
import { wait } from "./helpers.js";
```

Removing it should be treated as a major change.

---

## **6.2 Default export should stay aligned**

The default export should continue to expose the same public APIs as the named exports.

If a new named export is added and intended to be public, consider adding it to `__bundle`.

Recommended maintenance check:

```js
import helpers, * as named from "./helpers.js";

console.log(Object.keys(helpers));
console.log(Object.keys(named));
```

This does not need to match perfectly because `default` itself appears in namespace imports, but missing helper functions should be intentional.

---

## **6.3 SSR safety should not regress**

The module must remain safe to import when:

```js
typeof document === "undefined"
```

This is a core design promise.

Avoid adding top-level code that assumes:

```js
window
document
Node
Element
HTMLElement
location
navigator
```

unless it is guarded.

---

# **7. Contribution Rules for Future Helpers**

When adding new functionality to `helpers.js`, follow these rules.

## **7.1 Keep helpers small**

Good helper:

```js
export function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}
```

Bad helper:

```js
export function buildReactiveDomRouterTemplateCompilerAndCache() {
  // too broad for helpers.js
}
```

---

## **7.2 Keep helpers dependency-free**

This module’s value comes from being portable and dependency-free.

Avoid adding package dependencies for:

* casing
* merging
* debounce/throttle
* memoization
* URL parsing
* event binding
* tiny collections

If a feature needs a heavy dependency, it probably belongs in a higher-level module or optional package.

---

## **7.3 Make environment behavior explicit**

Any helper that touches browser APIs should define:

* browser behavior
* SSR behavior
* fallback behavior
* whether detection is import-time or call-time

Example documentation pattern:

```md
### Runtime environment

- Browser: uses native API when available.
- SSR: returns a safe fallback.
- Detection: import-time snapshot.
```

---

## **7.4 Document edge cases near the API**

A helper is not production-grade until its sharp edges are documented.

Examples from this module:

* `safeUrl()` allows empty strings.
* `timeSlice()` does not execute yielded values.
* `once()` primitive mode is global.
* `memoWeak()` primitive keys use `String(first)`.
* `delegate()` defaults to passive listeners.
* `hasDoc()` is an import-time snapshot.

---

# **8. Final Integration Boundaries**

## **8.1 What higher-level modules may rely on**

Higher-level RawNode Reactive modules may rely on:

* `timeSlice()` for cooperative generator-driven work
* `setHelpersPolicy()` / `getHelpersPolicy()` for shared scheduler defaults
* `escapeHtml()` / `escapeAttr()` for text/attribute escaping
* `safeUrl()` for baseline URL scheme filtering
* `on()` / `delegate()` for disposer-based event lifecycles
* `stableStringify()` for deterministic debug output
* `LRU()` / `Ring()` for bounded small caches and traces
* `isSignal()` as a shape heuristic

---

## **8.2 What higher-level modules should not assume**

Higher-level modules should not assume:

* `safeUrl()` enforces same-origin
* `escapeHtml()` sanitizes rich HTML
* `timeSlice()` executes yielded functions
* `withBudget()` chunks arbitrary synchronous work
* `hasDoc()` updates after import
* `idle` mode always uses real idle callbacks
* `delegate()` can call `preventDefault()` unless `{ passive: false }` is passed
* `memoWeak()` is collision-free for primitive keys

---

# **9. Final Production Checklist**

Use this checklist before publishing code that depends on `helpers.js`.

## **9.1 Scheduler**

* [ ] `setHelpersPolicy()` is configured once during bootstrap if defaults need changing.
* [ ] Long-running work uses generators or async generators.
* [ ] Generators yield frequently enough.
* [ ] UI work prefers `mode: "raf"`.
* [ ] Background work uses `mode: "idle"` only when best-effort behavior is acceptable.
* [ ] Heavy synchronous functions are not passed directly to `withBudget()` expecting magic chunking.

---

## **9.2 DOM**

* [ ] DOM code accounts for SSR.
* [ ] `on()` cleanup functions are stored and called.
* [ ] `delegate()` cleanup functions are stored and called.
* [ ] Delegated handlers that call `preventDefault()` pass `{ passive: false }`.
* [ ] Code does not expect `delegate()` to match the root itself.

---

## **9.3 Security**

* [ ] Untrusted text in HTML strings uses `escapeHtml()`.
* [ ] Attribute string values use `escapeAttr()`.
* [ ] URL attributes use `safeUrl()` at minimum.
* [ ] Same-origin or redirect-sensitive URLs use stricter wrappers.
* [ ] Debug output from `stableStringify()` is redacted when sensitive data is possible.

---

## **9.4 Caching**

* [ ] `LRU()` capacities are intentional.
* [ ] `Ring()` capacities are intentional.
* [ ] Caches holding sensitive data are cleared on session/user changes.
* [ ] `memoWeak()` is not used as an unbounded primitive-key cache.
* [ ] Object-key memoization is preferred when GC-friendly behavior matters.

---

## **9.5 Testing**

* [ ] SSR import test exists.
* [ ] DOM-present test exists if DOM helpers are used.
* [ ] `timeSlice()` behavior is tested with generators.
* [ ] URL allow-list behavior is tested.
* [ ] Event cleanup behavior is tested.
* [ ] Cache eviction/ring ordering is tested.
* [ ] `sleep()` abort behavior is tested only where `DOMException` exists or is polyfilled.

---

# **10. Final Module Summary**

`helpers.js` is a small module with an outsized role.

It gives RawNode Reactive a shared foundation for:

* **responsiveness**
  via `timeSlice()`, `withBudget()`, `raf()`, `idle()`, `microtask()`, and `nextFrame()`

* **safety**
  via `escapeHtml()`, `escapeAttr()`, and `safeUrl()`

* **SSR tolerance**
  via `hasDoc()`, `qs()`, `qsa()`, `on()`, `off()`, and `delegate()`

* **predictability**
  via `stableStringify()`, `shallowMerge()`, and `deepMergeShallowLeaf()`

* **bounded memory patterns**
  via `LRU()` and `Ring()`

* **integration heuristics**
  via `isPromise()`, `isNode()`, `isElement()`, and `isSignal()`

* **developer ergonomics**
  via `noop()`, `once()`, `assert()`, `sleep()`, `wait`, and `measure()`

Its core philosophy is:

```txt
Small primitives.
Clear behavior.
Safe fallbacks.
No dependencies.
No magic.
```

---

# **11. Closing Guidance**

When using `helpers.js`, keep three production rules in mind:

## **Rule 1 — Let generators define work boundaries**

`timeSlice()` cannot interrupt arbitrary CPU work. Your generator must yield.

```js
function* work(items) {
  for (const item of items) {
    process(item);
    yield;
  }
}
```

---

## **Rule 2 — Treat safety helpers as baseline protections**

`escapeHtml()` is not a sanitizer.

`safeUrl()` is not a complete URL policy.

Use stricter wrappers when your threat model requires them.

---

## **Rule 3 — Always clean up what you bind**

Prefer this:

```js
const stop = on(el, "click", handler);

// later
stop();
```

And this:

```js
const stopDelegation = delegate(root, "click", "button", handler);

// later
stopDelegation();
```

RawNode Reactive’s best integrations are predictable because setup and teardown are explicit.

---

# **12. End of helpers.js Documentation**

This chapter completes the production-grade documentation for:

```txt
resources/assets/js/reactive/libs/helpers.js
```

The module is now documented across:

* introduction and philosophy
* usage guidance
* mental model
* full API reference
* options/configuration
* recipes
* performance
* debugging
* security
* compatibility
* FAQ
* appendix
* testing
* versioning
* final production checklists

---

Reply: **“Begin Chapter 21”** to continue with optional addenda or module-specific cross-reference notes.
