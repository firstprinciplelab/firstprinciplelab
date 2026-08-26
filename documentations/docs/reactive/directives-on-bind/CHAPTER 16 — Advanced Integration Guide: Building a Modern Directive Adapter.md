# **RawNode Reactive — resources/assets/js/reactive/libs/directives-on-bind.js Documentation**

## **CHAPTER 16 — Advanced Integration Guide: Building a Modern Directive Adapter**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter explains how to integrate `directives-on-bind.js` into a **modern RawNode Reactive directive pipeline** without treating `compileOnBind()` as the main compiler.

The module itself exposes low-level primitives:

* `ron(el, type, handlerOrSpec)` for event bindings
* `rbind(el, key, source)` for DOM bindings
* `disposeOnBind(el)` for teardown
* `registerBinder(...)` and `registerEventModifier(...)` for extension
* `compileOnBind(root, ctx)` for legacy back-compat scanning

A modern integration should use `ron()` and `rbind()` as the **binding backend**, while a separate compiler/parser decides:

* which DOM attributes are directives
* how expressions are resolved
* how scopes are created
* how teardown is coordinated

> Note
> The source comment explicitly keeps `compileOnBind()` “minimal & safe” for older modules. It scans only `r-on` and `r-bind`, and it does not evaluate expressions.

---

# **2. Integration Philosophy**

`directives-on-bind.js` works best when treated as a **runtime binding engine**, not a full template compiler.

A clean integration separates responsibilities:

| Layer                   | Responsibility                                                    |
| ----------------------- | ----------------------------------------------------------------- |
| Template/compiler layer | Parse directives, resolve expressions, build scope/context        |
| `directives-on-bind.js` | Attach events, bind DOM values, schedule writes, register cleanup |
| Component/router layer  | Own lifecycle, call cleanup on unmount/replacement                |
| Reactivity layer        | Provide `rxEffect` and `isSignal`                                 |

This separation keeps the module small, predictable, and reusable.

---

# **3. Recommended Modern Architecture**

A modern directive adapter should follow this flow:

```txt
SSR / client DOM
      |
      v
Modern directive scanner
      |
      |-- finds r-on:*  -----> resolves expression -----> ron(...)
      |
      |-- finds r-bind:* ----> resolves expression -----> rbind(...)
      |
      v
stores cleanup handles / bound nodes
      |
      v
component unmount / route swap / morph cleanup
      |
      v
disposeOnBind(el)
```

The binding module owns the final step of wiring, but the adapter owns expression resolution and lifecycle orchestration.

---

# **4. Why Not Use `compileOnBind()` as the Primary Compiler?**

`compileOnBind(root, ctx)` is intentionally limited.

It supports only:

* `r-on`
* `r-on:*`
* `r-bind`
* `r-bind:*`

It also treats directive values as **plain keys into `ctx`**:

```html
<span r-bind="name"></span>
```

is interpreted as:

```js
ctx["name"]
```

not:

```js
ctx.name
```

and not:

```js
evaluate("name", scope)
```

That makes `compileOnBind()` useful for legacy hydration, but insufficient for a full directive system.

---

# **5. Minimal Modern Adapter Example**

The following adapter demonstrates how a modern compiler could delegate final binding work to this module.

It intentionally avoids expression evaluation complexity. Instead, it uses a resolver function passed by the caller.

```js
import {
  ron,
  rbind,
  disposeOnBind
} from "./directives-on-bind.js";

/**
 * Compile only r-on:* and r-bind:* attributes using a caller-provided resolver.
 *
 * This is a modern-style adapter:
 * - scanning is external
 * - expression resolution is external
 * - ron/rbind remain the binding backend
 */
export function compileOnBindModern(root, resolve) {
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
      const expr = attr.value;

      if (name.startsWith("r-on:")) {
        const type = name.slice("r-on:".length);
        const handlerOrSpec = resolve(expr, el, { kind: "event", type });

        ron(el, type, handlerOrSpec);

        el.removeAttribute(name);
        bound.add(el);
      }

      if (name.startsWith("r-bind:")) {
        const key = name.slice("r-bind:".length);
        const source = resolve(expr, el, { kind: "binding", key });

        rbind(el, key, source);

        el.removeAttribute(name);
        bound.add(el);
      }
    }
  }

  return () => {
    for (const el of bound) {
      disposeOnBind(el);
    }
  };
}
```

---

# **6. Example Resolver: Simple Scope Lookup**

A small resolver can mimic the legacy `ctx[key]` behavior while preserving the modern adapter shape.

```js
import { compileOnBindModern } from "./compileOnBindModern.js";

const ctx = {
  title: () => "RawNode",
  save() {
    console.log("saved");
  }
};

const unbind = compileOnBindModern(document.getElementById("app"), (expr) => {
  return ctx[expr];
});

// later
// unbind();
```

HTML:

```html
<div id="app">
  <h1 r-bind:textContent="title"></h1>
  <button r-on:click="save">Save</button>
</div>
```

This gives you the same simple lookup model as `compileOnBind()`, but with a cleaner integration point for future expansion.

---

# **7. Example Resolver: Event Spec Support**

Because `ron()` accepts a full spec object, your resolver can return rich event configurations.

```js
const ctx = {
  saveSpec: {
    prevent: true,
    throttleMs: 500,
    handler(e) {
      console.log("save clicked", e.type);
    }
  }
};

const unbind = compileOnBindModern(root, (expr) => ctx[expr]);
```

HTML:

```html
<button r-on:click="saveSpec">Save</button>
```

The adapter does not need to understand `prevent`, `throttleMs`, or `handler`. It simply passes the resolved object to `ron()`.

That is the ideal integration style: the compiler resolves; the binding engine binds.

---

# **8. Example Resolver: Binding Getter Support**

`rbind()` accepts either a constant value or a function source. That means a resolver can return reactive getters directly.

```js
const count = signal(0);

const ctx = {
  countText: () => `Count: ${count()}`
};

compileOnBindModern(root, (expr) => ctx[expr]);
```

HTML:

```html
<span r-bind:textContent="countText"></span>
```

The binding engine will normalize the function source and use `rxEffect()` to keep the DOM updated.

---

# **9. Lifecycle Integration with Components**

The most important production rule is: **the adapter must return cleanup.**

A component wrapper can use that cleanup directly:

```js
import { compileOnBindModern } from "./compileOnBindModern.js";

export function mountWidget(root, ctx) {
  const unbind = compileOnBindModern(root, (expr) => ctx[expr]);

  return {
    destroy() {
      unbind();
      root.remove();
    }
  };
}
```

This works because:

* `ron()` and `rbind()` register per-element cleanup internally.
* `disposeOnBind(el)` runs those cleanups.
* The adapter tracks which elements it bound.

> Warning
> `disposeOnBind(el)` disposes only one element at a time. A subtree integration should track every bound element and dispose each one.

---

# **10. Lifecycle Integration with DOM Morphing**

If your renderer morphs or replaces DOM nodes, cleanup should happen **before** removed nodes are discarded.

A safe pattern:

```js
let currentUnbind = () => {};

export function replaceView(root, html, ctx) {
  // 1. Dispose old bindings first
  currentUnbind();

  // 2. Replace DOM
  root.innerHTML = html;

  // 3. Bind new DOM
  currentUnbind = compileOnBindModern(root, (expr) => ctx[expr]);
}
```

This prevents:

* stale delegated targets
* stale direct listeners
* pending debounce timers
* reactive effects writing into removed DOM

---

# **11. Handling `r-on` Without Event Suffix**

The legacy scanner supports:

```html
<button r-on="save"></button>
```

with special behavior:

* if `ctx.save` is a function, bind it to `click`
* if `ctx.save` is an object, bind each key as an event name

A modern adapter may choose to support that too.

```js
if (name === "r-on") {
  const ref = resolve(expr, el, { kind: "event-map" });

  if (ref && typeof ref === "object") {
    for (const type in ref) {
      ron(el, type, ref[type]);
    }
  } else {
    ron(el, "click", ref);
  }

  el.removeAttribute(name);
  bound.add(el);
}
```

> Note
> This behavior is confirmed by `compileOnBind()`. If you support it in a modern adapter, document it clearly because `r-on="..."` has a different shape than `r-on:click="..."`.

---

# **12. Handling `r-bind` Without Key Suffix**

The legacy scanner supports:

```html
<span r-bind="message"></span>
```

as a shorthand for:

```js
rbind(el, "textContent", ctx["message"]);
```

A modern adapter may preserve that:

```js
if (name === "r-bind") {
  const source = resolve(expr, el, { kind: "binding", key: "textContent" });

  rbind(el, "textContent", source);

  el.removeAttribute(name);
  bound.add(el);
}
```

This is a good compatibility feature because it maps to the safest built-in binding sink: `textContent`.

---

# **13. Recommended Adapter Features**

A production-grade adapter should consider these features:

## **13.1 Duplicate binding prevention**

The legacy `compileOnBind()` uses:

```js
el._rnr_onbind_bound = true;
```

A modern adapter may use a less collision-prone marker:

```js
const BOUND = Symbol("rawnode.onbind.bound");

if (el[BOUND]) {
  continue;
}

el[BOUND] = true;
```

However, there is an important tradeoff:

* A marker prevents accidental double-binding.
* A marker can also prevent intentional re-binding after DOM reuse.

Choose based on your renderer’s lifecycle model.

---

## **13.2 Bound-node tracking**

Always track bound nodes:

```js
const bound = new Set();

function markBound(el) {
  bound.add(el);
}
```

Then cleanup:

```js
return () => {
  for (const el of bound) {
    disposeOnBind(el);
  }
  bound.clear();
};
```

This is safer than trying to re-scan a subtree during teardown, because nodes may already have moved or been removed.

---

## **13.3 Attribute removal policy**

The legacy scanner removes directive attributes after binding.

That is usually good for:

* hydration
* DevTools clarity
* avoiding duplicate compilation
* normalizing SSR DOM after activation

A modern adapter can preserve this policy:

```js
el.removeAttribute(name);
```

But in development builds, you may choose to keep attributes for debugging.

---

# **14. Recommended Development vs Production Presets**

## **14.1 Development adapter preset**

Recommended dev behavior:

```js
const devOptions = {
  removeDirectiveAttributes: false,
  warnMissingContextKeys: true,
  preventDoubleBinding: true
};
```

Why:

* keeping attributes helps inspect the DOM
* missing keys are easier to diagnose
* double-binding warnings prevent hard-to-debug duplicate effects

## **14.2 Production adapter preset**

Recommended production behavior:

```js
const prodOptions = {
  removeDirectiveAttributes: true,
  warnMissingContextKeys: false,
  preventDoubleBinding: true
};
```

Why:

* smaller live DOM
* less console noise
* safer lifecycle behavior

> Note
> These options are not part of `directives-on-bind.js`; they are recommended adapter-level options for code that wraps this module.

---

# **15. Safety Rules for Adapter Authors**

## **15.1 Do not evaluate untrusted directive expressions**

This module’s legacy scanner does not evaluate code-like expressions. If your modern adapter adds expression evaluation, that becomes a new security boundary.

Avoid:

```js
new Function("ctx", `with(ctx){ return (${expr}) }`);
```

unless your templates are fully trusted and you accept the risks.

Prefer explicit resolver functions:

```js
compileOnBindModern(root, (expr, el, meta) => {
  return ctx[expr];
});
```

---

## **15.2 Do not compile attacker-controlled DOM**

If user-generated HTML can include directive attributes, a scanner can wire privileged functions onto untrusted nodes.

Unsafe:

```js
commentsRoot.innerHTML = userHtml;
compileOnBindModern(commentsRoot, resolvePrivilegedCtx);
```

Safe:

```js
commentsRoot.textContent = userText;
```

or sanitize/strip directive attributes before insertion.

---

## **15.3 Keep URL and HTML sinks guarded**

If your adapter supports convenience syntax for attributes, ensure dangerous sinks are intentionally handled.

High-risk examples:

```html
<a r-bind:attr:href="userProvidedUrl"></a>
<div r-bind:innerHTML="userProvidedHtml"></div>
```

Recommended policy:

* text user content with `textContent`
* sanitize URL attributes
* block `innerHTML`, `outerHTML`, `srcdoc`, and `attr:on*` unless explicitly trusted

---

# **16. Integration Test Checklist for an Adapter**

A modern adapter should pass these tests:

| Test                             | Expected Result                                       |
| -------------------------------- | ----------------------------------------------------- |
| `r-bind="x"`                     | Binds `textContent` to resolved `x`                   |
| `r-bind:value="x"`               | Binds `value` key                                     |
| `r-on:click="x"`                 | Binds click to resolved handler/spec                  |
| `r-on="x"` where `x` is function | Binds click                                           |
| `r-on="x"` where `x` is object   | Binds each object key as event                        |
| Missing key                      | Does not crash; logs warning in dev if desired        |
| Cleanup returned                 | Disposes every bound node                             |
| Recompile same node              | Does not double-bind unless explicitly allowed        |
| Removed node                     | Does not remain in delegated target set after cleanup |
| Trusted-only compilation         | Adapter refuses or avoids untrusted HTML roots        |

---

# **17. Summary**

The best production integration treats `directives-on-bind.js` as a **binding backend**:

* let your compiler/adapter scan and resolve expressions
* pass final values/specs into `ron()` and `rbind()`
* track bound elements
* call `disposeOnBind(el)` during teardown
* keep `compileOnBind()` as a legacy compatibility helper

This gives RawNode Reactive a clean layered architecture:

```txt
compiler/parser
   -> expression resolver
      -> directives-on-bind.js
         -> DOM/event effects
            -> disposeOnBind cleanup
```

That structure preserves the module’s strengths: fast event delegation, non-blocking DOM writes, simple extension points, and predictable cleanup.

---

Reply: **“Begin Chapter 17”** to continue.
