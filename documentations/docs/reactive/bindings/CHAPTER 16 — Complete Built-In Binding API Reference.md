# **RawNode Reactive — `bindings.js` Documentation**

## **CHAPTER 16 — Complete Built-In Binding API Reference**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter is the consolidated reference for the **built-in binding helpers** exported by `resources/assets/js/reactive/libs/bindings.js`.

These helpers are the focused, explicit alternatives to the unified `bind()` router:

```js
text(el, src, opts?)
attr(el, name, src, opts?)
prop(el, name, src, opts?)
classMap(el, mapOrGetter, opts?)
styleMap(el, mapOrGetter, opts?)
dataset(el, mapOrGetter, opts?)
aria(el, mapOrGetter, opts?)
```

Each helper creates a reactive binding, schedules DOM work through the module’s cooperative scheduler, and returns a disposer function.

> Note
> This chapter focuses only on the built-in binding helpers. The scheduler, plugin system, registry, compatibility, troubleshooting, security, and recipes are covered in earlier chapters.

---

# **2. Shared API Rules**

All built-in binding helpers share the same core behavior:

1. They accept either:

   * a raw value, or
   * a getter function / signal.

2. Raw values are wrapped into a getter internally.

3. Reactive updates are powered by `effect()` from `effect-shim.js`.

4. DOM writes are scheduled through the bindings scheduler.

5. Most helpers return a disposer:

```js
const dispose = text(el, () => "Hello");

// later
dispose();
```

6. Calling the disposer stops future reactive updates, but does **not** undo the last DOM write.

---

# **3. Shared Options Object**

All built-in helpers accept the same optional options object.

## **3.1 Options table**

| Option     | Type                          | Default           | Meaning                                 | Notes                                            |
| ---------- | ----------------------------- | ----------------- | --------------------------------------- | ------------------------------------------------ |
| `priority` | `"high" \| "normal" \| "low"` | Depends on helper | Selects the scheduler lane for DOM work | Invalid values fall back to normal lane behavior |

## **3.2 Built-in default priorities**

| Helper       | Default priority  | Reason                                           |
| ------------ | ----------------- | ------------------------------------------------ |
| `text()`     | `"high"`          | Text is usually user-visible and cheap to update |
| `classMap()` | `"low"`           | Class churn can be large and is chunked          |
| `styleMap()` | `"low"`           | Style updates can affect layout/paint            |
| `attr()`     | scheduler default | Attributes vary by use case                      |
| `prop()`     | scheduler default | Properties vary by use case                      |
| `dataset()`  | scheduler default | Dataset maps vary by size                        |
| `aria()`     | scheduler default | ARIA updates are usually small                   |

Example:

```js
text(titleEl, () => state.title(), { priority: "high" });
classMap(panelEl, () => state.classes(), { priority: "low" });
```

---

# **4. API Surface Table**

| Export     | Type     | Purpose                                                  | Stable?     |
| ---------- | -------- | -------------------------------------------------------- | ----------- |
| `text`     | function | Bind reactive content to `textContent`                   | ✅ Confirmed |
| `attr`     | function | Bind a single DOM attribute                              | ✅ Confirmed |
| `prop`     | function | Bind a DOM property with special form semantics          | ✅ Confirmed |
| `classMap` | function | Bind class lists from strings, arrays, sets, or maps     | ✅ Confirmed |
| `styleMap` | function | Bind inline styles from object maps or CSS strings       | ✅ Confirmed |
| `dataset`  | function | Bind multiple `data-*` values through `element.dataset`  | ✅ Confirmed |
| `aria`     | function | Bind multiple ARIA attributes with boolean normalization | ✅ Confirmed |

---

# **5. `text(el, src, opts?)`**

`text()` binds a source to an element’s `textContent`.

It is the safest way to render user-facing strings because the value is inserted as text, not parsed as HTML.

---

## **5.1 Signature**

```ts
text(
  el: Element,
  src: any | (() => any),
  opts?: {
    priority?: "high" | "normal" | "low"
  }
): () => void
```

---

## **5.2 Parameters**

| Parameter | Type                 | Required | Meaning                                         |
| --------- | -------------------- | -------- | ----------------------------------------------- |
| `el`      | `Element`            | Yes      | DOM element whose `textContent` will be updated |
| `src`     | `any \| (() => any)` | Yes      | Static value, getter, or signal                 |
| `opts`    | object               | No       | Scheduler priority options                      |

---

## **5.3 Return value**

Returns a disposer:

```js
const dispose = text(el, () => "Hello");
dispose();
```

Calling it stops the underlying reactive effect.

---

## **5.4 Side effects**

On each update, `text()` sets:

```js
node.textContent = value == null ? "" : String(value);
```

Nullish values become an empty string.

---

## **5.5 Runtime environment**

Browser DOM environment required.

`text()` expects an element-like DOM node with a writable `textContent` property.

---

## **5.6 Errors**

Errors inside the scheduled DOM apply are caught and routed through the bindings error hook where possible. They do not normally throw outward from the scheduled task.

---

## **5.7 Examples**

### **Example 1 — Basic signal text**

```html
<span id="count"></span>
<button id="inc">+</button>

<script type="module">
  import { signal } from "./effect-shim.js";
  import { text } from "./bindings.js";

  const count = signal(0);

  const dispose = text(
    document.querySelector("#count"),
    () => `Count: ${count()}`
  );

  document.querySelector("#inc").addEventListener("click", () => {
    count.set((n) => n + 1);
  });
</script>
```

### **Example 2 — Explicit low-priority text**

```js
import { text } from "./bindings.js";

const dispose = text(
  document.querySelector("#debug-status"),
  () => expensiveStatusLabel(),
  { priority: "low" }
);
```

Use this for non-critical diagnostic text.

---

# **6. `attr(el, name, src, opts?)`**

`attr()` binds a source to a single attribute.

It implements predictable nullish and boolean behavior:

* `null`, `undefined`, or `false` → remove attribute
* `true` → set empty-string attribute, except ARIA names
* other values → `String(value)`

---

## **6.1 Signature**

```ts
attr(
  el: Element,
  name: string,
  src: any | (() => any),
  opts?: {
    priority?: "high" | "normal" | "low"
  }
): () => void
```

---

## **6.2 Parameters**

| Parameter | Type                 | Required | Meaning                                 |
| --------- | -------------------- | -------- | --------------------------------------- |
| `el`      | `Element`            | Yes      | Element whose attribute will be updated |
| `name`    | `string`             | Yes      | Attribute name                          |
| `src`     | `any \| (() => any)` | Yes      | Static value, getter, or signal         |
| `opts`    | object               | No       | Scheduler priority options              |

---

## **6.3 Return value**

Returns a disposer function.

---

## **6.4 Side effects**

Depending on `name` and `value`, `attr()` calls:

```js
node.setAttribute(name, value)
node.removeAttribute(name)
node.setAttributeNS(namespace, localName, value)
node.removeAttributeNS(namespace, localName)
```

---

## **6.5 Namespaced attributes**

`attr()` includes minimal namespace support for:

| Prefix   | Namespace                              |
| -------- | -------------------------------------- |
| `xlink:` | `http://www.w3.org/1999/xlink`         |
| `xml:`   | `http://www.w3.org/XML/1998/namespace` |

Example:

```js
attr(useEl, "xlink:href", () => "#icon-check");
```

---

## **6.6 Boolean semantics**

| Value         | Result                                         |
| ------------- | ---------------------------------------------- |
| `null`        | remove attribute                               |
| `undefined`   | remove attribute                               |
| `false`       | remove attribute                               |
| `true`        | set `name=""`, unless name starts with `aria-` |
| anything else | set `String(value)`                            |

For ARIA attributes, `true` becomes `"true"` instead of `""`.

---

## **6.7 Runtime environment**

Browser DOM required.

---

## **6.8 Security notes**

`attr()` does not sanitize:

* URLs
* event-handler attributes
* SVG/XLink values
* arbitrary attribute names

Avoid binding untrusted values directly into `href`, `src`, `srcdoc`, `xlink:href`, or `on*` attributes.

---

## **6.9 Examples**

### **Example 1 — Reactive title**

```js
import { attr } from "./bindings.js";

const dispose = attr(
  document.querySelector("#card"),
  "title",
  () => `User: ${userName()}`
);
```

### **Example 2 — Remove attribute when false**

```js
import { attr } from "./bindings.js";

attr(button, "data-active", () => isActive() ? "yes" : null);
```

When `isActive()` is false, the `data-active` attribute is removed.

### **Example 3 — SVG `xlink:href`**

```js
import { attr } from "./bindings.js";

attr(iconUseEl, "xlink:href", () => {
  return isPlaying() ? "#icon-pause" : "#icon-play";
});
```

---

# **7. `prop(el, name, src, opts?)`**

`prop()` binds a source to a DOM property.

It includes special behavior for:

* `checked`
* `disabled`
* `value`

---

## **7.1 Signature**

```ts
prop(
  el: Element,
  name: string,
  src: any | (() => any),
  opts?: {
    priority?: "high" | "normal" | "low"
  }
): () => void
```

---

## **7.2 Parameters**

| Parameter | Type                 | Required | Meaning                                |
| --------- | -------------------- | -------- | -------------------------------------- |
| `el`      | `Element`            | Yes      | Element whose property will be updated |
| `name`    | `string`             | Yes      | Property name                          |
| `src`     | `any \| (() => any)` | Yes      | Static value, getter, or signal        |
| `opts`    | object               | No       | Scheduler priority options             |

---

## **7.3 Return value**

Returns a disposer function.

---

## **7.4 Side effects**

For most properties:

```js
node[name] = value;
```

For special properties, the behavior is more specific.

---

## **7.5 `checked` and `disabled`**

When `name` is `"checked"` or `"disabled"`:

```js
const flag = !!value;
node[name] = flag;

if (flag) node.setAttribute(name, "");
else node.removeAttribute(name);
```

This keeps the DOM property and reflected boolean attribute aligned.

---

## **7.6 `value`**

When `name` is `"value"`:

* for text-like inputs and textareas, it uses a caret-preserving setter
* for other nodes, it assigns `node.value = String(value ?? "")`

Text-like inputs include:

* `<textarea>`
* `<input>` except:

  * checkbox
  * radio
  * file

---

## **7.7 Caret preservation**

When updating a focused text-like input:

1. The current selection is captured.
2. The input value is updated.
3. The selection is restored if possible.

This reduces cursor jumps during reactive updates.

---

## **7.8 Known quirk: `<select multiple>` arrays**

The source contains code that appears intended to support:

```js
prop(selectEl, "value", () => ["a", "b"]);
```

for `<select multiple>`.

However, in the current implementation, the general `name === "value"` branch returns before the `<select multiple>` branch can execute.

So today:

> `prop(selectEl, "value", () => ["a", "b"])` does **not** reliably apply array values to selected options through the intended branch.

Recommended alternatives:

* use `directives.js` `r-model` for multi-select
* or register a custom binder override for `prop:value`

---

## **7.9 Runtime environment**

Browser DOM required.

`prop()` uses DOM properties and may reference browser constructors such as `HTMLSelectElement`.

---

## **7.10 Examples**

### **Example 1 — Caret-safe input value**

```html
<input id="name" />
<p id="preview"></p>

<script type="module">
  import { signal } from "./effect-shim.js";
  import { prop, text } from "./bindings.js";

  const name = signal("Ada");

  const input = document.querySelector("#name");
  const preview = document.querySelector("#preview");

  prop(input, "value", name);
  text(preview, () => `Hello, ${name()}!`);

  input.addEventListener("input", () => {
    name.set(input.value);
  });
</script>
```

### **Example 2 — Checkbox binding**

```js
import { prop } from "./bindings.js";

const accepted = signal(false);
const checkbox = document.querySelector("#accepted");

prop(checkbox, "checked", accepted);

checkbox.addEventListener("change", () => {
  accepted.set(checkbox.checked);
});
```

### **Example 3 — Disable a button reactively**

```js
import { prop } from "./bindings.js";

prop(submitButton, "disabled", () => !formIsValid());
```

---

# **8. `classMap(el, mapOrGetter, opts?)`**

`classMap()` binds element classes from several input shapes and applies changes through a diffed, chunked update path.

---

## **8.1 Signature**

```ts
classMap(
  el: Element,
  mapOrGetter:
    | string
    | string[]
    | Set<string>
    | Record<string, any>
    | (() => string | string[] | Set<string> | Record<string, any>),
  opts?: {
    priority?: "high" | "normal" | "low"
  }
): () => void
```

---

## **8.2 Input shapes**

| Input                     | Meaning                                            |
| ------------------------- | -------------------------------------------------- |
| `null`, `undefined`, `""` | no classes                                         |
| string                    | split by whitespace                                |
| array                     | each item becomes a class token                    |
| `Set`                     | each entry becomes a class token                   |
| object                    | keys with truthy values become class tokens        |
| other value               | converted to `String(value)` and used as one class |

---

## **8.3 Return value**

Returns a disposer.

---

## **8.4 Side effects**

`classMap()`:

1. Converts the source into a `Set`.
2. Diffs previous class set vs next class set.
3. Removes classes no longer present.
4. Adds newly present classes.
5. Chunks remove/add work into low-priority scheduled tasks.

---

## **8.5 Performance behavior**

`classMap()` is intentionally optimized for large churn:

* it tracks a previous `Set`
* computes removal and addition arrays
* chunks operations using:

```js
Math.max(32, SCHED.sliceMs * 4)
```

* schedules chunk work in the low lane

---

## **8.6 Errors**

Invalid class tokens can cause `classList.add()` or `classList.remove()` to throw.

Because scheduler tasks catch errors, these may not surface unless you instrument with `useBindingsPlugin()` or validate class names yourself.

---

## **8.7 Examples**

### **Example 1 — Object class map**

```js
import { classMap } from "./bindings.js";

classMap(button, () => ({
  active: isActive(),
  disabled: isDisabled(),
  loading: isLoading(),
}));
```

### **Example 2 — Array of utility classes**

```js
import { classMap } from "./bindings.js";

classMap(card, () => [
  "card",
  isFeatured() ? "card--featured" : null,
  isMuted() ? "opacity-50" : null,
].filter(Boolean));
```

### **Example 3 — String mode**

```js
classMap(panel, () => {
  return isOpen() ? "panel panel-open" : "panel";
});
```

---

# **9. `styleMap(el, mapOrGetter, opts?)`**

`styleMap()` binds inline styles from an object map or a CSS string.

---

## **9.1 Signature**

```ts
styleMap(
  el: Element,
  mapOrGetter:
    | string
    | Record<string, any>
    | null
    | undefined
    | (() => string | Record<string, any> | null | undefined),
  opts?: {
    priority?: "high" | "normal" | "low"
  }
): () => void
```

---

## **9.2 Input semantics**

| Input                                        | Result                                      |
| -------------------------------------------- | ------------------------------------------- |
| `null` / `undefined`                         | removes previously tracked style properties |
| string                                       | assigns `node.style.cssText = value`        |
| object                                       | diffs and applies style properties          |
| object property `null`, `undefined`, or `""` | removes that style property                 |
| missing previous key                         | removes that style property                 |

---

## **9.3 Return value**

Returns a disposer.

---

## **9.4 Side effects**

For object maps:

```js
node.style.setProperty(k, String(value));
node.style.removeProperty(k);
```

For string input:

```js
node.style.cssText = value;
```

---

## **9.5 Important property-name behavior**

`styleMap()` uses keys exactly as provided:

```js
styleMap(el, () => ({
  backgroundColor: "red"
}));
```

This calls:

```js
el.style.setProperty("backgroundColor", "red");
```

Because `setProperty()` expects CSS property names, prefer kebab-case keys for standard CSS properties:

```js
styleMap(el, () => ({
  "background-color": "red",
  "font-size": "14px",
}));
```

---

## **9.6 Security notes**

String mode assigns `cssText`.

Object mode assigns individual CSS properties.

Neither mode sanitizes CSS values.

Avoid binding untrusted CSS directly.

---

## **9.7 Examples**

### **Example 1 — Object style map**

```js
import { styleMap } from "./bindings.js";

styleMap(box, () => ({
  width: `${width()}px`,
  height: `${height()}px`,
  opacity: isVisible() ? "1" : "0",
}));
```

### **Example 2 — Kebab-case style keys**

```js
styleMap(card, () => ({
  "background-color": isSelected() ? "#eef" : "#fff",
  "border-radius": "8px",
}));
```

### **Example 3 — Clear previously tracked styles**

```js
styleMap(panel, () => {
  if (!isOpen()) return null;

  return {
    transform: "translateY(0)",
    opacity: "1",
  };
});
```

### **Example 4 — CSS text string**

```js
styleMap(el, () => {
  return "display: block; opacity: 0.8;";
});
```

---

# **10. `dataset(el, mapOrGetter, opts?)`**

`dataset()` binds a map of values to `element.dataset`.

---

## **10.1 Signature**

```ts
dataset(
  el: Element,
  mapOrGetter:
    | Record<string, any>
    | (() => Record<string, any>),
  opts?: {
    priority?: "high" | "normal" | "low"
  }
): () => void
```

---

## **10.2 Input semantics**

| Input                                      | Result                                   |
| ------------------------------------------ | ---------------------------------------- |
| `null` / `undefined`                       | treated as empty object                  |
| object key with `null` / `undefined` value | deletes `node.dataset[key]`              |
| object key with other value                | sets `node.dataset[key] = String(value)` |
| key missing from next map                  | deletes previous dataset key             |

---

## **10.3 Return value**

Returns a disposer.

---

## **10.4 Side effects**

`dataset()` updates:

```js
node.dataset[key] = String(value);
delete node.dataset[key];
```

It also stores a shallow clone of the previous map for diffing.

---

## **10.5 Key naming**

Use dataset property names, not raw attribute names:

```js
dataset(el, () => ({
  userId: "123",     // data-user-id
  routeName: "home" // data-route-name
}));
```

For raw `data-*` attributes, use `attr()`:

```js
attr(el, "data-user-id", () => userId());
```

---

## **10.6 Examples**

### **Example 1 — Bind multiple dataset keys**

```js
import { dataset } from "./bindings.js";

dataset(card, () => ({
  userId: user.id(),
  role: user.role(),
  active: isActive(),
}));
```

### **Example 2 — Remove dataset key with `null`**

```js
dataset(el, () => ({
  errorId: hasError() ? currentErrorId() : null,
}));
```

### **Example 3 — Single key via `bind()` shorthand**

```js
import { bind } from "./bindings.js";

bind(el, "dataset.userId", () => user.id());
```

---

# **11. `aria(el, mapOrGetter, opts?)`**

`aria()` binds a map of ARIA attributes with correct boolean normalization.

It is the preferred helper for ARIA state because booleans become strings:

* `true` → `"true"`
* `false` → `"false"`

---

## **11.1 Signature**

```ts
aria(
  el: Element,
  mapOrGetter:
    | Record<string, any>
    | (() => Record<string, any>),
  opts?: {
    priority?: "high" | "normal" | "low"
  }
): () => void
```

---

## **11.2 Input semantics**

| Input                         | Result                      |
| ----------------------------- | --------------------------- |
| `null` / `undefined`          | treated as empty object     |
| key with boolean `true`       | sets `aria-key="true"`      |
| key with boolean `false`      | sets `aria-key="false"`     |
| key with `null` / `undefined` | removes `aria-key`          |
| key missing from next map     | removes previous `aria-key` |
| other value                   | sets `String(value)`        |

---

## **11.3 Key naming**

Keys are converted from camelCase to kebab-case:

```js
aria(el, () => ({
  labelledBy: "title",
  describedBy: "hint",
}));
```

This creates:

```html
aria-labelled-by="title"
aria-described-by="hint"
```

> Note
> This module’s conversion simply inserts `-` before uppercase letters and lowercases them. It does not special-case ARIA naming conventions beyond that.

---

## **11.4 Return value**

Returns a disposer.

---

## **11.5 Side effects**

`aria()` calls:

```js
node.setAttribute("aria-" + kebabKey, String(value));
node.removeAttribute("aria-" + kebabKey);
```

---

## **11.6 `aria()` vs `attr("aria-*")`**

This distinction matters.

### `aria()` boolean false

```js
aria(button, () => ({
  expanded: false
}));
```

Result:

```html
aria-expanded="false"
```

### `attr("aria-expanded")` boolean false

```js
attr(button, "aria-expanded", () => false);
```

Result:

```html
<!-- attribute removed -->
```

Prefer `aria()` when ARIA boolean state should remain explicit.

---

## **11.7 Examples**

### **Example 1 — Expand/collapse button**

```js
import { aria } from "./bindings.js";

aria(button, () => ({
  expanded: isOpen(),
  controls: "menu-panel",
}));
```

### **Example 2 — Validation state**

```js
aria(input, () => ({
  invalid: hasError(),
  describedBy: hasError() ? "email-error" : null,
}));
```

### **Example 3 — Label and role support**

```js
aria(dialog, () => ({
  label: "Preferences",
  modal: true,
}));
```

This sets:

```html
aria-label="Preferences"
aria-modal="true"
```

---

# **12. Built-In Registry Overrides**

At module load, `bindings.js` registers several built-in local binders.

These ensure common keys go through the intended helpers even before fallback routing.

## **12.1 Built-in registrations**

| Matcher         | Binder       |              |          |
| --------------- | ------------ | ------------ | -------- |
| `/^prop:(value  | checked      | disabled)$/` | `prop()` |
| `"text"`        | `text()`     |              |          |
| `"textContent"` | `text()`     |              |          |
| `"class"`       | `classMap()` |              |          |
| `"style"`       | `styleMap()` |              |          |

Because local registry resolution is **last registered wins**, application code can still override these later by calling `registerBinder()`.

---

# **13. Full Helper Comparison Table**

| Helper       | Best for             | Input shape             | Nullish behavior               | Special behavior                               |
| ------------ | -------------------- | ----------------------- | ------------------------------ | ---------------------------------------------- |
| `text()`     | Safe text rendering  | any value/getter        | `""`                           | high priority default                          |
| `attr()`     | attributes           | value/getter            | remove attribute               | `xlink:` / `xml:` namespaces                   |
| `prop()`     | DOM properties/forms | value/getter            | property-specific              | caret-safe `value`, boolean `checked/disabled` |
| `classMap()` | classes              | string/array/Set/object | no classes                     | diffed + chunked                               |
| `styleMap()` | inline styles        | string/object/null      | remove previous tracked styles | string uses `cssText`                          |
| `dataset()`  | `data-*` values      | object map              | delete keys                    | diffs previous keys                            |
| `aria()`     | accessibility state  | object map              | remove keys                    | boolean → `"true"` / `"false"`                 |

---

# **14. Production Usage Checklist**

Before shipping bindings-heavy UI, verify:

* You store disposers and call them on unmount.
* You use `text()` for user-visible untrusted strings.
* You do **not** bind untrusted values into `innerHTML`.
* You use `prop("value")` for text inputs when caret preservation matters.
* You use `aria()` for ARIA booleans instead of `attr("aria-*")`.
* You use `classMap()` instead of replacing huge class strings repeatedly.
* You tune the scheduler if class/style churn is heavy.
* You install plugin instrumentation in development, not noisy production logs.

---

# **15. Chapter Summary**

The built-in helper APIs are the clearest way to use `bindings.js` in production:

* `text()` for safe, high-priority text.
* `attr()` for attributes with remove-on-nullish semantics.
* `prop()` for properties and form state.
* `classMap()` for diffed, chunked class updates.
* `styleMap()` for diffed inline styles or CSS text.
* `dataset()` for `data-*` maps.
* `aria()` for accessible state with correct boolean strings.

Together, these helpers provide a compact, zero-dependency, scheduler-aware binding layer for RawNode Reactive.

---

## **CHAPTER 16 COMPLETE ✅**

Reply: **“Begin Chapter 17”** to continue.
