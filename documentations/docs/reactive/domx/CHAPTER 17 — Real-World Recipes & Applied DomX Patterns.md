# **RawNode Reactive — domx.js Documentation**

## **CHAPTER 17 — Real-World Recipes & Applied DomX Patterns**

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter is a **practical cookbook** of real application patterns built strictly on the **confirmed** `domx.js` API.

DomX shines when you need:

* **Fine-grained reactive updates** (no virtual DOM)
* **Safe DOM manipulation** (strings → Text nodes by default)
* **Predictable teardown** (cleanup buckets + optional auto-dispose)
* **Non-blocking UI** (cooperative list rendering + measure/mutate pipeline)
* **Small “surgical” enhancements** alongside SSR/hydration, templates, and directives

Each recipe includes:

* **Scenario**
* **Code**
* **Explanation**
* **Gotchas + best practices**

---

# **17.1 Recipe: Reactive Search Field (Signal + `.model()` + `.bindList()`)**

A live-filtered list powered by signals and DomX, with **zero template engine required**.

### **HTML**

```html
<input id="search" placeholder="Search fruit..." />
<div id="results"></div>
```

### **Code**

```js
import $ from "./domx.js";
import { signal, computed } from "./effect-shim.js";

// state
const term = signal("");
const items = signal(["apple", "banana", "orange", "grape", "pear", "pineapple"]);

const filtered = computed(() => {
  const t = term().trim().toLowerCase();
  if (!t) return items();
  return items().filter((x) => x.toLowerCase().includes(t));
});

// UI
$("#search").model(term);

$("#results").bindList(filtered, {
  keyOf: (x) => x, // stable key (works for unique strings)
  render: (item) => {
    const row = document.createElement("div");
    row.className = "result";
    row.textContent = item;
    return row;
  },
});
```

### **Why it works**

* `.model(term)` provides **two-way binding** (`input/change` → `term.set`, and `term()` → `input.value`).
* `.bindList(filtered, ...)` reconciles DOM nodes by `keyOf`, reusing nodes when possible.

### **Gotchas + best practices**

* If your list contains duplicates, **don’t key by value**. Use IDs:

  * `keyOf: (item) => item.id`
* Prefer `computed()` for derived lists so you don’t manually manage “filtered state”.

---

# **17.2 Recipe: Animated List Add/Remove (CSS Transitions + `.bindList()`)**

DomX removes list items **immediately** when the array changes, so for “leave” animations you should **delay the signal update** until the animation completes.

### **CSS**

```css
.item {
  transition: opacity 180ms ease, transform 180ms ease;
  opacity: 1;
  transform: translateY(0);
}
.item.enter {
  opacity: 0;
  transform: translateY(-6px);
}
.item.leaving {
  opacity: 0;
  transform: translateY(6px);
}
```

### **HTML**

```html
<div id="list"></div>
<button id="add">Add</button>
```

### **Code**

```js
import $ from "./domx.js";
import { signal } from "./effect-shim.js";

const items = signal([
  { id: 1, name: "Alpha" },
  { id: 2, name: "Beta" },
]);

function addOne() {
  items.set((arr) => [...arr, { id: Date.now(), name: "New" }]);
}

function removeWithAnimation(id) {
  // bindList sets data-id automatically when you provide opts.keyOf (and render returns an Element)
  const el = $(`#list [data-id="${id}"]`).el;
  if (!el) {
    items.set((arr) => arr.filter((x) => x.id !== id));
    return;
  }

  el.classList.add("leaving");
  el.addEventListener(
    "transitionend",
    () => {
      items.set((arr) => arr.filter((x) => x.id !== id));
    },
    { once: true }
  );
}

$("#add").on("click", addOne);

$("#list").bindList(items, {
  keyOf: (it) => it.id,
  render: (it) => {
    const row = document.createElement("div");
    row.className = "item";

    const label = document.createElement("span");
    label.textContent = it.name;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "Remove";

    // Use DomX to bind events so they get auto-cleaned when nodes are disposed
    $(btn).on("click", () => removeWithAnimation(it.id));

    row.append(label, btn);
    return row;
  },
  update: (el, it, index, isNew) => {
    if (!isNew) return;
    el.classList.add("enter");
    requestAnimationFrame(() => el.classList.remove("enter"));
  },
});
```

### **Why it works**

* New items get an “enter” class and transition into place.
* Removed items animate out **before** the array mutation removes them.

### **Gotchas + best practices**

* `.bindList()` does not provide a “beforeRemove” hook; **you own leave animations** by delaying state updates.
* Because `bindList()` performs cleanup on removed nodes, prefer binding item events using DomX (`$(btn).on(...)`) so removals are deterministic.

---

# **17.3 Recipe: Live Form Validation (Signals + `.bindClass()` + `.bindText()`)**

Instant validation feedback with a minimal state model.

### **HTML**

```html
<input id="email" placeholder="Email" />
<div id="error"></div>
```

### **Code**

```js
import $ from "./domx.js";
import { signal, computed } from "./effect-shim.js";

const email = signal("");

const error = computed(() => {
  const v = email().trim();
  if (!v) return "Email is required";
  if (!v.includes("@")) return "Email must contain @";
  return "";
});

$("#email")
  .model(email)
  .bindClass(() => ({ invalid: !!error() }));

$("#error").bindText(error);
```

### **Why it works**

* `.bindText(error)` updates only the error node’s `textContent`.
* `.bindClass(() => ({ invalid: ... }))` toggles classes **without replacing** other classes.

### **Gotchas + best practices**

* Keep your `.bindClass()` map keys stable. DomX toggles only keys you return; it won’t “guess” old keys.

---

# **17.4 Recipe: Auto-Growing Textarea (Events + Cleanup-Aware Binding)**

A classic UX pattern, implemented with cleanup safety.

### **HTML**

```html
<textarea class="auto-grow"></textarea>
```

### **Code**

```js
import $ from "./domx.js";

$("textarea.auto-grow").each((el) => {
  const resize = () => {
    el.style.height = "auto";
    el.style.height = el.scrollHeight + "px";
  };

  // Bind via DomX so removal triggers cleanup
  $(el).on("input", resize);

  // Initial sizing
  resize();
});
```

### **Gotchas + best practices**

* `scrollHeight` is a layout read. For *many* textareas updating frequently, consider batching reads/writes via Chapter 10’s pipeline (`measure()`/`mutate()`).

---

# **17.5 Recipe: Infinite Scroll Feed ( `.onIntersect()` + `.bindList()` )**

Load more items when a sentinel enters the viewport.

### **HTML**

```html
<div id="feed"></div>
<div id="sentinel" style="height: 1px;"></div>
```

### **Code**

```js
import $ from "./domx.js";
import { signal } from "./effect-shim.js";

const feed = signal([]);
const loading = signal(false);

async function loadMore() {
  if (loading()) return;
  loading.set(true);

  // fake async fetch
  await new Promise((r) => setTimeout(r, 250));

  feed.set((arr) => {
    const base = arr.length;
    const next = Array.from({ length: 20 }, (_, i) => ({
      id: base + i + 1,
      title: `Item #${base + i + 1}`,
    }));
    return [...arr, ...next];
  });

  loading.set(false);
}

$("#feed").bindList(feed, {
  keyOf: (x) => x.id,
  render: (x) => {
    const card = document.createElement("div");
    card.className = "card";
    card.textContent = x.title;
    return card;
  },
});

$("#sentinel").onIntersect(
  (entry) => {
    if (entry.isIntersecting) loadMore();
  },
  { rootMargin: "300px" } // options object is supported as 2nd param
);

// initial load
loadMore();
```

### **Gotchas + best practices**

* DomX’s `.onIntersect()` creates **one IntersectionObserver per call** and unobserves the element on cleanup (it does not globally reuse observers). For dozens/hundreds of observed elements, consider managing your own shared `IntersectionObserver`.

---

# **17.6 Recipe: Modal / Dropdown Close-on-Outside + Escape ( `.onClickOutside()` + `.cleanup()` )**

A safe modal pattern that never leaks listeners.

### **HTML**

```html
<button id="open">Open</button>
<div id="portal"></div>
```

### **Code**

```js
import $ from "./domx.js";
import { signal, effect } from "./effect-shim.js";

const open = signal(false);

$("#open").on("click", () => open.set(true));

let modal = null;

effect(() => {
  if (open()) {
    modal = document.createElement("div");
    modal.id = "modal";
    modal.tabIndex = -1;
    modal.textContent = "Click outside or press Escape to close";

    $("#portal").append(modal);

    // Outside click (listener is attached to document internally)
    $(modal).onClickOutside(() => open.set(false));

    // Escape key: attach globally, but register cleanup on the modal element
    const onKey = (e) => {
      if (e.key === "Escape") open.set(false);
    };
    document.addEventListener("keydown", onKey);
    $(modal).cleanup(() => document.removeEventListener("keydown", onKey));

    modal.focus();
  } else if (modal) {
    // `.remove()` runs tree cleanups first, then removes from DOM
    $(modal).remove();
    modal = null;
  }
});
```

### **Gotchas + best practices**

* You cannot do `$(document).on(...)` because `DomX` collections store **Elements only** (not `document` / `window`). Use native global listeners and pair them with `.cleanup()` on a real element.

---

# **17.7 Recipe: SPA Navigation (Delegated Link Interception + Router Adapter)**

DomX doesn’t ship a router, but it’s perfect for **progressive enhancement**: intercept links only when a router is present.

### **HTML**

```html
<nav id="nav">
  <a href="/home" data-spa>Home</a>
  <a href="/settings" data-spa>Settings</a>
</nav>
```

### **Code**

```js
import $ from "./domx.js";

// Example router adapter (not part of DomX)
const router = {
  navigate(href, { replace = false } = {}) {
    // Your real router would do fetch + swap + history push/replace
    if (replace) history.replaceState({}, "", href);
    else history.pushState({}, "", href);
    console.log("[router] navigate:", href);
  },
};

$("#nav").delegate("a[data-spa]", "click", function (e, a) {
  const href = a.getAttribute("href") || "/";
  if (!router || typeof router.navigate !== "function") return;

  // respect normal browser gestures
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  if (a.target && a.target !== "_self") return;

  e.preventDefault();
  router.navigate(href, { replace: a.hasAttribute("data-replace") });
});
```

### **Why it works**

* `.delegate(selector, type, handler)` attaches one listener to the root and handles all matching descendants.
* It uses **capture** by default internally, so it’s robust in complex DOM trees.

---

# **17.8 Recipe: SDSPA Fallback (Router Failure → Full Navigation)**

If your SPA navigation fails (network/server error), fall back to a normal navigation.

### **Code**

```js
import $ from "./domx.js";

// Example router adapter (not DomX)
const router = {
  async navigate(href) {
    // Example: simulate failure for some paths
    if (href.includes("settings")) throw new Error("Route fetch failed");
    history.pushState({}, "", href);
  },
};

function hardNavigate(href) {
  window.location.href = href;
}

$(document.documentElement).delegate("a[data-spa]", "click", async function (e, a) {
  const href = a.getAttribute("href") || "/";
  if (!router || typeof router.navigate !== "function") return;

  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  if (a.target && a.target !== "_self") return;

  e.preventDefault();

  try {
    await router.navigate(href);
  } catch (err) {
    console.warn("[router] SPA failed; falling back:", err);
    hardNavigate(href);
  }
});
```

### **Gotchas + best practices**

* SDSPA is a reliability strategy: **assume failure can happen** and make it graceful.
* Keep fallback behavior simple: `window.location.href = href`.

---

# **17.9 Recipe: Route Guard (Unsaved Changes / Auth Check)**

Implement route guards in your delegated click handler using signals.

### **Code**

```js
import $ from "./domx.js";
import { signal } from "./effect-shim.js";

const dirty = signal(false);

// Mark dirty when inputs change
$("form").on("input", () => dirty.set(true));

// Example router adapter
const router = {
  navigate(href) {
    history.pushState({}, "", href);
    console.log("[router] navigate:", href);
  },
};

$(document.documentElement).delegate("a[data-spa]", "click", function (e, a) {
  const href = a.getAttribute("href") || "/";
  if (!router || typeof router.navigate !== "function") return;

  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  if (a.target && a.target !== "_self") return;

  // Guard
  if (dirty()) {
    const ok = window.confirm("You have unsaved changes. Leave anyway?");
    if (!ok) {
      e.preventDefault();
      return;
    }
    dirty.set(false);
  }

  e.preventDefault();
  router.navigate(href);
});
```

### **Gotchas + best practices**

* Route guarding is an application concern; DomX provides the ergonomic event + state wiring.
* Keep guards fast; heavy logic belongs in your router or page controller.

---

# **17.10 Recipe: Prefetching Links (Hover / Focus / Visible)**

DomX can coordinate prefetch behavior easily using `.on()` and `.onIntersect()`.

### **HTML**

```html
<a href="/products" data-prefetch>Products</a>
<a href="/pricing" data-prefetch>Pricing</a>
```

### **Code**

```js
import $ from "./domx.js";

// Example router adapter
const router = {
  prefetch(href) {
    console.log("[router] prefetch:", href);
    return Promise.resolve();
  },
};

// Hover/focus prefetch
$('a[data-prefetch]').on("mouseenter focus", (e) => {
  const a = e.currentTarget;
  const href = a.getAttribute("href") || "/";
  if (router && router.prefetch) router.prefetch(href).catch(() => {});
});

// Visible prefetch (optional)
$('a[data-prefetch]').each((a) => {
  let done = false;
  $(a).onIntersect(
    (entry) => {
      if (!entry.isIntersecting || done) return;
      done = true;
      const href = a.getAttribute("href") || "/";
      router.prefetch(href).catch(() => {});
    },
    { rootMargin: "200px" }
  );
});
```

### **Notes**

* This mirrors what directive-based systems often do, but you can keep it purely imperative here.
* If you use `directives.js`, its `rprefetch()` helper follows a similar strategy—DomX just gives you the low-level building blocks.

---

# **17.11 Recipe: Scroll Restoration (Measure/Mutate Pipeline)**

DomX includes a FastDOM-like pipeline:

* `measure(fn)` queues **layout reads**
* `mutate(fn)` queues **writes**
* the pipeline flushes reads **before** writes (reduces layout thrash)

### **Code**

```js
import { measure, mutate } from "./domx.js";

// app-level store
const scrollByPath = new Map();
let currentPath = location.pathname + location.search;

// Example router adapter
async function navigate(nextPath) {
  // Read current scroll (measure)
  const readY = measure(() => window.scrollY);

  // Do the navigation work (your router would swap content here)
  history.pushState({}, "", nextPath);

  // Store after measurement resolves
  const y = await readY;
  scrollByPath.set(currentPath, y);
  currentPath = nextPath;

  // Restore scroll (write)
  const restore = scrollByPath.get(currentPath) ?? 0;
  await mutate(() => window.scrollTo(0, restore));
}

// Example usage
document.getElementById("go")?.addEventListener("click", () => navigate("/somewhere"));
```

### **Gotchas + best practices**

* For best results, restore scroll **after** your new content is in the DOM.
* If you queue multiple reads/writes in one tick, the pipeline groups them, helping avoid forced reflow storms.

---

# **17.12 Recipe: SSR → Hydration (Safe “DOM Ready” Binding with `$(fn)`)**

DomX supports a “ready callback” form:

* `$(fn)` runs `fn` on `DOMContentLoaded` (or immediately if already ready)
* It returns an **empty collection**, so you **should not chain** from it

### **Server-rendered HTML**

```html
<div id="counter">
  <button id="inc">+</button>
  <span id="value">0</span>
</div>
```

### **Hydration script**

```js
import $ from "./domx.js";
import { signal } from "./effect-shim.js";

const count = signal(0);

$(function hydrate() {
  $("#value").bindText(() => String(count()));
  $("#inc").on("click", () => count.set((c) => c + 1));
});
```

### **Gotchas + best practices**

* ✅ Confirmed: `$(fn)` is supported (implemented in `toArray()`).
* Don’t write `$(fn).find(...)` — it won’t work because the returned collection is empty.

---

# **17.13 Recipe: Leak-Free Teardown When DOM Is Replaced Externally (Auto-Dispose)**

If nodes are removed *outside* DomX APIs (template re-render, morph, manual DOM removal), DomX can optionally observe removals and run cleanups automatically.

### **Code**

```js
import $ from "./domx.js";
import { configureDomxAutoDispose } from "./domx.js";
import { signal } from "./effect-shim.js";

// Enable (browser-only; requires MutationObserver)
configureDomxAutoDispose({ enabled: true });

const msg = signal("hello");

// Create a node
const box = document.createElement("div");
box.id = "box";
document.body.appendChild(box);

// Bind reactively (creates an effect + registers cleanup on #box)
$("#box").bindText(msg);

// Later: removed by some other system (not DomX)
box.remove();

// With auto-dispose enabled, DomX schedules cleanup.
// Subsequent updates won't keep running an effect tied to a detached node.
msg.set("world");
```

### **Gotchas + best practices**

* Auto-dispose is **optional** and returns `false` if unsupported (no `document` or no `MutationObserver`).
* Auto-dispose is **move-safe**: it defers and skips nodes that are still connected (e.g., moved/reinserted).

---

# **17.14 Recipe: Drag & Drop Reordering (Manual DOM Ops + `.bindList()`)**

A dependency-free reorderable list using HTML5 DnD + signal state.

### **HTML**

```html
<div id="list"></div>
```

### **Code**

```js
import $ from "./domx.js";
import { signal } from "./effect-shim.js";

const items = signal(["A", "B", "C", "D"]);

$("#list").bindList(items, {
  keyOf: (v) => v,
  render: (v) => {
    const row = document.createElement("div");
    row.className = "row";
    row.textContent = v;
    row.draggable = true;
    return row;
  },
  update: (el, item, index) => {
    el.ondragstart = (e) => {
      e.dataTransfer.setData("text/plain", item);
    };

    el.ondragover = (e) => e.preventDefault();

    el.ondrop = (e) => {
      e.preventDefault();

      const dropped = e.dataTransfer.getData("text/plain");
      const arr = items().slice();

      const from = arr.indexOf(dropped);
      const to = index;

      if (from < 0 || to < 0 || from === to) return;

      arr.splice(to, 0, arr.splice(from, 1)[0]);
      items.set(arr);
    };
  },
});
```

### **Gotchas + best practices**

* Use stable keys. Here we key by the item string (fine for unique values).
* For complex items, use IDs and a normalized data store.

---

# **17.15 Recipe: Declarative “Pulse on Update” Plugin ( `use()` + Bus Events )**

DomX supports **two extension channels**:

1. **Plugin hook methods** (called internally via `plug()`): `onUpdate`, `beforeHtml`, `afterHtml`, etc.
2. **Global event bus**: `on("insert:end", ...)`, `on("mutate:start", ...)`, etc.

This recipe combines both to animate inserted nodes and updated nodes.

### **Code**

```js
import { use } from "./domx.js";

const uninstall = use({
  install(domx) {
    // Animate elements that are inserted via DomX insert methods (append/prepend/before/after/etc)
    const offInsert = domx.on("insert:end", ({ el, op }) => {
      // Web Animations API (if available)
      if (el && el.animate) el.animate({ opacity: [0.6, 1] }, { duration: 120 });
    });

    // Return disposer from install() so DomX can uninstall cleanly
    return () => offInsert();
  },

  // Animate any element updated via DomX bindings or certain DOM writes
  onUpdate(el) {
    if (el && el.animate) el.animate({ transform: ["scale(0.995)", "scale(1)"] }, { duration: 90 });
  },
});

// Later, when you want to remove it:
// uninstall();
```

### **Gotchas + best practices**

> **Note**
> Plugin hooks and bus listeners are **best-effort**: DomX intentionally swallows plugin/listener errors and does not allow them to block DOM operations.

* If you need hard security enforcement (e.g., preventing unsafe HTML), enforce it **in your app logic**, not by throwing in plugin hooks.

---

# **17.16 Summary**

These recipes demonstrate DomX’s real-world strengths:

* **Reactive UI with minimal glue** (`.bindText`, `.bindClass`, `.model`, `.bindList`)
* **Non-blocking behavior** at scale (keyed reconciliation + cooperative scheduling)
* **Predictable teardown** (cleanup buckets + optional auto-dispose)
* **App-level patterns without framework lock-in**

  * SPA-enhanced links + SDSPA fallback
  * Guarded navigation
  * Prefetch + scroll restoration
* **Extensibility without dependencies**

  * plugin hooks (`onUpdate`, `beforeHtml`, `afterHtml`)
  * bus events (`insert:*`, `mutate:*`, `pipeline:*`, `dispose:auto`, `directive:*`)

---

Reply: **“Begin Chapter 18”** to continue.
