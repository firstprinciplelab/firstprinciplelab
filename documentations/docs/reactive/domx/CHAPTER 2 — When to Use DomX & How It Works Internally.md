# **RawNode Reactive DomX — `domx.js` Documentation**

## **CHAPTER 2 — When to Use DomX & How It Works Internally**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. When to Use DomX (Decision Guidance)**

DomX is designed for teams who want **modern reactive UI ergonomics** without committing to a heavy runtime, a virtual DOM, or a build pipeline.

Use DomX when you want:

### **✅ Confirmed: Chainable DOM work with predictable cleanup**

DomX wraps a set of unique `Element`s and provides fluent methods (`.find()`, `.text()`, `.attr()`, `.on()`, `.remove()`, etc.). Most APIs return `this` so you can chain operations. 

### **✅ Confirmed: Safety-by-default HTML behavior**

If you pass **strings** to insertion APIs, DomX creates **Text nodes by default**. You only get real HTML parsing if you explicitly opt into unsafe HTML (`unsafe: true`, `.htmlUnsafe()`, etc.). 

### **✅ Confirmed: “Reactive DOM bindings” without a component system**

DomX integrates with `effect()` (imported from `effect-shim.js`) to keep DOM synchronized with reactive state via APIs like:

* `.bindText(getter)`
* `.bindAttr(name, getter)`
* `.model(signal)`
* `.bindList(getter, opts)` for large lists with cooperative scheduling

This is the “unopinionated reactive primitives” side of RawNode Reactive.  

### **✅ Confirmed: Cooperative scheduling to avoid long UI stalls**

DomX is intentionally engineered to avoid long tasks:

* Budgeted cleanup when many nodes are disposed (`timeSlice()`).
* Budgeted DOM reordering for very large lists (`bindList()`).
* A FastDOM-like read/write pipeline (`measure()` → `mutate()`). 

### **✅ Confirmed: Extensibility through plugins + a phase/event bus**

DomX has a tiny global event bus (`on/off/emit`) and a plugin system (`use(plugin)`), intended for:

* transitions/animations
* devtools instrumentation
* HTML sanitization hooks
* event binding analytics
* lifecycle cleanup integrations 

---

## **1.1 Practical “should I use DomX?” matrix**

| Scenario                                                                   | DomX Fit | Why                                                        |
| -------------------------------------------------------------------------- | -------: | ---------------------------------------------------------- |
| You need lightweight DOM manipulation with modern ergonomics               |    ✅ Yes | Chainable wrapper, minimal overhead                        |
| You want reactive UI updates but not a full component framework            |    ✅ Yes | `.bind*()` + `.model()` use `effect()`                     |
| You render big lists (hundreds/thousands) and want to avoid freezing       |    ✅ Yes | `bindList()` uses time slicing + keyed reconciliation      |
| You need to enforce cleanup discipline across a team                       |    ✅ Yes | cleanup registry + optional MutationObserver auto-dispose  |
| You’re already doing SSR/hydration and need safe-by-default DOM operations |    ✅ Yes | import-safe guards, explicit unsafe HTML escape hatch      |

---

# **2. When *Not* to Use DomX (Anti‑Patterns & Alternatives)**

DomX is powerful, but it’s intentionally **not** trying to be everything.

## **2.1 Anti‑patterns**

### **❌ Treating DomX like a virtual DOM framework**

DomX updates the **real DOM directly**. There is no diff engine or reconciliation for arbitrary trees.

Use DomX when you want directness. If you want virtual DOM semantics, use a virtual DOM system.

### **❌ Using unsafe HTML as your default**

DomX makes unsafe HTML explicit for a reason. If your application frequently injects untrusted strings, you should:

* stay with safe APIs (`.text()`, `.html()` in safe mode)
* or *always* sanitize before enabling unsafe paths 

### **❌ Ignoring cleanup**

DomX provides cleanup primitives, but you still need to “think in cleanup”:

* event listeners should be registered through DomX (`.on()`, `.delegate()`) or manually cleaned
* reactive effects created through DomX are tracked and can be disposed

If you bypass DomX and attach listeners/effects yourself, you are responsible for cleanup. 

### **❌ Expecting server-side DOM mutation**

DomX is **import-safe** on the server (it guards `document` access in several places), but most meaningful operations require a browser DOM.

If you need *real* SSR DOM manipulation, you’ll need a server DOM implementation and a separate integration layer. 

---

# **3. Mental Model — The DomX Runtime**

This chapter’s goal: when you read `domx.js`, you should be able to explain:

* what DomX “is” at runtime
* how cleanup works
* where scheduling/time-slicing happens
* how plugins intercept behavior
* how instrumentation hooks are emitted

---

## **3.1 DomX in one sentence**

DomX is a **collection wrapper** around unique DOM `Element`s with:

1. **safe node conversion** (strings → Text by default)
2. a **cleanup registry** per element (WeakMap)
3. a **cooperative scheduler** (time slicing)
4. a **phase/event bus** + **plugin hook fanout** 

---

## **3.2 The core data structures (what exists globally)**

| Structure      | Type                        | Responsibility                                    | Why it matters                                      |
| -------------- | --------------------------- | ------------------------------------------------- | --------------------------------------------------- |
| `DomX`         | class                       | Wraps an array of unique `Element`s (`this._`)    | Your chainable API surface                          |
| `CLEANUPS`     | `WeakMap<Element, Set<fn>>` | Stores disposers per element                      | Prevents leaks without manual bookkeeping           |
| `BUS`          | `Map<string, Set<fn>>`      | Tiny event bus (`on/off/emit`)                    | Enables plugins & instrumentation                   |
| `PLUGS`        | `Set<object>`               | Installed plugins                                 | Provides hook fanout via `plug(name, ...)`          |
| `POLICY`       | `{ mode, sliceMs }`         | Shared time-slicing policy for cooperative tasks  | Controls long-task avoidance                        |
| `PIPE_POLICY`  | `{ mode, sliceMs }`         | Pipeline policy for measure/mutate                | Reduces layout thrashing                            |
| `AUTO_DISPOSE` | state object                | Optional MutationObserver-based cleanup-on-remove | Protects you when DOM removal happens outside DomX  |

---

## **3.3 High-level flow (ASCII mental diagram)**

```txt
Selector / Root
   |
   v
toArray(sel, root)  ---->  new DomX(elements[])  ---->  chain methods
                                    |
                                    +--> phase("mutate"/"remove"/"htmlUnsafe")
                                    |       |
                                    |       +--> emit("<phase>:start/end") (optional)
                                    |
                                    +--> keepCleanup(el, disposer)
                                    |       |
                                    |       +--> CLEANUPS WeakMap
                                    |
                                    +--> (optional) AUTO_DISPOSE observer
                                    |       |
                                    |       +--> when nodes removed:
                                    |             flushAutoDispose -> runTreeCleanups
                                    |
                                    +--> plug("hookName", ...) fanout to plugins
```

Everything in this diagram exists to make three things true:

1. **Safe DOM writes are the default**
2. **Reactive/event resources don’t leak**
3. **Large work chunks yield back to the browser** 

---

# **4. Selection & Wrapping Model**

## **4.1 `$()` always returns a DomX collection**

DomX is “jQuery-like” in one crucial way: you always work with a collection wrapper.

Key behaviors:

### **✅ Confirmed: `$(() => {})` acts like “DOM ready”**

If you pass a function as the selector, DomX runs it:

* after `DOMContentLoaded` if the document is still loading
* immediately otherwise 

### **✅ Confirmed: Root can be an element *or a DomX instance***

Selection supports a “root scope” that can itself be wrapped. DomX will unwrap `.el` automatically. 

### **✅ Confirmed: DomX collections store only unique Elements**

The constructor filters:

* `nodeType === 1` only (Elements)
* deduplicates by identity using a `Set` 

> Note
> This is why DomX is predictable: once you have a collection, you can reason about “how many elements will be mutated” deterministically.

---

# **5. Cleanup Model (The Most Important Internal Contract)**

If you understand one internal subsystem deeply, make it this one.

DomX tracks “things that must be disposed” (effects, listeners, observers) via:

* `keepCleanup(el, fn)` → registers cleanup functions on an element
* `runCleanups(el)` → runs all cleanup functions registered on that element
* `runDescendantCleanups(root)` → runs cleanups for descendant elements
* `runTreeCleanups(root)` → runs cleanups for root + all descendants 

## **5.1 What gets registered as cleanup?**

### **✅ Confirmed: DOM event listeners bound through DomX**

`.on()` registers:

* `addEventListener(...)`
* then registers cleanup removing that listener automatically 

### **✅ Confirmed: Reactive effects created by DomX bindings**

Bindings like `.bindText()`, `.bindAttr()`, `.bindHtml()`, `.model()`, `.bindList()` create `effect(...)` disposers and register them as cleanup.  

### **✅ Confirmed: IntersectionObserver unobserve handlers**

`.onIntersect()` registers cleanup to `unobserve(...)` each element. 

## **5.2 When are cleanups executed automatically?**

### **✅ Confirmed: `.remove()`**

Before removing from DOM, DomX runs `runTreeCleanups(el)` (root + descendants). 

### **✅ Confirmed: `.empty()`**

Clears children and explicitly:

* runs descendant cleanups
* runs root cleanups
* then clears content 

### **✅ Confirmed: content replacement cleans descendants**

For operations that replace inner content (like `.text()`, `.html()`, `.bindHtml()`), DomX runs **descendant** cleanup first if there are existing element children. 

> Warning
> Descendant cleanup does **not** dispose cleanups registered on the element itself. That is intentional: the element is still alive, and its own effects/listeners may remain valid.

---

## **5.3 Auto-dispose (MutationObserver safety net)**

DomX includes an optional “safety net” for when DOM nodes are removed *outside* DomX APIs (e.g. a morph engine or external renderer removes a subtree).

### **✅ Confirmed: It is OFF by default**

`AUTO_DISPOSE.enabled` starts as `false`. 

### **✅ Confirmed: `configureDomxAutoDispose({ enabled })` enables it**

When enabled:

* DomX observes a root (default: `document.documentElement`)
* on removed nodes, it enqueues them into a pending set
* it flushes in a microtask, and **skips nodes that are still connected** (safe for moves/reinsertions)
* if there are many nodes (≥ 64), cleanup is time-sliced to avoid long tasks 

### **Auto-dispose mental model**

```txt
MutationObserver sees removedNodes
  -> enqueue removed node/fragment
  -> microtask flush
      -> if node reconnected: skip
      -> else runTreeCleanups(node)
```

> Tip
> Auto-dispose is especially valuable if you use a DOM morphing system or a template engine that replaces subtrees without calling DomX `.remove()` or `.dispose()`.

---

# **6. Cooperative Scheduling (POLICY + helpers.js)**

DomX uses cooperative scheduling in two ways:

1. **Generic time slicing** via `timeSlice()` from `helpers.js`
2. **A shared policy object** (`POLICY`) that controls slice size + scheduling mode 

## **6.1 POLICY defaults + shared-policy syncing**

### **✅ Confirmed: POLICY defaults**

DomX initializes `POLICY` from `getHelpersPolicy()` when available, else:

* `mode: "microtask"`
* `sliceMs: 7` 

### **✅ Confirmed: configureDomxScheduler() updates both DomX + helpers**

`configureDomxScheduler({ mode, sliceMs })` updates `POLICY`, then calls `setHelpersPolicy(...)` (best-effort). 

## **6.2 Automatic adoption of directive scheduler policy**

DomX dynamically imports `directives.js` and, if it finds `getDirectiveSchedulerPolicy()`, it may overwrite DomX’s scheduler policy to match directives scheduling:

* `POLICY.mode = dp.mode`
* `POLICY.sliceMs = dp.budgetMs`
* then it tries to sync helpers policy too  

> Note
> This means “the directive layer” can become the source of truth for scheduling policy when present. If you are coordinating large DOM work across directives + DomX, this is a feature—not a surprise.

---

# **7. Measure/Mutate Pipeline (FastDOM‑like)**

Layout thrashing happens when code alternates:

* read layout (`getBoundingClientRect`, computed styles, etc.)
* write layout (`style.left = ...`, append nodes, etc.)
* read again…

DomX provides a simple pipeline:

* `measure(fn)` → queued “reads”
* `mutate(fn)` → queued “writes”
* the pipeline flushes reads **before** writes 

### **✅ Confirmed: Pipeline scheduling modes**

`PIPE_POLICY.mode` defaults to:

* `"raf"` if `requestAnimationFrame` exists
* else `"microtask"` 

### **✅ Confirmed: Flush behavior**

During a flush:

1. copy out current measure tasks
2. copy out current mutate tasks
3. run measures
4. run mutates
5. if more tasks arrived during flush → schedule again 

### **✅ Confirmed: Instrumentation events**

For each label, DomX can emit:

* `pipeline:measure:start/end`
* `pipeline:mutate:start/end`

…and these are emitted only if listeners exist (cheap when unused). 

---

## **7.1 Pipeline example (read then write)**

```js
import $ from "./domx.js";

const box = $("#box");

// Queue a layout read
box.measure(() => box.rect().width).then((w) => {
  // Queue a DOM write after reads flush
  box.mutate(() => {
    box.css("width", (w + 20) + "px");
  });
});
```

> Tip
> The pipeline functions return Promises so you can sequence “read → write → read” flows without manual rAF juggling. 

---

# **8. Plugins + Phase/Event Bus (Instrumentation & Extensibility)**

DomX has two extension mechanisms that work together:

1. **The global DomX bus** (`on/off/emit`)
2. **The plugin hook fanout** (`use(plugin)` + `plug(name, ...)`) 

## **8.1 The bus is “never throw”**

Handlers are always wrapped in `try/catch` to ensure:

* instrumentation can’t break the app
* plugin bugs don’t take down DOM operations 

## **8.2 Phase events**

DomX wraps key operations in `phase(name, ctx, fn)`:

* emits `${name}:start` before
* runs the operation
* emits `${name}:end` after 

Examples of phase names used in DomX core:

* `mutate` (many DOM writes)
* `remove` (node removal)
* `htmlUnsafe` (innerHTML writes)
* `pipeline:measure` / `pipeline:mutate` (pipeline batches) 

### **Example: Logging DOM mutation batches**

```js
import { on } from "./domx.js";

const offStart = on("mutate:start", (ctx) => {
  console.log("[DomX] mutate start:", ctx);
});
const offEnd = on("mutate:end", (ctx) => {
  console.log("[DomX] mutate end:", ctx);
});

// later
offStart();
offEnd();
```



---

## **8.3 Plugin hooks (synchronous fanout)**

Plugins can define methods that DomX calls at specific times.

### **✅ Confirmed plugin hook names used by DomX**

These names are invoked via `plug("name", ...)` in `domx.js`:

| Hook name        | Called when                                   | Arguments                 |
| ---------------- | --------------------------------------------- | ------------------------- |
| `beforeHtml`     | before unsafe `innerHTML` write               | `(el, html)`              |
| `afterHtml`      | after unsafe `innerHTML` write                | `(el)`                    |
| `onUpdate`       | after DOM content is updated in several paths | `(el)`                    |
| `onEventBind`    | after `.on()` binds an event listener         | `(el, eventName)`         |
| `onDelegateBind` | after `.delegate()` binds delegated listener  | `(root, selector, type)`  |

### **Minimal plugin example**

```js
import $, { use } from "./domx.js";

const uninstall = use({
  install(domx) {
    // domx is a shared namespace object (plugins may attach helpers here)
    domx.myPluginInstalled = true;
  },

  onUpdate(el) {
    // called frequently — keep this fast!
    el.dataset.updatedAt = String(Date.now());
  },

  beforeHtml(el, html) {
    console.log("About to set innerHTML:", { el, html });
  },

  afterHtml(el) {
    console.log("innerHTML set:", el);
  },
});

// Later, disable plugin:
uninstall();

// Drive it:
$("#app").htmlUnsafe("<b>Hello</b>");
```



> Warning
> `onUpdate()` can run extremely often (reactive bindings + DOM setters). Treat it as a hot path: no heavy work, no forced layout.

---

## **8.4 Global bridge (`__DX__` / `__DOMX__`)**

DomX publishes a global bridge so external scripts/plugins can extend DomX even in “no-build” environments:

* `globalThis.__DX__` (primary)
* `globalThis.__DOMX__` (compat alias)

It exposes:

* `proto` → `DomX.prototype`
* `wait` → queue of functions waiting for prototype availability
* `domx` → the namespace object 

> Tip
> This is how “drop-in plugins” can ship as `<script>` files that safely extend DomX without import ordering problems.

---

# **9. Integration Point — Directives Lifecycle Events**

DomX exports a small helper:

* `directivePhase(phase, meta)` → emits `directive:${phase}` on the DomX bus 

And the directives layer (`directives.js`) is wired to use DomX’s event bus for directive lifecycle reporting (mount/update/unmount/error events). 

This integration enables:

* directive devtools
* directive performance instrumentation
* lifecycle debugging without coupling directives to plugin implementations

---

# **10. Edge Cases & Gotchas (You’ll Be Glad You Knew Early)**

## **10.1 Insert phase events and DocumentFragments**

DomX emits insert-phase events (`insert:start` / `insert:end`) only for nodes where `nodeType === 1` (Elements).

If you insert a `DocumentFragment` (common when inserting:

* arrays
* unsafe HTML strings parsed into `template.content`)

…the insert events may not fire for each element inside that fragment. 

**Best practice:** if you rely on insert-phase transitions, prefer inserting a single element node, or have your plugin detect fragments.

---

## **10.2 Multi-target insert behavior**

For APIs like `.append(x)` on a multi-element collection:

* DOM nodes are *moved*, not cloned, unless you pass a clone yourself.
* This is normal DOM behavior.

DomX provides `.appendTo(target)` / `.prependTo(target)` specifically to support multi-target insertion with cloning behavior. 

---

## **10.3 SSR reality check**

DomX is **import-safe** (it guards `document` checks in key selection paths), but most DOM-producing work still assumes a browser DOM exists.

**Rule:** importing DomX on the server is fine; *executing DOM operations on the server is not the goal of this module.* 

---

# **11. Performance Notes (What DomX Optimizes For)**

### **✅ Confirmed: budget thresholds**

DomX uses explicit “many items” thresholds to decide when to time-slice:

* auto-dispose cleanup budget path triggers at **≥ 64** pending removals 
* pipeline budget path triggers at **≥ 32** queued tasks 
* list reorder time slicing triggers at **≥ 400** items 

### **Practical guidance**

* If you frequently render lists in the hundreds/thousands → use `.bindList()` and keep your `update()` function fast.
* If you do lots of measuring/layout reads → use `measure()` + `mutate()` consistently.
* Enable auto-dispose if DOM removal commonly happens outside DomX control (morphing, SSR hydration replays, etc.). 

---

# **12. Security Notes (Why “unsafe” is explicit)**

### **✅ Confirmed: Strings become Text nodes by default**

This is the baseline XSS defense of DomX: it won’t interpret your strings as HTML unless you explicitly opt in. 

### **Unsafe operations are intentionally explicit**

You must opt in to HTML interpretation via:

* `.htmlUnsafe(value)`
* `.html(value, { unsafe: true })`
* insert APIs like `.append("<b>..</b>", { unsafe: true })`
* `.bindHtml(getter, { unsafe: true, sanitize })` (supports an optional sanitizer hook) 

> Warning
> DomX does not provide a built-in sanitizer. If you inject unsafe HTML from user-controlled sources, you **must** sanitize yourself (or implement a plugin that enforces sanitization).

---

# **13. Chapter 2 Summary**

You should now have a reliable mental model:

* DomX is a **collection wrapper** over unique Elements.
* Cleanup is a first-class concept (WeakMap of disposers).
* Cooperative scheduling is built in (time-sliced cleanup, time-sliced list movement, and a measure/mutate pipeline).
* Plugins and instrumentation are supported through:

  * a global bus (`on/off/emit`)
  * hook fanout (`use(plugin)` + `plug("...")`)
  * global bridge for no-build environments (`__DX__`, `__DOMX__`) 

---

Reply: **“Begin Chapter 3”** to continue.
