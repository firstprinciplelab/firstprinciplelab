# **RawNode Reactive — resources/assets/js/reactive/libs/directives.js Documentation**

## **CHAPTER 9 — Performance Characteristics & Optimizations**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`directives.js` is designed around **fine-grained DOM work** instead of whole-page re-rendering.

Its performance model is built on four ideas:

* **Reactive effects update only what they read**
* **Directive cleanup prevents stale effects/listeners**
* **Large list operations can be chunked**
* **Event handling is delegated by default for `ron()`**

This chapter explains the real performance behavior of the module as implemented in the provided source: what is fast, what can become expensive, and how to configure usage for production.

---

# **2. Performance at a Glance**

| Area                             |                 Typical Complexity | Hot Path? | Notes                                                   |
| -------------------------------- | ---------------------------------: | :-------: | ------------------------------------------------------- |
| `rshow()`                        |           O(1) per reactive update |     ✅     | One style write: `display`.                             |
| `rbind()` text/prop/attr         |                    O(1) per update |     ✅     | One DOM write, except class/style object forms.         |
| `rbind()` class object           |                    O(k) per update |     ✅     | `k` = number of keys in class object.                   |
| `rbind()` style object           |                    O(k) per update |     ✅     | `k` = number of style properties.                       |
| `rmodel()` state → view          |          O(1), except multi-select |     ✅     | Multi-select can be O(options).                         |
| `rmodel()` view → state          |          O(1), except multi-select |     ✅     | Multi-select reads selected options.                    |
| `ron()` delegated event dispatch |                O(depth × handlers) |     ✅     | Walks from `event.target` up to `document`.             |
| `ron()` direct event dispatch    |                  O(1) per listener |     ✅     | Native listener on element/window/document.             |
| `rlist()` create pass            |                               O(n) |     ✅     | Creates missing nodes.                                  |
| `rlist()` stale removal          | O(m × n) in current implementation |     ✅     | Uses `nextKeys.indexOf(k)` for each existing key.       |
| `rlist()` reorder planning       |    O(n log n) for LIS + O(n) setup |     ✅     | Uses Longest Increasing Subsequence helper.             |
| `rlist()` DOM move execution     |                      O(n), chunked |     ✅     | Uses cooperative scheduler slices.                      |
| `applyDirectivesTree()` scan     |           O(elements × attributes) |     ⚠️    | Scans root + all descendants for `r-on:*` or `x-model`. |
| `applyDirectiveAttr()` mount     |       O(1) plus directive behavior |     ✅     | Creates hook instance and optional update effect.       |

---

# **3. The Core Performance Model**

At runtime, most directive work follows this pattern:

```txt
signal changes
      ↓
effect re-runs
      ↓
directive reads latest value
      ↓
small DOM mutation
      ↓
cleanup is retained for teardown
```

For simple directives, this is intentionally tiny:

```txt
rshow  → one style write
rbind  → one text/attr/prop/style/class write
rmodel → one form-control sync
ron    → event callback only when event occurs
```

Large-list rendering is the main exception. `rlist()` performs multiple passes across the array and may schedule DOM operations in chunks.

---

# **4. Scheduler Performance**

`directives.js` includes a cooperative scheduler policy:

```js
{
  mode: "microtask",
  budgetMs: 7
}
```

Configured with:

```js
setDirectiveSchedulerPolicy({
  mode: "raf",
  budgetMs: 6
});
```

---

## **4.1 Scheduler Modes**

| Mode          | Mechanism                                   | Best For                     | Performance Profile                       |
| ------------- | ------------------------------------------- | ---------------------------- | ----------------------------------------- |
| `"microtask"` | `Promise.resolve().then(fn)`                | Small/fast updates           | Lowest latency, but can run before paint. |
| `"raf"`       | `requestAnimationFrame(fn)`                 | Visual DOM updates           | Aligns work with frames.                  |
| `"idle"`      | `requestIdleCallback(fn, { timeout: 100 })` | Low-priority/background work | Can reduce jank but may delay work.       |

If `requestAnimationFrame` or `requestIdleCallback` is unavailable, the scheduler falls back to microtask scheduling.

---

## **4.2 Recommended Production Scheduler**

For UI-heavy pages:

```js
import { setDirectiveSchedulerPolicy } from "./directives.js";

setDirectiveSchedulerPolicy({
  mode: "raf",
  budgetMs: 6
});
```

This is a strong default when you use:

* `rlist()` with many rows
* route transitions
* large DOM regions
* frequent reordering

---

## **4.3 Recommended Low-Priority Scheduler**

For background enhancement or prefetch-heavy screens:

```js
import { setDirectiveSchedulerPolicy } from "./directives.js";

setDirectiveSchedulerPolicy({
  mode: "idle",
  budgetMs: 10
});
```

Use this when the work is not immediately visible or user-critical.

---

# **5. `rshow()` Performance**

`rshow()` is one of the cheapest primitives.

It creates one reactive effect:

```js
effect(() => {
  el.style.display = source() ? previousDisplay : "none";
});
```

## **5.1 Complexity**

| Operation     |          Complexity |
| ------------- | ------------------: |
| Initial setup |                O(1) |
| Each update   |                O(1) |
| Memory        | One effect disposer |

## **5.2 Optimization Notes**

Use `rshow()` when:

* the DOM subtree should remain mounted
* you want fast visibility toggles
* state should preserve form values, scroll positions, and internal DOM state

Avoid `rshow()` when:

* the hidden subtree is very large and should not stay in memory
* hidden content has active timers, effects, media, or observers
* you need true mount/unmount lifecycle

Use `rif()` instead when you need real insertion/removal.

---

# **6. `rif()` Performance**

`rif()` uses comment anchors and a reactive effect.

When the source changes:

* truthy → insert `el` before the end anchor
* falsey → remove `el`

## **6.1 Complexity**

| Operation       |                                   Complexity |
| --------------- | -------------------------------------------: |
| Anchor creation |                                         O(1) |
| Toggle on       |                              O(1) DOM insert |
| Toggle off      |                              O(1) DOM remove |
| Memory          | One effect + two comments + retained element |

## **6.2 Optimization Notes**

`rif()` is efficient for toggling a single element or subtree, but it retains a reference to `el` even when detached.

That is normally useful because the same element can be reinserted without recreating it.

> Warning
> If `el` contains many listeners/effects from other systems, removing it with `rif()` does not automatically dispose those child resources. It only removes the DOM node. Use `disposeNode(el)` when abandoning the conditional region permanently.

---

## **6.3 `rshow()` vs `rif()`**

| Need                                                             | Prefer    |
| ---------------------------------------------------------------- | --------- |
| Toggle frequently                                                | `rshow()` |
| Preserve DOM state while hidden                                  | `rshow()` |
| Remove from layout and DOM                                       | `rif()`   |
| Avoid keeping large hidden DOM visible to layout/tree operations | `rif()`   |
| Mount once and show/hide many times                              | `rshow()` |
| Conditionally include expensive content                          | `rif()`   |

---

# **7. `rbind()` Performance**

`rbind()` creates one reactive effect and writes to the DOM whenever the source changes.

## **7.1 Complexity by Binding Type**

| Binding Key                           |            Complexity | Notes                                              |
| ------------------------------------- | --------------------: | -------------------------------------------------- |
| `"text"` / `"textContent"`            |                  O(1) | Assigns `textContent`.                             |
| `"html"` / `"innerHTML"` safe value   |   O(length of string) | Converts/escapes string then writes `textContent`. |
| `"html"` / `"innerHTML"` unsafe value | O(size of HTML parse) | Assigns `innerHTML`; browser parses HTML.          |
| `"class"` object                      |                  O(k) | Toggles each class key.                            |
| `"class"` array/string                |                  O(k) | Replaces `className`.                              |
| `"style"` object                      |                  O(k) | Sets/removes each style property.                  |
| prop/attr                             |                  O(1) | One property assignment or attribute mutation.     |

---

## **7.2 Hot Path: Avoid Recreating Large Objects**

This pattern works but can do unnecessary class diff work:

```js
rbind(el, "class", () => ({
  active: active(),
  selected: selected(),
  disabled: disabled(),
  highlighted: highlighted()
}));
```

Every update loops over every key.

For small class maps, that is fine. For large class maps or very frequent updates, split hot bindings:

```js
rbind(el, "class", () => ({
  active: active(),
  disabled: disabled()
}));
```

Or bind a single derived class string:

```js
rbind(el, "className", () => {
  return active() ? "item item-active" : "item";
});
```

---

## **7.3 Style Object Performance**

Style object binding is convenient:

```js
rbind(el, "style", () => ({
  width: progress() + "%",
  opacity: enabled() ? "1" : "0.5"
}));
```

But each update loops over all keys.

For very hot animation-like updates, prefer direct property updates in a dedicated effect:

```js
import { effect } from "./reactivity.js";

effect(() => {
  el.style.width = progress() + "%";
});
```

> Tip
> Use `rbind()` for declarative clarity. Use a focused `effect()` for ultra-hot animation loops.

---

# **8. `rmodel()` Performance**

`rmodel()` creates:

* one reactive effect for state → view
* four event listeners:

  * `input`
  * `change`
  * `compositionstart`
  * `compositionend`

All listeners are attached in capture phase.

---

## **8.1 Complexity by Control Type**

| Control         | State → View |                     View → State | Notes                                       |
| --------------- | -----------: | -------------------------------: | ------------------------------------------- |
| Text input      |         O(1) |                             O(1) | Preserves caret when writing.               |
| Textarea        |         O(1) |                             O(1) | Treated as text-ish.                        |
| Checkbox        |         O(1) |                             O(1) | Boolean checked state.                      |
| Radio           |         O(1) |                             O(1) | Compares signal to radio value.             |
| Select single   |         O(1) |                             O(1) | Assigns/reads `value`.                      |
| Select multiple |   O(options) | O(options selected/options loop) | Loops options to read/write selected state. |

---

## **8.2 Optimize Text Inputs with `debounce`**

For search boxes or filters:

```js
rmodel(input, query, {
  trim: true,
  debounce: 200
});
```

This reduces how often the signal updates while typing.

Good for:

* search requests
* expensive filtering
* large derived lists
* validation-heavy forms

---

## **8.3 Use `lazy` for Expensive Form Graphs**

```js
rmodel(input, email, {
  trim: true,
  lazy: true
});
```

With `lazy: true`:

* input events do not commit
* change events commit

Use this when:

* every keystroke triggers expensive validation
* the form is large
* updates should apply on blur/change

---

## **8.4 Avoid Unnecessary Writes**

`rmodel()` only calls:

```js
sig.set(next)
```

when:

```js
next !== current
```

This helps avoid redundant signal updates for primitive values.

However:

* arrays from multi-select are new arrays
* objects returned by `parse()` may be new objects
* strict identity may cause updates even when contents are equivalent

For multi-select or object parsing, consider custom equality at the signal layer if your `signal()` implementation supports it.

---

# **9. `ron()` Event Performance**

`ron()` has two modes:

1. **Delegated mode** by default
2. **Direct mode** for special modifiers

---

## **9.1 Delegated Mode**

Default call:

```js
ron(el, "click", handler);
```

Internally:

* one root listener is added to `document` per event type
* each bound element stores a handler record in a WeakMap
* when an event fires, the runtime walks from `event.target` up through parent nodes until `document`

### **Complexity**

```txt
O(depth × matched handlers)
```

Where:

* `depth` = number of ancestors between target and document
* `matched handlers` = handlers registered on those nodes

This is excellent when:

* many elements use the same event type
* events are relatively sparse
* you want fewer native listeners

---

## **9.2 Direct Mode**

Direct mode is used when:

```js
mod.window ||
mod.document ||
mod.capture ||
mod.once ||
mod.passive === true
```

Example:

```js
ron(form, "submit", onSubmit, {
  mod: {
    prevent: true,
    capture: true
  }
});
```

### **Complexity**

```txt
O(1) native listener dispatch per listener
```

Direct mode is better when:

* you need `preventDefault()`
* you need capture phase
* you bind to `window`
* you bind to `document`
* you need `{ once: true }`
* the event is extremely frequent and delegation traversal would be wasteful

---

## **9.3 Frequent Events: Use Direct Binding Carefully**

For high-frequency events:

* `scroll`
* `mousemove`
* `pointermove`
* `resize`
* `input`

avoid unnecessary delegated traversal.

Prefer direct binding:

```js
ron(window.document.body, "scroll", onScroll, {
  mod: {
    document: true,
    passive: true
  }
});
```

Or plain native listeners if you need maximum control.

---

## **9.4 Passive Delegation Caveat**

Delegated root listeners are installed with:

```js
{ passive: true }
```

So this can be ineffective:

```js
ron(link, "click", handler, {
  mod: {
    prevent: true
  }
});
```

For reliable `preventDefault()`:

```js
ron(link, "click", handler, {
  mod: {
    prevent: true,
    capture: true
  }
});
```

---

# **10. `rlist()` Performance**

`rlist()` is the most performance-sensitive primitive in this module.

It performs keyed list reconciliation using:

* a `Map` of existing nodes by key
* a creation pass
* a stale-removal pass
* an old-index map
* LIS-based reorder planning
* chunked DOM moves

---

## **10.1 `rlist()` Work Phases**

```txt
source array changes
        ↓
1. normalize array
        ↓
2. compute nextKeys
        ↓
3. create missing nodes
        ↓
4. remove stale records
        ↓
5. compute old positions
        ↓
6. compute LIS
        ↓
7. build move operations
        ↓
8. execute moves in chunks
```

---

## **10.2 Complexity by Phase**

Let:

* `n` = next array length
* `m` = existing keyed record count

| Phase               |                    Complexity | Notes                                                |
| ------------------- | ----------------------------: | ---------------------------------------------------- |
| Read array          | O(1) to O(n) depending source | Getter/signal usually O(1), array traversal follows. |
| Build `nextKeys`    |                          O(n) | Calls `key(item, index)` for every item.             |
| Create missing      |                          O(n) | Calls `render()` for missing keys only.              |
| Remove stale        |                      O(m × n) | Uses `nextKeys.indexOf(k)` inside `byKey.forEach`.   |
| Build old index map |                          O(m) | Iterates `byKey`.                                    |
| Build positions     |                          O(n) | Maps next keys to old indices.                       |
| LIS                 |                    O(n log n) | Uses binary-search LIS helper.                       |
| Build move ops      |                          O(n) | Creates operations from right to left.               |
| Execute moves       |                 O(n), chunked | Max 64 ops per slice in the current call.            |

---

## **10.3 Stale Removal Hot Path**

Current stale-removal logic checks:

```js
nextKeys.indexOf(k) === -1
```

inside a loop over existing keys.

That means removal detection can become expensive for large lists.

For lists with thousands of rows and frequent removals, consider:

* keeping lists smaller with pagination/windowing
* using a higher-level list wrapper that optimizes stale detection with a `Set`
* avoiding frequent full-list replacement when possible

> Note
> This is an implementation detail of the provided source. It is not a conceptual limitation of keyed rendering, only of the current stale-removal path.

---

## **10.4 Render Function Optimization**

`render(item, index)` should be fast.

Good:

```js
render(item) {
  const row = document.createElement("div");
  row.textContent = item.label;
  return row;
}
```

Avoid:

```js
render(item) {
  // Expensive: parsing HTML repeatedly
  const wrapper = document.createElement("div");
  wrapper.innerHTML = heavyTemplateString(item);
  return wrapper;
}
```

Better:

```js
render(item) {
  const row = document.createElement("div");
  const title = document.createElement("strong");

  title.textContent = item.label;
  row.append(title);

  return row;
}
```

---

## **10.5 Key Function Optimization**

The `key()` function runs for every item on every list effect run.

Good:

```js
key(item) {
  return item.id;
}
```

Avoid:

```js
key(item) {
  return JSON.stringify(item);
}
```

Avoid using index as key when items can reorder:

```js
key(_item, index) {
  return index;
}
```

Index keys are only appropriate for truly static order.

---

## **10.6 Large List Preset**

```js
import { setDirectiveSchedulerPolicy } from "./directives.js";

setDirectiveSchedulerPolicy({
  mode: "raf",
  budgetMs: 4
});
```

Use this for:

* large tables
* dashboards
* search results
* reorder-heavy views

---

# **11. `applyDirectivesTree()` Scan Performance**

`applyDirectivesTree(root, ctx)` scans:

* the root element if it is an element
* every descendant from `querySelectorAll("*")`
* every attribute of each element to detect:

  * `r-on:*`
  * `x-model`

## **11.1 Complexity**

Let:

* `e` = number of elements
* `a` = average attributes per element

```txt
O(e × a)
```

This is fine for small islands. It becomes noticeable on very large documents.

---

## **11.2 Optimization Strategies**

### **Compile islands, not whole pages**

Good:

```js
compile(document.getElementById("newsletter-widget"), ctx);
compile(document.getElementById("profile-card"), ctx);
```

Avoid:

```js
compile(document.documentElement, ctx);
```

---

### **Compile once per subtree instance**

Because the scanner’s `_rnr_bound` guard is not fully applied in the provided source, repeated scans can duplicate bindings.

Good:

```js
const unbind = compile(root, ctx);

// before recompile:
unbind();
```

Avoid:

```js
compile(root, ctx);
compile(root, ctx);
compile(root, ctx);
```

---

### **Use direct primitives for known elements**

If you already have the element reference, avoid scanning:

```js
rmodel(input, name, { debounce: 200 });
ron(button, "click", save);
rbind(output, "textContent", status);
```

This is O(1) setup per element instead of scanning a subtree.

---

# **12. `applyDirectiveAttr()` Performance**

`applyDirectiveAttr()` mounts one parsed directive descriptor.

## **12.1 Complexity**

| Step                         |           Complexity |
| ---------------------------- | -------------------: |
| Registry lookup              |                 O(1) |
| Factory invocation           |                 O(1) |
| Value resolution direct key  |                 O(1) |
| Value resolution dotted path |     O(path segments) |
| Mount hook                   | Depends on directive |
| Update hook effect           | Depends on directive |

---

## **12.2 Optimization Notes**

### **Avoid very deep dotted paths in hot mount loops**

This is fine:

```html
<span r-bind:text="user.name"></span>
```

This is less ideal at scale:

```html
<span r-bind:text="app.session.current.user.profile.display.name"></span>
```

For repeated bindings, prefer a short context alias:

```js
const ctx = {
  displayName: () => app.session.current.user.profile.display.name
};
```

```html
<span r-bind:text="displayName"></span>
```

---

### **Prefer computed/getter values over attribute expressions**

`applyDirectiveAttr()` does not evaluate JavaScript expressions.

Instead of:

```html
<div r-show="count > 10"></div>
```

Use:

```js
const ctx = {
  countIsLarge: computed(() => count() > 10)
};
```

```html
<div r-show="countIsLarge"></div>
```

This is clearer and reactive.

---

# **13. Memory Characteristics**

## **13.1 What the Module Retains**

Depending on what you bind, the module may retain:

* effect disposer functions
* event listener functions
* directive cleanup functions
* comment anchors
* element references inside closures
* keyed list node records in `Map`
* delegated event records in WeakMap tables

Most cleanup is attached to elements through DomX cleanup buckets when possible.

---

## **13.2 WeakMap Usage**

The module uses WeakMaps internally for cleanup and delegated event tables.

This is good for memory safety because keys do not prevent garbage collection.

However, closures can still retain data while a listener/effect is alive.

---

## **13.3 Biggest Leak Risks**

| Risk                                         | Why it leaks                                         | Fix                                                                    |
| -------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------- |
| Manual `el.remove()` without disposal        | Cleanup functions may not run.                       | Call `disposeNode(el)` before/after manual removal.                    |
| Repeated `compile()` calls                   | Scanner may bind duplicates.                         | Store and call `unbind()` before recompile.                            |
| `rlist()` item removal with inner directives | Stale nodes are removed without `disposeNode(node)`. | Enable DomX auto-dispose or manually dispose item nodes.               |
| Global `ron()` listeners                     | Window/document listeners live until cleanup.        | Store and call returned `off()` or dispose owner element.              |
| `rmodel()` debounce pending timer            | Timer is not cleared on cleanup.                     | Avoid long debounce windows near teardown or wrap with custom cleanup. |

---

# **14. Production Optimization Checklist**

## **14.1 For Small Reactive Islands**

Use:

```js
const unbind = compile(root, ctx);
```

And:

```js
unbind();
```

when the island is removed.

Keep scheduler default or use:

```js
setDirectiveSchedulerPolicy({
  mode: "microtask",
  budgetMs: 7
});
```

---

## **14.2 For Forms**

Use `rmodel()` directly when you need options:

```js
rmodel(input, value, {
  trim: true,
  debounce: 200
});
```

Use `lazy` when validation is expensive:

```js
rmodel(input, email, {
  trim: true,
  lazy: true
});
```

---

## **14.3 For Large Lists**

Use:

```js
setDirectiveSchedulerPolicy({
  mode: "raf",
  budgetMs: 4
});
```

Use stable keys:

```js
key(item) {
  return item.id;
}
```

Keep `render()` simple and deterministic.

---

## **14.4 For Event-Heavy UIs**

Use delegated events for many click targets:

```js
ron(button, "click", handler);
```

Use direct binding for frequent or special events:

```js
ron(document.body, "keydown", handler, {
  mod: {
    document: true
  }
});
```

Use direct binding for reliable `preventDefault()`:

```js
ron(form, "submit", handler, {
  mod: {
    prevent: true,
    capture: true
  }
});
```

---

## **14.5 For Safe HTML**

Prefer:

```js
rbind(el, "textContent", value);
```

or safe:

```js
rbind(el, "innerHTML", value);
```

Use unsafe only when needed:

```js
rbind(el, "innerHTML", () => htmlUnsafe(trustedHtml));
```

---

# **15. “Avoid This” List**

## **15.1 Avoid compiling the full document**

```js
// Avoid
compile(document.documentElement, ctx);
```

Prefer islands:

```js
compile(document.getElementById("checkout-widget"), ctx);
```

---

## **15.2 Avoid repeated compile without cleanup**

```js
// Avoid
compile(root, ctx);
compile(root, ctx);
```

Prefer:

```js
let unbind = compile(root, ctx);

unbind();
unbind = compile(root, ctx);
```

---

## **15.3 Avoid index keys for reorderable lists**

```js
// Avoid if rows can reorder
key(_row, index) {
  return index;
}
```

Prefer:

```js
key(row) {
  return row.id;
}
```

---

## **15.4 Avoid expensive render functions**

```js
// Avoid in hot lists
render(row) {
  const el = document.createElement("div");
  el.innerHTML = hugeTemplate(row);
  return el;
}
```

Prefer direct DOM construction:

```js
render(row) {
  const el = document.createElement("div");
  el.textContent = row.label;
  return el;
}
```

---

## **15.5 Avoid unsafe HTML for user content**

```js
// Avoid
rbind(el, "innerHTML", () => htmlUnsafe(userInput()));
```

Prefer:

```js
rbind(el, "textContent", userInput);
```

---

## **15.6 Avoid passive delegated prevent**

```js
// Avoid when preventDefault must work reliably
ron(link, "click", handler, {
  mod: { prevent: true }
});
```

Prefer:

```js
ron(link, "click", handler, {
  mod: {
    prevent: true,
    capture: true
  }
});
```

---

# **16. Performance Testing Snippets**

## **16.1 Measure Compile Time for an Island**

```js
import { compile } from "./directives.js";

const root = document.getElementById("app-island");

const start = performance.now();
const unbind = compile(root, ctx);
const end = performance.now();

console.log("compile(ms):", end - start);
```

---

## **16.2 Measure List Update Time**

```js
const start = performance.now();

items.set(nextItems);

queueMicrotask(() => {
  console.log("list update queued in(ms):", performance.now() - start);
});
```

> Note
> `rlist()` may continue work across scheduled slices, so a single microtask measurement may not represent the full visual completion time.

---

## **16.3 Detect Duplicate Event Bindings**

```js
let clicks = 0;

const ctx = {
  save() {
    clicks++;
    console.log("save clicks handled:", clicks);
  }
};

const unbindA = compile(root, ctx);
const unbindB = compile(root, ctx);

// If one click logs twice, the subtree was double-bound.
```

Fix:

```js
unbindA();
unbindB();
```

Then compile once.

---

# **17. Chapter Summary**

`directives.js` is fast when used as intended:

* bind small reactive effects to specific DOM nodes
* use `ron()` delegation for many low-frequency events
* use direct event binding for special/high-frequency events
* use `rmodel()` options to reduce expensive form updates
* use `rlist()` with stable keys and scheduler presets for large lists
* compile small islands, not whole documents
* always pair mounting with cleanup

The main performance risks are predictable:

* repeated scans without cleanup
* large list stale-removal and reorder paths
* unsafe HTML parsing
* expensive render functions
* event handlers on high-frequency events
* manual DOM removals without disposal

---

Reply: **“Begin Chapter 10”** to continue.
