# **RawNode Reactive View — resources/assets/js/reactive/renderer/view.js Documentation**

## **CHAPTER 9 — Debugging & Troubleshooting**

*(Production-Grade, Enterprise-Level Documentation)*

---

> ✅ **Code-truth guarantee:** This chapter documents what the module *actually does* when things go wrong—based strictly on the implementation in `resources/assets/js/reactive/renderer/view.js`. 

---

# **1. Debugging Mindset for This Module**

RawNode Reactive View is a **direct DOM + fine-grained effects** system (no VDOM), plus a **string-expression evaluator** (`new Function`) used by `{{ }}`, `rn-*`, and Blade-like directives.

When something “doesn’t work”, you can almost always narrow it down to one of these categories:

1. **Expression issues**
   The string inside `{{ ... }}` / `rn-show="..."` / etc is either invalid JS or doesn’t resolve against your `context`.

2. **Reactivity graph issues**
   You’re not actually reading a signal inside an effect, or you accidentally created a loop by writing to a signal you also read.

3. **DOM / reconciliation issues**
   The renderer updated *a different node than you expected*, or a subtree is being skipped (e.g. `wire:ignore`), or list rendering is behaving unexpectedly due to cloning/morphing behavior.

4. **Environment issues**
   SSR vs browser differences: `view()` returns a **string** on server and a **Node/Fragment** in the browser.

The sections below give you a concrete checklist for each category. 

---

# **2. Built-In Logs You Can Rely On**

This module has **no dedicated debug mode**, but it does emit very recognizable console output in key failure paths.

## **2.1 Log/Warning Reference Table**

| Source                                | Prefix / Message Shape                                                          | When it happens                                  | What it means                                                                 |
| ------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------- |
| `evaluate(expr, context)`             | `[View] Eval Error in "{{ expr }}": …`                                          | Expression fails to compile or execute           | The expression is invalid JS, references missing names, or throws at runtime. |
| `onCleanup(fn)`                       | `onCleanup() called outside of a reactive context.`                             | You call `onCleanup()` when no effect is running | Your cleanup registration is not inside a `createEffect()` execution.         |
| `createRouter(routes)`                | `[Router] Initializing…`, `[Router] Hash changed…`, `[Router] Rendering route…` | Router activity                                  | Useful for confirming hash routing and rerenders.                             |
| `createPersistedSignal(key, initial)` | `Error parsing localStorage key "…"`, `Error saving to localStorage key "…"`    | localStorage JSON fails or quota/access fails    | Data corruption or storage blocked.                                           |
| `renderToString(component)`           | `SSR Error:`                                                                    | Component throws during SSR                      | SSR failed gracefully and returned `""`.                                      |

These are “stable” signals for debugging because they are hardcoded strings in the module. 

---

# **3. Troubleshooting Matrix**

This is the fastest path from symptom → cause → fix.

## **3.1 Symptom → Cause → Fix Table**

| Symptom                                                                                  | Likely Cause (confirmed by code)                                                                                                             | Fix (actionable)                                                                                                                            |
| ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `{{ something }}` renders blank (`""`) and you see `[View] Eval Error…`                  | `evaluate()` caught an exception and returns `""`                                                                                            | Fix the JS expression; ensure referenced names exist in `context`.                                                                          |
| `{{ $user }}` works but `{{ user }}` doesn’t (or vice versa)                             | Your context key isn’t present under either alias                                                                                            | This module auto-aliases `$x ↔ x` **only for keys present in `context`**. Add the missing key or use the correct name.                      |
| `rn-show="expr"` never shows, even when state changes                                    | Expression doesn’t read a reactive source inside the effect OR always evaluates falsy                                                        | Ensure `expr` actually reads a signal/store property, and that it returns truthy when expected.                                             |
| `rn-html="expr"` shows “wrong” content or flashes                                        | `rn-html` assigns `innerHTML` every time; it does not diff                                                                                   | Prefer `{{ }}` for text; use `rn-html` only for small, infrequent updates.                                                                  |
| `@if(condition)` doesn’t update when state changes                                       | Condition isn’t reactive (not reading signals) or always resolves the same value                                                             | Make sure the condition reads reactive values inside `evaluate()`, e.g. `isOpen()` or `state.open`.                                         |
| `@foreach(list as $item)` renders nothing                                                | `listExpr` evaluates to a non-array → it is coerced to `[]`                                                                                  | Ensure it returns an array (or a function returning an array).                                                                              |
| `@foreach` renders, but items don’t update when item fields change                       | Only the **list expression** is tracked; deep item changes don’t trigger rerender unless the list dependency changes                         | Update the list signal when items change (immutable update), or make `listExpr` read the dependent fields so the effect tracks them.        |
| Click handlers inside `@foreach` don’t fire                                              | `@event` bindings use `addEventListener`, but list rendering uses `reconcile()` which inserts **cloned nodes**—clones do not carry listeners | Use event delegation (attach one listener to the container) or avoid `@event` inside `@foreach` until reconciliation is updated.            |
| Inputs with `rn-model` don’t push changes back to state                                  | `rn-model` only calls the evaluated result if it’s a function; it expects a callable setter-like API                                         | Provide a combined getter/setter accessor function (see §5.3), not just a plain value/store prop.                                           |
| `rn-model` updates state but input doesn’t reflect state                                 | The evaluated “signal” function throws when called with no args (read attempt)                                                               | Ensure your model accessor supports reading via `fn()` and writing via `fn(next)`.                                                          |
| List layout breaks after first `@foreach` update (wrapper div appears / display changes) | `@foreach` uses a `div` container with `display: contents`, but reconciliation may overwrite styles when morphing                            | If layout matters, wrap list yourself in stable markup, or ensure your “to-tree” preserves the same style/attributes as the live container. |
| DOM subtree never updates                                                                | `wire:ignore` is present on an element that reconciliation touches                                                                           | Remove `wire:ignore` or move dynamic content outside that subtree.                                                                          |
| SSR output differs from browser output                                                   | `view()` returns **string** on server and **Node/Fragment** on client                                                                        | Treat SSR output as markup; treat client output as real DOM; do not assume the same runtime type.                                           |

All causes above are direct consequences of the implemented control flow and guards in this module. 

---

# **4. How to Inspect What’s Going On**

## **4.1 Inspect the “render type” (SSR vs Browser)** ✅ Confirmed

`view(templateStr, context)` behaves differently by environment:

* **SSR (no `document`)** → returns a **string**
* **Browser** → returns a **Node** or **DocumentFragment**

Debug check:

```js
const out = view(`<div>{{ title }}</div>`, { title: "Hello" });

console.log("view() returned:", out);
console.log("type:", typeof out, "nodeType:", out && out.nodeType);
```

Expected:

* Browser: `nodeType === 1` (Element) or `11` (DocumentFragment)
* SSR: `typeof out === "string"`

This matters a lot when you “append” the output. 

---

## **4.2 DocumentFragment gotcha (multi-root templates)** ✅ Confirmed

If your template produces multiple root nodes, `view()` returns a **DocumentFragment**.

That’s valid to append once:

```js
const frag = view(`<p>A</p><p>B</p>`, {});
document.body.appendChild(frag);
```

…but a DocumentFragment is **consumed** when inserted (its children move into the DOM). If you later try to append the same fragment again, it will appear empty.

**Fix:** wrap in a single root element if you need stable identity:

```js
const node = view(`<div><p>A</p><p>B</p></div>`, {});
document.body.appendChild(node);
```

This behavior follows directly from returning `root` vs `root.firstChild`. 

---

## **4.3 Add a “trace effect” to watch reactive values** ✅ Confirmed

There is no built-in inspector, but you can create tiny “trace effects”.

> Warning: `createEffect()` in this build does **not** return a disposer, so traces will live for the page lifetime. Remove them after debugging. 

```js
function trace(label, getter) {
  createEffect(() => {
    let v = getter();
    if (typeof v === "function") v = v(); // optional unwrap
    console.debug(`[trace] ${label}:`, v);
  });
}

// Example:
const [count, setCount] = createSignal(0);
trace("count", count);

setCount(1); // console shows updates
```

---

## **4.4 Confirm your template expressions resolve against context**

Because expressions are evaluated with `new Function(...keys)`, “missing names” are a top source of errors.

A fast check is: **log your context keys** and compare them to your template.

```js
const ctx = { user: { name: "Ada" }, $admin: true };

console.log(Object.keys(ctx)); // what evaluate() can “see”
```

Also remember:

* If `context.user` exists, `$user` is also available.
* If `context.$user` exists, `user` is also available.

This aliasing is built by `buildEvalArgs(context)`. 

---

# **5. Targeted Debug Recipes (Real Fixes)**

## **5.1 Debug expression failures (`[View] Eval Error…`)**

When you see:

```
[View] Eval Error in "{{ something }}": ...
```

Do:

1. Copy the expression (without `{{ }}`)
2. Verify it’s valid JS **inside parentheses** (because the module does `return (${expr});`)
3. Confirm every identifier exists in `context`

Example of a common failure:

```html
<div>{{ user.name }}</div>
```

…but context was:

```js
view(tpl, { $user: { name: "Ada" } });
// ✅ In this engine, 'user' will also exist because $user is present.
// If you passed neither user nor $user, it fails.
```

If the expression throws (e.g., `user.profile.name` when profile is undefined), guard it:

```html
<div>{{ user && user.profile ? user.profile.name : "" }}</div>
```



---

## **5.2 Debug `@foreach` non-updating items (immutability fix)**

If your list is reactive but item field edits don’t update the UI, it’s usually because the list expression dependency didn’t change.

Fix pattern: **replace the array** so the list dependency changes.

```js
const [users, setUsers] = createSignal([
  { id: 1, name: "Ada" },
  { id: 2, name: "Linus" }
]);

function rename(id, nextName) {
  setUsers(prev =>
    prev.map(u => u.id === id ? { ...u, name: nextName } : u)
  );
}
```

This guarantees the `@foreach` effect will see `users()` change and rerender. 

---

## **5.3 Fix `rn-model` by using a “model accessor” function** ✅ Confirmed

`rn-model` expects the evaluated expression to resolve to a **function** it can call:

* `fn()` → read current value
* `fn(next)` → write next value

A reliable adaptor for `createSignal([read, write])` is:

```js
const [name, setName] = createSignal("");

// Model accessor:
function modelName(next) {
  if (arguments.length) return setName(next);
  return name();
}

// Then:
const node = view(`<input rn-model="modelName" />`, { modelName });
document.body.appendChild(node);
```

This matches exactly how the `rn-model` implementation reads (`val = val()`) and writes (`signal(newVal)`). 

---

## **5.4 Work around `@foreach` event handler issues using event delegation** ✅ Confirmed limitation

Inside `@foreach`, nodes are reconciled through cloning/morphing, while `@click="..."` uses `addEventListener`. Cloned nodes do **not** carry listeners.

A stable workaround is to attach *one* event listener on the container and use `data-*` attributes:

```js
const [users, setUsers] = createSignal([
  { id: 1, name: "Ada" },
  { id: 2, name: "Linus" }
]);

function removeUser(id) {
  setUsers(prev => prev.filter(u => u.id !== id));
}

const tpl = `
  <div id="users">
    @foreach(users as $u)
      <button :data-id="$u.id">Remove {{ $u.name }}</button>
    @endforeach
  </div>
`;

const root = view(tpl, { users, removeUser });
document.body.appendChild(root);

// Delegation:
document.getElementById("users").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-id]");
  if (!btn) return;
  removeUser(Number(btn.dataset.id));
});
```

This avoids per-item listeners entirely. 

---

## **5.5 Debug reconciliation: keys and `wire:ignore`**

If you see DOM “jumping”, duplication, or unexpected reuse, check:

* Do list items have stable keys?
  `reconcile()` uses `wire:key`, `data-key`, or `id` by default.

* Is `wire:ignore` present?
  If present on a node, reconciliation skips that node’s subtree entirely.

Minimal keying pattern:

```html
@foreach(users as $u)
  <div :data-key="$u.id">{{ $u.name }}</div>
@endforeach
```



---

# **6. Common Mistakes Checklist**

## **6.1 Expression mistakes**

* Writing non-JS inside `{{ }}` (it must be JS expression syntax)
* Referencing variables not present in `context`
* Forgetting that the evaluator wraps expression as `return (${expr});` (so statements like `if (...)` are invalid)

## **6.2 Reactivity mistakes**

* Updating non-reactive objects and expecting the DOM to update
* Writing to a signal inside an effect that also reads that signal (can cause runaway re-execution due to synchronous subscriber execution)

## **6.3 DOM integration mistakes**

* Appending a DocumentFragment twice (second time inserts nothing)
* Expecting `rn-html` to preserve child node identity (it replaces via `innerHTML`)
* Expecting attributes bound via `:foo="expr"` to be removed when falsy (this implementation sets attributes; it does not auto-remove)

Everything above is a direct reflection of the concrete code paths in `bind()`, `createSignal()`, and `reconcile()`. 

---

# **7. Summary**

To debug RawNode Reactive View effectively:

* Trust the built-in console output (`[View] Eval Error…`, router logs, SSR errors)
* Confirm you’re in SSR (string) vs browser (Node/Fragment)
* Trace your state with small `createEffect()` “probes” (and remove them after)
* Treat `@foreach` as list-driven rerendering; deep item changes require list invalidation (immutable updates) unless your expressions explicitly read the changing fields
* Use event delegation for interactive lists when reconciliation/cloning interferes with listeners

---

Reply: **“Begin Chapter 10”** to continue.
