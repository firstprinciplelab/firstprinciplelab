# **RawNode Reactive — resources/assets/js/reactive/libs/directives.js Documentation**

## **CHAPTER 13 — FAQ & Reference Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This final chapter collects the most important operational knowledge for `directives.js` into one place:

* Frequently asked questions
* Directive glossary
* Public API appendix
* Directive lifecycle event reference
* Registry hook reference
* Attribute grammar reference
* Scanner behavior snapshot
* Cleanup behavior snapshot
* State shape snapshots
* Final production checklist

Use this chapter as the quick lookup section when building, debugging, or reviewing RawNode Reactive directive integrations.

---

# **2. FAQ**

## **2.1 Does `compile()` activate every `r-*` directive?**

No.

In the provided `directives.js` source, `compile(root, ctx, router)` delegates to `applyDirectivesTree(root, ctx, { router })`.

The scanner currently binds only:

```html
<button r-on:click="save"></button>
<input x-model="name">
```

It does **not** scan and activate:

```html
<div r-bind:text="title"></div>
<div r-show="visible"></div>
<input r-model="name">
<a r-link="/dashboard"></a>
```

For those, use direct primitives:

```js
rbind(el, "textContent", title);
rshow(el, visible);
rmodel(input, name);
rlink(anchor, router, "/dashboard");
```

Or manually mount through the registry:

```js
applyDirectiveAttr(
  el,
  parseAttrDescriptor("r-bind:text", "title"),
  ctx
);
```

---

## **2.2 Why does `r-bind:text` do nothing after calling `compile()`?**

Because the current `compile()` path does not scan general `r-*` directives.

Use `rbind()` directly:

```js
import { rbind } from "./directives.js";

rbind(document.getElementById("title"), "textContent", ctx.title);
```

Or use the registry path:

```js
import {
  parseAttrDescriptor,
  applyDirectiveAttr
} from "./directives.js";

applyDirectiveAttr(
  document.getElementById("title"),
  parseAttrDescriptor("r-bind:text", "title"),
  ctx
);
```

---

## **2.3 Why does `r-model` not work, but `x-model` does?**

Because the scanner path supports `x-model`, not general `r-model`.

This works with `compile()`:

```html
<input x-model="name">
```

```js
compile(root, {
  name: signal("")
});
```

This does **not** get scanned by `compile()` in the provided source:

```html
<input r-model="name">
```

To use full `rmodel()` behavior, call it directly:

```js
rmodel(input, name, {
  trim: true,
  debounce: 200
});
```

Or mount the registered directive manually through `applyDirectiveAttr()`.

---

## **2.4 Are directive attribute values JavaScript expressions?**

No.

This does not evaluate JavaScript:

```html
<div r-show="count > 3"></div>
```

The registry path treats `"count > 3"` as:

1. a key lookup in `ctx`
2. a dotted path if applicable
3. a literal coercion if it looks like a literal
4. otherwise a string constant

Use computed values or functions in `ctx`:

```js
const ctx = {
  countIsLarge: () => count() > 3
};
```

```html
<div r-show="countIsLarge"></div>
```

---

## **2.5 How do I prevent duplicate event handlers?**

Store and call the cleanup returned by `compile()` before compiling the same subtree again:

```js
let unbind = compile(root, ctx);

// Later, before re-scanning:
unbind();
unbind = compile(root, ctx);
```

The scanner checks for `el._rnr_bound`, but the provided source does not set it. Repeated scans can therefore double-bind the same nodes.

---

## **2.6 How do I clean up directives when removing DOM manually?**

Use `disposeNode()`.

```js
import { disposeNode } from "./directives.js";

disposeNode(root);
root.remove();
```

For scanner bindings, also call the `unbind()` returned by `compile()`:

```js
const unbind = compile(root, ctx);

// later
unbind();
disposeNode(root);
root.remove();
```

This helps prevent stale effects, event listeners, and global handlers from surviving after DOM removal.

---

## **2.7 Is `rbind(..., "innerHTML", value)` safe?**

By default, yes.

`rbind()` does **not** inject normal values as parsed HTML. For `"html"` / `"innerHTML"`, it only writes real HTML when the value has been explicitly wrapped with `htmlUnsafe()`.

Safe text output:

```js
rbind(el, "innerHTML", userInput);
```

Unsafe explicit HTML:

```js
rbind(el, "innerHTML", () => htmlUnsafe(trustedHtml));
```

> Warning
> `htmlUnsafe()` is not a sanitizer. Only use it with trusted or already-sanitized HTML.

---

## **2.8 Why does `preventDefault()` not work with `ron()` sometimes?**

Because delegated `ron()` listeners are installed on `document` with `{ passive: true }`.

This may not reliably prevent default behavior:

```js
ron(link, "click", handler, {
  mod: { prevent: true }
});
```

Force direct binding when `preventDefault()` matters:

```js
ron(link, "click", handler, {
  mod: {
    prevent: true,
    capture: true
  }
});
```

---

## **2.9 How do I use router links with `compile()`?**

You generally do not use `compile()` for router links in the current source.

Although `compile(root, ctx, router)` accepts a `router` parameter, the scanner it calls ignores the extra argument. Therefore `r-link` and `r-prefetch` are not activated through `compile()`.

Use direct helpers:

```js
rlink(anchor, router, "/dashboard");
rprefetch(anchor, router, "/dashboard", "hover");
```

Or mount through the registry:

```js
applyDirectiveAttr(
  anchor,
  parseAttrDescriptor("r-link.replace", "/dashboard"),
  {},
  { router }
);
```

---

## **2.10 What shape must a signal have for model binding?**

A writable signal should be:

* callable as a getter
* expose `.set(next)` as a setter

Example:

```js
const name = signal("Ada");

name();          // read
name.set("Lin"); // write
```

Scanner `x-model` and `rmodel()` both expect this signal-like shape for state updates.

---

## **2.11 Does `rlist()` dispose removed item nodes?**

Not directly in the provided source.

`rlist()` removes stale nodes with:

```js
rec.node.remove();
```

It does not explicitly call:

```js
disposeNode(rec.node);
```

If list item nodes contain directive effects, event listeners, observers, or other resources, use one of these strategies:

```js
// Strategy A: enable/use DomX auto-dispose in your app layer
```

```js
// Strategy B: manually dispose the whole list region when abandoning it
list.dispose();
disposeNode(host);
```

```js
// Strategy C: wrap or replace list logic when per-item disposal is required
```

---

## **2.12 What is the safest way to render user text?**

Use `textContent`.

```js
rbind(el, "textContent", userText);
```

For list rendering:

```js
render(item) {
  const row = document.createElement("div");
  row.textContent = item.label;
  return row;
}
```

Avoid `innerHTML` with user-controlled content.

---

# **3. Glossary**

| Term                    | Meaning                                                                                                                                                |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Directive**           | A behavior attached to an element, usually represented by an attribute like `r-on:click` or `r-bind:text`.                                             |
| **Primitive**           | A directly callable exported function such as `rbind()`, `rmodel()`, `ron()`, or `rlist()`.                                                            |
| **Registry**            | Internal `Map` storing directive factories by name. Managed by `registerDirective()`, `getDirective()`, `hasDirective()`, and `unregisterDirective()`. |
| **Directive factory**   | Function registered under a directive name. It receives a context object and returns lifecycle hooks.                                                  |
| **Directive hooks**     | Optional `mount`, `update`, and `unmount` functions returned by a directive factory.                                                                   |
| **Descriptor**          | Parsed representation of an attribute, returned by `parseAttrDescriptor()`.                                                                            |
| **Argument**            | The part after `:` in an attribute, e.g. `click` in `r-on:click`.                                                                                      |
| **Modifier**            | A dot suffix such as `.prevent`, `.trim`, `.debounce=200`.                                                                                             |
| **Signal**              | Callable reactive value from `reactivity.js`, commonly with `.set()` for writes.                                                                       |
| **Effect**              | Reactive computation from `reactivity.js` that re-runs when read signals change.                                                                       |
| **Cleanup / disposer**  | Function that stops an effect, removes listeners, disconnects observers, or releases resources.                                                        |
| **Anchor**              | Comment node used to mark a DOM insertion region, e.g. `r-if:start` / `r-if:end`.                                                                      |
| **Delegated event**     | Event listener attached once at `document`, then routed to registered elements by walking ancestors.                                                   |
| **Direct event**        | Native event listener attached directly to `el`, `window`, or `document`.                                                                              |
| **Unsafe HTML**         | HTML explicitly wrapped in `htmlUnsafe()` and assigned through `innerHTML`.                                                                            |
| **Scanner path**        | `compile()` / `applyDirectivesTree()` path that currently binds only `r-on:*` and `x-model`.                                                           |
| **Registry path**       | `parseAttrDescriptor()` + `applyDirectiveAttr()` path that can mount registered directives.                                                            |
| **Directive scheduler** | Internal cooperative scheduler controlled by `setDirectiveSchedulerPolicy()`.                                                                          |

---

# **4. Public API Appendix**

## **4.1 Scheduler APIs**

| API                           | Signature                        | Return               |
| ----------------------------- | -------------------------------- | -------------------- |
| `setDirectiveSchedulerPolicy` | `setDirectiveSchedulerPolicy(p)` | `void`               |
| `getDirectiveSchedulerPolicy` | `getDirectiveSchedulerPolicy()`  | cloned policy object |

Default policy:

```js
{
  mode: "microtask",
  budgetMs: 7
}
```

Valid `mode` values:

```txt
microtask
raf
idle
```

---

## **4.2 Cleanup API**

| API           | Signature             | Return |
| ------------- | --------------------- | ------ |
| `disposeNode` | `disposeNode(target)` | `void` |

Behavior:

```txt
Element target
  → calls $(target).dispose()
  → also runs locally tracked disposers, if any

Non-Element target
  → runs locally tracked disposers
```

---

## **4.3 Registry APIs**

| API                   | Signature                          | Return              |
| --------------------- | ---------------------------------- | ------------------- |
| `registerDirective`   | `registerDirective(name, factory)` | unregister function |
| `getDirective`        | `getDirective(name)`               | factory or `null`   |
| `hasDirective`        | `hasDirective(name)`               | boolean             |
| `unregisterDirective` | `unregisterDirective(name)`        | boolean             |

---

## **4.4 Parsing API**

| API                   | Signature                                  | Return               |
| --------------------- | ------------------------------------------ | -------------------- |
| `parseAttrDescriptor` | `parseAttrDescriptor(attrName, attrValue)` | descriptor or `null` |

Descriptor shape:

```js
{
  name: "on",
  arg: "click",
  mods: ["prevent"],
  mod: { prevent: true },
  expr: "save"
}
```

---

## **4.5 Mount / Compile APIs**

| API                   | Signature                                                 | Return           |
| --------------------- | --------------------------------------------------------- | ---------------- |
| `applyDirectiveAttr`  | `applyDirectiveAttr(el, descriptor, ctx, extraArgs = {})` | unmount function |
| `applyDirectivesTree` | `applyDirectivesTree(root, ctx)`                          | unbind function  |
| `compile`             | `compile(root, ctx = {}, router = null)`                  | unbind function  |

> Note
> `compile()` currently uses the scanner path, not the full registry path.

---

## **4.6 Core Primitive APIs**

| API          | Signature                                       | Return                      |
| ------------ | ----------------------------------------------- | --------------------------- |
| `rif`        | `rif(el, source)`                               | `{ anchors, attachNested }` |
| `rshow`      | `rshow(el, source)`                             | `void`                      |
| `rmodel`     | `rmodel(el, sig, opts = {})`                    | `void`                      |
| `rlist`      | `rlist(anchorParent, spec, anchorPair?)`        | `{ start, end, dispose }`   |
| `ron`        | `ron(el, type, handler, opts = {})`             | `off()` function            |
| `rbind`      | `rbind(el, key, src)`                           | `void`                      |
| `htmlUnsafe` | `htmlUnsafe(html)`                              | unsafe HTML marker object   |
| `rlink`      | `rlink(el, router, path, opts = {})`            | `void`                      |
| `rprefetch`  | `rprefetch(el, router, path, policy = "hover")` | `void`                      |

---

## **4.7 Back-Compat Aliases**

| Alias          | Equivalent |
| -------------- | ---------- |
| `rifLegacy`    | `rif`      |
| `rshowLegacy`  | `rshow`    |
| `rmodelLegacy` | `rmodel`   |
| `rlistLegacy`  | `rlist`    |

---

# **5. Attribute Grammar Appendix**

## **5.1 Supported Grammar**

```txt
r-<name>[:<arg>][.<modifier>[=<value>]...]="<expr>"
```

Examples:

```html
<div r-show="visible"></div>
<div r-bind:text="title"></div>
<button r-on:click.prevent.stop="save"></button>
<input r-model.trim.debounce=250="name">
<a r-link.replace="/dashboard"></a>
```

---

## **5.2 Name, Arg, and Modifier Characters**

Confirmed supported characters:

```txt
a-z
A-Z
0-9
_
-
```

The parser regex accepts:

```js
/^r-([a-zA-Z0-9_-]+)(?::([a-zA-Z0-9_-]+))?((?:\.[a-zA-Z0-9_-]+(?:=[^.\s]+)?)*)$/
```

---

## **5.3 Modifier Parsing Rules**

| Syntax          | Result               |
| --------------- | -------------------- |
| `.prevent`      | `mod.prevent = true` |
| `.trim`         | `mod.trim = true`    |
| `.debounce=250` | `mod.debounce = 250` |
| `.mode=fast`    | `mod.mode = "fast"`  |

Example:

```js
parseAttrDescriptor("r-model.trim.debounce=250", "name");
```

Result:

```js
{
  name: "model",
  arg: null,
  mods: ["trim", "debounce"],
  mod: {
    trim: true,
    debounce: 250
  },
  expr: "name"
}
```

---

# **6. Built-In Registered Directive Appendix**

The source registers the following directive names:

| Name       | Registered Behavior                                                                   |   |                 |
| ---------- | ------------------------------------------------------------------------------------- | - | --------------- |
| `if`       | Stub mount hook; actual `rif()` behavior is marked “handled by compile path” in code. |   |                 |
| `show`     | Uses `effect()` to toggle `style.display`.                                            |   |                 |
| `model`    | Converts modifiers to `rmodel()` options and calls `rmodel()`.                        |   |                 |
| `for`      | Replaces template element with anchors and calls `rlist()`.                           |   |                 |
| `on`       | Calls `ron()` for one event or for an object event map.                               |   |                 |
| `bind`     | Calls `rbind()` using `args.arg                                                       |   | "textContent"`. |
| `link`     | Calls `rlink()` with injected `router`.                                               |   |                 |
| `prefetch` | Calls `rprefetch()` with injected `router`.                                           |   |                 |

---

# **7. Directive Factory Context Appendix**

Every directive factory registered with `registerDirective()` receives a context object.

```js
{
  effect,
  signal,
  batch,
  schedule,
  onCleanup
}
```

## **7.1 Factory Context Table**

| Property    | Type     | Meaning                                                  |
| ----------- | -------- | -------------------------------------------------------- |
| `effect`    | function | Imported from `reactivity.js`; creates reactive effects. |
| `signal`    | function | Imported from `reactivity.js`; creates signals.          |
| `batch`     | function | Imported from `reactivity.js`; batches signal updates.   |
| `schedule`  | function | Schedules work using directive scheduler policy.         |
| `onCleanup` | function | Registers a disposer against the bound element.          |

> Note
> In `_ctxFor(el)`, `onCleanup` appears twice in the object literal. JavaScript keeps the latter property, so directive factories receive the element-disposer version.

---

## **7.2 Hook Shape**

```ts
type DirectiveHooks = {
  mount?: (el: HTMLElement, value: any, args: object) => void | (() => void);
  update?: (el: HTMLElement, value: any, args: object) => void;
  unmount?: (el: HTMLElement) => void;
};
```

---

## **7.3 Factory Shape**

```ts
type DirectiveFactory = (ctx: {
  effect: Function;
  signal: Function;
  batch: Function;
  schedule: Function;
  onCleanup: Function;
}) => DirectiveHooks;
```

---

# **8. Lifecycle Event Appendix**

`directives.js` emits DomX bus events with the prefix:

```txt
directive:
```

## **8.1 Event Names**

| Event                     | Meaning                            |
| ------------------------- | ---------------------------------- |
| `directive:mount:start`   | Mount is about to run.             |
| `directive:mount:end`     | Mount finished.                    |
| `directive:update:start`  | Reactive update is about to run.   |
| `directive:update:end`    | Reactive update finished.          |
| `directive:unmount:start` | Unmount/cleanup is about to run.   |
| `directive:unmount:end`   | Unmount/cleanup finished.          |
| `directive:error`         | A caught directive error occurred. |

---

## **8.2 Registry Metadata Shape**

Registry path metadata is shaped like:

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

Fields:

| Field   | Meaning                                             |
| ------- | --------------------------------------------------- |
| `el`    | Bound element.                                      |
| `name`  | Directive name, e.g. `"bind"`.                      |
| `arg`   | Directive argument, e.g. `"text"` in `r-bind:text`. |
| `mods`  | Modifier names array.                               |
| `mod`   | Modifier dictionary.                                |
| `expr`  | Raw expression string from attribute value.         |
| `value` | Resolved runtime value when available.              |

---

## **8.3 Error Metadata Shape**

Error events may include:

```js
{
  phase,
  error,
  value,
  el,
  name,
  arg,
  mods,
  mod,
  expr
}
```

Possible `phase` values in this source include:

```txt
mount
update
effect
input
```

---

## **8.4 Event Listener Example**

```js
import { on } from "./domx.js";

const off = on("directive:error", meta => {
  console.warn("Directive error:", {
    phase: meta.phase,
    name: meta.name,
    expr: meta.expr,
    error: meta.error
  });
});

// later:
off();
```

---

# **9. Scanner Behavior Snapshot**

## **9.1 Scanner Candidate Detection**

`applyDirectivesTree(root, ctx)` considers an element a candidate when it has at least one attribute matching:

```js
attr.name.startsWith("r-on:") || attr.name === "x-model"
```

It scans:

1. root itself, if root is an element and has matching attributes
2. every descendant from `root.querySelectorAll("*")`

---

## **9.2 Scanner-Supported `r-on:*` Shape**

```html
<button r-on:click="save"></button>
```

Requirements:

```js
const ctx = {
  save(e) {
    console.log("clicked");
  }
};
```

Behavior:

```js
ctx[handlerName].call(ctx, event)
```

---

## **9.3 Scanner-Supported `x-model` Shape**

```html
<input x-model="name">
```

Requirements:

```js
const ctx = {
  name: signal("")
};
```

Behavior:

* state → view via `effect()`
* view → state via `input` and `change` listeners
* checkbox values become booleans
* radio checked state compares `String(el.value)` to signal value
* number inputs call `Number(value)`

---

## **9.4 Scanner Limitations**

The scanner does not apply:

```html
<div r-bind:text="title"></div>
<div r-show="visible"></div>
<div r-if="enabled"></div>
<input r-model="name">
<div r-for="items"></div>
<a r-link="/dashboard"></a>
<a r-prefetch="/dashboard"></a>
```

Use direct primitives or registry mounting for those.

---

# **10. Cleanup Behavior Snapshot**

## **10.1 Cleanup Storage**

The module tracks disposers through an internal helper.

Confirmed behavior:

```txt
Element node
  → prefer DomX cleanup bucket via $(el).cleanup(fn)

Non-Element node
  → use internal WeakMap bucket
```

---

## **10.2 Cleanup APIs by Pattern**

| Pattern                             | Cleanup Method                                                                          |
| ----------------------------------- | --------------------------------------------------------------------------------------- |
| `compile(root, ctx)`                | call returned `unbind()`                                                                |
| `applyDirectivesTree(root, ctx)`    | call returned `unbind()`                                                                |
| `applyDirectiveAttr(el, desc, ctx)` | call returned unmount function, and use `disposeNode(el)` for tracked effects/listeners |
| `ron(el, ...)`                      | call returned `off()`                                                                   |
| `rlist(...)`                        | call returned `dispose()`                                                               |
| `rbind(el, ...)`                    | `disposeNode(el)`                                                                       |
| `rshow(el, ...)`                    | `disposeNode(el)`                                                                       |
| `rmodel(el, ...)`                   | `disposeNode(el)`                                                                       |
| manual DOM removal                  | `disposeNode(root)` before/after removal                                                |

---

## **10.3 Conservative Teardown Order**

```js
unbind?.();
list?.dispose?.();
off?.();
disposeNode(root);
root.remove();
```

You do not always need every step, but this order is safe for complex regions.

---

# **11. State Shape Snapshots**

This section shows the runtime shapes that matter when integrating with the module.

---

## **11.1 Scheduler Policy Shape**

```js
{
  mode: "microtask",
  budgetMs: 7
}
```

Valid `mode` values:

```txt
microtask
raf
idle
```

---

## **11.2 AttrDescriptor Shape**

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

## **11.3 Directive Lifecycle Metadata Shape**

```js
{
  el: HTMLButtonElement,
  name: "on",
  arg: "click",
  mods: ["prevent"],
  mod: {
    prevent: true
  },
  expr: "save",
  value: Function
}
```

---

## **11.4 `htmlUnsafe()` Marker Shape**

```js
{
  __htmlUnsafe: true,
  html: "<strong>Trusted</strong>"
}
```

`rbind()` checks:

```js
v && v.__htmlUnsafe === true
```

---

## **11.5 `rlist()` Controller Shape**

```js
{
  start: Comment,
  end: Comment,
  dispose: Function
}
```

---

## **11.6 `rif()` Controller Shape**

```js
{
  anchors: {
    start: Comment,
    end: Comment
  },

  attachNested(compileFn, ctx) {
    // compiles once
  }
}
```

---

## **11.7 Minimal Router Shape for `rlink()`**

```js
{
  navigate(path, opts) {
    // opts.replace is boolean
  }
}
```

Example:

```js
const router = {
  navigate(path, opts = {}) {
    history[opts.replace ? "replaceState" : "pushState"]({}, "", path);
  }
};
```

---

## **11.8 Minimal Router Shape for `rprefetch()`**

```js
{
  prefetch(path) {
    return Promise.resolve();
  }
}
```

Important:

```js
router.prefetch(href).catch(noop)
```

So `prefetch()` should return a promise-like value.

---

# **12. Modifier Reference Appendix**

## **12.1 `rmodel()` / `r-model` Modifiers**

| Modifier         | Effect                                              |
| ---------------- | --------------------------------------------------- |
| `.trim`          | Trims string values before commit.                  |
| `.number`        | Converts to finite number when possible.            |
| `.lazy`          | Skips `input` commits; commits on `change`.         |
| `.debounce=<ms>` | Delays input commits by the specified milliseconds. |

Example:

```html
<input r-model.trim.debounce=200="query">
```

Equivalent direct call:

```js
rmodel(input, query, {
  trim: true,
  debounce: 200
});
```

---

## **12.2 `ron()` / `r-on` Modifiers**

| Modifier         | Effect                                  |
| ---------------- | --------------------------------------- |
| `.prevent`       | Calls `preventDefault()`.               |
| `.stop`          | Calls `stopPropagation()`.              |
| `.stopImmediate` | Calls `stopImmediatePropagation()`.     |
| `.self`          | Only fires when `event.target === el`.  |
| `.outside`       | Only fires when target is outside `el`. |
| `.once`          | Runs once and removes itself.           |
| `.capture`       | Uses direct capture listener.           |
| `.passive`       | Uses direct passive listener.           |
| `.window`        | Binds to `window`.                      |
| `.document`      | Binds to `document`.                    |
| `.enter`         | Requires Enter key.                     |
| `.esc`           | Requires Escape / Esc key.              |
| `.space`         | Requires Space key.                     |
| `.tab`           | Requires Tab key.                       |
| `.up`            | Requires ArrowUp.                       |
| `.down`          | Requires ArrowDown.                     |
| `.left`          | Requires ArrowLeft.                     |
| `.right`         | Requires ArrowRight.                    |

---

## **12.3 `r-link` Modifiers**

| Modifier   | Effect                                            |
| ---------- | ------------------------------------------------- |
| `.replace` | Calls `router.navigate(path, { replace: true })`. |

---

## **12.4 `r-prefetch` Modifiers**

The registered `prefetch` directive can infer policy from modifiers when no value is supplied.

| Modifier     | Policy        |
| ------------ | ------------- |
| `.immediate` | `"immediate"` |
| `.visible`   | `"visible"`   |
| no modifier  | `"hover"`     |

---

# **13. Production Review Checklist**

Use this before shipping pages that use `directives.js`.

## **13.1 Mounting**

* Confirm whether each binding uses scanner, registry, or direct primitive path.
* Do not assume `compile()` activates all `r-*` directives.
* Compile each island once.
* Store cleanup functions.

---

## **13.2 Reactivity**

* Use writable signals for `x-model` and `rmodel()`.
* Put computed logic in JavaScript, not attribute strings.
* Avoid excessive object recreation in hot `rbind()` updates.
* Use `debounce` or `lazy` for expensive form updates.

---

## **13.3 Events**

* Use delegated `ron()` for many low-frequency events.
* Use direct binding for `preventDefault()`, global events, and high-frequency events.
* Clean up window/document listeners.
* Avoid repeated scans that duplicate handlers.

---

## **13.4 Lists**

* Use stable unique keys.
* Keep `render()` fast and deterministic.
* Avoid index keys for reorderable lists.
* Use `raf` scheduler for large lists.
* Plan cleanup for item nodes that contain listeners/effects.

---

## **13.5 Security**

* Prefer `textContent` for user text.
* Use `htmlUnsafe()` only with trusted/sanitized HTML.
* Validate router paths in your router layer.
* Keep attribute names developer-controlled.
* Avoid custom directives that evaluate strings.

---

## **13.6 Compatibility**

* Run DOM-binding APIs only in the browser.
* Treat SSR as “render HTML first, enhance later.”
* Use direct binding in Shadow DOM when delegation is uncertain.
* Ensure `router.prefetch()` returns a promise.
* Use `IntersectionObserver` fallback for visible prefetch.

---

## **13.7 Cleanup**

* Call `unbind()` from `compile()` before recompile/removal.
* Call `disposeNode(root)` for manually removed subtrees.
* Call `off()` from `ron()` for direct/manual listeners.
* Call `list.dispose()` for `rlist()`.
* Avoid leaving global listeners alive after route/component unmount.

---

# **14. Final Minimal Reference Example**

This example combines the safest, most reliable patterns from the whole documentation.

```html
<section id="widget">
  <input id="name-input" placeholder="Name">
  <button id="save-button">Save</button>
  <p id="preview"></p>
  <a id="dashboard-link" href="/dashboard">Dashboard</a>
</section>
```

```js
import { signal, computed } from "./reactivity.js";
import {
  rmodel,
  rbind,
  ron,
  rlink,
  disposeNode,
  setDirectiveSchedulerPolicy
} from "./directives.js";

setDirectiveSchedulerPolicy({
  mode: "raf",
  budgetMs: 6
});

const name = signal("Ada");

const preview = computed(() => {
  return name() ? `Hello, ${name()}!` : "Enter a name.";
});

const router = {
  navigate(path, opts = {}) {
    history[opts.replace ? "replaceState" : "pushState"]({}, "", path);
  }
};

const root = document.getElementById("widget");

rmodel(document.getElementById("name-input"), name, {
  trim: true,
  debounce: 150
});

rbind(document.getElementById("preview"), "textContent", preview);

const offSave = ron(document.getElementById("save-button"), "click", () => {
  console.log("Saved:", name());
});

rlink(document.getElementById("dashboard-link"), router, "/dashboard");

function destroyWidget() {
  offSave();
  disposeNode(root);
  root.remove();
}
```

This pattern is:

* explicit
* scanner-independent
* safe for user text
* cleanup-aware
* router-compatible
* production-friendly

---

# **15. Documentation Completion Summary**

This module’s definitive behavior can be summarized in one sentence:

> `directives.js` is a lightweight, browser-first directive runtime that binds RawNode Reactive signals/effects to real DOM nodes through safe primitives, registry-driven hooks, lifecycle events, cooperative scheduling, and explicit cleanup.

The most important practical rules are:

* Use `compile()` only for `r-on:*` and `x-model`.
* Use direct primitives for the most predictable behavior.
* Use registry APIs when you need parsed directive attributes and modifiers.
* Do not put JavaScript expressions in directive attributes.
* Use `htmlUnsafe()` only for trusted HTML.
* Use stable keys in `rlist()`.
* Force direct event binding when `preventDefault()` matters.
* Always clean up before replacing/removing directive-owned DOM.

---

**End of `RawNode Reactive Directives` documentation.**
