# **RawNode Reactive — `bindings.js` Documentation**

## **CHAPTER 18 — Final Reference Map, Quality Gate & Publishing Checklist**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This final chapter gives you a **publication-ready reference map** for the `bindings.js` documentation set.

It is designed for:

* maintainers preparing official docs,
* developers reviewing the module before adoption,
* auditors checking whether the documentation matches the source,
* teams turning this module into part of a larger RawNode Reactive docs site.

By this point, the module has been documented from:

* purpose,
* mental model,
* APIs,
* configuration,
* recipes,
* performance,
* troubleshooting,
* security,
* compatibility,
* extensibility,
* built-in helper behavior,
* and production integration.

This chapter ties everything together into a final, practical map.

---

# **2. Module Identity**

## **2.1 Module**

```txt
resources/assets/js/reactive/libs/bindings.js
```

## **2.2 Public name**

```txt
RawNode Reactive Bindings
```

## **2.3 Role in RawNode Reactive**

`bindings.js` is the **programmatic DOM binding layer** of RawNode Reactive.

It connects:

```txt
reactive values
  → effects
  → scheduled DOM writes
  → browser DOM
```

It does this without a compiler, without a virtual DOM, and without external dependencies.

---

# **3. Final Export Reference**

The module exports exactly these public APIs:

| Export                | Category          | Purpose                                                      |
| --------------------- | ----------------- | ------------------------------------------------------------ |
| `bind`                | Unified binding   | Main overloaded binding entry point                          |
| `text`                | Built-in binder   | Bind text safely through `textContent`                       |
| `attr`                | Built-in binder   | Bind DOM attributes                                          |
| `prop`                | Built-in binder   | Bind DOM properties and form state                           |
| `classMap`            | Built-in binder   | Bind classes from string/array/Set/object                    |
| `styleMap`            | Built-in binder   | Bind inline styles from object/string/null                   |
| `dataset`             | Built-in binder   | Bind multiple `data-*` values                                |
| `aria`                | Built-in binder   | Bind ARIA attributes with boolean normalization              |
| `registerBinder`      | Extensibility     | Add or override binding keys                                 |
| `setBindingScheduler` | Configuration     | Configure scheduler mode, slice budget, and default priority |
| `useBindingsPlugin`   | Instrumentation   | Observe bind create/update/error/idle hooks                  |
| `postMeasure`         | Scheduling helper | Run a callback on the next animation-frame tick              |

---

# **4. Final `bind()` Routing Map**

`bind(el, key, source, opts?)` resolves keys in this order:

```txt
1. local custom binder registry
2. built-in shorthand keys
3. prefix routes
4. dataset / aria special routes
5. property-first fallback
6. attribute fallback
```

## **4.1 Key routing table**

| Key               | Behavior                                                        |
| ----------------- | --------------------------------------------------------------- |
| `"text"`          | routes to `text()`                                              |
| `"textContent"`   | routes to `text()`                                              |
| `"class"`         | routes to `classMap()`                                          |
| `"className"`     | routes to `classMap()`                                          |
| `"style"`         | routes to `styleMap()`                                          |
| `"attr:name"`     | routes to `attr(el, "name", ...)`                               |
| `"prop:name"`     | routes to `prop(el, "name", ...)`                               |
| `"dataset.foo"`   | writes `el.dataset.foo`                                         |
| `"aria.fooBar"`   | writes `aria-foo-bar` through `attr()`                          |
| `"aria-expanded"` | writes the ARIA attribute through `attr()`                      |
| any other key     | tries `el[key] = value`, then falls back to attribute semantics |

---

# **5. Final Source-Truth Behavioral Notes**

These are the most important “do not forget” facts from the module.

## **5.1 Binding updates are scheduled**

Modern bindings do **not** immediately write to the DOM inside the reactive effect.

They:

1. read the source,
2. enqueue a DOM write,
3. flush queued work later using the scheduler.

This is why immediate DOM reads after state changes may see old values.

---

## **5.2 Most binders return disposers**

The modern binding APIs return a cleanup function:

```js
const dispose = text(el, () => state.title());

dispose();
```

Calling the disposer stops the reactive effect.

It does not undo the last DOM mutation.

---

## **5.3 The legacy overload is special**

```js
const node = bind(() => "Hello");
```

This returns a `Text` node, not a disposer.

It directly uses `document.createTextNode`, so it is browser-only.

---

## **5.4 Text is safe by default**

`text()` writes through:

```js
node.textContent = ...
```

That means strings are not parsed as HTML.

Use this for untrusted user-facing text.

---

## **5.5 `innerHTML` is not protected**

The default `bind()` fallback prefers property assignment.

So this is possible:

```js
bind(el, "innerHTML", () => html);
```

That is powerful, but unsafe with untrusted content.

Production apps should block, sanitize, or explicitly isolate HTML binding behavior.

---

## **5.6 `aria()` and `attr("aria-*")` are not identical**

This matters:

```js
aria(button, () => ({ expanded: false }));
```

sets:

```html
aria-expanded="false"
```

But:

```js
attr(button, "aria-expanded", () => false);
```

removes the attribute.

Use `aria()` for accessibility state when explicit `"false"` is meaningful.

---

## **5.7 `prop("value")` preserves caret for text-like inputs**

For text-like inputs and textareas, `prop(el, "value", ...)` attempts to preserve:

* selection start,
* selection end,
* selection direction.

This makes reactive input updates less disruptive while typing.

---

## **5.8 `<select multiple>` array support is not active in current flow**

The source includes an intended `<select multiple>` array branch in `prop()`, but the earlier `name === "value"` return makes that branch unreachable in the current implementation.

Use:

* `directives.js` `r-model`, or
* a custom `registerBinder("prop:value", ...)` override

for multi-select array behavior.

---

# **6. Final Scheduler Reference**

## **6.1 Scheduler configuration**

```js
setBindingScheduler({
  mode: "microtask",
  sliceMs: 7,
  defaultPriority: "normal"
});
```

## **6.2 Scheduler options**

| Option            | Values                           | Meaning                           |
| ----------------- | -------------------------------- | --------------------------------- |
| `mode`            | `"microtask"`, `"raf"`, `"idle"` | How scheduled slices are queued   |
| `sliceMs`         | positive number                  | Approximate time budget per slice |
| `defaultPriority` | `"high"`, `"normal"`, `"low"`    | Default lane for new bindings     |

## **6.3 Priority lane order**

```txt
high → normal → low
```

High-priority work is drained before normal and low work in each slice.

## **6.4 Built-in priority defaults**

| Binder       | Default priority  |
| ------------ | ----------------- |
| `text()`     | high              |
| `classMap()` | low               |
| `styleMap()` | low               |
| `attr()`     | scheduler default |
| `prop()`     | scheduler default |
| `dataset()`  | scheduler default |
| `aria()`     | scheduler default |

---

# **7. Final Plugin Reference**

## **7.1 Plugin registration**

```js
const disposePlugin = useBindingsPlugin({
  onBindCreate(payload) {},
  onBindUpdate(payload) {},
  onBindError(error) {},
  onIdle(payload) {}
});
```

## **7.2 Plugin hooks**

| Hook           | Payload                               |
| -------------- | ------------------------------------- |
| `onBindCreate` | `{ el, key }`                         |
| `onBindUpdate` | `{ el, key, next, prev, durationMs }` |
| `onBindError`  | `error` only                          |
| `onIdle`       | `{ ts }`                              |

## **7.3 Plugin safety rule**

Plugin hooks are wrapped so they do not throw into the runtime.

That makes them good for instrumentation, but not good for enforcing hard invariants.

---

# **8. Final Extension Reference**

## **8.1 Register a custom binder**

```js
const unregister = registerBinder("money", (el, key, get, opts) => {
  return text(el, () => {
    const value = Number(get());
    return Number.isFinite(value) ? `$${value.toFixed(2)}` : "$0.00";
  }, opts);
});
```

## **8.2 Matcher forms**

| Matcher  | Meaning          |
| -------- | ---------------- |
| string   | exact key match  |
| `RegExp` | `test(key)`      |
| function | custom predicate |

## **8.3 Registry rule**

Custom binders are searched from newest to oldest.

That means:

```txt
last registered wins
```

---

# **9. Final Security Checklist**

Before shipping a bindings-heavy page, confirm:

* [ ] Untrusted strings use `text()`.
* [ ] `innerHTML` is blocked or explicitly sanitized.
* [ ] URL-bearing attributes are allowlisted.
* [ ] Event-handler attributes like `onclick` are not bound from user data.
* [ ] Raw style strings are not built from untrusted input.
* [ ] Sensitive values are not placed into `dataset` or ARIA attributes.
* [ ] Custom binders are reviewed like application code.
* [ ] Plugins are treated as trusted internal code.

---

# **10. Final Performance Checklist**

Before shipping:

* [ ] Important text/value updates use high or normal priority.
* [ ] Large class/style updates use low priority.
* [ ] `classMap()` is used for heavy class churn instead of repeated full replacement.
* [ ] `styleMap()` uses object maps when diffing is desired.
* [ ] Scheduler mode is chosen intentionally.
* [ ] Development logging plugins are disabled, sampled, or removed in production.
* [ ] Large maps/sets are bounded.
* [ ] Binding getters are cheap and avoid heavy repeated formatting.

---

# **11. Final Lifecycle Checklist**

For every component/view/widget using bindings:

* [ ] Store every disposer returned by `bind()`, `text()`, `attr()`, etc.
* [ ] Dispose bindings when the DOM subtree is removed.
* [ ] Remove native event listeners separately.
* [ ] Avoid mounting the same binding twice on the same node unless intended.
* [ ] During route changes, dispose the previous view before mounting the next one.
* [ ] During hydration/morphing, ensure stale nodes do not retain active effects.

---

# **12. Final Accessibility Checklist**

For accessible bindings:

* [ ] Use `aria()` for ARIA boolean state.
* [ ] Use `prop("disabled")` for disabled controls.
* [ ] Use `aria.controls` / `aria.expanded` for disclosure widgets.
* [ ] Use `aria.busy` for loading states when appropriate.
* [ ] Remove ARIA references when referenced elements no longer exist.
* [ ] Do not use `attr("aria-*", false)` when explicit `"false"` is required.

---

# **13. Minimal Production Starter**

This is a compact “sane default” starter for many applications:

```js
import {
  setBindingScheduler,
  registerBinder,
  attr,
  text,
  useBindingsPlugin
} from "./bindings.js";

setBindingScheduler({
  mode: "raf",
  sliceMs: 7,
  defaultPriority: "normal"
});

// Safer default: prevent accidental HTML injection.
registerBinder("innerHTML", (el, _key, get, opts) => {
  return text(el, () => String(get() ?? ""), opts);
});

// Basic URL hardening.
function safeUrl(value) {
  const s = String(value ?? "").trim();

  if (s.startsWith("/") || s.startsWith("#")) return s;
  if (s.startsWith("http://") || s.startsWith("https://")) return s;
  if (s.startsWith("mailto:") || s.startsWith("tel:")) return s;

  return "";
}

registerBinder(/^attr:(href|src|xlink:href)$/, (el, key, get, opts) => {
  return attr(el, key.slice(5), () => safeUrl(get()), opts);
});

// Development instrumentation.
if (location.hostname === "localhost") {
  useBindingsPlugin({
    onBindUpdate({ key, durationMs }) {
      if (durationMs > 12) {
        console.warn("[bindings:slow]", key, `${durationMs.toFixed(1)}ms`);
      }
    },
    onBindError(err) {
      console.error("[bindings:error]", err);
    }
  });
}
```

---

# **14. Final Recommended Usage Pattern**

The safest long-term pattern is:

```txt
create or claim DOM
  → create bindings
  → collect disposers
  → expose dispose()
  → call dispose() on unmount
```

Example:

```js
import { text, classMap, aria } from "./bindings.js";

export function mountPanel(root, state) {
  const disposers = [];

  disposers.push(text(root.querySelector("[data-title]"), () => state.title()));
  disposers.push(classMap(root, () => ({ open: state.open() })));
  disposers.push(aria(root, () => ({ hidden: !state.open() })));

  return () => {
    for (const dispose of disposers) {
      try { dispose(); } catch {}
    }
  };
}
```

---

# **15. Documentation Quality Gate**

This documentation set includes:

| Requirement                   | Status     |
| ----------------------------- | ---------- |
| Table of contents             | ✅ Complete |
| Introduction and philosophy   | ✅ Complete |
| When to use / not use         | ✅ Complete |
| Mental model and internals    | ✅ Complete |
| Quick start                   | ✅ Complete |
| Full API reference            | ✅ Complete |
| Options tables                | ✅ Complete |
| Configuration deep dive       | ✅ Complete |
| ≥8 real-world recipes         | ✅ Complete |
| Performance section           | ✅ Complete |
| Debugging and troubleshooting | ✅ Complete |
| Security and safety notes     | ✅ Complete |
| Compatibility notes           | ✅ Complete |
| FAQ with ≥8 questions         | ✅ Complete |
| Reference appendix            | ✅ Complete |
| Production integration guide  | ✅ Complete |

---

# **16. Final Summary**

`bindings.js` is a compact but production-capable module that provides:

* a unified binding router,
* explicit built-in helpers,
* cooperative non-blocking scheduling,
* priority lanes,
* plugin instrumentation,
* local binder overrides,
* safe text rendering,
* caret-preserving input value updates,
* diffed class/style/dataset/ARIA maps,
* and a no-build global bridge.

Its strength is precision.

It does not try to own your whole UI. It gives you the low-level tools to connect reactive state to real DOM nodes safely, efficiently, and deliberately.

Used with good lifecycle discipline, `bindings.js` becomes one of the most practical foundations in RawNode Reactive: a small bridge between signals and the browser, built for real production surfaces.

---

## **CHAPTER 18 COMPLETE ✅**

Reply: **“Begin Chapter 19”** to continue.
