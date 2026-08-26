# **RawNode Reactive — resources/assets/js/reactive/libs/directives-on-bind.js Documentation**

## **CHAPTER 19 — Test Harnesses, Verification Patterns & QA Recipes**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter provides practical verification patterns for `directives-on-bind.js`.

The goal is to help you test that:

* `ron()` attaches and dispatches event handlers correctly
* `rbind()` writes text, props, attributes, classes, styles, dataset, and ARIA values correctly
* `disposeOnBind()` actually tears down bindings
* `compileOnBind()` activates legacy `r-on` / `r-bind` markup correctly
* scheduling behavior is understood and tested correctly
* common edge cases are covered before production release

This is not a replacement for your app’s full test suite. It is a focused QA guide for this module’s binding behavior.

---

# **2. Testing Philosophy**

`directives-on-bind.js` has one major testing wrinkle:

> **Most work is scheduled, not applied synchronously.**

So a good test must usually:

1. Create DOM nodes.
2. Call `ron()` or `rbind()`.
3. Wait for the internal queue to flush.
4. Assert DOM/event behavior.
5. Call `disposeOnBind(el)` or the returned `unbind()` function.
6. Verify cleanup.

A brittle test checks immediately after binding.

A reliable test waits at least one microtask.

---

# **3. Minimal Test Utilities**

The examples below use small utilities that work in browser-based tests.

## **3.1 Wait helpers**

```js
export function nextMicrotask() {
  return Promise.resolve();
}

export function nextFrame() {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

export function nextMacrotask() {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

/**
 * Safest generic wait for this module:
 * - handles default microtask mode
 * - gives scheduled attach/write work time to run
 */
export async function flushBindings() {
  await nextMicrotask();
  await nextMacrotask();
}
```

Use `flushBindings()` after calling `ron()` or `rbind()` before making assertions.

---

## **3.2 Tiny test assertion helpers**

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
```

---

# **4. Test Runtime Requirements**

Before tests can run, the module needs the external reactive primitives it expects:

* `rxEffect`
* `isSignal`

In a real RawNode Reactive test suite, these should come from the framework runtime.

For a standalone browser test harness, you can use a tiny effect shim.

---

## **4.1 Minimal standalone reactive shim**

```js
/**
 * Minimal test-only reactive shim.
 *
 * This is not a full RawNode Reactive implementation.
 * It is just enough for verifying directives-on-bind behavior in isolation.
 */
export function createTestSignal(initial) {
  let value = initial;
  const subscribers = new Set();

  function sig() {
    if (globalThis.__currentTestEffect) {
      subscribers.add(globalThis.__currentTestEffect);
    }

    return value;
  }

  sig.set = (next) => {
    value = typeof next === "function" ? next(value) : next;

    for (const subscriber of Array.from(subscribers)) {
      subscriber();
    }
  };

  return sig;
}

export function installTestReactivity() {
  globalThis.isSignal = (value) => {
    return typeof value === "function" && typeof value.set === "function";
  };

  globalThis.rxEffect = (fn) => {
    let disposed = false;

    function run() {
      if (disposed) return;

      globalThis.__currentTestEffect = run;

      try {
        fn();
      } finally {
        globalThis.__currentTestEffect = null;
      }
    }

    run();

    return () => {
      disposed = true;
    };
  };
}
```

> Warning
> This shim is for isolated verification only. Production apps should use the real RawNode Reactive effect/signal runtime.

---

# **5. Test Harness Setup**

A simple test page can import the module and run assertions.

```html
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>directives-on-bind tests</title>
  </head>
  <body>
    <div id="test-root"></div>

    <script type="module">
      import {
        ron,
        rbind,
        disposeOnBind,
        compileOnBind,
        setNonBlockingMode
      } from "./directives-on-bind.js";

      import {
        installTestReactivity,
        createTestSignal
      } from "./test-reactivity.js";

      import {
        assert,
        assertEqual,
        flushBindings
      } from "./test-utils.js";

      installTestReactivity();
      setNonBlockingMode("microtask");

      const root = document.getElementById("test-root");

      async function test(name, fn) {
        try {
          root.innerHTML = "";
          await fn();
          console.log(`✅ ${name}`);
        } catch (error) {
          console.error(`❌ ${name}`, error);
        }
      }

      await test("basic rbind textContent", async () => {
        const el = document.createElement("span");
        root.appendChild(el);

        rbind(el, "textContent", "Hello");
        await flushBindings();

        assertEqual(el.textContent, "Hello");
        disposeOnBind(el);
      });

      await test("basic ron click", async () => {
        const button = document.createElement("button");
        root.appendChild(button);

        let calls = 0;

        ron(button, "click", () => {
          calls++;
        });

        await flushBindings();

        button.dispatchEvent(new MouseEvent("click", { bubbles: true }));

        assertEqual(calls, 1);
        disposeOnBind(button);
      });
    </script>
  </body>
</html>
```

---

# **6. QA Recipe 1 — Verify Basic Text Binding**

## **Scenario**

You need to confirm that `rbind(el, "textContent", source)` writes text and handles `null` correctly.

## **Test**

```js
await test("rbind textContent writes strings and clears nullish values", async () => {
  const el = document.createElement("span");
  root.appendChild(el);

  const value = createTestSignal("Ready");

  rbind(el, "textContent", value);
  await flushBindings();

  assertEqual(el.textContent, "Ready");

  value.set(null);
  await flushBindings();

  assertEqual(el.textContent, "");

  disposeOnBind(el);
});
```

## **What this verifies**

* `textContent` binding stringifies non-null values.
* `null` / `undefined` become an empty string.
* The reactive effect reruns when the source changes.

---

# **7. QA Recipe 2 — Verify `value` Binding**

## **Scenario**

You need to verify that `value` writes to the property, not merely the attribute.

## **Test**

```js
await test("rbind value writes input.value", async () => {
  const input = document.createElement("input");
  root.appendChild(input);

  const value = createTestSignal("alpha");

  rbind(input, "value", value);
  await flushBindings();

  assertEqual(input.value, "alpha");

  value.set("beta");
  await flushBindings();

  assertEqual(input.value, "beta");

  disposeOnBind(input);
});
```

## **What this verifies**

* The binding writes `input.value`.
* Reactive updates continue after initial binding.
* The module’s value-like binding path is active.

---

# **8. QA Recipe 3 — Verify Boolean Bindings**

## **Scenario**

`checked` and `disabled` have special behavior: they update both the DOM property and boolean attribute presence.

## **Test**

```js
await test("rbind disabled syncs property and attribute", async () => {
  const button = document.createElement("button");
  root.appendChild(button);

  const disabled = createTestSignal(false);

  rbind(button, "disabled", disabled);
  await flushBindings();

  assertEqual(button.disabled, false);
  assert(!button.hasAttribute("disabled"), "disabled attribute should be absent");

  disabled.set(true);
  await flushBindings();

  assertEqual(button.disabled, true);
  assert(button.hasAttribute("disabled"), "disabled attribute should be present");

  disabled.set(false);
  await flushBindings();

  assertEqual(button.disabled, false);
  assert(!button.hasAttribute("disabled"), "disabled attribute should be removed");

  disposeOnBind(button);
});
```

## **What this verifies**

* Boolean state is reflected in both property and attribute.
* Falsy values remove the boolean attribute.

---

# **9. QA Recipe 4 — Verify Class Diffing**

## **Scenario**

The `class` binder should add and remove classes without blindly replacing everything.

## **Test**

```js
await test("rbind class object map diffs classList", async () => {
  const el = document.createElement("div");
  root.appendChild(el);

  const state = createTestSignal({
    card: true,
    active: false
  });

  rbind(el, "class", () => state());
  await flushBindings();

  assert(el.classList.contains("card"), "card class should exist");
  assert(!el.classList.contains("active"), "active class should not exist");

  state.set({
    card: true,
    active: true,
    disabled: true
  });

  await flushBindings();

  assert(el.classList.contains("card"), "card should remain");
  assert(el.classList.contains("active"), "active should be added");
  assert(el.classList.contains("disabled"), "disabled should be added");

  state.set({
    card: false,
    active: true
  });

  await flushBindings();

  assert(!el.classList.contains("card"), "card should be removed");
  assert(el.classList.contains("active"), "active should remain");
  assert(!el.classList.contains("disabled"), "disabled should be removed");

  disposeOnBind(el);
});
```

## **What this verifies**

* Object-map class binding works.
* Removed keys/classes are cleaned up.
* Existing classes are preserved only when still present in the next set.

---

# **10. QA Recipe 5 — Verify Style Diffing**

## **Scenario**

The `style` binder should update changed properties and remove stale ones.

## **Test**

```js
await test("rbind style object updates and removes properties", async () => {
  const el = document.createElement("div");
  root.appendChild(el);

  const style = createTestSignal({
    opacity: "1",
    display: "block"
  });

  rbind(el, "style", () => style());
  await flushBindings();

  assertEqual(el.style.getPropertyValue("opacity"), "1");
  assertEqual(el.style.getPropertyValue("display"), "block");

  style.set({
    opacity: "0.5"
  });

  await flushBindings();

  assertEqual(el.style.getPropertyValue("opacity"), "0.5");
  assertEqual(el.style.getPropertyValue("display"), "");

  style.set(null);
  await flushBindings();

  assertEqual(el.style.getPropertyValue("opacity"), "");

  disposeOnBind(el);
});
```

## **What this verifies**

* Object style binding sets individual properties.
* Missing properties are removed.
* `null` clears previously tracked style properties.

---

# **11. QA Recipe 6 — Verify Dataset and ARIA Bindings**

## **Scenario**

You need to confirm that namespaced bind keys work.

## **Test**

```js
await test("rbind dataset and aria bindings", async () => {
  const el = document.createElement("button");
  root.appendChild(el);

  const userId = createTestSignal(42);
  const expanded = createTestSignal("false");

  rbind(el, "dataset.userId", userId);
  rbind(el, "aria-expanded", expanded);

  await flushBindings();

  assertEqual(el.dataset.userId, "42");
  assertEqual(el.getAttribute("aria-expanded"), "false");

  userId.set(null);
  expanded.set(null);

  await flushBindings();

  assertEqual(el.dataset.userId, undefined);
  assert(!el.hasAttribute("aria-expanded"), "aria-expanded should be removed");

  disposeOnBind(el);
});
```

## **What this verifies**

* `dataset.*` writes to `el.dataset`.
* Nullish dataset values delete the dataset key.
* `aria-*` binds through attributes.
* Nullish ARIA values remove the attribute.

---

# **12. QA Recipe 7 — Verify Attribute vs Property Binding**

## **Scenario**

You need to ensure explicit prefixes behave as expected.

## **Test**

```js
await test("rbind attr and prop prefixes", async () => {
  const input = document.createElement("input");
  root.appendChild(input);

  rbind(input, "attr:value", "attribute-value");
  rbind(input, "prop:value", "property-value");

  await flushBindings();

  assertEqual(input.getAttribute("value"), "attribute-value");
  assertEqual(input.value, "property-value");

  disposeOnBind(input);
});
```

## **What this verifies**

* `attr:value` writes the HTML attribute.
* `prop:value` writes the DOM property.
* The two can differ.

---

# **13. QA Recipe 8 — Verify Delegated Click Events**

## **Scenario**

`ron()` defaults to delegation. You need to verify that a delegated event fires when the event bubbles through the root.

## **Test**

```js
await test("ron delegated click fires", async () => {
  const button = document.createElement("button");
  root.appendChild(button);

  let calls = 0;

  ron(button, "click", () => {
    calls++;
  });

  await flushBindings();

  button.dispatchEvent(new MouseEvent("click", {
    bubbles: true,
    cancelable: true
  }));

  assertEqual(calls, 1);

  disposeOnBind(button);
});
```

## **What this verifies**

* Delegated dispatch reaches the bound element.
* The event must bubble for normal delegated behavior.

---

# **14. QA Recipe 9 — Verify Direct Events**

## **Scenario**

You need direct `addEventListener` behavior, usually for precise event options.

## **Test**

```js
await test("ron direct click fires", async () => {
  const button = document.createElement("button");
  root.appendChild(button);

  let calls = 0;

  ron(button, "click", {
    delegate: false,
    handler() {
      calls++;
    }
  });

  await flushBindings();

  button.dispatchEvent(new MouseEvent("click", {
    bubbles: true,
    cancelable: true
  }));

  assertEqual(calls, 1);

  disposeOnBind(button);
});
```

## **What this verifies**

* `delegate: false` uses the direct listener path.
* Direct listener cleanup should be tied to `disposeOnBind(el)`.

---

# **15. QA Recipe 10 — Verify `once` Behavior**

## **Scenario**

A `once` handler should run only once.

## **Test**

```js
await test("ron once fires only once", async () => {
  const button = document.createElement("button");
  root.appendChild(button);

  let calls = 0;

  ron(button, "click", {
    once: true,
    handler() {
      calls++;
    }
  });

  await flushBindings();

  button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  button.dispatchEvent(new MouseEvent("click", { bubbles: true }));

  assertEqual(calls, 1);

  disposeOnBind(button);
});
```

## **What this verifies**

* Delegated `once` removes the element from the delegated target set after the first call.
* `once` is not a substitute for disposal.

---

# **16. QA Recipe 11 — Verify `self` Modifier**

## **Scenario**

A `self` handler should fire only when the event target is exactly the bound element.

## **Test**

```js
await test("ron self only fires for direct target", async () => {
  const button = document.createElement("button");
  const span = document.createElement("span");

  span.textContent = "label";
  button.appendChild(span);
  root.appendChild(button);

  let calls = 0;

  ron(button, "click", {
    self: true,
    handler() {
      calls++;
    }
  });

  await flushBindings();

  span.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  assertEqual(calls, 0, "child click should not fire self handler");

  button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  assertEqual(calls, 1, "direct button click should fire self handler");

  disposeOnBind(button);
});
```

## **What this verifies**

* `self` uses exact `event.target === el` semantics.
* Child clicks do not pass the filter.

---

# **17. QA Recipe 12 — Verify `key`, `code`, and Modifier-Key Filters**

## **Scenario**

Keyboard filters should match only the specified event properties.

## **Test**

```js
await test("ron key and ctrl filters", async () => {
  const input = document.createElement("input");
  root.appendChild(input);

  let calls = 0;

  ron(input, "keydown", {
    key: "k",
    ctrl: true,
    handler() {
      calls++;
    }
  });

  await flushBindings();

  input.dispatchEvent(new KeyboardEvent("keydown", {
    key: "k",
    ctrlKey: false,
    bubbles: true
  }));

  assertEqual(calls, 0, "key matched but ctrl was missing");

  input.dispatchEvent(new KeyboardEvent("keydown", {
    key: "k",
    ctrlKey: true,
    bubbles: true
  }));

  assertEqual(calls, 1, "key and ctrl matched");

  disposeOnBind(input);
});
```

## **What this verifies**

* `key` compares against `event.key`.
* `ctrl: true` requires `event.ctrlKey === true`.
* False modifier options do not mean “must be unpressed”; they mean “do not filter.”

---

# **18. QA Recipe 13 — Verify `prevent` and `stop`**

## **Scenario**

`prevent` and `stop` are wrappers that call `preventDefault()` and `stopPropagation()`.

## **Test**

```js
await test("ron prevent prevents default", async () => {
  const button = document.createElement("button");
  root.appendChild(button);

  ron(button, "click", {
    prevent: true,
    handler() {}
  });

  await flushBindings();

  const event = new MouseEvent("click", {
    bubbles: true,
    cancelable: true
  });

  button.dispatchEvent(event);

  assertEqual(event.defaultPrevented, true);

  disposeOnBind(button);
});
```

## **What this verifies**

* `prevent: true` calls `event.preventDefault()`.
* Use with care on broad listeners because wrapper order can make prevention more aggressive than intended.

---

# **19. QA Recipe 14 — Verify `when` Reactive Enable/Disable**

## **Scenario**

A handler should only run when `when` resolves truthy.

## **Test**

```js
await test("ron when toggles handler", async () => {
  const button = document.createElement("button");
  root.appendChild(button);

  const enabled = createTestSignal(true);
  let calls = 0;

  ron(button, "click", {
    when: enabled,
    handler() {
      calls++;
    }
  });

  await flushBindings();

  button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  assertEqual(calls, 1);

  enabled.set(false);
  await flushBindings();

  button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  assertEqual(calls, 1, "disabled handler should not run");

  enabled.set(true);
  await flushBindings();

  button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  assertEqual(calls, 2, "re-enabled handler should run");

  disposeOnBind(button);
});
```

## **What this verifies**

* `when` is read reactively when provided as a signal.
* Delegated mode handles enable/disable cleanly through the registry.

---

# **20. QA Recipe 15 — Verify Debounce Cleanup**

## **Scenario**

A debounced event should not fire after the element is disposed.

## **Test**

```js
await test("ron debounce timer is cleared on dispose", async () => {
  const input = document.createElement("input");
  root.appendChild(input);

  let calls = 0;

  ron(input, "input", {
    debounceMs: 30,
    handler() {
      calls++;
    }
  });

  await flushBindings();

  input.dispatchEvent(new Event("input", { bubbles: true }));

  disposeOnBind(input);

  await new Promise((resolve) => setTimeout(resolve, 60));

  assertEqual(calls, 0, "debounced handler should not run after disposal");
});
```

## **What this verifies**

* Debounce timers are registered for cleanup.
* Disposal cancels pending debounce execution.

---

# **21. QA Recipe 16 — Verify `compileOnBind()`**

## **Scenario**

You need to confirm that legacy attributes are scanned, bound, removed, and cleaned up.

## **Test**

```js
await test("compileOnBind wires legacy r-on and r-bind", async () => {
  const container = document.createElement("div");

  container.innerHTML = `
    <button r-on:click="inc">+</button>
    <span r-bind="label"></span>
  `;

  root.appendChild(container);

  let count = 0;

  const ctx = {
    inc() {
      count++;
    },
    label() {
      return `Count: ${count}`;
    }
  };

  const button = container.querySelector("button");
  const span = container.querySelector("span");

  const unbind = compileOnBind(container, ctx);

  await flushBindings();

  assert(!button.hasAttribute("r-on:click"), "r-on attribute should be removed");
  assert(!span.hasAttribute("r-bind"), "r-bind attribute should be removed");

  button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  assertEqual(count, 1);

  unbind();
});
```

## **What this verifies**

* `compileOnBind()` scans descendants.
* `r-on:*` resolves through `ctx`.
* `r-bind` maps to `textContent`.
* Processed directive attributes are removed.
* Returned `unbind()` is callable.

---

# **22. QA Recipe 17 — Verify `compileOnBind()` Object Event Map**

## **Scenario**

Legacy `r-on="handlers"` should bind every event in the resolved object.

## **Test**

```js
await test("compileOnBind supports r-on object event map", async () => {
  const el = document.createElement("div");

  el.setAttribute("r-on", "handlers");
  root.appendChild(el);

  let enter = 0;
  let leave = 0;

  const ctx = {
    handlers: {
      mouseenter() {
        enter++;
      },
      mouseleave() {
        leave++;
      }
    }
  };

  const unbind = compileOnBind(el, ctx);

  await flushBindings();

  el.dispatchEvent(new MouseEvent("mouseenter", { bubbles: true }));
  el.dispatchEvent(new MouseEvent("mouseleave", { bubbles: true }));

  assertEqual(enter, 1);
  assertEqual(leave, 1);

  unbind();
});
```

## **What this verifies**

* `r-on` with an object maps object keys to event names.
* Multiple events can be bound from one legacy attribute.

---

# **23. QA Recipe 18 — Verify Disposal Stops Future Effects**

## **Scenario**

After disposal, reactive updates should no longer write to the DOM.

## **Test**

```js
await test("disposeOnBind stops rbind effect", async () => {
  const el = document.createElement("span");
  root.appendChild(el);

  const value = createTestSignal("before");

  rbind(el, "textContent", value);
  await flushBindings();

  assertEqual(el.textContent, "before");

  disposeOnBind(el);

  value.set("after");
  await flushBindings();

  assertEqual(el.textContent, "before", "text should not update after disposal");
});
```

## **What this verifies**

* `rbind()` registers the effect disposer.
* `disposeOnBind(el)` calls that disposer.
* Disposed bindings stop responding to reactive changes.

---

# **24. QA Recipe 19 — Verify Custom Binder Resolution**

## **Scenario**

Custom binders should be used before fallback binding logic.

## **Test**

```js
await test("registerBinder custom key", async () => {
  const el = document.createElement("span");
  root.appendChild(el);

  registerBinder("test:upper", (el, _key, get) => {
    const stop = rxEffect(() => {
      const value = get();

      queueMicrotask(() => {
        el.textContent = String(value ?? "").toUpperCase();
      });
    }, [get]);

    return () => stop();
  });

  const value = createTestSignal("hello");

  rbind(el, "test:upper", value);
  await flushBindings();

  assertEqual(el.textContent, "HELLO");

  value.set("rawnode");
  await flushBindings();

  assertEqual(el.textContent, "RAWNODE");

  disposeOnBind(el);
});
```

## **What this verifies**

* Custom binder matching works.
* Custom binder disposer is registered.
* Custom binder authors are responsible for their own scheduling.

---

# **25. QA Recipe 20 — Verify Custom Binder Override**

## **Scenario**

Because binder lookup scans from the end, a later binder can override an earlier matching binder.

## **Test**

```js
await test("registerBinder last registered wins", async () => {
  const el = document.createElement("span");
  root.appendChild(el);

  registerBinder("test:override", (el) => {
    el.textContent = "first";
    return () => {};
  });

  registerBinder("test:override", (el) => {
    el.textContent = "second";
    return () => {};
  });

  rbind(el, "test:override", null);
  await flushBindings();

  assertEqual(el.textContent, "second");

  disposeOnBind(el);
});
```

## **What this verifies**

* Later registered binders take precedence over earlier ones.

---

# **26. Regression Checklist**

Before shipping a change that touches this module or an adapter around it, run through this checklist.

## **26.1 Scheduler regressions**

* [ ] DOM writes still happen after binding.
* [ ] Updates still flush in `microtask` mode.
* [ ] `raf` mode does not block interactions.
* [ ] `idle` mode falls back safely where unsupported.
* [ ] Large batches do not freeze the page.

## **26.2 Event regressions**

* [ ] Delegated click works.
* [ ] Direct listener works.
* [ ] `once` works.
* [ ] `when` toggles on/off.
* [ ] `outside` fires only for outside targets.
* [ ] Passive defaults do not break expected scroll behavior.
* [ ] `stop` / `prevent` behavior remains understood and tested.

## **26.3 Binding regressions**

* [ ] Text binding is safe and nullish values clear.
* [ ] `value` updates properties and preserves normal typing behavior.
* [ ] `checked` and `disabled` sync property + attribute.
* [ ] `class` diffing adds/removes correctly.
* [ ] `style` object diffing removes stale styles.
* [ ] `dataset.*` and `aria-*` work.
* [ ] `attr:*` and `prop:*` remain distinct.

## **26.4 Cleanup regressions**

* [ ] `disposeOnBind(el)` stops effects.
* [ ] Delegated targets are removed on disposal.
* [ ] Debounce timers are canceled.
* [ ] Direct/outside listeners are removed on disposal.
* [ ] `compileOnBind()` returned `unbind()` disposes all bound nodes.

---

# **27. Testing Anti-Patterns**

Avoid these patterns when testing this module.

## **27.1 Asserting synchronously after binding**

```js
// ❌ Fragile
rbind(el, "textContent", "Hello");
assertEqual(el.textContent, "Hello");
```

Use:

```js
// ✅ Reliable
rbind(el, "textContent", "Hello");
await flushBindings();
assertEqual(el.textContent, "Hello");
```

---

## **27.2 Dispatching an event before attachment flushes**

```js
// ❌ Fragile
ron(button, "click", handler);
button.click();
```

Use:

```js
// ✅ Reliable
ron(button, "click", handler);
await flushBindings();
button.click();
```

---

## **27.3 Forgetting cleanup between tests**

```js
// ❌ Fragile
rbind(el, "textContent", value);
// test ends with binding still active
```

Use:

```js
// ✅ Reliable
try {
  rbind(el, "textContent", value);
  await flushBindings();
  // assertions
} finally {
  disposeOnBind(el);
}
```

---

## **27.4 Testing delegated listeners only through DevTools inspection**

A delegated listener may not appear on the target element.

Test behavior, not implementation visibility:

```js
button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
assertEqual(calls, 1);
```

---

# **28. Summary**

A reliable `directives-on-bind.js` test suite should verify:

* scheduled DOM updates
* delegated and direct event paths
* modifiers and filters
* value-like binding behavior
* class/style diffing
* namespaced bindings (`dataset.*`, `aria-*`)
* custom binder behavior
* legacy `compileOnBind()` scanning
* explicit cleanup

The most important testing rule is simple:

> **Bind, wait for the scheduler, assert behavior, then dispose.**

That mirrors how the module behaves in production and prevents false failures caused by its non-blocking design.

---

Reply: **“Begin Chapter 20”** to continue.
