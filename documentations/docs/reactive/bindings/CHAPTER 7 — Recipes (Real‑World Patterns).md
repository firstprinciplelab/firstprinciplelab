# **RawNode Reactive Bindings — bindings.js Documentation**

## **CHAPTER 7 — Recipes (Real‑World Patterns)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Recipes at a Glance**

These recipes are designed to be **copy/paste runnable** and reflect the **actual behavior** of `resources/assets/js/reactive/libs/bindings.js`.

> Note
> All “reactive” examples assume you’re using **signals/getters** compatible with `effect-shim.js` (because bindings internally use `effect()` from `effect-shim.js`). You can still bind static values.

|  # | Recipe                             | What you’ll learn                                          |
| -: | ---------------------------------- | ---------------------------------------------------------- |
|  1 | Legacy Text Node binding           | `bind(getter)` → `Text` node (legacy overload)             |
|  2 | Element text binding + teardown    | `text()` / `bind(el, "text", …)` + disposer lifecycle      |
|  3 | Attributes + ARIA done right       | `attr()` vs `aria()` + safe URL pattern + namespaced attrs |
|  4 | Text input “value-like” binding    | Caret preservation via `prop("value", …)` + manual two-way |
|  5 | Checkbox + disabled semantics      | Correct boolean behavior (`checked` / `disabled`)          |
|  6 | Heavy class churn without jank     | `classMap()` diffing + chunking + scheduler tuning         |
|  7 | Style diffing + post-measure       | `styleMap()` diff rules + `postMeasure()`                  |
|  8 | Custom bind keys + instrumentation | `registerBinder()` + `useBindingsPlugin()`                 |

---

# **2. Recipe 1 — Legacy Inline Text Node Binding (`bind(getter) → Text`)**

## Scenario

You need a **Text node** that stays in sync with a signal/getter, so you can insert it directly into the DOM—useful for “build-free templating” patterns.

## Code (ESM)

```html
<div id="app"></div>

<script type="module">
  import { bind } from "/resources/assets/js/reactive/libs/bindings.js";
  import { signal } from "/resources/assets/js/reactive/libs/effect-shim.js";

  const name = signal("Ada");

  const app = document.getElementById("app");
  app.append("Hello, ", bind(name), "!"); // ✅ legacy overload: bind(fn) returns a Text node

  // Update later:
  setTimeout(() => name.set("Grace"), 1200);
</script>
```

## Explanation

* When `bind()` is called with **exactly one argument** and that argument is a **function**, `bindings.js` enters the **legacy overload**:

  * Creates `document.createTextNode("")`
  * Starts a reactive `effect()` that assigns `node.nodeValue = String(getter())`
  * Returns the **Text node** (not a disposer)

## Gotchas + Best Practices

> Warning
> This legacy overload **does not return a disposer**. If you insert the returned Text node into a subtree that gets torn down frequently, you can create a “dangling effect” (the effect remains active even if the node is removed). Prefer the modern binding APIs for teardown control.

* ✅ Use this overload for **long-lived** UI (app shell text, stable header labels, etc.).
* ✅ For teardown-able UI (lists, routes, morph/hydration churn), prefer `text(el, …)` or `bind(el, key, …)` which **returns a disposer**.

---

# **3. Recipe 2 — High‑Priority Text Binding With Explicit Teardown**

## Scenario

You want a **safe, reactive text** binding on an element, and you want to be able to **stop** it when a view unmounts.

## Code

```html
<div>
  <strong>Count:</strong> <span id="count"></span>
  <button id="stop">Stop binding</button>
</div>

<script type="module">
  import { text } from "/resources/assets/js/reactive/libs/bindings.js";
  import { signal } from "/resources/assets/js/reactive/libs/effect-shim.js";

  const count = signal(0);
  const span = document.getElementById("count");

  // text() binds textContent with high priority by default
  const dispose = text(span, count);

  const id = setInterval(() => count.set(c => c + 1), 250);

  document.getElementById("stop").addEventListener("click", () => {
    dispose();          // ✅ stop the reactive effect
    clearInterval(id);  // stop updates
  });
</script>
```

## Explanation

* `text(el, src, opts?)` is a thin wrapper around the internal reactive mount:

  * It binds to `textContent`
  * It forces `{ priority: "high" }` unless you override it
  * It returns a **disposer** that stops the underlying reactive effect

## Gotchas + Best Practices

* ✅ Use `text()` (or `bind(el, "text", …)`) for UI-critical updates (labels, counters, state badges).
* ✅ If you want lower priority (e.g. non-critical text in large grids), you can override:

```js
text(span, count, { priority: "normal" });
```

> Tip
> Even if you don’t manually dispose, bindings guard against applying to non-elements by checking `nodeType === 1` at apply-time. That prevents crashes if an element is removed—but **disposing is still best** to avoid wasted scheduled work.

---

# **4. Recipe 3 — Attribute Binding + ARIA Binding (Accessible, Correct Semantics)**

## Scenario

You need:

* A reactive `href` attribute (ideally sanitized),
* Reactive ARIA state (e.g. `aria-pressed`) with correct `"true"/"false"` values,
* Optionally a namespaced SVG attribute like `xlink:href`.

## Code

```html
<a id="link">Go</a>
<button id="toggle" type="button">Toggle</button>

<svg width="24" height="24" viewBox="0 0 24 24">
  <!-- example only; your sprite setup may differ -->
  <use id="icon" xlink:href="#icon-play"></use>
</svg>

<script type="module">
  import { attr, aria } from "/resources/assets/js/reactive/libs/bindings.js";
  import { signal } from "/resources/assets/js/reactive/libs/effect-shim.js";

  // Minimal URL allow-list sanitizer (userland)
  function safeUrl(url, fallback = "about:blank") {
    const s = String(url ?? "").trim();
    const m = s.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
    const scheme = m ? m[1].toLowerCase() : "relative";
    const ok = scheme === "relative" || scheme === "http" || scheme === "https" || scheme === "mailto" || scheme === "tel";
    return ok ? s : fallback;
  }

  const url = signal("https://example.com");
  const pressed = signal(false);

  const a = document.getElementById("link");
  const btn = document.getElementById("toggle");
  const iconUse = document.getElementById("icon");

  // ✅ Attribute binding (removes attribute when value is null/undefined/false)
  const offHref = attr(a, "href", () => safeUrl(url()));

  // ✅ ARIA map binding (booleans become "true"/"false")
  const offAria = aria(btn, () => ({
    pressed: pressed(),       // -> aria-pressed="true"/"false"
    disabled: false,          // -> aria-disabled="false"
  }));

  // ✅ Namespaced attribute (xlink:href) supported by attr()
  const offIcon = attr(iconUse, "xlink:href", () => (pressed() ? "#icon-pause" : "#icon-play"));

  btn.addEventListener("click", () => pressed.set(v => !v));
</script>
```

## Explanation

* `attr(el, name, src)` implements:

  * `null/undefined/false` → remove attribute
  * `true` → set empty-string attribute **except** for ARIA (`aria-*` wants string values)
  * Minimal namespace support for `xlink:*` and `xml:*`
* `aria(el, mapOrGetter)` is the recommended way to manage ARIA:

  * It converts boolean values to `"true"` / `"false"`
  * It removes attributes only when the value is null/undefined or the key disappears

## Gotchas + Best Practices

> Warning
> `bind(el, "aria.pressed", ...)` routes through `attr("aria-pressed", ...)`, which removes the attribute when the value becomes `false`. That is **not the same** as `aria()` which sets `"false"`.
> For ARIA booleans where `"false"` is meaningful, prefer `aria()`.

* ✅ For security, sanitize URLs in userland before binding (as shown).
* ✅ Prefer `attr()` for standard attributes; prefer `aria()` for ARIA state maps.

---

# **5. Recipe 4 — Text Input Value Binding With Caret Preservation (Manual Two-Way)**

## Scenario

You want a text input whose:

* UI value updates when state changes,
* state updates when the user types,
* and the user’s caret/selection is preserved if updates happen while typing.

## Code

```html
<label>
  Name:
  <input id="name" type="text" autocomplete="off" />
</label>
<p id="preview"></p>

<script type="module">
  import { prop, text } from "/resources/assets/js/reactive/libs/bindings.js";
  import { signal } from "/resources/assets/js/reactive/libs/effect-shim.js";

  const name = signal("Ada");

  const input = document.getElementById("name");
  const preview = document.getElementById("preview");

  // ✅ One-way: State -> Input (caret-safe for text inputs/textarea)
  const offValue = prop(input, "value", name);

  // ✅ One-way: State -> Preview
  const offPreview = text(preview, () => `Hello, ${name()}!`);

  // ✅ Manual other-way: Input -> State
  input.addEventListener("input", () => {
    name.set(input.value);
  });
</script>
```

## Explanation

* `prop(el, "value", src)` uses a special value path:

  * For `<input type="text|...">` and `<textarea>`, it uses an internal “safe setter” that:

    * captures selection when focused
    * updates `el.value`
    * restores selection
* This prevents cursor jumps during reactive refreshes.

## Gotchas + Best Practices

> Tip
> For inputs, prefer `prop("value", …)` or `bind(el, "prop:value", …)` instead of `bind(el, "value", …)`.
> The default `bind(el, "value", …)` uses a generic property assignment and **does not** preserve caret.

> Note
> There is code in `prop()` that appears intended to support `<select multiple>` with array values, but due to current control flow it won’t run (the earlier `name === "value"` branch returns first). In practice, passing an array to `prop(select, "value", array)` will be coerced to a string like `"a,b"`. Prefer `directives.js`’s `r-model` for multi-select today.

---

# **6. Recipe 5 — Checkbox `checked` + Button `disabled` (Correct Boolean Semantics)**

## Scenario

You need boolean UI state where:

* the DOM **property** must reflect the state (`checked`, `disabled`),
* and the corresponding boolean attribute should exist only when true.

## Code

```html
<label>
  <input id="agree" type="checkbox" />
  I agree
</label>

<button id="submit" type="button">Submit</button>

<script type="module">
  import { prop } from "/resources/assets/js/reactive/libs/bindings.js";
  import { signal } from "/resources/assets/js/reactive/libs/effect-shim.js";

  const agreed = signal(false);

  const chk = document.getElementById("agree");
  const btn = document.getElementById("submit");

  // ✅ State -> checkbox property + attribute
  const offChecked = prop(chk, "checked", agreed);

  // ✅ Disable submit when not agreed (property + attribute)
  const offDisabled = prop(btn, "disabled", () => !agreed());

  // Manual UI -> state
  chk.addEventListener("change", () => agreed.set(chk.checked));

  btn.addEventListener("click", () => {
    alert("Submitted!");
  });
</script>
```

## Explanation

When `name` is `"checked"` or `"disabled"`, `prop()` does:

* `node[name] = !!v`
* If true → `setAttribute(name, "")`
* If false → `removeAttribute(name)`

This ensures:

* DOM logic sees the correct property value,
* HTML output matches boolean-attribute expectations.

## Gotchas + Best Practices

* ✅ Use `prop()` for interactive state (`value`, `checked`, `disabled`) rather than `attr()`.
* ✅ If you’re binding `disabled`, prefer a boolean-returning getter (`() => !enabled()`), not `"true"/"false"` strings.

---

# **7. Recipe 6 — Massive Class Churn Without Long Tasks (Chunked `classMap` + Scheduler Tuning)**

## Scenario

You have a component that may apply **dozens or hundreds of classes** reactively (utility CSS, state flags, generated tags). You want to avoid blocking the main thread.

## Code

```html
<div id="card" class="card">Card</div>
<button id="shuffle">Shuffle classes</button>

<script type="module">
  import { classMap, setBindingScheduler } from "/resources/assets/js/reactive/libs/bindings.js";
  import { signal } from "/resources/assets/js/reactive/libs/effect-shim.js";

  // Tune bindings scheduler for UI smoothness:
  // - "raf" batches work into animation frames
  // - sliceMs caps work per slice (cooperative)
  setBindingScheduler({
    mode: "raf",         // "microtask" | "raf" | "idle"(if supported)
    sliceMs: 7,
    defaultPriority: "low"
  });

  const classes = signal([]);

  const el = document.getElementById("card");
  const btn = document.getElementById("shuffle");

  // classMap supports: string | array | Set | {name:boolean}
  const off = classMap(el, classes, { priority: "low" });

  function randomClasses(n = 200) {
    const out = [];
    for (let i = 0; i < n; i++) out.push("c" + ((Math.random() * 400) | 0));
    return out;
  }

  btn.addEventListener("click", () => {
    classes.set(randomClasses());
  });
</script>
```

## Explanation

`classMap()` is intentionally designed for heavy churn:

* It converts your input into a `Set` (supports string/array/Set/object-map).
* It diffs `prev` vs `next`.
* It **chunks removals and additions** into steps and schedules them in the **low lane**.

This prevents a 400‑class update from becoming one long blocking loop.

## Gotchas + Best Practices

> Tip
> If you are binding UI-critical text/values and also doing heavy class work, keep:
>
> * text/value bindings as `priority: "high"` / `"normal"`
> * class/style bindings as `priority: "low"`

> Warning
> The scheduler budget is measured in milliseconds per slice, but `classMap()` chunks by a *count* (`slice = max(32, sliceMs * 4)`). Increasing `sliceMs` increases work per step—good for throughput, but can reduce responsiveness.

---

# **8. Recipe 7 — Style Diffing Patterns + Layout Measurement (`styleMap` + `postMeasure`)**

## Scenario

You want to:

* Bind reactive inline styles efficiently,
* Clear styles cleanly when state becomes null,
* Sometimes switch to a “string mode” (`cssText`) for prebuilt style strings,
* Measure layout only **after** styles apply.

## Code

```html
<div id="box" style="width:120px;height:60px;border:1px solid #ccc;">Box</div>
<button id="toggle">Toggle</button>
<pre id="out"></pre>

<script type="module">
  import { styleMap, postMeasure, text } from "/resources/assets/js/reactive/libs/bindings.js";
  import { signal } from "/resources/assets/js/reactive/libs/effect-shim.js";

  const on = signal(false);

  const box = document.getElementById("box");
  const out = document.getElementById("out");
  const btn = document.getElementById("toggle");

  // styleMap supports: object map | string cssText | null to clear previous
  const offStyle = styleMap(box, () => {
    if (!on()) return null; // clears previously set properties
    return {
      transform: "translateX(24px)",
      opacity: 0.85,
      background: "rgba(0,0,0,0.06)"
    };
  });

  // Measure after the next rAF tick (after style application wave)
  function report() {
    postMeasure(() => {
      const r = box.getBoundingClientRect();
      out.textContent = `left=${r.left.toFixed(1)} top=${r.top.toFixed(1)} width=${r.width.toFixed(1)}`;
    });
  }

  btn.addEventListener("click", () => {
    on.set(v => !v);
    report();
  });
</script>
```

## Explanation

* `styleMap()` keeps a `prev` object and diffs keys:

  * `null/undefined` → removes all previously set properties
  * `string` → assigns `node.style.cssText = string` and resets `prev`
  * `object` → set/remove properties per key diff
* `postMeasure(fn)` runs your measurement on the next animation frame, after the browser has had a chance to apply queued DOM work.

## Gotchas + Best Practices

> Tip
> `postMeasure()` is best-effort and never throws. Use it for *advisory* measurement (tooltips, position syncing), not for correctness-critical logic.

* ✅ Prefer object-map styles for diff friendliness.
* ✅ Use string `cssText` when you already have a precomputed style string and want to “blast replace.”

---

# **9. Recipe 8 — Extend Bind Keys + Add Performance Instrumentation (Advanced)**

## Scenario

You want:

1. A custom binding key (e.g. `"money"`) that formats values consistently,
2. Lightweight instrumentation for binding lifecycle events.

This is where `registerBinder()` and `useBindingsPlugin()` shine.

## Code

```html
<div>
  Balance: <span id="bal"></span>
</div>
<button id="add">+ $12.50</button>

<script type="module">
  import {
    bind,
    registerBinder,
    text,
    useBindingsPlugin,
    setBindingScheduler
  } from "/resources/assets/js/reactive/libs/bindings.js";

  import { signal } from "/resources/assets/js/reactive/libs/effect-shim.js";

  // Optional: make non-critical work low priority by default
  setBindingScheduler({ mode: "microtask", sliceMs: 7, defaultPriority: "normal" });

  // 1) Install a bindings plugin (never allowed to break runtime)
  const removePlugin = useBindingsPlugin({
    onBindCreate({ el, key }) {
      console.log("[bind:create]", key, el);
    },
    onBindUpdate({ key, durationMs, next, prev }) {
      // durationMs includes scheduling delay (wall time since getter read)
      console.log("[bind:update]", key, { durationMs: Math.round(durationMs), prev, next });
    },
    onBindError(err) {
      console.warn("[bind:error]", err);
    },
    onIdle({ ts }) {
      // Queue empty (advisory)
      // console.log("[bind:idle]", ts);
    }
  });

  // 2) Define a custom bind key: "money"
  // binderFn must return a disposer. We compose the built-in `text()` binder
  // so we still get scheduler + teardown semantics.
  const unregisterMoney = registerBinder("money", (el, _key, get, opts) => {
    const fmt = (n) => {
      const x = Number(n);
      if (!Number.isFinite(x)) return "$0.00";
      return `$${x.toFixed(2)}`;
    };
    return text(el, () => fmt(get()), opts);
  });

  // Demo state
  const balance = signal(10);

  // Use the custom binding key via unified bind()
  const span = document.getElementById("bal");
  const off = bind(span, "money", balance);

  document.getElementById("add").addEventListener("click", () => {
    balance.set(v => v + 12.5);
  });

  // Optional teardown demo after 10s:
  setTimeout(() => {
    off();              // stop binding effect
    unregisterMoney();  // remove binder override
    removePlugin();     // uninstall plugin
  }, 10_000);
</script>
```

## Explanation

* `registerBinder(matcher, binderFn)` registers a local override where:

  * `matcher` can be a string, RegExp, or `(key) => boolean`
  * last registered wins
* Your binder function receives `(el, key, get, opts)` and must return a disposer.
* `useBindingsPlugin(plugin)` installs hooks that are called safely (errors swallowed).

## Gotchas + Best Practices

> Warning
> `onBindError` currently receives **only the error object** (no `{ el, key }` payload). This is because the internal call site passes extra args that are ignored by the plugin dispatcher. If you need element/key context, collect it in `onBindCreate` and correlate.

* ✅ Compose existing binders (`text`, `attr`, `prop`, `classMap`, `styleMap`, `dataset`, `aria`) inside custom binders so you keep:

  * scheduler integration
  * disposal semantics
  * element-existence guarding
* ✅ Use `RegExp` matchers to override a family of keys, e.g. `/^attr:data-/`.

---

# **10. Summary**

By combining:

* **unified binding** (`bind`)
* **specialized binders** (`text`, `prop`, `attr`, `classMap`, `styleMap`, `dataset`, `aria`)
* **scheduler tuning** (`setBindingScheduler`)
* **post-layout hooks** (`postMeasure`)
* **extensibility** (`registerBinder`)
* **instrumentation** (`useBindingsPlugin`)

…you can build **fully reactive, non-blocking DOM updates** with predictable teardown and without a build step.

---

Reply: **“Begin Chapter 8”** to continue.
