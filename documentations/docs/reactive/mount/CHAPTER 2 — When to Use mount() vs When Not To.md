# **RawNode Reactive — `resources/assets/js/reactive/component/mount.js` Documentation**

## **CHAPTER 2 — When to Use `mount()` vs When Not To**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What This Chapter Helps You Decide**

This chapter is a practical “decision guide” for choosing whether to use **`mount()` from `mount.js`** in a given situation, and what to do instead when it’s the wrong tool.

Key fact: this module is **browser-first** (it directly uses DOM APIs like `document.querySelector`, `template.innerHTML`, `requestAnimationFrame`, etc.). 

---

# **2. Use `mount()` When You Need These Outcomes**

## **2.1 Mount a ComponentFactory into an existing DOM “root”**

Use `mount(Factory, elOrSelector, options)` when you have:

* A **ComponentFactory created by `component()`** (must expose `Factory.__rnr` and `Factory.__setup`) 
* A DOM root identified by:

  * a CSS selector string (resolved via `document.querySelector`), or
  * an `Element` node (`nodeType === 1`) 

✅ Confirmed behavior: **`mount()` preserves the root element** and updates/morphs content under it via the Live DOM adapter (the root stays, children change). 

---

## **2.2 You want a predictable, phased “compile + bind” directive pass**

After the DOM is inserted/updated, `mount()` runs a directive pass in **three phases** (with a cooperative yield between phases, depending on scheduler mode):

1. `compileAll(...)` (“advanced directives”)
2. `applyDirectivesTree(...)` (“core directives”)
3. `compileOnBind(...)` (“bind/on directives”) 

Use `mount()` when you explicitly want this standardized sequence.

---

## **2.3 You want a simple handle for lifecycle + prop patching**

`mount()` returns a handle with:

* `dispose()` → unmounts and disposes directive bindings
* `rerender()` → runs the full render pipeline again
* `setProps(patch)` → merges `patch` into `ctx.props` and re-renders
* `plugin(p)` / `on(name, fn)` → a local hook bus 

This is a good fit for:

* mounting “widgets” into static pages,
* progressively enhancing server-rendered pages,
* mounting “islands” of interactivity without bootstrapping a full SPA runtime.

---

## **2.4 You need cooperative scheduling control**

If you care about responsiveness while mounting many components, or while directive compilation could be heavy, `mount.js` provides a shared scheduler policy:

* Modes: `"microtask"` (default), `"raf"`, `"idle"`
* Slice budget: `sliceMs` (default `7`) 

You can set it via:

* `setMountScheduler({ mode, sliceMs })`, or
* `mount(..., { scheduler: { mode, sliceMs } })` 

✅ Confirmed: scheduler changes also attempt to align directive scheduling and binding scheduling to the same policy. 

---

# **3. Prefer Something Else When…**

## **3.1 You are not in a browser environment**

Do **not** call this module on the server:

* It assumes `document` exists (selector resolution, template parsing) 
* It can yield via `requestAnimationFrame` / `requestIdleCallback` depending on mode 

If you need server-side rendering, use a server renderer and then hydrate on the client (your project includes SSR-capable utilities elsewhere; `mount.js` itself is client-only). 

---

## **3.2 You want “hydrate to attach behavior” but also expect DOM reconciliation**

`mount()` has a `hydrate: true` mode, but the semantics are **“attach behavior to existing DOM”**, not “diff server DOM vs client render output.”

✅ Confirmed: when `options.hydrate === true`, `mount()` calls `adapter.hydrate(root, ctx, ...)` and **does not morph the root to the newly rendered `node`**. 

So if you need DOM mismatch correction (classic “hydrate + reconcile”), `hydrate: true` is not the right choice. Use the normal replace/morph path (default) or a higher-level hydration strategy in your app.

---

## **3.3 Your component `__setup()` returns untrusted HTML strings**

`mount()` converts string views into DOM via:

* `template.innerHTML = v`
* returns `template.content` 

That means **strings are treated as HTML**, not plain text.

Use `mount()` safely by:

* returning actual `Node`/`DocumentFragment`, or
* ensuring strings are trusted/sanitized before returning them.

(Full security guidance is covered later in this documentation set; this is the key decision point.)

---

## **3.4 You expect `onMount` to run exactly once**

In this module’s current behavior, the “mount lifecycle” fires after each successful render commit:

* After DOM update + directive pass, it calls legacy plugin hook `onMount`, then `ctx._fireMount()`, then optional `options.onMounted(ctx)`. 

Because `rerender()` and `setProps()` call the same `renderOnce()` pipeline, **mount callbacks can be triggered multiple times over the lifetime of a handle**, not only on the first mount. 

If you need “run once per handle” semantics, you must enforce that in your component code (e.g., guard with local state), or use a different lifecycle layer.

---

## **3.5 You rely on “morph/hydrate hook callbacks” unless your adapter supports them**

`mount()` *passes* hook callbacks like `on: { afterHydrate }` and `on: { beforeMorph, afterMorph }` into the Live DOM adapter calls. 

However, in the provided `liveDomAdapter.js`, the adapter exposes its own `on(name, fn)`/`emit(...)` system and does **not** read `opts.on` inside `hydrate()` or `morph()/replace()` in the shown implementation.  

Practical implication:

* ✅ Hooks emitted directly by `mount()` (e.g., `onBeforeHydrate`, `onDirectivePass`, `onBeforeUnmount`, `onUnmounted`) are reliable. 
* ⚠️ Hooks that depend on adapter calling `afterHydrate` / `beforeMorph` / `afterMorph` may **not fire** unless your adapter version explicitly supports `opts.on`.  

---

# **4. A Simple Decision Matrix**

| Your situation                                                                           |                       Use `mount()`? | Why                                                                                        |
| ---------------------------------------------------------------------------------------- | -----------------------------------: | ------------------------------------------------------------------------------------------ |
| “I have a `component()` factory and want it in `#app`.”                                  |                                ✅ Yes | This is the primary purpose: validates `Factory.__rnr`/`__setup`, mounts into a DOM root.  |
| “I need to attach directives to server-rendered HTML without rewriting it.”              |         ✅ Yes (with `hydrate: true`) | Hydrate path calls `adapter.hydrate(root, ctx, ...)` and then runs directive pass.         |
| “I need hydration that reconciles mismatches between SSR HTML and client render output.” |                         ❌ Usually no | `hydrate: true` doesn’t apply the rendered `node` to the DOM.                              |
| “My render output is user-provided HTML.”                                                | ❌ Avoid (or sanitize + return Nodes) | Strings are inserted via `template.innerHTML`.                                             |
| “I want a lightweight widget mount with prop updates.”                                   |                                ✅ Yes | `setProps()` merges into `ctx.props` and re-renders.                                       |
| “I’m running in Node (no DOM).”                                                          |                                 ❌ No | Browser-only assumptions (`document`, DOM scheduling).                                     |

---

# **5. Practical Examples (Decision-Driven)**

## **5.1 Standard client mount (replace/morph)**

```js
import { component } from "./createComponent.js";
import { mount } from "./mount.js";

const Hello = component("Hello", (props) => {
  const el = document.createElement("div");
  el.textContent = `Hello, ${props.name}!`;
  return el;
});

const h = mount(Hello, "#app", { props: { name: "RawNode" } });

// Later:
await h.setProps({ name: "Reactive" });
await h.dispose();
```

Why this is the “default good path”: it avoids HTML-string insertion risks by returning a DOM node, and uses `setProps()` for updates. 

---

## **5.2 Hydration mode (attach behavior to existing DOM)**

```js
import { component } from "./createComponent.js";
import { mount } from "./mount.js";

const Island = component("Island", (props) => {
  // In hydrate mode, this return value is computed, but the DOM is not replaced by it.
  // Your directives/effects should “wire up” the already-existing markup.
  return null;
});

mount(Island, "#island-root", {
  hydrate: true,
  props: { /* data used by directives/effects */ },
});
```

Key expectation: your server markup should already be correct; hydration here is primarily about binding directives/effects. 

---

## **5.3 Mounting many widgets without blocking UI**

```js
import { mount, setMountScheduler } from "./mount.js";

// Choose a cooperative mode for heavy pages
setMountScheduler({ mode: "idle", sliceMs: 10 });
```

This makes directive/binding work attempt to cooperate with the browser’s main thread budget. 

---

# **6. Chapter Summary**

* **Use `mount()`** for browser-side mounting of a `component()`-created factory into a DOM root, especially when you want the module’s standardized directive pipeline and a simple handle API.  
* **Avoid `mount()`** for server-only execution, and be cautious with **HTML string returns** (strings become DOM via `template.innerHTML`). 
* **Hydration (`hydrate: true`)** is best understood as “attach behavior to existing DOM,” not “reconcile SSR DOM with client render output.” 
* Some hook-style events are **adapter-dependent**; verify your Live DOM adapter’s hook support if you need morph/hydrate callbacks.  

---

Reply: **“Begin Chapter 3”** to continue.
