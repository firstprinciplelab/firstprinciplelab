# **RawNode Reactive — resources/assets/js/reactive/libs/directives.js Documentation**

## **CHAPTER 10 — Debugging & Troubleshooting**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`directives.js` is intentionally small, but it has several powerful moving parts:

* registry-driven directives
* legacy tree scanning
* reactive effects
* delegated events
* DomX cleanup integration
* router helper injection
* chunked list scheduling
* lifecycle event emission

Most issues come from one of four causes:

1. A directive was never mounted.
2. A value resolved differently than expected.
3. Cleanup did not run before re-binding or removal.
4. The wrong binding path was used (`compile()` scanner vs registry APIs vs direct primitives).

This chapter gives you a practical debugging workflow, a troubleshooting matrix, and diagnostic snippets you can paste directly into development builds.

---

# **2. First Rule: Know Which Path You Are Using**

Before debugging anything, identify which directive path your code uses.

`directives.js` has **three practical usage paths**.

---

## **2.1 Path A — Legacy Scanner Path**

Used by:

```js
compile(root, ctx)
applyDirectivesTree(root, ctx)
```

Currently scans only:

```html
<button r-on:click="save"></button>
<input x-model="name">
```

Supported by the scanner:

| Attribute              | Supported by `compile()` / `applyDirectivesTree()`? |
| ---------------------- | :-------------------------------------------------: |
| `r-on:*="methodName"`  |                        ✅ Yes                        |
| `x-model="signalName"` |                        ✅ Yes                        |
| `r-bind:*`             |                         ❌ No                        |
| `r-show`               |                         ❌ No                        |
| `r-if`                 |                         ❌ No                        |
| `r-model`              |                         ❌ No                        |
| `r-for`                |                         ❌ No                        |
| `r-link`               |                         ❌ No                        |
| `r-prefetch`           |                         ❌ No                        |

> Warning
> A common mistake is expecting `compile()` to activate every registered `r-*` directive. In the provided source, it does not. Use direct primitives or `applyDirectiveAttr()` for the rest.

---

## **2.2 Path B — Registry Path**

Used by:

```js
parseAttrDescriptor(attrName, attrValue)
applyDirectiveAttr(el, descriptor, ctx, extraArgs)
```

This path can mount registered directives like:

```html
<div r-bind:text="title"></div>
<div r-show="visible"></div>
<input r-model.trim="name">
<a r-link.replace="/dashboard"></a>
```

…but only when you call the registry APIs yourself or use another compiler layer that does.

---

## **2.3 Path C — Direct Primitive Path**

Used by calling exports directly:

```js
rbind(el, "textContent", title)
rshow(el, visible)
rmodel(input, name, { trim: true })
ron(button, "click", handler)
rlist(parent, spec)
rlink(anchor, router, "/settings")
rprefetch(anchor, router, "/settings", "hover")
```

This is the easiest path to debug because there is no attribute parsing or context lookup.

---

# **3. Debugging Checklist**

When a directive does not work, go through this sequence.

---

## **3.1 Confirm the DOM node exists**

```js
const el = document.getElementById("target");

console.assert(el, "Missing #target element");
```

Many directive bugs are just timing bugs: the script ran before the element existed.

Recommended pattern:

```js
document.addEventListener("DOMContentLoaded", () => {
  const root = document.getElementById("app");
  compile(root, ctx);
});
```

Or use a module script placed after the HTML.

---

## **3.2 Confirm you are using the right mount API**

If your markup is:

```html
<span r-bind:text="title"></span>
```

This will **not** be activated by:

```js
compile(root, ctx);
```

Use:

```js
const desc = parseAttrDescriptor("r-bind:text", "title");
applyDirectiveAttr(span, desc, ctx);
```

Or directly:

```js
rbind(span, "textContent", ctx.title);
```

---

## **3.3 Confirm your `ctx` contains the expected key**

For scanner events:

```html
<button r-on:click="save"></button>
```

You need:

```js
const ctx = {
  save(e) {
    console.log("saved");
  }
};
```

For scanner `x-model`:

```html
<input x-model="name">
```

You need:

```js
const ctx = {
  name: signal("")
};
```

For registry values:

```html
<span r-bind:text="user.name"></span>
```

You need:

```js
const ctx = {
  user: {
    name: signal("Ada")
  }
};
```

or:

```js
const ctx = {
  "user.name": signal("Ada")
};
```

Exact own-property lookup is checked before dotted path lookup.

---

## **3.4 Confirm cleanup before re-binding**

Repeated scans can duplicate listeners/effects.

Correct:

```js
let unbind = compile(root, ctx);

// later, before re-binding:
unbind();
unbind = compile(root, ctx);
```

Avoid:

```js
compile(root, ctx);
compile(root, ctx);
```

---

## **3.5 Confirm lifecycle events**

Add a temporary development logger:

```js
import { on } from "./domx.js";

const stops = [
  on("directive:mount:start", meta => console.log("mount:start", meta)),
  on("directive:mount:end", meta => console.log("mount:end", meta)),
  on("directive:update:start", meta => console.log("update:start", meta)),
  on("directive:update:end", meta => console.log("update:end", meta)),
  on("directive:unmount:start", meta => console.log("unmount:start", meta)),
  on("directive:unmount:end", meta => console.log("unmount:end", meta)),
  on("directive:error", meta => console.warn("directive:error", meta))
];

// later:
// stops.forEach(stop => stop());
```

---

# **4. Lifecycle Events Emitted by directives.js**

`directives.js` emits directive lifecycle events through DomX’s event bus using the `directive:*` namespace.

## **4.1 Event Table**

| Event                     | Emitted When                                                                  | Payload Includes                                              |
| ------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `directive:mount:start`   | Before mount logic runs.                                                      | `el`, `name`, `arg`, `mods`, `mod`, `expr`, sometimes `value` |
| `directive:mount:end`     | After mount logic completes or after a handled missing method/signal warning. | Same metadata                                                 |
| `directive:update:start`  | Before a reactive update hook/body writes to DOM.                             | Same metadata + `value`                                       |
| `directive:update:end`    | After update completes.                                                       | Same metadata + `value`                                       |
| `directive:unmount:start` | Before cleanup/unmount logic runs.                                            | Same metadata                                                 |
| `directive:unmount:end`   | After cleanup/unmount logic runs.                                             | Same metadata                                                 |
| `directive:error`         | When mount/update/input/effect logic catches an error.                        | Same metadata + `phase`, `error`, sometimes `value`           |

---

## **4.2 Event Payload Shape**

Registry-driven directives use metadata shaped like:

```js
{
  el,
  name,
  arg,
  mods,
  mod,
  expr,
  value
}
```

Legacy scanner `r-on:*` emits metadata like:

```js
{
  el,
  name: "on",
  arg: "click",
  expr: "save",
  mods: [],
  mod: {}
}
```

Legacy scanner `x-model` emits metadata like:

```js
{
  el,
  name: "model",
  arg: null,
  expr: "name",
  mods: [],
  mod: {}
}
```

---

## **4.3 Minimal Directive Event Logger**

```js
import { on } from "./domx.js";

export function installDirectiveLogger() {
  const events = [
    "directive:mount:start",
    "directive:mount:end",
    "directive:update:start",
    "directive:update:end",
    "directive:unmount:start",
    "directive:unmount:end",
    "directive:error"
  ];

  const stops = events.map(eventName => {
    return on(eventName, payload => {
      console.log(`[${eventName}]`, payload);
    });
  });

  return () => stops.forEach(stop => stop());
}
```

Usage:

```js
const stopLogging = installDirectiveLogger();

// debug...

stopLogging();
```

---

# **5. Troubleshooting Matrix**

## **5.1 Mounting & Compilation Problems**

| Symptom                                                  | Likely Cause                                                                              | Fix                                                                                   |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `r-bind:text` does nothing after `compile(root, ctx)`    | `compile()` only scans `r-on:*` and `x-model`.                                            | Use `rbind()` directly or mount via `parseAttrDescriptor()` + `applyDirectiveAttr()`. |
| `r-show` does nothing after `compile(root, ctx)`         | Same scanner limitation.                                                                  | Use `rshow(el, ctx.visible)` or registry mount manually.                              |
| `r-model` does nothing after `compile(root, ctx)`        | Scanner supports `x-model`, not general `r-model`.                                        | Use `x-model` for scanner path or call `rmodel()` directly.                           |
| `r-link` does nothing after `compile(root, ctx, router)` | `compile()` passes router, but `applyDirectivesTree()` ignores extra args in this source. | Use `rlink()` directly or `applyDirectiveAttr(..., { router })`.                      |
| Custom directive registered but never runs               | It was registered, but no compiler path applied it.                                       | Call `applyDirectiveAttr()` or write a scanner that loops all `r-*` attributes.       |
| Directive descriptor is `null`                           | Attribute name does not match `r-name[:arg][.mod[=value]...]`.                            | Check the attribute syntax and valid characters.                                      |

---

## **5.2 Event Problems**

| Symptom                                                        | Likely Cause                                                              | Fix                                                                   |
| -------------------------------------------------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `r-on:click="save"` logs method missing                        | `ctx.save` is not a function.                                             | Define `ctx.save = function(e) { ... }`.                              |
| Click handler runs twice                                       | Same subtree was compiled twice without cleanup.                          | Store and call `unbind()` before compiling again.                     |
| `ron(..., { mod: { prevent: true }})` does not prevent default | Delegated listener is passive.                                            | Force direct binding with `capture: true`.                            |
| `.self` does not fire when clicking child elements             | This is expected. `.self` requires `event.target === el`.                 | Remove `.self` or bind to the child.                                  |
| `.outside` fires unexpectedly                                  | Event target is outside the element according to `el.contains(e.target)`. | Check DOM nesting; ensure panel contains the clicked child.           |
| Key handler never fires                                        | Wrong key modifier or multiple key modifiers combined.                    | Use one key modifier such as `enter` or `esc`.                        |
| Global key listener never fires                                | Not using document/window binding.                                        | Use `ron(document.body, "keydown", fn, { mod: { document: true } })`. |

---

## **5.3 Model Binding Problems**

| Symptom                                           | Likely Cause                                                | Fix                                                                             |
| ------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `x-model` logs “is not a signal”                  | `ctx[prop]` is missing or not callable.                     | Use `ctx.name = signal("")`.                                                    |
| Input updates visually but signal does not change | Signal lacks `.set`.                                        | Use a writable RawNode signal.                                                  |
| `rmodel()` writes DOM but does not update state   | `sig` is not callable or has no `.set`.                     | Pass a signal-like function with `.set`.                                        |
| Number input becomes `0` when emptied             | `number: true` uses `Number("")`, which is `0`.             | Avoid `number: true` if empty string must remain empty, or use `parse`.         |
| Search updates too often                          | No debounce/lazy behavior.                                  | Use `rmodel(input, query, { debounce: 200 })` or `{ lazy: true }`.              |
| Text cursor jumps                                 | External code may be writing a different value each update. | Avoid unnecessary transforms that rewrite the input on each keystroke.          |
| Debounced update runs after unmount               | Pending debounce timer is not cleared in current source.    | Avoid long debounce near teardown or wrap with your own timer cleanup.          |
| Multi-select updates repeatedly                   | Each read creates a new array.                              | Use custom signal equality if available or compare before setting in a wrapper. |

---

## **5.4 Binding Problems**

| Symptom                                  | Likely Cause                                                                       | Fix                                                            |
| ---------------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| HTML shows escaped text                  | `rbind()` is safe by default.                                                      | Use `htmlUnsafe(trustedHtml)` only for trusted/sanitized HTML. |
| Class binding removes existing classes   | Array/string form replaces `className`.                                            | Use object form to toggle individual classes.                  |
| Style disappears                         | Falsy style value removes the entire `style` attribute.                            | Return an object or string instead of `null`/`false`.          |
| Attribute not removed                    | Value is not `null`, `undefined`, or `false`.                                      | Return `null`/`false` for removal.                             |
| Boolean attribute behavior is surprising | `rbind()` uses property assignment when `key in el`, otherwise attribute behavior. | Bind to the exact property/attribute you intend.               |

---

## **5.5 List Problems**

| Symptom                                                              | Likely Cause                                                                                      | Fix                                                                                               |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `rlist()` throws `[r-for] 'key' and 'render' functions are required` | Missing `spec.key` or `spec.render`.                                                              | Provide both functions.                                                                           |
| List order looks wrong after reverse/reorder                         | Current reorder logic inserts/moves before the end anchor and may surprise in full-reorder cases. | Test reorder-heavy lists; consider a higher-level list renderer or custom reconciliation wrapper. |
| Removed list items leak listeners/effects                            | Stale nodes are removed with `node.remove()` without explicit `disposeNode(node)`.                | Enable DomX auto-dispose or dispose item nodes manually in a wrapper.                             |
| List updates are janky                                               | Large list work, expensive `render`, or frequent full replacement.                                | Use stable keys, simple render, `setDirectiveSchedulerPolicy({ mode: "raf", budgetMs: 4 })`.      |
| Items are recreated unexpectedly                                     | Key values are unstable.                                                                          | Use stable IDs, not object stringification or changing labels.                                    |
| Reordering does not preserve item state                              | Index keys used for reorderable items.                                                            | Use stable item IDs as keys.                                                                      |

---

## **5.6 Router Helper Problems**

| Symptom                                     | Likely Cause                                             | Fix                                                                              |
| ------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `rlink()` click does nothing                | `router.navigate` missing.                               | Pass a router with `navigate(href, { replace })`.                                |
| `rlink()` does not intercept cmd/ctrl-click | Expected behavior.                                       | Modifier-key clicks are intentionally ignored.                                   |
| `target="_blank"` is not intercepted        | Expected behavior.                                       | `rlink()` respects non-`_self` targets.                                          |
| Unknown route appears broken                | `rlink()` prevented default and router did not fallback. | Implement fallback in `router.navigate`, such as `window.location.assign(path)`. |
| `rprefetch()` does nothing                  | Router has no `prefetch`.                                | Provide `router.prefetch(href): Promise`.                                        |
| Visible prefetch does nothing               | `IntersectionObserver` unavailable.                      | Use `"hover"` or `"immediate"` policy as fallback.                               |
| Prefetch cannot be cancelled                | Current `cancel()` is a no-op.                           | Implement cancellation inside your router/cache layer.                           |

---

# **6. Console Warnings and Errors**

`directives.js` intentionally logs a few messages to help development.

## **6.1 Missing event method**

When scanner `r-on:*` cannot find a method:

```html
<button r-on:click="save"></button>
```

and:

```js
const ctx = {};
```

The module warns:

```txt
[VanillaBlade] Method 'save' not found for event 'click'
```

Fix:

```js
const ctx = {
  save(e) {
    console.log("save");
  }
};
```

---

## **6.2 Invalid `x-model` signal**

When:

```html
<input x-model="name">
```

but:

```js
const ctx = {
  name: "Ada"
};
```

The module warns:

```txt
[VanillaBlade] x-model: 'name' is not a signal.
```

Fix:

```js
const ctx = {
  name: signal("Ada")
};
```

---

## **6.3 Registry directive mount/update errors**

If a registered directive throws during mount/update, the module logs:

```txt
[r-directiveName] mount error on ...
[r-directiveName] update error on ...
[r-directiveName] effect/update error on ...
```

It also emits:

```js
directive:error
```

with metadata.

Recommended development listener:

```js
import { on } from "./domx.js";

on("directive:error", meta => {
  console.warn("Directive error phase:", meta.phase);
  console.warn("Directive name:", meta.name);
  console.warn("Expression:", meta.expr);
  console.warn("Element:", meta.el);
  console.warn("Error:", meta.error);
});
```

---

# **7. Inspecting Internal State Safely**

`directives.js` exposes a few safe inspection points.

---

## **7.1 Inspect registered directives**

```js
import {
  hasDirective,
  getDirective
} from "./directives.js";

console.log("has r-bind:", hasDirective("bind"));
console.log("has r-model:", hasDirective("model"));
console.log("bind factory:", getDirective("bind"));
```

Expected built-in names include:

```txt
if
show
model
for
on
bind
link
prefetch
```

---

## **7.2 Inspect scheduler policy**

```js
import { getDirectiveSchedulerPolicy } from "./directives.js";

console.log(getDirectiveSchedulerPolicy());
```

Expected default:

```js
{
  mode: "microtask",
  budgetMs: 7
}
```

---

## **7.3 Inspect parsed attributes**

```js
import { parseAttrDescriptor } from "./directives.js";

console.log(parseAttrDescriptor("r-on:click.prevent.stop", "save"));
console.log(parseAttrDescriptor("r-model.trim.debounce=250", "name"));
console.log(parseAttrDescriptor("r-bind:class", "classes"));
```

Use this when a directive is not behaving as expected. It confirms:

* directive name
* argument
* modifier array
* modifier dictionary
* raw expression

---

## **7.4 Inspect DOM anchors**

`rif()` creates:

```html
<!--r-if:start-->
<!--r-if:end-->
```

`rlist()` creates:

```html
<!--r-for:start-->
<!--r-for:end-->
```

You can inspect them in DevTools to confirm the primitive mounted correctly.

Example:

```js
const comments = [...document.body.childNodes].filter(
  node => node.nodeType === Node.COMMENT_NODE
);

console.log(comments.map(node => node.nodeValue));
```

---

## **7.5 Inspect signals**

Signals are owned by `reactivity.js`, not `directives.js`.

If you are using named signals and your version of `reactivity.js` exposes snapshot helpers, you may inspect them externally:

```js
import { getActiveSignalsSnapshot } from "./reactivity.js";

console.log(getActiveSignalsSnapshot());
```

> Note
> This is an external reactivity helper, not part of the `directives.js` public API.

---

# **8. Debugging the Registry Path**

The registry path is:

```txt
attribute
  ↓
parseAttrDescriptor()
  ↓
applyDirectiveAttr()
  ↓
getDirective(name)
  ↓
factory(ctx)
  ↓
mount/update/unmount hooks
```

---

## **8.1 Manual test harness**

Use this to test one directive in isolation:

```html
<span id="target"></span>
```

```js
import {
  parseAttrDescriptor,
  applyDirectiveAttr,
  hasDirective
} from "./directives.js";

import { signal } from "./reactivity.js";

const title = signal("Hello");

const ctx = {
  title
};

const el = document.getElementById("target");

const desc = parseAttrDescriptor("r-bind:text", "title");

console.log("descriptor:", desc);
console.log("has bind directive:", hasDirective("bind"));

const unmount = applyDirectiveAttr(el, desc, ctx);

setTimeout(() => {
  title.set("Updated");
}, 1000);

// later:
// unmount();
// disposeNode(el);
```

If this works, your issue is probably in the scanner/compiler layer, not the directive itself.

---

## **8.2 Debug value resolution**

`applyDirectiveAttr()` resolves `expr` as a context key/dotted path/literal/string.

Diagnostic:

```js
const ctx = {
  user: {
    name: signal("Ada")
  },
  "literal.key": "exact own property wins"
};

console.log(parseAttrDescriptor("r-bind:text", "user.name"));
console.log(parseAttrDescriptor("r-bind:text", "literal.key"));
```

Remember:

```html
<div r-show="count > 3"></div>
```

does not evaluate `count > 3`.

Use:

```js
const ctx = {
  countIsLarge: () => count() > 3
};
```

```html
<div r-show="countIsLarge"></div>
```

---

# **9. Debugging the Scanner Path**

The scanner path is:

```txt
compile(root, ctx)
  ↓
applyDirectivesTree(root, ctx)
  ↓
find elements with r-on:* or x-model
  ↓
applyDirectivesToElement(el, ctx)
```

---

## **9.1 Confirm scanner candidates**

Paste this helper during development:

```js
function findScannerDirectiveCandidates(root) {
  const out = [];

  const hasDirectives = (el) => {
    return Array.from(el.attributes || []).some(attr => {
      return attr.name.startsWith("r-on:") || attr.name === "x-model";
    });
  };

  if (root.nodeType === 1 && hasDirectives(root)) {
    out.push(root);
  }

  if (root.querySelectorAll) {
    for (const el of root.querySelectorAll("*")) {
      if (hasDirectives(el)) out.push(el);
    }
  }

  return out;
}

console.log(findScannerDirectiveCandidates(document.getElementById("app")));
```

If your element is not in the result, the scanner will not bind it.

---

## **9.2 Confirm context functions**

```js
for (const el of findScannerDirectiveCandidates(root)) {
  for (const attr of el.attributes) {
    if (attr.name.startsWith("r-on:")) {
      console.log(attr.name, attr.value, typeof ctx[attr.value]);
    }
  }
}
```

Expected output for working handlers:

```txt
r-on:click save function
```

---

## **9.3 Confirm context signals**

```js
for (const el of findScannerDirectiveCandidates(root)) {
  if (el.hasAttribute("x-model")) {
    const key = el.getAttribute("x-model");
    const sig = ctx[key];

    console.log("x-model", key, {
      callable: typeof sig === "function",
      writable: !!(sig && typeof sig.set === "function"),
      value: typeof sig === "function" ? sig() : undefined
    });
  }
}
```

Expected:

```js
{
  callable: true,
  writable: true,
  value: "..."
}
```

---

# **10. Debugging Event Delegation**

`ron()` delegated mode stores handler records internally and attaches one root listener per event type to `document`.

---

## **10.1 Confirm delegated click reaches document**

```js
document.addEventListener("click", e => {
  console.log("document saw click", e.target);
}, { passive: true });
```

If this does not log, another handler may be stopping propagation before the document listener.

---

## **10.2 Force direct binding to isolate delegation issues**

If delegated binding is confusing, temporarily force direct binding:

```js
ron(button, "click", handler, {
  mod: {
    capture: true
  }
});
```

If direct binding works but delegated binding does not, inspect:

* propagation (`stopPropagation`)
* shadow DOM boundaries
* event target nesting
* passive prevent behavior
* whether the event bubbles

> Note
> Delegation only works for events that bubble to `document`. Non-bubbling events need direct binding.

---

# **11. Debugging `rmodel()`**

## **11.1 Log both directions**

```js
import { effect } from "./reactivity.js";
import { rmodel } from "./directives.js";

rmodel(input, value, {
  trim: true,
  debounce: 200
});

effect(() => {
  console.log("signal changed:", value());
});

input.addEventListener("input", () => {
  console.log("input event value:", input.value);
});

input.addEventListener("change", () => {
  console.log("change event value:", input.value);
});
```

This separates:

* DOM event delivery
* model commit
* signal update
* reactive output

---

## **11.2 Debug number coercion**

```js
rmodel(input, amount, {
  number: true,
  parse(v) {
    console.log("after number coercion:", v, typeof v);
    return v;
  }
});
```

Remember:

```js
Number("") === 0
```

---

## **11.3 Debug select multiple**

```js
rmodel(select, tags);

select.addEventListener("change", () => {
  console.log([...select.options].filter(o => o.selected).map(o => o.value));
});
```

The model value should become an array of selected option values.

---

# **12. Debugging `rlist()`**

## **12.1 Validate keys**

Before binding the list:

```js
function debugKeys(items, key) {
  const seen = new Set();

  for (let i = 0; i < items.length; i++) {
    const k = String(key(items[i], i));

    if (seen.has(k)) {
      console.warn("Duplicate key:", k, items[i]);
    }

    seen.add(k);
  }
}
```

Usage:

```js
debugKeys(rows(), row => row.id);
```

Duplicate keys will cause node reuse collisions.

---

## **12.2 Validate render output**

`render()` should return a Node or something convertible to a text node.

```js
const spec = {
  each: rows,
  key: row => row.id,
  render(row, i) {
    const node = renderRow(row, i);

    if (!node || node.nodeType == null) {
      console.warn("render() did not return a Node:", row, node);
    }

    return node;
  }
};
```

---

## **12.3 Detect ordering issues**

```js
function dumpListChildren(parent) {
  return [...parent.childNodes].map(node => {
    if (node.nodeType === Node.COMMENT_NODE) {
      return `<!--${node.nodeValue}-->`;
    }

    if (node.nodeType === Node.TEXT_NODE) {
      return node.textContent;
    }

    return node.textContent;
  });
}

console.log(dumpListChildren(document.getElementById("rows")));
```

If order is surprising after reordering, compare:

* signal array order
* DOM child order
* key order
* whether index keys are being used

---

# **13. Debugging Cleanup**

## **13.1 Verify teardown for scanner bindings**

```js
const unbind = compile(root, ctx);

console.log("compiled");

// later
unbind();
console.log("unbound");
```

After `unbind()`, clicking scanner-bound buttons should no longer call handlers.

---

## **13.2 Verify teardown for direct event bindings**

```js
const off = ron(button, "click", () => {
  console.log("clicked");
});

// later
off();
```

After `off()`, clicking should no longer log.

---

## **13.3 Verify teardown for element cleanup**

```js
import { disposeNode } from "./directives.js";

disposeNode(root);
```

Use this when:

* removing a DOM subtree manually
* replacing server-rendered islands
* abandoning a modal/list/component region
* testing for duplicate bindings

---

## **13.4 Teardown order recommendation**

For manually removed roots:

```js
unbind?.();
disposeNode(root);
root.remove();
```

This is conservative and predictable:

1. run scanner cleanup
2. run tracked node cleanups
3. remove DOM

---

# **14. Common Mistakes**

## **14.1 Expecting JavaScript expressions in attributes**

Avoid:

```html
<div r-show="count > 3"></div>
```

Use:

```js
const ctx = {
  countIsLarge: () => count() > 3
};
```

```html
<div r-show="countIsLarge"></div>
```

---

## **14.2 Expecting `compile()` to apply every directive**

Avoid:

```html
<span r-bind:text="title"></span>
```

```js
compile(root, ctx); // does not apply r-bind in this source
```

Use:

```js
rbind(span, "textContent", ctx.title);
```

or:

```js
applyDirectiveAttr(
  span,
  parseAttrDescriptor("r-bind:text", "title"),
  ctx
);
```

---

## **14.3 Re-binding without cleanup**

Avoid:

```js
compile(root, ctx);
compile(root, ctx);
```

Use:

```js
let unbind = compile(root, ctx);

unbind();
unbind = compile(root, ctx);
```

---

## **14.4 Passing plain values where signals are required**

Avoid:

```js
const ctx = {
  name: "Ada"
};
```

Use:

```js
const ctx = {
  name: signal("Ada")
};
```

---

## **14.5 Using unsafe HTML casually**

Avoid:

```js
rbind(el, "innerHTML", () => htmlUnsafe(userInput()));
```

Use:

```js
rbind(el, "textContent", userInput);
```

---

## **14.6 Using `prevent` in delegated mode**

Avoid:

```js
ron(link, "click", handler, {
  mod: { prevent: true }
});
```

Use:

```js
ron(link, "click", handler, {
  mod: {
    prevent: true,
    capture: true
  }
});
```

---

# **15. A Reusable Development Diagnostic Kit**

This is a compact helper you can keep in local/dev builds.

```js
import { on } from "./domx.js";
import {
  getDirectiveSchedulerPolicy,
  hasDirective,
  parseAttrDescriptor
} from "./directives.js";

export function createDirectiveDiagnostics() {
  const stops = [];

  const lifecycleEvents = [
    "directive:mount:start",
    "directive:mount:end",
    "directive:update:start",
    "directive:update:end",
    "directive:unmount:start",
    "directive:unmount:end",
    "directive:error"
  ];

  for (const eventName of lifecycleEvents) {
    stops.push(on(eventName, payload => {
      console.log(`[${eventName}]`, payload);
    }));
  }

  return {
    stop() {
      stops.forEach(stop => stop());
    },

    policy() {
      return getDirectiveSchedulerPolicy();
    },

    has(name) {
      return hasDirective(name);
    },

    parse(attrName, attrValue = "") {
      return parseAttrDescriptor(attrName, attrValue);
    },

    scan(root) {
      const candidates = [];

      const hasScannerAttrs = (el) => {
        return Array.from(el.attributes || []).some(attr => {
          return attr.name.startsWith("r-on:") || attr.name === "x-model";
        });
      };

      if (root?.nodeType === 1 && hasScannerAttrs(root)) {
        candidates.push(root);
      }

      if (root?.querySelectorAll) {
        for (const el of root.querySelectorAll("*")) {
          if (hasScannerAttrs(el)) candidates.push(el);
        }
      }

      return candidates;
    }
  };
}
```

Usage:

```js
const dx = createDirectiveDiagnostics();

console.log(dx.policy());
console.log(dx.has("bind"));
console.log(dx.parse("r-on:click.prevent", "save"));
console.log(dx.scan(document.getElementById("app")));

// later:
dx.stop();
```

---

# **16. Chapter Summary**

Debugging `directives.js` becomes straightforward when you separate the three paths:

1. **Scanner path**
   `compile()` / `applyDirectivesTree()`
   Supports `r-on:*` and `x-model`.

2. **Registry path**
   `parseAttrDescriptor()` / `applyDirectiveAttr()`
   Supports registered directives and parsed modifiers.

3. **Direct primitive path**
   `rbind()`, `rshow()`, `rmodel()`, `ron()`, `rlist()`, `rlink()`, `rprefetch()`
   Most explicit and easiest to isolate.

The most useful debugging tools are:

* DomX lifecycle listeners (`directive:*`)
* `parseAttrDescriptor()` output
* `hasDirective()` / `getDirective()`
* scanner candidate inspection
* explicit cleanup (`unbind()`, `off()`, `disposeNode()`)

The most common fixes are:

* use the correct binding path
* pass writable signals to model bindings
* force direct event binding when `preventDefault()` matters
* do not repeatedly compile without cleanup
* dispose manually removed subtrees
* keep unsafe HTML explicit and rare

---

Reply: **“Begin Chapter 11”** to continue.
