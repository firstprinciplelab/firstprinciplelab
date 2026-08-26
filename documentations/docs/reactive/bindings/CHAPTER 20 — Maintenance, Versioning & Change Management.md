# **RawNode Reactive — `bindings.js` Documentation**

## **CHAPTER 20 — Maintenance, Versioning & Change Management**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter is for maintainers, framework authors, and teams extending `bindings.js` over time.

`bindings.js` is small enough to audit directly, but it is also central enough that small changes can affect:

* hydration behavior,
* directive interoperability,
* scheduler timing,
* accessibility state,
* form input behavior,
* custom binder overrides,
* and production performance.

This chapter explains how to evolve the module safely without breaking applications that rely on its current behavior.

---

# **2. What Counts as a Breaking Change?**

Because `bindings.js` is a low-level DOM binding primitive, a “breaking change” is not only an API rename.

A change is breaking if it alters observable behavior such as:

* when DOM updates happen,
* whether attributes are removed or retained,
* whether values are stringified,
* what plugin hooks receive,
* whether a binding returns a disposer,
* whether a custom binder wins over a built-in binder,
* or whether a previously safe path becomes unsafe.

---

## **2.1 Breaking change examples**

| Change                                            | Why it is breaking                                          |
| ------------------------------------------------- | ----------------------------------------------------------- |
| Renaming an export                                | Existing imports fail                                       |
| Changing `bind()` routing precedence              | Custom binders or built-ins may resolve differently         |
| Making updates synchronous                        | Apps relying on scheduled/non-blocking behavior may break   |
| Changing `attr(false)` from “remove” to `"false"` | Attribute semantics change                                  |
| Changing `aria(false)` from `"false"` to removal  | Accessibility state changes                                 |
| Removing the legacy `bind(fn)` overload           | Existing Text-node patterns break                           |
| Changing plugin payload shapes                    | Devtools/telemetry integrations break                       |
| Making plugin errors throw                        | Previously safe instrumentation can crash apps              |
| Auto-disposing on DOM removal                     | Could stop bindings unexpectedly in detached-but-reused DOM |

---

## **2.2 Non-breaking change examples**

| Change                                    | Why it is usually safe                      |
| ----------------------------------------- | ------------------------------------------- |
| Adding a new export                       | Existing imports keep working               |
| Adding a new optional scheduler mode      | Existing modes are unchanged                |
| Adding a new plugin hook                  | Existing plugins are unaffected             |
| Improving internal chunking               | Public behavior remains equivalent          |
| Adding guards around browser constructors | Safer in SSR/tests if behavior remains same |
| Adding documentation comments             | No runtime behavior change                  |

---

# **3. Public Contract That Should Remain Stable**

The following behaviors should be treated as the module’s public contract.

## **3.1 Export contract**

The following exports should remain available unless a major version explicitly removes them:

```js
bind
text
attr
prop
classMap
styleMap
dataset
aria
registerBinder
setBindingScheduler
useBindingsPlugin
postMeasure
```

---

## **3.2 Disposer contract**

Modern binding helpers return a disposer:

```js
const dispose = text(el, () => "Hello");
dispose();
```

Maintainers should preserve:

* return type: function,
* idempotent-friendly behavior,
* no required arguments,
* no DOM rollback requirement.

A disposer should stop future reactive updates. It does not need to undo the last DOM mutation.

---

## **3.3 Scheduler contract**

Bindings should remain scheduled and cooperative.

The core idea should stay stable:

```txt
effect reads source
  → scheduler queues DOM work
  → scheduler drains work by priority lane
  → DOM apply happens later
```

Avoid changing this into synchronous DOM writes unless introducing a clearly named new API.

---

## **3.4 Plugin safety contract**

Plugin hooks should remain safe:

```txt
plugin errors must not break the binding runtime
```

This is important because plugins are commonly used for development overlays, logging, metrics, and diagnostics.

---

# **4. Recommended Versioning Policy**

A practical semantic versioning policy for `bindings.js`:

## **4.1 Patch version**

Use a patch bump for:

* internal bug fixes,
* typo fixes,
* safer guards,
* documentation corrections,
* performance improvements that preserve behavior,
* fixing swallowed edge cases without changing public semantics.

Example:

```txt
1.2.3 → 1.2.4
```

---

## **4.2 Minor version**

Use a minor bump for:

* new binding helpers,
* new plugin hooks,
* new scheduler options,
* new supported key prefixes,
* new optional behavior behind defaults.

Example:

```txt
1.2.3 → 1.3.0
```

---

## **4.3 Major version**

Use a major bump for:

* changed binding semantics,
* changed scheduler timing guarantees,
* changed plugin payloads,
* removed exports,
* changed custom binder precedence,
* changed null/false/true behavior,
* changed legacy overload behavior.

Example:

```txt
1.2.3 → 2.0.0
```

---

# **5. Change Management Checklist**

Before modifying `bindings.js`, run through this checklist.

## **5.1 API surface checklist**

* [ ] Are all existing exports still present?
* [ ] Do all existing functions still accept the same argument order?
* [ ] Do all modern binders still return disposers?
* [ ] Does `bind(fn)` still return a `Text` node?
* [ ] Does `registerBinder()` still return an unregister function?
* [ ] Does `useBindingsPlugin()` still return an unregister function?

---

## **5.2 Behavior checklist**

* [ ] Does `text()` still write through `textContent`?
* [ ] Does `attr()` still remove on `null`, `undefined`, and `false`?
* [ ] Does `prop("checked")` still sync property and attribute?
* [ ] Does `prop("disabled")` still sync property and attribute?
* [ ] Does `prop("value")` still preserve caret for text-like inputs?
* [ ] Does `classMap()` still diff and chunk updates?
* [ ] Does `styleMap()` still remove omitted previous keys?
* [ ] Does `dataset()` still remove missing previous keys?
* [ ] Does `aria()` still convert booleans to `"true"` / `"false"`?

---

## **5.3 Scheduler checklist**

* [ ] Does `setBindingScheduler()` still accept `"microtask"`?
* [ ] Does it still accept `"raf"`?
* [ ] Does `"idle"` still require `requestIdleCallback`?
* [ ] Are lanes still ordered high → normal → low?
* [ ] Is `sliceMs` still positive-only?
* [ ] Does `onIdle` still fire when queues drain?
* [ ] Are scheduled task errors still contained?

---

## **5.4 Extensibility checklist**

* [ ] Does the local binder registry still run before built-ins?
* [ ] Does “last registered wins” still hold?
* [ ] Do string matchers still use exact match?
* [ ] Do RegExp matchers still call `.test(key)`?
* [ ] Do function matchers still receive the key?
* [ ] Does unregistering a binder remove only that binder record?

---

# **6. Migration Guide Patterns**

This section gives maintainers a pattern for documenting future changes.

---

## **6.1 If changing plugin payloads**

Suppose a future version fixes `onBindError` to pass context:

```js
onBindError({ err, el, key })
```

That would be useful, but it changes the current payload shape.

Recommended migration path:

```js
// Future-compatible plugin style
useBindingsPlugin({
  onBindError(payload) {
    const err = payload && payload.err ? payload.err : payload;
    const key = payload && payload.key;

    console.error("[bindings:error]", key || "(unknown)", err);
  }
});
```

Documentation should say:

```txt
In versions before X.Y.Z, onBindError receives the thrown error directly.
In X.Y.Z and later, onBindError receives an object: { err, el, key }.
Use the compatibility pattern above if supporting both.
```

---

## **6.2 If fixing `<select multiple>` in `prop("value")`**

The current implementation contains an intended multi-select branch that is not reachable because an earlier `name === "value"` branch returns first.

A future fix could change behavior so arrays select matching options.

That is probably a **minor or major change**, depending on how many apps rely on the current stringification behavior.

Recommended migration note:

```txt
Before X.Y.Z:
prop(selectMultiple, "value", () => ["a", "b"]) stringified the array.

Starting in X.Y.Z:
for <select multiple>, array values select matching options.
```

Add regression tests for:

```js
prop(select, "value", () => ["a", "b"]);
```

---

## **6.3 If adding a safe `html()` helper**

If a future version adds:

```js
html(el, src, opts?)
```

maintainers should clearly define:

* escaped-by-default or unsafe-by-default,
* how unsafe HTML is declared,
* whether it uses `innerHTML`,
* whether it sanitizes,
* whether it integrates with scheduler/plugins,
* what the nullish behavior is.

Recommended safe contract:

```txt
html() should escape by default unless given an explicit unsafe wrapper.
```

Avoid silently making `bind(el, "html", ...)` unsafe.

---

# **7. Refactoring Guidelines**

## **7.1 Keep `mountReactive()` small**

`mountReactive()` is the core internal engine.

It should stay focused on:

* plugin create hook,
* effect creation,
* scheduled apply,
* plugin update/error hooks,
* disposer return.

Avoid adding binder-specific behavior inside it.

Good:

```txt
mountReactive handles lifecycle and scheduling.
binders handle DOM semantics.
```

Bad:

```txt
mountReactive knows about class/style/value/ARIA behavior.
```

---

## **7.2 Keep DOM semantics in helper functions**

DOM-specific rules belong close to the public helper:

* `text()` owns text semantics.
* `attr()` owns attribute semantics.
* `prop()` owns property semantics.
* `classMap()` owns class diffing.
* `styleMap()` owns style diffing.
* `dataset()` owns dataset diffing.
* `aria()` owns ARIA normalization.

This makes the module easier to audit.

---

## **7.3 Keep scheduler concerns separate**

The scheduler should not know what kind of DOM work it is running.

It should only know:

* queue,
* lane,
* mode,
* budget,
* drain order,
* idle notification.

This keeps scheduling reusable across all binders.

---

## **7.4 Preserve zero-dependency behavior**

Do not add external dependencies for:

* sanitization,
* scheduling,
* class manipulation,
* object diffing,
* plugin management.

If a feature requires a heavy dependency, prefer:

* an optional external integration,
* a custom binder,
* or app-level policy.

---

# **8. Documentation Maintenance Rules**

Whenever the source changes, update docs in this order:

1. **API Reference**

   * signatures,
   * parameters,
   * return values,
   * side effects.

2. **Options Tables**

   * scheduler options,
   * per-binding options,
   * new defaults.

3. **Behavior Sections**

   * nullish values,
   * boolean semantics,
   * stringification,
   * scheduling behavior.

4. **Recipes**

   * update examples that use changed behavior.

5. **Troubleshooting**

   * add new known quirks or remove fixed ones.

6. **Security**

   * document new sinks or newly safe behavior.

7. **Testing**

   * add regression tests for every changed behavior.

---

# **9. Deprecation Template**

Use this template when deprecating behavior.

````md
> Deprecation Notice
>
> `oldBehavior` is deprecated as of version X.Y.Z.
>
> It will continue to work until version A.B.C.
>
> Use `newBehavior` instead.
>
> Migration:
>
> ```js
> // before
> oldBehavior(...)
>
> // after
> newBehavior(...)
> ```
````

Example:

```md
> Deprecation Notice
>
> Binding raw `innerHTML` through default `bind()` is discouraged.
>
> Prefer a registered safe `html` binder or explicit sanitizer policy.
```

---

# **10. Changelog Entry Template**

Use a consistent changelog format.

```md
## X.Y.Z — YYYY-MM-DD

### Added
- Added ...

### Changed
- Changed ...

### Fixed
- Fixed ...

### Deprecated
- Deprecated ...

### Security
- Hardened ...

### Migration Notes
- If you use ..., update to ...
```

Example:

```md
## 1.4.0 — 2026-04-22

### Added
- Added explicit `html()` helper with escaped-by-default behavior.

### Fixed
- Fixed `<select multiple>` array handling in `prop("value")`.

### Security
- Added documentation for URL attribute hardening.

### Migration Notes
- Apps relying on array stringification in multi-select value bindings should update tests.
```

---

# **11. Maintainer Test Matrix**

Before release, run tests across:

| Environment                            | Why                                                               |
| -------------------------------------- | ----------------------------------------------------------------- |
| Modern Chromium browser                | Baseline browser behavior                                         |
| Firefox                                | Attribute/style/class edge differences                            |
| Safari/WebKit                          | Selection/caret and scheduler nuances                             |
| DOM shim tests                         | CI compatibility                                                  |
| SSR import smoke test                  | Ensures module import does not immediately touch DOM unexpectedly |
| No `requestIdleCallback` environment   | Confirms idle fallback behavior                                   |
| No `requestAnimationFrame` environment | Confirms fallback path                                            |

---

# **12. Suggested Release Checklist**

Before publishing a new release:

* [ ] Run unit tests.
* [ ] Run browser QA.
* [ ] Verify no new external dependencies.
* [ ] Verify exports match documented exports.
* [ ] Verify global namespace still publishes expected APIs.
* [ ] Verify scheduler defaults.
* [ ] Verify plugin hooks.
* [ ] Verify custom binder precedence.
* [ ] Verify security-sensitive examples.
* [ ] Update changelog.
* [ ] Update documentation chapters touched by the change.
* [ ] Add migration notes for changed behavior.

---

# **13. Compatibility Promises Worth Preserving**

These are especially important to preserve because application code may depend on them subtly.

## **13.1 `text()` remains safe**

Do not change `text()` to use HTML parsing.

It should continue to write text only.

---

## **13.2 `aria()` remains explicit**

Do not change ARIA booleans to attribute removal without a major-version migration.

Accessibility state often depends on explicit `"false"`.

---

## **13.3 Plugin hooks remain non-throwing**

Instrumentation should not be able to crash the app.

If a strict plugin mode is ever added, it should be opt-in.

---

## **13.4 Custom binder precedence remains stable**

The extension model relies on:

```txt
local binder first
last registered wins
```

Changing that would break hardening policies and custom conventions.

---

## **13.5 Scheduler remains cooperative**

The module’s production value depends on non-blocking updates.

Synchronous updates could be provided as an explicit opt-in, but should not replace the current default.

---

# **14. Known Technical Debt Register**

A useful maintainer practice is to keep known quirks visible.

For the current implementation, track at least:

| Item                                               | Status            | Suggested action                                     |
| -------------------------------------------------- | ----------------- | ---------------------------------------------------- |
| `onBindError` lacks context payload                | Known quirk       | Fix with backward-compatible payload handling        |
| `<select multiple>` array branch unreachable       | Known quirk       | Move multi-select branch before generic value branch |
| Legacy `bind(fn)` has no disposer                  | Legacy behavior   | Document clearly; avoid changing without migration   |
| `classMap()` invalid class tokens can be swallowed | Known behavior    | Add dev-mode validation option if desired            |
| `styleMap()` uses raw keys in `setProperty()`      | Known behavior    | Document kebab-case recommendation                   |
| `idle` mode depends on `requestIdleCallback`       | Platform behavior | Keep documented fallback notes                       |

---

# **15. Future Enhancement Ideas**

These are optional future ideas, not current API.

Mark them clearly in future docs if implemented.

## **15.1 Optional dev warnings**

Potential dev-only warnings:

* binding `innerHTML`,
* binding `attr:on*`,
* invalid class tokens,
* missing disposer in development scopes,
* `prop("value")` on multi-select with array before fix.

## **15.2 Richer error payloads**

Future shape:

```js
onBindError({
  err,
  el,
  key,
  phase: "apply"
});
```

Backward-compatible handling should support both old and new shapes.

## **15.3 Optional queue inspection**

For devtools only:

```js
getBindingSchedulerSnapshot()
```

Potential payload:

```js
{
  scheduled: true,
  queues: {
    high: 1,
    normal: 4,
    low: 20
  },
  mode: "raf",
  sliceMs: 7
}
```

This is not part of the current API.

## **15.4 First-class safe HTML helper**

Potential API:

```js
html(el, src, opts?)
htmlUnsafe(value)
```

If added, the documentation must make the safety model explicit.

---

# **16. Chapter Summary**

Maintaining `bindings.js` well means preserving its core promises:

* small API,
* zero dependencies,
* scheduled DOM writes,
* explicit cleanup,
* safe text rendering,
* predictable attribute/property semantics,
* plugin observability,
* custom binder override power.

The safest maintenance strategy is:

```txt
change deliberately
  → document behavior
  → test public semantics
  → preserve extension contracts
  → publish migration notes
```

A small module can still have a large blast radius. Treat `bindings.js` as infrastructure, not as a throwaway helper.

---

## **CHAPTER 20 COMPLETE ✅**

Reply: **“Begin Chapter 21”** to continue.
