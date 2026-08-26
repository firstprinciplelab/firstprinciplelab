# **RawNode Reactive — directives.js Documentation**

## **CHAPTER 3 — Directive Mounting Pipeline, Lifecycle, and Cleanup**

`directives.js` is built around a simple idea:

> A directive is just a **function** you mount on an element that may optionally return a **cleanup** function.

Everything else in the file exists to make that mounting predictable, debuggable, and safe to unmount. 

---

# **1. The Core Directive Contract**

A directive is registered under a short name (like `"on"`, `"bind"`, `"if"`), and mounted from an `r-*` attribute descriptor. 

### **1.1 `registerDirective(name, mountFn)`**

```js
registerDirective("on", (el, desc, ctx, extra) => {
  // setup...
  return () => {
    // cleanup...
  };
});
```

* **`el`**: the DOM element
* **`desc`**: parsed directive descriptor (dir / arg / mods / expr)
* **`ctx`**: expression scope (usually your template context object)
* **`extra`**: optional extra runtime data (e.g. `{ router }`)
* **return value**: optional cleanup function; if returned, it is stored and run later via `disposeNode()` 

### **1.2 The descriptor shape**

Descriptors come from `parseAttrDescriptor(attrName, rawExpr)`.

Example attribute:

```html
<button r-on:click.prevent.stop="save">
```

Descriptor shape:

```js
{
  raw: "r-on:click.prevent.stop",
  dir: "on",
  arg: "click",
  mods: ["prevent", "stop"],
  expr: "save"
}
```

This parsing is driven by:

* a single regex for `r-<dir>[:<arg>].<mod>.<mod>...`
* a mod parser that splits on `"."` and trims 

> **Tip:** `desc.expr` is normally the raw attribute value (a string like `"save"`), but some compatibility helpers also allow passing a function directly as `expr`. 

---

# **2. The Mounting Pipeline**

There are two “entry points” into mounting, but they share the same core lifecycle:

1. Identify a directive attribute
2. Parse it into a descriptor
3. Look up the directive handler in the registry
4. Run it, store cleanup
5. Emit lifecycle events for tooling

### **2.1 The “single attribute” mount: `applyDirectiveAttr()`**

This is the most direct mount API:

```js
applyDirectiveAttr(el, desc, ctx, extra);
```

Internally it:

* looks up the directive mount function from `DIRECTIVES` by `desc.dir`
* emits debug lifecycle events:

  * `"directive:mount:start"`
  * `"directive:mount:end"`
* stores cleanup functions (if returned) using `trackDispose(el, cleanup)` 

### **2.2 Lifecycle event emission: `dxEmit()`**

`dxEmit(type, detail)` tries **two buses**:

1. `globalThis.RawNodeReactiveBus?.emit?.(type, detail)`
2. fallback: `$.emit?.(type, detail)` (DomX plugin bus)

So directive mounting becomes observable without hard-coupling directives to a single event system.

> **Tip:** If you’re building devtools, logging, or debugging overlays, listening to `"directive:mount:start"` / `"directive:mount:end"` is the cleanest hook point. 

### **2.3 The lifecycle diagram**

```
[r-* attribute on element]
          |
          v
parseAttrDescriptor(attrName, attrValue)
          |
          v
DIRECTIVES.get(desc.dir)
          |
          v
mountFn(el, desc, ctx, extra)
          |
   returns cleanup?
          |
          v
trackDispose(el, cleanup)  ---> disposeNode(el) runs all cleanups later
```

All cleanup storage is per-node (WeakMap keyed by Node), which keeps unmount predictable and avoids global bookkeeping. 

---

# **3. Two Compilation Paths**

This file intentionally keeps **two compilation styles**:

* **Registry compiler (modern):** mounts *any* `r-*` directive registered in `DIRECTIVES`
* **Tree-walker legacy compiler:** only supports a minimal older subset (`r-on:*` and `x-model`) 

### **3.1 `compileRegistry(root, ctx, router)`**

`compileRegistry()` is the “new” approach:

* walks elements
* checks attributes beginning with `r-`
* parses them using `parseAttrDescriptor()`
* mounts them using `applyDirectiveAttr()` 

This is what enables the built-in core directives like:

* `r-on:*`
* `r-bind:*`
* `r-show`
* `r-if`
* `r-model`
* `r-list` 

> **Important:** In this file, the *built-in directive implementations* are registered in the registry (`registerDirective(...)`). If you want those behaviors, your compiler path must reach `applyDirectiveAttr()` / `compileRegistry()`. 

### **3.2 `compile(root, ctx, router)` (legacy wrapper)**

The exported `compile()` function currently delegates to:

* `applyDirectivesTree(root, ctx, { router })` 

That means `compile()` is intentionally geared toward compatibility with older templates and behaviors, not the full registry-based directive set.

### **3.3 Legacy walker: `applyDirectivesTree()` → `applyDirectivesToElement()`**

The tree-walker path:

* uses `document.createTreeWalker(...)`
* visits each element node
* calls `applyDirectivesToElement(el, ctx, extraArgs)` 

And **legacy `applyDirectivesToElement()` only supports:**

* `r-on:*`

  * looks up a function in `ctx` by attribute value
  * binds it as an event handler
  * passes `extraArgs` to the handler as a third parameter
* `x-model="signalName"`

  * requires `ctx[signalName]` to be a signal-like function with `.set()`
  * binds input/change events
  * creates a reactive `effect()` to push signal → DOM
  * registers cleanup via `trackDispose()` 

It also marks:

```js
el._rnr_bound = "1";
```

so other compilers can detect already-processed nodes if needed. 

---

# **4. Cleanup, Disposal, and “Who Owns Unmount”**

The cleanup story is deliberately simple:

### **4.1 `trackDispose(node, fn)` and `disposeNode(node)`**

* `trackDispose()` stores cleanup callbacks per node in `CLEANUPS` (a `WeakMap`) 
* `disposeNode(node)` runs all stored cleanups and removes them from the map 

### **4.2 How cleanups get registered**

There are two ways a cleanup ends up attached:

1. **Registry directive returns a cleanup function**
   `applyDirectiveAttr()` stores it on the element automatically. 

2. **Legacy compiler registers cleanup directly**
   `applyDirectivesToElement()` calls `trackDispose()` for event listener teardown and effect stoppage. 

### **4.3 Example: a well-behaved custom directive**

```js
registerDirective("title", (el, desc, ctx) => {
  const getter = ctx?.[(desc.expr || "").trim()];
  if (typeof getter !== "function") return;

  const stop = effect(() => {
    el.setAttribute("title", String(getter() ?? ""));
  });

  return () => stop?.();
});
```

This directive:

* creates exactly one reactive effect
* returns a cleanup that stops the effect
* becomes fully disposable via `disposeNode(el)` or subtree disposal patterns you define at a higher layer 

> **Tip:** If your directive adds **event listeners**, always return a cleanup that removes them. That is the #1 way to prevent “ghost handlers” after DOM replacement. 

---

# **5. Scheduler Policy**

This module exposes a scheduler policy:

* `setDirectiveSchedulerPolicy({ mode, budgetMs })`
* `getDirectiveSchedulerPolicy()` 

The internal policy object defaults to:

```js
{ mode: "microtask", budgetMs: 7 }
```

and the internal helper `schedule(fn)` can schedule via:

* `requestAnimationFrame` when mode is `"raf"`
* `requestIdleCallback` when mode is `"idle"`
* `queueMicrotask` (default) 

Example:

```js
setDirectiveSchedulerPolicy({ mode: "raf", budgetMs: 10 });
```

> **Note:** In this file, the scheduling helper exists as infrastructure for cooperative work (especially list-ish workloads), but the built-in core directive bodies shown here mount synchronously. The policy is still valuable as a shared knob for directive-related work that may schedule chunks. 

---

## ✅ **CHAPTER 3 COMPLETE**

Reply: **“Begin Chapter 4”** to continue.
