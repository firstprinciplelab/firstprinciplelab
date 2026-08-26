# **RawNode Reactive — `resources/assets/js/reactive/libs/directives-on-bind.js` Documentation**

## **CHAPTER 2 — When to Use It vs Not Use It**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What This Chapter Helps You Decide**

`directives-on-bind.js` is a **specialized binding engine** for two directive families:

* **`r-on`** (event binding)
* **`r-bind`** (DOM binding: text/props/attrs/class/style/dataset/aria)

This chapter is a **decision guide**: when this module is the right tool, when it’s the wrong tool, and the common architectural patterns that match it. 

---

# **2. When You SHOULD Use This Module**

Use `directives-on-bind.js` when you want **reactive DOM bindings** and **reactive event wiring** without committing to a heavyweight component layer.

## **2.1 You are using directive-style templates (`r-on`, `r-bind`)**

✅ **Confirmed**

If your DOM or SSR HTML includes attributes like:

* `r-on="..."` or `r-on:click="..."`
* `r-bind="..."` or `r-bind:value="..."`

…this module is the “binding runtime” that wires them into real listeners and DOM updates. 

> Note
> The module includes `compileOnBind(root, ctx)` specifically for scanning DOM attributes and binding them (legacy / back-compat). Modern systems may scan more directives elsewhere, but this file remains the canonical binder for **only** `r-on` and `r-bind`. 

---

## **2.2 You need event delegation that survives dynamic DOM**

✅ **Confirmed**

`ron()` defaults to **delegated events** (unless `spec.delegate === false`). This is ideal when:

* nodes are inserted/removed frequently
* lists are re-rendered
* your “real” click target is inside the element you bound
* you want a single top-level listener per event type + capture flag

Delegation avoids per-element listener bloat and makes UI more resilient to DOM churn. 

---

## **2.3 You want “framework-style” event modifiers**

✅ **Confirmed**

`ron()` supports a built-in modifier system (plus plugins), including:

* propagation control: `stop`, `prevent`
* targeting: `self`, `outside`
* keyboard and mouse filters: `key`, `code`, `button`
* modifier keys: `meta`, `alt`, `shift`, `ctrl`
* rate limiting: `throttleMs`, `debounceMs`

This is extremely useful for directive-driven UIs where you want declarative intent without hand-writing wrapper handlers everywhere. 

---

## **2.4 You want reactive enable/disable of listeners**

✅ **Confirmed**

`ron()` supports `spec.when`, which can be:

* a plain boolean-ish value
* a signal-like value (if `isSignal(...)` exists in your runtime)

That means you can bind an event once and **reactively turn it on/off** when state changes (without manually adding/removing listeners). 

---

## **2.5 You need safe, fine-grained DOM binding for common UI tasks**

✅ **Confirmed**

`rbind()` includes built-in behavior for:

* `textContent` (and shorthands `text`, empty key)
* `value` with cursor/selection preservation for active inputs
* `checked` / `disabled` with both property + attribute sync
* `class` with diffed add/remove behavior (string/array/Set/object support)
* `style` with object diffing and cssText support
* `dataset.*` keys
* `aria-*` keys
* `attr:name` explicit attribute binding
* `prop:name` explicit property binding
* fallback: property if exists, else attribute

This is a strong fit for “UI glue” code: forms, toggles, live text, stateful classes/styles, etc. 

---

## **2.6 You care about teardown and preventing leaks**

✅ **Confirmed**

This module tracks cleanups per element using a `WeakMap`-based disposer registry, and exposes:

* `disposeOnBind(el)` — run and clear all registered cleanups for that element.

That is a critical fit when your DOM gets replaced on navigation/hydration or when parts of the page are unmounted. 

> Tip
> Even though `WeakMap` helps avoid some leak classes, **listeners and effects still need explicit teardown** when elements become irrelevant. That’s why `disposeOnBind(el)` exists—call it during unmounts and after template swaps. 

---

# **3. When You Should NOT Use This Module**

This module is powerful, but it is **not** the right choice for every UI problem.

## **3.1 You don’t have a reactive runtime available**

⚠️ **Needs verification (environment integration)**

Internally, `ron()` and `rbind()` rely on **`rxEffect(...)`**, and `ron()` optionally detects signals via **`isSignal`**—neither is defined in this file.

* If your build/runtime does not provide `rxEffect`, bindings won’t function as intended.
* If `isSignal` is not present, signal-aware behavior may be partially disabled.

✅ What the code guarantees: it *calls* `rxEffect` and *checks* `(isSignal && isSignal(x))` when deciding how to read handler/when. 

> Warning
> If you attempt to use this module standalone without the expected reactive primitives in scope, you may end up with **no-op bindings** or runtime errors depending on how it’s bundled. Make sure the module is used within the RawNode Reactive environment (or that you provide compatible shims). 

---

## **3.2 You need full directive compilation**

✅ **Confirmed**

`compileOnBind(root, ctx)` is **legacy/back-compat** and only scans:

* `r-on`
* `r-on:*`
* `r-bind`
* `r-bind:*`

It does **not** claim to compile the full directive ecosystem. If you need “compile everything” behavior, use the modern compiler entrypoint in the system that owns directive scanning (not in this file). 

---

## **3.3 You need complex HTML templating or DOM morphing**

✅ **Confirmed by absence**

This module does **not** parse templates, create nodes from HTML, or morph DOM trees. It strictly:

* attaches event listeners
* updates properties/attributes/text/classes/styles/dataset/aria

If your workload is “render 1,000 rows from data” or “diff markup”, this binder is not the renderer. It’s the reactive glue used *after* DOM exists. 

---

## **3.4 You want a built-in auto-dispose when nodes leave the DOM**

✅ **Confirmed (no MutationObserver here)**

This file does not watch DOM removals. If nodes are removed externally, **you must still call `disposeOnBind(el)`** (directly or via a higher-level system) to stop effects and detach listeners. 

---

# **4. Quick “Should I Use It?” Decision Matrix**

| Scenario                                                                     | Use this module? | Why                                                                                            |
| ---------------------------------------------------------------------------- | ---------------: | ---------------------------------------------------------------------------------------------- |
| SSR HTML is hydrated on client and you need `r-on`/`r-bind` to start working |            ✅ Yes | It binds existing DOM nodes and supports a legacy scanner for those directives.                |
| Highly dynamic lists where elements are created/destroyed frequently         |            ✅ Yes | Delegated events by default + diffed class/style updates reduce churn costs.                   |
| You only need one click handler on one element once                          |         ⚠️ Maybe | `addEventListener` might be simpler; this module shines when bindings are reactive/templated.  |
| You need a full “directive compiler” across many directive types             |             ❌ No | This file intentionally focuses on `r-on` and `r-bind` only.                                   |
| You need safe text + class/style/attr/property binding with cleanup          |            ✅ Yes | That’s exactly the binding surface `rbind()` implements.                                       |
| You want custom event modifiers or custom bind targets                       |            ✅ Yes | It exposes extension points (`registerEventModifier`, `registerBinder`).                       |

---

# **5. Common “Good Fit” Scenarios**

## **5.1 Form inputs that must not fight the user**

✅ **Confirmed**

`rbind(el, "value", ...)` preserves selection when the input is focused and has selection APIs, preventing annoying cursor jumps during reactive updates. 

---

## **5.2 Buttons with conditional interactivity**

✅ **Confirmed**

Use `ron(el, "click", { handler, when })` to disable/enable without manually detaching.

---

## **5.3 “Click outside to close” overlays and dropdowns**

✅ **Confirmed**

The `outside` modifier binds at the delegation root and only triggers if the click target is outside the bound element. 

---

## **5.4 Performance-sensitive UI updates**

✅ **Confirmed**

This module batches DOM mutations through a non-blocking micro-queue that can be configured to `microtask`, `raf`, or (if available) `idle`. That is ideal when many bindings update in a short time. 

---

# **6. Common Anti-Patterns**

## **6.1 Treating `compileOnBind()` as the primary compiler**

✅ **Confirmed**

`compileOnBind()` is explicitly described as back-compat. If you build new systems, prefer your modern directive compiler and use this module as the binding backend. 

---

## **6.2 Binding unbounded global events without a cleanup plan**

✅ **Confirmed**

Even delegated events register targets, timers (debounce), and wrappers. If you never call `disposeOnBind(el)` during unmount/replacement, you risk:

* stale listeners being invoked
* stale reactive effects scheduling DOM writes

The module gives you the tools; your integration must use them. 

---

## **6.3 Overusing `outside` where delegation would be better**

✅ **Confirmed**

`outside` creates a root-level listener (not delegation-based per target set). That’s correct for “outside click”, but don’t use it as a general substitute for delegation. 

---

# **7. Summary**

In plain terms:

* Use this module when you want **directive-driven, reactive** event + DOM binding with **delegation**, **modifiers**, **non-blocking scheduling**, and **cleanup**.
* Avoid it when you need a full directive compiler, template rendering, or when you don’t have a reactive runtime providing `rxEffect`.

This file is the tight, reliable “binding engine” that turns `r-on` and `r-bind` into real behavior—without bundler assumptions and without heavy framework ceremony. 

---

Reply: **“Begin Chapter 3”** to continue.
