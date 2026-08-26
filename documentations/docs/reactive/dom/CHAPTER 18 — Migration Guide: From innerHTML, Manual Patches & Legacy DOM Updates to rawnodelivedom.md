# **RawNode Reactive — `resources/assets/js/reactive/libs/dom.js` Documentation**

## **CHAPTER 18 — Migration Guide: From `innerHTML`, Manual Patches & Legacy DOM Updates to `rawnodelivedom`**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter shows how to migrate existing DOM update code to `rawnodelivedom` safely.

It focuses on practical transitions from common patterns:

* `element.innerHTML = html`
* manual DOM patching
* list rebuilding
* full page reloads
* legacy morph-style utilities
* third-party widget regions
* route/outlet updates

The goal is not to turn `dom.js` into a framework. The goal is to replace fragile DOM replacement patterns with a predictable, keyed, state-aware morphing contract.

---

# **2. Migration Philosophy**

The safest migration rule is:

> **Keep your DOM ownership boundaries stable, then morph inside them.**

That means you usually do **not** start by morphing the whole page.

Instead, choose a stable root:

```html
<main id="outlet">
  <!-- page content -->
</main>
```

Then migrate updates into:

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

const outlet = document.getElementById("outlet");

morph(outlet, nextOutletHtml);
```

## **2.1 What changes after migration**

Before migration, code often does this:

```js
outlet.innerHTML = nextHtml;
```

That destroys and recreates descendants.

After migration:

```js
morph(outlet, `
  <main id="outlet">
    ${nextHtml}
  </main>
`);
```

The live DOM is reconciled in place where possible.

## **2.2 What you gain**

* Better focused input behavior
* Better list reordering with keys
* Fewer lost event listeners on reused nodes
* Lifecycle hooks for adds/moves/discards
* Static islands for widget ownership
* Optional scroll preservation

## **2.3 What you still own**

`rawnodelivedom` does **not** own:

* routing
* fetching
* sanitization
* component cleanup
* reactive state
* async scheduling
* app-level error boundaries

You layer those concerns around the morph call.

---

# **3. Migrating from `innerHTML` Replacement**

## **3.1 Before: destructive replacement**

```js
const outlet = document.getElementById("outlet");

outlet.innerHTML = `
  <h1>Dashboard</h1>
  <input id="search" value="Alice">
`;
```

This is simple, but it destroys existing children and creates new ones.

That can cause:

* lost focus
* lost cursor position
* lost live input state
* lost event listeners attached to descendants
* scroll jumps inside replaced containers

---

## **3.2 After: morph the stable root**

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

let outlet = document.getElementById("outlet");

outlet = morph(outlet, `
  <main id="outlet">
    <h1>Dashboard</h1>
    <input id="search" value="Alice">
  </main>
`);
```

## **3.3 Why the root wrapper matters**

`toElement(html)` returns only the first top-level node.

So this target is unsafe if you expect both nodes:

```js
morph(outlet, `
  <h1>Dashboard</h1>
  <input id="search" value="Alice">
`);
```

Only the first top-level node is used.

Use one root:

```js
morph(outlet, `
  <main id="outlet">
    <h1>Dashboard</h1>
    <input id="search" value="Alice">
  </main>
`);
```

---

# **4. Migrating from Manual Text Updates**

## **4.1 Before: imperative updates scattered across code**

```js
document.getElementById("title").textContent = page.title;
document.getElementById("count").textContent = String(page.count);
document.getElementById("status").className = page.online ? "online" : "offline";
```

This can work, but it spreads rendering logic across multiple mutation sites.

---

## **4.2 After: render one target and morph**

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

let root = document.getElementById("summary");

function renderSummary(page) {
  return `
    <section id="summary">
      <h1 id="title">${escapeHtml(page.title)}</h1>
      <p id="count">${page.count}</p>
      <p id="status" class="${page.online ? "online" : "offline"}">
        ${page.online ? "Online" : "Offline"}
      </p>
    </section>
  `;
}

root = morph(root, renderSummary({
  title: "Dashboard",
  count: 12,
  online: true,
}));

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
```

## **4.3 Migration benefit**

Rendering becomes declarative:

```text
state → target markup → morph
```

Instead of:

```text
state → scattered DOM mutations
```

> Warning
> Escaping dynamic text is your responsibility. `dom.js` does not sanitize or escape HTML.

---

# **5. Migrating Dynamic Lists**

Dynamic lists benefit the most from migration, but only if you add stable keys.

## **5.1 Before: rebuild the entire list**

```js
const list = document.getElementById("todos");

list.innerHTML = todos
  .map((todo) => `<li>${todo.title}</li>`)
  .join("");
```

This recreates every `<li>` on every render.

---

## **5.2 After: keyed list morphing**

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

let list = document.getElementById("todos");

function renderTodos(todos) {
  return `
    <ul id="todos">
      ${todos.map((todo) => `
        <li data-key="todo:${todo.id}">
          ${escapeHtml(todo.title)}
        </li>
      `).join("")}
    </ul>
  `;
}

list = morph(list, renderTodos([
  { id: 3, title: "Ship docs" },
  { id: 1, title: "Fix bug" },
  { id: 2, title: "Review PR" },
]));
```

## **5.3 Why `data-key` matters**

Without keys, the algorithm matches mostly by node type and tag name.

With keys:

```html
<li data-key="todo:3">
```

the algorithm can identify the same logical item across renders and move/reuse it.

## **5.4 Migration checklist for lists**

* Use `data-key`, not array index.
* Keep keys stable across renders.
* Keep keys unique within the morphed subtree.
* Keep item root tags stable (`li` stays `li`, `article` stays `article`).
* Avoid random keys.

---

# **6. Migrating Event Listeners**

## **6.1 Before: rebind listeners after every replacement**

```js
function render() {
  list.innerHTML = todos.map((todo) => `
    <button data-id="${todo.id}">
      ${todo.title}
    </button>
  `).join("");

  document.querySelectorAll("[data-id]").forEach((button) => {
    button.addEventListener("click", handleClick);
  });
}
```

This can accidentally attach duplicate listeners or lose listeners after replacement.

---

## **6.2 After: delegate from a stable root**

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

let list = document.getElementById("todos");

list.addEventListener("click", (event) => {
  const button = event.target.closest("[data-todo-id]");
  if (!button || !list.contains(button)) return;

  console.log("clicked todo", button.getAttribute("data-todo-id"));
});

function renderTodos(todos) {
  list = morph(list, `
    <ul id="todos">
      ${todos.map((todo) => `
        <li data-key="todo:${todo.id}">
          <button data-todo-id="${todo.id}">
            ${escapeHtml(todo.title)}
          </button>
        </li>
      `).join("")}
    </ul>
  `);
}
```

## **6.3 Why delegation pairs well with morphing**

A stable root listener survives child reconciliation.

If child nodes are reused, their direct listeners survive too. But delegation is still simpler for dynamic lists.

> Tip
> For route outlets and frequently changing lists, prefer event delegation from a stable root.

---

# **7. Migrating Third-Party Widgets**

Third-party widgets often mutate their own DOM. If morphing tries to reconcile that same subtree, you can get conflicts.

## **7.1 Before: widget root gets replaced**

```js
outlet.innerHTML = `
  <section>
    <div id="map"></div>
  </section>
`;

mountMap(document.getElementById("map"));
```

The next update may destroy `#map`.

---

## **7.2 After: mark the widget as a static island**

Target markup:

```html
<div id="map" data-rn-nomorph></div>
```

Morph usage:

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

morph(outlet, `
  <section id="page">
    <h1>Location</h1>
    <div id="map" data-rn-nomorph></div>
  </section>
`);
```

## **7.3 Better: put global widgets outside the outlet**

```html
<main id="outlet"></main>
<div id="modal-root"></div>
<div id="map-root"></div>
```

Then morph only:

```js
morph(document.getElementById("outlet"), nextOutletHtml);
```

## **7.4 Migration recommendation**

Use this order:

1. Put long-lived widgets outside the morph root when possible.
2. If they must be inside, mark target markup with `data-rn-nomorph`.
3. If widgets can be removed, clean them up with `onNodeDiscarded`.

---

# **8. Migrating Form Updates**

Forms are where destructive DOM replacement hurts most.

## **8.1 Before: render wipes focused input**

```js
form.innerHTML = `
  <input id="email" value="${email}">
`;
```

If the user is typing during an update, the field can reset.

---

## **8.2 After: stable keyed form controls**

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

let form = document.getElementById("profile-form");

form = morph(form, `
  <form id="profile-form">
    <label>
      Email
      <input id="email" data-key="field:email" value="${escapeAttr(email)}">
    </label>
  </form>
`, {
  preserveFocus: true,
  preserveActiveValue: true,
});

function escapeAttr(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
```

## **8.3 When the server must overwrite the active input**

Use target-side:

```html
<input id="email" data-rn-force-value value="corrected@example.com">
```

This tells the `INPUT` handler to apply the target value even when focused.

## **8.4 Form migration notes**

* Keep inputs keyed or id-stable.
* Avoid replacing form controls unnecessarily.
* Test focused typing in real browsers.
* Use `data-rn-force-value` only when the target must win.

---

# **9. Migrating Full Page Reloads to Soft Navigation**

## **9.1 Before: hard navigation**

```js
location.href = nextUrl;
```

This reloads the full page.

---

## **9.2 After: fetch, extract outlet, morph**

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

let outlet = document.getElementById("outlet");

async function softNavigate(url) {
  const response = await fetch(url, {
    headers: { "X-Requested-With": "rawnode-spa" },
  });

  if (!response.ok) {
    location.href = url;
    return;
  }

  const html = await response.text();
  const doc = new DOMParser().parseFromString(html, "text/html");
  const nextOutlet = doc.querySelector("#outlet");

  if (!nextOutlet) {
    location.href = url;
    return;
  }

  outlet = morph(outlet, nextOutlet.outerHTML, {
    preserveFocus: true,
    preserveActiveValue: true,
  });

  history.pushState({}, "", url);
}
```

## **9.3 Migration recommendation**

Start with an SDSPA-style fallback:

```js
try {
  await softNavigate(url);
} catch {
  location.href = url;
}
```

That way the app remains functional even when soft navigation fails.

---

# **10. Migrating from Legacy Morph Utilities**

If you already use another DOM morphing utility, migrate in small steps.

## **10.1 Map the basic call**

Legacy pattern:

```js
legacyMorph(from, to);
```

`rawnodelivedom` pattern:

```js
morph(from, to);
```

## **10.2 Verify key behavior**

`rawnodelivedom` default keys are:

```text
data-key → id attribute → node.id
```

If your legacy utility used a different key convention, provide `getNodeKey`:

```js
morph(from, to, {
  getNodeKey(node) {
    if (!node || node.nodeType !== 1) return null;
    return node.getAttribute("data-id") || null;
  },
});
```

## **10.3 Verify skip behavior**

Default no-morph attribute:

```html
data-rn-nomorph
```

If your legacy utility used another attribute, configure it:

```js
morph(from, to, {
  staticAttr: "data-no-morph",
});
```

## **10.4 Verify hook semantics**

Do not assume hook behavior matches a different library.

Important `rawnodelivedom` facts:

* `onAfterMorphEl` is not guaranteed after early vetoes.
* keyed removals can be deferred.
* `onBeforeNodeReuse: false` can replace without normal discard cleanup.
* static skipping is based on the **target** element.

---

# **11. Migration Risk Matrix**

| Migration area                  | Risk                                         | Recommended mitigation                                 |
| ------------------------------- | -------------------------------------------- | ------------------------------------------------------ |
| `innerHTML` → morph             | multi-root target ignored after first root   | Wrap target in one stable root.                        |
| list rebuild → keyed morph      | unstable/duplicate keys                      | Use stable unique `data-key`.                          |
| direct listeners → reused nodes | direct listeners disappear on replaced nodes | Use delegation from stable root.                       |
| widget DOM → morph root         | widget subtree overwritten                   | Use `data-rn-nomorph` or move widget outside outlet.   |
| form replacement → morph        | active values overwritten if target differs  | Keep controls stable; use `preserveActiveValue`; test. |
| full reload → soft morph        | stale fetch responses                        | Abort in-flight navigations at router layer.           |
| legacy morph → `rawnodelivedom` | hook semantics differ                        | Add tracing hooks during migration.                    |
| untrusted HTML → morph          | XSS / unsafe attributes                      | Sanitize before morphing.                              |

---

# **12. Phased Migration Plan**

## **12.1 Phase 1 — Choose stable roots**

Pick one or more stable containers:

```html
<main id="outlet"></main>
<section id="cart"></section>
<ul id="notifications"></ul>
```

Avoid morphing `document.body` during early migration.

---

## **12.2 Phase 2 — Replace destructive updates**

Change:

```js
root.innerHTML = html;
```

To:

```js
root = morph(root, `<section id="${root.id}">${html}</section>`);
```

Use the correct root tag and attributes for your actual container.

---

## **12.3 Phase 3 — Add keys**

Add `data-key` to dynamic repeated content:

```html
<li data-key="notification:abc123"></li>
```

---

## **12.4 Phase 4 — Protect islands**

Add:

```html
data-rn-nomorph
```

to target markup for third-party roots.

---

## **12.5 Phase 5 — Add instrumentation hooks**

During migration, collect counts:

```js
const counts = { added: 0, moved: 0, discarded: 0 };

root = morph(root, nextHtml, {
  onNodeAdded() {
    counts.added++;
  },
  onNodeMoved() {
    counts.moved++;
  },
  onNodeDiscarded() {
    counts.discarded++;
  },
});

console.log(counts);
```

If `discarded` is unexpectedly high, keys or tag stability are likely wrong.

---

# **13. Production Migration Checklist**

Before shipping the migrated code:

* [ ] Every string target has exactly one root node.
* [ ] Morph roots are stable and captured from the return value when needed.
* [ ] Dynamic lists use stable `data-key` values.
* [ ] Event listeners are delegated or attached to nodes that are guaranteed to survive.
* [ ] Third-party widgets are outside the morph root or marked `data-rn-nomorph`.
* [ ] Forms are tested while focused and actively typing.
* [ ] Untrusted HTML is sanitized before morphing.
* [ ] Navigation morphs have fallback behavior.
* [ ] Debug hooks show reasonable add/move/discard counts.
* [ ] No code depends on non-public internals like `morphAsync()`.

---

# **14. Summary**

Migrating to `rawnodelivedom` is usually straightforward:

```js
root = morph(root, nextHtml);
```

But production-grade migration depends on a few important rules:

* use one stable root
* add real keys
* protect widget islands
* keep event ownership clear
* sanitize before morphing
* use hooks for cleanup and diagnostics
* treat the return value as the final root

Done this way, migration replaces destructive DOM updates with a stable, state-aware reconciliation pipeline.

---

Reply: “Begin Chapter 19” to continue.
