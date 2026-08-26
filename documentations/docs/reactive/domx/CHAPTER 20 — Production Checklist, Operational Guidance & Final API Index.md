# **RawNode Reactive — `resources/assets/js/reactive/libs/domx.js` Documentation**

## **CHAPTER 20 — Production Checklist, Operational Guidance & Final API Index**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **20.1 Purpose of This Final Chapter**

This chapter is the **production-readiness checklist** for DomX.

Use it before shipping DomX into a real RawNode Reactive application, a progressively enhanced server-rendered page, a CMS/WordPress-style environment, or a standalone browser module.

It summarizes:

* Recommended production setup
* Safe defaults to preserve
* Cleanup rules to enforce
* Scheduler presets
* Plugin safety rules
* Deployment constraints
* Final API index
* Final “do / don’t” operational guidance

---

# **20.2 Production Bootstrap Template**

A practical DomX app usually starts by configuring:

1. Scheduler behavior
2. Pipeline behavior
3. Optional auto-dispose
4. Instrumentation / plugins
5. DOM-ready initialization

```js
import $, {
  domx,
  configureDomxScheduler,
  configureDomxPipeline,
  configureDomxAutoDispose,
  on,
  use,
} from "./domx.js";

// 1. Cooperative scheduling for large work
configureDomxScheduler({
  mode: "raf",
  sliceMs: 7,
});

// 2. Layout read/write pipeline
configureDomxPipeline({
  mode: "raf",
  sliceMs: 7,
});

// 3. Optional leak protection for external DOM removals
configureDomxAutoDispose({
  enabled: true,
  root: document.documentElement,
  subtree: true,
});

// 4. Optional production-safe instrumentation
use({
  install(domx) {
    const offErrorLike = domx.on("directive:error", (meta) => {
      console.warn("[DomX directive error]", meta);
    });

    return () => offErrorLike();
  },
});

// 5. DOM-ready app boot
$(() => {
  $("#app").addClass("is-ready");
});
```

> **Tip**
> If your app does not remove DOM nodes outside DomX, auto-dispose can stay disabled. If you use morphing, hydration swaps, raw `innerHTML`, third-party widgets, or router outlet replacement, enable it.

---

# **20.3 Recommended Production Presets**

DomX exposes **two scheduler systems**:

* `configureDomxScheduler()` for cooperative time-sliced work
* `configureDomxPipeline()` for measure/mutate layout batching

They are intentionally separate.

---

## **20.3.1 General UI App Preset**

Best for most interactive apps.

```js
configureDomxScheduler({
  mode: "raf",
  sliceMs: 7,
});

configureDomxPipeline({
  mode: "raf",
  sliceMs: 7,
});
```

### Why this works well

* `raf` aligns work with browser painting.
* `sliceMs: 7` keeps work below a typical frame budget.
* The pipeline runs reads before writes.

---

## **20.3.2 Large Data / Background Rendering Preset**

Use this when list reconciliation or cleanup may be heavy and not immediately visible.

```js
configureDomxScheduler({
  mode: "idle",
  sliceMs: 10,
});

configureDomxPipeline({
  mode: "raf",
  sliceMs: 7,
});
```

### Why this works well

* Long cooperative work yields into idle time where supported.
* Layout work still uses `raf`, because visual reads/writes should remain paint-aware.

> **Note**
> `idle` depends on `requestIdleCallback`. If unavailable, helpers fall back to a safer scheduling path.

---

## **20.3.3 Test / Deterministic Preset**

Use this in automated tests.

```js
configureDomxScheduler({
  mode: "microtask",
  sliceMs: 1,
});

configureDomxPipeline({
  mode: "microtask",
  sliceMs: 1,
});

configureDomxAutoDispose({
  enabled: false,
});
```

### Why this works well

* Microtasks are easier to flush deterministically.
* Auto-dispose is disabled unless the test explicitly targets MutationObserver cleanup.
* `sliceMs: 1` makes chunking behavior easier to observe in tests.

---

# **20.4 Production Safety Checklist**

Before shipping, confirm each item.

---

## **20.4.1 HTML Safety**

| Check                                | Recommended production rule                                 |
| ------------------------------------ | ----------------------------------------------------------- |
| `.html(value)`                       | Use normally; it is safe by default because it writes text. |
| `.htmlUnsafe(value)`                 | Use only for trusted or sanitized HTML.                     |
| `.html(value, { unsafe:true })`      | Treat as privileged HTML injection.                         |
| `.bindHtml(getter, { unsafe:true })` | Always provide `sanitize` for user-influenced content.      |
| `.append(string)`                    | Safe by default: inserts Text node.                         |
| `.append(string, { unsafe:true })`   | Treat as HTML injection.                                    |
| `.wrap(string)`                      | Treat as unsafe HTML parsing. Prefer a real wrapper node.   |

### Safer wrapper pattern

```js
const wrapper = document.createElement("div");
wrapper.className = "card-shell";

$(".card").wrap(wrapper);
```

### Avoid this with untrusted input

```js
$(".card").wrap(userProvidedWrapperHtml);
```

---

## **20.4.2 URL Safety**

DomX does not sanitize URL-bearing attributes.

Use an allow-list function for:

* `href`
* `src`
* `action`
* `formaction`
* `poster`
* any app-specific URL attribute

```js
import { safeUrl } from "./helpers.js";

$("a.profile").attr("href", safeUrl(userProfileUrl, "about:blank"));
```

Reactive version:

```js
$("a.profile").bindAttr("href", () => safeUrl(profileUrl(), "about:blank"));
```

---

## **20.4.3 Cleanup Safety**

| Situation                                   | Recommended action                                  |
| ------------------------------------------- | --------------------------------------------------- |
| Removing a DomX-managed node                | Use `$(node).remove()`                              |
| Keeping node but stopping effects/listeners | Use `$(node).dispose()`                             |
| Clearing a container completely             | Use `.empty()`                                      |
| Replacing an element with `.replaceWith()`  | Call `.dispose()` first if root cleanups matter     |
| External renderer removes nodes             | Enable `configureDomxAutoDispose({ enabled:true })` |
| Custom timers/observers/web sockets         | Register cleanup with `.cleanup(fn)`                |

### Safe replacement pattern

```js
const old = $("#panel");

old.dispose();
old.replaceWith(newPanelElement);
```

### External removal protection

```js
configureDomxAutoDispose({
  enabled: true,
  root: document.querySelector("#app"),
  subtree: true,
});
```

---

# **20.5 Production Performance Checklist**

## **20.5.1 Use the right DOM update primitive**

| Need                   | Preferred DomX API                              |
| ---------------------- | ----------------------------------------------- |
| Plain text             | `.text(value)`                                  |
| Reactive text          | `.bindText(getter)`                             |
| Attribute              | `.attr(name, value)`                            |
| Reactive attribute     | `.bindAttr(name, getter)`                       |
| Style object           | `.css(object)`                                  |
| Reactive style object  | `.bindStyle(getter)`                            |
| Class toggles          | `.addClass()`, `.removeClass()`, `.bindClass()` |
| Form state             | `.model(signal)`                                |
| Large reactive list    | `.bindList(getter, opts)`                       |
| Layout reads/writes    | `measure()` + `mutate()`                        |
| Heavy per-element work | `.batch(fn)`                                    |

---

## **20.5.2 Avoid hot-path HTML replacement**

Prefer this:

```js
$("#title").bindText(() => article().title);
$("#summary").bindText(() => article().summary);
```

Avoid this in frequently updating UI:

```js
$("#article").htmlUnsafe(renderArticleHtml(article()));
```

Unsafe HTML replacement causes more work:

* descendant cleanup scans
* HTML parsing
* DOM replacement
* potential layout invalidation
* higher XSS risk

---

## **20.5.3 Keep plugin hooks light**

Hooks like `onUpdate(el)` may fire often.

Good:

```js
use({
  onUpdate(el) {
    el.dataset.dxUpdated = "1";
  },
});
```

Risky:

```js
use({
  onUpdate(el) {
    // Avoid forced layout and heavy sync work here.
    const rect = el.getBoundingClientRect();
    expensiveAnalyticsCall(rect);
  },
});
```

Better:

```js
use({
  onUpdate(el) {
    domx.measure(() => el.getBoundingClientRect()).then((rect) => {
      queueMicrotask(() => {
        // lightweight async reporting
        console.log("updated rect", rect);
      });
    });
  },
});
```

---

# **20.6 Production Plugin Checklist**

DomX plugins are powerful, but they are trusted code.

## **20.6.1 Plugin rules**

| Rule                                            | Why                                                          |
| ----------------------------------------------- | ------------------------------------------------------------ |
| Keep hooks fast                                 | Hooks run inside DomX operation flow.                        |
| Do not throw intentionally                      | DomX swallows errors, so throwing does not enforce policy.   |
| Return uninstallers from `install()`            | Ensures bus listeners are cleaned.                           |
| Avoid global method name collisions             | Prototype extensions are page-global.                        |
| Register cleanup for per-element resources      | Prevents memory leaks.                                       |
| Do not rely on plugins for security enforcement | Plugins observe; they do not reliably block unsafe behavior. |

---

## **20.6.2 Production-safe plugin skeleton**

```js
import { use } from "./domx.js";

export function installDomxPlugin() {
  return use({
    install(domx) {
      const offHtml = domx.on("htmlUnsafe:start", (ctx) => {
        console.warn("[DomX] unsafe HTML path used", ctx);
      });

      return () => {
        offHtml();
      };
    },

    onUpdate(el) {
      // Keep this small and safe.
      el.dataset.dxUpdated = "1";
    },

    uninstall(domx) {
      // Optional additional teardown.
    },
  });
}
```

---

# **20.7 Final Public API Index**

This section gives a compact final index of the confirmed DomX public API.

---

## **20.7.1 Module-level exports**

| Export                     | Kind           | Purpose                                        |
| -------------------------- | -------------- | ---------------------------------------------- |
| default `$`                | function       | Select/wrap elements or run DOM-ready callback |
| `$`                        | function       | Named selector export                          |
| `DomX`                     | class          | Chainable DOM collection                       |
| `domx`                     | object         | Shared namespace for policy, helpers, plugins  |
| `configureDomxScheduler`   | function       | Configure cooperative scheduling policy        |
| `configureDomxAutoDispose` | function       | Enable/disable MutationObserver cleanup        |
| `configureDomxPipeline`    | function       | Configure measure/mutate pipeline              |
| `measure`                  | function       | Queue layout/read tasks                        |
| `mutate`                   | function       | Queue DOM/write tasks                          |
| `flushDomxPipeline`        | async function | Flush measure/mutate queues                    |
| `on`                       | function       | Subscribe to DomX bus events                   |
| `off`                      | function       | Unsubscribe from DomX bus events               |
| `emit`                     | function       | Emit DomX bus event                            |
| `use`                      | function       | Install plugin                                 |
| `directivePhase`           | function       | Emit directive lifecycle event                 |

---

## **20.7.2 DomX namespace properties**

| Property                    | Meaning                              |
| --------------------------- | ------------------------------------ |
| `domx.policy`               | Cooperative scheduler state          |
| `domx.configureScheduler`   | Alias for `configureDomxScheduler`   |
| `domx.on`                   | Bus subscribe                        |
| `domx.off`                  | Bus unsubscribe                      |
| `domx.emit`                 | Bus emit                             |
| `domx.autoDispose`          | Auto-dispose state object            |
| `domx.configureAutoDispose` | Alias for `configureDomxAutoDispose` |
| `domx.pipeline`             | Pipeline policy state                |
| `domx.configurePipeline`    | Alias for `configureDomxPipeline`    |
| `domx.flushPipeline`        | Alias for `flushDomxPipeline`        |
| `domx.measure`              | Alias for `measure`                  |
| `domx.mutate`               | Alias for `mutate`                   |
| `domx.directive`            | Alias for `directivePhase`           |
| `domx.$`                    | Selector helper                      |
| `domx.DomX`                 | Collection class                     |
| `domx.use`                  | Plugin installer                     |

---

## **20.7.3 DomX instance categories**

### Selection & traversal

| Method                         | Purpose                             |
| ------------------------------ | ----------------------------------- |
| `.get(i)`                      | Return element at index             |
| `.first()`                     | First element as DomX               |
| `.last()`                      | Last element as DomX                |
| `.eq(i)`                       | Element at index as DomX            |
| `.each(fn)`                    | Iterate elements                    |
| `.map(fn)`                     | Map elements to array               |
| `.filter(fn)`                  | Filter collection                   |
| `.find(sel)` / `.findAll(sel)` | Descendant selector                 |
| `.closest(sel)`                | Closest ancestor match              |
| `.children(sel?)`              | Child elements, optionally filtered |
| `.parent()`                    | Parent elements                     |

### Lifecycle

| Method         | Purpose                            |
| -------------- | ---------------------------------- |
| `.cleanup(fn)` | Register disposer                  |
| `.dispose()`   | Run cleanup for root + descendants |

### Content

| Method                     | Purpose                          |
| -------------------------- | -------------------------------- |
| `.text(v?)`                | Get/set textContent              |
| `.html(v?, opts?)`         | Get/set content, safe by default |
| `.htmlUnsafe(v)`           | Set unsafe HTML                  |
| `.bindHtml(getter, opts?)` | Reactive HTML/text binding       |

### Attributes, props, data, ARIA

| Method              | Purpose                         |
| ------------------- | ------------------------------- |
| `.attr(name, val?)` | Get/set attribute               |
| `.attr(object)`     | Set multiple attributes         |
| `.removeAttr(name)` | Remove attribute                |
| `.prop(name, val?)` | Get/set property                |
| `.data(name, val?)` | Get/set dataset property        |
| `.data(object)`     | Set multiple dataset properties |
| `.aria(name, val?)` | Get/set ARIA attribute          |
| `.aria(object)`     | Set multiple ARIA attributes    |

### Styles & classes

| Method                   | Purpose                            |
| ------------------------ | ---------------------------------- |
| `.css(name, val?)`       | Get computed style / set style     |
| `.css(object)`           | Set multiple style properties      |
| `.cssVar(name, val?)`    | Get/set CSS custom property        |
| `.cssVar(object)`        | Set multiple CSS custom properties |
| `.addClass(c)`           | Add class/classes                  |
| `.removeClass(c)`        | Remove class/classes               |
| `.toggleClass(c, force)` | Force class on/off                 |
| `.hasClass(c)`           | Check first element class          |

### Geometry & animation

| Method                         | Purpose                     |
| ------------------------------ | --------------------------- |
| `.rect()`                      | First element bounding rect |
| `.clone(deep?)`                | Clone collection            |
| `.animate(keyframes, options)` | Web Animations API wrapper  |

### Values

| Method     | Purpose                          |
| ---------- | -------------------------------- |
| `.val(v?)` | Get/set form value-like property |

### DOM insertion/removal

| Method                   | Purpose                           |
| ------------------------ | --------------------------------- |
| `.append(x, opts?)`      | Append content                    |
| `.prepend(x, opts?)`     | Prepend content                   |
| `.before(x, opts?)`      | Insert before each element        |
| `.after(x, opts?)`       | Insert after each element         |
| `.replaceWith(x, opts?)` | Replace each element              |
| `.wrap(wrapper)`         | Wrap each element                 |
| `.unwrap()`              | Remove parent wrapper             |
| `.empty()`               | Cleanup + clear content           |
| `.remove()`              | Cleanup + remove node             |
| `.appendTo(target)`      | Append collection into target(s)  |
| `.prependTo(target)`     | Prepend collection into target(s) |

### Events

| Method                                      | Purpose                         |
| ------------------------------------------- | ------------------------------- |
| `.on(types, handler, opts?)`                | Add event listener(s)           |
| `.off(types, handler, opts?)`               | Remove event listener(s)        |
| `.once(type, handler, opts?)`               | Add once listener               |
| `.delegate(selector, type, handler, opts?)` | Delegated event listener        |
| `.onClickOutside(handler)`                  | Document click outside detector |
| `.onIntersect(enter, exitOrOpts?, opts?)`   | IntersectionObserver binding    |
| `.trigger(type, detail?)`                   | Dispatch CustomEvent            |

### Reactive bindings

| Method                     | Purpose                          |
| -------------------------- | -------------------------------- |
| `.bindText(sig)`           | Reactive textContent             |
| `.bindAttr(name, sig)`     | Reactive attribute               |
| `.bindProp(name, sig)`     | Reactive property                |
| `.bindClass(sigOrObj)`     | Reactive/static class map        |
| `.bindStyle(sig)`          | Reactive style object            |
| `.show(sig, display?)`     | Reactive display toggling        |
| `.model(sig, opts?)`       | Two-way form binding             |
| `.bindList(getter, opts?)` | Keyed cooperative list rendering |

### Miscellaneous

| Method                    | Purpose                              |
| ------------------------- | ------------------------------------ |
| `.toggle(show, display?)` | Imperative display toggle            |
| `.focus(opts?)`           | Focus elements                       |
| `.scrollIntoView(opts?)`  | Scroll elements into view            |
| `.pipe(fn)`               | Chain composition hook               |
| `.batch(fn)`              | Time-sliced per-element processing   |
| `.measure(fn)`            | Instance alias to module `measure()` |
| `.mutate(fn)`             | Instance alias to module `mutate()`  |

---

# **20.8 Final Event Index**

| Event                                 | Emitted by                             | Payload                                     |
| ------------------------------------- | -------------------------------------- | ------------------------------------------- |
| `mutate:start` / `mutate:end`         | Mutating DomX methods                  | `{ op, count, ... }`                        |
| `remove:start` / `remove:end`         | `.remove()`                            | `{ op:"remove", count }`                    |
| `htmlUnsafe:start` / `htmlUnsafe:end` | Unsafe HTML path                       | `{ op:"html", count }`                      |
| `insert:start` / `insert:end`         | Insert operations for Element nodes    | `{ el, parent, op }`                        |
| `pipeline:measure:start/end`          | Pipeline measure flush                 | `{ op:"pipeline", label:"measure", count }` |
| `pipeline:mutate:start/end`           | Pipeline mutate flush                  | `{ op:"pipeline", label:"mutate", count }`  |
| `plugin:install`                      | Plugin install                         | `{ plugin }`                                |
| `plugin:uninstall`                    | Plugin uninstall                       | `{ plugin }`                                |
| `dispose:auto`                        | Auto-dispose cleanup                   | `{ el }`                                    |
| `directive:${phase}`                  | `directivePhase()` or directives layer | `meta`                                      |

---

# **20.9 Final Gotchas to Remember**

## **20.9.1 `$("<div>")` is not an element factory**

`$()` treats strings as selectors.

Use:

```js
const el = document.createElement("div");
$(el).text("Hello");
```

or explicit unsafe HTML insertion:

```js
$("#root").append("<div>Hello</div>", { unsafe: true });
```

---

## **20.9.2 `.toggleClass(name)` removes by default**

`toggleClass(c, force)` coerces `force` with `!!force`.

So this removes:

```js
$(".x").toggleClass("active");
```

Use:

```js
$(".x").toggleClass("active", true);
$(".x").toggleClass("active", false);
```

---

## **20.9.3 `.replaceWith()` is not the same as `.remove()`**

`.remove()` deep-cleans the element and descendants.

`.replaceWith()` cleans descendants but not necessarily root cleanups.

Safer destructive replacement:

```js
const old = $("#old");
old.dispose();
old.replaceWith(newNode);
```

---

## **20.9.4 `insert:*` events are Element-only**

If you insert:

* Text nodes
* DocumentFragments
* arrays that become fragments
* unsafe HTML parsed through `<template>`

you may not receive `insert:start/end` events for individual children.

---

## **20.9.5 Plugin hooks are not security enforcement**

DomX swallows plugin errors and ignores plugin return values.

Use plugins for:

* logging
* telemetry
* transitions
* instrumentation

Do not rely on them to block unsafe operations.

---

# **20.10 Final Production “Do / Don’t” Table**

| Do                                                              | Don’t                                                       |
| --------------------------------------------------------------- | ----------------------------------------------------------- |
| Use `.text()` / safe `.html()` for user content                 | Use `.htmlUnsafe()` with untrusted strings                  |
| Use `safeUrl()` or equivalent for URL attrs                     | Bind user-controlled `href/src` directly                    |
| Use `.remove()` for destructive teardown                        | Remove DomX-managed nodes natively without auto-dispose     |
| Use `.dispose()` before risky replacement                       | Assume `.replaceWith()` cleans root effects                 |
| Use stable keys in `.bindList()`                                | Use index keys for reorderable data                         |
| Use `measure()` / `mutate()` for layout work                    | Interleave layout reads and style writes                    |
| Keep plugins fast and observational                             | Put expensive sync work in `onUpdate()`                     |
| Enable auto-dispose for morphing/hydration swaps                | Assume external DOM replacement triggers cleanup            |
| Prefer prototype extensions with unique names                   | Override existing DomX methods                              |
| Treat `domx.autoDispose` / `domx.pipeline` as inspectable state | Mutate internal state casually instead of using config APIs |

---

# **20.11 Final Summary**

DomX is production-ready because it keeps the hardest parts of direct DOM programming explicit:

* **Safety**: strings become text unless unsafe HTML is deliberately requested.
* **Lifecycle**: cleanups are stored per element and can be run manually, automatically, or via MutationObserver.
* **Performance**: large work can be sliced, and layout reads/writes can be batched.
* **Reactivity**: effects bind state to DOM without requiring a virtual DOM.
* **Extensibility**: plugins, event phases, namespace augmentation, and prototype bridges provide integration without framework lock-in.

The core rule is simple:

> **Use DomX like native DOM with guardrails: direct, explicit, cleanup-aware, and safe by default.**

---

Reply: **“Begin Chapter 21”** to continue.
