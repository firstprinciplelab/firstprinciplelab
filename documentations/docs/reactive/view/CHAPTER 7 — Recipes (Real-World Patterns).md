# **RawNode Reactive View — `resources/assets/js/reactive/renderer/view.js` Documentation**

## **CHAPTER 7 — Recipes (Real-World Patterns)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What This Chapter Gives You**

This chapter is a practical “pattern library” for building real UI with **RawNode Reactive View**:

* `view()` (Blade-like templates → DOM + bindings)
* Built-in directives:

  * `{{ ... }}` interpolation
  * `@if(...) ... @endif`
  * `@foreach(list as item) ... @endforeach`
  * `rn-model`, `rn-show`, `rn-html`
  * `@event` handlers (e.g. `@click="..."`)
  * `:bind` attributes/props (e.g. `:href="..."`)
* Integration recipes using exports that ship in the same module:

  * `createSignal`, `createEffect`
  * `createRouter` (hash router)
  * `createResource` (async primitive)
  * `reconcile` (DOM morphing)

> Note
> Every recipe is “copy/paste runnable” as **browser ESM**. Adjust the import path to match your build.

---

# **2. Recipe 1 — Minimal `view()` Mount (Hello World)**

### Scenario

You want to render a Blade-like template into a DOM outlet.

### Code

```html
<div id="app"></div>

<script type="module">
  import { view } from "/assets/js/reactive/renderer/view.js";

  const tpl = `
    <div>
      <h1>Hello from RawNode View</h1>
      <p>This is a static template.</p>
    </div>
  `;

  const node = view(tpl);
  document.querySelector("#app").append(node);
</script>
```

### Explanation

* `view(templateStr, ctx)` transpiles the Blade-like syntax and returns:

  * a **single Node** if the template has one root element, OR
  * a **DocumentFragment** if it has multiple top-level nodes.

### Gotchas + Best Practices

* If you want a stable node (for caching/moving), ensure your template has **one root wrapper**.
* If you mount a `DocumentFragment`, it will be “consumed” when appended (its children move into the DOM). Prefer a single wrapper for reusable components.

---

# **3. Recipe 2 — Reactive Text Interpolation + Blade-Style `$variable` Alias**

### Scenario

You want `{{ }}` interpolation to automatically react to signals, and you want Blade-like `$name` variables to work.

### Code

```html
<div id="app"></div>

<script type="module">
  import { view, createSignal } from "/assets/js/reactive/renderer/view.js";

  const [name, setName] = createSignal("Ada");
  const [count, setCount] = createSignal(0);

  const tpl = `
    <section>
      <h2>Hello, {{ $name }}!</h2>
      <p>Clicked: {{ count }} times</p>

      <button @click="setCount(v => v + 1)">
        Click
      </button>

      <button @click="setName('Grace')">
        Rename
      </button>
    </section>
  `;

  const node = view(tpl, { name, count, setCount, setName });
  document.querySelector("#app").append(node);
</script>
```

### Explanation

* Interpolation runs inside a reactive `createEffect()`.
* If your interpolation expression returns a **function**, the renderer **unwraps it** by calling it (this is what makes signal getters feel natural).
* Context keys are aliased both ways:

  * if you provide `name`, you can use `name` **and** `$name`
  * if you provide `$user`, you can use `$user` **and** `user`

### Gotchas + Best Practices

* For signals, these both work:

  * `{{ count }}` (unwraps automatically)
  * `{{ count() }}` (explicit)
* Prefer the explicit call form for complex JS expressions:

  * ✅ `{{ count() > 10 ? 'lots' : 'few' }}`
  * ❌ `{{ count > 10 ? 'lots' : 'few' }}` (because `count` is a function and is always truthy)

---

# **4. Recipe 3 — Conditional UI: `@if` vs `rn-show`**

### Scenario

You need conditional UI, and you want to choose between **mount/unmount** and **show/hide**.

### Code

```html
<div id="app"></div>

<script type="module">
  import { view, createSignal } from "/assets/js/reactive/renderer/view.js";

  const [open, setOpen] = createSignal(false);

  const tpl = `
    <div>
      <button @click="setOpen(v => !v)">
        Toggle
      </button>

      <h3>Mount/Unmount (Template Blocks)</h3>
      @if(open)
        <p>This block is created when open is true, removed when false.</p>
      @endif

      <h3>Show/Hide (CSS display)</h3>
      <p rn-show="open">
        This stays mounted; only display toggles.
      </p>
    </div>
  `;

  document.querySelector("#app").append(
    view(tpl, { open, setOpen })
  );
</script>
```

### Explanation

* `@if(open)` uses a `<template rn-if="...">` under the hood, then clones/removes content.
* `rn-show="open"` toggles `node.style.display` between `''` and `'none'`.

### Gotchas + Best Practices

* Use `rn-show` for **frequent toggles** (menus, dropdowns, modals) because it avoids repeated DOM cloning.
* Use `@if` when you truly want to remove elements from the DOM tree (e.g. expensive subtrees).
* If you bind long-lived signals inside an `@if` block and toggle it repeatedly, you can create repeated reactive bindings. Prefer `rn-show` unless you intentionally want teardown behavior.

---

# **5. Recipe 4 — Lists with `@foreach` + Stable Keys (`:data-key`)**

### Scenario

You want a reactive list that can add/remove/reorder without DOM chaos.

### Code

```html
<div id="app"></div>

<script type="module">
  import { view, createSignal } from "/assets/js/reactive/renderer/view.js";

  const [users, setUsers] = createSignal([
    { id: 1, name: "Ada" },
    { id: 2, name: "Grace" },
    { id: 3, name: "Linus" },
  ]);

  function addUser() {
    const id = Math.max(0, ...users().map(u => u.id)) + 1;
    setUsers(list => [...list, { id, name: "User " + id }]);
  }

  function removeUser(id) {
    setUsers(list => list.filter(u => u.id !== id));
  }

  function reverseUsers() {
    setUsers(list => [...list].reverse());
  }

  const tpl = `
    <section>
      <h2>Users</h2>

      <button @click="addUser()">Add</button>
      <button @click="reverseUsers()">Reverse</button>

      <ul>
        @foreach(users as $u)
          <li :data-key="u.id">
            {{ u.name }}
            <button @click="removeUser(u.id)">x</button>
          </li>
        @endforeach
      </ul>
    </section>
  `;

  document.querySelector("#app").append(
    view(tpl, { users, addUser, removeUser, reverseUsers })
  );
</script>
```

### Explanation

* `@foreach(users as $u)` re-renders based on the evaluated list expression.
* You should provide stable keys so reconciliation can match nodes:

  * `data-key` (supported by the reconciler’s default key lookup)
  * `wire:key` or `id` also work

### Gotchas + Best Practices

* **Do not** use `{{ }}` inside attributes (the transpiler is global and will rewrite it into elements, breaking markup).

  * ✅ Use `:data-key="u.id"`
  * ❌ Avoid `data-key="{{ u.id }}"`
* Keep each list item’s bindings “simple” unless you really need per-row fine-grained signals.

  * If a row reads signals, it becomes a long-lived reactive subscriber.
  * If you frequently rebuild lists, prefer list-level updates (replace the array) rather than per-item reactive complexity.

---

# **6. Recipe 5 — Embedding DOM Nodes via `{{ }}` (Component Composition Without a VDOM)**

### Scenario

You want `{{ ... }}` to inject an actual DOM node (not just text).

### Code

```html
<div id="app"></div>

<script type="module">
  import { view, createSignal } from "/assets/js/reactive/renderer/view.js";

  const [msg, setMsg] = createSignal("Hello from the child");

  // Create a child node ONCE.
  const childNode = view(`<strong>Child says: {{ msg }}</strong>`, { msg });

  const parentTpl = `
    <div>
      <h2>Parent</h2>
      <p>Here is the child node injected:</p>
      {{ childNode }}

      <div style="margin-top: 12px;">
        <button @click="setMsg('Updated at ' + Date.now())">
          Update child text
        </button>
      </div>
    </div>
  `;

  document.querySelector("#app").append(
    view(parentTpl, { childNode, setMsg })
  );
</script>
```

### Explanation

* When interpolation evaluates to a `Node`, the renderer swaps the placeholder text node with the provided node.
* The child view remains reactive because it bound its own signals (`msg`) when created.

### Gotchas + Best Practices

* A DOM `Node` can only exist in **one place**. Don’t inject the same node into multiple parents.
* Prefer a single root element for child templates so you inject a stable node (not a fragment).

---

# **7. Recipe 6 — Two-Way Forms with `rn-model` (The “Writable Accessor” Pattern)**

### Scenario

You want `<input rn-model="...">` to update state and keep the input synced.

### The Key Requirement

`rn-model` expects the expression to evaluate to a **callable function** that supports:

* `fn()` → get current value
* `fn(next)` → set value

> Warning
> Passing a signal getter like `name` **will not update state**, because `rn-model` writes by calling the function with the new value.

### Code

```html
<div id="app"></div>

<script type="module">
  import { view, createSignal } from "/assets/js/reactive/renderer/view.js";

  // Helper: convert [get, set] into a single accessor fn(get/set)
  function asModel(get, set) {
    return function model(next) {
      if (arguments.length) return set(next);
      return get();
    };
  }

  const [name, setName] = createSignal("Ada");
  const nameModel = asModel(name, setName);

  const [done, setDone] = createSignal(false);
  const doneModel = asModel(done, setDone);

  const tpl = `
    <section>
      <label>
        Name:
        <input rn-model="nameModel" />
      </label>

      <p>You typed: {{ name }}</p>

      <label>
        <input type="checkbox" rn-model="doneModel" />
        Done?
      </label>

      <p>done = {{ done }}</p>
    </section>
  `;

  document.querySelector("#app").append(
    view(tpl, { name, done, nameModel, doneModel })
  );
</script>
```

### Explanation

* `rn-model` attaches:

  * `input` listener for normal inputs
  * `change` listener for checkbox/radio
* It also creates a reactive effect to keep `value`/`checked` in sync.

### Gotchas + Best Practices

* Prefer `rn-model` for classic forms.
* For complex parsing/formatting (numbers, dates), keep the model accessor strict:

  * parse in setter, format in getter.

---

# **8. Recipe 7 — Events with `@click="..."` and `$event`**

### Scenario

You want inline event expressions with access to `$event`.

### Code

```html
<div id="app"></div>

<script type="module">
  import { view, createSignal } from "/assets/js/reactive/renderer/view.js";

  const [query, setQuery] = createSignal("");

  const tpl = `
    <section>
      <input
        placeholder="Type..."
        @input="setQuery($event.target.value)"
      />

      <p>Query: {{ query }}</p>

      <button @click="console.log('Clicked!', $event.type)">
        Log Event Type
      </button>
    </section>
  `;

  document.querySelector("#app").append(
    view(tpl, { query, setQuery, console })
  );
</script>
```

### Explanation

* `@event` handlers are compiled from a string expression and executed with:

  * your context variables (`ctx`)
  * plus `$event` as the event object

### Gotchas + Best Practices

* Keep handler expressions small and readable.

  * ✅ `@click="save()"`, `@click="setOpen(v => !v)"`
  * ❌ giant multi-statement JS blobs
* If you need multi-step logic, call a real function from context:

  * `@click="onSave($event)"`

---

# **9. Recipe 8 — Dynamic Attributes with `:bind`**

### Scenario

You want reactive attributes like `:href`, `:class`, `:data-*`, and you want to avoid interpolation-inside-attributes pitfalls.

### Code

```html
<div id="app"></div>

<script type="module">
  import { view, createSignal } from "/assets/js/reactive/renderer/view.js";

  const [userId, setUserId] = createSignal(1);

  const tpl = `
    <section>
      <p>
        <a :href="'/users/' + userId()">
          Go to user {{ userId }}
        </a>
      </p>

      <button @click="setUserId(v => v + 1)">Next user</button>

      <div
        :data-user-id="userId"
        :class="'user user-' + userId()"
      >
        Bound attrs update as userId changes.
      </div>
    </section>
  `;

  document.querySelector("#app").append(
    view(tpl, { userId, setUserId })
  );
</script>
```

### Explanation

* `:attr="expr"` evaluates `expr` reactively.
* If the evaluated value is a function, it’s unwrapped (`val()`).
* Special cases:

  * `:value` and `:checked` write to the DOM **property**
  * everything else uses `setAttribute`

### Gotchas + Best Practices

* Don’t return `undefined` from `:bind` unless you really want the literal string `"undefined"` to become the attribute value.

  * Prefer `''` (empty string) as “off”.
* For list keys, `:data-key="item.id"` is the recommended pattern (see Recipe 4).

---

# **10. Recipe 9 — Hash Router + View Components Without Leaking Bindings**

### Scenario

You want SPA-like navigation using the built-in hash router.

### The Key Constraint

`view()` creates reactive bindings during render. For long-lived apps, you should avoid “render new view nodes on every navigation tick” unless you’re intentionally creating ephemeral UI.

**Best pattern:** create each route’s node **once**, then let the router return the cached node.

### Code

```html
<nav>
  <a href="#/">Home</a> |
  <a href="#/about">About</a>
</nav>

<div id="app"></div>

<script type="module">
  import { view, createSignal, createEffect, createRouter } from "/assets/js/reactive/renderer/view.js";

  // Simple factory: create a route node once, return it forever.
  function defineRoute(template, ctx) {
    const node = view(template, ctx);
    return () => node;
  }

  const [count, setCount] = createSignal(0);

  const Home = defineRoute(`
    <section>
      <h1>Home</h1>
      <p>Count: {{ count }}</p>
      <button @click="setCount(v => v + 1)">+</button>
    </section>
  `, { count, setCount });

  const About = defineRoute(`
    <section>
      <h1>About</h1>
      <p>This is a static route.</p>
    </section>
  `, {});

  const NotFound = defineRoute(`
    <section>
      <h1>404</h1>
      <p>Unknown route.</p>
    </section>
  `, {});

  const router = createRouter({
    "/": Home,
    "/about": About,
    "404": NotFound
  });

  const outlet = document.querySelector("#app");

  // Router returns a node reactively; we mount it.
  createEffect(() => {
    const node = router();
    outlet.replaceChildren(node);

    // optional scroll restoration
    window.scrollTo(0, 0);
  });
</script>
```

### Explanation

* `createRouter(routes)` tracks `window.location.hash` and exposes a reactive “component function”.
* We wrap each route in `defineRoute()` so the expensive work (`view()` + bindings) happens once.

### Gotchas + Best Practices

* Prefer “one root element per route” so you can safely cache and move nodes.
* If you *do* want a route to reset every time you visit it, don’t cache it—just understand you’re creating new reactive bindings.

---

# **11. Recipe 10 — Async Data with `createResource()` + `@foreach`**

### Scenario

You need loading/error/data states without manually wiring three signals.

### Code (fully runnable mock fetcher)

```html
<div id="app"></div>

<script type="module">
  import { view, createResource } from "/assets/js/reactive/renderer/view.js";

  // Mock async fetcher (replace with fetch("/api/users").then(r => r.json()))
  const [users, meta] = createResource(async () => {
    await new Promise(r => setTimeout(r, 600));
    return [
      { id: 1, name: "Ada" },
      { id: 2, name: "Grace" },
      { id: 3, name: "Linus" },
    ];
  });

  const tpl = `
    <section>
      <h2>Users</h2>

      @if(meta.loading)
        <p>Loading…</p>
      @endif

      @if(meta.error)
        <p style="color: red;">
          Error: {{ meta.error().message }}
        </p>
      @endif

      <ul>
        @foreach(users as u)
          <li :data-key="u.id">
            {{ u.name }}
          </li>
        @endforeach
      </ul>
    </section>
  `;

  document.querySelector("#app").append(
    view(tpl, { users, meta })
  );
</script>
```

### Explanation

* `createResource(fetcher)` returns:

  * `users` → a getter for the current data
  * `meta.loading` / `meta.error` → getters for status signals
* The template uses:

  * `@if(meta.loading)` for a loading state
  * `@foreach(users as u)` to render data once available

### Gotchas + Best Practices

* If your resource depends on other signals, read them inside the fetcher so the resource re-runs when inputs change.
* In `@foreach`, keep row-level expressions mostly data-driven unless you need per-row reactivity.

---

# **12. Recipe 11 — Using `rn-html` Safely (Trusted HTML Only)**

### Scenario

You want to inject HTML into an element.

### Code

```html
<div id="app"></div>

<script type="module">
  import { view, createSignal } from "/assets/js/reactive/renderer/view.js";

  const [trustedHtml, setTrustedHtml] = createSignal("<strong>Bold</strong> and <em>italic</em>");

  const tpl = `
    <section>
      <h2>Unsafe HTML Injection</h2>

      <div rn-html="trustedHtml"></div>

      <button @click="setTrustedHtml('<u>Updated</u> at ' + Date.now())">
        Update
      </button>
    </section>
  `;

  document.querySelector("#app").append(
    view(tpl, { trustedHtml, setTrustedHtml, Date })
  );
</script>
```

### Explanation

* `rn-html` sets `element.innerHTML = ...` reactively.

> Warning
> `rn-html` is **not sanitized**. If you pass untrusted input, you can create XSS vulnerabilities.

### Gotchas + Best Practices

* Use `{{ }}` interpolation for untrusted content (it becomes Text nodes, not HTML).
* Only use `rn-html` with:

  * server-generated trusted HTML
  * sanitized HTML you control

---

# **13. Summary (What To Copy Into Your App)**

If you’re building production UI with this module, the highest-value patterns are:

* **Interpolation + `$var` aliasing** for ergonomics (Recipe 2)
* **`rn-show`** for frequent visibility toggles (Recipe 3)
* **Keyed lists via `:data-key`** (Recipe 4)
* **Model accessors for `rn-model`** (Recipe 6)
* **Cached route nodes** when using the router (Recipe 9)
* **Resource-driven async UIs** with predictable loading/error states (Recipe 10)
* **Avoid `rn-html` unless content is trusted** (Recipe 11)

---

> Implementation reference: `resources/assets/js/reactive/renderer/view.js` 

---

Reply: “Begin Chapter 8” to continue.
