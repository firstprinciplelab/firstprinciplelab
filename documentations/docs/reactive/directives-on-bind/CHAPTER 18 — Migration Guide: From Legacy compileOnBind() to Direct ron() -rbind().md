# **RawNode Reactive — resources/assets/js/reactive/libs/directives-on-bind.js Documentation**

## **CHAPTER 18 — Migration Guide: From Legacy `compileOnBind()` to Direct `ron()` / `rbind()`**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter explains how to migrate code that relies on the legacy scanner:

```js
compileOnBind(root, ctx)
```

toward modern, explicit usage of:

```js
ron(el, type, handlerOrSpec)
rbind(el, key, source)
disposeOnBind(el)
```

`compileOnBind()` is still useful for compatibility, SSR activation, and older modules. But for new production code, direct binding gives you:

* clearer lifecycle ownership
* better expression resolution control
* fewer surprises from `_rnr_onbind_bound`
* easier testing
* safer security boundaries
* more predictable cleanup

> Note
> This chapter does **not** remove or deprecate `compileOnBind()` as an available export. It explains when to keep it and how to gradually move modern code toward lower-level binding primitives.

---

# **2. Migration Philosophy**

The cleanest migration is not:

```txt
legacy templates -> huge rewrite
```

The cleanest migration is:

```txt
legacy scanner
   -> small adapter layer
      -> direct ron/rbind calls
         -> explicit cleanup
```

You can migrate incrementally:

1. Keep legacy markup working with `compileOnBind()`.
2. Move high-risk / high-value areas to direct `ron()` and `rbind()`.
3. Introduce a modern scanner only when you need expression support or richer directive handling.
4. Centralize cleanup with component/router lifecycle.

---

# **3. Legacy vs Modern Binding Model**

| Concern           | Legacy `compileOnBind()`                 | Direct `ron()` / `rbind()`               |
| ----------------- | ---------------------------------------- | ---------------------------------------- |
| Scanning          | Automatically scans root + descendants   | You choose exact elements                |
| Directive values  | Plain keys into `ctx`                    | Any function/value/spec you pass         |
| Expressions       | Not evaluated                            | Your code resolves values explicitly     |
| Cleanup           | Returned `unbind()` disposes bound nodes | You call `disposeOnBind(el)` yourself    |
| Attribute removal | Removes processed directive attributes   | No directive attributes involved         |
| Double-bind guard | Uses `_rnr_onbind_bound` marker          | You own deduping policy                  |
| Extensibility     | Limited to `r-on` / `r-bind`             | Full access to event specs and bind keys |
| Best use          | Back-compat / trusted SSR activation     | Modern components, widgets, adapters     |

---

# **4. Migration Path 1 — Keep Markup, Replace Scanner Later**

This is the safest first step: keep your existing SSR/template markup and continue using `compileOnBind()`.

## **4.1 Existing markup**

```html
<div id="counter">
  <button r-on:click="inc">+</button>
  <span r-bind="countText"></span>
</div>
```

## **4.2 Existing activation**

```js
import { compileOnBind } from "./directives-on-bind.js";

const ctx = {
  countText: () => "0",
  inc() {
    console.log("increment");
  }
};

const unbind = compileOnBind(document.getElementById("counter"), ctx);

// later:
// unbind();
```

## **4.3 Why this is still valid**

This is still a valid pattern when:

* markup is trusted
* directive values are simple context keys
* you only need `r-on` and `r-bind`
* you want a quick activation path for SSR output

## **4.4 Migration checkpoint**

Before changing behavior, confirm:

* `ctx` keys match every directive value
* returned `unbind()` is called on teardown
* `compileOnBind()` is not run on user-generated HTML
* you are not expecting expression evaluation

---

# **5. Migration Path 2 — Convert One Element to Direct Bindings**

Start with one component or widget and replace directive attributes with explicit bindings.

## **5.1 Before: legacy directive markup**

```html
<div id="counter">
  <button id="inc" r-on:click="inc">+</button>
  <span id="count" r-bind="countText"></span>
</div>
```

```js
const unbind = compileOnBind(counterRoot, {
  inc() {
    count.set(count() + 1);
  },
  countText() {
    return String(count());
  }
});
```

## **5.2 After: direct bindings**

```html
<div id="counter">
  <button id="inc">+</button>
  <span id="count"></span>
</div>
```

```js
import {
  ron,
  rbind,
  disposeOnBind
} from "./directives-on-bind.js";

const root = document.getElementById("counter");
const inc = root.querySelector("#inc");
const countEl = root.querySelector("#count");

ron(inc, "click", () => {
  count.set(count() + 1);
});

rbind(countEl, "textContent", () => String(count()));

function destroyCounter() {
  disposeOnBind(inc);
  disposeOnBind(countEl);
}
```

## **5.3 What improved**

You now control:

* exact event type
* exact binding key
* exact source function
* exact cleanup list

There is no scan, no marker flag, and no context-key indirection.

---

# **6. Migration Path 3 — Convert `r-on="objectMap"`**

The legacy scanner supports this pattern:

```html
<div r-on="handlers"></div>
```

Where:

```js
const ctx = {
  handlers: {
    mouseenter() {},
    mouseleave() {},
    click() {}
  }
};
```

`compileOnBind()` loops the object keys and binds each as an event name.

## **6.1 Direct equivalent**

```js
import { ron, disposeOnBind } from "./directives-on-bind.js";

const box = document.getElementById("box");

const handlers = {
  mouseenter() {
    console.log("enter");
  },
  mouseleave() {
    console.log("leave");
  },
  click() {
    console.log("click");
  }
};

for (const type in handlers) {
  ron(box, type, handlers[type]);
}

function destroyBox() {
  disposeOnBind(box);
}
```

## **6.2 Best practice**

For direct code, prefer explicit calls when there are only a few events:

```js
ron(box, "mouseenter", onEnter);
ron(box, "mouseleave", onLeave);
ron(box, "click", onClick);
```

This is easier to search, test, and refactor.

---

# **7. Migration Path 4 — Replace Legacy `r-on="fn"` Default Click**

Legacy behavior:

```html
<button r-on="save">Save</button>
```

If `ctx.save` is a function, `compileOnBind()` binds it to `"click"`.

## **7.1 Direct equivalent**

```js
ron(button, "click", save);
```

## **7.2 Recommended modern style**

Be explicit in markup or code:

```html
<button id="save">Save</button>
```

```js
ron(document.getElementById("save"), "click", save);
```

This removes the hidden “function means click” rule from your application code.

---

# **8. Migration Path 5 — Convert `r-bind` Text Shorthand**

Legacy behavior:

```html
<span r-bind="message"></span>
```

Equivalent runtime behavior:

```js
rbind(span, "textContent", ctx["message"]);
```

## **8.1 Direct equivalent**

```js
rbind(span, "textContent", () => message());
```

## **8.2 Why this is recommended**

`textContent` is a safe default sink.

It does not parse HTML, does not evaluate scripts, and converts values to strings.

Use this for:

* user names
* labels
* messages
* counters
* status text
* validation messages

---

# **9. Migration Path 6 — Convert `r-bind:*` to Explicit Keys**

Legacy markup:

```html
<input r-bind:value="name" />
<button r-bind:disabled="isSaving">Save</button>
<div r-bind:class="classes"></div>
```

Direct equivalent:

```js
rbind(input, "value", name);
rbind(button, "disabled", isSaving);
rbind(panel, "class", classes);
```

Where each source can be:

* a constant value
* a getter function
* a signal function, depending on your reactive runtime

Example:

```js
rbind(input, "value", () => name());
rbind(button, "disabled", () => isSaving());
rbind(panel, "class", () => ({
  active: isActive(),
  muted: !isActive()
}));
```

---

# **10. Migration Path 7 — Upgrade Events to Full Specs**

Legacy `r-on:click="save"` can only resolve a handler or handler-like value from `ctx`.

Direct `ron()` lets you pass a full event spec.

## **10.1 Before**

```html
<button r-on:click="save">Save</button>
```

```js
compileOnBind(root, {
  save(e) {
    submitForm();
  }
});
```

## **10.2 After**

```js
ron(button, "click", {
  prevent: true,
  throttleMs: 500,
  handler(e) {
    submitForm();
  }
});
```

## **10.3 Why this is better**

You gain access to the real event binding surface:

* `prevent`
* `stop`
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
* `when`
* `once`
* `delegate`
* `delegateRoot`
* `passive`
* `capture`

---

# **11. Migration Path 8 — Replace Scanner Cleanup with Component Cleanup**

Legacy scanner cleanup:

```js
const unbind = compileOnBind(root, ctx);

// later
unbind();
```

Direct cleanup requires tracking the elements you bind.

## **11.1 Simple component pattern**

```js
import { ron, rbind, disposeOnBind } from "./directives-on-bind.js";

export function mountCounter(root, count) {
  const bound = new Set();

  const inc = root.querySelector("[data-inc]");
  const out = root.querySelector("[data-count]");

  ron(inc, "click", () => count.set(count() + 1));
  bound.add(inc);

  rbind(out, "textContent", () => String(count()));
  bound.add(out);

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
<div id="counter">
  <button data-inc>+</button>
  <span data-count></span>
</div>
```

## **11.2 Why a `Set` is useful**

A `Set` prevents accidental duplicate cleanup entries in your own lifecycle layer.

The module itself can safely run registered disposers, but your application-level tracking should still stay clean.

---

# **12. Migration Path 9 — Introduce a Small Compatibility Adapter**

If you are not ready to remove directive attributes, write an adapter that mirrors `compileOnBind()` but lets you own policies.

## **12.1 Adapter with configurable attribute removal**

```js
import {
  ron,
  rbind,
  disposeOnBind
} from "./directives-on-bind.js";

export function compileOnBindCompat(root, ctx, options = {}) {
  const removeAttrs = options.removeAttrs !== false;

  if (!root || !(root.nodeType === 1 || root.nodeType === 11)) {
    return () => {};
  }

  const els = [];

  if (root.nodeType === 1) {
    els.push(root);
  }

  if (root.querySelectorAll) {
    els.push(...root.querySelectorAll("*"));
  }

  const bound = new Set();

  for (const el of els) {
    for (const attr of Array.from(el.attributes || [])) {
      const name = attr.name;
      const value = attr.value;

      if (name === "r-on") {
        const ref = ctx ? ctx[value] : null;

        if (ref && typeof ref === "object") {
          for (const type in ref) {
            ron(el, type, ref[type]);
          }
        } else {
          ron(el, "click", ref);
        }

        if (removeAttrs) el.removeAttribute(name);
        bound.add(el);
      }

      if (name.startsWith("r-on:")) {
        const type = name.slice(5);
        const ref = ctx ? ctx[value] : null;

        ron(el, type, ref);

        if (removeAttrs) el.removeAttribute(name);
        bound.add(el);
      }

      if (name === "r-bind") {
        const source = ctx ? ctx[value] : null;

        rbind(el, "textContent", source);

        if (removeAttrs) el.removeAttribute(name);
        bound.add(el);
      }

      if (name.startsWith("r-bind:")) {
        const key = name.slice(7);
        const source = ctx ? ctx[value] : null;

        rbind(el, key, source);

        if (removeAttrs) el.removeAttribute(name);
        bound.add(el);
      }
    }
  }

  return () => {
    for (const el of bound) {
      disposeOnBind(el);
    }

    bound.clear();
  };
}
```

## **12.2 Why this adapter can be useful**

Compared with built-in `compileOnBind()`:

* you can keep directive attributes in dev
* you can add warnings for missing keys
* you can use a `Symbol` marker instead of `_rnr_onbind_bound`
* you can add security checks
* you can gradually add expression resolution

> Warning
> This adapter is not part of `directives-on-bind.js`. It is an integration pattern built on the public exports.

---

# **13. Migration Path 10 — Add Missing-Key Warnings**

Legacy `compileOnBind()` quietly resolves missing context keys to `null`.

For development, you may want warnings.

```js
function resolveCtx(ctx, key, el, attrName) {
  if (!ctx || !(key in ctx)) {
    console.warn("[directives-on-bind] missing ctx key", {
      key,
      attrName,
      el
    });

    return null;
  }

  return ctx[key];
}
```

Use inside an adapter:

```js
const source = resolveCtx(ctx, value, el, name);
rbind(el, key, source);
```

This helps catch typos like:

```html
<span r-bind="coutnText"></span>
```

instead of:

```html
<span r-bind="countText"></span>
```

---

# **14. Migration Path 11 — Replace String Selectors with Stable Refs**

When moving away from template scanning, it is tempting to use many selectors:

```js
ron(root.querySelector(".save"), "click", save);
rbind(root.querySelector(".title"), "textContent", title);
```

That works, but stable ref attributes often age better:

```html
<section id="profile-card">
  <h2 data-ref="title"></h2>
  <button data-ref="save">Save</button>
</section>
```

```js
const ref = (name) => root.querySelector(`[data-ref="${name}"]`);

rbind(ref("title"), "textContent", title);
ron(ref("save"), "click", save);
```

> Tip
> `data-ref` is only a suggested application convention. It is not part of `directives-on-bind.js`.

---

# **15. Migration Path 12 — Move Dangerous Bindings Behind Policy**

During migration, look for unsafe or ambiguous binding keys.

High-risk examples:

```html
<div r-bind:innerHTML="html"></div>
<a r-bind:attr:href="url"></a>
<img r-bind:attr:src="imageUrl">
<button r-bind:attr:onclick="handlerString"></button>
```

## **15.1 Safer migration**

Replace with safer direct bindings:

```js
rbind(title, "textContent", safeText);
rbind(link, "attr:href", () => safeUrl(url()));
rbind(img, "attr:src", () => safeUrl(imageUrl()));
ron(button, "click", realFunctionHandler);
```

## **15.2 Suggested policy helper**

```js
function safeUrl(value, fallback = "about:blank") {
  const raw = String(value ?? "").trim();

  if (!raw) return fallback;

  // allow relative URLs
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) {
    return raw;
  }

  const scheme = raw.split(":")[0].toLowerCase();
  const allowed = new Set(["http", "https", "mailto", "tel"]);

  return allowed.has(scheme) ? raw : fallback;
}
```

This policy is application-level. The binding module writes the value it receives.

---

# **16. Migration Testing Checklist**

Use this checklist when migrating a view or component.

## **16.1 Event tests**

* [ ] Click handlers still fire.
* [ ] `this` inside handlers still points to the bound element when expected.
* [ ] `preventDefault()` still happens only when intended.
* [ ] Keyboard filters still match exact `key` / `code` values.
* [ ] `outside` handlers close overlays only on outside events.
* [ ] `when` disables behavior when false.
* [ ] Direct listeners are used only where needed.

## **16.2 Binding tests**

* [ ] Text appears as expected.
* [ ] `null` / `undefined` values produce correct removal or empty text.
* [ ] `value` bindings preserve normal input typing behavior.
* [ ] `checked` and `disabled` update both UI state and boolean attribute presence.
* [ ] `class` object maps add/remove expected classes.
* [ ] `style` object maps update/remove expected properties.
* [ ] `dataset.*` keys use camelCase.
* [ ] `aria-*` attributes update as strings.

## **16.3 Cleanup tests**

* [ ] Unmount calls `disposeOnBind()` for every bound element.
* [ ] Route changes do not duplicate handlers.
* [ ] Removed list items no longer respond to delegated events.
* [ ] Debounced handlers do not fire after teardown.
* [ ] Re-mounted views do not reuse stale `_rnr_onbind_bound` state from legacy nodes.

---

# **17. Recommended Migration Order**

For large apps, migrate in this order:

## **Step 1 — Audit legacy scanner usage**

Find calls to:

```js
compileOnBind(...)
```

Classify each as:

* trusted SSR hydration
* component activation
* router view activation
* test helper
* legacy compatibility surface

## **Step 2 — Add teardown guarantees**

Before changing bindings, make sure every `compileOnBind()` result is stored and called:

```js
const unbind = compileOnBind(root, ctx);

// route/component teardown
unbind();
```

## **Step 3 — Convert interactive hotspots**

Prioritize areas with:

* many events
* dynamic lists
* direct listener performance issues
* complex event modifiers
* security-sensitive attributes

## **Step 4 — Convert simple text/value bindings**

Move common bindings to:

```js
rbind(el, "textContent", source);
rbind(input, "value", source);
rbind(button, "disabled", source);
```

## **Step 5 — Introduce a modern adapter if needed**

Only after direct patterns are stable, add a scanner/adapter if you still want directive-style markup.

---

# **18. Migration Summary**

Migrating away from legacy `compileOnBind()` is mainly about making implicit behavior explicit.

Legacy:

```txt
scan attributes
look up ctx keys
bind what is found
mark nodes
remove attributes
return unbind()
```

Modern:

```txt
select exact nodes
resolve exact values
call ron/rbind directly
track bound elements
dispose explicitly
```

The modern path improves:

* debuggability
* safety
* performance control
* cleanup reliability
* compatibility with advanced adapters and component lifecycles

Keep `compileOnBind()` where it is useful. Use direct `ron()` / `rbind()` where precision matters.

---

Reply: **“Begin Chapter 19”** to continue.
