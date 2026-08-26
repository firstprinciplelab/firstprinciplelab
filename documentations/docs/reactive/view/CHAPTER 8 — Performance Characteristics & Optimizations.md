# **RawNode Reactive View — resources/assets/js/reactive/renderer/view.js Documentation**

## **CHAPTER 8 — Performance Characteristics & Optimizations**

*(Production-Grade, Enterprise-Level Documentation)*

---

> ✅ **Code-truth guarantee:** Everything in this chapter is derived directly from the behaviors implemented in `resources/assets/js/reactive/renderer/view.js`. 

---

# **1. Performance Model: What Actually Costs Time**

RawNode Reactive View (as shipped in this built module) is *not* a Virtual DOM framework. Its runtime performance is determined by three primary “cost centers”:

1. **Reactive graph work**
   Signal writes synchronously re-run subscribed effects. Work scales with how many effects are subscribed and how expensive each effect is.

2. **Expression evaluation cost** (`evaluate(expr, context)`)
   This engine dynamically evaluates string expressions using `new Function(...)`. That is powerful, but expensive when called frequently, especially if your `context` is large.

3. **DOM mutation work**

   * Direct updates (`nodeValue`, `style.display`, `setAttribute`, `innerHTML`, etc.)
   * Tree morphing through `reconcile(fromNode, toNodeOrHtml)` when used (notably by `@foreach` rendering inside `view()`).

A good mental model is:

```
signal write
   └─> re-run N effects
         ├─> evaluate string expressions (optional)
         └─> mutate DOM (often)
              └─> possibly reconcile large subtrees
```

---

# **2. Complexity Cheatsheet**

These are *practical* Big‑O costs based on the actual algorithms in this module.

## **2.1 Reactive Core (createSignal / createEffect / createMemo)**

| Operation                     | What happens                                         | Typical Cost                                     |
| ----------------------------- | ---------------------------------------------------- | ------------------------------------------------ |
| `read()` (signal getter)      | Registers dependency if inside an effect             | **O(1)**                                         |
| `write(next)` (signal setter) | Iterates subscribers and executes them               | **O(S)** where `S = #subscribers`                |
| `effect.execute()`            | Runs user cleanups, unlinks old deps, runs effect fn | **O(D + W)** where `D = #deps`, `W = work in fn` |
| `createMemo(fn)`              | A hidden effect recomputes and writes only on change | **O(D + W)** per recompute                       |

### Key performance takeaway

> **Hot path = `write()`**. Every signal update immediately walks the subscriber Set and re-runs each effect.

---

## **2.2 Store (createStore Proxy)**

| Operation                       | What happens                                       | Typical Cost                            |
| ------------------------------- | -------------------------------------------------- | --------------------------------------- |
| `store.foo` read                | Lazily creates signal for `foo` + reads it         | **O(1)** (plus Proxy overhead)          |
| `store.foo = v`                 | Writes property + writes signal → triggers effects | **O(S)** where `S = subscribers of foo` |
| Nested reads (`store.deep.a.b`) | Wraps objects via `wrap()` with WeakMap cache      | **O(1)** per level after first wrap     |

### Key performance takeaway

`createStore()` is convenient, but it adds:

* **Proxy overhead per access**
* **Reactive fan-out per property write**

---

## **2.3 View Engine (`view()` + `bind()`)**

| Operation                  | What happens                                           | Typical Cost                        |
| -------------------------- | ------------------------------------------------------ | ----------------------------------- |
| `transpile(templateStr)`   | Regex transforms Blade-like tokens                     | **O(L)** (`L = template length`)    |
| `bind(root, ctx)`          | Walks tree recursively and installs effects/listeners  | **O(N)** (`N = number of nodes`)    |
| `{{ expr }}` interpolation | Creates an effect that calls `evaluate(expr, ctx)`     | **O(E + DOM)** per rerun            |
| `rn-show="expr"`           | Effect toggles `style.display`                         | **O(E)**                            |
| `rn-html="expr"`           | Effect assigns `innerHTML`                             | **O(E + HTML parse + DOM replace)** |
| `@if(...)`                 | Effect inserts/removes cloned subtree                  | **O(E + subtree clone + DOM ops)**  |
| `@foreach(...)`            | Effect rebuilds a “to-tree” and calls `reconcile(...)` | **O(M * clone + reconcile)**        |

Where:

* `E` is expression evaluation cost (includes `new Function`)
* `M` is list length

### Key performance takeaway

`@foreach` and `rn-html` are your two biggest DOM cost multipliers.

---

## **2.4 DOM Reconciliation (`reconcile`)**

`reconcile(fromNode, toNodeOrHtml)` does a DOM morph:

* Indexes keys under `fromNode` (default key sources: `wire:key`, `data-key`, `id`)
* Walks children of the “to” tree, tries to reuse/move/update existing nodes
* Patches attributes and selected DOM properties

| Scenario                | Typical Cost                                 |
| ----------------------- | -------------------------------------------- |
| Mostly keyed children   | **O(N)** (fast path)                         |
| No keys, similar shapes | **O(N)** but more inserts/removes            |
| Large attribute sets    | **O(A)** per element (`A = attribute count`) |
| Deep trees              | **O(total nodes visited)**                   |

### Key performance takeaway

> **Keys turn DOM updates from “rebuild-ish” to “reuse-ish”.** Always key lists that reorder or update frequently.

---

# **3. Confirmed Hot Paths & Why They Matter**

## **3.1 Synchronous effect execution (no built-in batching)** ✅ Confirmed

Signal writes trigger effects immediately (subscriber loop calls `execute()` synchronously). This means:

* Doing **10 signal writes** in a row can cause **10 waves** of effect re-execution.
* Effects that write other signals can create *cascades*.

### Optimization pattern: coalesce writes in your own code

```js
const [a, setA] = createSignal(0);
const [b, setB] = createSignal(0);

createEffect(() => {
  // Runs whenever a or b changes
  console.log("sum:", a() + b());
});

// Instead of doing this many times in a loop:
setA(1);
setB(2);

// Prefer: compute next values first, then set once each (still 2 runs, but avoids intermediate churn)
const nextA = 1;
const nextB = 2;
setA(nextA);
setB(nextB);
```

> Note: This module does **not** provide a `batch()` API in this build output. If you need batching semantics, you must build it at the app layer (or rely on a different runtime build).

---

## **3.2 Effects are not disposable in this build** ✅ Confirmed

`createEffect(fn)` does not return a disposer, and no `stop()` API exists.

### Why this matters for performance

* If you create effects dynamically (especially inside list loops), CPU and memory usage can grow over time.
* DOM nodes being removed **does not automatically stop** the effects that were created for them.

> **Rule of thumb:** Only create effects in places that are created once per app lifecycle (or once per stable component instance).

---

## **3.3 `evaluate()` compiles functions dynamically** ✅ Confirmed

Every call to `evaluate(expr, context)` builds a new function via:

```js
new Function(...keys, `return (${expr});`)
```

That implies:

* Expression evaluation is **significantly more expensive** than calling a normal JS function.
* The cost scales with:

  * the size of `context` (more keys = more arguments)
  * frequency of reactivity updates
  * number of `{{ }}` / directives using expressions

### Optimization pattern: replace string expressions with computed signals

Instead of:

```html
<div>{{ user.first + " " + user.last }}</div>
```

Prefer:

```js
const fullName = createMemo(() => user.first + " " + user.last);

const tpl = `<div>{{ fullName }}</div>`;
view(tpl, { user, fullName });
```

Because in this renderer:

* if `evaluate()` returns a function, bindings will “unwrap” by calling it
* so `{{ fullName }}` becomes: compute value via `fullName()` without embedding a complex string expression

---

# **4. High-Leverage Optimization Playbook**

This section is intentionally practical: the best “performance wins per line of code” in this module.

---

## **4.1 Keep reactive fanout small**

**Goal:** each signal should have as few subscribers as possible.

### Prefer: one effect per “region”, not one effect per “pixel”

Bad (lots of effects):

```js
items.forEach((item) => {
  createEffect(() => {
    console.log(item.name());
  });
});
```

Better (one effect aggregates):

```js
createEffect(() => {
  const names = items.map(i => i.name());
  console.log(names.join(", "));
});
```

---

## **4.2 Use `rn-show` for frequent toggles; reserve `@if` for rare structural changes**

### Why

* `rn-show` only flips `style.display` → low DOM churn.
* `@if` removes/inserts entire subtrees → higher DOM churn and additional binding work.

**High-frequency UI toggles (modals, menus, spinners):** use `rn-show`.

```html
<div rn-show="isOpen">Menu</div>
```

**Rare conditions (once-per-route switches):** `@if` is fine.

---

## **4.3 Avoid `rn-html` in “live-updating” regions**

### Why

`rn-html` assigns `innerHTML`, which re-parses HTML and replaces DOM children. That’s costly, and it also tends to destroy node identity (and any browser-managed state inside).

Prefer:

* `{{ }}` text interpolation for plain text
* targeted binding via `:bind` for attributes
* `reconcile()` for structured updates

If you must use `rn-html`, keep it:

* **small**
* **infrequently changing**
* **sanitized** (also see Chapter 10 Security)

---

## **4.4 Key your list items to make `reconcile()` fast and stable**

`reconcile()` supports keys by default via:

* `wire:key`
* `data-key`
* `id`

In `@foreach`, you can bind these via `:bind` syntax.

```html
<ul>
  @foreach(users as $user)
    <li :data-key="$user.id">
      {{ $user.name }}
    </li>
  @endforeach
</ul>
```

### Why this is a performance win

* Reordering becomes “move existing nodes” instead of “delete + insert”
* Attribute patching is cheaper than reconstruction
* Less layout churn

---

## **4.5 Keep `context` small (evaluation cost scales with it)**

Because `evaluate()` builds an argument list from **every key in `context`** (and aliases `$foo` ↔ `foo`), passing huge contexts adds overhead everywhere.

Prefer:

```js
view(template, { user, ui });
```

Instead of:

```js
view(template, { user, ui, helpers, constants, config, services, utils, /* ... */ });
```

If you need a lot of helpers, nest them:

```js
view(template, { user, h: helpers });
```

Then reference them as `h.formatDate(...)`, etc.

---

## **4.6 Reuse `html\``` templates for repeated renders**

The tagged `html()` engine caches template structures in a `WeakMap` keyed by the `TemplateStringsArray`.

### Fast path

```js
const countView = (count) => html`<div>Count: ${count}</div>`;
```

As long as the template literal shape is the same, you get reuse of the cached template plan (less parsing / fewer allocations).

> Tip: If you build template strings dynamically (string concatenation), you defeat template caching and pay full parsing cost more often.

---

## **4.7 Prefer property-based event handlers if you rely on `reconcile()`**

`reconcile()` explicitly syncs these properties:

* `onclick`, `oninput`, `onchange`, `onkeydown`, `onkeyup`, `onfocus`, `onblur`
* plus `value`, `checked`

So if you are building UI that will be morphed by `reconcile()`, property event handlers survive better than `addEventListener()` listeners.

### Example: event survives via `onclick`

```js
const btn = document.createElement("button");
btn.textContent = "Click";
btn.onclick = () => console.log("clicked");

// reconcile(...) will copy onclick from "to" to "from"
```

---

## **4.8 Persisted signals: treat localStorage as a synchronous bottleneck**

`createPersistedSignal()` writes to `localStorage` on every reactive change via an effect.

This means:

* frequent updates → frequent **sync** storage writes → UI jank

### Safer pattern: persist “settled” values

Instead of persisting every keystroke in a text input, persist on blur or debounce:

```js
const [draft, setDraft] = createSignal("");
const [saved, setSaved] = createPersistedSignal("profile.bio", "");

// On input: update draft (fast)
input.addEventListener("input", (e) => setDraft(e.target.value));

// On blur: commit once (storage write)
input.addEventListener("blur", () => setSaved(draft()));
```

---

# **5. “Avoid This” List (High Impact)**

These patterns are the most common causes of performance degradation in this build:

* **Creating `createEffect()` inside frequently-called functions**

  * e.g. inside click handlers, inside timers, inside render loops

* **Using `rn-html` for frequently changing content**

  * it forces DOM replacement and HTML parsing repeatedly

* **Huge `@foreach` lists without keys**

  * causes more DOM churn and more attribute work

* **Passing giant `context` objects into `view()`**

  * increases evaluation cost across every binding

* **High-frequency persisted signals**

  * localStorage writes are synchronous and can block the main thread

---

# **6. Summary**

Performance in RawNode Reactive View is dominated by:

1. **How many effects you create** and how often signals update them
2. **How expensive your string expressions are** (`evaluate()` uses `new Function`)
3. **How much DOM you mutate**, especially via `rn-html`, `@if`, and large `@foreach` lists
4. **Whether you key list items**, enabling `reconcile()` to reuse nodes efficiently

If you want the highest performance ceiling in this module:

* use signals + memos to keep effects cheap
* use `rn-show` for frequent visibility changes
* key lists
* minimize context size
* avoid `rn-html` in reactive hot zones

---

Reply: **“Begin Chapter 9”** to continue.
