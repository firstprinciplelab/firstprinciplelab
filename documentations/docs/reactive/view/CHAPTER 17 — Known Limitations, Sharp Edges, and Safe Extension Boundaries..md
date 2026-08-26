# **RawNode Reactive View — `resources/assets/js/reactive/renderer/view.js` Documentation**

## **CHAPTER 17 — Known Limitations, Sharp Edges, and Safe Extension Boundaries**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter documents the places where `renderer/view.js` is intentionally small, partially implemented, or behaviorally sharp.

It answers:

* What should you **not** assume this module does?
* Which APIs are complete enough to rely on?
* Which exported features are present but have caveats?
* Where should production apps add wrappers, guards, or extension layers?

This chapter is especially useful before:

* building a larger SPA on top of this module
* exposing template syntax to other developers
* embedding RawNode Reactive View in CMS/plugin environments
* refactoring the bundled file into separate modules

---

# **2. The Most Important Limitation**

The single most important limitation is:

> **`createEffect()` does not return a disposer.**

That one fact affects:

* route mounting
* conditional rendering
* list rendering
* dynamically created views
* debugging probes
* event/resource cleanup expectations

In this module, effects can clean up **between re-runs** via `onCleanup()`, but there is no public API like:

```js
const stop = createEffect(() => {});
stop();
```

That does not exist in this build.

---

# **3. Limitation Index**

| Area              | Limitation                                     | Practical Impact                                             | Recommended Mitigation                                        |
| ----------------- | ---------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------- |
| Effects           | No disposer returned by `createEffect()`       | Effects are long-lived once created                          | Create views once; avoid dynamic effect creation in hot paths |
| `view()` SSR      | Returns transpiled markup, not evaluated HTML  | `{{ }}` / `@if` / `@foreach` are not server-evaluated        | Use `html`` ` + `renderToString()` for evaluated SSR strings  |
| Template parser   | Regex-based transpilation                      | Complex expressions can confuse parsing                      | Keep template expressions simple                              |
| `@foreach`        | Uses `reconcile()` with cloned nodes           | `addEventListener` listeners may not survive clone insertion | Use event delegation for interactive lists                    |
| `childrenOnly`    | Passed into `reconcile()`, but not implemented | Root attributes/styles may be morphed unexpectedly           | Do not rely on `childrenOnly`                                 |
| `rn-model`        | Requires dual-mode callable getter/setter      | Raw `createSignal()` tuple is not directly compatible        | Wrap signals in model accessor functions                      |
| `rn-html`         | Direct `innerHTML`, no sanitization            | XSS risk if content is untrusted                             | Sanitize externally or use `{{ }}`                            |
| `evaluate()`      | Uses `new Function()`                          | Requires trusted templates; CSP complications                | Do not evaluate user templates                                |
| HTTP cache        | Uses `opts.cache` as custom cache config       | Conflicts with Fetch’s native `cache` option                 | Strip/normalize in request interceptor                        |
| Circuit breaker   | Error/config exists, logic incomplete          | `CircuitOpenError` is not actively used by request flow      | Treat as reserved/future-facing                               |
| WebSocket clients | Minimal reconnect/queue logic                  | No auth/schema/backpressure built in                         | Add app-level validation and lifecycle handling               |

---

# **4. Template Parser Limitations**

## **4.1 `transpile()` is not a full Blade parser**

The template compiler only performs simple string replacements:

```js
{{ expr }}
@if (cond)
@endif
@foreach (list as item)
@endforeach
```

It does not parse full Blade syntax.

## **4.2 Unsupported Blade-like constructs**

These are **not implemented** in the provided module:

```blade
@else
@elseif (...)
@forelse
@empty
@switch
@case
@default
@include
@extends
@section
@yield
@component
@slot
```

Using them will leave them as literal text/markup unless another external layer processes them.

## **4.3 Safe pattern: use JavaScript expressions instead of unsupported directives**

Instead of:

```blade
@if (user)
  <p>{{ user.name }}</p>
@else
  <p>Guest</p>
@endif
```

Use one expression:

```html
<p>{{ user ? user.name : 'Guest' }}</p>
```

Or use two conditionals:

```blade
@if (user)
  <p>{{ user.name }}</p>
@endif

@if (!user)
  <p>Guest</p>
@endif
```

## **4.4 Best practice**

Keep template expressions:

* short
* valid JavaScript expressions
* free of complicated nested syntax
* backed by helpers or memos when logic grows

Prefer:

```js
const displayName = createMemo(() =>
  user() ? user().name : "Guest"
);
```

Then:

```html
<p>{{ displayName }}</p>
```

---

# **5. Expression Evaluation Boundaries**

## **5.1 Expressions are JavaScript expressions, not statement blocks**

Because the evaluator wraps expressions like this:

```js
return (expr);
```

This works:

```html
<p>{{ count() > 10 ? 'Many' : 'Few' }}</p>
```

This does not work as an expression:

```html
<p>{{ if (count() > 10) { 'Many' } }}</p>
```

## **5.2 Event handlers also expect expressions**

This works:

```html
<button @click="setCount(c => c + 1)">
  Increment
</button>
```

For multiple statements, use a function from context:

```js
function incrementAndLog() {
  setCount(c => c + 1);
  console.log("incremented");
}
```

```html
<button @click="incrementAndLog()">
  Increment
</button>
```

Or use an IIFE:

```html
<button @click="(() => { setCount(c => c + 1); console.log('incremented'); })()">
  Increment
</button>
```

## **5.3 Safe extension boundary**

If your team wants richer template expressions, do **not** patch random string cases into `evaluate()`.

Prefer adding helpers to context:

```js
const ctx = {
  formatMoney(value) {
    return `$${Number(value).toFixed(2)}`;
  }
};
```

Then:

```html
<p>{{ formatMoney(total()) }}</p>
```

This keeps expression evaluation predictable.

---

# **6. Effect Lifetime Limitations**

## **6.1 What `onCleanup()` can do**

`onCleanup(fn)` can clean up work before the **same effect re-runs**.

Example:

```js
createEffect(() => {
  const id = setInterval(() => {
    console.log("tick");
  }, 1000);

  onCleanup(() => {
    clearInterval(id);
  });
});
```

If the effect re-runs, the old interval is cleared first.

## **6.2 What `onCleanup()` cannot do in this build**

It cannot clean up an effect when a DOM node is removed, because there is no public effect disposer.

This means:

```js
const node = view(`<p>{{ count }}</p>`, { count });

document.body.append(node);
node.remove();
```

Removing the node does not automatically stop the effect created for `{{ count }}`.

## **6.3 Production-safe pattern**

Create view instances once and keep them stable.

Good:

```js
const dashboard = view(`<section>{{ count }}</section>`, { count });
outlet.append(dashboard);
```

Risky if repeated often:

```js
button.addEventListener("click", () => {
  outlet.replaceChildren(
    view(`<section>{{ count }}</section>`, { count })
  );
});
```

The risky pattern creates a fresh reactive binding every click.

---

# **7. `@if` Limitations**

## **7.1 `@if` removes DOM, not effects**

When an `@if` condition becomes false, the inserted DOM node is removed.

However, effects created inside the conditional subtree may remain alive if they were created during binding.

## **7.2 Prefer `rn-show` for frequent toggles**

For UI that appears/disappears often:

```html
<div rn-show="open">
  Menu content
</div>
```

This only toggles CSS display.

Use `@if` when:

* the subtree is large
* it should not exist in DOM when hidden
* toggles are infrequent
* you understand the effect lifetime tradeoff

## **7.3 Single-root recommendation**

If an `@if` block contains multiple root nodes, the binder wraps them in a `<div>`.

Prefer:

```blade
@if (open)
  <section>
    <h2>Panel</h2>
    <p>Content</p>
  </section>
@endif
```

Instead of:

```blade
@if (open)
  <h2>Panel</h2>
  <p>Content</p>
@endif
```

The first keeps DOM structure explicit.

---

# **8. `@foreach` Limitations**

## **8.1 `@foreach` normalizes non-arrays to empty arrays**

If the list expression does not evaluate to an array, the renderer uses:

```js
[]
```

That means this is safe before data loads:

```html
@foreach(users as $user)
  <p>{{ $user.name }}</p>
@endforeach
```

If `users()` is initially `undefined`, nothing renders.

## **8.2 Interactive list rows require care**

The list implementation builds new nodes, binds them, and then reconciles into the live container.

Because reconciliation may clone nodes, event listeners registered via `addEventListener()` may not survive the insertion path.

That matters for:

```html
@foreach(todos as $todo)
  <button @click="removeTodo($todo.id)">
    Remove
  </button>
@endforeach
```

## **8.3 Recommended production pattern: event delegation**

```html
<ul id="todos">
  @foreach(todos as $todo)
    <li :data-key="$todo.id">
      <span>{{ $todo.title }}</span>
      <button :data-id="$todo.id">Remove</button>
    </li>
  @endforeach
</ul>
```

```js
document.querySelector("#todos").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-id]");
  if (!button) return;

  removeTodo(Number(button.dataset.id));
});
```

This attaches one listener to a stable parent instead of one listener per row.

## **8.4 Always key reorderable lists**

Use one of:

```html
<li :data-key="$item.id">
<li :wire:key="$item.id">
<li :id="'item-' + $item.id">
```

The reconciler’s default key lookup supports:

* `wire:key`
* `data-key`
* `id`

---

# **9. `rn-model` Limitations**

## **9.1 `createSignal()` does not directly match `rn-model`**

`createSignal()` returns:

```js
const [read, write] = createSignal("");
```

But `rn-model` expects one function:

```js
model()       // read
model(value)  // write
```

## **9.2 Correct adapter**

```js
function toModel(get, set) {
  return function model(next) {
    if (arguments.length) {
      return set(next);
    }

    return get();
  };
}
```

Usage:

```js
const [email, setEmail] = createSignal("");
const emailModel = toModel(email, setEmail);

const form = view(`
  <label>
    Email
    <input rn-model="emailModel" />
  </label>

  <p>{{ email }}</p>
`, {
  email,
  emailModel
});
```

## **9.3 Checkbox and radio behavior**

For checkbox/radio inputs, `rn-model` reads/writes `checked`.

For other inputs, it reads/writes `value`.

## **9.4 Typed values**

`rn-model` does not parse numbers automatically.

If you need numeric state:

```js
function numberModel(get, set) {
  return function model(next) {
    if (arguments.length) {
      return set(Number(next));
    }

    return get();
  };
}
```

---

# **10. `rn-html` Limitations**

## **10.1 No sanitization**

`rn-html` writes directly to:

```js
node.innerHTML
```

This is intentionally powerful, but unsafe for untrusted content.

## **10.2 Recommended safe alternatives**

For user-controlled content:

```html
<p>{{ userComment }}</p>
```

For trusted HTML:

```html
<div rn-html="trustedHtml"></div>
```

For sanitized HTML:

```js
const safeHtml = createMemo(() => sanitizeHtml(rawHtml()));
```

```html
<div rn-html="safeHtml"></div>
```

## **10.3 Production rule**

Only use `rn-html` when at least one of these is true:

* the HTML is hardcoded by your application
* the HTML is generated by a trusted server template
* the HTML has passed through a sanitizer you trust

---

# **11. Reconciler Limitations**

## **11.1 `childrenOnly` is not implemented**

The `@foreach` path passes:

```js
{ childrenOnly: true }
```

But `reconcile()` does not read that option.

Therefore, do not assume this call only patches children.

## **11.2 Event listener cloning limitation**

`cloneNode(true)` copies DOM structure and attributes, but not listeners attached with `addEventListener()`.

The reconciler does sync selected event properties like:

* `onclick`
* `oninput`
* `onchange`
* `onkeydown`
* `onkeyup`
* `onfocus`
* `onblur`

But that does not copy listener registrations.

## **11.3 `wire:ignore` is a hard escape hatch**

If a node has:

```html
<div wire:ignore>
```

The reconciler skips morphing that node.

Use it for third-party widgets, editors, maps, charts, or manually controlled subtrees.

---

# **12. HTTP Client Limitations**

## **12.1 Circuit breaker is not fully implemented**

The module declares:

* `CircuitOpenError`
* `DEFAULT_OPTIONS.circuitBreaker`
* internal `_circuit` state

But `HTTPClient.request()` does not implement actual circuit-open logic in the provided code.

Treat this as reserved or partial.

## **12.2 Retry behavior is always exponential**

Even though these options exist:

```js
backoffStrategy
backoffFactor
```

The retry delay is computed with a hardcoded exponential formula:

```js
retryDelay * Math.pow(2, attempt - 1)
```

Do not rely on `backoffStrategy` changing behavior in this version.

## **12.3 Cache config conflicts with Fetch `cache`**

The module uses `opts.cache` for custom localStorage cache settings:

```js
cache: { prefix, ttl }
```

But Fetch also has a native `cache` option.

Because request options are spread into `fetch()`, this custom object may conflict with browser Fetch expectations.

A safe interceptor:

```js
client.useRequest(({ url, options }) => {
  if (options.cache && typeof options.cache === "object") {
    delete options.cache;
  }

  return { url, options };
});
```

## **12.4 Cache assumes JSON**

GET caching stores:

```js
await wrapper.clone().json()
```

So it is best suited for JSON APIs only.

---

# **13. Socket Limitations**

## **13.1 `RawSocket` expects packet arrays**

Incoming messages must parse as:

```js
[event, data]
```

Example:

```json
["chat:message", {"text":"Hello"}]
```

Other JSON shapes are ignored unless they match the expected array format.

## **13.2 No schema validation**

Neither `RawSocket` nor `WebSocketClient` validates payload structure beyond basic JSON parsing.

Before rendering socket data:

```js
socket.on("chat:message", (msg) => {
  if (!msg || typeof msg.text !== "string") return;

  setMessages(list => [...list, msg]);
});
```

## **13.3 Reconnect is simple**

`RawSocket` reconnects after close if `reconnectInterval` is truthy.

It does not include:

* jitter
* exponential backoff
* max retry count
* authentication refresh
* backpressure handling

Add those at the application layer if needed.

---

# **14. Safe Extension Boundaries**

## **14.1 Safe to wrap**

These are good candidates for application-level wrappers:

| Feature          | Wrapper Idea                                |
| ---------------- | ------------------------------------------- |
| `createSignal()` | add model accessor helpers                  |
| `view()`         | enforce trusted templates only              |
| `createClient()` | add auth headers, CSRF, schema validation   |
| `createSocket()` | add message validation and reconnect policy |
| `rn-html` values | sanitize before binding                     |
| `reconcile()`    | provide a stricter `getNodeKey`             |

## **14.2 Risky to patch directly**

Patch these only with tests:

| Area             | Why risky                            |
| ---------------- | ------------------------------------ |
| `transpile()`    | regex changes can corrupt markup     |
| `evaluate()`     | security-sensitive and CSP-sensitive |
| `bind()`         | one bug can break all directives     |
| `reconcile()`    | subtle DOM identity/event bugs       |
| `createEffect()` | changes affect all reactivity        |

---

# **15. Production Hardening Checklist**

Before using this module as the base of a production UI, verify:

## **15.1 Template safety**

* [ ] Templates are developer-authored.
* [ ] No user-controlled template strings are evaluated.
* [ ] `rn-html` values are trusted or sanitized.
* [ ] URL attributes are validated before binding.

## **15.2 Reactivity safety**

* [ ] Views are not created repeatedly in hot paths.
* [ ] Route nodes are cached where appropriate.
* [ ] Debug effects are removed after troubleshooting.
* [ ] `rn-model` uses dual-mode accessors.

## **15.3 List safety**

* [ ] Reorderable lists use stable keys.
* [ ] Interactive lists use event delegation where needed.
* [ ] Large lists avoid unnecessary nested reactive bindings.
* [ ] `wire:ignore` is used for third-party DOM widgets.

## **15.4 Network safety**

* [ ] HTTP responses are validated before display.
* [ ] WebSocket payloads are validated before display.
* [ ] localStorage caching is not used for sensitive data.
* [ ] HTTP cache options are normalized before `fetch()` if needed.

---

# **16. Summary**

The current `renderer/view.js` build is powerful because it is small and direct:

* templates become real DOM
* signals drive effects
* effects update specific nodes
* lists patch through reconciliation
* app utilities are included in the same module

Its sharp edges come from the same design:

* no effect disposer
* runtime expression evaluation
* direct `innerHTML`
* minimal router/socket/client abstractions
* regex-based template transforms
* clone-based reconciliation behavior

Production apps should therefore use this module with clear boundaries:

* trusted templates only
* stable views
* keyed lists
* delegated list events
* sanitized HTML
* app-level validation around network data

Used this way, RawNode Reactive View remains lightweight, predictable, and close to the browser.

---

Reply: **“Begin Chapter 18”** to continue.
