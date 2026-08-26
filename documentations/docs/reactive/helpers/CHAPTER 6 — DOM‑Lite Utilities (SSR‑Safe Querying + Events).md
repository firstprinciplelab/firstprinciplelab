# **RawNode Reactive — `resources/assets/js/reactive/libs/helpers.js` Documentation**

## **CHAPTER 6 — DOM‑Lite Utilities (SSR‑Safe Querying + Events)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

The “DOM‑lite” section of `helpers.js` gives you a **minimal DOM convenience layer** that stays **safe in SSR / non‑DOM environments** by guarding access to `document` and common DOM APIs.

These helpers are intentionally tiny—but they solve a big practical problem:

* You want to write shared code that can run in:

  * **Browsers** (DOM available)
  * **SSR / Node** (no DOM)
  * **Test environments** (sometimes partial DOM)
* …without adding dependency-heavy DOM shims or littering code with `if (typeof document !== "undefined")` checks everywhere.

✅ Confirmed exports in this chapter: `hasDoc`, `qs`, `qsa`, `on`, `off`, `delegate`. 

---

# **2. What Problem Does This DOM‑Lite Layer Solve?**

## **2.1 The “DOM is missing” crash**

In SSR, even touching `document` can throw at import time.

✅ `helpers.js` handles this by taking a snapshot boolean at module load:

* `HAS_DOC = typeof document !== "undefined" && !!document`

…and every DOM-lite method gates itself behind that. 

## **2.2 Predictable cleanup**

Event listeners and delegated handlers should be easy to detach.

✅ `on()` and `delegate()` both return **cleanup functions** (unsubscribe callbacks). 

## **2.3 Ergonomic querying**

Native DOM querying is fine, but you often want:

* “return `null` / `[]` if DOM isn’t available”
* convert NodeLists into real arrays (`qsa()`)

✅ That’s exactly what `qs()` and `qsa()` do. 

---

# **3. Mental Model**

The mental model is simple:

1. **DOM detection is a snapshot** taken once when the module is imported.
2. If `HAS_DOC` is false:

   * querying returns safe empties (`null` / `[]`)
   * event binding returns a safe cleanup function (or no-ops)
3. If `HAS_DOC` is true:

   * these helpers forward to native DOM APIs with minimal wrapping.

### ASCII flow

```
import helpers.js
    |
    v
HAS_DOC = (document exists?)
    |
    +-- false --> qs() => null, qsa() => [], on() => noop cleanup, delegate() => noop cleanup
    |
    +-- true  --> call native DOM APIs (querySelector, addEventListener, matches, ...)
```

> Warning
> Because `HAS_DOC` is computed **at import time**, adding a DOM shim *after* importing `helpers.js` will not change the behavior of `hasDoc()`/`qs()`/etc. Load shims before importing. ✅ Confirmed by snapshot pattern. 

---

# **4. API Reference**

## **4.1 Exports table (DOM‑lite)**

| Export     | Type     | Purpose                                                  | Stable?     |
| ---------- | -------- | -------------------------------------------------------- | ----------- |
| `hasDoc`   | function | Returns whether `document` was present at import time    | ✅ Confirmed |
| `qs`       | function | SSR-safe `querySelector`                                 | ✅ Confirmed |
| `qsa`      | function | SSR-safe `querySelectorAll` returning a real array       | ✅ Confirmed |
| `on`       | function | SSR-safe `addEventListener`, returns cleanup             | ✅ Confirmed |
| `off`      | function | SSR-safe `removeEventListener`                           | ✅ Confirmed |
| `delegate` | function | SSR-safe event delegation (capture + passive by default) | ✅ Confirmed |



---

## **4.2 `hasDoc()`**

### Signature

```js
hasDoc() => boolean
```

### Behavior

Returns the module’s internal `HAS_DOC` snapshot boolean.

### Return value

* `true` when `document` existed at import time
* `false` otherwise

### Side effects

None.

### Throws

Never (in normal environments).

### Runtime environment

* ✅ SSR-safe

### Examples

#### Example A — Guard browser-only code

```js
import { hasDoc } from "./helpers.js";

if (hasDoc()) {
  document.body.classList.add("hydrated");
}
```

#### Example B — Feature gating in shared libraries

```js
import { hasDoc } from "./helpers.js";

export function maybeBindClick(el, handler) {
  if (!hasDoc()) return () => {};
  el.addEventListener("click", handler);
  return () => el.removeEventListener("click", handler);
}
```



---

## **4.3 `qs(root, sel)`**

### Signature

```js
qs(root, sel) => Element | null
```

### Parameters

| Parameter | Type      | Required | Meaning      |     |                                             |
| --------- | --------- | :------: | ------------ | --- | ------------------------------------------- |
| `root`    | `Document |  Element | any`         | yes | Query root (must implement `querySelector`) |
| `sel`     | `string`  |    yes   | CSS selector |     |                                             |

### Behavior (exact)

Returns `null` if any of these are true:

* no DOM (`HAS_DOC` false)
* no `root`
* `root.querySelector` is missing

Otherwise returns `root.querySelector(sel)`.

### Return value

* `Element` or `null`

### Side effects

None.

### Throws

* If DOM exists and `root.querySelector(sel)` throws due to invalid selector, that error will propagate (native behavior).

### Runtime environment

* ✅ SSR-safe (returns `null`)

### Examples

#### Example A — Query inside an element safely

```js
import { qs } from "./helpers.js";

const card = document.querySelector(".card");
const title = qs(card, ".title");

if (title) title.textContent = "Updated";
```

#### Example B — Query from `document` (browser) but safe in SSR

```js
import { qs } from "./helpers.js";

const app = qs(document, "#app");
console.log(app ? "found app root" : "no dom / not found");
```



---

## **4.4 `qsa(root, sel)`**

### Signature

```js
qsa(root, sel) => Element[]
```

### Parameters

| Parameter | Type      | Required | Meaning      |     |                                                |
| --------- | --------- | :------: | ------------ | --- | ---------------------------------------------- |
| `root`    | `Document |  Element | any`         | yes | Query root (must implement `querySelectorAll`) |
| `sel`     | `string`  |    yes   | CSS selector |     |                                                |

### Behavior (exact)

Returns `[]` if:

* no DOM (`HAS_DOC` false)
* no `root`
* `root.querySelectorAll` is missing

Otherwise:

* calls `root.querySelectorAll(sel)`
* converts the result to a real array via `Array.prototype.slice.call(...)`

### Return value

* Always returns an array (`[]` or array of `Element`s)

### Side effects

None.

### Throws

* Invalid selector errors propagate from native `querySelectorAll`.

### Runtime environment

* ✅ SSR-safe (returns `[]`)

### Examples

#### Example A — Apply a class to all matches

```js
import { qsa } from "./helpers.js";

const items = qsa(document, ".item");
items.forEach((el) => el.classList.add("ready"));
```

#### Example B — Convert NodeList semantics into stable arrays

```js
import { qsa } from "./helpers.js";

const buttons = qsa(document, "button");

// Real array: safe to map/filter without Array.from
const ids = buttons.map((b) => b.id);
console.log(ids);
```



---

## **4.5 `on(el, type, fn, opts)`**

### Signature

```js
on(el, type, fn, opts) => () => void
```

### Parameters

| Parameter | Type                     | Required | Meaning                                 |                           |                                                  |
| --------- | ------------------------ | :------: | --------------------------------------- | ------------------------- | ------------------------------------------------ |
| `el`      | `EventTarget             |   any`   | yes                                     | Element/target to bind on |                                                  |
| `type`    | `string`                 |    yes   | Event name (`"click"`, `"input"`, etc.) |                           |                                                  |
| `fn`      | `Function`               |    yes   | Event handler                           |                           |                                                  |
| `opts`    | `AddEventListenerOptions |  boolean | any`                                    | no                        | Listener options forwarded to `addEventListener` |

### Behavior (exact)

If any of these are true:

* no DOM (`HAS_DOC` false)
* `el` is falsy
* `el.addEventListener` is missing

Then it returns a **no-op cleanup function**:

```js
() => {}
```

Otherwise:

1. calls `el.addEventListener(type, fn, opts)`
2. returns a cleanup function that attempts:

```js
el.removeEventListener(type, fn, opts)
```

…wrapped in `try { ... } catch {}` to prevent cleanup crashes.

### Return value

* Always a function (cleanup/unsubscribe)

### Side effects

* Adds an event listener in browser environments.

### Throws

* The binding call can throw if `el.addEventListener` throws (rare).
* Cleanup swallows errors by design.

### Runtime environment

* ✅ SSR-safe (returns no-op cleanup)

### Examples

#### Example A — Always-unsubscribe pattern (recommended)

```js
import { on } from "./helpers.js";

const stop = on(window, "resize", () => {
  console.log("resize");
});

// later (safe even if already removed)
stop();
```

#### Example B — Bind to an element that might not exist yet

```js
import { on, qs } from "./helpers.js";

const btn = qs(document, "#save");
const stop = on(btn, "click", () => console.log("saved"));

// If btn was null, stop() is still safe:
stop();
```

> Tip
> This pattern is “cleanup-first”: you can always store a disposer and call it later without branching.



---

## **4.6 `off(el, type, fn, opts)`**

### Signature

```js
off(el, type, fn, opts) => void
```

### Parameters

Same as `on()`:

| Parameter | Type                     | Required | Meaning                    |        |                                                 |
| --------- | ------------------------ | :------: | -------------------------- | ------ | ----------------------------------------------- |
| `el`      | `EventTarget             |   any`   | yes                        | Target |                                                 |
| `type`    | `string`                 |    yes   | Event name                 |        |                                                 |
| `fn`      | `Function`               |    yes   | Handler function reference |        |                                                 |
| `opts`    | `AddEventListenerOptions |  boolean | any`                       | no     | Must match capture semantics to detach reliably |

### Behavior (exact)

If any of these are true:

* no DOM
* `el` falsy
* `el.removeEventListener` missing

Then it returns immediately.

Otherwise it tries:

```js
el.removeEventListener(type, fn, opts)
```

…inside a try/catch to swallow errors.

### Return value

* `undefined`

### Side effects

* Removes an event listener.

### Throws

* Swallowed by design (try/catch).

### Runtime environment

* ✅ SSR-safe (no-op)

### Examples

#### Example A — Manual detach

```js
import { on, off } from "./helpers.js";

function handler() {
  console.log("clicked");
}

const btn = document.querySelector("#btn");
on(btn, "click", handler);

// later
off(btn, "click", handler);
```

#### Example B — Use `on()` cleanup instead of `off()` (preferred)

```js
import { on } from "./helpers.js";

const stop = on(document, "keydown", (e) => {
  if (e.key === "Escape") console.log("escape");
});

// later
stop();
```

> Note
> `off()` is useful when you need to detach from code that didn’t create the listener (no cleanup function available).



---

## **4.7 `delegate(root, type, selector, handler, opts)`**

### Signature

```js
delegate(root, type, selector, handler, opts) => () => void
```

### Parameters

| Parameter  | Type                         | Required | Meaning                                                 |                                        |
| ---------- | ---------------------------- | :------: | ------------------------------------------------------- | -------------------------------------- |
| `root`     | `EventTarget & Node`         |    yes   | Delegation root (listener attaches here)                |                                        |
| `type`     | `string`                     |    yes   | Event name                                              |                                        |
| `selector` | `string`                     |    yes   | CSS selector to match against bubbling/captured targets |                                        |
| `handler`  | `(event, matchedEl) => void` |    yes   | Called when a descendant matches                        |                                        |
| `opts`     | `AddEventListenerOptions     |   any`   | no                                                      | Merged with defaults (capture/passive) |

### Behavior (exact)

* If no DOM or `root` is falsy → returns no-op cleanup.

Otherwise it:

1. Creates an internal wrapper `wrap(e)`:

   * starts at `e.target`
   * walks upward using `parentNode` until it reaches `root`
   * for each node:

     * checks `n.matches(selector)`
     * on first match:

       * calls `handler.call(n, e, n)`
       * breaks
2. Attaches listener:

```js
root.addEventListener(
  type,
  wrap,
  Object.assign({ capture: true, passive: true }, opts || {})
)
```

3. Returns cleanup that removes the listener (inside try/catch):

```js
root.removeEventListener(
  type,
  wrap,
  Object.assign({ capture: true }, opts || {})
)
```

✅ Confirmed defaults: capture **true** and passive **true** on attach; capture **true** baseline on detach. 

### Return value

* Cleanup function

### Side effects

* Adds a single listener on `root` and routes events to matching descendants.

### Throws

* **Important**: unlike `on()`, `delegate()` does not check `root.addEventListener` exists.

  * If you pass a non-EventTarget root in a DOM environment, it can throw a `TypeError`.

### Runtime environment

* ✅ SSR-safe (returns no-op cleanup)

### Examples

#### Example A — Delegated click handler for dynamic lists

```js
import { delegate } from "./helpers.js";

const list = document.querySelector("#list");

const stop = delegate(list, "click", "button.remove", (e, btn) => {
  // `this` is the matched element (btn)
  const li = btn.closest("li");
  if (li) li.remove();
});

// later
stop();
```

#### Example B — Overriding `passive: true` when you need `preventDefault()`

By default, delegation uses `{ passive: true }`. For events like `touchstart`/`wheel`, passive handlers cannot call `preventDefault()`.

```js
import { delegate } from "./helpers.js";

const stop = delegate(
  document,
  "wheel",
  ".scroll-lock",
  (e) => {
    e.preventDefault(); // requires passive: false
  },
  { passive: false } // overrides the default
);
```

> Tip
> The default `{ capture: true }` makes delegation more robust in complex DOM trees because you’ll see the event even if it gets stopped in the bubbling phase elsewhere.

#### Example C — Understanding the match traversal (“root is not matched”)

`delegate()` stops when `n === root`, meaning it only matches descendants, not the root itself:

```js
import { delegate } from "./helpers.js";

const root = document.querySelector("#root");

delegate(root, "click", "#root", () => {
  console.log("This will NOT run when clicking the root itself.");
});
```



---

# **5. Edge Cases & Gotchas**

## **5.1 DOM detection is static**

As mentioned, `HAS_DOC` is computed once.

* If you attach `global.document` later (JSDOM after import), `hasDoc()` stays false.
* If you remove `document` later (rare), `hasDoc()` stays true.

✅ Confirmed by snapshot design. 

## **5.2 Invalid selectors throw**

`qs()` / `qsa()` forward to native selector APIs, so invalid selectors throw `DOMException`/`SyntaxError`.

**Recommendation:** validate selectors in development, or catch errors if selector strings are user-controlled.

## **5.3 `delegate()` requires a real EventTarget**

In DOM mode, passing a plain object as `root` can throw because `delegate()` does not guard `root.addEventListener`.

✅ Confirmed: it only checks `HAS_DOC` and `root` truthiness. 

## **5.4 Delegation matches only the first ancestor that matches**

It breaks on first match up the tree. If multiple ancestors match, only the closest match to `e.target` triggers.

---

# **6. Performance Characteristics**

These helpers are lightweight:

* `hasDoc()` — O(1)
* `qs()` — O(selector) native complexity
* `qsa()` — native query cost + O(n) array copy of results
* `on()` / `off()` — O(1) for binding/detaching (native)
* `delegate()` — O(depth) per event (walk up the tree from `target` to `root`)

> Tip
> `delegate()` is usually cheaper than attaching many listeners—especially for lists where items are created/destroyed frequently.



---

# **7. Security & Safety Notes**

## **7.1 Delegated handlers and trust boundaries**

`delegate()` exposes the matched element (`n`) and sets `this` to it:

```js
handler.call(n, e, n)
```

If you build generic delegation systems, treat `n` and its attributes (`dataset`, `href`, etc.) as untrusted unless you control the DOM.

## **7.2 Passive listeners by default**

`delegate()` uses `{ passive: true }` by default, which is good for scroll performance but can affect behavior if you rely on `preventDefault()`.

Override with `{ passive: false }` when needed. ✅ Confirmed merge behavior via `Object.assign`. 

---

# **8. Summary**

The DOM-lite layer in `helpers.js` gives you:

* **SSR-safe querying**

  * `qs()` → `Element | null`
  * `qsa()` → `Element[]`
* **SSR-safe event binding**

  * `on()` → always returns a cleanup function
  * `off()` → safe no-op in SSR
* **Robust event delegation**

  * `delegate()` → capture + passive by default, cleanup returned

These primitives are the “small glue layer” that lets the rest of RawNode Reactive stay zero-dep and build-free, without breaking in SSR.

---

Reply: **“Begin Chapter 7”** to continue.

