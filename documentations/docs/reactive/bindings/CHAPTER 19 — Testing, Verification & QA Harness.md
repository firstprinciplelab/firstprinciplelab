# **RawNode Reactive — `bindings.js` Documentation**

## **CHAPTER 19 — Testing, Verification & QA Harness**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter provides a practical testing strategy for `resources/assets/js/reactive/libs/bindings.js`.

The goal is simple:

> Prove that bindings update the DOM correctly, schedule work predictably, clean up safely, and do not regress across future RawNode Reactive releases.

Because `bindings.js` is intentionally small and browser-native, the best tests are also small:

* create a DOM node,
* attach a binding,
* update a signal/source,
* wait for the scheduler,
* assert the DOM result,
* dispose the binding,
* verify no further updates happen.

This chapter focuses on **testable behavior confirmed by the source**, not on framework assumptions.

---

# **2. What Should Be Tested**

A complete QA pass for `bindings.js` should cover five areas:

| Area               | What to verify                                                           |
| ------------------ | ------------------------------------------------------------------------ |
| Binding output     | Text, attributes, properties, classes, styles, dataset, ARIA             |
| Scheduler behavior | Updates are async/scheduled; priorities work as expected                 |
| Cleanup            | Disposers stop future reactive updates                                   |
| Extension points   | Custom binders and plugins behave safely                                 |
| Edge cases         | Nullish values, booleans, ARIA false, caret preservation, invalid tokens |

---

# **3. Minimal Test Harness**

You can test `bindings.js` without a full test framework. The following harness works in a browser or DOM-capable test environment.

```js
export function assert(condition, message = "Assertion failed") {
  if (!condition) {
    throw new Error(message);
  }
}

export function assertEqual(actual, expected, message = "Values are not equal") {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

export function nextMicrotask() {
  return Promise.resolve();
}

export function nextFrame() {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

export async function waitForBindings() {
  // In microtask mode, one microtask is often enough.
  // In raf mode, use a frame.
  await nextMicrotask();
  await nextFrame();
}
```

> Note
> `bindings.js` supports multiple scheduler modes. A robust test helper waits for both a microtask and a frame unless your test explicitly configures one mode.

---

# **4. Recommended Test Setup**

Set a deterministic scheduler before running tests:

```js
import { setBindingScheduler } from "./bindings.js";

setBindingScheduler({
  mode: "microtask",
  sliceMs: 7,
  defaultPriority: "normal",
});
```

Why this helps:

* microtask mode is fast for tests,
* `sliceMs` is explicit,
* default priority is predictable.

If testing frame-aligned behavior, switch to:

```js
setBindingScheduler({
  mode: "raf",
  sliceMs: 7,
  defaultPriority: "normal",
});
```

---

# **5. Testing `text()`**

## **5.1 Scenario**

Verify that `text()` renders values through `textContent` and converts nullish values to an empty string.

## **5.2 Test**

```js
import { signal } from "./effect-shim.js";
import { text } from "./bindings.js";
import { assertEqual, waitForBindings } from "./test-utils.js";

export async function testTextBinding() {
  const value = signal("Hello");
  const el = document.createElement("div");

  const dispose = text(el, value);

  await waitForBindings();
  assertEqual(el.textContent, "Hello", "text() should set initial text");

  value.set("World");
  await waitForBindings();
  assertEqual(el.textContent, "World", "text() should update text");

  value.set(null);
  await waitForBindings();
  assertEqual(el.textContent, "", "text() should render null as empty string");

  dispose();
}
```

## **5.3 What this proves**

* `text()` binds to `textContent`.
* Signal updates reach the DOM.
* Nullish values become `""`.
* The returned disposer is callable.

---

# **6. Testing `attr()`**

## **6.1 Scenario**

Verify attribute set/remove semantics.

## **6.2 Test**

```js
import { signal } from "./effect-shim.js";
import { attr } from "./bindings.js";
import { assert, assertEqual, waitForBindings } from "./test-utils.js";

export async function testAttrBinding() {
  const value = signal("Profile");
  const el = document.createElement("button");

  const dispose = attr(el, "title", value);

  await waitForBindings();
  assertEqual(el.getAttribute("title"), "Profile");

  value.set(false);
  await waitForBindings();
  assert(!el.hasAttribute("title"), "false should remove the attribute");

  value.set(true);
  await waitForBindings();
  assertEqual(el.getAttribute("title"), "", "true should set empty attribute");

  value.set("Ready");
  await waitForBindings();
  assertEqual(el.getAttribute("title"), "Ready");

  value.set(undefined);
  await waitForBindings();
  assert(!el.hasAttribute("title"), "undefined should remove the attribute");

  dispose();
}
```

## **6.3 What this proves**

* String values set attributes.
* `false`, `null`, and `undefined` remove attributes.
* `true` creates an empty attribute for non-ARIA names.

---

# **7. Testing `prop()`**

## **7.1 Scenario**

Verify property binding for boolean properties and text input values.

## **7.2 Checkbox test**

```js
import { signal } from "./effect-shim.js";
import { prop } from "./bindings.js";
import { assert, waitForBindings } from "./test-utils.js";

export async function testCheckedPropBinding() {
  const checked = signal(false);
  const input = document.createElement("input");
  input.type = "checkbox";

  const dispose = prop(input, "checked", checked);

  await waitForBindings();
  assert(input.checked === false, "checkbox should start unchecked");
  assert(!input.hasAttribute("checked"), "checked attr should be absent when false");

  checked.set(true);
  await waitForBindings();
  assert(input.checked === true, "checkbox property should be true");
  assert(input.hasAttribute("checked"), "checked attr should be present when true");

  checked.set(false);
  await waitForBindings();
  assert(input.checked === false, "checkbox property should be false again");
  assert(!input.hasAttribute("checked"), "checked attr should be removed again");

  dispose();
}
```

## **7.3 Text input test**

```js
import { signal } from "./effect-shim.js";
import { prop } from "./bindings.js";
import { assertEqual, waitForBindings } from "./test-utils.js";

export async function testValuePropBinding() {
  const value = signal("Ada");
  const input = document.createElement("input");
  input.type = "text";

  const dispose = prop(input, "value", value);

  await waitForBindings();
  assertEqual(input.value, "Ada");

  value.set("Grace");
  await waitForBindings();
  assertEqual(input.value, "Grace");

  value.set(null);
  await waitForBindings();
  assertEqual(input.value, "");

  dispose();
}
```

## **7.4 What this proves**

* `checked` and `disabled` should be tested as property + reflected attribute.
* `value` should be tested as a string-like DOM property.
* Nullish `value` becomes an empty string.

---

# **8. Testing `classMap()`**

## **8.1 Scenario**

Verify that class maps support object, string, array, and removal behavior.

## **8.2 Object map test**

```js
import { signal } from "./effect-shim.js";
import { classMap } from "./bindings.js";
import { assert, waitForBindings } from "./test-utils.js";

export async function testClassMapObject() {
  const flags = signal({
    active: true,
    disabled: false,
  });

  const el = document.createElement("div");
  const dispose = classMap(el, flags);

  await waitForBindings();
  assert(el.classList.contains("active"), "active class should be present");
  assert(!el.classList.contains("disabled"), "disabled class should be absent");

  flags.set({
    active: false,
    disabled: true,
  });

  await waitForBindings();
  assert(!el.classList.contains("active"), "active class should be removed");
  assert(el.classList.contains("disabled"), "disabled class should be present");

  dispose();
}
```

## **8.3 String mode test**

```js
import { signal } from "./effect-shim.js";
import { classMap } from "./bindings.js";
import { assert, waitForBindings } from "./test-utils.js";

export async function testClassMapString() {
  const classes = signal("one two");
  const el = document.createElement("div");

  const dispose = classMap(el, classes);

  await waitForBindings();
  assert(el.classList.contains("one"));
  assert(el.classList.contains("two"));

  classes.set("two three");
  await waitForBindings();
  assert(!el.classList.contains("one"));
  assert(el.classList.contains("two"));
  assert(el.classList.contains("three"));

  dispose();
}
```

## **8.4 What this proves**

* `classMap()` diffs previous and next classes.
* Removed classes disappear.
* Added classes appear.
* String input is split by whitespace.

> Warning
> Avoid invalid class tokens in tests unless you are explicitly testing error behavior. `classList.add()` can throw for invalid tokens, and scheduler-level error swallowing can make that hard to diagnose without instrumentation.

---

# **9. Testing `styleMap()`**

## **9.1 Scenario**

Verify object style diffing, nullish clearing, and CSS string mode.

## **9.2 Object style test**

```js
import { signal } from "./effect-shim.js";
import { styleMap } from "./bindings.js";
import { assertEqual, waitForBindings } from "./test-utils.js";

export async function testStyleMapObject() {
  const styles = signal({
    "opacity": "0.5",
    "background-color": "red",
  });

  const el = document.createElement("div");
  const dispose = styleMap(el, styles);

  await waitForBindings();
  assertEqual(el.style.getPropertyValue("opacity"), "0.5");
  assertEqual(el.style.getPropertyValue("background-color"), "red");

  styles.set({
    "opacity": "1",
  });

  await waitForBindings();
  assertEqual(el.style.getPropertyValue("opacity"), "1");
  assertEqual(el.style.getPropertyValue("background-color"), "");

  styles.set(null);
  await waitForBindings();
  assertEqual(el.style.getPropertyValue("opacity"), "");

  dispose();
}
```

## **9.3 CSS string mode test**

```js
import { signal } from "./effect-shim.js";
import { styleMap } from "./bindings.js";
import { assert, waitForBindings } from "./test-utils.js";

export async function testStyleMapString() {
  const css = signal("display: block; opacity: 0.25;");
  const el = document.createElement("div");

  const dispose = styleMap(el, css);

  await waitForBindings();
  assert(el.style.cssText.includes("opacity"), "cssText should include opacity");

  dispose();
}
```

## **9.4 What this proves**

* Object maps use individual style properties.
* Missing previous keys are removed.
* `null` clears previously tracked style keys.
* String input uses `cssText`.

---

# **10. Testing `dataset()`**

## **10.1 Scenario**

Verify dataset map diffing and nullish deletion.

## **10.2 Test**

```js
import { signal } from "./effect-shim.js";
import { dataset } from "./bindings.js";
import { assertEqual, assert, waitForBindings } from "./test-utils.js";

export async function testDatasetBinding() {
  const data = signal({
    userId: 42,
    role: "admin",
  });

  const el = document.createElement("div");
  const dispose = dataset(el, data);

  await waitForBindings();
  assertEqual(el.dataset.userId, "42");
  assertEqual(el.dataset.role, "admin");

  data.set({
    userId: null,
    section: "dashboard",
  });

  await waitForBindings();
  assert(!("userId" in el.dataset), "null should delete dataset key");
  assert(!("role" in el.dataset), "missing previous key should be deleted");
  assertEqual(el.dataset.section, "dashboard");

  dispose();
}
```

## **10.3 What this proves**

* Dataset values are stringified.
* Nullish values delete dataset keys.
* Missing previous keys are removed.

---

# **11. Testing `aria()`**

## **11.1 Scenario**

Verify ARIA boolean normalization and key removal.

## **11.2 Test**

```js
import { signal } from "./effect-shim.js";
import { aria } from "./bindings.js";
import { assert, assertEqual, waitForBindings } from "./test-utils.js";

export async function testAriaBinding() {
  const state = signal({
    expanded: false,
    controls: "panel",
  });

  const button = document.createElement("button");
  const dispose = aria(button, state);

  await waitForBindings();
  assertEqual(button.getAttribute("aria-expanded"), "false");
  assertEqual(button.getAttribute("aria-controls"), "panel");

  state.set({
    expanded: true,
    busy: true,
  });

  await waitForBindings();
  assertEqual(button.getAttribute("aria-expanded"), "true");
  assertEqual(button.getAttribute("aria-busy"), "true");
  assert(!button.hasAttribute("aria-controls"), "missing previous key should be removed");

  dispose();
}
```

## **11.3 What this proves**

* Boolean ARIA values become `"true"` / `"false"`.
* Missing keys remove previous attributes.
* Camel-case keys are converted to kebab-style ARIA names.

---

# **12. Testing `bind()` Routing**

## **12.1 Scenario**

Verify that `bind()` routes keys correctly.

## **12.2 Test**

```js
import { signal } from "./effect-shim.js";
import { bind } from "./bindings.js";
import { assert, assertEqual, waitForBindings } from "./test-utils.js";

export async function testBindRouting() {
  const value = signal("Hello");

  const el = document.createElement("div");

  const offText = bind(el, "text", value);
  await waitForBindings();
  assertEqual(el.textContent, "Hello");

  const offAttr = bind(el, "attr:title", () => "Greeting");
  await waitForBindings();
  assertEqual(el.getAttribute("title"), "Greeting");

  const offDataset = bind(el, "dataset.userId", () => 123);
  await waitForBindings();
  assertEqual(el.dataset.userId, "123");

  const offClass = bind(el, "class", () => ({ active: true }));
  await waitForBindings();
  assert(el.classList.contains("active"));

  offText();
  offAttr();
  offDataset();
  offClass();
}
```

## **12.3 What this proves**

* `text` routes to text binding.
* `attr:*` routes to attribute binding.
* `dataset.*` route works.
* `class` route reaches class mapping.

---

# **13. Testing Disposers**

## **13.1 Scenario**

Verify that calling a disposer prevents future reactive updates.

## **13.2 Test**

```js
import { signal } from "./effect-shim.js";
import { text } from "./bindings.js";
import { assertEqual, waitForBindings } from "./test-utils.js";

export async function testDisposerStopsUpdates() {
  const value = signal("before");
  const el = document.createElement("div");

  const dispose = text(el, value);

  await waitForBindings();
  assertEqual(el.textContent, "before");

  dispose();

  value.set("after");
  await waitForBindings();

  assertEqual(
    el.textContent,
    "before",
    "DOM should not update after disposer is called"
  );
}
```

## **13.3 Important nuance**

This verifies future reactive updates stop.

It does not prove that already queued work is cancelled. `bindings.js` does not expose queue cancellation for already scheduled DOM tasks.

---

# **14. Testing Plugins**

## **14.1 Scenario**

Verify plugin hooks fire for create, update, idle, and errors.

## **14.2 Create/update/idle test**

```js
import { signal } from "./effect-shim.js";
import { text, useBindingsPlugin } from "./bindings.js";
import { assert, waitForBindings } from "./test-utils.js";

export async function testPluginHooks() {
  const events = [];

  const offPlugin = useBindingsPlugin({
    onBindCreate(payload) {
      events.push(["create", payload.key]);
    },
    onBindUpdate(payload) {
      events.push(["update", payload.key]);
    },
    onIdle() {
      events.push(["idle"]);
    },
  });

  const value = signal("A");
  const el = document.createElement("div");

  const dispose = text(el, value);

  await waitForBindings();

  value.set("B");
  await waitForBindings();

  assert(events.some((e) => e[0] === "create"), "plugin should receive create");
  assert(events.some((e) => e[0] === "update"), "plugin should receive update");
  assert(events.some((e) => e[0] === "idle"), "plugin should receive idle");

  dispose();
  offPlugin();
}
```

## **14.3 Plugin safety test**

```js
import { useBindingsPlugin, text } from "./bindings.js";
import { assertEqual, waitForBindings } from "./test-utils.js";

export async function testPluginErrorsAreSwallowed() {
  const offPlugin = useBindingsPlugin({
    onBindUpdate() {
      throw new Error("plugin should not break bindings");
    }
  });

  const el = document.createElement("div");

  const dispose = text(el, () => "Still works");

  await waitForBindings();

  assertEqual(el.textContent, "Still works");

  dispose();
  offPlugin();
}
```

## **14.4 What this proves**

* Plugins receive lifecycle hooks.
* Plugin exceptions do not break bindings.
* `onIdle` is observable after the queue drains.

---

# **15. Testing Custom Binders**

## **15.1 Scenario**

Verify `registerBinder()` can override a key and that the disposer unregisters it.

## **15.2 Test**

```js
import { bind, registerBinder, text } from "./bindings.js";
import { assertEqual, waitForBindings } from "./test-utils.js";

export async function testRegisterBinderOverride() {
  const unregister = registerBinder("money", (el, _key, get, opts) => {
    return text(el, () => `$${Number(get()).toFixed(2)}`, opts);
  });

  const el = document.createElement("span");
  const dispose = bind(el, "money", () => 12.5);

  await waitForBindings();
  assertEqual(el.textContent, "$12.50");

  dispose();
  unregister();
}
```

## **15.3 Last-registered-wins test**

```js
import { bind, registerBinder, text } from "./bindings.js";
import { assertEqual, waitForBindings } from "./test-utils.js";

export async function testLastRegisteredWins() {
  const offA = registerBinder("demo", (el, _key, get, opts) => {
    return text(el, () => "A", opts);
  });

  const offB = registerBinder("demo", (el, _key, get, opts) => {
    return text(el, () => "B", opts);
  });

  const el = document.createElement("div");
  const dispose = bind(el, "demo", () => null);

  await waitForBindings();
  assertEqual(el.textContent, "B", "last registered binder should win");

  dispose();
  offB();
  offA();
}
```

---

# **16. Edge Case Regression Tests**

## **16.1 `aria()` false should stay explicit**

```js
import { aria } from "./bindings.js";
import { assertEqual, waitForBindings } from "./test-utils.js";

export async function testAriaFalseIsStringFalse() {
  const el = document.createElement("button");

  const dispose = aria(el, () => ({
    expanded: false
  }));

  await waitForBindings();

  assertEqual(el.getAttribute("aria-expanded"), "false");

  dispose();
}
```

## **16.2 `attr("aria-*", false)` removes attribute**

```js
import { attr } from "./bindings.js";
import { assert, waitForBindings } from "./test-utils.js";

export async function testAttrAriaFalseRemoves() {
  const el = document.createElement("button");

  const dispose = attr(el, "aria-expanded", () => false);

  await waitForBindings();

  assert(!el.hasAttribute("aria-expanded"));

  dispose();
}
```

## **16.3 These two tests should both exist**

They verify one of the easiest-to-miss behavioral distinctions:

```txt
aria({ expanded: false })         → aria-expanded="false"
attr("aria-expanded", false)      → attribute removed
```

---

# **17. Suggested Test Suite Layout**

A clean test suite might look like this:

```txt
bindings.tests/
  test-utils.js
  text.test.js
  attr.test.js
  prop.test.js
  classMap.test.js
  styleMap.test.js
  dataset.test.js
  aria.test.js
  bind-routing.test.js
  scheduler.test.js
  plugins.test.js
  registry.test.js
  edge-cases.test.js
```

Recommended grouping:

| File                   | Covers                                             |
| ---------------------- | -------------------------------------------------- |
| `text.test.js`         | safe text rendering                                |
| `attr.test.js`         | attribute set/remove semantics                     |
| `prop.test.js`         | property binding, boolean reflection, input values |
| `classMap.test.js`     | class diffing                                      |
| `styleMap.test.js`     | style diffing and clearing                         |
| `dataset.test.js`      | dataset map diffing                                |
| `aria.test.js`         | ARIA normalization                                 |
| `bind-routing.test.js` | unified `bind()` key routing                       |
| `plugins.test.js`      | lifecycle hooks and swallowed plugin errors        |
| `registry.test.js`     | custom binder matching and override order          |
| `edge-cases.test.js`   | known quirks and regression cases                  |

---

# **18. Manual Browser QA Checklist**

Before publishing a new version of `bindings.js`, manually verify:

* [ ] Text updates are visible without HTML parsing.
* [ ] Attribute false/null/undefined removes attributes.
* [ ] Boolean props reflect both property and attribute.
* [ ] Text input value updates preserve caret while focused.
* [ ] `classMap()` updates large class sets without freezing.
* [ ] `styleMap()` removes old keys when the next map omits them.
* [ ] `dataset()` deletes missing and nullish keys.
* [ ] `aria()` writes `"false"` for boolean false.
* [ ] Plugins see create/update/idle hooks.
* [ ] Custom binders override built-ins when registered later.
* [ ] Disposers stop future updates.
* [ ] No accidental `innerHTML` binding is introduced in tests or demos.

---

# **19. CI Recommendations**

For continuous integration:

1. Run DOM tests in a browser-like environment.
2. Explicitly configure the binding scheduler at test startup.
3. Avoid relying on exact millisecond timing.
4. Test scheduler behavior with “eventually” assertions, not immediate assertions.
5. Keep plugin instrumentation tests small.
6. Add regression tests for known quirks before refactoring.

Example “eventually” helper:

```js
export async function eventually(assertion, attempts = 10) {
  let lastError;

  for (let i = 0; i < attempts; i++) {
    try {
      assertion();
      return;
    } catch (err) {
      lastError = err;
      await Promise.resolve();
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
  }

  throw lastError;
}
```

Usage:

```js
await eventually(() => {
  assertEqual(el.textContent, "Expected");
});
```

This is better than assuming a single tick always settles every scheduler mode.

---

# **20. Chapter Summary**

A strong `bindings.js` test suite should verify:

* each built-in helper’s DOM semantics,
* async/scheduled update behavior,
* disposer cleanup,
* plugin safety,
* custom binder precedence,
* known edge cases,
* and production hardening expectations.

Testing this module is not about mocking internals.

It is about proving the public contract:

```txt
source changes
  → binding observes it
  → scheduled DOM work applies it
  → disposer stops it
```

That is the core promise of RawNode Reactive Bindings.

---

## **CHAPTER 19 COMPLETE ✅**

Reply: **“Begin Chapter 20”** to continue.
