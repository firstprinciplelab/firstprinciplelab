# **RawNode Reactive — resources/assets/js/reactive/component/plugins.js Documentation**

## **CHAPTER 11 — Compatibility**

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter describes what environments **`plugins.js`** can run in, what language/runtime features it expects, and how its **capability-gated bridges** (DOM, router, SSR) affect compatibility.

---

# **11.1 Supported Runtime Environments**

## **11.1.1 Modern browsers (recommended)**

`plugins.js` is authored as an **ES Module** (it uses `import ... from ...` and `export ...`). In a browser, it must be loaded in an environment that supports ES modules (or be bundled/transpiled). 

### Global attach is available (but still requires module parsing)

Even when loaded as an ES module, the file also performs a **global attach** so you can access the API via:

* `globalThis.RawNodeReactive.ComponentPlugins` (or `window.RawNodeReactive.ComponentPlugins`)

It does this using a non-enumerable `Object.defineProperty` assignment. 

## **11.1.2 AMD loaders (only if you have an AMD-built artifact)**

There is an AMD branch:

```js
if (typeof define === "function" && define.amd) {
  define(() => api);
}
```

…but note: **the source file is still ESM**, so “drop-in RequireJS” won’t work unless you have a build output that converts ESM imports into AMD-compatible format.  

## **11.1.3 Node / SSR**

At the top level, `plugins.js` itself is generally “environment-tolerant” (it uses `globalThis`/`window` detection for scheduling helpers), but **transitive imports** can impose stricter constraints (notably router + DOM tooling).  

Practical guidance:

* **If you want SSR-only behavior**, register plugins with the **`"ssr"` capability** and avoid touching `ctx.dom` / `ctx.router` in Node. 
* If your SSR build cannot parse/execute modern syntax used by router/DOM tooling, **bundle/transpile** `plugins.js` (and its dependencies) for your server target.

---

# **11.2 JavaScript Language Baseline**

Because `plugins.js` imports several internal modules, your runtime must be able to **parse** (and sometimes run) the syntax they use.

## **11.2.1 Must support ES Modules**

`plugins.js` is an ES module (imports/exports). 

## **11.2.2 Must support “modern” syntax (ES2020-ish)**

Two notable syntax requirements come from *imported modules*:

* **Optional chaining** appears in `compile-all.js` (e.g. `root.querySelector?.getAttribute(...)`). If your JS engine can’t parse optional chaining, it will fail *on import*, even if you never call `compileAll()`. 
* **Dynamic `import()`** appears in the router implementation (used by `createRouter()` in certain server-SPA modes). Again: failure to parse dynamic `import()` can break module loading. 

## **11.2.3 Built-ins you should expect**

Across `plugins.js` (and typical plugin usage), assume availability of:

* `Map`, `Set`, `WeakMap` (used internally for registries/cleanup tracking). 
* `Promise` (used as the microtask fallback scheduler). 
* `Object.freeze`, `Object.defineProperty` (used for stable APIs + global attach).  

If you must support older engines, ship a **transpiled + polyfilled** build.

---

# **11.3 Scheduler Compatibility and Feature Detection**

`plugins.js` includes lightweight shims so the scheduler can run across environments with different timing APIs. 

## **11.3.1 Microtask scheduling**

* Prefer `queueMicrotask`
* Fallback to `Promise.resolve().then(fn)` (with a `.catch()` to avoid unhandled rejection noise) 

## **11.3.2 Frame scheduling**

* Prefer `requestAnimationFrame`
* Fallback to `setTimeout(fn, 0)` 

## **11.3.3 Idle scheduling**

* Prefer `requestIdleCallback`
* If not available, the implementation simply falls back to non-idle approaches (so “idle” becomes “best effort”). 

## **11.3.4 Timing source**

* Prefer `performance.now()`
* Fallback to `Date.now()` 

### Compatibility implication

If you deploy into environments where `requestIdleCallback` doesn’t exist, **don’t rely on “idle” mode being truly idle**—it will behave more like microtask/frame scheduling depending on the internal strategy.

---

# **11.4 DOM Capability Compatibility**

## **11.4.1 DOM APIs are opt-in via capabilities**

Plugins only receive `ctx.dom` if they declare capability `"dom"`:

```js
capabilities: ["dom"]
```

Otherwise, `ctx.dom` is `undefined`.  

This is the primary compatibility lever for SSR environments: **don’t declare `"dom"` in plugins that must run on the server**.

## **11.4.2 `ctx.dom.rebind()` requires real DOM nodes**

The DOM bridge’s `rebind(root, ctx)` flows into:

* `compileAll(root, ctx)`
* `applyDirectivesTree(root, ctx)`

So it expects `root` to be a DOM node that behaves like an `Element`/`DocumentFragment`. 

`compileAll` explicitly checks for node types **1 (Element)** and **11 (DocumentFragment)** before doing work. 

## **11.4.3 Modern DOM features used by the compiler**

`compileAll` uses `querySelectorAll("*")` and also uses optional chaining (`root.querySelector?.getAttribute(...)`). 

That means:

* Your environment must support DOM query APIs **if you call `rebind()`**
* Your JS engine must support **optional chaining** just to load the module (see 11.2.2)

## **11.4.4 Binder registration: disposer return value is not guaranteed**

`ctx.dom.registerBinder()` delegates to `registerBinder()` from `directives-on-bind.js`. 

However, the current `directives-on-bind.js` implementation simply pushes into an internal registry and **does not return an unregistration disposer**. 

**Compatibility guidance for plugin authors:**

* Treat the return value of `ctx.dom.registerBinder(...)` as **optional**.
* Your cleanup logic should handle `undefined` safely (the included example does this with `unBind && unBind()`). 

---

# **11.5 Router Capability Compatibility**

## **11.5.1 Router APIs are opt-in via `"router"`**

Plugins only receive `ctx.router` if they declare capability `"router"`. 

When present, it provides:

* `navigate(href, opts)` (wrapped in `try/catch`)
* `preload(href)` (wrapped in `try/catch`)
* `createRouter` (direct reference) 

## **11.5.2 Router is browser-first**

The router entry file is marked browser-oriented (`/* eslint-env browser */`). 

And `createRouter()` uses browser globals such as:

* `window.location.origin`
* `document.documentElement.dataset` 

It also contains a dynamic import path for DOM tooling in server-SPA scenarios. 

### Compatibility implication

* In **SSR/Node**, you should consider `"router"` capability **browser-only** unless you provide a DOM/window/history shim and explicitly support that mode.
* The `navigate`/`preload` wrappers help prevent crashes if something goes wrong, but they do **not** magically make router features work without browser APIs. 

---

# **11.6 SSR and Hydration Compatibility**

`plugins.js` recognizes SSR/hydration-related hook names as part of its known hook set:

* `onSSRRender`
* `onHydrateStart`
* `onHydrateEnd` 

And it provides an `ssr` capability surface as an empty object when `"ssr"` is declared (intentionally minimal). 

## **11.6.1 What this means in practice**

* The plugin runtime is “SSR-aware” in the sense that it **supports these hooks** and can pass a context object. 
* But your SSR renderer/hydrator must actually **call those hooks** (e.g., via the internal dispatcher). The example `SSRHeadPlugin` even notes that an SSR renderer can call `_callPlugins('onSSRRender', ...)`. 

## **11.6.2 SSR-safe plugin authoring pattern**

For broad compatibility:

* Put **DOM work** behind `"dom"` capability and/or run it only during hydration hooks.
* Keep **SSR collection** logic pure (string parsing, head tag collection, route manifest usage, etc.).
* Use `"ssr"` capability to signal intent and to avoid accidentally depending on browser-only bridges.  

---

# **11.7 Multi-Bundle and WordPress-Style Integration Concerns**

In CMS environments (WordPress-like) it’s common to accidentally ship multiple copies of a module.

## **11.7.1 Global attach can be overwritten**

The global attach writes:

* `g.RawNodeReactive = g.RawNodeReactive || {}`
* `Object.defineProperty(root, "ComponentPlugins", { value: api, configurable: true })` 

Because it’s **configurable**, later bundles can redefine it.

## **11.7.2 Duplicate registries are separate**

If you have two different copies of `plugins.js` loaded, they each have their own internal `REG`, `SCOPES`, and diagnostics buffers. 

**Best practice:** Ensure a single shared copy, or you will observe confusing behavior like “registered plugins not firing” depending on which copy your component runtime is calling.

## **11.7.3 Name collisions are possible**

Registering uses `plugin.name` as the key and explicitly allows overwrite (“Register or overwrite a plugin (idempotent)”). 

**Best practice:** Namespace plugin names (e.g., `"dom.hotkey"`, `"ssr.head"`) to avoid collisions across teams/bundles. 

---

# **11.8 Compatibility Checklist**

Use this as a quick pre-flight list:

* ✅ ES modules supported (or you bundle/transpile). 
* ✅ Optional chaining supported (or transpiled), due to `compile-all.js`. 
* ✅ Dynamic import supported (or transpiled), due to router internals. 
* ✅ If using `ctx.dom`, you have a real DOM (Element/DocumentFragment) and query APIs.  
* ✅ If using `ctx.router`, you are in a browser-like environment (window/document/history).  
* ✅ In SSR, avoid `"dom"`/`"router"` capabilities unless you *know* you have shims, and rely on `"ssr"` + SSR hooks.  

---

Reply: **“Begin Chapter 12”** to continue.
