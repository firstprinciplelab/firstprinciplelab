# **RawNode Reactive — domx.js Documentation**

## **CHAPTER 4 — Quick Start (Minimal Example)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Quick Start Goal**

In this chapter you will build a **tiny, build-free, reactive “mini app”** using:

* **`$()` / `DomX`** for DOM selection + chaining
* **`signal()`** from `effect-shim.js` for reactive state
* **Reactive bindings**: `.bindText()`, `.model()`, `.bindList()`
* **DOM events**: `.on()`
* **Safe-by-default DOM insertion** (strings become **Text nodes** unless explicitly marked unsafe)

This is the smallest “real” setup that proves DomX’s core promise: **direct DOM + fine-grained reactivity + deterministic cleanup**.  

---

# **2. Minimal Setup (No Build Step)**

## **2.1 Use ESM imports (recommended)**

DomX is written as an ES module. The cleanest build-free usage is:

* Serve the files as static assets
* Import them from a `<script type="module">`

> Note
> DomX’s selector `$()` uses `querySelectorAll()` for **string selectors**. It is not an HTML-string element factory.
> To create elements, use `document.createElement()` (recommended) or `.append(html, { unsafe: true })` when you explicitly want HTML parsing. 

---

# **3. Quick Start App (Copy/Paste Runnable)**

## **3.1 `index.html`**

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>DomX Quick Start</title>
    <style>
      body { font-family: system-ui, sans-serif; padding: 16px; }
      #app { display: grid; gap: 12px; max-width: 560px; }
      .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
      input { padding: 6px 8px; }
      button { padding: 6px 10px; }
      ul { margin: 0; padding-left: 18px; }
      code { background: rgba(0,0,0,.06); padding: 1px 4px; border-radius: 4px; }
    </style>
  </head>

  <body>
    <div id="app">
      <div class="row">
        <button id="inc">Increment</button>
        <strong>Count:</strong> <span id="count"></span>
      </div>

      <div class="row">
        <label>
          Name:
          <input id="name" placeholder="Type a name..." />
        </label>
        <span>Hello, <strong id="hello"></strong>!</span>
      </div>

      <div class="row">
        <button id="add">Add item</button>
        <button id="clear">Clear</button>
      </div>

      <div>
        <strong>Items</strong>
        <ul id="items"></ul>
      </div>

      <div>
        <strong>Safe insertion demo</strong>
        <div id="safe-demo"></div>
      </div>
    </div>

    <script type="module">
      // Adjust these import paths to match how you serve the RawNode assets.
      import $ from "./resources/assets/js/reactive/libs/domx.js";
      import { signal } from "./resources/assets/js/reactive/libs/effect-shim.js";

      // DOM-ready convenience: $(fn) schedules fn at DOMContentLoaded (or runs immediately).
      $(function bootstrap() {
        // --- Reactive state ---
        const count = signal(0);
        const name  = signal("World");

        const items = signal([
          { id: 1, label: "Alpha" },
          { id: 2, label: "Beta"  },
        ]);

        // --- Bindings ---
        $("#count").bindText(count);
        $("#hello").bindText(name);

        // Two-way binding: input <-> signal
        $("#name").model(name);

        // List rendering: keyed reconciliation + optional empty placeholder
        $("#items").bindList(items, {
          keyOf: (item) => item.id,
          render: (item) => {
            const li = document.createElement("li");
            li.textContent = item.label;
            return li;
          },
          update: (li, item) => {
            // Called for both new mounts and reuses (with a boolean flag in DomX’s internal call site).
            li.textContent = item.label;
          },
          empty: () => {
            const li = document.createElement("li");
            li.textContent = "(no items)";
            return li;
          },
        });

        // --- Events ---
        $("#inc").on("click", () => {
          count.set((c) => c + 1);
        });

        $("#add").on("click", () => {
          items.set((arr) => {
            const nextId = Date.now(); // simple unique key
            return arr.concat({ id: nextId, label: `Item ${arr.length + 1}` });
          });
        });

        $("#clear").on("click", () => {
          items.set([]);
        });

        // --- Safe-by-default DOM insertion demo ---
        // By default, strings become Text nodes (no HTML parsing).
        $("#safe-demo").empty().append("This is text, not HTML: <b>bold?</b>");

        // If (and only if) you explicitly want HTML parsing:
        $("#safe-demo").append("<br><em>Now unsafe HTML is allowed.</em>", { unsafe: true });
      });
    </script>
  </body>
</html>
```

### **Expected behavior**

* Clicking **Increment** updates `#count` automatically (reactive effect drives `.bindText()`).
* Typing in the **Name** input updates `#hello` automatically (two-way `.model()` binding).
* Clicking **Add item** renders a new `<li>` inside `#items`.
* Clicking **Clear** removes items and shows the empty placeholder.
* The “Safe insertion demo” shows:

  * Raw string insertion is **text** (no HTML interpretation)
  * Passing `{ unsafe: true }` enables HTML parsing **explicitly**

This exact behavior follows DomX’s bindings and safe insertion rules.  

---

# **4. What You Just Used (Micro-Reference)**

This isn’t the full API reference (that’s Chapter 5), but here’s what matters in this quick start.

## **4.1 `$()` as a selector + DOM-ready helper**

You used:

* `$("#id")` to select elements
* `$(fn)` to run code at DOM ready

✅ Confirmed: `$()` returns a `DomX` collection wrapper built from selector resolution, and it has a special path for a function argument (“ready callback”). 

## **4.2 Reactive state from `effect-shim.js`**

You used:

* `signal(initial)` which returns a function you can call as a getter: `sig()`
* and mutate via: `sig.set(next)` or `sig.set(prev => next)`

✅ Confirmed by the exported `Signal` shape in `effect-shim.js`. 

## **4.3 `.bindText(getter)`**

You passed the signal directly, because signals are functions:

```js
$("#count").bindText(count);
```

DomX runs an effect that sets `textContent` from the getter’s value. 

## **4.4 `.model(signal, { parse, format }?)`**

You bound a signal to an `<input>`:

```js
$("#name").model(name);
```

DomX wires input/change listeners **and** an effect so the DOM and signal stay in sync. 

## **4.5 `.bindList(getterOrArray, opts)`**

You rendered a list driven by a signal:

```js
$("#items").bindList(items, { keyOf, render, update, empty });
```

DomX maintains a key→node map, reuses nodes when possible, and removes stale nodes with cleanup support. 

---

# **5. Common Quick Start Gotchas (Read This Once)**

## **5.1 “Why doesn’t `$('<div>')` create an element?”**

Because `$()` treats **strings as selectors**, not HTML templates.

Do this instead:

```js
const el = document.createElement("div");
$(el).text("Hello");
$("#app").append(el);
```

Or do explicit HTML insertion:

```js
$("#app").append("<div>Hello</div>", { unsafe: true });
```

✅ Confirmed: string creation happens in `toNode()` (for insert ops), while selector strings go through `querySelectorAll()` (selection). 

## **5.2 “Why did my `<b>` show as text?”**

That’s the safety feature: **strings are inserted as Text nodes by default**.

You must opt into parsing:

```js
$("#safe-demo").append("<b>bold</b>", { unsafe: true });
```

✅ Confirmed by `toNode(x, { unsafe })`. 

## **5.3 “Do I need to manually remove event listeners?”**

Usually no.

DomX `.on()` registers cleanup automatically for the element, and DomX runs cleanups in many mutation paths (removal/replacement/etc.).
You’ll get the full cleanup model in Chapter 6 and Chapter 9. 

---

# **6. Performance Notes (Quick Start Level)**

* This quick start is tiny, so everything is effectively O(1).
* The interesting part is **what scales**:

  * `.bindList()` has a budgeted path for very large lists (cooperative scheduling)
  * DomX can time-slice some operations using helper scheduling policy

You’ll deep-dive performance characteristics in Chapter 8.  

---

# **7. Chapter Summary**

You now have a working DomX app that demonstrates:

* **Selecting DOM** with `$()`
* **Reactive updates** using `signal()` + `.bindText()`
* **Two-way binding** with `.model()`
* **Keyed list rendering** with `.bindList()`
* **Safe-by-default insertion** and explicit `{ unsafe: true }` opt-in

Next, we’ll formalize everything you just used into a complete, exhaustive API reference.

---

Reply: **“Begin Chapter 5”** to continue.
