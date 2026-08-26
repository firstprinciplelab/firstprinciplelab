# **RawNode Reactive — DomX (domx.js) Documentation**

## **CHAPTER 7 — Recipes (Real-World Patterns)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Chapter Goal**

This chapter is a **pattern library**: practical, copy/paste-ready ways to combine DomX primitives into real UI behavior—without adding a build toolchain or a third-party framework.

You’ll learn how to use DomX for:

* **Safe DOM rendering** (strings stay text unless you opt into HTML)
* **Reactive bindings** (DomX ↔ signals/effects)
* **Non-blocking large updates** (cooperative scheduling + time slicing)
* **Layout-thrash prevention** (FastDOM-like read/write pipeline)
* **Predictable cleanup** (manual `.dispose()` + optional MutationObserver auto-dispose)
* **Instrumentation + plugin hooks** (for transitions/devtools)

> Note: DomX is **browser-first**. Selection helpers guard against missing DOM, but most mutation APIs assume `document` exists. 

---

# **2. Shared Setup Used by Most Recipes**

All recipes assume you can import the modules as native ES modules (ES2020+).

### Minimal import pattern

```js
import $, {
  domx,
  on,
  use,
  configureDomxScheduler,
  configureDomxPipeline,
  configureDomxAutoDispose,
  measure,
  mutate,
  flushDomxPipeline
} from "./domx.js";

import { signal, batch } from "./effect-shim.js";
```

* `domx.js` provides the DOM utility, event bus, plugins, pipeline, auto-dispose, and bindings. 
* `effect-shim.js` provides the reactivity primitives used by DomX bindings (notably `effect()` and `signal()`). 

> Tip: For best UX on big DOM work, tune scheduling once at app startup (see Chapter 6). DomX synchronizes its policy with the helpers/directives policy when available.

---

# **3. Recipe Index**

|  # | Recipe                                         | What it’s great for               | Key DomX APIs                                    |
| -: | ---------------------------------------------- | --------------------------------- | ------------------------------------------------ |
|  1 | DOM-ready bootstrap + scoped querying          | Component-style initialization    | `$(( ) => …)`, `$(sel, root)`, `.find()`         |
|  2 | Reactive counter widget                        | Small interactive islands         | `.bindText()`, `.on()`, `.remove()`              |
|  3 | Safe rendering + trusted HTML                  | Safe-by-default templating        | `.html()`, `.htmlUnsafe()`, `.bindHtml()`        |
|  4 | Popover/menu with delegation + click-outside   | Menus, dropdowns, context actions | `.delegate()`, `.onClickOutside()`, `.cleanup()` |
|  5 | Lazy work on visibility (IntersectionObserver) | Lazy images, prefetch-on-visible  | `.onIntersect()`                                 |
|  6 | Two-way form model binding                     | Inputs ↔ signals                  | `.model()`                                       |
|  7 | Keyed large lists (cooperative updates)        | Tables, feeds, big datasets       | `.bindList()`, `configureDomxScheduler()`        |
|  8 | Layout-safe read/write pipeline                | Resize/layout-driven UI           | `measure()`, `mutate()`, `flushDomxPipeline()`   |
|  9 | Auto-dispose + instrumentation plugin          | Leak-resistant apps + devtools    | `configureDomxAutoDispose()`, `on()`, `use()`    |

---

# **4. Recipe 1 — DOM-Ready Bootstrap + Scoped Querying**

### Scenario

You want to initialize a UI block once the DOM is ready, and keep selectors scoped to a root element (to avoid collisions and reduce query work).

### Code (copy/paste)

```html
<div id="app">
  <section class="card">
    <h2 class="title"></h2>
    <button class="btn">Click</button>
  </section>
</div>

<script type="module">
  import $ from "./domx.js";

  // DOM-ready callback: $(fn)
  $(() => {
    const app = $("#app");
    app.find(".title").text("Scoped DomX init ✅");

    // Scoped selector: $(sel, root)
    $(".btn", app).on("click", () => {
      app.find(".title").text("Clicked at " + new Date().toLocaleTimeString());
    });
  });
</script>
```

### Explanation

* Calling `$(fn)` runs `fn` immediately if the DOM is already loaded, otherwise it runs it on `DOMContentLoaded`. 
* Passing a `root` to `$()` scopes `querySelectorAll` under that root. DomX also accepts a DomX wrapper as the `root` (it unwraps `.el`). 

### Gotchas + Best Practices

* **SSR:** `$(fn)` only makes sense in the browser—don’t rely on it server-side. 
* Prefer **scoped queries** (`$(sel, root)`) inside widgets/components so multiple instances can coexist.

---

# **5. Recipe 2 — Reactive Counter Widget (Signals + Cleanup on Remove)**

### Scenario

You want a tiny reactive island: a signal drives the DOM, and event listeners/effects are disposed automatically when the widget is removed.

### Code (copy/paste)

```html
<div id="counter">
  <button id="dec">-</button>
  <span id="value"></span>
  <button id="inc">+</button>
  <button id="destroy">Remove widget</button>
</div>

<script type="module">
  import $ from "./domx.js";
  import { signal } from "./effect-shim.js";

  const count = signal(0);

  $("#value").bindText(count);

  $("#inc").on("click", () => count.set(v => v + 1));
  $("#dec").on("click", () => count.set(v => v - 1));

  $("#destroy").on("click", () => {
    // DomX remove() runs deep cleanup before removal.
    $("#counter").remove();
  });
</script>
```

### Explanation

* `.bindText(sig)` creates an `effect()` that writes `textContent = String(sig())` and registers that disposer as an element cleanup.
* `.on("click", …)` registers event listeners and also registers an automatic cleanup to remove them. 
* `.remove()` runs **tree cleanups** (root + descendants) before detaching the node. 

### Gotchas + Best Practices

* `.off()` removes listeners immediately, but the cleanup bucket still contains the disposer (it may try to remove again later). That’s fine; `removeEventListener` is idempotent. 
* If you need to dispose without removing from the DOM, use `.dispose()` (deep cleanup) separately. 

---

# **6. Recipe 3 — Safe Rendering + Trusted HTML Injection**

### Scenario

You want to render content safely by default, but occasionally inject trusted HTML (e.g., SSR markup you trust, or sanitized content).

### Code (copy/paste)

```html
<div>
  <textarea id="input" rows="4" cols="50"></textarea>
  <div id="safe"></div>
  <div id="unsafe"></div>
</div>

<script type="module">
  import $ from "./domx.js";
  import { signal } from "./effect-shim.js";

  const raw = signal(`<strong>Hello</strong> <img src=x onerror="alert('XSS')">`);

  // Update signal from textarea
  $("#input").val(raw());
  $("#input").on("input", (e) => raw.set(e.target.value));

  // SAFE: html() without unsafe => textContent (HTML is NOT executed)
  $("#safe").bindHtml(raw, { unsafe: false });

  // UNSAFE: htmlUnsafe / unsafe bindHtml => innerHTML (you must sanitize!)
  function sanitizeBasic(html) {
    // Minimal demo sanitizer (NOT a full XSS solution).
    const box = document.createElement("div");
    box.innerHTML = String(html ?? "");

    // Remove scripts
    box.querySelectorAll("script").forEach((n) => n.remove());

    // Remove inline event handlers like onclick=...
    box.querySelectorAll("*").forEach((el) => {
      for (const a of Array.from(el.attributes)) {
        if (/^on/i.test(a.name)) el.removeAttribute(a.name);
      }
    });

    return box.innerHTML;
  }

  $("#unsafe").bindHtml(raw, { unsafe: true, sanitize: sanitizeBasic });
</script>
```

### Explanation

* `.html(v)` is **safe-by-default**: when `unsafe !== true`, DomX sets `textContent` instead of `innerHTML`. 
* `.htmlUnsafe(v)` (or `.html(v, { unsafe: true })`) sets `innerHTML`. This path also runs plugin hooks `beforeHtml` and `afterHtml` if plugins are installed. 
* `.bindHtml(getter, { unsafe:true, sanitize })` lets you sanitize right before insertion. 

> Warning: If you ever pass untrusted strings into an unsafe HTML path, you can create XSS. DomX intentionally makes unsafe insertion explicit (`unsafe: true`). 

### Gotchas + Best Practices

* If you use `unsafe: true`, use a **battle-tested sanitizer** in production. The `sanitizeBasic()` above is only a demo.
* Safe mode (`unsafe: false`) is often the best UI choice even for “markup-like” content—users still see the string, and you avoid all injection risk.

---

# **7. Recipe 4 — Popover/Menu with Delegation + Click-Outside Close**

### Scenario

You want a dropdown menu that:

* Opens on a button click
* Handles clicks on menu items via **delegation**
* Closes when the user clicks outside

### Code (copy/paste)

```html
<button id="open">Open menu</button>
<div id="host"></div>

<script type="module">
  import $ from "./domx.js";

  function buildMenu() {
    const menu = document.createElement("div");
    menu.className = "menu";
    menu.innerHTML = `
      <button class="item" data-action="edit">Edit</button>
      <button class="item" data-action="delete">Delete</button>
      <button class="item" data-action="share">Share</button>
    `;
    return menu;
  }

  $("#open").on("click", () => {
    // Clear host
    $("#host").empty();

    // Insert menu as a Node (safe; no string → HTML coercion issues)
    const menu = buildMenu();
    $("#host").append(menu);

    const $menu = $(menu);

    // Delegated handling (single listener, works even if items change)
    $menu.delegate(".item", "click", (e, el) => {
      const action = el.dataset.action;
      console.log("Action:", action);
      $("#host").empty(); // triggers cleanup for descendants + host
    });

    // Close when clicking outside
    $menu.onClickOutside(() => {
      $("#host").empty();
    });

    // Optional: make sure we can clean up menu-specific behavior if host is cleared
    $("#host").cleanup(() => {
      console.log("Host cleaned up (menu disposed).");
    });
  });
</script>

<style>
  .menu { padding: 8px; border: 1px solid #ccc; display: inline-block; }
  .item { display: block; margin: 4px 0; }
</style>
```

### Explanation

* `.delegate(selector, type, handler)` wires one capturing listener on the root and dispatches to matching descendants. It auto-registers cleanup on the root. 
* `.onClickOutside(handler)` registers a document click listener (added via `setTimeout(…, 0)`) and disposes it through element cleanup. 
* `.empty()` deep-cleans descendants (and the element itself) before clearing `textContent`. 

### Gotchas + Best Practices

* **Confirmed edge case:** `.onClickOutside()` attaches the document listener in a `setTimeout`. If the element is disposed **before that timeout fires**, the cleanup can run *before* the listener is attached—then the listener may attach afterward and remain. Prefer using it on elements that won’t be synchronously removed in the same tick. 
* Delegation uses a capturing listener by default (`capture: true`), making it more reliable in complex DOM trees. 

---

# **8. Recipe 5 — Lazy Work on Visibility with `.onIntersect()`**

### Scenario

You want to run logic when an element becomes visible (lazy-load, trigger animations, prefetch, etc.), with automatic cleanup when the element is disposed.

### Code (copy/paste)

```html
<div style="height: 120vh; border-bottom: 1px dashed #aaa;">
  Scroll down…
</div>

<img id="hero" data-src="https://picsum.photos/800/300" alt="Lazy image" />

<script type="module">
  import $ from "./domx.js";

  $("#hero").onIntersect(
    (entry) => {
      const img = entry.target;
      const src = img.getAttribute("data-src");
      if (src) img.src = src;
      img.classList.add("loaded");
      console.log("Entered viewport");
    },
    // options (2nd argument can be an options object)
    { rootMargin: "200px 0px", threshold: 0.01 }
  );
</script>

<style>
  #hero { display:block; width: 800px; max-width: 100%; opacity: 0.2; transition: opacity 300ms; }
  #hero.loaded { opacity: 1; }
</style>
```

### Explanation

* `.onIntersect(enterFn, exitFnOrOpts, opts)` creates an `IntersectionObserver`, observes each element, and registers cleanup to `unobserve()` on dispose. 
* You can pass either:

  * `(enterFn, exitFn, options)` or
  * `(enterFn, options)` (options as the 2nd argument)

### Gotchas + Best Practices

* If `IntersectionObserver` isn’t supported, DomX returns `this` and does nothing (no throw). 
* DomX calls `observer.unobserve(el)` on cleanup, but it doesn’t explicitly `disconnect()` the observer. Typically fine, but if you observe many elements, consider grouping behavior at a higher level if you need strict control. 

---

# **9. Recipe 6 — Two-Way Form Model Binding with `.model()`**

### Scenario

You want inputs that read from and write to signals automatically:

* Text input
* Checkbox
* Multi-select
* Optional parse/format

### Code (copy/paste)

```html
<div>
  <label>
    Name:
    <input id="name" />
  </label>

  <label>
    Age:
    <input id="age" type="number" />
  </label>

  <label>
    Subscribe:
    <input id="sub" type="checkbox" />
  </label>

  <label>
    Favorite colors:
    <select id="colors" multiple size="4">
      <option value="red">red</option>
      <option value="green">green</option>
      <option value="blue">blue</option>
      <option value="purple">purple</option>
    </select>
  </label>

  <pre id="out"></pre>
</div>

<script type="module">
  import $ from "./domx.js";
  import { signal } from "./effect-shim.js";

  const name = signal("Ada");
  const age = signal(18);
  const subscribed = signal(false);
  const colors = signal(["red", "blue"]);

  $("#name").model(name);
  $("#age").model(age, {
    parse: (v) => {
      const n = Number(v);
      return Number.isFinite(n) ? n : 0;
    },
    format: (n) => String(n ?? "")
  });
  $("#sub").model(subscribed);
  $("#colors").model(colors);

  $("#out").bindText(() =>
    JSON.stringify(
      { name: name(), age: age(), subscribed: subscribed(), colors: colors() },
      null,
      2
    )
  );
</script>
```

### Explanation

* `.model(sig, { parse, format })` requires a writable signal (`typeof sig === "function"` and `typeof sig.set === "function"`). If not, DomX no-ops and returns `this`.
* It wires `input` and `change` events to call `sig.set(...)`, and an `effect()` to keep the element updated from the signal. 
* Type-specific behavior is built-in:

  * `checkbox` ⇄ boolean
  * `radio` writes only when checked
  * `select[multiple]` ⇄ array of values 

### Gotchas + Best Practices

* Keep `parse()` and `format()` **pure**; don’t write to the same signal inside them.
* For `select[multiple]`, ensure the signal value is an **array** of strings.

---

# **10. Recipe 7 — Keyed Large Lists with Cooperative Updates (`.bindList()`)**

### Scenario

You need to render hundreds/thousands of items without freezing the UI, while preserving DOM nodes by key and cleaning up removed items.

### Code (copy/paste)

```html
<div>
  <button id="add">Add</button>
  <button id="shuffle">Shuffle</button>
  <button id="clear">Clear</button>

  <ul id="list"></ul>
</div>

<script type="module">
  import $ from "./domx.js";
  import { signal } from "./effect-shim.js";

  // Items are objects so we can key by id.
  let nextId = 1;
  const items = signal(Array.from({ length: 50 }, () => ({ id: nextId++, label: "Item" })));

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  $("#list").bindList(
    () => items(),
    {
      keyOf: (it) => it.id,
      render: (it) => {
        const li = document.createElement("li");

        const btn = document.createElement("button");
        btn.textContent = "remove";

        const label = document.createElement("span");
        label.style.marginLeft = "8px";

        li.append(btn, label);

        // Hook up per-item behavior using DomX so it cleans up automatically when removed.
        $(btn).on("click", () => {
          items.set((cur) => cur.filter((x) => x.id !== it.id));
        });

        // Store a child reference for quick updates.
        li._label = label;

        return li;
      },
      update: (li, it, index, isMount) => {
        li._label.textContent = `#${it.id} — ${it.label} (index ${index})` + (isMount ? " [mount]" : "");
      },
      empty: () => {
        const msg = document.createElement("li");
        msg.textContent = "(empty)";
        msg.style.opacity = "0.7";
        return msg;
      }
    }
  );

  $("#add").on("click", () => {
    items.set((cur) => cur.concat({ id: nextId++, label: "New" }));
  });

  $("#shuffle").on("click", () => {
    items.set((cur) => shuffle(cur));
  });

  $("#clear").on("click", () => {
    items.set([]);
  });
</script>
```

### Explanation

DomX `.bindList(getter, opts)` is a **keyed reconciler**:

* It maintains a `Map(key → node)` to reuse DOM nodes. 
* It mounts missing items via `render(item, i)` and updates reused items via `update(el, item, i, isMount)`. 
* When removing stale nodes, it runs **deep cleanups** (`runTreeCleanups`) before detaching them. That’s why per-item event listeners and reactive effects don’t leak. 
* For very large lists (≥ 400), reordering is **time-sliced** using `timeSlice()` to avoid long tasks.

### Gotchas + Best Practices

* **Key stability matters:** If `keyOf()` changes keys between renders, DomX will remount nodes and you lose state.
* For huge lists that update rapidly, consider batching signal updates (`batch(...)`) so `.bindList()` reconciles fewer times. 
* If your `render()` attaches DOM listeners *outside* DomX, they won’t be automatically cleaned unless you register a `.cleanup()` disposer on the node.

---

# **11. Recipe 8 — Layout-Thrash-Free Updates with the Measure/Mutate Pipeline**

### Scenario

You need to read layout (DOM measurement) and then write layout (style updates) without causing repeated forced reflows.

### Code (copy/paste)

```html
<div id="box" style="padding:16px; border:1px solid #ccc;">
  Resize window to update padding-top on body based on this box’s height.
</div>

<script type="module">
  import $, { measure, mutate, configureDomxPipeline } from "./domx.js";

  // Prefer RAF for layout-related work.
  configureDomxPipeline({ mode: "raf", sliceMs: 7 });

  const $box = $("#box");

  async function syncBodyPadding() {
    const rect = await measure(() => $box.rect());
    if (!rect) return;

    await mutate(() => {
      document.body.style.paddingTop = Math.ceil(rect.height) + "px";
    });
  }

  // Run once + on resize
  syncBodyPadding();
  window.addEventListener("resize", () => syncBodyPadding(), { passive: true });
</script>
```

### Explanation

* `measure(fn)` queues **reads** into a pipeline batch. 
* `mutate(fn)` queues **writes** into a pipeline batch. 
* When the pipeline flushes, it runs all measure tasks first, then mutate tasks, minimizing layout thrash.
* When task volume is large, it time-slices execution according to `PIPE_POLICY` to avoid long tasks.

### Gotchas + Best Practices

* Keep `measure()` callbacks **read-only** (e.g., `getBoundingClientRect`, computed styles).
* Keep `mutate()` callbacks **write-only** (styles, DOM insertion, class changes).
* If your app inserts/removes nodes between scheduling and execution, verify the node still exists (`el.isConnected`) inside the callback.

---

# **12. Recipe 9 — Auto-Dispose + Instrumentation Plugin (Devtools-Style)**

### Scenario

You have a system that mutates the DOM outside DomX (server-driven morphing, template swaps, third-party widgets). You want:

* Automatic cleanup when nodes leave the DOM (optional)
* Instrumentation hooks for updates and inserts

### Code (copy/paste)

```html
<div>
  <button id="spawn">Spawn widget (native remove in 2s)</button>
  <div id="mount"></div>
</div>

<script type="module">
  import $, {
    on,
    use,
    configureDomxAutoDispose
  } from "./domx.js";
  import { signal } from "./effect-shim.js";

  // Enable MutationObserver-driven cleanup.
  const ok = configureDomxAutoDispose({ enabled: true });
  console.log("Auto-dispose enabled?", ok);

  // Listen for auto-dispose events (emitted per disposed element).
  const offDispose = on("dispose:auto", ({ el }) => {
    console.log("✅ auto-disposed:", el);
  });

  // Install a tiny plugin to instrument updates.
  const unuse = use({
    onUpdate(el) {
      // called by many DomX operations + reactive bindings
      try { el.dataset.dxUpdated = String(Date.now()); } catch {}
    },
    install(domx) {
      // listen to phases (only if you subscribe; DomX avoids overhead otherwise)
      const offMut = domx.on("mutate:start", (ctx) => console.log("mutate:start", ctx.op, "count:", ctx.count));
      const offIns = domx.on("insert:end", (ctx) => console.log("insert:end", ctx.op, ctx.el));

      return () => { offMut(); offIns(); };
    }
  });

  $("#spawn").on("click", () => {
    const host = document.createElement("div");
    host.className = "widget";
    host.innerHTML = `<strong>Widget</strong> <span class="t"></span>`;

    $("#mount").append(host);

    const tick = signal(0);
    $(host).find(".t").bindText(() => "tick=" + tick());
    const id = setInterval(() => tick.set(v => v + 1), 250);

    // Ensure interval is cleaned up when host is disposed.
    $(host).cleanup(() => clearInterval(id));

    // Remove via *native DOM* after 2s (simulates external DOM removal)
    setTimeout(() => {
      host.remove(); // not DomX.remove()
      console.log("host removed natively");
    }, 2000);
  });

  // (Optional) teardown hooks for demo:
  window.__teardown = () => { offDispose(); unuse(); };
</script>

<style>
  .widget { padding: 8px; border: 1px solid #ddd; margin-top: 8px; }
</style>
```

### Explanation

* `configureDomxAutoDispose({ enabled:true })` installs a `MutationObserver` that watches removed nodes and runs DomX cleanup buckets for disconnected subtrees. It returns `false` if unavailable (no DOM or no `MutationObserver`). 
* Auto-dispose checks connectivity and avoids disposing nodes that were moved/reinserted. 
* `use(plugin)` installs a plugin object:

  * optional `install(domx)` called once (may return an uninstaller)
  * optional hook methods like `onUpdate(el)` called from DomX mutation/binding paths 

### Gotchas + Best Practices

* **Insert phases are element-only:** `insert:start/end` emit only for nodes with `nodeType === 1`. If you append strings (Text nodes) or DocumentFragments, you may not see insert events. 
* Auto-dispose is powerful, but it’s still a best practice to remove nodes through DomX when you can (`.remove()`), because it’s explicit and deterministic.

#### Bonus: extending DomX “from the outside” via the global bridge

DomX publishes a global bridge:

* `globalThis.__DX__` with `{ proto, wait, domx }`
* `globalThis.__DOMX__` alias

This allows scripts to extend `DomX.prototype` even if loaded before DomX, by pushing callbacks into `__DX__.wait`. 

```html
<script>
  // This can run BEFORE domx.js loads:
  window.__DX__ = window.__DX__ || { proto: null, wait: [], domx: null };
  window.__DX__.wait.push((proto) => {
    proto.flash = function () {
      return this.each((el) => {
        el.style.transition = "background 250ms";
        el.style.background = "rgba(255,255,0,0.35)";
        setTimeout(() => (el.style.background = ""), 250);
      });
    };
  });
</script>

<script type="module">
  import $ from "./domx.js";
  $("#mount").flash();
</script>
```

> Note: This is intentionally “build-free” and global-friendly; it’s best suited for plugin ecosystems and script-tag environments.

---

# **13. Summary**

Across these recipes, the core DomX strategy is consistent:

* **Write less glue:** bindings (`bindText`, `bindHtml`, `model`, `bindList`) bridge DOM ↔ signals cleanly.
* **Stay safe by default:** strings don’t become HTML unless you opt in. 
* **Don’t block the UI:** time-sliced list reconciliation and the read/write pipeline reduce jank.
* **Dispose predictably:** `.remove()` and `.empty()` clean deeply; auto-dispose can cover external removals. 
* **Instrument without risk:** the bus + plugin hooks are “never-throw” and low overhead when unused. 

---

Reply: **“Begin Chapter 8”** to continue.
