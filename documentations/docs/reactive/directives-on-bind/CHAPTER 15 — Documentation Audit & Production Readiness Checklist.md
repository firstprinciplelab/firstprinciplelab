# **RawNode Reactive — resources/assets/js/reactive/libs/directives-on-bind.js Documentation**

## **CHAPTER 15 — Documentation Audit & Production Readiness Checklist**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter is a **production-readiness audit** for `directives-on-bind.js`—a concise, operational checklist you can use to:

* verify you’re using `ron` / `rbind` safely and predictably
* avoid memory leaks in long-lived apps (SPA / SDSPA)
* validate performance expectations under load
* confirm what is **✅ confirmed by code** vs what depends on external integrations

Everything here is derived from the module’s actual behavior. 

---

# **2. Coverage Matrix**

This documentation set is structured to match the module’s real contracts and the required framework-style layout.

| Requirement               | Where it’s covered    | Notes                                                                 |
| ------------------------- | --------------------- | --------------------------------------------------------------------- |
| TOC                       | Chapter 1             | Project-style TOC (docs-site ready)                                   |
| Introduction & Summary    | Chapter 1             | What the module is + why it exists                                    |
| When to Use vs Not        | Chapter 2             | Includes anti-patterns                                                |
| Mental Model + ASCII flow | Chapter 3             | Delegation + non-blocking queue model                                 |
| Quick Start               | Chapter 4             | Minimal `ron` / `rbind` examples                                      |
| Full API Reference        | Chapter 5             | All exports covered                                                   |
| Options Tables            | Chapter 5 + Chapter 6 | Full `ron` spec fields + binding key behaviors                        |
| ≥8 Recipes                | Chapter 7             | Real-world patterns (SPA-ish patterns adapted to this module’s scope) |
| Performance               | Chapter 8             | Scheduling, diffing, delegation hot paths                             |
| Troubleshooting Matrix    | Chapter 9             | Symptom → Cause → Fix                                                 |
| Security & Safety Notes   | Chapter 10            | Safe sinks, dangerous binds, scanner risks                            |
| Compatibility             | Chapter 11            | Browser/SSR constraints                                               |
| FAQ (≥8)                  | Chapter 12            | Practical Q&A grounded in behavior                                    |
| Reference Appendix        | Chapter 13            | State shapes, glossary, modifier/binder reference                     |
| Optional TS typings       | Chapter 14            | `.d.ts` + external symbol stubs                                       |

All of those topics are anchored in the file’s actual exported surface and runtime mechanics. 

---

# **3. Production Readiness Checklist**

Use this section as a “go-live” preflight.

## **3.1 Correctness checklist**

### ✅ Event binding (`ron`) correctness

* [ ] You pass a real `Element` and a valid event `type`. (`ron(el, type, ...)`) 
* [ ] Your handler is a function at runtime (or a signal that yields a function). If the resolved handler is not a function, nothing attaches. 
* [ ] If you use `when`, you understand it is **reactive enable/disable**: falsy detaches / prevents attachment. 
* [ ] If you use delegation with `capture`, you set `capture:true` for non-bubbling-ish scenarios (e.g., focus/blur patterns). Delegation supports capture in the root listener. 

### ✅ Binding (`rbind`) correctness

* [ ] You use `"text"` / `"textContent"` when binding untrusted strings (safe sink). 
* [ ] You explicitly choose `attr:*` for attributes and `prop:*` for properties when it matters (e.g., `href` vs `value`). 
* [ ] You understand the fallback behavior: *property if it exists (`key in el`), else attribute*. 
* [ ] You use the built-in binders appropriately:

  * `class` supports string/array/Set/map and diffs updates
  * `style` supports null/string/object and diffs updates
  * `dataset.*` and `aria-*` are supported keys 

---

## **3.2 Lifecycle & teardown checklist (memory safety)**

This module’s cleanup model is **explicit**: it registers per-node disposers in a `WeakMap`, and you must run them when the node is no longer part of your live UI tree. 

* [ ] On unmount/removal/replacement, call:

  * `disposeOnBind(el)` for nodes you bound manually 
* [ ] If you used `compileOnBind(root, ctx)`, call the returned `unbind()` when the subtree is being removed or re-rendered. `compileOnBind` internally records `disposeOnBind(el)` calls for bound nodes. 
* [ ] If you delegate events (default), you still need disposal because delegated targets are tracked in per-type `Set<Element>` collections and removed by disposer functions. 
* [ ] If you used `debounceMs`, you rely on cleanup to clear pending timers on detach/dispose (timer cleanup is tracked). 

> Tip
> In a router/morphing environment, treat `disposeOnBind(el)` as mandatory “unmount hygiene.” If a node can be removed, it must be disposed.

---

## **3.3 Scheduling policy checklist (UX + performance)**

DOM writes are not applied immediately; they are **queued** and flushed using a non-blocking policy (default microtask; optional RAF/idle). 

* [ ] Default `"microtask"` is best for “feel snappy” UI.
* [ ] Use `"raf"` for animation-heavy pages where you want frame alignment.
* [ ] Use `"idle"` only when you accept best-effort timing and you want background flush behavior (and only where `requestIdleCallback` exists). 

Recommended presets:

```js
import { setNonBlockingMode } from "./directives-on-bind.js";

// UI-interactive pages
setNonBlockingMode("microtask");

// Animation-heavy pages
setNonBlockingMode("raf");

// Background/low-priority binding churn (if supported)
setNonBlockingMode("idle");
```



---

# **4. Confirmed vs Needs Verification Map**

This section prevents “docs drift” by calling out what is guaranteed in this file, and what depends on external context.

## **4.1 ✅ Confirmed by this module**

* Exported APIs and their semantics: `ron`, `rbind`, `disposeOnBind`, `compileOnBind`, `registerBinder`, `registerEventModifier`, `setEventDelegationRoot`, `setNonBlockingMode`. 
* Delegation architecture: per `(type,capture)` listener on root + per-element registration + target-set dispatch. 
* Built-in event modifiers: `stop`, `prevent`, `self`, `outside`, `key`, `code`, `button`, `meta/alt/shift/ctrl`. 
* Built-in binders: `class`, `style`, `dataset.*`, `aria-*`. 
* Value-like binding behavior for `value`, `checked`, `disabled` (including selection preservation for active inputs). 
* Error swallowing policy: queued tasks and many cleanup calls are wrapped in `try { ... } catch {}` (fail-safe design). 

## **4.2 ⚠️ Needs verification (external integration)**

* `rxEffect` exists and behaves like “reactive effect runner returning a disposer.” This module assumes it. 
* `isSignal` exists and correctly identifies your signal type (callable signals are assumed). This module conditionally checks and calls it. 
* Whether you can enable *new* modifier flags purely via `{ myModifier:true }` depends on whether that flag survives normalization into the internal `opt` object; the current code normalizes a fixed set of option keys. 

---

# **5. Minimal Production Test Plan**

If you’re integrating this module into a router/hydration pipeline, these tests catch almost all regressions.

## **5.1 `rbind` tests**

* Text:

  * `rbind(el, "textContent", () => "x")` updates to `"x"` and nullish becomes `""`. 
* Properties vs attributes:

  * `rbind(el, "attr:title", "a")` sets attribute
  * `rbind(input, "prop:value", "a")` sets property
  * `rbind(el, "title", "a")` prefers property if present 
* `class` diff:

  * set `"a b"`, then `"b c"` removes `a`, adds `c` (does not rewrite entire className). 
* `style` diff:

  * object `{ opacity: 1 }` then `{ opacity: 0 }` updates the property
  * `null` removes previous properties 
* `value` selection preservation:

  * simulate focused input with selection range and ensure it’s preserved when value changes (best-effort; guarded in code). 
* Disposal:

  * bind, then `disposeOnBind(el)` stops further DOM writes. 

## **5.2 `ron` tests**

* Delegated click:

  * default delegation works and dispatch reaches the bound element. 
* `.once` in delegated mode:

  * handler runs once, element is removed from target set afterward. 
* Modifiers:

  * `stop` stops propagation
  * `prevent` prevents default
  * `self` only triggers on direct target
  * `outside` only triggers when clicking outside 
* `throttleMs` + `debounceMs`:

  * throttle reduces call frequency
  * debounce collapses bursts and cleans timers on detach/dispose 
* Reactive enable/disable:

  * toggling `when` detaches/attaches as expected (via the effect). 

---

# **6. Operational “Gotchas” Index**

These are the issues that show up most frequently in production:

1. **“My handler doesn’t run”** → resolved handler wasn’t a function, or `when` is false. 
2. **“preventDefault doesn’t work on wheel/touchmove”** → delegated root listener is passive by default for some events. 
3. **“I removed nodes and things still happen”** → you didn’t `disposeOnBind`. 
4. **“Updates feel async”** → DOM writes are scheduled via the non-blocking queue. 
5. **“Custom modifier flag doesn’t activate”** → normalization only forwards certain keys into `opt`. 

---

# **7. Summary**

If this module is the “wiring layer” between your template output and runtime behavior, production success comes down to three habits:

1. **Dispose on unmount** (`disposeOnBind` / `unbind()`).
2. **Pick a scheduling mode** that matches your UI workload.
3. **Bind safely**: prefer text sinks, and treat URL/HTML-like bindings as security-sensitive.

This checklist is your final guardrail to keep your `r-on` and `r-bind` flows fast, predictable, and leak-free. 

---

Reply: **“Begin Chapter 16”** to continue.
