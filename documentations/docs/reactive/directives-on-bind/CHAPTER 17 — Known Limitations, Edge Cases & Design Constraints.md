# **RawNode Reactive — resources/assets/js/reactive/libs/directives-on-bind.js Documentation**

## **CHAPTER 17 — Known Limitations, Edge Cases & Design Constraints**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter documents the **intentional constraints**, **sharp edges**, and **implementation-specific limitations** of `directives-on-bind.js`.

The module is small, fast, and highly practical—but it is not magic. It makes several tradeoffs:

* bindings are scheduled, not synchronous
* delegation is optimized for scale, not every event edge case
* cleanup is explicit
* `compileOnBind()` is legacy and intentionally minimal
* extension APIs are powerful, but not unlimited

This chapter helps you use the module with production confidence by making those boundaries explicit.

---

# **2. Limitation: DOM Work Is Scheduled, Not Immediate**

Most DOM writes and event attach/detach operations are pushed through the internal queue.

That means this:

```js
rbind(el, "textContent", "Hello");

console.log(el.textContent);
```

may not log `"Hello"` immediately in the same synchronous call stack.

The update is queued through the module’s non-blocking scheduler.

---

## **2.1 Why this limitation exists**

The module is designed for directive-heavy UIs where many bindings may update at once.

Instead of mutating DOM synchronously inside every reactive effect, it queues work and flushes it cooperatively.

This protects the UI from long synchronous bursts.

---

## **2.2 Practical rule**

When testing or reading updated DOM, wait for a tick:

```js
rbind(el, "textContent", "Hello");

await Promise.resolve();

console.log(el.textContent); // "Hello" in default microtask mode
```

For `raf` or large queues, use a safer wait:

```js
await new Promise(resolve => setTimeout(resolve, 0));
```

---

## **2.3 What not to do**

Avoid code that assumes immediate DOM mutation:

```js
// ❌ Fragile
rbind(label, "textContent", "Saved");
if (label.textContent === "Saved") {
  doSomething();
}
```

Prefer state-driven logic instead:

```js
// ✅ Better
const saved = true;
rbind(label, "textContent", () => saved ? "Saved" : "Unsaved");
```

---

# **3. Limitation: Scheduled Errors Are Swallowed**

The queue runner catches errors from queued functions and ignores them.

This makes the scheduler resilient, but it can make debugging harder.

```js
try {
  fn();
} catch {
  // swallowed internally
}
```

---

## **3.1 Practical impact**

If a getter returns an invalid value or a custom binder schedules a failing DOM write, you may observe:

* the DOM does not update
* no error appears in the console
* later queued work still runs

---

## **3.2 Debugging pattern**

Wrap suspicious getters or handlers with explicit logging:

```js
rbind(el, "textContent", () => {
  const value = computeValue();

  console.debug("[rbind:textContent]", value);

  return value;
});
```

For custom binders, add your own guarded diagnostics:

```js
registerBinder("debugText", (el, _key, get) => {
  const stop = rxEffect(() => {
    const value = get();

    queueMicrotask(() => {
      try {
        el.textContent = String(value ?? "");
      } catch (error) {
        console.error("[debugText binder failed]", error);
      }
    });
  }, [get]);

  return () => stop();
});
```

---

# **4. Limitation: `rxEffect` and `isSignal` Are External**

This file does not import or define:

* `rxEffect`
* `isSignal`

Yet it calls them.

That means your runtime, bundle, or framework integration must provide them.

---

## **4.1 What the module assumes**

The code assumes:

```js
rxEffect(() => {
  // reactive work
}, [deps]);
```

exists and returns a disposer function.

It also assumes `isSignal(value)` can identify signal-like values when signal behavior is used.

---

## **4.2 Failure modes**

If `rxEffect` is missing:

```txt
ReferenceError: rxEffect is not defined
```

If `isSignal` is missing and the code path evaluates the identifier:

```txt
ReferenceError: isSignal is not defined
```

---

## **4.3 Safe integration pattern**

Provide the symbols before using the binder module in environments that require them:

```js
import { effect, isSignal } from "./effect-shim.js";

globalThis.rxEffect = effect;
globalThis.isSignal = isSignal;
```

> Note
> Depending on your bundler/module system, assigning to `globalThis` may or may not satisfy free-variable lookup inside ESM. The safest production approach is to ensure your build pipeline injects or scopes these symbols consistently.

---

# **5. Limitation: `disposeOnBind(el)` Is Not Recursive**

`disposeOnBind(el)` disposes only bindings registered directly on `el`.

It does not automatically traverse children.

```html
<div id="root">
  <button id="child"></button>
</div>
```

```js
ron(document.getElementById("child"), "click", onClick);

disposeOnBind(document.getElementById("root")); // does not dispose child binding
```

---

## **5.1 Correct subtree cleanup**

Track bound elements and dispose each one:

```js
const bound = new Set();

function bindButton(button) {
  ron(button, "click", () => console.log("clicked"));
  bound.add(button);
}

function unmount() {
  for (const el of bound) {
    disposeOnBind(el);
  }

  bound.clear();
}
```

Or use `compileOnBind(root, ctx)`, which internally tracks bound elements and returns an `unbind()` function.

---

# **6. Limitation: Delegated Target Sets Hold Strong References**

Delegated bindings add elements to an internal `Set<Element>`.

A `Set` holds strong references.

That means if an element is removed from the DOM but not disposed, it can remain referenced by the delegation registry.

---

## **6.1 Correct removal pattern**

```js
el.remove();
disposeOnBind(el);
```

For lists:

```js
for (const row of rowsToRemove) {
  row.remove();
  disposeOnBind(row);
}
```

---

## **6.2 Why `WeakMap` is not enough**

The module uses `WeakMap` for some registries, which is good for garbage collection.

However, delegated event target sets are normal `Set` instances, not weak sets.

The disposer registered by `ron()` removes the element from that set.

So cleanup is not optional for delegated event bindings.

---

# **7. Limitation: Delegation Root Changes Are Not Fully Reversible**

The delegation system caches root listeners by event type and capture flag.

If you change delegation roots after listeners already exist, the module may create a new root listener but does not expose an API to remove the old root listener.

---

## **7.1 Recommended usage**

Set the delegation root once during application startup:

```js
import { setEventDelegationRoot } from "./directives-on-bind.js";

setEventDelegationRoot(document.getElementById("app"));
```

Then keep it stable.

---

## **7.2 Per-binding root overrides**

Use `delegateRoot` sparingly:

```js
ron(button, "click", {
  delegateRoot: modalRoot,
  handler() {
    console.log("inside modal root");
  }
});
```

Good use cases:

* modals
* portals
* embedded widgets
* isolated micro-apps

Avoid frequently changing roots for the same event type.

---

# **8. Limitation: Delegated `passive` Cannot Be Overridden Per Binding**

For delegated listeners, passive behavior is determined by the module’s default passive event set:

```js
touchstart
touchmove
wheel
pointermove
```

In delegated mode, the root listener uses that built-in passive rule.

So this may not do what you expect:

```js
ron(el, "wheel", {
  passive: false,
  prevent: true,
  handler() {
    console.log("wheel");
  }
});
```

Because delegation still attaches the root listener as passive for `wheel`.

---

## **8.1 Correct pattern for cancelable wheel/touch behavior**

Use a direct listener:

```js
ron(el, "wheel", {
  delegate: false,
  passive: false,
  handler(e) {
    e.preventDefault();
    console.log("cancelled wheel");
  }
});
```

---

## **8.2 Best practice**

Use delegated listeners for most UI events:

```js
click
input
change
keydown
keyup
pointerdown
pointerup
```

Use direct listeners when you need precise browser event options:

```js
wheel
touchmove
touchstart
```

especially when calling `preventDefault()`.

---

# **9. Limitation: `outside` Is Special and Non-Delegated**

`outside: true` does not use the normal delegated target set.

Instead, it attaches a listener on the root and runs the built-in outside check.

```js
ron(panel, "click", {
  outside: true,
  handler() {
    closePanel();
  }
});
```

---

## **9.1 Important behavior**

The outside listener:

* attaches to `delegateRoot || DEFAULT_ROOT || document`
* uses `capture: false`
* uses the outside modifier to check whether the event target is outside the element

---

## **9.2 Capture cannot be enabled for `outside`**

This does not change outside capture behavior:

```js
ron(panel, "click", {
  outside: true,
  capture: true,
  handler() {
    closePanel();
  }
});
```

The outside branch always attaches with `capture: false`.

---

## **9.3 `outside` plus `stop` / `prevent` can surprise you**

Because event modifiers are wrapper functions, `stop` and `prevent` may run even when the outside condition prevents your base handler from running.

Avoid this:

```js
ron(panel, "click", {
  outside: true,
  prevent: true,
  handler() {
    closePanel();
  }
});
```

Prefer conditional logic inside the handler where possible, or keep `outside` handlers simple.

---

# **10. Limitation: Custom Event Modifiers Cannot Reliably Add New Option Flags**

The module exposes:

```js
registerEventModifier(name, wrap)
```

This can register or override modifiers.

However, `ron()` builds an internal `opt` object using a fixed set of known fields:

* `once`
* `capture`
* `passive`
* `stop`
* `prevent`
* `self`
* `outside`
* `key`
* `code`
* `button`
* `meta`
* `alt`
* `shift`
* `ctrl`
* `throttleMs`
* `debounceMs`

Then plugin modifiers are applied only when the option exists and is truthy on that normalized object.

---

## **10.1 What works well**

Overriding built-ins:

```js
registerEventModifier("prevent", (handler) => (event) => {
  event.preventDefault();
  event.stopPropagation();
  return handler(event);
});
```

---

## **10.2 What does not work reliably**

Adding a brand-new modifier flag:

```js
registerEventModifier("log", (handler) => (event) => {
  console.log(event.type);
  return handler(event);
});

ron(button, "click", {
  log: true,
  handler() {
    console.log("clicked");
  }
});
```

In the current implementation, `log` is not copied into the normalized `opt` object, so it will not be activated by `{ log: true }`.

---

## **10.3 Recommended workaround**

Wrap the handler yourself:

```js
function withLog(handler) {
  return function logged(event) {
    console.log("[event]", event.type);
    return handler.call(this, event);
  };
}

ron(button, "click", withLog(function () {
  console.log("clicked");
}));
```

Or use custom higher-level compiler syntax that transforms directive specs before calling `ron()`.

---

# **11. Limitation: `compileOnBind()` Does Not Evaluate Expressions**

`compileOnBind()` treats directive values as plain lookup keys.

```html
<span r-bind="user.name"></span>
```

This looks for:

```js
ctx["user.name"]
```

It does not evaluate:

```js
ctx.user.name
```

---

## **11.1 Correct usage**

```js
const ctx = {
  "user.name": () => user().name
};
```

or use a modern directive adapter that performs expression resolution before calling `rbind()`.

---

## **11.2 Why this is good**

This limitation improves safety.

`compileOnBind()` does not use:

* `eval`
* `new Function`
* expression parsing
* scope injection

It is a simple back-compat scanner.

---

# **12. Limitation: `compileOnBind()` Marks Elements Permanently**

When `compileOnBind()` binds anything on an element, it sets:

```js
el._rnr_onbind_bound = true;
```

Future scans skip that element.

---

## **12.1 Practical impact**

If you do this:

```js
const unbind = compileOnBind(root, ctx);

unbind();

compileOnBind(root, ctx);
```

the second call may skip previously marked nodes, even though their bindings were disposed.

---

## **12.2 Recommended usage**

Use `compileOnBind()` as a one-time activation step for a fresh DOM subtree.

If you need to recompile, create fresh nodes or use a modern adapter that owns its own marker policy.

---

# **13. Limitation: `rbind()` Does Not De-Duplicate Bindings**

Calling `rbind()` twice on the same element and key creates two reactive effects.

```js
rbind(label, "textContent", () => first());
rbind(label, "textContent", () => second());
```

Both effects can write to the same DOM sink.

The last scheduled write wins, but order may become hard to reason about.

---

## **13.1 Recommended pattern**

Maintain one binding per element/key pair.

```js
rbind(label, "textContent", () => {
  return condition() ? first() : second();
});
```

If you need to replace a binding, dispose first:

```js
disposeOnBind(label);
rbind(label, "textContent", () => nextValue());
```

> Warning
> Disposing the element removes all bindings registered for that element, not just one key.

---

# **14. Limitation: Custom Binders Own Their Own Scheduling**

The internal `scheduleBind()` function is not exported.

Built-in binders use it, but custom binders cannot call it directly.

---

## **14.1 Practical impact**

If you write a custom binder like this:

```js
registerBinder("textUpper", (el, _key, get) => {
  const stop = rxEffect(() => {
    el.textContent = String(get() ?? "").toUpperCase();
  }, [get]);

  return () => stop();
});
```

the DOM write happens synchronously inside your effect, not through the module’s queue.

---

## **14.2 Recommended custom binder scheduling**

Use your own scheduling strategy:

```js
registerBinder("textUpper", (el, _key, get) => {
  const stop = rxEffect(() => {
    const value = String(get() ?? "").toUpperCase();

    queueMicrotask(() => {
      el.textContent = value;
    });
  }, [get]);

  return () => stop();
});
```

Or use `requestAnimationFrame` for paint-aligned binders:

```js
registerBinder("frameText", (el, _key, get) => {
  let raf = 0;

  const stop = rxEffect(() => {
    const value = String(get() ?? "");

    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      el.textContent = value;
    });
  }, [get]);

  return () => {
    cancelAnimationFrame(raf);
    stop();
  };
});
```

---

# **15. Limitation: `class` String Binding Splits on Whitespace**

The built-in `class` binder accepts strings and splits them into class tokens.

```js
rbind(el, "class", () => "card active");
```

works as expected.

But arbitrary strings are not preserved as-is; they are interpreted as class lists.

---

## **15.1 Edge case**

```js
rbind(el, "class", () => "  a   b   ");
```

becomes the set:

```txt
a
b
```

This is usually desirable, but worth knowing.

---

## **15.2 Best practice**

For conditional classes, prefer object maps:

```js
rbind(el, "class", () => ({
  card: true,
  active: isActive(),
  disabled: isDisabled()
}));
```

This avoids accidental whitespace issues and makes intent clear.

---

# **16. Limitation: `style` String Binding Replaces `cssText`**

When `style` receives a string, the module assigns:

```js
el.style.cssText = v;
```

That replaces inline styles wholesale.

---

## **16.1 Safer pattern**

Prefer object style bindings for reactive updates:

```js
rbind(el, "style", () => ({
  opacity: isOpen() ? "1" : "0",
  transform: isOpen() ? "scale(1)" : "scale(0.98)"
}));
```

Object style binding diffs individual properties and removes properties that disappear from the object.

---

## **16.2 When string style is appropriate**

Use string style only when:

* the string is trusted
* you intentionally want to replace all inline styles
* you are not mixing it with other inline style writers

---

# **17. Limitation: Dataset Keys Are Used Literally After `dataset.`**

For a key like:

```js
rbind(el, "dataset.userId", () => 123);
```

the module uses:

```js
el.dataset["userId"] = "123";
```

That is correct.

But this:

```js
rbind(el, "dataset.user-id", () => 123);
```

uses:

```js
el.dataset["user-id"]
```

which is not the normal camelCase dataset convention.

---

## **17.1 Best practice**

Use camelCase dataset keys:

```js
rbind(el, "dataset.userId", () => userId());
rbind(el, "dataset.trackingName", () => trackingName());
```

They map cleanly to:

```html
data-user-id="..."
data-tracking-name="..."
```

---

# **18. Limitation: `meta`, `alt`, `shift`, and `ctrl` Only Require “Pressed”**

These modifier options are boolean flags.

When set to `true`, the handler only runs if the event has the matching key pressed.

```js
ron(input, "keydown", {
  ctrl: true,
  key: "k",
  handler() {
    openPalette();
  }
});
```

However, setting them to `false` does not mean “must be unpressed.”

It means “do not apply this filter.”

---

## **18.1 If you need “must not be pressed”**

Check manually inside the handler:

```js
ron(input, "keydown", {
  key: "Enter",
  handler(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;

    submit();
  }
});
```

---

# **19. Limitation: `self` Uses `event.target === el`**

The built-in `self` modifier checks:

```js
e.target === el
```

It does not compare against `currentTarget`, and it does not use composed path containment.

---

## **19.1 Practical impact**

In delegated mode, if you bind a parent element:

```html
<button id="btn">
  <span>Label</span>
</button>
```

```js
ron(button, "click", {
  self: true,
  handler() {
    console.log("button itself clicked");
  }
});
```

Clicking the `<span>` will not run the handler, because `event.target` is the span.

---

## **19.2 Best practice**

Use `self` only when you truly need exact-target behavior.

If you want “inside this element,” do not use `self`; delegation already dispatches based on the event path.

---

# **20. Limitation: `once` in Delegated Mode Does Not Dispose the Whole Binding**

With delegated events, `once` is implemented by removing the element from the target set after the first handler call.

That prevents further delegated dispatch for that element/type.

However, it does not necessarily run every disposer for the element.

---

## **20.1 Practical rule**

Even after a `once` event fires, still call `disposeOnBind(el)` when the element is removed.

```js
ron(button, "click", {
  once: true,
  handler() {
    console.log("first click only");
  }
});

// later
button.remove();
disposeOnBind(button);
```

`once` controls event invocation. It is not a substitute for lifecycle cleanup.

---

# **21. Limitation: `compileOnBind()` Removes Directive Attributes**

After binding, `compileOnBind()` removes processed directive attributes.

This is good for hydration clarity, but it can surprise development tooling.

---

## **21.1 Example**

Before compile:

```html
<button r-on:click="save">Save</button>
```

After compile:

```html
<button>Save</button>
```

---

## **21.2 Best practice**

If you need persistent directive attributes for debugging, use a modern adapter that makes attribute removal configurable.

`compileOnBind()` itself does not expose such an option.

---

# **22. Summary**

`directives-on-bind.js` is deliberately compact and efficient. Its limitations are not flaws; they are the boundaries that keep the module focused.

The most important constraints are:

* DOM/event work is scheduled, not immediate
* `rxEffect` and `isSignal` are external integration points
* cleanup is explicit and not recursive
* delegation root changes should be rare
* delegated passive behavior cannot be overridden per binding
* custom event modifiers cannot reliably introduce new option flags
* `compileOnBind()` is legacy and key-based, not expression-based
* custom binders must provide their own scheduling if they need non-blocking writes

Once these constraints are understood, the module becomes highly predictable: a fast, low-level, directive-focused runtime for event and DOM binding.

---

Reply: **“Begin Chapter 18”** to continue.
