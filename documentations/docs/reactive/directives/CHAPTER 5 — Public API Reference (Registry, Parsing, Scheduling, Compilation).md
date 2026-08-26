# **RawNode Reactive — resources/assets/js/reactive/libs/directives.js Documentation**

## **CHAPTER 5 — Public API Reference (Registry, Parsing, Scheduling, Compilation)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Chapter Purpose**

This chapter is the **canonical API reference** for the **foundation layer** of `directives.js`:

* The **scheduler policy** (how directives avoid blocking the main thread)
* The **cleanup model** (how effects/listeners are disposed safely)
* The **directive registry** (how directives are registered and discovered)
* The **attribute descriptor parser** (how `r-*` attributes are interpreted)
* The **mount/apply APIs** (`applyDirectiveAttr()`, `applyDirectivesTree()`, `compile()`)

> Note
> The *core directive implementations* (`rif`, `rshow`, `rmodel`, `rlist`, `ron`, `rbind`, etc.) are exported too, but their directive-by-directive behavior is documented in **Chapter 6** so this chapter can stay focused on the framework layer.

---

# **2. Export Surface Overview**

The module exports **two layers** of functionality:

1. **Framework layer** (registry + parsing + compilation helpers)
2. **Concrete directive primitives** (standalone directive functions and helpers)

### **2.1 Full export table**

| Export                        | Type       | Purpose                                                                                           | Stable?                                                |
| ----------------------------- | ---------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `disposeNode`                 | `function` | Dispose all tracked cleanup for an Element (via DomX) or non-Element node (via internal WeakMap). | ✅ Confirmed                                            |
| `setDirectiveSchedulerPolicy` | `function` | Configure cooperative scheduling policy (microtask / raf / idle + budget).                        | ✅ Confirmed                                            |
| `getDirectiveSchedulerPolicy` | `function` | Read current scheduler policy (cloned).                                                           | ✅ Confirmed                                            |
| `registerDirective`           | `function` | Register a directive factory in the internal registry.                                            | ✅ Confirmed                                            |
| `getDirective`                | `function` | Lookup a directive factory by name.                                                               | ✅ Confirmed                                            |
| `hasDirective`                | `function` | Check if a directive exists in the registry.                                                      | ✅ Confirmed                                            |
| `unregisterDirective`         | `function` | Remove a directive factory from the registry.                                                     | ✅ Confirmed                                            |
| `parseAttrDescriptor`         | `function` | Parse `r-*` attribute names into `{ name, arg, mods, mod, expr }`.                                | ✅ Confirmed                                            |
| `applyDirectiveAttr`          | `function` | Mount one directive attribute onto an element using the registry.                                 | ✅ Confirmed (with lifecycle gotchas)                   |
| `applyDirectivesTree`         | `function` | Tree-scanner that binds **only** `r-on:*` and `x-model`.                                          | ⚠️ Needs attention (limited scope + double-bind guard) |
| `compile`                     | `function` | Convenience wrapper over `applyDirectivesTree`.                                                   | 🧪 Transitional (router arg currently unused)          |
| `rif`                         | `function` | Standalone `r-if` primitive (anchors + reactive insert/remove).                                   | ✅ Confirmed                                            |
| `rshow`                       | `function` | Standalone `r-show` primitive (display toggling).                                                 | ✅ Confirmed                                            |
| `rmodel`                      | `function` | Standalone `r-model` primitive (two-way binding + modifiers).                                     | ✅ Confirmed                                            |
| `rlist`                       | `function` | Standalone `r-for`/list primitive (keyed + chunked reorder).                                      | ✅ Confirmed                                            |
| `ron`                         | `function` | Standalone `r-on` primitive (delegated by default + modifiers).                                   | ✅ Confirmed                                            |
| `htmlUnsafe`                  | `function` | Marks a value as “trusted HTML” for `r-bind:html`.                                                | ✅ Confirmed                                            |
| `rbind`                       | `function` | Standalone `r-bind` primitive (props/attrs/text/class/style/html).                                | ✅ Confirmed                                            |
| `rlink`                       | `function` | Router-aware link interception helper.                                                            | ✅ Confirmed                                            |
| `rprefetch`                   | `function` | Router-aware prefetch helper (hover/visible/immediate).                                           | ✅ Confirmed                                            |
| `rifLegacy`                   | `alias`    | Back-compat alias of `rif`.                                                                       | ✅ Confirmed                                            |
| `rshowLegacy`                 | `alias`    | Back-compat alias of `rshow`.                                                                     | ✅ Confirmed                                            |
| `rmodelLegacy`                | `alias`    | Back-compat alias of `rmodel`.                                                                    | ✅ Confirmed                                            |
| `rlistLegacy`                 | `alias`    | Back-compat alias of `rlist`.                                                                     | ✅ Confirmed                                            |

---

# **3. Scheduler Policy APIs**

Directives that can touch **lots of DOM** (notably list reconciliation) use a **cooperative scheduler** to avoid freezing the UI.

## **3.1 `setDirectiveSchedulerPolicy(p)`**

### **Signature**

```js
setDirectiveSchedulerPolicy(p)
```

### **Parameters**

* `p: object` (optional)
  Partial policy object merged into the current policy.

### **Policy options**

| Option     | Type                             |       Default | Meaning                                  | Notes                                                                   |
| ---------- | -------------------------------- | ------------: | ---------------------------------------- | ----------------------------------------------------------------------- |
| `mode`     | `"microtask" \| "raf" \| "idle"` | `"microtask"` | How to yield between slices.             | If `raf`/`idle` aren’t available, it silently falls back to microtasks. |
| `budgetMs` | `number`                         |           `7` | Time budget per slice for chunked loops. | No validation; keep it small (5–12ms is typical).                       |

### **Return value**

* `void`

### **Side effects**

* Updates internal scheduler behavior used by:

  * Chunked list reconciliation (`rlist`)
  * Some delayed behaviors (`rprefetch` immediate scheduling)

### **Errors**

* None intentionally thrown by this function (it just merges objects).

### **Runtime**

* SSR-safe (does not access DOM), but meaningful mainly in the browser.

### **Example: prioritize smooth frames**

```js
import { setDirectiveSchedulerPolicy } from "/resources/assets/js/reactive/libs/directives.js";

// Try to run chunk-yielding work on animation frames
setDirectiveSchedulerPolicy({ mode: "raf", budgetMs: 6 });
```

### **Example: prefer idle time when available**

```js
import { setDirectiveSchedulerPolicy } from "/resources/assets/js/reactive/libs/directives.js";

setDirectiveSchedulerPolicy({ mode: "idle", budgetMs: 10 });
```

---

## **3.2 `getDirectiveSchedulerPolicy()`**

### **Signature**

```js
getDirectiveSchedulerPolicy()
```

### **Return value**

* A **cloned** policy object, e.g.:

```js
{ mode: "microtask", budgetMs: 7 }
```

### **Side effects**

* None.

### **Example**

```js
import { getDirectiveSchedulerPolicy } from "/resources/assets/js/reactive/libs/directives.js";

console.log(getDirectiveSchedulerPolicy());
```

---

# **4. Cleanup & Teardown API**

Directive binding creates:

* reactive `effect()` subscriptions
* DOM listeners
* observers / timers (depending on directive)

This module centralizes cleanup through **tracked disposers** and a single public API:

## **4.1 `disposeNode(target)`**

### **Signature**

```js
disposeNode(target)
```

### **Parameters**

* `target: Node`

  * If it’s an **Element** (`nodeType === 1`), disposal uses **DomX cleanup buckets**.
  * If it’s a **non-Element node** (Text/Comment/Fragment), disposal uses an internal `WeakMap`.

### **Return value**

* `void`

### **What it does**

* **If `target` is an Element:** calls `$(target).dispose()` (DomX deep-dispose), which runs cleanup for:

  * the element itself
  * **all descendant elements**
* Then, regardless of node type, it runs any cleanup functions stored in the internal disposer bucket for that node (used mainly for Comment/Text nodes).

> Warning
> **Removing a node from the DOM does not automatically run directive cleanups** unless you are removing via DomX operations *or* DomX auto-dispose is enabled.
> If you remove nodes manually (`el.remove()` / `parent.removeChild(el)`), call **`disposeNode(el)`** (or enable DomX auto-dispose) to avoid leaks.

### **Runtime**

* Browser-only for Element disposal (needs DomX/DOM), but calling it with non-Element nodes is still meaningful when DOM exists.

### **Example: manual teardown when removing a subtree**

```js
import { disposeNode } from "/resources/assets/js/reactive/libs/directives.js";

const card = document.getElementById("card");

// If you remove it manually…
card.remove();

// …make sure to dispose tracked effects/listeners.
disposeNode(card);
```

### **Example: disposing a non-Element anchor**

Some primitives store cleanup on **Comment anchors** (non-Element nodes). If you created anchors manually, dispose them explicitly:

```js
import { rif, disposeNode } from "/resources/assets/js/reactive/libs/directives.js";
import { signal } from "/resources/assets/js/reactive/libs/reactivity.js";

const enabled = signal(true);
const el = document.getElementById("panel");

// rif() replaces the element with comment anchors and conditionally inserts it
const ctl = rif(el, enabled);

// Later (if you fully abandon this conditional region):
disposeNode(ctl.anchors.start);
disposeNode(ctl.anchors.end);
disposeNode(el); // safe: cleans element-level cleanups too
```

---

# **5. Directive Registry APIs**

The registry allows `directives.js` to behave like a real directive framework:

* register directives by name
* instantiate directive hooks for each bound element
* optionally run reactive updates

## **5.1 Registry model (mental definition)**

A directive is registered as:

* **name** → **factory(ctx)**
* factory returns **hooks**:

  * `mount(el, value, args)` (optional)
  * `update(el, value, args)` (optional)
  * `unmount(el)` (optional)

### **Directive hook types**

```ts
type DirectiveHooks = {
  mount?: (el: HTMLElement, value: any, args: object) => void | (() => void);
  update?: (el: HTMLElement, value: any, args: object) => void;
  unmount?: (el: HTMLElement) => void;
};

type DirectiveFactory = (ctx: {
  effect: Function;
  signal: Function;
  batch: Function;
  schedule: (fn: Function, mode?: "microtask" | "raf" | "idle") => any;
  onCleanup: (fn: Function) => void; // element/node disposer registration
}) => DirectiveHooks;
```

> Note
> `ctx.onCleanup()` in directive factories is an **element disposer registration helper** (it tracks cleanup to the element).
> It is **not** the same as `onCleanup()` from the reactive engine inside `effect()` (even though the module imports `onCleanup` internally).

---

## **5.2 `registerDirective(name, factory)`**

### **Signature**

```js
registerDirective(name, factory)
```

### **Parameters**

* `name: string`
  Directive name without the `r-` prefix (example: `"show"`, `"bind"`, `"on"`).
* `factory: function`
  Must be a function.

### **Return value**

* `() => boolean` — an unregistrar function that removes the directive from the registry.

### **Throws**

* If `name` is falsy or `factory` is not a function:

  * `Error("[directives] registerDirective(name, factory) requires a function")`

### **Example: register a simple `r-focus`**

```js
import { registerDirective } from "/resources/assets/js/reactive/libs/directives.js";

const unregister = registerDirective("focus", (ctx) => ({
  mount(el, v) {
    // Treat value as a boolean-ish getter or literal
    const get = typeof v === "function" ? v : () => v;

    // self-contained cleanup: return disposer
    const stop = ctx.effect(() => {
      if (get()) el.focus();
    });

    return stop;
  }
}));

// Later:
// unregister();
```

---

## **5.3 `getDirective(name)` / `hasDirective(name)` / `unregisterDirective(name)`**

### **Signatures**

```js
getDirective(name)              // => DirectiveFactory | null
hasDirective(name)              // => boolean
unregisterDirective(name)       // => boolean
```

### **Behavior**

* `getDirective()` returns the registered factory or `null`.
* `hasDirective()` checks existence.
* `unregisterDirective()` deletes and returns:

  * `true` if a directive existed and was removed
  * `false` otherwise

### **Example**

```js
import { registerDirective, hasDirective, getDirective, unregisterDirective } from "/resources/assets/js/reactive/libs/directives.js";

registerDirective("demo", () => ({ mount(){} }));

console.log(hasDirective("demo"));     // true
console.log(!!getDirective("demo"));   // true

unregisterDirective("demo");
console.log(hasDirective("demo"));     // false
```

---

# **6. Attribute Descriptor Parsing**

Registry-driven directives rely on parsed attribute metadata.

## **6.1 Attribute grammar**

`parseAttrDescriptor()` parses this grammar:

```
r-<name>[:<arg>][.<mod>[=<value>]...]="<expr>"
```

Examples:

* `r-show="visible"`
* `r-bind:text="title"`
* `r-on:click.prevent="save"`
* `r-model.lazy.debounce=250="form.email"`

## **6.2 `parseAttrDescriptor(attrName, attrValue)`**

### **Signature**

```js
parseAttrDescriptor(attrName, attrValue)
```

### **Parameters**

* `attrName: string` — the attribute name (like `"r-on:click.prevent"`)
* `attrValue: string` — the attribute value (raw string)

### **Return value**

* `AttrDescriptor | null`

### **AttrDescriptor shape**

| Field  | Type                  | Meaning                                      |
| ------ | --------------------- | -------------------------------------------- |
| `name` | `string`              | Directive name (without `r-`)                |
| `arg`  | `string \| null`      | Optional argument after `:`                  |
| `mods` | `string[]`            | Modifier names in order                      |
| `mod`  | `Record<string, any>` | Modifier dictionary (`true` or parsed value) |
| `expr` | `string`              | Raw right-hand side string (attribute value) |

### **Modifier parsing rules**

* `.foo` → `mod.foo = true`
* `.debounce=250` → `mod.debounce = 250` (**numeric coercion if exact numeric string**)
* `.mode=fast` → `mod.mode = "fast"`

### **Example: parse a complex event directive**

```js
import { parseAttrDescriptor } from "/resources/assets/js/reactive/libs/directives.js";

const d = parseAttrDescriptor("r-on:keydown.enter.prevent", "submit");

console.log(d);
/*
{
  name: "on",
  arg: "keydown",
  mods: ["enter", "prevent"],
  mod: { enter: true, prevent: true },
  expr: "submit"
}
*/
```

### **Example: parse a modifier with value**

```js
import { parseAttrDescriptor } from "/resources/assets/js/reactive/libs/directives.js";

const d = parseAttrDescriptor("r-model.debounce=200.trim", "email");

console.log(d.mod.debounce); // 200 (number)
console.log(d.mod.trim);     // true
```

> Warning
> `parseAttrDescriptor()` does **not** evaluate expressions. It only parses the attribute shape and stores `expr` as a raw string.

---

# **7. Mounting a Single Directive Attribute**

This is the core “registry runtime” function.

## **7.1 `applyDirectiveAttr(el, descriptor, ctx, extraArgs = {})`**

### **Signature**

```js
applyDirectiveAttr(el, descriptor, ctx, extraArgs = {})
```

### **Parameters**

| Param        | Type             | Required | Meaning                                            |
| ------------ | ---------------- | :------: | -------------------------------------------------- |
| `el`         | `HTMLElement`    |     ✅    | Target element to mount on                         |
| `descriptor` | `AttrDescriptor` |     ✅    | Output of `parseAttrDescriptor()`                  |
| `ctx`        | `object`         |     ✅    | Lookup context for resolving `descriptor.expr`     |
| `extraArgs`  | `object`         |     ❌    | Additional args merged into the hook `args` object |

### **Return value**

* `() => void` — an “unmount trigger” function.

> Warning
> In this implementation, the returned function primarily performs **unmount lifecycle callbacks** (`cleanup` returned from `mount`, plus `hooks.unmount`).
> Any effects/listeners tracked via internal disposer buckets are cleaned up when you call **`disposeNode(el)`** (or when DomX auto-dispose runs), not necessarily when you call the returned unmount function.

### **Value resolution rules (`descriptor.expr`)**

`descriptor.expr` is treated as a **lookup key**, not a JS expression:

1. If `ctx[expr]` exists, it becomes the directive value.
2. Dotted paths are supported: `user.profile.name`
3. If lookup returns `undefined`, the raw string is coerced:

   * `"true"` → `true`
   * `"false"` → `false`
   * `"null"` → `null`
   * `"undefined"` → `undefined`
   * numeric strings → `Number(expr)`
   * otherwise: the string itself

### **Lifecycle events**

`applyDirectiveAttr()` emits DomX events (if DomX `emit()` is available):

| Event                                               | Meaning                                         |
| --------------------------------------------------- | ----------------------------------------------- |
| `directive:mount:start` / `directive:mount:end`     | Wraps `hooks.mount()`                           |
| `directive:update:start` / `directive:update:end`   | Wraps `hooks.update()` inside a reactive effect |
| `directive:unmount:start` / `directive:unmount:end` | Wraps cleanup + `hooks.unmount()`               |
| `directive:error`                                   | Emitted when mount/update/effect throws         |

> Tip
> If you’re building devtools/plugins, listen via DomX: `on("directive:mount:start", fn)` (DomX event bus).

### **Example: mount built-in `r-bind:text="count"`**

```html
<div id="app">
  <span id="out" r-bind:text="count"></span>
</div>

<script type="module">
  import { signal } from "/resources/assets/js/reactive/libs/reactivity.js";
  import { parseAttrDescriptor, applyDirectiveAttr, disposeNode } from "/resources/assets/js/reactive/libs/directives.js";

  const count = signal(0);
  const ctx = { count };

  const out = document.getElementById("out");
  const desc = parseAttrDescriptor("r-bind:text", "count");

  applyDirectiveAttr(out, desc, ctx);

  // Drive updates
  setInterval(() => count.set(v => v + 1), 1000);

  // If you later remove #app manually, dispose it:
  // disposeNode(document.getElementById("app"));
</script>
```

### **Example: mount built-in `r-link` with router injection**

Built-in `r-link` expects `router` via `extraArgs`.

```html
<a id="link" href="/settings" r-link.replace="/settings">Settings</a>

<script type="module">
  import { parseAttrDescriptor, applyDirectiveAttr } from "/resources/assets/js/reactive/libs/directives.js";

  // Minimal router stub (matches what this module calls)
  const router = {
    navigate(href, { replace } = {}) {
      console.log("navigate:", href, { replace });
      history[replace ? "replaceState" : "pushState"]({}, "", href);
    }
  };

  const a = document.getElementById("link");

  // Note: expr is treated as ctx lookup; here we want a literal string.
  // If ctx doesn't have "/settings", it will remain a string constant.
  const desc = parseAttrDescriptor("r-link.replace", "/settings");

  applyDirectiveAttr(a, desc, {}, { router });
</script>
```

---

# **8. Tree Scanning & Compilation**

This module currently contains a pragmatic DOM scanner that focuses on a minimal subset of directives.

## **8.1 `applyDirectivesTree(root, ctx)`**

### **Signature**

```js
applyDirectivesTree(root, ctx)
```

### **What it binds (✅ confirmed)**

This scanner binds **only**:

* `r-on:*="methodName"`
  Adds a direct event listener to the element.
* `x-model="signalName"`
  Two-way binds a signal-like function in `ctx`.

It does **not** scan for:

* `r-show`, `r-if`, `r-for`, `r-bind`, `r-model`, etc.

Those are registry-driven and require a different compilation path (see `applyDirectiveAttr()`), or direct use of the primitives.

### **Return value**

* `unbind(): void` — removes all listeners and stops all effects created by this call.

### **How `r-on:*` works here**

* Attribute value is treated as **a method name**: `ctx[handlerName]`
* Listener calls: `handler.call(ctx, event)` (context is `ctx`, not the element)

### **How `x-model` works here**

* Attribute value is treated as **a signal name**: `ctx[prop]`
* The signal must be callable (`typeof sig === "function"`)
* View → state updates only if `sig.set` exists
* Uses `effect()` to keep input value in sync

### **Known limitation (⚠️ confirmed)**

A double-binding guard is checked (`el._rnr_bound`) but the code does **not** set it, so **repeated scans can bind duplicate listeners/effects** unless you call the returned `unbind()`.

> Best practice
> Treat `applyDirectivesTree()` as an operation that must be paired with its returned cleanup function:
>
> * call it once per mounted region
> * call the returned cleanup before re-applying or before removing the region

### **Example: `r-on:click="increment"`**

```html
<div id="app">
  <button r-on:click="increment">+</button>
</div>

<script type="module">
  import { applyDirectivesTree } from "/resources/assets/js/reactive/libs/directives.js";

  const ctx = {
    increment(e) {
      console.log("clicked", e.type);
    }
  };

  const unbind = applyDirectivesTree(document.getElementById("app"), ctx);

  // Later:
  // unbind();
</script>
```

### **Example: `x-model` with a RawNode signal**

```html
<div id="app">
  <input type="text" x-model="name" />
  <p id="out"></p>
</div>

<script type="module">
  import { signal, effect } from "/resources/assets/js/reactive/libs/reactivity.js";
  import { applyDirectivesTree } from "/resources/assets/js/reactive/libs/directives.js";

  const name = signal("Ada");

  const ctx = { name };

  const root = document.getElementById("app");
  const unbind = applyDirectivesTree(root, ctx);

  // Render output just to prove it's reactive
  effect(() => {
    document.getElementById("out").textContent = "Hello " + name();
  });

  // Later:
  // unbind();
</script>
```

---

## **8.2 `compile(root, ctx = {}, router = null)`**

### **Signature**

```js
compile(root, ctx = {}, router = null)
```

### **Current behavior (✅ confirmed)**

* Calls `applyDirectivesTree(root, ctx, { router })`
* Returns whatever `applyDirectivesTree()` returns (an `unbind()` function)

### **Important note (⚠️ confirmed)**

`applyDirectivesTree()` only accepts `(root, ctx)` in this file, so the `{ router }` argument is currently **ignored**.

That means:

* Passing `router` to `compile()` does **not** automatically enable `r-link` / `r-prefetch`
* Registry-driven directives still require `applyDirectiveAttr()` with `extraArgs: { router }`, or direct calls to `rlink()` / `rprefetch()`

### **Example**

```js
import { compile } from "/resources/assets/js/reactive/libs/directives.js";

const unbind = compile(document.getElementById("app"), {
  save() { console.log("save"); }
});

// Later:
unbind();
```

---

# **9. Chapter 5 Summary**

You now have the complete reference for the **framework layer** of `directives.js`:

* Scheduler policy configuration (`setDirectiveSchedulerPolicy`, `getDirectiveSchedulerPolicy`)
* Cleanup model and the one true teardown API (`disposeNode`)
* Directive registry (`registerDirective`, `getDirective`, `hasDirective`, `unregisterDirective`)
* Attribute parsing (`parseAttrDescriptor`)
* Mounting one directive via the registry (`applyDirectiveAttr`)
* Minimal tree compilation (`applyDirectivesTree`, `compile`) and its current limitations

**Next up (Chapter 6):** the exported **directive primitives themselves** (`rif`, `rshow`, `rmodel`, `rlist`, `ron`, `rbind`, `htmlUnsafe`, `rlink`, `rprefetch`) with full option tables, modifier semantics, and real-world patterns.

---

Reply: **“Begin Chapter 6”** to continue.
