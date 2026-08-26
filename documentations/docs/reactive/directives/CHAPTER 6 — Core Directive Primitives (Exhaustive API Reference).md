# **RawNode Reactive — resources/assets/js/reactive/libs/directives.js Documentation**

## **CHAPTER 6 — Core Directive Primitives (Exhaustive API Reference)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter documents the **core directive primitives** exported by `directives.js`.

These primitives are **the real runtime**: they perform DOM wiring directly using RawNode Reactive’s `effect()` + signal conventions, and they register cleanups via `trackDispose()` so teardown can be handled consistently.

> Note
> ✅ Confirmed: `compile()` / `applyDirectivesTree()` currently bind **only**:
>
> * `r-on:*="methodName"` (simple per-element listeners, no modifiers)
> * `x-model="signalName"` (simple two-way binding)
>
> The primitives in this chapter (like `rmodel()`, `ron()`, `rbind()`, `rlist()`, etc.) are still **fully usable**—either:
>
> * imperatively (call them directly), or
> * via the registry (`applyDirectiveAttr()`), if you mount attributes yourself.

---

# **2. Core Primitive Export Table**

| Export                                                 | Type     | Purpose                                                                            | Stable?                                     |
| ------------------------------------------------------ | -------- | ---------------------------------------------------------------------------------- | ------------------------------------------- |
| `rif(el, source)`                                      | function | Conditional insertion/removal using comment anchors (`r-if` primitive).            | ✅ Confirmed (with teardown caveat)          |
| `rshow(el, source)`                                    | function | Show/hide by toggling `style.display` (`r-show` primitive).                        | ✅ Confirmed                                 |
| `rmodel(el, sig, opts?)`                               | function | Full-featured two-way binding for inputs/selects/textarea (`r-model` primitive).   | ✅ Confirmed                                 |
| `rlist(anchorParent, spec, anchorPair?)`               | function | Keyed list rendering with chunked DOM work (`r-for` / list primitive).             | ✅ Confirmed (with ordering/cleanup caveats) |
| `ron(el, type, handler, opts?)`                        | function | Event binding with delegated default + modifier support (`r-on` primitive).        | ✅ Confirmed                                 |
| `rbind(el, key, src)`                                  | function | Bind text/html/class/style/attrs/props, safe HTML by default (`r-bind` primitive). | ✅ Confirmed                                 |
| `htmlUnsafe(html)`                                     | function | Mark a string as trusted HTML for `rbind(..., "innerHTML", ...)`.                  | ✅ Confirmed                                 |
| `rlink(el, router, path, opts?)`                       | function | SPA-friendly link interception (non-intrusive).                                    | ✅ Confirmed                                 |
| `rprefetch(el, router, path, policy?)`                 | function | Router prefetch helper (hover / visible / immediate).                              | ✅ Confirmed                                 |
| `rifLegacy / rshowLegacy / rmodelLegacy / rlistLegacy` | aliases  | Back-compat aliases of the primitives.                                             | ✅ Confirmed                                 |

---

# **3. `rif(el, source)` — Conditional DOM (`r-if`)**

## **3.1 Signature**

```js
rif(el, source)
```

### **Parameters**

| Param    | Type               | Required | Meaning                                                                                                       |
| -------- | ------------------ | :------: | ------------------------------------------------------------------------------------------------------------- |
| `el`     | `Element`          |     ✅    | The element that will be conditionally inserted/removed. Must already have a parent for anchors to be placed. |
| `source` | `any \| () => any` |     ✅    | Truthy/falsey value or getter (signal/getter function recommended).                                           |

### **Return value**

```ts
{
  anchors: { start: Comment, end: Comment },
  attachNested: (compileFn: Function, ctx: any) => void
}
```

* `anchors.start` / `anchors.end` are comment markers inserted where `el` used to be.
* `attachNested(compileFn, ctx)` runs `compileFn(el, ctx)` **at most once** (it does not auto-run on insertion).

### **What it does**

* Creates two comment anchors:

  * `"r-if:start"`
  * `"r-if:end"`
* Inserts them around `el`’s original position
* Removes `el` from the DOM initially
* Starts an `effect()` that:

  * inserts `el` before the end anchor when `!!source` is true
  * removes `el` when false

### **Side effects**

* Mutates DOM structure (inserts comment nodes, physically removes/inserts `el`)
* Registers a reactive effect tied to `el` via internal cleanup tracking

### **Runtime environment**

* **Browser-only** (uses `document.createComment`, DOM insertion/removal)

---

## **3.2 Teardown Caveat (Important)**

`rif()` tracks its reactive disposer on the **element `el`**, not on the anchors.

If you “unmount the region” while the condition is **false** (so `el` is currently detached), disposing the parent DOM subtree will **not** necessarily dispose the `rif()` effect, because `el` is not in the subtree at that moment.

> Warning
> **Best practice:** always retain a reference to `el` (or your own disposer wrapper) and explicitly tear down when you abandon the conditional region:
>
> * call `disposeNode(el)` (recommended), or
> * ensure `el` is inserted before you dispose the subtree

---

## **3.3 Examples**

### **Example A — Minimal conditional show/hide**

```html
<div id="app">
  <button id="toggle">Toggle</button>
  <div id="panel">I appear/disappear (real DOM insert/remove)</div>
</div>

<script type="module">
  import { signal } from "./reactivity.js";
  import { rif, disposeNode } from "./directives.js";

  const on = signal(true);

  const toggle = document.getElementById("toggle");
  const panel = document.getElementById("panel");

  const ctl = rif(panel, on);

  toggle.addEventListener("click", () => on.set(v => !v));

  // Optional teardown demo:
  // disposeNode(panel); // stops the rif() effect safely
</script>
```

### **Example B — Compile nested directives once**

`attachNested()` exists so an external compiler can bind directives inside `el` once.

```js
import { rif } from "./directives.js";
import { compile } from "./directives.js"; // NOTE: compile() is limited (r-on:* + x-model)

const ctl = rif(panelEl, visibleSignal);

// Bind nested directives once (even if panel is currently detached)
ctl.attachNested(compile, ctx);
```

> Note
> `attachNested()` does not “wait until visible.” It simply ensures `compileFn()` runs once.

---

# **4. `rshow(el, source)` — Display Toggling (`r-show`)**

## **4.1 Signature**

```js
rshow(el, source)
```

### **Parameters**

| Param    | Type               | Required | Meaning                                   |
| -------- | ------------------ | :------: | ----------------------------------------- |
| `el`     | `HTMLElement`      |     ✅    | Element whose `style.display` is toggled. |
| `source` | `any \| () => any` |     ✅    | Truthy/falsey value or getter.            |

### **What it does**

* Captures the element’s initial `el.style.display` as `prev`
* Runs an `effect()` that sets:

  * `el.style.display = prev || ""` when truthy
  * `el.style.display = "none"` when falsey

### **Side effects**

* Mutates `el.style.display`

### **Runtime**

* Browser-only (DOM + `style`)

---

## **4.2 Examples**

### **Example A — Toggle visibility**

```js
import { signal } from "./reactivity.js";
import { rshow } from "./directives.js";

const open = signal(true);
rshow(document.getElementById("panel"), open);
```

### **Example B — Restore original display style**

```html
<div id="panel" style="display: inline-block;">Inline block panel</div>

<script type="module">
  import { signal } from "./reactivity.js";
  import { rshow } from "./directives.js";

  const open = signal(false);
  rshow(document.getElementById("panel"), open);

  // When open becomes true, display is restored to "inline-block"
  setTimeout(() => open.set(true), 1000);
</script>
```

> Gotcha
> `rshow()` restores the **initial** `style.display` value captured at bind time. If you later change `style.display` manually, `rshow()` will still restore the original captured value.

---

# **5. `rmodel(el, sig, opts?)` — Two-Way Binding (`r-model`)**

`rmodel()` is the “full” model directive primitive. Compared to the legacy `x-model` scanner, it adds:

* `<select>` (including `multiple`)
* `<textarea>`
* IME composition safety
* `trim`, `number`, `lazy`, `debounce`, `parse`
* caret preservation for text inputs

---

## **5.1 Signature**

```js
rmodel(el, sig, opts = {})
```

### **Parameters**

| Param  | Type                                                           | Required | Meaning                                                                |
| ------ | -------------------------------------------------------------- | :------: | ---------------------------------------------------------------------- |
| `el`   | `HTMLInputElement \| HTMLTextAreaElement \| HTMLSelectElement` |     ✅    | The form control.                                                      |
| `sig`  | `function \| any`                                              |     ✅    | Ideally a **signal-like function**: callable getter with `.set(next)`. |
| `opts` | `object`                                                       |     ❌    | Coercion + commit behavior options.                                    |

### **Options**

| Option     | Type                  |     Default | Meaning                                         | Notes                                                         |
| ---------- | --------------------- | ----------: | ----------------------------------------------- | ------------------------------------------------------------- |
| `trim`     | `boolean`             |     `false` | Trim strings before committing to state.        | Only affects string input values.                             |
| `number`   | `boolean`             |     `false` | Convert to `Number(...)` when possible.         | Uses `Number.isFinite`; non-finite values remain unchanged.   |
| `lazy`     | `boolean`             |     `false` | Only commit on `change` (not on every `input`). | Useful for large forms.                                       |
| `debounce` | `number \| undefined` | `undefined` | Delay commits by N ms (input-driven).           | A pending timeout is **not cleared on cleanup** (see gotcha). |
| `parse`    | `(v:any) => any`      | `undefined` | Custom transform before `.set()`.               | Errors are swallowed (won’t throw).                           |

### **Return value**

* `void` (it wires effects/listeners and tracks cleanup internally)

---

## **5.2 Behavior Details (Confirmed)**

### **State → View**

A reactive `effect()` writes the signal value into the element:

* checkbox → `el.checked = !!v`
* radio → `el.checked = String(v) === String(el.value)`
* select multiple + array value → selects matching options
* select single → sets `el.value`
* text-ish inputs / textarea → sets `el.value` and attempts to preserve caret

### **View → State**

Listeners (capture phase) are attached:

* `"input"` → commits unless `lazy === true`
* `"change"` → always commits
* `"compositionstart"` / `"compositionend"` → IME-safe commits

The commit path:

* reads from the element
* applies `trim` → `number` → `parse`
* calls `sig.set(next)` only if:

  * `sig` is callable **and**
  * `sig.set` exists **and**
  * `next !== current`

---

## **5.3 Examples**

### **Example A — Text input with trim + debounce**

```html
<input id="q" placeholder="Search…" />
<pre id="out"></pre>

<script type="module">
  import { signal, effect } from "./reactivity.js";
  import { rmodel } from "./directives.js";

  const q = signal("");

  rmodel(document.getElementById("q"), q, { trim: true, debounce: 200 });

  effect(() => {
    document.getElementById("out").textContent = "q = " + JSON.stringify(q());
  });
</script>
```

### **Example B — `<select multiple>` binding to an array**

```html
<select id="tags" multiple size="4">
  <option value="js">JavaScript</option>
  <option value="ui">UI</option>
  <option value="perf">Perf</option>
  <option value="dx">DX</option>
</select>

<pre id="out"></pre>

<script type="module">
  import { signal, effect } from "./reactivity.js";
  import { rmodel } from "./directives.js";

  const tags = signal(["ui", "dx"]);

  rmodel(document.getElementById("tags"), tags);

  effect(() => {
    document.getElementById("out").textContent = JSON.stringify(tags(), null, 2);
  });
</script>
```

---

## **5.4 Gotchas & Edge Cases**

> Warning — Debounce teardown
> `rmodel()` uses `setTimeout()` for debouncing but does **not** clear a pending timeout during cleanup.
> If you unmount quickly, a delayed commit may still run once.

> Note — Array identity for multi-select
> Multi-select reads produce a **new array** each commit. With strict equality checks, this means the signal will typically update on each commit even if the contents are the same.

---

# **6. `rlist(anchorParent, spec, anchorPair?)` — Keyed Lists (`r-for`)**

`rlist()` renders and reorders nodes between two anchors, using a keyed map.

It is designed to:

* create missing nodes
* remove stale nodes
* reorder nodes without blocking the main thread (chunked insertion/moves)

---

## **6.1 Signature**

```js
rlist(anchorParent, spec, anchorPair?)
```

### **Parameters**

| Param          | Type                                              | Required | Meaning                                                                             |
| -------------- | ------------------------------------------------- | :------: | ----------------------------------------------------------------------------------- |
| `anchorParent` | `Node`                                            |     ✅    | Parent container where anchors/items live.                                          |
| `spec`         | `object`                                          |     ✅    | List spec: `{ each, key, render }`.                                                 |
| `anchorPair`   | `{ start?: Comment, end?: Comment } \| undefined` |     ❌    | Provide existing anchors, or omit to auto-create and append them to `anchorParent`. |

### **`spec` options**

| Field    | Type                                                | Required | Meaning                              | Notes                                              |
| -------- | --------------------------------------------------- | :------: | ------------------------------------ | -------------------------------------------------- |
| `each`   | `any[] \| () => any[]`                              |     ✅    | Array or getter producing the array. | Signals are fine because they’re callable.         |
| `key`    | `(item:any, index:number) => string \| number`      |     ✅    | Key function used for identity.      | Keys are stringified internally via `String(...)`. |
| `render` | `(item:any, index:number) => Node \| string \| any` |     ✅    | Produce a node for an item.          | Non-nodes become text nodes via `String(...)`.     |

### **Return value**

```ts
{ start: Comment, end: Comment, dispose: () => void }
```

* `start` / `end` anchors mark the rendered region
* `dispose` is the `effect()` disposer (stop function)

### **Throws**

* If `spec.key` or `spec.render` aren’t functions:

```js
throw new Error("[r-for] 'key' and 'render' functions are required");
```

---

## **6.2 Cleanup Responsibilities (Very Important)**

`rlist()`:

* tracks its reactive effect disposer on the **end comment anchor**
* removes stale nodes via `node.remove()` but does **not** call `disposeNode(node)` for removed nodes

> Warning
> If your rendered item nodes contain their own effects/listeners (directives, observers, etc.), you are responsible for disposing them when an item is removed—either:
>
> * by enabling DomX auto-dispose for elements, or
> * by wrapping `render()` so it registers disposal, or
> * by custom list logic that calls `disposeNode(node)` before removal.

**Always** call the returned `dispose()` when you abandon the whole list:

```js
const ctl = rlist(parent, spec);
// later:
ctl.dispose();
```

---

## **6.3 Examples**

### **Example A — Minimal keyed list**

```html
<ul id="list"></ul>
<button id="add">Add</button>
<button id="shuffle">Shuffle</button>

<script type="module">
  import { signal } from "./reactivity.js";
  import { rlist } from "./directives.js";

  const items = signal([
    { id: 1, name: "A" },
    { id: 2, name: "B" },
    { id: 3, name: "C" }
  ]);

  const ul = document.getElementById("list");

  const ctl = rlist(ul, {
    each: items,
    key: (it) => it.id,
    render: (it) => {
      const li = document.createElement("li");
      li.textContent = it.name + " (#" + it.id + ")";
      return li;
    }
  });

  document.getElementById("add").addEventListener("click", () => {
    items.set(arr => arr.concat({ id: Date.now(), name: "New" }));
  });

  document.getElementById("shuffle").addEventListener("click", () => {
    items.set(arr => arr.slice().reverse());
  });

  // later:
  // ctl.dispose();
</script>
```

### **Example B — Chunk-friendly updates for large arrays**

```js
import { signal } from "./reactivity.js";
import { rlist, setDirectiveSchedulerPolicy } from "./directives.js";

setDirectiveSchedulerPolicy({ mode: "raf", budgetMs: 6 });

const big = signal(Array.from({ length: 2000 }, (_, i) => ({ id: i, label: "Row " + i })));

const ctl = rlist(document.getElementById("host"), {
  each: big,
  key: (it) => it.id,
  render: (it) => {
    const div = document.createElement("div");
    div.textContent = it.label;
    return div;
  }
});
```

---

## **6.4 Known Behavior Caveat: Reorder Loop Inserts “Before End”**

The current reorder step constructs operations by iterating `nextKeys` from **end → start**, then inserts/moves nodes using:

```js
parent.insertBefore(node, endAnchor)
```

This is the exact code path in the module today.

> Warning
> In list implementations, inserting everything “before end” while iterating from last → first can produce reversed ordering when many nodes are moved.
> If you observe unexpected ordering, treat it as a current implementation detail and consider either:
>
> * rendering in reversed order intentionally, or
> * constraining updates so the list isn’t fully “moved” each pass, or
> * using a higher-level list renderer in the framework that wraps/fixes this behavior.

(Chapter 9 includes troubleshooting patterns for this.)

---

# **7. `ron(el, type, handler, opts?)` — Events (`r-on`)**

`ron()` provides a richer event system than the legacy `r-on:*` scanner:

* **Delegated** by default (single document listener per event type)
* Modifiers: `self`, `outside`, `prevent`, `stop`, `stopImmediate`, etc.
* Key filters: `enter`, `esc`, arrows, `tab`, etc.
* Direct wiring supported via modifiers (`capture`, `once`, `window`, `document`, `passive`)

---

## **7.1 Signature**

```js
ron(el, type, handler, opts = {})
```

### **Parameters**

| Param     | Type                     | Required | Meaning                                                               |
| --------- | ------------------------ | :------: | --------------------------------------------------------------------- |
| `el`      | `Element`                |     ✅    | Element that owns the handler (and determines “outside/self” checks). |
| `type`    | `string`                 |     ✅    | Event type (e.g. `"click"`, `"keydown"`).                             |
| `handler` | `(event: Event) => void` |     ✅    | Handler called as `handler.call(el, event)`.                          |
| `opts`    | `{ mod?: object }`       |     ❌    | Modifier bag (see below).                                             |

### **Return value**

* `() => void` — unsubscribes this handler (removes from delegation table or removes direct listener)

---

## **7.2 Modifier Table (`opts.mod`)**

All modifiers live under `opts.mod`.

| Modifier                    | Type    | Default | Effect                                                   |
| --------------------------- | ------- | ------: | -------------------------------------------------------- |
| `prevent`                   | boolean |   false | Calls `event.preventDefault()` (see passive caveat).     |
| `stop`                      | boolean |   false | Calls `event.stopPropagation()`.                         |
| `stopImmediate`             | boolean |   false | Calls `event.stopImmediatePropagation()`.                |
| `self`                      | boolean |   false | Only trigger when `event.target === el`.                 |
| `outside`                   | boolean |   false | Only trigger when event target is **outside** `el`.      |
| `once`                      | boolean |   false | Auto-unsubscribe after first run.                        |
| `capture`                   | boolean |   false | Forces direct listener on `el` with `{ capture: true }`. |
| `passive`                   | boolean |   false | Forces direct listener with `{ passive: true }`.         |
| `window`                    | boolean |   false | Bind directly on `window` instead of delegation.         |
| `document`                  | boolean |   false | Bind directly on `document` instead of delegation.       |
| `enter / esc / space / tab` | boolean |   false | Key filter: only fire when the pressed key matches.      |
| `up / down / left / right`  | boolean |   false | Key filter: arrow keys only.                             |

### **Delegated vs Direct Binding Rules**

* If any of these are true: `window`, `document`, `capture`, `once`, or `passive === true`
  → **direct listener** is used (`addEventListener` on `el`/`window`/`document`).
* Otherwise
  → **delegated listener** is used (single document listener + per-element handler registry).

---

## **7.3 Passive Delegation Caveat (`prevent` modifier)**

Delegated root listeners are installed as:

```js
document.addEventListener(type, rootHandler, { passive: true })
```

> Warning
> Because the delegated root listener is **passive**, `preventDefault()` is not reliable in delegated mode (browsers ignore it for passive listeners).
> If you need `prevent`, force **direct binding**, e.g. by setting `capture: true`.

---

## **7.4 Examples**

### **Example A — Delegated click handler (default)**

```js
import { ron } from "./directives.js";

const btn = document.getElementById("save");

const off = ron(btn, "click", (e) => {
  console.log("clicked", this === btn); // true
});

// later:
off();
```

### **Example B — Outside click (delegated)**

```html
<div id="modal" style="border:1px solid #ccc; padding:12px;">
  Modal content
</div>

<script type="module">
  import { ron } from "./directives.js";

  const modal = document.getElementById("modal");

  ron(modal, "click", () => {
    console.log("clicked outside modal → close");
  }, { mod: { outside: true } });
</script>
```

### **Example C — Keydown: Enter + prevent (force direct binding)**

```js
import { ron } from "./directives.js";

const input = document.getElementById("q");

ron(input, "keydown", (e) => {
  console.log("enter pressed");
}, { mod: { enter: true, prevent: true, capture: true } });
```

> Note
> Key modifiers are combined with **AND semantics** in the current implementation. In practice, you usually want only one (e.g. `.enter`).

---

# **8. `rbind(el, key, src)` + `htmlUnsafe(html)` — Binding (`r-bind`)**

`rbind()` is the safe, reactive binding primitive for DOM properties and attributes.

It is **safe by default**:

* HTML is escaped unless you explicitly wrap it with `htmlUnsafe()`.

---

## **8.1 Signature**

```js
rbind(el, key, src)
htmlUnsafe(html)
```

### **Parameters**

| Param | Type               | Required | Meaning                                                                            |
| ----- | ------------------ | :------: | ---------------------------------------------------------------------------------- |
| `el`  | `HTMLElement`      |     ✅    | Target element.                                                                    |
| `key` | `string`           |     ✅    | What to bind (`textContent`, `innerHTML`, `class`, `style`, or any prop/attr key). |
| `src` | `any \| () => any` |     ✅    | Value or getter (signal/getter recommended).                                       |

### **Return value**

* `void`

---

## **8.2 Supported `key` semantics (Confirmed)**

### **Text**

* `key === "text"` or `"textContent"` → assigns `el.textContent`

### **HTML (safe by default)**

* `key === "html"` or `"innerHTML"`:

  * if `value.__htmlUnsafe === true` → assigns `el.innerHTML = value.html`
  * else → assigns `el.textContent = escapeHtml(String(value))`

### **Class**

* `key === "class"` or `"className"`:

  * object form `{ active: true, disabled: false }` toggles per key
  * array form `["a", "b"]` becomes `"a b"`
  * string form `"a b c"` is normalized

### **Style**

* `key === "style"`:

  * falsy → removes `style` attribute
  * string → sets `style=""` directly
  * object → `style.setProperty(k, v)`; removes property when `null/false`

### **Props vs attrs**

* If `key in el`:

  * tries setting as property `el[key] = v`
  * on failure: falls back to attribute set/remove
* If not:

  * `null/undefined/false` → `removeAttribute(key)`
  * `true` → `setAttribute(key, "")`
  * other → `setAttribute(key, String(v))`

---

## **8.3 Examples**

### **Example A — Bind textContent to a signal**

```js
import { signal } from "./reactivity.js";
import { rbind } from "./directives.js";

const count = signal(0);

rbind(document.getElementById("out"), "textContent", () => "Count: " + count());

setInterval(() => count.set(v => v + 1), 1000);
```

### **Example B — Safe HTML vs unsafe HTML**

```html
<div id="safe"></div>
<div id="unsafe"></div>

<script type="module">
  import { signal } from "./reactivity.js";
  import { rbind, htmlUnsafe } from "./directives.js";

  const msg = signal("<b>Hello</b> & welcome!");

  // SAFE: escaped into textContent
  rbind(document.getElementById("safe"), "innerHTML", msg);

  // UNSAFE: explicitly injected as HTML
  rbind(document.getElementById("unsafe"), "innerHTML", () => htmlUnsafe(msg()));
</script>
```

> Warning
> `htmlUnsafe()` is an explicit XSS escape hatch. Only use it with trusted/sanitized HTML.

---

# **9. Router Helpers: `rlink()` and `rprefetch()`**

These are small helpers for SPA-like navigation patterns **without hijacking normal browser behavior**.

---

## **9.1 `rlink(el, router, path, opts?)`**

### **Signature**

```js
rlink(el, router, path, opts = {})
```

### **Parameters**

| Param          | Type                           | Required | Meaning                                            |
| -------------- | ------------------------------ | :------: | -------------------------------------------------- |
| `el`           | `HTMLAnchorElement \| Element` |     ✅    | Element to intercept clicks on (usually `<a>`).    |
| `router`       | `object`                       |     ✅    | Must expose `router.navigate(href, { replace })`.  |
| `path`         | `string`                       |     ✅    | The href/path to navigate to.                      |
| `opts.replace` | `boolean`                      |     ❌    | If true, calls `navigate(..., { replace: true })`. |

### **Behavior (Confirmed)**

* Ignores clicks with modifier keys: meta/cmd, ctrl, shift, alt
* Ignores when `el.target` exists and isn’t `"_self"`
* Calls `event.preventDefault()`
* Calls `router.navigate(href, { replace })`

### **Example**

```js
import { rlink } from "./directives.js";

const router = {
  navigate(href, { replace } = {}) {
    console.log("navigate", href, replace);
    history[replace ? "replaceState" : "pushState"]({}, "", href);
  }
};

rlink(document.getElementById("settingsLink"), router, "/settings", { replace: false });
```

---

## **9.2 `rprefetch(el, router, path, policy?)`**

### **Signature**

```js
rprefetch(el, router, path, policy = "hover")
```

### **Parameters**

| Param    | Type                                  | Required | Meaning                                       |
| -------- | ------------------------------------- | :------: | --------------------------------------------- |
| `el`     | `Element`                             |     ✅    | Element that triggers prefetch behavior.      |
| `router` | `object`                              |     ✅    | Must expose `router.prefetch(href): Promise`. |
| `path`   | `string`                              |     ✅    | Path/href to prefetch.                        |
| `policy` | `"hover" \| "immediate" \| "visible"` |     ❌    | When to prefetch.                             |

### **Behavior (Confirmed)**

* If router has no `prefetch`, it returns immediately.
* `policy === "immediate"`:

  * schedules `router.prefetch(href)` using module scheduler (`_schedule`)
* `policy === "hover"`:

  * prefetch on `mouseenter` and `focus`
  * optional cancel hooks exist but are no-ops in this module
* `policy === "visible"`:

  * uses `IntersectionObserver` if available
  * prefetch when element becomes visible, then unobserves

### **Example A — Hover prefetch**

```js
import { rprefetch } from "./directives.js";

const router = {
  prefetch(href) { return fetch(href, { method: "GET" }); }
};

rprefetch(document.getElementById("settingsLink"), router, "/settings", "hover");
```

### **Example B — Visible prefetch (IntersectionObserver)**

```js
import { rprefetch } from "./directives.js";

const router = {
  prefetch(href) { return fetch(href, { method: "GET" }); }
};

rprefetch(document.getElementById("cta"), router, "/pricing", "visible");
```

> Note
> If `IntersectionObserver` is not available, `"visible"` does nothing in the current implementation.

---

# **10. Chapter Summary**

You now have the authoritative reference for `directives.js` core primitives:

* `rif()` for true DOM insert/remove conditionals (anchors + effect)
* `rshow()` for display toggling
* `rmodel()` for robust two-way binding (IME-safe, select-multiple, debounce, coercions)
* `rlist()` for keyed lists with chunked scheduling (with clear cleanup responsibilities)
* `ron()` for delegated events with modifiers and key filters (with a passive delegation caveat)
* `rbind()` + `htmlUnsafe()` for safe bindings (escape-by-default HTML)
* `rlink()` / `rprefetch()` for router-friendly navigation

Next chapter moves from “what each primitive does” into **Configuration & Options Deep Dive**:

* recommended scheduler presets
* modifier strategy (events + model)
* safe teardown patterns for anchor-based primitives
* production-grade defaults

---

Reply: **“Begin Chapter 7”** to continue.
