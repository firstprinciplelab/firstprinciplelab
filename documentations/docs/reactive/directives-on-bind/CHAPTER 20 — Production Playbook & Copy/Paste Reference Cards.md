# **RawNode Reactive — resources/assets/js/reactive/libs/directives-on-bind.js Documentation**

## **CHAPTER 20 — Production Playbook & Copy/Paste Reference Cards**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter is a **field manual** for shipping `directives-on-bind.js` in production.

It condenses the module into practical reference cards you can keep near your implementation:

* app startup configuration
* event binding patterns
* DOM binding patterns
* cleanup patterns
* safe binding rules
* performance defaults
* extension-point usage
* common mistakes to avoid

This chapter does not introduce new APIs. Every pattern is built from the module’s actual exported surface:

```js
setNonBlockingMode(mode)
setEventDelegationRoot(root)
registerEventModifier(name, wrap)
ron(el, type, handlerOrSpec)
registerBinder(matcher, binderFn)
rbind(el, key, source)
disposeOnBind(el)
compileOnBind(root, ctx)
```

---

# **2. The Production Mental Model**

Use this module as a **binding backend**.

It should not own your whole application lifecycle. Instead:

```txt
Application / component / router
        |
        v
select trusted DOM nodes
        |
        v
call ron() and rbind()
        |
        v
module schedules DOM/event work
        |
        v
user interacts / reactive state changes
        |
        v
call disposeOnBind() on unmount
```

The “happy path” is simple:

```js
ron(button, "click", onClick);
rbind(label, "textContent", () => message());

disposeOnBind(button);
disposeOnBind(label);
```

The production rule is even simpler:

> **Every element you bind must have a cleanup path.**

---

# **3. App Startup Reference Card**

Use startup configuration once, before binding large parts of the UI.

```js
import {
  setNonBlockingMode,
  setEventDelegationRoot
} from "./directives-on-bind.js";

// Scheduling policy
setNonBlockingMode("microtask");

// Optional: scope delegated listeners to your app root
const appRoot = document.getElementById("app");
setEventDelegationRoot(appRoot);
```

## **3.1 Recommended startup defaults**

| App Type                          | Scheduler                | Delegation Root |
| --------------------------------- | ------------------------ | --------------- |
| Small interactive widget          | `"microtask"`            | widget root     |
| Full SPA / SDSPA                  | `"raf"` or `"microtask"` | app root        |
| Form-heavy app                    | `"microtask"`            | app root        |
| Animation-heavy UI                | `"raf"`                  | app root        |
| Background/low-priority dashboard | `"idle"` if supported    | app root        |
| Embedded WordPress/CMS widget     | `"microtask"`            | widget root     |

> Tip
> Keep the delegation root stable. Changing delegation roots after bindings exist can leave old root listeners attached because the module does not expose a root-listener teardown API.

---

# **4. Event Binding Reference Card**

Use `ron()` for all event wiring.

## **4.1 Basic event**

```js
import { ron } from "./directives-on-bind.js";

ron(button, "click", function (e) {
  console.log("clicked", this);
});
```

`this` inside the base handler is bound to the element passed to `ron()`.

---

## **4.2 Event spec**

```js
ron(button, "click", {
  prevent: true,
  stop: true,
  once: true,
  handler(e) {
    save();
  }
});
```

---

## **4.3 Reactive enable/disable**

```js
ron(button, "click", {
  when: () => canSave(),
  handler() {
    save();
  }
});
```

When `when` resolves falsy, the handler is not active.

---

## **4.4 Debounced event**

```js
ron(input, "input", {
  debounceMs: 250,
  handler(e) {
    search(e.target.value);
  }
});
```

Good for:

* search fields
* autosave
* expensive validation
* network-triggering input

---

## **4.5 Throttled event**

```js
ron(windowLikeElement, "pointermove", {
  throttleMs: 100,
  handler(e) {
    trackPointer(e);
  }
});
```

Good for high-frequency interactions.

---

## **4.6 Direct listener when you need precise event options**

```js
ron(panel, "wheel", {
  delegate: false,
  passive: false,
  handler(e) {
    e.preventDefault();
    handleWheel(e);
  }
});
```

Use this when delegated passive behavior would prevent cancellation.

---

## **4.7 Outside click**

```js
ron(menu, "click", {
  outside: true,
  handler() {
    closeMenu();
  }
});
```

Keep `outside` handlers small and avoid combining them with broad `prevent` / `stop` unless you understand the wrapper ordering.

---

# **5. Event Spec Cheatsheet**

| Option                            | Use It For                         | Production Note                                    |
| --------------------------------- | ---------------------------------- | -------------------------------------------------- |
| `handler`                         | Actual function to run             | Must resolve to a function                         |
| `when`                            | Reactive enable/disable            | Prefer with delegated events                       |
| `once`                            | One-time action                    | Still dispose on unmount                           |
| `delegate`                        | Delegation toggle                  | Default is `true`                                  |
| `delegateRoot`                    | Scoped root override               | Use sparingly                                      |
| `capture`                         | Capture-phase events               | Useful for focus/blur patterns                     |
| `passive`                         | Listener passive mode              | Not honored for delegated root listeners           |
| `prevent`                         | `preventDefault()` wrapper         | Avoid on broad/global handlers                     |
| `stop`                            | `stopPropagation()` wrapper        | Can affect other delegated handlers                |
| `self`                            | Exact-target filtering             | Uses `event.target === el`                         |
| `outside`                         | Click-away/event-away behavior     | Uses root listener, not delegation target set      |
| `key`                             | Keyboard filtering by `event.key`  | Case-sensitive                                     |
| `code`                            | Keyboard filtering by `event.code` | Layout-position based                              |
| `button`                          | Mouse button filtering             | `0`, `1`, `2`                                      |
| `meta` / `alt` / `shift` / `ctrl` | Require modifier key pressed       | `false` means “do not filter,” not “must be false” |
| `throttleMs`                      | Limit call frequency               | Uses time gating                                   |
| `debounceMs`                      | Collapse bursts                    | Timer is cleaned on disposal                       |

---

# **6. Binding Reference Card**

Use `rbind()` for DOM state.

## **6.1 Text**

```js
rbind(title, "textContent", () => pageTitle());
```

Safe for user-visible text.

Also valid:

```js
rbind(title, "text", () => pageTitle());
rbind(title, "", () => pageTitle());
```

---

## **6.2 Input value**

```js
rbind(input, "value", () => name());
```

The module avoids rewriting the value if unchanged and tries to preserve selection when the input is active.

---

## **6.3 Boolean properties**

```js
rbind(checkbox, "checked", () => isSelected());
rbind(button, "disabled", () => isSaving());
```

These update both:

* the DOM property
* the boolean attribute presence

---

## **6.4 Classes**

```js
rbind(card, "class", () => ({
  card: true,
  active: isActive(),
  disabled: isDisabled()
}));
```

Supported value shapes:

```js
"card active"
["card", "active"]
new Set(["card", "active"])
{ card: true, active: true }
```

---

## **6.5 Styles**

```js
rbind(panel, "style", () => ({
  opacity: isOpen() ? "1" : "0",
  transform: isOpen() ? "scale(1)" : "scale(0.98)"
}));
```

Supported value shapes:

```js
null
"opacity: 1; display: block;"
{ opacity: "1", display: "block" }
```

Prefer object style bindings for reactive UI.

---

## **6.6 Dataset**

```js
rbind(row, "dataset.userId", () => userId());
```

Use camelCase after `dataset.`.

---

## **6.7 ARIA**

```js
rbind(button, "aria-expanded", () => isOpen() ? "true" : "false");
rbind(input, "aria-invalid", () => hasError() ? "true" : null);
```

Nullish values remove the ARIA attribute.

---

## **6.8 Explicit attribute**

```js
rbind(link, "attr:href", () => safeUrl(profileUrl()));
```

Use `attr:*` when you specifically want attribute semantics.

---

## **6.9 Explicit property**

```js
rbind(input, "prop:value", () => value());
```

Use `prop:*` when you specifically want property semantics.

---

# **7. Binding Key Cheatsheet**

| Key           | Effect                              | Nullish Behavior                         |
| ------------- | ----------------------------------- | ---------------------------------------- |
| `text`        | writes `textContent`                | empty string                             |
| `textContent` | writes `textContent`                | empty string                             |
| `""`          | writes `textContent`                | empty string                             |
| `value`       | writes property `value`             | empty string                             |
| `checked`     | writes property + attribute         | removes attribute when false             |
| `disabled`    | writes property + attribute         | removes attribute when false             |
| `class`       | diffs `classList`                   | empty class set                          |
| `style`       | cssText or style-property diff      | removes previously tracked styles        |
| `dataset.foo` | writes `el.dataset.foo`             | deletes dataset key                      |
| `aria-*`      | writes/removes attribute            | removes attribute                        |
| `attr:name`   | writes/removes attribute            | removes attribute                        |
| `prop:name`   | writes property                     | assigns value                            |
| any other key | property if present, else attribute | removes attribute only in attribute path |

---

# **8. Cleanup Reference Card**

## **8.1 Single element cleanup**

```js
import { disposeOnBind } from "./directives-on-bind.js";

disposeOnBind(el);
```

This runs all disposers registered for that element.

---

## **8.2 Component cleanup**

```js
import {
  ron,
  rbind,
  disposeOnBind
} from "./directives-on-bind.js";

export function mountUserCard(root, user) {
  const bound = new Set();

  const name = root.querySelector("[data-ref='name']");
  const save = root.querySelector("[data-ref='save']");

  rbind(name, "textContent", () => user().name);
  bound.add(name);

  ron(save, "click", () => {
    console.log("save", user().id);
  });
  bound.add(save);

  return function destroy() {
    for (const el of bound) {
      disposeOnBind(el);
    }

    bound.clear();
  };
}
```

---

## **8.3 Subtree cleanup helper**

Because `disposeOnBind(el)` is not recursive, app code can define a helper:

```js
import { disposeOnBind } from "./directives-on-bind.js";

export function disposeOnBindTree(root) {
  if (!root) return;

  if (root.nodeType === 1) {
    disposeOnBind(root);
  }

  if (root.querySelectorAll) {
    for (const el of root.querySelectorAll("*")) {
      disposeOnBind(el);
    }
  }
}
```

> Note
> This helper is not exported by `directives-on-bind.js`. It is an application-level convenience built from the public cleanup API.

---

# **9. Legacy Scanner Reference Card**

Use `compileOnBind(root, ctx)` for simple trusted legacy markup.

## **9.1 Legacy markup**

```html
<div id="app">
  <button r-on:click="save">Save</button>
  <span r-bind="status"></span>
</div>
```

## **9.2 Activation**

```js
import { compileOnBind } from "./directives-on-bind.js";

const ctx = {
  save() {
    console.log("saved");
  },

  status() {
    return "Ready";
  }
};

const unbind = compileOnBind(document.getElementById("app"), ctx);

// later
unbind();
```

---

## **9.3 Legacy scanner rules**

| Attribute            | Behavior                                                                            |
| -------------------- | ----------------------------------------------------------------------------------- |
| `r-on="key"`         | If `ctx[key]` is object, bind each object key as event. If function, bind as click. |
| `r-on:type="key"`    | Bind event `type` to `ctx[key]`.                                                    |
| `r-bind="key"`       | Bind `textContent` to `ctx[key]`.                                                   |
| `r-bind:key="value"` | Bind `key` to `ctx[value]`.                                                         |

Important constraints:

* It does not evaluate expressions.
* It removes processed attributes.
* It marks elements with `_rnr_onbind_bound`.
* It returns an `unbind()` function.
* It should only scan trusted markup.

---

# **10. Extension Reference Card: Custom Binders**

Use `registerBinder()` to add or override binding keys.

```js
import {
  registerBinder,
  rbind
} from "./directives-on-bind.js";

registerBinder("textUpper", (el, _key, get) => {
  const stop = rxEffect(() => {
    const value = String(get() ?? "").toUpperCase();

    queueMicrotask(() => {
      el.textContent = value;
    });
  }, [get]);

  return () => stop();
});

rbind(title, "textUpper", () => "rawnode");
```

## **10.1 Binder contract**

```js
registerBinder(matcher, binderFn);
```

Where:

```js
matcher:
  string
  RegExp
  (key) => boolean

binderFn:
  (el, key, getValue, ctx) => disposer
```

## **10.2 Binder rules**

* Custom binder lookup happens before built-in behavior.
* Last registered matching binder wins.
* The binder should return a disposer.
* Custom binders must handle their own scheduling if they want non-blocking writes.
* `ctx` is currently passed as `{}` by direct `rbind()`.

---

# **11. Extension Reference Card: Event Modifiers**

Use `registerEventModifier()` mainly to override built-in modifiers.

```js
import { registerEventModifier } from "./directives-on-bind.js";

registerEventModifier("prevent", (handler) => {
  return function preventAndLog(event) {
    console.debug("prevented", event.type);
    event.preventDefault();
    return handler(event);
  };
});
```

## **11.1 Modifier contract**

```js
registerEventModifier(name, wrap);
```

Where:

```js
wrap:
  (handler, options, el) => newHandler
```

## **11.2 Important limitation**

The current implementation normalizes a fixed set of event options.

That means adding a brand-new modifier name does not automatically make this work:

```js
ron(button, "click", {
  myModifier: true,
  handler() {}
});
```

Use event modifier registration primarily for overriding built-ins, or wrap handlers manually.

---

# **12. Safe Binding Reference Card**

## **12.1 Safe text**

```js
rbind(el, "textContent", () => userInput());
```

Use for:

* names
* comments
* labels
* status messages
* validation messages

---

## **12.2 Risky HTML-like sinks**

Avoid with untrusted content:

```js
rbind(el, "innerHTML", () => userInput());
rbind(el, "outerHTML", () => userInput());
rbind(iframe, "srcdoc", () => userInput());
```

The default `rbind()` fallback may write properties if the property exists.

---

## **12.3 Risky event attributes**

Avoid:

```js
rbind(button, "attr:onclick", () => "alert(1)");
```

Use:

```js
ron(button, "click", () => {
  doSomething();
});
```

---

## **12.4 URL policy**

For URL attributes, sanitize first:

```js
function safeUrl(value, fallback = "about:blank") {
  const raw = String(value ?? "").trim();

  if (!raw) return fallback;

  // Allow relative URLs
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) {
    return raw;
  }

  const scheme = raw.split(":")[0].toLowerCase();
  const allowed = new Set(["http", "https", "mailto", "tel"]);

  return allowed.has(scheme) ? raw : fallback;
}

rbind(link, "attr:href", () => safeUrl(userHref()));
```

---

# **13. Performance Reference Card**

## **13.1 Use delegation by default**

```js
ron(row, "click", onRowClick);
```

Avoid direct listeners in large lists unless needed:

```js
ron(row, "click", {
  delegate: false,
  handler: onRowClick
});
```

---

## **13.2 Use the right scheduler**

```js
setNonBlockingMode("microtask"); // lowest latency
setNonBlockingMode("raf");       // smoother visual churn
setNonBlockingMode("idle");      // best-effort background work
```

---

## **13.3 Use object maps for classes**

```js
rbind(el, "class", () => ({
  active: isActive(),
  hidden: isHidden()
}));
```

---

## **13.4 Prefer CSS classes over huge style objects**

Instead of:

```js
rbind(el, "style", () => hugeStyleObject());
```

Prefer:

```js
rbind(el, "class", () => ({
  compact: isCompact(),
  warning: hasWarning()
}));
```

or bind a few CSS custom properties:

```js
rbind(el, "style", () => ({
  "--progress": `${progress()}%`
}));
```

---

# **14. Debugging Reference Card**

## **14.1 Binding not updating**

Check:

```js
rbind(el, "textContent", () => {
  const value = source();
  console.debug("binding value", value);
  return value;
});
```

Then wait for the scheduler before asserting.

---

## **14.2 Event not firing**

Check:

```js
ron(el, "click", {
  delegate: false,
  handler(e) {
    console.debug("direct click", e);
  }
});
```

If direct works but delegated does not, inspect:

* event bubbling
* delegation root
* capture option
* whether the event type is passive-sensitive
* whether the element was disposed

---

## **14.3 Cleanup verification**

```js
disposeOnBind(el);

// Should not run after disposal:
el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
```

For reactive bindings:

```js
disposeOnBind(el);
state.set(nextValue);

// after scheduler flush, DOM should not update from that binding
```

---

# **15. “Do / Don’t” Production Table**

| Do                                                       | Don’t                                                               |
| -------------------------------------------------------- | ------------------------------------------------------------------- |
| Use `textContent` for user text                          | Bind untrusted content to `innerHTML`                               |
| Use default delegation for large lists                   | Attach thousands of direct listeners                                |
| Dispose every bound element on unmount                   | Remove nodes without cleanup                                        |
| Set delegation root once at startup                      | Change delegation roots repeatedly                                  |
| Use `attr:*` / `prop:*` explicitly when needed           | Rely on fallback behavior for security-sensitive keys               |
| Use object maps for `class`                              | Double-bind the same key from multiple effects                      |
| Use direct listeners for cancelable wheel/touch behavior | Expect delegated `passive:false` to override passive root listeners |
| Wrap custom binder DOM writes if needed                  | Assume custom binders can call internal `scheduleBind()`            |
| Keep `compileOnBind()` for trusted legacy markup         | Run `compileOnBind()` on user-generated HTML                        |

---

# **16. Minimal Production Component Template**

This is the safest small pattern for real components.

```js
import {
  ron,
  rbind,
  disposeOnBind
} from "./directives-on-bind.js";

export function mountExample(root, state) {
  const bound = new Set();

  function bind(el) {
    bound.add(el);
    return el;
  }

  const title = bind(root.querySelector("[data-title]"));
  const input = bind(root.querySelector("[data-input]"));
  const save = bind(root.querySelector("[data-save]"));

  rbind(title, "textContent", () => state.title());
  rbind(input, "value", () => state.title());

  ron(input, "input", {
    debounceMs: 100,
    handler(e) {
      state.title.set(e.target.value);
    }
  });

  ron(save, "click", {
    prevent: true,
    when: () => !state.saving(),
    handler() {
      state.save();
    }
  });

  return function destroy() {
    for (const el of bound) {
      disposeOnBind(el);
    }

    bound.clear();
  };
}
```

HTML:

```html
<section id="example">
  <h2 data-title></h2>
  <input data-input />
  <button data-save>Save</button>
</section>
```

This pattern gives you:

* explicit bindings
* explicit cleanup
* no legacy scanner dependency
* easy testability
* safe text rendering
* stable event wiring

---

# **17. Minimal Legacy Hydration Template**

When you need compatibility with SSR or older markup:

```html
<section id="example">
  <h2 r-bind="title"></h2>
  <input r-bind:value="title" r-on:input="onInput" />
  <button r-on:click="save">Save</button>
</section>
```

```js
import { compileOnBind } from "./directives-on-bind.js";

const ctx = {
  title: () => state.title(),

  onInput(e) {
    state.title.set(e.target.value);
  },

  save(e) {
    e.preventDefault();
    state.save();
  }
};

const unbind = compileOnBind(document.getElementById("example"), ctx);

// later
unbind();
```

Use this only for trusted markup and simple key-based contexts.

---

# **18. Final Production Checklist**

Before shipping:

* [ ] `rxEffect` exists in the runtime scope.
* [ ] `isSignal` exists if signal-aware event specs are used.
* [ ] Scheduler mode is selected intentionally.
* [ ] Delegation root is stable.
* [ ] User text uses `textContent`.
* [ ] URL attributes are sanitized.
* [ ] No untrusted HTML is compiled with `compileOnBind()`.
* [ ] Every bound element has a disposal path.
* [ ] Large lists use default delegation.
* [ ] Direct listeners are used only when needed.
* [ ] Custom binders return disposers.
* [ ] Tests wait for scheduled queue flushes.

---

# **19. Summary**

`directives-on-bind.js` is production-ready when used with discipline:

1. **Bind explicitly** with `ron()` and `rbind()`.
2. **Schedule intentionally** with `setNonBlockingMode()`.
3. **Delegate by default** for scale.
4. **Bind safely** into text, attributes, and properties.
5. **Dispose predictably** with `disposeOnBind()` or scanner-returned `unbind()`.

The module’s power comes from its narrow focus. It does not try to be a full framework. It gives RawNode Reactive a sharp, fast, composable runtime for the two binding families that almost every UI needs:

```txt
r-on   -> events
r-bind -> DOM state
```

Everything else—component structure, routing, expression evaluation, SSR strategy, and app lifecycle—can build cleanly on top.

---

Reply: **“Begin Chapter 21”** to continue.
