# **RawNode Reactive View — `resources/assets/js/reactive/renderer/view.js` Documentation**

## **CHAPTER 16 — Application Integration Patterns**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter shows how to compose the exported pieces in `renderer/view.js` into a small but production-shaped frontend application.

The module is not only a template renderer. In this bundled build, it also exports:

* `view()` for Blade-like reactive templates
* `html`` ` for template-literal rendering
* `createSignal()`, `createEffect()`, `createMemo()`
* `createStore()`
* `createResource()`
* `createRouter()`
* `createClient()`
* `createPersistedSignal()`
* `createSocket()`
* `onMount()` / `onCleanup()`
* `reconcile()`
* `renderToString()`

This chapter does **not** invent a framework architecture above those exports. Instead, it gives safe, practical patterns that fit the actual code.

---

# **2. Integration Mental Model**

RawNode Reactive View works best when you treat the application as a set of **stable DOM islands** connected by **signals**.

```txt
Application State
  │
  ├─ createSignal()
  ├─ createStore()
  ├─ createPersistedSignal()
  └─ createResource()
        │
        ▼
Reactive Bindings
  │
  ├─ view(template, ctx)
  ├─ html`...`
  └─ createEffect()
        │
        ▼
Real DOM
  │
  ├─ text updates
  ├─ attribute updates
  ├─ visibility toggles
  ├─ list reconciliation
  └─ event handlers
```

The most important architectural rule is:

> Prefer creating views once, then updating them through signals.

Because `createEffect()` has no public disposer in this build, repeatedly creating views in navigation loops, timers, or event handlers can accumulate long-lived effects.

---

# **3. Minimal App Shell Pattern**

## **3.1 Scenario**

You want a single browser entrypoint that mounts a RawNode Reactive app into a known container.

## **3.2 Code**

```html
<div id="rn-app"></div>

<script type="module">
  import {
    createSignal,
    view
  } from "/resources/assets/js/reactive/renderer/view.js";

  const root = document.querySelector("#rn-app");

  const [count, setCount] = createSignal(0);

  const app = view(`
    <main>
      <h1>RawNode Reactive App</h1>

      <p>Count: {{ count }}</p>

      <button @click="setCount(c => c + 1)">
        Increment
      </button>
    </main>
  `, {
    count,
    setCount
  });

  root.replaceChildren(app);
</script>
```

## **3.3 Explanation**

This is the safest baseline:

* one DOM mount point
* one call to `view()`
* state changes happen through `setCount`
* DOM updates happen automatically through reactive effects

## **3.4 Gotchas + Best Practices**

* Do not mount into `document.body` if another framework/CMS/plugin also controls body children.
* Prefer a dedicated container like `#rn-app`.
* Keep one stable root node when possible.

---

# **4. Stable Component Factory Pattern**

## **4.1 Scenario**

You want reusable “component-like” functions without inventing an unsupported component API.

## **4.2 Code**

```js
import { createSignal, view } from "/resources/assets/js/reactive/renderer/view.js";

function CounterCard({ title = "Counter", initial = 0 } = {}) {
  const [count, setCount] = createSignal(initial);

  return view(`
    <section class="counter-card">
      <h2>{{ title }}</h2>

      <p>Current value: {{ count }}</p>

      <button @click="setCount(c => c - 1)">-</button>
      <button @click="setCount(c => c + 1)">+</button>
    </section>
  `, {
    title,
    count,
    setCount
  });
}

document.querySelector("#app").append(
  CounterCard({ title: "Likes", initial: 10 })
);
```

## **4.3 Explanation**

A “component” in this module can simply be a function that returns a DOM node.

The component function:

* creates local signals
* returns a `view()`
* exposes only the state and handlers needed by the template

No lifecycle abstraction is required.

## **4.4 Gotchas + Best Practices**

* Create component instances intentionally.
* Avoid calling `CounterCard()` repeatedly just to update UI.
* Update its internal signals instead.

---

# **5. App State Pattern: Signals + Store Together**

## **5.1 Scenario**

You want both simple scalar state and nested reactive object state.

Use:

* `createSignal()` for isolated values
* `createStore()` for nested app state

## **5.2 Code**

```js
import {
  createSignal,
  createStore,
  view
} from "/resources/assets/js/reactive/renderer/view.js";

const [selectedTab, setSelectedTab] = createSignal("profile");

const state = createStore({
  user: {
    name: "Ada",
    role: "admin"
  },
  ui: {
    sidebarOpen: true
  }
});

const app = view(`
  <main>
    <nav>
      <button @click="setSelectedTab('profile')">Profile</button>
      <button @click="setSelectedTab('settings')">Settings</button>
      <button @click="state.ui.sidebarOpen = !state.ui.sidebarOpen">
        Toggle Sidebar
      </button>
    </nav>

    <aside rn-show="state.ui.sidebarOpen">
      Sidebar is open
    </aside>

    <section>
      <p>Selected tab: {{ selectedTab }}</p>
      <p>User: {{ state.user.name }}</p>
      <p>Role: {{ state.user.role }}</p>
    </section>
  </main>
`, {
  selectedTab,
  setSelectedTab,
  state
});

document.querySelector("#app").append(app);
```

## **5.3 Explanation**

`createStore()` uses a proxy. Reading `state.user.name` inside template evaluation subscribes the current effect to that nested property. Updating that property triggers the relevant effect.

## **5.4 Gotchas + Best Practices**

* Use stores for object-like state.
* Use signals for scalar values and event counters.
* Do not destructure reactive store properties outside an effect/template if you expect them to stay reactive.

Avoid this:

```js
const name = state.user.name;
```

Prefer reading inside the template/effect:

```html
{{ state.user.name }}
```

---

# **6. Router Integration Pattern**

## **6.1 Scenario**

You want simple SPA-like hash navigation using the built-in `createRouter()`.

## **6.2 Recommended Pattern: Cache Route Nodes**

Because creating a view creates effects, route views should usually be created once and reused.

```html
<nav>
  <a href="#/">Home</a>
  <a href="#/users">Users</a>
  <a href="#/settings">Settings</a>
</nav>

<main id="outlet"></main>

<script type="module">
  import {
    createSignal,
    createEffect,
    createRouter,
    view
  } from "/resources/assets/js/reactive/renderer/view.js";

  function defineRoute(template, ctx = {}) {
    const node = view(template, ctx);
    return () => node;
  }

  const [visits, setVisits] = createSignal(0);

  const Home = defineRoute(`
    <section>
      <h1>Home</h1>
      <p>Visits: {{ visits }}</p>
      <button @click="setVisits(v => v + 1)">Add Visit</button>
    </section>
  `, {
    visits,
    setVisits
  });

  const Users = defineRoute(`
    <section>
      <h1>Users</h1>
      <p>User list route.</p>
    </section>
  `);

  const Settings = defineRoute(`
    <section>
      <h1>Settings</h1>
      <p>Settings route.</p>
    </section>
  `);

  const NotFound = defineRoute(`
    <section>
      <h1>404</h1>
      <p>Route not found.</p>
    </section>
  `);

  const router = createRouter({
    "/": Home,
    "/users": Users,
    "/settings": Settings,
    "404": NotFound
  });

  const outlet = document.querySelector("#outlet");

  createEffect(() => {
    outlet.replaceChildren(router());
    window.scrollTo(0, 0);
  });
</script>
```

## **6.3 Explanation**

`createRouter(routes)`:

* reads `window.location.hash`
* normalizes empty hash to `/`
* listens for `hashchange` and `load`
* returns a function that selects the matching route component

The returned route function is reactive because it reads an internal signal.

## **6.4 Gotchas + Best Practices**

* `createRouter()` is browser-only.
* It installs event listeners and does not expose a teardown function.
* Prefer one router per page.
* Cache route nodes unless you intentionally want to recreate route state.

---

# **7. Async Data Pattern: `createClient()` + `createResource()` + `view()`**

## **7.1 Scenario**

You want a resource-driven UI with loading/error/data states.

## **7.2 Code**

```js
import {
  createClient,
  createResource,
  view
} from "/resources/assets/js/reactive/renderer/view.js";

const api = createClient("/api", {
  timeout: 10000,
  retries: 1
});

const [users, usersMeta] = createResource(async () => {
  const res = await api.get("/users");
  return res.json();
});

const app = view(`
  <section>
    <h1>Users</h1>

    <p rn-show="usersMeta.loading">
      Loading users…
    </p>

    <p rn-show="usersMeta.error">
      Failed to load users.
    </p>

    <ul>
      @foreach(users as $user)
        <li :data-key="$user.id">
          {{ $user.name }}
        </li>
      @endforeach
    </ul>
  </section>
`, {
  users,
  usersMeta
});

document.querySelector("#app").append(app);
```

## **7.3 Explanation**

`createResource(fetcher)` returns:

```js
const [data, meta] = createResource(fetcher);
```

Where:

* `data()` is initially `undefined`
* `meta.loading()` is initially `true`
* `meta.error()` is initially `null`

The view binder automatically unwraps `users`, `usersMeta.loading`, and `usersMeta.error` when they evaluate to functions.

## **7.4 Gotchas + Best Practices**

* `@foreach` coerces non-arrays to `[]`, so `users()` being `undefined` before load is safe.
* Use stable keys in loaded lists.
* Validate response data before rendering into `rn-html`.
* Prefer rendering API strings through `{{ }}` rather than `rn-html`.

---

# **8. Persisted Preference Pattern**

## **8.1 Scenario**

You want UI preferences that survive page reloads.

## **8.2 Code**

```js
import {
  createPersistedSignal,
  view
} from "/resources/assets/js/reactive/renderer/view.js";

const [theme, setTheme] = createPersistedSignal("rn_theme", "light");

const app = view(`
  <section :data-theme="theme">
    <h1>Preferences</h1>

    <p>Theme: {{ theme }}</p>

    <button @click="setTheme('light')">
      Light
    </button>

    <button @click="setTheme('dark')">
      Dark
    </button>
  </section>
`, {
  theme,
  setTheme
});

document.querySelector("#app").append(app);
```

## **8.3 Explanation**

`createPersistedSignal()`:

* falls back to a normal signal on the server
* reads JSON from `localStorage` in the browser
* writes JSON to `localStorage` whenever the signal changes

## **8.4 Gotchas + Best Practices**

Use persisted signals for:

* theme
* collapsed/expanded panels
* selected tab
* non-sensitive UI preferences

Do **not** use persisted signals for:

* auth tokens
* refresh tokens
* private profile data
* payment/billing data

`localStorage` is readable by any script running on the same origin.

---

# **9. Form Integration Pattern**

## **9.1 Scenario**

You want form inputs with two-way binding using `rn-model`.

## **9.2 Important Constraint**

`rn-model` does **not** bind directly to a `[read, write]` tuple.

It expects a single callable function:

```js
model()      // read
model(value) // write
```

## **9.3 Code**

```js
import {
  createSignal,
  createMemo,
  view
} from "/resources/assets/js/reactive/renderer/view.js";

function model(get, set) {
  return function accessor(next) {
    if (arguments.length) return set(next);
    return get();
  };
}

const [firstName, setFirstName] = createSignal("Ada");
const [lastName, setLastName] = createSignal("Lovelace");

const firstNameModel = model(firstName, setFirstName);
const lastNameModel = model(lastName, setLastName);

const fullName = createMemo(() => `${firstName()} ${lastName()}`);

const app = view(`
  <form @submit="$event.preventDefault()">
    <label>
      First name
      <input rn-model="firstNameModel" />
    </label>

    <label>
      Last name
      <input rn-model="lastNameModel" />
    </label>

    <p>Full name: {{ fullName }}</p>
  </form>
`, {
  firstNameModel,
  lastNameModel,
  fullName
});

document.querySelector("#app").append(app);
```

## **9.4 Explanation**

The model helper adapts RawNode’s signal tuple into the shape `rn-model` expects.

## **9.5 Gotchas + Best Practices**

* For checkboxes/radios, `rn-model` writes `checked`.
* For other inputs, it writes `value`.
* If you need numbers, parse in the model setter.

Example:

```js
function numberModel(get, set) {
  return function accessor(next) {
    if (arguments.length) return set(Number(next));
    return get();
  };
}
```

---

# **10. Live Updates Pattern with `createSocket()`**

## **10.1 Scenario**

You want server-pushed events to update reactive state.

## **10.2 Code**

```js
import {
  createSignal,
  createSocket,
  view,
  onMount
} from "/resources/assets/js/reactive/renderer/view.js";

const [status, setStatus] = createSignal("connecting");
const [messages, setMessages] = createSignal([]);

const socket = createSocket("wss://example.com/ws", {
  autoConnect: false,
  reconnectInterval: 2000
});

socket.on("connect", () => {
  setStatus("connected");
});

socket.on("disconnect", () => {
  setStatus("disconnected");
});

socket.on("chat:message", (msg) => {
  setMessages(list => [...list, msg]);
});

const app = view(`
  <section>
    <h1>Live Chat</h1>

    <p>Status: {{ status }}</p>

    <ul>
      @foreach(messages as $msg)
        <li>{{ $msg.text }}</li>
      @endforeach
    </ul>
  </section>
`, {
  status,
  messages
});

document.querySelector("#app").append(app);

onMount(() => {
  socket.connect();
});
```

## **10.3 Explanation**

`RawSocket` expects incoming messages to be JSON arrays:

```js
["event-name", data]
```

When such a packet arrives, the socket fires that event name with the data.

## **10.4 Gotchas + Best Practices**

* Validate socket payloads before rendering them.
* Render socket text via `{{ }}`, not `rn-html`.
* Call `socket.disconnect()` if you intentionally want to stop reconnects.

---

# **11. Safe List Event Pattern: Event Delegation**

## **11.1 Scenario**

You need interactive lists, but you want to avoid per-row listener problems during reconciliation.

## **11.2 Code**

```js
import {
  createSignal,
  view
} from "/resources/assets/js/reactive/renderer/view.js";

const [todos, setTodos] = createSignal([
  { id: 1, title: "Write docs" },
  { id: 2, title: "Ship module" }
]);

function removeTodo(id) {
  setTodos(list => list.filter(todo => todo.id !== id));
}

const app = view(`
  <section>
    <h1>Todos</h1>

    <ul id="todo-list">
      @foreach(todos as $todo)
        <li :data-key="$todo.id">
          <span>{{ $todo.title }}</span>
          <button :data-remove-id="$todo.id">Remove</button>
        </li>
      @endforeach
    </ul>
  </section>
`, {
  todos
});

document.querySelector("#app").append(app);

document.querySelector("#todo-list").addEventListener("click", (event) => {
  const button = event.target.closest("[data-remove-id]");
  if (!button) return;

  removeTodo(Number(button.getAttribute("data-remove-id")));
});
```

## **11.3 Explanation**

Instead of attaching one `@click` handler per row, this pattern attaches one stable listener to the list container.

This works well with `reconcile()` because the parent listener remains stable even if children are moved, cloned, or replaced.

## **11.4 Gotchas + Best Practices**

* Use `data-*` attributes to identify the item.
* Key each row with `:data-key`.
* Keep delegated selectors narrow.

---

# **12. SSR Boundary Pattern**

## **12.1 Scenario**

You want to understand what can safely run on the server.

## **12.2 `html`` ` + `renderToString()`**

```js
import {
  createSignal,
  html,
  renderToString
} from "/resources/assets/js/reactive/renderer/view.js";

const [name] = createSignal("Ada");

const output = renderToString(() => html`
  <main>
    <h1>Hello ${name}</h1>
  </main>
`);

console.log(output);
```

## **12.3 `view()` SSR Boundary**

```js
import { view } from "/resources/assets/js/reactive/renderer/view.js";

const output = view(`
  <main>
    <h1>Hello {{ name }}</h1>
  </main>
`, {
  name: "Ada"
});

console.log(output);
```

In SSR environments, `view()` returns the **transpiled template string**, not evaluated final HTML.

That means you may see output shaped like:

```html
<main>
  <h1>Hello <rn-text data-expr="name"></rn-text></h1>
</main>
```

## **12.4 Gotchas + Best Practices**

* Use `html`` ` for SSR string rendering in this build.
* Use `view()` for browser-side Blade-like templates.
* Do not call `createRouter()` on the server.
* Do not rely on `document`, `window`, or `localStorage` in SSR code paths.

---

# **13. Production Integration Checklist**

Before shipping an app built on this module, verify:

## **13.1 Rendering**

* [ ] Each major view has one stable root element where possible.
* [ ] Large/reorderable lists use `data-key`, `wire:key`, or `id`.
* [ ] `rn-show` is used for frequent visibility toggles.
* [ ] `@if` is reserved for real structural mount/unmount.

## **13.2 Reactivity**

* [ ] Views are not recreated repeatedly inside hot paths.
* [ ] Long-lived effects are intentional.
* [ ] `createMemo()` is used for derived values used in multiple places.
* [ ] `rn-model` uses dual-mode model accessors.

## **13.3 Security**

* [ ] User content is rendered with `{{ }}`.
* [ ] `rn-html` only receives trusted or sanitized HTML.
* [ ] Bound URLs are validated before use.
* [ ] WebSocket and HTTP payloads are validated before display.

## **13.4 Browser / SSR**

* [ ] Browser-only APIs are not called during SSR.
* [ ] `createRouter()` is only created in browser code.
* [ ] `createPersistedSignal()` is used only for non-sensitive local preferences.
* [ ] `html`` ` is preferred for SSR final string output.

---

# **14. Summary**

The best production architecture for this module is simple:

* create views once
* update through signals/stores/resources
* key lists
* delegate list events when needed
* treat `view()` templates as trusted code
* reserve `html`` ` + `renderToString()` for SSR-style string output

RawNode Reactive View is strongest when used as a **small, explicit, real-DOM runtime**: state flows into templates, effects update specific nodes, and app code remains close to the browser.

---

Reply: **“Begin Chapter 17”** to continue.
