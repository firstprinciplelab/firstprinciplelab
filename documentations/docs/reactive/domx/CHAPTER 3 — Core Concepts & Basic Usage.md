# **RawNode Reactive — `domx.js` Documentation**

## **CHAPTER 3 — Core Concepts & Basic Usage**

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter introduces the **mental model** of DomX: how `$()` works, what a **DomX collection** is, how chainability behaves, how reactive updates integrate with the DOM, and how DomX stays safe-by-default without dependencies.

Everything below is grounded strictly in the actual source code of:

* `resources/assets/js/reactive/libs/domx.js`

---

# **1. Core Concept: The DomX Collection**

The heart of `domx.js` is the **`DomX` class** — a small, chainable wrapper around an array of real DOM **Elements**.

When you write:

```js
import $ from "./domx.js";

const box = $("#box");
```

You get:

```js
new DomX([...elements])
```

### ✅ Confirmed: DomX only stores unique **Element** nodes

Internally, the constructor:

* Keeps only nodes where `nodeType === 1` (**Element**)
* Deduplicates by identity (using a `Set`)
* Discards non-elements (Text, Comment, Document, etc.)

That means:

```js
$(document.body).length      // ✅ 1
$(document.createTextNode("x")).length // ✅ 0 (Text nodes are filtered out)
```

### Core internal shape

```
this._ = [Element, Element, ...]   // internal array of Elements
```

### Core properties & accessors

| Property / Method | Type              | Meaning                                  |
| ----------------- | ----------------- | ---------------------------------------- |
| `.length`         | `number`          | Number of wrapped elements               |
| `.get(i)`         | `Element \| null` | Element at index `i`                     |
| `.el`             | `Element \| null` | Alias to the first element (`get(0)`)    |
| `.first()`        | `DomX`            | New collection containing first element  |
| `.last()`         | `DomX`            | New collection containing last element   |
| `.eq(i)`          | `DomX`            | New collection containing element at `i` |

> Note: `DomX.prototype.el` is defined twice in the module (class getter + `Object.defineProperty`). Both return the first element, so the behavior is consistent.

---

# **2. The `$()` Function: Selector + Constructor**

`$` is the default export and the primary entry point:

```js
$(selector, root?) → DomX
```

DomX selection is implemented by `toArray(sel, root)` and then wrapped by:

```js
return new DomX(toArray(sel, root));
```

---

## **2.1 Accepted selector types**

### ✅ Confirmed: `$()` accepts multiple selector shapes

| `selector` type           | What happens                                                |
| ------------------------- | ----------------------------------------------------------- |
| `function`                | Treated as “DOM ready” callback (see §2.2)                  |
| `string`                  | `querySelectorAll(selector)` within `root` or `document`    |
| DOM Node (any `nodeType`) | Wrapped into an array (then filtered to Elements by `DomX`) |
| DomX instance             | Unwrapped into its internal element list                    |
| `NodeList`                | Converted into array                                        |
| `Array`                   | Converted into array                                        |
| `null/undefined/false`    | Returns an empty collection                                 |

### Examples

Select by CSS selector:

```js
$(".item").addClass("highlight");
```

Select within a root:

```js
$("#menu", document.body).find("li").addClass("active");
```

Wrap a direct element:

```js
const el = document.getElementById("box");
$(el).css("color", "red");
```

Wrap a DomX instance (clones the internal array):

```js
const a = $(".item");
const b = $(a);

console.log(a.length === b.length); // true
```

---

## **2.2 `$(() => {})` as a DOM-ready hook**

### ✅ Confirmed: `$` treats a function selector as a ready callback

```js
$(() => {
  console.log("DOM is ready");
});
```

Behavior:

* If `document.readyState === "loading"`, it waits for `DOMContentLoaded` (once).
* Otherwise, it runs immediately.
* It always returns an empty `DomX` collection for this call.

> Note: The callback is wrapped in `try/catch` and errors are swallowed. If you need error visibility, handle errors inside your callback.

---

## **2.3 The `root` parameter is “DomX-aware”**

### ✅ Confirmed: `root` may be a DomX instance

If you pass a DomX object as `root`, DomX uses `root.el` as the scope.

```js
const panel = $("#panel");
$(".item", panel).addClass("inside-panel");
```

If the scope doesn’t support `querySelectorAll`, selection safely returns `[]` (empty collection).

---

# **3. DomX Is Safe-by-Default**

DomX is intentionally conservative about HTML injection.

There are **two separate safety layers**:

1. **Insertion inputs** (e.g. `.append(x)`) go through `toNode()`
2. **Content setters** (e.g. `.html(v)`) default to text-only behavior unless explicitly unsafe

---

## **3.1 Safe content: `.html()` defaults to textContent**

### ✅ Confirmed behavior

```js
$("#msg").html("<b>hello</b>"); 
// This becomes literal text, not HTML.
```

To allow HTML:

```js
$("#msg").html("<b>hello</b>", { unsafe: true });
```

Or use the dedicated alias:

```js
$("#msg").htmlUnsafe("<b>hello</b>");
```

> Warning: `unsafe: true` means you are inserting raw HTML. DomX does not sanitize HTML for you. If the HTML contains untrusted input, you can create XSS vulnerabilities.

---

## **3.2 Safe insertion: `.append()` uses Text nodes unless unsafe**

DomX converts values to nodes with `toNode(x, { unsafe, clone })`.

### ✅ Confirmed: string insertion defaults to Text nodes

```js
$("#box").append("<div>Hello</div>");
// Appends as text, not HTML.
```

Allow HTML fragment insertion:

```js
$("#box").append("<div>Hello</div>", { unsafe: true });
```

---

## **3.3 Reactive HTML insertion supports optional sanitize()**

`bindHtml(getter, { unsafe, sanitize })`

### ✅ Confirmed behavior

* If `unsafe !== true`, DomX writes to `.textContent`
* If `unsafe === true`, DomX writes to `.innerHTML`
* If `sanitize` is a function and `unsafe === true`, it runs `sanitize(next)` before insertion

Example:

```js
$("#output").bindHtml(
  () => userProvidedHtml(),
  {
    unsafe: true,
    sanitize(html) {
      // Your sanitizer goes here (DOMPurify or your own strict allow-list)
      return String(html).replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "");
    }
  }
);
```

> Tip: If you always want safe behavior, don’t use `unsafe: true`. DomX’s default is intentionally strict.

---

# **4. Chainability + Return Value Rules**

DomX is designed around two predictable categories of methods:

### **A) “Action” methods return `this`**

Used for DOM mutation, events, bindings, and styling:

```js
$("#box")
  .addClass("visible")
  .css("opacity", 1)
  .text("Ready");
```

### **B) Traversal/selection methods return a new DomX**

Used to “move” your selection:

```js
$("#menu")
  .find("li")
  .closest("nav")
  .addClass("active-nav");
```

### **C) Getter-mode returns values**

Many APIs switch behavior based on whether an argument is provided.

Examples:

```js
const t = $("#box").text();     // getter: string
$("#box").text("New");          // setter: DomX

const id = $("#box").attr("id");     // getter
$("#box").attr("id", "new-id");      // setter
```

---

## **4.1 Important gotcha: `toggleClass()` is not a “toggle” without `force`**

### ✅ Confirmed: `.toggleClass(c, force)` always passes a boolean `force`

Implementation uses:

```js
el.classList.toggle(String(c), !!force)
```

So:

* `$(".x").toggleClass("on")` → `force` is `undefined` → `!!force` is `false` → class is removed
* It does **not** “flip” the class like `classList.toggle("on")` would

Correct usage:

```js
$(".x").toggleClass("on", true);   // ensure on
$(".x").toggleClass("on", false);  // ensure off
```

> Tip: For “flip behavior”, you currently need your own logic:
>
> ```js
> const el = $(".x").el;
> el && el.classList.toggle("on"); // native flip
> ```

---

# **5. The Cleanup System: Element-Owned Lifetimes**

DomX tracks cleanup functions per element using a WeakMap:

* `WeakMap<Element, Set<cleanupFn>>`

Cleanups are the foundation that makes DomX safe for:

* reactive effects
* DOM listeners
* observers and plugin-created resources

---

## **5.1 `.cleanup(fn)` and `.dispose()`**

### ✅ Confirmed API

```js
$(el).cleanup(() => {
  console.log("cleanup runs");
});
```

To run cleanups for an element **and its entire subtree**:

```js
$(el).dispose();
```

DomX’s subtree cleanup behavior:

* `dispose()` → runs cleanups for element **and all descendants**
* `runDescendantCleanups(root)` exists internally to clear only children

---

## **5.2 When does DomX automatically clean up?**

### ✅ Confirmed: Deep cleanup happens on `.remove()`

```js
$("#box").remove();
```

`.remove()` runs:

* subtree cleanup (`runTreeCleanups(el)`)
* then physically removes the element from the DOM

### ✅ Confirmed: List binding removes stale nodes with deep cleanup

When `bindList()` removes nodes that are no longer in the list:

* it runs subtree cleanups
* then removes the node

---

## **5.3 Critical distinction: “descendant cleanup” vs “root cleanup”**

DomX does **not** treat all DOM write operations the same:

### Descendant cleanups (children only)

Before overwriting contents, some operations clear only descendant cleanups:

* `.text(v)` → clears descendant cleanups **if** it had element children
* `.html(v, { unsafe })` → clears descendant cleanups before setting content
* `.bindHtml(...)` → clears descendant cleanups when overwriting content

### Root + descendant cleanups

Some operations clear **root cleanups too**:

* `.empty()` runs `runCleanups(el)` (root) and clears descendants

> Note: This means `.empty()` is a stronger teardown than `.text("")`.
>
> * Use `.text("")` if you want to replace child DOM safely but keep root-bound listeners/effects.
> * Use `.empty()` if you want a “hard reset” of that element’s lifecycle.

---

## **5.4 ⚠️ Cleanup gotcha: `.replaceWith()` doesn’t deep-dispose the replaced element**

### ✅ Confirmed: `.replaceWith()` only disposes descendant cleanups (not root)

The implementation clears descendant cleanups if there are children, but does not run `runTreeCleanups(el)` before replacing the element.

Practical impact:

* If the element being replaced has cleanups bound to itself (e.g. `bindText`, `on`, `model`), those cleanups may continue to exist unless cleaned elsewhere.

Mitigations (depending on your intent):

```js
// If you are destroying the old node intentionally:
const old = $("#box");
old.dispose();                  // explicitly stop effects/listeners
old.replaceWith("<div>New</div>", { unsafe: true });
```

Or enable DomX auto-dispose (covered later, but relevant here):

* `configureDomxAutoDispose({ enabled: true })` can dispose nodes when they leave the DOM via a MutationObserver.

> Note: Auto-dispose is optional and environment-dependent (MutationObserver required). We document it fully in a later chapter, but the existence of `.replaceWith()` makes it important to understand early.

---

# **6. Reactive Binding in DomX**

DomX’s reactive features are powered by:

```js
import { effect } from "./effect-shim.js";
```

Reactive methods create an `effect(() => { ... })`, update the DOM when dependencies change, and register a cleanup so the effect stops when the element is disposed.

---

## **6.1 Reactive APIs you’ll use most often**

### ✅ Confirmed reactive methods on `DomX.prototype`

* `.bindText(sigOrGetter)`
* `.bindHtml(getter, { unsafe, sanitize })`
* `.bindAttr(name, sigOrGetter)`
* `.bindProp(name, sigOrGetter)`
* `.bindClass(sigOrObj)`
* `.bindStyle(sigOrGetter)`
* `.show(sigOrGetter, display?)`
* `.model(signal, { parse, format }?)` (two-way)
* `.bindList(getterOrArray, opts)` (keyed list reconciliation)

---

## **6.2 Minimal reactive example: a live counter**

```html
<button id="btn">Click</button>
<div id="count"></div>

<script type="module">
  import $ from "./domx.js";
  import { signal } from "./effect-shim.js";

  const count = signal(0);

  $("#count").bindText(count);

  $("#btn").on("click", () => count.set(c => c + 1));
</script>
```

What happens:

* `bindText(count)` creates an effect that reads `count()`
* Whenever `count.set(...)` runs, the effect re-runs and updates `#count.textContent`
* If `#count` is removed via `.remove()` (or disposed via `.dispose()`), the effect is stopped

---

## **6.3 Getter functions work (not just signals)**

DomX binds to whatever `effect()` can track.

```js
let n = 0;

$("#box").bindText(() => `n is ${n}`);
```

This will only update if the getter depends on tracked reactive state. With plain variables, nothing re-triggers.

> Tip: If you want reactivity, use signals/computed from `effect-shim.js`.

---

## **6.4 Gotchas: `bindClass()` and `bindStyle()` don’t “diff” missing keys**

### ✅ Confirmed behavior

`bindClass(() => map)` toggles only keys it sees in the returned map.

That means if the map sometimes omits keys, previously-applied classes may remain.

Recommended pattern:

```js
$("#card").bindClass(() => ({
  active: isActive(),
  disabled: isDisabled(),
  loading: isLoading(),
}));
```

Same concept for `bindStyle(() => obj)`:

* It assigns style properties for keys present
* It does not remove style properties that disappear from the object later

---

# **7. The Node Conversion Model (`toNode`)**

DomX’s insert APIs accept flexible input because values are converted using `toNode(x, { unsafe, clone })`.

---

## **7.1 Conversion rules**

### ✅ Confirmed conversion behavior

| Input                        | Output node                                              |
| ---------------------------- | -------------------------------------------------------- |
| `null` / `undefined`         | `TextNode("")`                                           |
| DomX instance                | unwrapped to `.el` then treated normally                 |
| `Node`                       | returned as-is, or cloned if `clone: true`               |
| `Array`                      | `DocumentFragment` containing each converted item        |
| `string` + `unsafe !== true` | `TextNode(string)`                                       |
| `string` + `unsafe === true` | HTML parsed into `template.content` (`DocumentFragment`) |
| other types                  | stringified into a `TextNode(String(x))`                 |

---

## **7.2 Practical examples**

Append a real node:

```js
const span = document.createElement("span");
span.textContent = "Hi";

$("#box").append(span);
```

Append the “same node” into multiple targets (use `clone: true`):

```js
const badge = document.createElement("span");
badge.className = "badge";
badge.textContent = "NEW";

// Without clone, DOM would move the node between parents.
// With clone, each insert gets its own copy.
$(".card").append(badge, { clone: true });
```

Append mixed content:

```js
$("#box").append([
  "Safe text ",
  document.createElement("br"),
  " more text"
]);
```

> Note: Arrays become a `DocumentFragment`, which is efficient.

---

# **8. Core Interaction Pattern: “Select → Operate”**

DomX’s core workflow is always:

1. **Select** nodes with `$()`
2. **Refine** selection with `.find()`, `.closest()`, `.children()`, etc.
3. **Operate** using mutation / binding / event methods

ASCII mental model:

```
CSS selector / Node / NodeList
          │
          ▼
        $(...)
          │
          ▼
   DomX collection (this._ = [Element...])
          │
          ├─ Traversal → returns new DomX
          │      (find / closest / children / parent / eq)
          │
          ├─ Mutations → returns this
          │      (text / html / attr / css / addClass / append / remove)
          │
          └─ Bindings → creates effects + registers cleanup
                 (bindText / model / bindList)
```

---

# **9. Example: Simplest DomX “Hello World”**

```html
<div id="msg"></div>

<script type="module">
  import $ from "./domx.js";

  $("#msg").text("Hello World from DomX!");
</script>
```

---

# **10. Example: Fully Reactive Click Counter**

```html
<button id="btn">Click</button>
<div id="count"></div>

<script type="module">
  import $ from "./domx.js";
  import { signal } from "./effect-shim.js";

  const count = signal(0);

  $("#count").bindText(count);

  $("#btn").on("click", () => {
    count.set(v => v + 1);
  });
</script>
```

---

# **11. Bonus Concept: Layout-Safe Reads/Writes via `measure()` / `mutate()`**

DomX includes a FastDOM-like pipeline that queues:

* **layout reads** via `measure(fn)`
* **layout writes** via `mutate(fn)`

…and flushes reads before writes to reduce layout thrash.

### ✅ Confirmed behavior

* `measure(fn)` returns a Promise resolved with `fn()`’s return value
* `mutate(fn)` returns a Promise resolved with `fn()`’s return value
* Tasks are scheduled via microtask / rAF / idle depending on pipeline config
* Reads are flushed before writes for the same cycle

Example:

```js
import $ from "./domx.js";
import { measure, mutate } from "./domx.js";

const box = $("#box");

measure(() => {
  const r = box.rect();     // read layout
  return r?.width ?? 0;
}).then((w) => {
  return mutate(() => {
    box.css("width", `${w}px`);  // write layout
  });
});
```

> Tip: This pipeline becomes more important as your UI grows (animations, large lists, frequent measurements). We’ll cover configuration and events in later chapters.

---

# **Chapter 3 Summary**

You now have the DomX mental model:

* `$()` returns a **DomX collection**, a deduped list of Elements
* DomX is **safe-by-default**: strings become text unless you explicitly allow unsafe HTML
* Chainability follows predictable rules (actions return `this`, traversal returns new DomX, getters return values)
* Reactive methods are powered by `effect()` and register cleanups automatically
* Cleanup lifetimes are element-owned, with strong teardown via `.remove()` / `.dispose()`
* `measure()`/`mutate()` provide a layout-thrash-resistant scheduling path

---

Reply: **“Begin Chapter 4”** to continue.
