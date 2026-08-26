# **RawNode Reactive — `resources/assets/js/reactive/libs/domx.js` Documentation**

## **CHAPTER 21 — Migration Guide: From Native DOM, jQuery-Style Code, and Imperative Widgets to DomX**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **21.1 Purpose of This Chapter**

This chapter helps you migrate existing frontend code to DomX safely and incrementally.

DomX is intentionally familiar if you have used:

* native DOM APIs
* jQuery-style selectors and chains
* small imperative widgets
* server-rendered pages with progressive enhancement
* reactive signal/effect systems

But DomX is **not** a drop-in clone of any of those systems.

The biggest migration mindset is:

> **DomX keeps native DOM directness, adds cleanup discipline, and makes unsafe behavior explicit.**

This chapter shows how to migrate common patterns without accidentally changing security, lifecycle, or performance behavior.

---

# **21.2 Migration Strategy Overview**

You do not need to rewrite an entire app at once.

DomX works well as an incremental layer:

```txt
Existing HTML / SSR output
        │
        ▼
Progressive enhancement with $()
        │
        ▼
Event binding + safe DOM updates
        │
        ▼
Reactive bindings where useful
        │
        ▼
Cleanup-aware widgets
        │
        ▼
Optional auto-dispose / plugins / pipeline
```

Recommended migration order:

1. Replace small native DOM helper code with `$()` collections.
2. Replace unsafe string insertion with safe `.text()` / safe `.html()`.
3. Replace manual event listener cleanup with DomX `.on()` / `.cleanup()`.
4. Introduce signals and `.bind*()` methods gradually.
5. Use `.bindList()` only where keyed rendering is useful.
6. Enable auto-dispose only when nodes are removed outside DomX.

---

# **21.3 Migrating from Native DOM APIs**

## **21.3.1 Selection**

### Native DOM

```js
const buttons = document.querySelectorAll(".btn");

buttons.forEach((btn) => {
  btn.classList.add("ready");
});
```

### DomX

```js
import $ from "./domx.js";

$(".btn").addClass("ready");
```

### What changes?

DomX wraps matching elements in a `DomX` collection.

Important differences:

* DomX stores **Element nodes only**.
* DomX deduplicates elements.
* Empty selections are safe and usually no-op.

---

## **21.3.2 Scoped selection**

### Native DOM

```js
const root = document.querySelector("#sidebar");
const links = root.querySelectorAll("a");

links.forEach((a) => {
  a.classList.add("sidebar-link");
});
```

### DomX

```js
const sidebar = $("#sidebar");

$("a", sidebar).addClass("sidebar-link");
```

or:

```js
$("#sidebar").find("a").addClass("sidebar-link");
```

### Best practice

Use scoped selectors inside widgets and components:

```js
function mountSidebar(root) {
  const dx = $(root);

  dx.find("a").addClass("sidebar-link");
}
```

This keeps DOM behavior local and avoids accidental global matches.

---

# **21.4 Migrating DOMContentLoaded / Boot Code**

## **21.4.1 Native DOM ready**

```js
document.addEventListener("DOMContentLoaded", () => {
  document.querySelector("#app").classList.add("ready");
});
```

## **21.4.2 DomX ready callback**

```js
import $ from "./domx.js";

$(() => {
  $("#app").addClass("ready");
});
```

## **Important migration rule**

`$(fn)` is a **ready callback**, not a selected collection.

Do not write:

```js
$(function () {
  // ...
}).addClass("ready"); // wrong: $(fn) returns an empty DomX collection
```

Do this:

```js
$(() => {
  $("#app").addClass("ready");
});
```

---

# **21.5 Migrating Text Updates**

## **21.5.1 Native DOM**

```js
document.querySelector("#message").textContent = message;
```

## **21.5.2 DomX**

```js
$("#message").text(message);
```

## **Getter form**

Native:

```js
const text = document.querySelector("#message")?.textContent ?? "";
```

DomX:

```js
const text = $("#message").text();
```

### Best practice

For user-provided content, use `.text()` or safe `.html()`.

```js
$("#profile-name").text(user.name);
```

This avoids accidental HTML injection.

---

# **21.6 Migrating HTML Updates**

This is where many migrations must be careful.

DomX deliberately changes the usual expectation of `.html()`.

---

## **21.6.1 Native `innerHTML`**

```js
document.querySelector("#content").innerHTML = html;
```

## **21.6.2 DomX safe default**

```js
$("#content").html(html);
```

This writes text, not parsed HTML.

If `html` is:

```html
<strong>Hello</strong>
```

DomX safe `.html(html)` displays the literal text:

```txt
<strong>Hello</strong>
```

---

## **21.6.3 Explicit unsafe HTML**

```js
$("#content").htmlUnsafe(html);
```

or:

```js
$("#content").html(html, { unsafe: true });
```

### Migration warning

Do **not** blindly replace native `innerHTML` with `.htmlUnsafe()`.

First classify the source:

| HTML source                      | Recommended DomX migration                             |
| -------------------------------- | ------------------------------------------------------ |
| User-generated content           | `.html(value)` safe mode, or sanitize first            |
| Trusted server template          | `.htmlUnsafe(value)` can be acceptable                 |
| CMS/admin-authored content       | sanitize or enforce allow-list                         |
| Static known string              | `.htmlUnsafe(value)` is acceptable if truly controlled |
| Dynamic string from URL/API/user | avoid unsafe path unless sanitized                     |

---

## **21.6.4 Reactive HTML migration**

Native/manual:

```js
function render() {
  content.innerHTML = state.html;
}
```

DomX safe:

```js
$("#content").bindHtml(() => stateHtml());
```

DomX unsafe with sanitizer:

```js
$("#content").bindHtml(
  () => stateHtml(),
  {
    unsafe: true,
    sanitize(html) {
      return sanitizeHtml(html);
    },
  }
);
```

> **Note**
> `sanitizeHtml()` is your application-provided sanitizer. DomX does not ship a sanitizer.

---

# **21.7 Migrating Attribute, Dataset, and ARIA Updates**

## **21.7.1 Attributes**

Native:

```js
el.setAttribute("aria-busy", "true");
```

DomX:

```js
$("#panel").attr("aria-busy", "true");
```

Multiple attributes:

```js
$("#panel").attr({
  role: "region",
  tabindex: "-1",
});
```

---

## **21.7.2 Dataset**

Native:

```js
el.dataset.id = String(id);
el.dataset.state = "active";
```

DomX:

```js
$("#item").data({
  id,
  state: "active",
});
```

---

## **21.7.3 ARIA helper**

Native:

```js
button.setAttribute("aria-expanded", "true");
button.setAttribute("aria-controls", "menu");
```

DomX:

```js
$("#button").aria({
  expanded: "true",
  controls: "menu",
});
```

This maps keys to `aria-*` attributes:

```js
aria({ expanded: "true" })
```

becomes:

```html
aria-expanded="true"
```

---

# **21.8 Migrating Class and Style Updates**

## **21.8.1 Classes**

Native:

```js
el.classList.add("active", "visible");
el.classList.remove("hidden");
```

DomX:

```js
$("#box")
  .addClass("active visible")
  .removeClass("hidden");
```

---

## **21.8.2 Important `toggleClass()` difference**

Native `classList.toggle("active")` flips the class.

DomX `.toggleClass(c, force)` always coerces `force`:

```js
$(".box").toggleClass("active");
```

Because `force` is `undefined`, `!!force` is `false`, so this removes the class.

Use:

```js
$(".box").toggleClass("active", true);
$(".box").toggleClass("active", false);
```

For flip behavior, use native logic:

```js
$(".box").each((el) => {
  el.classList.toggle("active");
});
```

---

## **21.8.3 Styles**

Native:

```js
el.style.opacity = "1";
el.style.transform = "translateY(0)";
```

DomX:

```js
$("#box").css({
  opacity: "1",
  transform: "translateY(0)",
});
```

CSS custom properties:

```js
$("#box").cssVar("accent-color", "#4f46e5");
```

Equivalent CSS variable name:

```css
--accent-color
```

DomX automatically prefixes missing `--`.

---

# **21.9 Migrating Event Listeners**

## **21.9.1 Native event binding**

```js
const btn = document.querySelector("#save");

function onClick(e) {
  save();
}

btn.addEventListener("click", onClick);

// later
btn.removeEventListener("click", onClick);
```

## **21.9.2 DomX event binding**

```js
$("#save").on("click", () => {
  save();
});
```

DomX automatically registers cleanup for the listener.

If the element is later removed through DomX:

```js
$("#save").remove();
```

the event listener cleanup runs before removal.

---

## **21.9.3 Multiple events**

Native:

```js
el.addEventListener("mouseenter", onHover);
el.addEventListener("focus", onHover);
```

DomX:

```js
$("#card").on("mouseenter focus", onHover);
```

---

## **21.9.4 One-time listeners**

Native:

```js
el.addEventListener("transitionend", done, { once: true });
```

DomX:

```js
$("#panel").once("transitionend", done);
```

---

# **21.10 Migrating Delegated Events**

## **21.10.1 Native delegation**

```js
document.querySelector("#list").addEventListener("click", (e) => {
  const item = e.target.closest(".item");
  if (!item) return;

  handleItem(item);
});
```

## **21.10.2 DomX delegation**

```js
$("#list").delegate(".item", "click", (e, item) => {
  handleItem(item);
});
```

DomX walks from `e.target` up to the delegated root and calls the handler when it finds a matching element.

### Important behavior

DomX delegation uses capture by default.

This is good for robustness, but if you depend on bubble-phase cancellation, pass options deliberately:

```js
$("#list").delegate(".item", "click", handler, {
  capture: false,
});
```

---

# **21.11 Migrating Manual Cleanup Code**

## **21.11.1 Native cleanup pattern**

```js
function mountWidget(el) {
  const timer = setInterval(tick, 1000);

  const onClick = () => {};
  el.addEventListener("click", onClick);

  return function destroy() {
    clearInterval(timer);
    el.removeEventListener("click", onClick);
  };
}
```

## **21.11.2 DomX cleanup pattern**

```js
function mountWidget(el) {
  const timer = setInterval(tick, 1000);

  $(el).on("click", () => {
    // click behavior
  });

  $(el).cleanup(() => {
    clearInterval(timer);
  });
}
```

Then teardown can be:

```js
$(el).dispose();
```

or:

```js
$(el).remove();
```

---

## **21.11.3 Migrating third-party widgets**

Native:

```js
const instance = ThirdPartyWidget.mount(el);

return () => instance.destroy();
```

DomX:

```js
const instance = ThirdPartyWidget.mount(el);

$(el).cleanup(() => {
  instance.destroy();
});
```

If the widget may be removed by external rendering, enable auto-dispose:

```js
configureDomxAutoDispose({ enabled: true });
```

---

# **21.12 Migrating Form State**

## **21.12.1 Native input state**

```js
const input = document.querySelector("#name");
let name = "";

input.addEventListener("input", () => {
  name = input.value;
});

function render() {
  input.value = name;
}
```

## **21.12.2 DomX with signal model**

```js
import { signal } from "./effect-shim.js";

const name = signal("");

$("#name").model(name);
```

`.model()` handles:

* DOM → signal on `input` / `change`
* signal → DOM through an effect
* cleanup of listeners and effect disposer

---

## **21.12.3 Parse and format migration**

Native:

```js
input.addEventListener("input", () => {
  age = Number(input.value);
});

input.value = String(age);
```

DomX:

```js
const age = signal(0);

$("#age").model(age, {
  parse: (v) => Number(v),
  format: (v) => String(v ?? ""),
});
```

---

# **21.13 Migrating Reactive UI Updates**

## **21.13.1 Manual render function**

```js
function render() {
  titleEl.textContent = state.title;
  button.disabled = state.saving;
}

subscribe(render);
```

## **21.13.2 DomX bindings**

```js
$("#title").bindText(() => state.title());
$("#save").bindAttr("disabled", () => state.saving());
```

or if using signals directly:

```js
$("#title").bindText(titleSignal);
$("#save").bindAttr("disabled", savingSignal);
```

---

## **21.13.3 Migrating show/hide logic**

Native:

```js
panel.style.display = isOpen ? "" : "none";
```

DomX:

```js
$("#panel").show(() => isOpen());
```

Imperative version:

```js
$("#panel").toggle(isOpen());
```

---

# **21.14 Migrating Lists**

## **21.14.1 Native full rerender**

```js
function renderList(items) {
  list.innerHTML = "";

  for (const item of items) {
    const li = document.createElement("li");
    li.textContent = item.label;
    list.appendChild(li);
  }
}
```

## **21.14.2 DomX keyed list**

```js
$("#list").bindList(
  () => items(),
  {
    keyOf: (item) => item.id,

    render: (item) => {
      const li = document.createElement("li");
      li.textContent = item.label;
      return li;
    },

    update: (li, item) => {
      li.textContent = item.label;
    },

    empty: () => {
      const li = document.createElement("li");
      li.textContent = "No items.";
      return li;
    },
  }
);
```

## **21.14.3 Migration rules for lists**

| Existing list behavior    | DomX migration                                      |
| ------------------------- | --------------------------------------------------- |
| static list               | `.append()` / `.prepend()` may be enough            |
| small reactive list       | `.bindList()` is fine                               |
| reorderable list          | always provide stable `keyOf`                       |
| large list                | use stable keys + cheap `update()`                  |
| virtualized list          | keep virtualization at app level; use DomX for rows |
| list items with listeners | bind listeners inside `render()` using DomX         |

---

# **21.15 Migrating Layout Reads and Writes**

## **21.15.1 Native layout code**

```js
const rect = el.getBoundingClientRect();
el.style.width = rect.width + 20 + "px";
```

This is fine occasionally, but repeated read/write interleaving can cause layout thrash.

## **21.15.2 DomX pipeline**

```js
import { measure, mutate } from "./domx.js";

const rect = await measure(() => el.getBoundingClientRect());

await mutate(() => {
  el.style.width = rect.width + 20 + "px";
});
```

## **21.15.3 Migration rule**

Use the pipeline when:

* layout reads happen in loops
* animations depend on measurements
* many elements update in the same frame
* your code alternates reads and writes

---

# **21.16 Migrating jQuery-Style Code**

DomX intentionally has some jQuery-like ergonomics, but it is not jQuery.

---

## **21.16.1 Common jQuery-style replacements**

| jQuery-style pattern             | DomX equivalent                                 |
| -------------------------------- | ----------------------------------------------- |
| `$(".x").text("Hi")`             | `$(".x").text("Hi")`                            |
| `$(".x").html("<b>Hi</b>")`      | `$(".x").htmlUnsafe("<b>Hi</b>")` for real HTML |
| `$(".x").attr("id")`             | `$(".x").attr("id")`                            |
| `$(".x").attr("id", "a")`        | `$(".x").attr("id", "a")`                       |
| `$(".x").removeAttr("id")`       | `$(".x").removeAttr("id")`                      |
| `$(".x").css("display", "none")` | `$(".x").css("display", "none")`                |
| `$(".x").addClass("a b")`        | `$(".x").addClass("a b")`                       |
| `$(".x").removeClass("a b")`     | `$(".x").removeClass("a b")`                    |
| `$(".x").val()`                  | `$(".x").val()`                                 |
| `$(".x").val("abc")`             | `$(".x").val("abc")`                            |
| `$(".x").append(node)`           | `$(".x").append(node)`                          |
| `$(".x").remove()`               | `$(".x").remove()`                              |
| `$(".x").on("click", fn)`        | `$(".x").on("click", fn)`                       |
| `$(".x").one("click", fn)`       | `$(".x").once("click", fn)`                     |
| `$(".x").closest(".a")`          | `$(".x").closest(".a")`                         |
| `$(".x").children()`             | `$(".x").children()`                            |
| `$(".x").parent()`               | `$(".x").parent()`                              |

---

## **21.16.2 Important jQuery differences**

| jQuery expectation                         | DomX behavior                                      |
| ------------------------------------------ | -------------------------------------------------- |
| `html("<b>x</b>")` parses HTML             | `.html("<b>x</b>")` is safe text                   |
| `$("<div>")` creates an element            | `$("<div>")` is treated as a selector              |
| `.toggleClass("x")` flips class            | `.toggleClass("x")` removes unless force is truthy |
| collections can include text/comment nodes | DomX collections keep Element nodes only           |
| event cleanup is mostly manual             | DomX `.on()` registers cleanup automatically       |
| plugins often mutate global `$`            | DomX plugins use `use(plugin)` or `__DX__.proto`   |

---

# **21.17 Migrating Unsafe HTML Factories**

If old code uses string HTML as a factory:

```js
const card = $("<div class='card'>Hello</div>");
```

Do not migrate it directly to DomX.

DomX `$()` does not create elements from HTML strings.

Use native DOM creation:

```js
const card = document.createElement("div");
card.className = "card";
card.textContent = "Hello";

$("#list").append(card);
```

Or, only for trusted markup:

```js
$("#list").append("<div class='card'>Hello</div>", {
  unsafe: true,
});
```

### Recommended production pattern

Prefer small helper factories:

```js
function createCard(title) {
  const card = document.createElement("article");
  card.className = "card";

  const h2 = document.createElement("h2");
  h2.textContent = title;

  card.append(h2);
  return card;
}

$("#list").append(createCard("Welcome"));
```

This keeps content safe and avoids string parsing.

---

# **21.18 Migrating Widgets to Cleanup-Aware Mount Functions**

A clean DomX widget usually has this shape:

```js
import $ from "./domx.js";

export function mountWidget(root) {
  const dx = $(root);

  dx.addClass("widget-ready");

  dx.find("button.close").on("click", () => {
    dx.remove();
  });

  dx.cleanup(() => {
    console.log("widget disposed");
  });

  return dx;
}
```

Usage:

```js
$(() => {
  mountWidget(document.querySelector("#widget"));
});
```

If your widget creates resources:

```js
export function mountClock(root) {
  const dx = $(root);

  const id = setInterval(() => {
    dx.text(new Date().toLocaleTimeString());
  }, 1000);

  dx.cleanup(() => clearInterval(id));

  return dx;
}
```

Now the widget is safe to remove:

```js
$("#clock").remove();
```

---

# **21.19 Migrating Pages with External DOM Replacement**

If another system controls DOM replacement, DomX cannot automatically know unless auto-dispose is enabled.

Examples:

* server-driven morphing
* route outlet replacement
* third-party widgets
* direct `container.innerHTML = ...`
* manual `removeChild()`

Enable:

```js
configureDomxAutoDispose({
  enabled: true,
  root: document.querySelector("#app"),
  subtree: true,
});
```

Then DomX can run cleanups when removed nodes remain disconnected.

### Still prefer explicit cleanup when possible

```js
const outlet = $("#outlet");

outlet.dispose();
outlet.htmlUnsafe(serverHtml);
```

or:

```js
$("#old-view").remove();
$("#outlet").append(newView);
```

---

# **21.20 Migration Anti-Patterns**

## **Anti-pattern 1 — Blindly replacing `innerHTML` with `.htmlUnsafe()`**

Bad:

```js
$("#content").htmlUnsafe(apiResponse.html);
```

Better:

```js
$("#content").bindHtml(
  () => apiResponseHtml(),
  {
    unsafe: true,
    sanitize: sanitizeHtml,
  }
);
```

or safe text:

```js
$("#content").html(apiResponse.html);
```

---

## **Anti-pattern 2 — Using `.replaceWith()` for teardown-heavy nodes without disposing**

Bad:

```js
$("#widget").replaceWith(newWidget);
```

Better:

```js
const widget = $("#widget");
widget.dispose();
widget.replaceWith(newWidget);
```

or:

```js
$("#widget").remove();
$("#mount").append(newWidget);
```

---

## **Anti-pattern 3 — Rebinding events every render**

Bad:

```js
function render() {
  $(".save").on("click", save);
}
```

If `render()` runs repeatedly, listeners may accumulate.

Better:

```js
$("#form").delegate(".save", "click", () => {
  save();
});
```

or bind once at mount time:

```js
function mountForm(root) {
  $(root).find(".save").on("click", save);
}
```

---

## **Anti-pattern 4 — Index keys for reorderable lists**

Bad:

```js
$("#list").bindList(items, {
  keyOf: (_item, i) => i,
  render,
});
```

Better:

```js
$("#list").bindList(items, {
  keyOf: (item) => item.id,
  render,
});
```

---

## **Anti-pattern 5 — Treating plugin hooks as security gates**

Bad:

```js
use({
  beforeHtml(el, html) {
    if (html.includes("<script")) throw new Error("blocked");
  },
});
```

DomX swallows plugin errors.

Better:

```js
$("#content").bindHtml(getHtml, {
  unsafe: true,
  sanitize: sanitizeHtml,
});
```

or sanitize before calling DomX:

```js
$("#content").htmlUnsafe(sanitizeHtml(html));
```

---

# **21.21 Migration Completion Checklist**

Use this checklist once a file or widget has been migrated.

## Selection and boot

* [ ] All DOM initialization happens after DOM-ready or after the element exists.
* [ ] Scoped selectors are used inside widgets.
* [ ] No code expects `$("<div>")` to create elements.

## Content safety

* [ ] User content uses `.text()` or safe `.html()`.
* [ ] Unsafe HTML paths are audited.
* [ ] Sanitization exists where untrusted HTML is rendered.
* [ ] URL attributes are validated with an allow-list.

## Lifecycle

* [ ] Event listeners are bound with `.on()` / `.delegate()` where possible.
* [ ] Timers, observers, and third-party instances use `.cleanup()`.
* [ ] Destructive teardown uses `.remove()` or `.dispose()`.
* [ ] `.replaceWith()` is preceded by `.dispose()` when root cleanup matters.
* [ ] Auto-dispose is enabled if external systems remove DOM.

## Reactivity

* [ ] Reactive text uses `.bindText()`.
* [ ] Reactive attributes use `.bindAttr()`.
* [ ] Inputs use `.model(signal)` when writable state is needed.
* [ ] Large dynamic lists use `.bindList()` with stable keys.

## Performance

* [ ] Layout reads/writes use `measure()` / `mutate()` when repeated.
* [ ] Large per-element work uses `.batch()`.
* [ ] Plugins avoid heavy synchronous hooks.
* [ ] Large list `update()` functions are minimal.

---

# **21.22 Summary**

A good DomX migration does not try to recreate a framework.

It keeps what is already strong about native DOM:

* direct element access
* predictable browser APIs
* no build requirement

…and adds DomX’s production-focused guardrails:

* safe-by-default content
* chainable ergonomics
* reactive bindings
* cleanup ownership
* cooperative scheduling
* plugin and event observability

The safest migration path is incremental:

```txt
Native DOM / jQuery-style code
        │
        ▼
DomX selection + safe updates
        │
        ▼
DomX event cleanup
        │
        ▼
Reactive bindings
        │
        ▼
Keyed lists + scheduling
        │
        ▼
Plugins / instrumentation / auto-dispose
```

The final rule:

> **Migrate behavior first, then add reactivity and scheduling only where they solve real problems.**

---

Reply: **“Begin Chapter 22”** to continue.
