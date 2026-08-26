# **RawNode Reactive — Rawnode Reactive Directives On Bind Documentation**

## **CHAPTER 6 — Configuration & Options Deep Dive**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What “Configuration” Means in `directives-on-bind.js`**

Unlike modules that accept a single `opts` object, **this module is configured in two ways**:

1. **Global switches** (process-wide behavior)

   * `setNonBlockingMode(mode)` controls **when** DOM writes and (re)binding work is flushed.
   * `setEventDelegationRoot(root)` controls **where** delegated listeners are attached.

2. **Per-binding spec objects**

   * `ron(el, type, handlerOrSpec)` accepts a rich **event binding spec** (modifiers, delegation, `when`, debounce/throttle, etc.). 
   * `rbind(el, key, source)` is configured primarily by the **`key` string**, plus any custom binders you register. 

> Note
> This module also exposes **two plugin registries**:
>
> * Event modifiers via `registerEventModifier(name, wrap)`
> * Binding handlers via `registerBinder(matcher, binderFn)`  
>
> These registries are “configuration” too — they change global behavior for all future bindings.

---

# **2. Non-Blocking Scheduling Mode**

## **2.1 Why there’s a scheduler at all**

This module intentionally **does not mutate DOM immediately** inside reactive effects. Instead it pushes DOM work into a **global queue** and flushes that queue using a configurable scheduling strategy. 

That design gives you:

* **Batching:** multiple reactive updates collapse into fewer DOM writes
* **Responsiveness:** queue flushing has a small time budget so it can yield
* **Choice:** prioritize “fastest updates” vs “smooth frames” vs “idle time”

---

## **2.2 `setNonBlockingMode(mode)`**

### **Signature**

```js
setNonBlockingMode(mode: 'microtask' | 'raf' | 'idle'): void
```

### **Modes**

| Mode          | Default | Meaning                                   | What it uses                                   | Notes                                                                                    |
| ------------- | :-----: | ----------------------------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `'microtask'` |    ✅    | Flush as soon as the JS stack unwinds     | `queueMicrotask` (or Promise fallback)         | Lowest latency; can still run “too soon” if you’re doing lots of synchronous work        |
| `'raf'`       |         | Flush aligned to the next animation frame | `requestAnimationFrame` → then microtask flush | Great when bindings trigger layout/paint-sensitive updates                               |
| `'idle'`      |         | Flush when the browser is idle            | `requestIdleCallback` with `{ timeout: 16 }`   | Only used if `requestIdleCallback` exists; otherwise it silently falls back to microtask |

✅ Confirmed: invalid or unsupported mode values always fall back to `'microtask'`. 

---

## **2.3 The flush budget (important for tuning)**

The queue flush loop uses a **time budget**:

* If running under `requestIdleCallback`, it uses `deadline.timeRemaining()` (minimum 1ms)
* Otherwise it uses a fixed ~**7ms** budget 

If work remains after the budget, it schedules another tick.

### **Implication**

If you batch a lot of operations (e.g., many nodes binding at once), the module will **cooperatively slice** the work instead of locking the main thread.

---

## **2.4 Recommended presets**

### **Production UI (animations, smooth scrolling)**

```js
import { setNonBlockingMode } from "./directives-on-bind.js";

setNonBlockingMode("raf");
```

Best when:

* you bind lots of classes/styles
* you care about consistent frame pacing

### **Forms / low-latency interactions**

```js
setNonBlockingMode("microtask");
```

Best when:

* you want the DOM to reflect state ASAP (inputs, validation hints, etc.)

### **Background-heavy pages**

```js
setNonBlockingMode("idle");
```

> Warning
> `'idle'` only takes effect if `requestIdleCallback` exists. Otherwise it behaves like `'microtask'`. 

---

# **3. Delegation Root Configuration**

## **3.1 `setEventDelegationRoot(root)`**

### **Signature**

```js
setEventDelegationRoot(root: Document | Element | null | undefined): Document | Element | null
```

### **Behavior**

* Default root is `document` (when available). 
* Passing a falsy value resets to `document` (or `null` if `document` is unavailable). 

### **Why it matters**

Delegated listeners are attached **once per `(eventType, capture)` pair** on the chosen root, and the module dispatches to target elements by walking the composed path. 

---

## **3.2 Per-binding override: `delegateRoot`**

Even if you keep a global root, you can override per binding:

```js
ron(button, "click", {
  handler: (e) => console.log("clicked"),
  delegateRoot: document.getElementById("modal-root"),
});
```

✅ Confirmed: `delegateRoot` affects delegated listeners (`ensureDelegated(...)`) and also affects “outside” bindings (they attach to `delegateRoot || DEFAULT_ROOT`). 

---

## **3.3 Root-switching gotcha**

> Warning
> Changing the delegation root after you’ve already delegated events can leave older delegated listeners attached to the old root (this module does not expose a “remove delegated root listener” API). 
>
> Best practice: set the delegation root **once at startup**, and use per-binding `delegateRoot` for special cases.

---

# **4. Deep Dive: `ron(...)` Spec Options**

## **4.1 The spec object is normalized**

`ron(el, type, handlerOrSpec)` treats the third argument as:

* **Function** → `{ handler: fn }`
* **Signal** (via `isSignal(...)`) → `{ handler: signal }`
* **Object** → used directly as the spec 

> Warning
> ✅ Confirmed: `isSignal` is referenced as a free variable (`isSignal && isSignal(...)`). If it is not defined in the module scope at runtime, this will throw a `ReferenceError`. 
>
> Same note applies to `rxEffect(...)` (used throughout). 
>
> In the RawNode Reactive build pipeline, these are typically provided by the environment/bundle.

---

## **4.2 Full spec option table (with real defaults)**

This table describes what the module actually computes inside `attach(...)`. 

| Option                            | Type                  |   Default   | Meaning                                   | Notes                                                                             |
| --------------------------------- | --------------------- | :---------: | ----------------------------------------- | --------------------------------------------------------------------------------- |
| `handler`                         | `Function \| any`     |      —      | The event handler                         | If `handler` is a signal, it is evaluated as `handler()`                          |
| `when`                            | `any`                 |    `true`   | Enable/disable binding reactively         | If signal, uses `!!when()`                                                        |
| `delegate`                        | `boolean`             |    `true`   | Use delegation instead of direct listener | Delegation is the default path                                                    |
| `delegateRoot`                    | `Element \| Document` | global root | Overrides delegation root                 | Also used by `outside` branch                                                     |
| `once`                            | `boolean`             |   `false`   | Run once                                  | Delegated `.once` is implemented by removing the element from target set          |
| `capture`                         | `boolean`             |   `false`   | Capture phase                             | `outside` branch **forces capture=false**                                         |
| `passive`                         | `boolean`             | event-based | Passive listener                          | **Ignored for delegated listeners** (delegation uses a built-in passive list)     |
| `stop`                            | `boolean`             |   `false`   | `stopPropagation()`                       | Applies only when truthy                                                          |
| `prevent`                         | `boolean`             |   `false`   | `preventDefault()`                        | Applies only when truthy                                                          |
| `self`                            | `boolean`             |   `false`   | Only if `e.target === el`                 | Uses raw `target`, not composedPath                                               |
| `outside`                         | `boolean`             |   `false`   | Only if event originated outside `el`     | Attaches on root; uses composedPath when possible                                 |
| `key`                             | `string`              | `undefined` | Only if `e.key === key`                   | Applied only when `key` is truthy                                                 |
| `code`                            | `string`              | `undefined` | Only if `e.code === code`                 | Applied only when `code` is truthy                                                |
| `button`                          | `0 \| 1 \| 2`         | `undefined` | Only if `e.button === button`             | Applied when `button != null`                                                     |
| `meta` / `alt` / `shift` / `ctrl` | `boolean`             |   `false`   | Require modifier key pressed              | **Only “require pressed” is supported** (false does not mean “must be unpressed”) |
| `throttleMs`                      | `number`              |     `0`     | Throttle handler calls                    | Applied before debounce                                                           |
| `debounceMs`                      | `number`              |     `0`     | Debounce handler calls                    | Clears timers on detach/dispose                                                   |

✅ Confirmed: throttle is applied first, debounce second (debounce becomes the outer wrapper). 

---

## **4.3 Delegated vs direct listener behavior**

### **Delegated mode (`delegate !== false`)**

* Adds the element to a per-type `targets:Set<Element>`
* A single root listener walks the event path and dispatches when it finds target elements 

### **Direct mode (`delegate: false`)**

* Uses `el.addEventListener(type, wrapped, { passive, capture, once })` 

### **Outside mode (`outside: true`)**

* Attaches a listener on `(delegateRoot || DEFAULT_ROOT || document)`
* Always uses `{ capture: false }` regardless of `spec.capture` 

---

## **4.4 Passive option nuance**

> Warning
> ✅ Confirmed: In delegated mode, the listener is attached with
> `passive: DEFAULT_PASSIVE.has(type)` — not `spec.passive`. 
>
> That means `{ passive: false }` does not change delegation behavior.

If you truly must control passive/capture precisely for a specific binding:

* set `delegate: false` (direct)
* or use `outside: true` (root listener, but passive honored there)

---

## **4.5 Reactive enable/disable nuance**

`ron(...)` uses a reactive effect:

* It re-reads `handler` and `when`
* Then schedules `attach(handler, enabled)` through the bind queue 

> Warning
> ✅ Confirmed nuance: `attach()` calls `detach()` first, but `detach()` only clears timers and removes the internal registry entry. It does **not** proactively remove previously attached *direct* or *outside* DOM listeners until `disposeOnBind(el)` runs. 
>
> Practical impact:
>
> * Delegated mode behaves as expected (registry controls dispatch).
> * If you use `delegate: false` or `outside: true` and you frequently change `handler`/`when`, you can accumulate live listeners until disposal.

**Best practice:** keep `delegate` at its default (`true`) unless you have a specific reason not to.

---

# **5. Event Modifier Plugins**

## **5.1 Built-in modifiers**

The module defines built-ins such as `stop`, `prevent`, `self`, `outside`, `key`, `code`, `button`, `meta`, `alt`, `shift`, `ctrl`. 

## **5.2 `registerEventModifier(name, wrap)`**

### **Signature**

```js
registerEventModifier(
  name: string,
  wrap: (handler: Function, options: object, el: Element) => Function
): void
```

### **What it can do safely**

✅ Confirmed: This API can be used to **override built-in modifier behavior** by re-registering the same name (because modifiers are stored in a `Map`). 

Example: override `prevent` to also stop propagation:

```js
import { registerEventModifier } from "./directives-on-bind.js";

registerEventModifier("prevent", (h) => (e) => {
  e.preventDefault();
  e.stopPropagation();
  return h(e);
});
```

## **5.3 What it cannot do (in this implementation)**

> Warning
> ✅ Confirmed: The “plugin modifier” pass only applies modifiers whose **names exist as properties on the normalized `opt` object**. 
>
> But `opt` is constructed from a fixed list of known keys. 
>
> Therefore: **you cannot introduce entirely new modifier option keys** (like `{ oncePerSecond: true }`) without changing this module’s source.

**Use this feature for:**

* overriding built-ins
* changing semantics of existing modifier keys

---

# **6. Deep Dive: `rbind(...)` Key-Based Configuration**

`rbind(el, key, source)` is mostly configured by the **key namespace** and the value shape you feed it. 

## **6.1 Built-in key families**

| Key form           | Example                          | What it does                        | Value type                        |
| ------------------ | -------------------------------- | ----------------------------------- | --------------------------------- |
| Text shorthand     | `text` / `textContent` / `""`    | Sets `el.textContent`               | any (stringified; null → `""`)    |
| Value-like         | `value` / `checked` / `disabled` | Updates form-like properties safely | any                               |
| Class binder       | `class`                          | Diffs class sets via `classList`    | string / array / Set / object-map |
| Style binder       | `style`                          | Sets cssText or diffs properties    | string / object-map / null        |
| Dataset            | `dataset.foo`                    | Writes `el.dataset.foo`             | any (stringified; null → delete)  |
| ARIA attributes    | `aria-*`                         | Sets/removes attribute              | any (stringified; null → remove)  |
| Explicit attribute | `attr:name`                      | `setAttribute/removeAttribute`      | any (stringified; null → remove)  |
| Explicit property  | `prop:name`                      | Sets property                       | any                               |
| Default fallback   | `href`, `id`, `tabIndex`, etc.   | Property if present, else attribute | any                               |

✅ Confirmed: custom binder lookup happens **before** all built-in key logic. 

---

## **6.2 Default fallback rule: “prop if exists, else attr”**

If `key` is not a special form:

* If `key in el` → assign `el[key] = v`
* Else if `v == null` → remove attribute
* Else → `setAttribute(key, String(v))` 

> Tip
> Use explicit prefixes when correctness matters:
>
> * `prop:value` when you want property semantics even if an attribute exists
> * `attr:value` when you want attribute semantics even if a property exists

---

## **6.3 Form-value detail: selection preservation**

For `key === "value"`:

* It avoids rewriting the value if unchanged.
* If the element is focused and supports selections, it snapshots selection and restores it after value update. 

This prevents “cursor jumps” in many reactive input scenarios.

---

# **7. Custom Binder Registry**

## **7.1 `registerBinder(matcher, binderFn)`**

### **Signature**

```js
registerBinder(
  matcher: string | RegExp | ((key: string) => boolean),
  binderFn: (el: Element, key: string, getValue: () => any, ctx: any) => (void | (() => void))
): void
```

✅ Confirmed:

* binders are stored in a list
* the resolver searches from the end, so **last registered wins** 
* the binder is called as `binderFn(el, key, get, {})` (ctx is currently `{}` in this module’s direct calls) 

---

## **7.2 Overriding a built-in binder**

Since “last registered wins”, you can override `class`:

```js
import { registerBinder, rbind } from "./directives-on-bind.js";

registerBinder("class", (el, _key, get) => {
  // ultra-simple: just assign className
  const apply = () => { el.className = String(get() ?? ""); };
  apply();
  return () => {}; // disposer
});

// Uses your override, not the default classList diffing binder
rbind(document.getElementById("x"), "class", () => "a b c");
```

> Warning
> If you override built-ins, you own their performance and correctness tradeoffs.

---

## **7.3 Using binders as a “policy layer”**

A powerful real-world use is enforcing attribute safety rules.

Example: enforce safe `href` policies for `attr:href`:

```js
import { registerBinder, rbind } from "./directives-on-bind.js";

registerBinder(/^attr:href$/, (el, key, get) => {
  const name = key.slice(5); // "href"
  const apply = () => {
    const v = get();
    const href = String(v ?? "");

    // Simple policy example:
    if (/^\s*javascript:/i.test(href)) {
      el.removeAttribute(name);
    } else {
      el.setAttribute(name, href);
    }
  };

  apply();
  return () => {};
});

rbind(document.querySelector("a"), "attr:href", () => "https://example.com");
```

✅ Confirmed: because custom binder lookup runs first, this captures the binding before the built-in `attr:` handler does. 

---

# **8. Summary**

In this module, “configuration” is primarily:

* **Global scheduling policy** (`setNonBlockingMode`) for batching and responsiveness 
* **Global event delegation root** (`setEventDelegationRoot`) for where delegated listeners attach 
* **Per-event binding spec** controlling delegation, modifiers, and reactive enable/disable 
* **Key-based binding semantics** plus a “last registered wins” custom binder registry 

If you set the scheduler and delegation root once at startup, then treat `ron` and `rbind` as the stable primitives they are, you get a binding layer that is:

* composable
* low-overhead
* ergonomically “directive-like”
* cleanly disposable via `disposeOnBind(el)` 

---

Reply: **“Begin Chapter 7”** to continue.
