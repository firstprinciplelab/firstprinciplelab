# **RawNode Reactive — resources/assets/js/reactive/libs/directives.js Documentation**

## **CHAPTER 7 — Configuration & Options Deep Dive**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`directives.js` does not expose a large global configuration object. Instead, it uses a focused set of **configuration surfaces**:

* A directive scheduler policy
* Attribute modifiers parsed from `r-*` names
* Per-primitive options such as `rmodel()` options, `ron()` modifiers, router options, and prefetch policy
* Runtime injection through `applyDirectiveAttr(..., extraArgs)`

This chapter explains every confirmed configuration surface in the provided source and shows production-ready presets you can safely use.

> Note
> ✅ Confirmed: this chapter documents only options and configuration behavior that exists in the provided `directives.js` source. When a desired capability is not implemented in the current file, it is marked explicitly.

---

# **2. Configuration Surface Overview**

| Configuration Area        | API / Location                                       | Purpose                                                              | Default                              |
| ------------------------- | ---------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------ |
| Directive scheduler       | `setDirectiveSchedulerPolicy()`                      | Controls cooperative scheduling mode and chunk budget.               | `{ mode: "microtask", budgetMs: 7 }` |
| Attribute modifiers       | `parseAttrDescriptor()`                              | Parses `.mod` and `.mod=value` from `r-*` attributes.                | No modifiers                         |
| Directive factory context | internal `_ctxFor(el)`                               | Provides `effect`, `signal`, `batch`, `schedule`, `onCleanup`.       | Created per element                  |
| Registry mount extras     | `applyDirectiveAttr(el, descriptor, ctx, extraArgs)` | Injects runtime dependencies like `router`.                          | `{}`                                 |
| Model binding             | `rmodel(el, sig, opts)`                              | Controls trimming, number coercion, lazy commits, debounce, parsing. | `{}`                                 |
| Event binding             | `ron(el, type, handler, opts)`                       | Controls event modifiers and direct/delegated binding.               | `{ mod: {} }`                        |
| Binding target            | `rbind(el, key, src)`                                | Selects text/html/class/style/prop/attr behavior.                    | No default; `key` required           |
| Unsafe HTML               | `htmlUnsafe(html)`                                   | Explicit opt-in for HTML injection.                                  | Safe text output unless used         |
| Router links              | `rlink(el, router, path, opts)`                      | Controls SPA navigation replacement.                                 | `{ replace: false }`                 |
| Router prefetch           | `rprefetch(el, router, path, policy)`                | Controls prefetch trigger timing.                                    | `"hover"`                            |

---

# **3. Scheduler Policy**

The directive scheduler is configured with:

```js
setDirectiveSchedulerPolicy(policy)
getDirectiveSchedulerPolicy()
```

Internally, the default policy is:

```js
{ mode: "microtask", budgetMs: 7 }
```

This policy is used by the module’s internal scheduling helpers, especially chunked list work in `rlist()` and scheduled immediate prefetching in `rprefetch()`.

---

## **3.1 Scheduler Policy Options**

| Option     | Type                             |       Default | Meaning                                                 | Notes                                                         |
| ---------- | -------------------------------- | ------------: | ------------------------------------------------------- | ------------------------------------------------------------- |
| `mode`     | `"microtask" \| "raf" \| "idle"` | `"microtask"` | Determines how queued chunks yield back to the browser. | Falls back to microtask when requested API is unavailable.    |
| `budgetMs` | `number`                         |           `7` | Target time budget per chunk.                           | Used by chunked array processing. No validation is performed. |

---

## **3.2 Scheduling Modes**

### **`"microtask"`**

Uses:

```js
Promise.resolve().then(fn)
```

Best for:

* small apps
* fast local updates
* low-latency reactive response

Tradeoff:

* can still run many updates before the browser paints if you schedule too much work

---

### **`"raf"`**

Uses:

```js
requestAnimationFrame(() => fn())
```

Best for:

* UI-heavy updates
* list movement/reordering
* work that should align with frame rendering

Tradeoff:

* updates may wait until the next animation frame

---

### **`"idle"`**

Uses:

```js
requestIdleCallback(() => fn(), { timeout: 100 })
```

Best for:

* non-urgent background work
* prefetching
* large low-priority updates

Tradeoff:

* not supported in every browser
* work may be delayed until idle time or timeout

---

# **4. Recommended Scheduler Presets**

## **4.1 Development Preset**

Use a slightly larger budget to make debugging feel immediate while still allowing chunking.

```js
import { setDirectiveSchedulerPolicy } from "./directives.js";

setDirectiveSchedulerPolicy({
  mode: "microtask",
  budgetMs: 10
});
```

Best for:

* local development
* small/medium apps
* quick debugging

---

## **4.2 Production UI Preset**

Use frame-aligned scheduling for smoother rendering when lists or large updates are common.

```js
import { setDirectiveSchedulerPolicy } from "./directives.js";

setDirectiveSchedulerPolicy({
  mode: "raf",
  budgetMs: 6
});
```

Best for:

* dashboards
* dynamic tables
* list-heavy interfaces
* route transitions with DOM updates

---

## **4.3 Low-Priority Background Preset**

Use idle scheduling when directive work is less urgent.

```js
import { setDirectiveSchedulerPolicy } from "./directives.js";

setDirectiveSchedulerPolicy({
  mode: "idle",
  budgetMs: 12
});
```

Best for:

* prefetch-oriented pages
* non-critical hydration/enhancement work
* below-the-fold UI

> Warning
> `idle` depends on `requestIdleCallback`. If the browser does not support it, this module falls back to microtask scheduling.

---

## **4.4 Large List Preset**

For large keyed lists, use smaller slices and frame-aligned scheduling.

```js
import { setDirectiveSchedulerPolicy } from "./directives.js";

setDirectiveSchedulerPolicy({
  mode: "raf",
  budgetMs: 4
});
```

Best for:

* thousands of rows
* frequent reorder operations
* interfaces where scroll/input responsiveness matters

---

# **5. Attribute Modifier Parsing**

Registry-driven directives use:

```js
parseAttrDescriptor(attrName, attrValue)
```

It parses attributes shaped like:

```html
r-name:arg.mod.mod=value="expr"
```

Example:

```html
<button r-on:click.prevent.stop="save">Save</button>
```

The descriptor becomes:

```js
{
  name: "on",
  arg: "click",
  mods: ["prevent", "stop"],
  mod: {
    prevent: true,
    stop: true
  },
  expr: "save"
}
```

---

## **5.1 Modifier Value Rules**

| Attribute Segment | Parsed `mods`  | Parsed `mod`        |
| ----------------- | -------------- | ------------------- |
| `.prevent`        | `["prevent"]`  | `{ prevent: true }` |
| `.trim`           | `["trim"]`     | `{ trim: true }`    |
| `.debounce=250`   | `["debounce"]` | `{ debounce: 250 }` |
| `.mode=fast`      | `["mode"]`     | `{ mode: "fast" }`  |

Numeric coercion only happens when the string representation exactly matches the number conversion.

```js
Number("250")      // 250
String(250)        // "250"
```

So:

```html
r-model.debounce=250="name"
```

produces:

```js
mod.debounce === 250
```

---

## **5.2 Supported Attribute Shape**

The parser accepts:

```txt
r-<name>
r-<name>:<arg>
r-<name>.<mod>
r-<name>:<arg>.<mod>
r-<name>:<arg>.<mod=value>
```

Confirmed name/arg/mod characters:

```txt
a-z
A-Z
0-9
_
-
```

Examples:

```html
<div r-show="visible"></div>
<div r-bind:class="classes"></div>
<button r-on:click.prevent="save"></button>
<input r-model.trim.debounce=200="name">
```

---

## **5.3 Unsupported Attribute Shapes**

These do **not** match the parser:

```html
<!-- No @ shorthand -->
<button @click="save"></button>

<!-- No colon shorthand -->
<div :class="classes"></div>

<!-- No bracket syntax -->
<div r-bind:[name]="value"></div>

<!-- No dot inside directive name beyond modifier syntax -->
<div r-some.directive="value"></div>
```

> Note
> The parser is intentionally small and deterministic. It does not implement Vue/Alpine-style expression syntax or dynamic argument syntax.

---

# **6. Value Resolution in `applyDirectiveAttr()`**

When mounting registry-driven directives, `applyDirectiveAttr()` resolves the descriptor’s `expr` string into a value.

```js
applyDirectiveAttr(el, descriptor, ctx, extraArgs = {})
```

---

## **6.1 Resolution Order**

Given:

```html
<div r-bind:text="user.name"></div>
```

The runtime resolves `"user.name"` like this:

1. If `ctx` has an own property named exactly `"user.name"`, use it.
2. Otherwise, if the key contains `.`, resolve it as a dotted path.
3. If the value is still `undefined`, attempt literal coercion.
4. If nothing matches, use the raw string as a string constant.

---

## **6.2 Literal Coercion Table**

| Raw `expr`    | Resolved value |
| ------------- | -------------- |
| `"true"`      | `true`         |
| `"false"`     | `false`        |
| `"null"`      | `null`         |
| `"undefined"` | `undefined`    |
| `"123"`       | `123`          |
| `"3.14"`      | `3.14`         |
| `"hello"`     | `"hello"`      |

Example:

```js
const desc = parseAttrDescriptor("r-show", "true");

applyDirectiveAttr(el, desc, {});
```

The directive receives:

```js
value === true
```

---

## **6.3 Expressions Are Not Evaluated**

This does **not** evaluate JavaScript:

```html
<div r-show="count > 3"></div>
```

The runtime looks for:

```js
ctx["count > 3"]
```

If that does not exist, the directive receives the string:

```js
"count > 3"
```

Correct pattern:

```js
import { signal, computed } from "./reactivity.js";

const count = signal(0);

const ctx = {
  count,
  countIsLarge: computed(() => count() > 3)
};
```

```html
<div r-show="countIsLarge"></div>
```

---

# **7. `extraArgs`: Runtime Injection for Registry Directives**

`applyDirectiveAttr()` passes directive hook arguments as:

```js
Object.assign(
  {
    arg: descriptor.arg,
    mod: descriptor.mod,
    mods: descriptor.mods
  },
  extraArgs
)
```

That means `extraArgs` can inject runtime objects such as:

* `router`
* app services
* analytics
* feature flags
* local controller references

---

## **7.1 Router Injection Example**

Built-in `r-link` and `r-prefetch` expect a `router` value in the hook args.

```js
import {
  parseAttrDescriptor,
  applyDirectiveAttr
} from "./directives.js";

const router = {
  navigate(path, opts) {
    console.log("navigate", path, opts);
  },
  prefetch(path) {
    console.log("prefetch", path);
    return Promise.resolve();
  }
};

const link = document.querySelector("a");

const desc = parseAttrDescriptor("r-link.replace", "/dashboard");

applyDirectiveAttr(link, desc, {}, { router });
```

---

## **7.2 Custom Runtime Injection Example**

```js
import {
  registerDirective,
  parseAttrDescriptor,
  applyDirectiveAttr
} from "./directives.js";

registerDirective("track", () => ({
  mount(el, value, args) {
    const eventName = args.arg || "click";

    const onEvent = () => {
      args.analytics?.track?.(value);
    };

    el.addEventListener(eventName, onEvent);

    return () => el.removeEventListener(eventName, onEvent);
  }
}));

const analytics = {
  track(name) {
    console.log("tracked:", name);
  }
};

const desc = parseAttrDescriptor("r-track:click", "signup_cta");

applyDirectiveAttr(document.getElementById("cta"), desc, {}, { analytics });
```

---

# **8. `rmodel()` Options Deep Dive**

`rmodel()` accepts:

```js
rmodel(el, sig, opts = {})
```

---

## **8.1 Complete Options Table**

| Option     | Type                 |     Default | Meaning                                        | Notes                                       |
| ---------- | -------------------- | ----------: | ---------------------------------------------- | ------------------------------------------- |
| `trim`     | `boolean`            |     `false` | Trims string values before commit.             | Runs before `number` and `parse`.           |
| `number`   | `boolean`            |     `false` | Converts value with `Number(...)` when finite. | Non-finite conversions keep original value. |
| `lazy`     | `boolean`            |     `false` | Skips commit on `input`; commits on `change`.  | Useful when updates are expensive.          |
| `debounce` | `number`             | `undefined` | Delays input commits by N ms.                  | Only affects `input`, not `change`.         |
| `parse`    | `(value:any) => any` | `undefined` | Custom final transform before `.set()`.        | Errors are swallowed.                       |

---

## **8.2 Coercion Order**

When committing from the element to the signal:

```txt
read element value
        ↓
trim?
        ↓
number?
        ↓
parse?
        ↓
sig.set(next)
```

Example:

```js
rmodel(input, amount, {
  trim: true,
  number: true,
  parse(v) {
    return Math.max(0, v);
  }
});
```

Input:

```txt
" 42 "
```

Commit pipeline:

```txt
" 42 " → "42" → 42 → 42
```

---

## **8.3 `trim`**

```js
rmodel(input, name, { trim: true });
```

Use for:

* names
* search boxes
* slugs
* user-entered text where leading/trailing whitespace is not meaningful

Avoid for:

* passwords
* code snippets
* textareas where whitespace matters

---

## **8.4 `number`**

```js
rmodel(input, age, { number: true });
```

The module applies:

```js
const n = Number(v);
v = Number.isFinite(n) ? n : v;
```

So:

| Input        | Result       |
| ------------ | ------------ |
| `"12"`       | `12`         |
| `"3.5"`      | `3.5`        |
| `""`         | `0`          |
| `"abc"`      | `"abc"`      |
| `"Infinity"` | `"Infinity"` |

> Warning
> Empty string becomes `0` when `number: true`, because `Number("")` is `0`.

---

## **8.5 `lazy`**

```js
rmodel(input, value, { lazy: true });
```

When `lazy` is `true`:

* `"input"` events do **not** commit
* `"change"` events commit

Use for:

* expensive validation
* forms where changes should apply on blur/select
* large reactive graphs

---

## **8.6 `debounce`**

```js
rmodel(input, search, { debounce: 250 });
```

When `debounce > 0`:

* input commits are delayed
* repeated input clears the previous timer
* change events still commit immediately

> Warning
> In the provided source, the pending debounce timer is not cleared during cleanup. If the element unmounts before the timer fires, a delayed commit can still run.

---

## **8.7 `parse`**

```js
rmodel(input, payload, {
  parse(v) {
    return {
      raw: v,
      normalized: String(v).toLowerCase()
    };
  }
});
```

`parse` is called last.

If it throws, the error is swallowed and the previous value continues through the pipeline.

---

## **8.8 Recommended `rmodel()` Presets**

### **Plain text field**

```js
rmodel(input, name);
```

### **Search input**

```js
rmodel(input, query, {
  trim: true,
  debounce: 200
});
```

### **Numeric input**

```js
rmodel(input, quantity, {
  number: true
});
```

### **Expensive validation**

```js
rmodel(input, email, {
  trim: true,
  lazy: true
});
```

### **Currency-like input**

```js
rmodel(input, amount, {
  trim: true,
  number: true,
  parse(v) {
    return typeof v === "number" ? Math.round(v * 100) / 100 : v;
  }
});
```

---

# **9. `r-model` Attribute Modifiers**

The registered `model` directive converts modifiers into `rmodel()` options:

```js
registerDirective("model", () => ({
  mount(el, v, args) {
    const opts = {
      trim: !!args.mod.trim,
      number: !!args.mod.number,
      lazy: !!args.mod.lazy,
      debounce: typeof args.mod.debounce === "number" ? args.mod.debounce : undefined,
      parse: typeof v === "object" && typeof v.parse === "function" ? v.parse : undefined,
    };

    return rmodel(el, v, opts);
  }
}));
```

---

## **9.1 Modifier Table**

| Attribute Modifier | `rmodel()` Option   | Example                        |
| ------------------ | ------------------- | ------------------------------ |
| `.trim`            | `{ trim: true }`    | `r-model.trim="name"`          |
| `.number`          | `{ number: true }`  | `r-model.number="age"`         |
| `.lazy`            | `{ lazy: true }`    | `r-model.lazy="email"`         |
| `.debounce=250`    | `{ debounce: 250 }` | `r-model.debounce=250="query"` |

---

## **9.2 Parse Object Pattern**

The registered directive supports a special object pattern:

```js
const ctx = {
  priceField: {
    parse(v) {
      return Number(v);
    }
  }
};
```

```html
<input r-model="priceField">
```

The directive extracts:

```js
parse: typeof v === "object" && typeof v.parse === "function"
  ? v.parse
  : undefined
```

> Warning
> The same `v` object is also passed to `rmodel()` as the `sig` argument. `rmodel()` only writes back when `sig` is callable and has `.set()`.
> A plain `{ parse() {} }` object can provide parsing but is not itself writable state. In production, prefer a signal-like object/function that can also expose `.parse` if needed.

---

# **10. `ron()` Event Modifier Deep Dive**

`ron()` accepts:

```js
ron(el, type, handler, opts = {})
```

The options object is:

```js
{
  mod: {
    prevent: true,
    stop: true,
    // ...
  }
}
```

---

## **10.1 Complete Event Modifier Table**

| Modifier        | Type    | Default | Behavior                                                 |
| --------------- | ------- | ------: | -------------------------------------------------------- |
| `prevent`       | boolean | `false` | Calls `event.preventDefault()` before handler.           |
| `stop`          | boolean | `false` | Calls `event.stopPropagation()` before handler.          |
| `stopImmediate` | boolean | `false` | Calls `event.stopImmediatePropagation()` before handler. |
| `self`          | boolean | `false` | Only runs when `event.target === el`.                    |
| `outside`       | boolean | `false` | Only runs when target is outside `el`.                   |
| `once`          | boolean | `false` | Runs once and removes itself.                            |
| `capture`       | boolean | `false` | Uses direct listener with capture.                       |
| `passive`       | boolean | `false` | Uses direct listener with passive option.                |
| `window`        | boolean | `false` | Binds to `window`.                                       |
| `document`      | boolean | `false` | Binds to `document`.                                     |
| `enter`         | boolean | `false` | Key filter: `Enter`.                                     |
| `esc`           | boolean | `false` | Key filter: `Escape` or `Esc`.                           |
| `space`         | boolean | `false` | Key filter: space key.                                   |
| `tab`           | boolean | `false` | Key filter: `Tab`.                                       |
| `up`            | boolean | `false` | Key filter: `ArrowUp`.                                   |
| `down`          | boolean | `false` | Key filter: `ArrowDown`.                                 |
| `left`          | boolean | `false` | Key filter: `ArrowLeft`.                                 |
| `right`         | boolean | `false` | Key filter: `ArrowRight`.                                |

---

## **10.2 Delegated vs Direct Binding**

By default, `ron()` uses delegated event handling.

It switches to direct binding when any of these are true:

```js
mod.window ||
mod.document ||
mod.capture ||
mod.once ||
mod.passive === true
```

### **Delegated binding**

* one root listener per event type on `document`
* handler records stored in a WeakMap
* useful for many elements

### **Direct binding**

* listener attached to `el`, `window`, or `document`
* required for capture/window/document/passive behavior
* used automatically for `.once`

---

## **10.3 Recommended Event Modifier Presets**

### **Regular delegated click**

```js
ron(button, "click", onClick);
```

### **Submit prevention**

Use direct binding to avoid passive delegated listener issues:

```js
ron(form, "submit", onSubmit, {
  mod: {
    prevent: true,
    capture: true
  }
});
```

### **Outside click**

```js
ron(panel, "click", closePanel, {
  mod: {
    outside: true
  }
});
```

### **Escape key on document**

```js
ron(document.body, "keydown", closePanel, {
  mod: {
    document: true,
    esc: true
  }
});
```

### **One-time direct listener**

```js
ron(button, "click", startOnce, {
  mod: {
    once: true
  }
});
```

---

## **10.4 Passive Listener Warning**

Delegated root listeners are installed as passive:

```js
document.addEventListener(type, rootHandler, { passive: true });
```

Therefore, this pattern may not reliably prevent default browser behavior:

```js
ron(link, "click", handler, {
  mod: { prevent: true }
});
```

Prefer:

```js
ron(link, "click", handler, {
  mod: {
    prevent: true,
    capture: true
  }
});
```

---

# **11. `r-on` Attribute Modifier Mapping**

The registered `on` directive receives parsed modifiers and passes them to `ron()`.

Example:

```html
<button r-on:click.self.once="confirm">Confirm</button>
```

Descriptor args:

```js
{
  arg: "click",
  mod: {
    self: true,
    once: true
  }
}
```

`ron()` receives:

```js
ron(el, "click", value, args)
```

---

## **11.1 Object Value Form**

The registered `on` directive also supports an object map:

```js
const ctx = {
  handlers: {
    click(e) {
      console.log("click");
    },
    mouseenter(e) {
      console.log("hover");
    }
  }
};
```

Mounted through the registry, a value object can wire multiple events:

```html
<div r-on="handlers"></div>
```

The directive loops:

```js
for (const evt in value) {
  ron(el, evt, value[evt], args);
}
```

> Note
> The object form is available through the registry path (`applyDirectiveAttr()`), not the legacy `compile()` scanner.

---

# **12. `rbind()` Binding Configuration**

`rbind()` has no options object. Its behavior is controlled by the `key` string:

```js
rbind(el, key, src)
```

---

## **12.1 Binding Key Table**

| Key                   | Behavior                             |
| --------------------- | ------------------------------------ |
| `"text"`              | Writes `el.textContent`.             |
| `"textContent"`       | Writes `el.textContent`.             |
| `"html"`              | Safe-by-default HTML behavior.       |
| `"innerHTML"`         | Safe-by-default HTML behavior.       |
| `"class"`             | Class object/array/string binding.   |
| `"className"`         | Class object/array/string binding.   |
| `"style"`             | Style string/object/removal binding. |
| Any existing property | Attempts `el[key] = value`.          |
| Any other key         | Sets/removes attribute.              |

---

## **12.2 Text Binding**

```js
rbind(el, "textContent", title);
```

Writes:

```js
el.textContent = value == null ? "" : String(value);
```

Use for:

* labels
* counters
* status text
* user-controlled text

---

## **12.3 HTML Binding**

```js
rbind(el, "innerHTML", content);
```

Safe behavior:

```js
el.textContent = escapeHtml(String(value));
```

Unsafe behavior:

```js
rbind(el, "innerHTML", () => htmlUnsafe("<strong>Trusted</strong>"));
```

> Warning
> `htmlUnsafe()` bypasses safe text output. Only use it with trusted or sanitized HTML.

---

## **12.4 Class Binding**

### **Object form**

```js
rbind(el, "class", () => ({
  active: isActive(),
  disabled: isDisabled()
}));
```

Object form toggles individual classes without replacing unrelated classes.

### **Array form**

```js
rbind(el, "class", () => ["btn", isActive() && "btn-active"].filter(Boolean));
```

Array form replaces `className`.

### **String form**

```js
rbind(el, "class", () => "btn btn-primary");
```

String form replaces `className`.

---

## **12.5 Style Binding**

### **Object form**

```js
rbind(el, "style", () => ({
  "--progress": progress() + "%",
  display: visible() ? "block" : "none"
}));
```

The module calls:

```js
el.style.setProperty(k, String(val));
```

So object keys should be valid CSS property names, including custom properties.

### **String form**

```js
rbind(el, "style", () => "color: red; font-weight: bold;");
```

### **Remove style**

```js
rbind(el, "style", () => null);
```

Falsy values remove the entire `style` attribute.

---

# **13. Router Helper Configuration**

## **13.1 `rlink()` Options**

```js
rlink(el, router, path, opts = {})
```

| Option    | Type    | Default | Meaning                                                     |
| --------- | ------- | ------: | ----------------------------------------------------------- |
| `replace` | boolean | `false` | Calls `router.navigate(path, { replace: true })` when true. |

Example:

```js
rlink(link, router, "/settings", {
  replace: true
});
```

### **Default click behavior**

`rlink()` does **not** intercept:

* cmd/meta-click
* ctrl-click
* shift-click
* alt-click
* links with `target` other than `"_self"`

This preserves expected browser behavior such as opening in a new tab.

---

## **13.2 `rprefetch()` Policy**

```js
rprefetch(el, router, path, policy = "hover")
```

| Policy        | Behavior                                   | Browser requirements   |
| ------------- | ------------------------------------------ | ---------------------- |
| `"hover"`     | Prefetch on `mouseenter` and `focus`.      | Standard DOM events    |
| `"immediate"` | Schedule prefetch immediately.             | Scheduler only         |
| `"visible"`   | Prefetch when element intersects viewport. | `IntersectionObserver` |

Example:

```js
rprefetch(link, router, "/dashboard", "visible");
```

> Note
> The current `cancel()` function in `rprefetch()` is a no-op. It contains a commented hint for a future `router.abortPrefetch` integration, but that behavior is not implemented in the provided source.

---

# **14. Registry Directive Factory Context**

Every registered directive receives a context object created per element.

```js
{
  effect,
  signal,
  batch,
  onCleanup,
  schedule,
  onCleanup(fn) { trackDispose(el, fn); }
}
```

In the actual object literal, `onCleanup` is listed twice. The second property wins in JavaScript object semantics, so the exposed `ctx.onCleanup(fn)` is the node-disposer helper, not the imported reactive `onCleanup`.

---

## **14.1 Factory Context Table**

| Property    | Type     | Meaning                                                |
| ----------- | -------- | ------------------------------------------------------ |
| `effect`    | function | RawNode Reactive `effect()`.                           |
| `signal`    | function | RawNode Reactive `signal()`.                           |
| `batch`     | function | RawNode Reactive `batch()`.                            |
| `schedule`  | function | Schedules a callback using directive scheduler policy. |
| `onCleanup` | function | Registers cleanup against the bound element.           |

---

## **14.2 Correct Cleanup Pattern**

```js
import { registerDirective } from "./directives.js";

registerDirective("resize", (ctx) => ({
  mount(el, value) {
    const handler = () => {
      console.log("resize for", el);
    };

    window.addEventListener("resize", handler);

    ctx.onCleanup(() => {
      window.removeEventListener("resize", handler);
    });
  }
}));
```

---

## **14.3 Cleanup Return Pattern**

You can also return a cleanup from `mount()`:

```js
registerDirective("click-log", () => ({
  mount(el) {
    const onClick = () => console.log("clicked");

    el.addEventListener("click", onClick);

    return () => {
      el.removeEventListener("click", onClick);
    };
  }
}));
```

> Best practice
> Use either `ctx.onCleanup(fn)` or return a cleanup from `mount()`. If you use both for the same resource, you may remove it twice. Removal is usually safe, but duplicate cleanup makes code harder to reason about.

---

# **15. Legacy Scanner Configuration (`compile()` / `applyDirectivesTree()`)**

The legacy scanner has very little configuration.

```js
compile(root, ctx = {}, router = null)
```

Currently:

```js
compile(root, ctx, router)
```

delegates to:

```js
applyDirectivesTree(root, ctx, { router })
```

But `applyDirectivesTree()` only declares:

```js
applyDirectivesTree(root, ctx)
```

So the router argument is ignored by this scanner.

---

## **15.1 What the Scanner Reads**

| Attribute                   | Meaning                               |
| --------------------------- | ------------------------------------- |
| `r-on:<event>="methodName"` | Calls `ctx[methodName]` on the event. |
| `x-model="signalName"`      | Binds to `ctx[signalName]`.           |

---

## **15.2 What the Scanner Does Not Read**

The scanner does **not** currently discover:

```html
<div r-show="visible"></div>
<div r-bind:text="title"></div>
<input r-model="name">
<a r-link="/home"></a>
<div r-for="items"></div>
```

To use those through attributes, use the registry path manually:

```js
const desc = parseAttrDescriptor("r-bind:text", "title");
applyDirectiveAttr(el, desc, ctx);
```

Or call the primitive directly:

```js
rbind(el, "textContent", ctx.title);
```

---

## **15.3 Double-Binding Guard Caveat**

The scanner checks:

```js
if (el._rnr_bound) continue;
```

But the provided source does **not** set:

```js
el._rnr_bound = true;
```

Therefore repeated scans can attach duplicate listeners/effects.

Recommended pattern:

```js
const unbind = compile(root, ctx);

// Before scanning again:
unbind();

const unbindAgain = compile(root, ctx);
```

---

# **16. Production Configuration Checklist**

Use this checklist when configuring directives in a production app.

## **16.1 Scheduler**

```js
setDirectiveSchedulerPolicy({
  mode: "raf",
  budgetMs: 6
});
```

Recommended when:

* lists are large
* DOM updates are frequent
* you care about scroll/input smoothness

---

## **16.2 Events**

Prefer delegated events for large sets:

```js
ron(el, "click", handler);
```

Force direct binding when you need prevent/capture/window/document:

```js
ron(el, "submit", handler, {
  mod: {
    prevent: true,
    capture: true
  }
});
```

---

## **16.3 Forms**

Use `rmodel()` presets intentionally:

```js
rmodel(searchInput, query, {
  trim: true,
  debounce: 200
});
```

```js
rmodel(ageInput, age, {
  number: true
});
```

```js
rmodel(emailInput, email, {
  trim: true,
  lazy: true
});
```

---

## **16.4 HTML**

Use safe binding by default:

```js
rbind(el, "innerHTML", userContent);
```

Use unsafe only with trusted/sanitized HTML:

```js
rbind(el, "innerHTML", () => htmlUnsafe(trustedHtml));
```

---

## **16.5 Teardown**

For manually removed nodes:

```js
disposeNode(root);
root.remove();
```

For scanner-created bindings:

```js
const unbind = compile(root, ctx);

// later
unbind();
```

For `rlist()`:

```js
const ctl = rlist(parent, spec);

// later
ctl.dispose();
```

---

# **17. Chapter Summary**

`directives.js` keeps configuration deliberately small:

* **Global behavior:** scheduler policy
* **Attribute behavior:** parsed modifiers and args
* **Runtime injection:** `extraArgs` passed into registry directives
* **Primitive behavior:** focused options for `rmodel()`, `ron()`, router helpers, and binding keys

The most important production choices are:

* use `raf` scheduling for UI-heavy work
* use direct event binding when `preventDefault()` matters
* use `rmodel()` options intentionally instead of relying on generic form behavior
* keep HTML binding safe unless you explicitly trust the source
* always pair mounting with cleanup

---

Reply: **“Begin Chapter 8”** to continue.
