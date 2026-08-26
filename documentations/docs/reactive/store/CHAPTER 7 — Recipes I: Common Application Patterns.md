# **RawNode Reactive — Store.js Documentation**

## **CHAPTER 7 — Recipes I: Common Application Patterns**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter turns the API reference into practical application patterns.

The focus here is on **common, day-to-day usage** of `Store.js` in real frontend code:

* durable app-shell state
* transient validation and flash data
* notifications
* custom UI-only keys
* param resolution for route-driven pages

These recipes stay close to the actual public surface of the module and avoid inventing any extra framework APIs.

> **Note**
> This chapter intentionally focuses on patterns you can use immediately with the exported singleton `store`. More advanced patterns involving the vault, remote snapshot sync, live sync, and middleware composition are covered in **Chapter 8**.

---

# **2. How to Read These Recipes**

Each recipe includes:

1. **Scenario** — the problem being solved
2. **Code** — copy/paste-ready example
3. **Explanation** — what the pattern is doing internally
4. **Gotchas + best practices** — where teams usually make mistakes

All examples use the real module path:

```js
/resources/assets/js/reactive/core/Store.js
```

---

# **3. Recipe Index**

| Recipe   | Scenario                                                                  | Main APIs Used                                                  | Complexity   |
| -------- | ------------------------------------------------------------------------- | --------------------------------------------------------------- | ------------ |
| Recipe 1 | Build an app shell with durable user/theme state and transient UI state   | `store.cache`, `login()`, `logout()`, `toggleTheme()`, `uiKeys` | Basic        |
| Recipe 2 | Handle form validation with `errors` and `old` input                      | `setErrors()`, `setOldInput()`, `clearFlash()`                  | Basic        |
| Recipe 3 | Render an auto-expiring notification tray                                 | `addNotification()`, `store.cache.subscribe()`                  | Basic        |
| Recipe 4 | Make a custom key UI-only instead of persistent                           | `store.uiKeys`, `store.cache.serialize()`                       | Intermediate |
| Recipe 5 | Resolve route params into cached models and serialize them back into URLs | `param()`, `resolveParam()`, `serializeParam()`                 | Intermediate |

---

# **4. Recipe 1 — App Shell with Durable Theme + User and Transient Sidebar State**

## **Scenario**

You are building an application shell with:

* a durable `user`
* a durable `theme`
* a sidebar open/closed flag that should **not** persist across reloads
* automatic UI updates whenever store state changes

This is a perfect first recipe because it demonstrates the module’s most important design principle:

## **not all state should live the same way**

---

## **Code**

```html
<div id="shell">
  <button id="toggle-theme">Toggle theme</button>
  <button id="login">Login</button>
  <button id="logout">Logout</button>
  <button id="toggle-sidebar">Toggle sidebar</button>

  <pre id="state"></pre>
</div>

<script type="module">
  import { store } from "/resources/assets/js/reactive/core/Store.js";

  // Make sidebar state UI-only before first write.
  store.uiKeys.add("sidebarOpen");

  if (store.cache.get("sidebarOpen") === undefined) {
    store.cache.set("sidebarOpen", false);
  }

  const stateEl = document.getElementById("state");

  function render() {
    stateEl.textContent = JSON.stringify({
      user: store.cache.get("user"),
      theme: store.cache.get("theme"),
      sidebarOpen: store.cache.get("sidebarOpen", false),
      notifications: store.cache.get("notifications"),
    }, null, 2);
  }

  const stop = store.cache.subscribe("*", render);

  document.getElementById("toggle-theme").addEventListener("click", () => {
    store.toggleTheme();
  });

  document.getElementById("login").addEventListener("click", () => {
    store.login({ id: 1, name: "Ada" });
  });

  document.getElementById("logout").addEventListener("click", () => {
    store.logout();
  });

  document.getElementById("toggle-sidebar").addEventListener("click", () => {
    const next = !store.cache.get("sidebarOpen", false);
    store.cache.set("sidebarOpen", next);
  });

  render();

  window.addEventListener("beforeunload", () => {
    stop();
  });
</script>
```

---

## **Explanation**

This pattern combines three different state behaviors through one store:

### **Durable application state**

These keys stay in the persistent app cache:

* `user`
* `theme`

That means they are eligible for normal app-cache persistence and serialization.

### **UI-only state**

This key becomes transient:

* `sidebarOpen`

Because it is added to `store.uiKeys`, future routed reads and writes for `"sidebarOpen"` go to `uiCache`, not `appCache`.

### **Built-in app-shell helpers**

The recipe also uses the convenience methods:

* `store.login(...)`
* `store.logout()`
* `store.toggleTheme()`

That keeps the code expressive and aligned with the store’s intended app-shell behavior.

### **One subscription covers both caches**

Because `store.cache.subscribe("*", render)` subscribes through the routed cache facade, your render function reacts to changes from both:

* persistent app state
* UI-only state

---

## **Why this pattern is good**

This is a clean default for app shells because it gives you:

* durable user/auth-like state
* durable preference state
* transient panel state
* easy debugging through one JSON render
* a very clear boundary between app data and UI data

---

## **Gotchas + Best Practices**

### **Add custom UI keys before first write**

Do this:

```js
store.uiKeys.add("sidebarOpen");
store.cache.set("sidebarOpen", false);
```

Not this:

```js
store.cache.set("sidebarOpen", false);
store.uiKeys.add("sidebarOpen");
```

If you write first and route later, the old value may already be sitting in `appCache`.

---

### **`clear()` does not restore defaults**

If you later call:

```js
store.cache.clear();
```

your app-shell keys may become `undefined`.

If your shell depends on baseline values, re-seed them explicitly.

---

### **Use the routed cache unless you intentionally want to bypass policy**

This is correct:

```js
store.cache.set("sidebarOpen", true);
```

This bypasses the policy layer:

```js
store.appCache.set("sidebarOpen", true);
```

Use raw cache access only when you truly mean to override the routing model.

---

### **Clean up your subscription**

The returned unsubscribe function matters in long-lived UI environments.

---

# **5. Recipe 2 — Validation Form with `errors` and `old` Input**

## **Scenario**

You want a simple form flow where:

* validation errors appear after submit
* old input is preserved on failure
* stale flash data is cleared before the next attempt
* successful submission shows a notification

This recipe uses the store exactly the way its flash helpers were designed.

---

## **Code**

```html
<form id="profile-form">
  <label>
    Name
    <input name="name" />
  </label>
  <div id="name-error"></div>

  <label>
    Email
    <input name="email" />
  </label>
  <div id="email-error"></div>

  <button type="submit">Save</button>
</form>

<script type="module">
  import { store } from "/resources/assets/js/reactive/core/Store.js";

  const form = document.getElementById("profile-form");
  const nameInput = form.elements.name;
  const emailInput = form.elements.email;

  const nameError = document.getElementById("name-error");
  const emailError = document.getElementById("email-error");

  function validate(payload) {
    const errors = {};

    if (!payload.name.trim()) {
      errors.name = ["Name is required."];
    }

    if (!payload.email.includes("@")) {
      errors.email = ["A valid email is required."];
    }

    return errors;
  }

  function renderFlash() {
    const old = store.cache.get("old", {});
    const errors = store.cache.get("errors", {});

    // Repopulate only when the field is not currently focused.
    if (document.activeElement !== nameInput) {
      nameInput.value = old.name ?? "";
    }

    if (document.activeElement !== emailInput) {
      emailInput.value = old.email ?? "";
    }

    nameError.textContent = errors.name?.[0] ?? "";
    emailError.textContent = errors.email?.[0] ?? "";
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();

    store.clearFlash();

    const payload = {
      name: nameInput.value,
      email: emailInput.value,
    };

    const errors = validate(payload);

    if (Object.keys(errors).length > 0) {
      store.setErrors(errors);
      store.setOldInput(payload);
      return;
    }

    // Simulate success
    store.setOldInput({});
    store.addNotification("Profile saved.");
    form.reset();
    renderFlash();
  });

  const stop = store.cache.subscribe("*", renderFlash);

  renderFlash();

  window.addEventListener("beforeunload", () => {
    stop();
  });
</script>
```

---

## **Explanation**

This recipe uses the store’s flash helpers exactly as intended:

### **`store.clearFlash()`**

Resets both:

* `errors`
* `old`

This prevents stale validation state from leaking into the next submit attempt.

### **`store.setErrors(errors)`**

Replaces the `errors` object in UI-only state.

### **`store.setOldInput(payload)`**

Stores the invalid form payload so fields can be repopulated.

### **UI-only by design**

Both `errors` and `old` are routed into `uiCache`, which means:

* they are not part of the normal app snapshot
* they do not belong in durable app persistence
* they behave like proper flash state

That matches classic server-driven validation semantics very well.

---

## **Why this pattern is good**

This is the cleanest built-in pattern for:

* validation feedback
* preserving invalid form input
* avoiding stale errors
* keeping form flash state out of durable persistence

It also keeps application code readable because the helper names match the intent directly.

---

## **Gotchas + Best Practices**

### **`clearFlash()` does not clear notifications**

It only resets:

* `errors`
* `old`

If you want to clear notifications too, you must do that separately.

---

### **`setErrors()` and `setOldInput()` replace, they do not merge**

This:

```js
store.setErrors({ email: ["Required"] });
```

overwrites the previous `errors` object. It does not merge into it.

If you need merging, do it in application code first.

---

### **Do not put validation state in durable app keys**

Avoid this:

```js
store.cache.set("profileErrors", errors);
```

unless you intentionally want those errors to behave like durable app state.

The built-in flash helpers already express the safer default.

---

### **Clear old input on success if you do not want it hanging around**

This recipe does:

```js
store.setOldInput({});
```

after success. That is a good default.

---

# **6. Recipe 3 — Auto-Expiring Notification Tray**

## **Scenario**

You want to render notifications in the UI and let the store manage the lifecycle automatically.

This is the simplest way to get transient toast-like behavior without inventing your own queue system.

---

## **Code**

```html
<div>
  <button id="notify-save">Notify save</button>
  <button id="notify-warning">Notify warning</button>
  <ul id="notifications"></ul>
</div>

<script type="module">
  import { store } from "/resources/assets/js/reactive/core/Store.js";

  const list = document.getElementById("notifications");

  function renderNotifications() {
    list.innerHTML = "";

    for (const note of store.cache.get("notifications") || []) {
      const item = document.createElement("li");
      item.textContent = note.text;
      list.appendChild(item);
    }
  }

  document.getElementById("notify-save").addEventListener("click", () => {
    store.addNotification("Settings saved.");
  });

  document.getElementById("notify-warning").addEventListener("click", () => {
    store.addNotification("Profile is incomplete.");
  });

  const stop = store.cache.subscribe("notifications", renderNotifications);

  renderNotifications();

  window.addEventListener("beforeunload", () => {
    stop();
  });
</script>
```

---

## **Explanation**

`store.addNotification(message)` does three things internally:

1. reads the current `notifications` array
2. appends a note shaped like:

   ```js
   { id: Date.now(), text: message }
   ```
3. schedules auto-removal of that note after about **3000 ms**

Because `notifications` is a default UI-routed key, the notification tray stays:

* transient
* non-persistent
* out of the normal app snapshot

That makes it ideal for toasts and short-lived UI feedback.

---

## **Why this pattern is good**

This pattern is a great default when you want:

* minimal code
* no custom timer management
* non-persistent notification behavior
* notifications triggered both manually and by helper methods like `login()` / `logout()`

It also composes nicely with the previous recipe:

* form success can call `addNotification()`
* auth flows can use `login()` / `logout()`

---

## **Gotchas + Best Practices**

### **The timeout is fixed**

The built-in helper always auto-removes after roughly **3 seconds**.

There is no public option like:

```js
store.addNotification(message, { timeout: 10000 })
```

If you need custom notification timing, you will need your own notification layer on top of `store.cache`.

---

### **There is no built-in manual dismiss helper**

You can always manipulate the `notifications` array yourself through `store.cache`, but `Store.js` does not expose a dedicated `removeNotification(id)` method.

---

### **Notification IDs come from `Date.now()`**

That is usually fine, but two notifications created in the same millisecond could theoretically collide.

For ordinary UI usage, this is acceptable. For high-frequency programmatic event streams, build a custom queue.

---

### **Subscribe directly to `"notifications"` when the tray is isolated**

This is cleaner than subscribing to `"*"` if your renderer only cares about one key.

---

# **7. Recipe 4 — Make a Custom Key UI-Only Instead of Persistent**

## **Scenario**

You have a multi-step wizard.

You want:

* the user’s draft data to remain durable
* the current wizard step to stay transient
* proof that the transient step is excluded from the normal app snapshot

This recipe is one of the most valuable in the whole module because it teaches you how to extend the built-in routing policy safely.

---

## **Code**

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";

// Route wizard step into UI-only storage.
store.uiKeys.add("wizardStep");

// Seed defaults if missing.
if (store.cache.get("wizardStep") === undefined) {
  store.cache.set("wizardStep", 1);
}

if (store.cache.get("profileDraft") === undefined) {
  store.cache.set("profileDraft", {
    name: "",
    bio: "",
  });
}

function updateDraft(patch) {
  const current = store.cache.get("profileDraft") || {};
  store.cache.set("profileDraft", {
    ...current,
    ...patch,
  });
}

function nextStep() {
  const current = store.cache.get("wizardStep", 1);
  store.cache.set("wizardStep", current + 1);
}

updateDraft({ name: "Ada" });
nextStep();

console.log("wizardStep:", store.cache.get("wizardStep"));
console.log("profileDraft:", store.cache.get("profileDraft"));

const snapshot = store.cache.serialize();

console.log(
  "profileDraft is in app snapshot:",
  snapshot.entries.some(([key]) => key === "profileDraft")
);

console.log(
  "wizardStep is in app snapshot:",
  snapshot.entries.some(([key]) => key === "wizardStep")
);
```

---

## **Expected Output**

The exact values depend on your starting state, but the important behavior is:

* `profileDraft` is part of the durable app snapshot
* `wizardStep` is **not** part of the normal app snapshot

So the final logs should show something like:

```js
profileDraft is in app snapshot: true
wizardStep is in app snapshot: false
```

---

## **Explanation**

This recipe extends the store’s built-in UI-only key set.

By default, the module routes only:

* `notifications`
* `errors`
* `old`

into `uiCache`.

By adding:

```js
store.uiKeys.add("wizardStep");
```

you teach the routed cache to treat `"wizardStep"` as transient UI state too.

That means future operations like:

```js
store.cache.get("wizardStep")
store.cache.set("wizardStep", 2)
store.cache.select("wizardStep")
```

all go to `uiCache`.

Meanwhile, `profileDraft` stays in the persistent `appCache`.

---

## **Why this pattern is good**

This is the cleanest way to keep “workflow position” separate from “workflow data”.

Use it for state such as:

* wizard step number
* currently open modal
* temporary drawer visibility
* drag state
* hover-driven selection state
* current tab inside a complex form

while keeping the actual app or form data durable.

---

## **Gotchas + Best Practices**

### **Add the key before first write**

This is the golden rule.

If you previously stored `wizardStep` in `appCache`, adding it later to `uiKeys` does not automatically migrate the old value.

---

### **Manually clean up old persisted values if needed**

If older builds already persisted the key, migrate explicitly:

```js
store.appCache.del("wizardStep");
```

Do that once during application upgrade logic if necessary.

---

### **Do not overuse UI-only routing**

A key should be UI-only because its lifetime is short, not because it is convenient.

Ask:

* should this survive reload?
* should this be part of app snapshot persistence?
* should this travel across tabs?

If the answer is “yes”, it probably belongs in `appCache`, not `uiCache`.

---

### **This is a policy-level feature, not a security feature**

Routing a key into `uiCache` makes it transient, not secret.

Do not use UI-only routing as a substitute for the vault.

---

# **8. Recipe 5 — Route-Model Style Document Loading and URL Round-Trip**

## **Scenario**

You are building a document page.

You want to:

* validate the incoming `slug`
* load the document through one central resolver
* cache the loaded document in the model cache
* generate URLs from document objects later

This is where the param system starts paying off.

---

## **Code**

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";

store.param("doc", async (slug, ctx) => {
  const res = await fetch(`/api/docs/${slug}`);

  if (!res.ok) {
    throw new Error(`Unable to load document: ${slug}`);
  }

  const doc = await res.json();

  return {
    ...doc,
    requestedFrom: ctx.routeName ?? "unknown",
  };
}, {
  alias: ["slug"],
  where: /^[a-z0-9-]+$/i,
  key: (doc) => doc.slug,
  cache: "models",
  cacheKey: (slug) => `doc:${slug}`,
});

async function openDocPage(route) {
  const doc = await store.resolveParam("slug", route.params.slug, {
    routeName: route.name,
  });

  store.cache.set("currentDocSlug", doc.slug);

  return doc;
}

function buildDocUrl(doc) {
  const slug = store.serializeParam("slug", doc);

  if (slug == null) {
    throw new Error("Document cannot be serialized into a URL.");
  }

  return `/docs/${slug}`;
}

const route = {
  name: "docs.show",
  params: {
    slug: "getting-started",
  },
};

const doc = await openDocPage(route);

console.log(doc.title);
console.log(buildDocUrl(doc));
console.log(store.models.get("doc:getting-started"));
```

---

## **Explanation**

This pattern centralizes both directions of param handling.

### **Forward direction: raw route param → loaded model**

`resolveParam("slug", route.params.slug, ctx)` does the following:

1. resolves alias `"slug"` to canonical param name `"doc"`
2. validates the slug with `where`
3. computes a cache key with `cacheKey`
4. checks the configured cache
5. calls the loader if needed
6. stores the result in `store.models`

### **Reverse direction: model object → route-safe param**

`serializeParam("slug", doc)` uses the registered `key(doc)` function to extract:

```js
doc.slug
```

That makes object-based URL generation much cleaner.

---

## **Why this pattern is good**

This is a powerful default for route-driven pages because it puts:

* validation
* loading
* caching
* reverse serialization

behind one registration step.

It also keeps route code simple:

* routes deal with `slug`
* application code deals with `doc` objects
* URL generation does not need custom object-shape heuristics everywhere

---

## **Gotchas + Best Practices**

### **Use a canonical resolver name and route aliases**

A strong pattern is:

* canonical name for the model type: `doc`
* alias for the route field: `slug`

That gives you semantic clarity without forcing route fields to match internal model names.

---

### **Always add `where` for user-controlled params**

Route params are usually user-controlled input.

Even a simple regex guard is much better than letting obviously invalid values reach the loader.

---

### **Use explicit `cacheKey()` functions**

The default cache key is fine, but explicit cache keys are easier to debug and reason about:

```js
cacheKey: (slug) => `doc:${slug}`
```

---

### **Handle `serializeParam()` returning `undefined`**

If the store declines to serialize a value, that means:

* no rule matched, or
* `key()` returned nullish, or
* serialization failed

Your router or URL-builder should decide what to do next.

---

### **Per-param `ttlMs` deserves verification**

`Store.js` accepts `ttlMs` in param configuration, but the bundled cache dependency visibly expects `ttl` on writes.

If exact TTL override matters, verify your runtime version.

---

# **9. Pattern Summary**

These first five recipes cover the most common adoption path for `Store.js`.

## **What they teach**

### **Recipe 1**

Use the store as an app-shell coordinator:

* durable user + theme
* transient shell state
* single render subscription

### **Recipe 2**

Use the store’s flash helpers for validation:

* `errors`
* `old`
* `clearFlash()`

### **Recipe 3**

Use the built-in notification helper for short-lived UI feedback:

* append
* auto-expire
* render from `notifications`

### **Recipe 4**

Extend the routing model safely:

* add custom UI-only keys
* keep transient workflow state out of the app snapshot

### **Recipe 5**

Register param resolvers for route-driven pages:

* validate
* load
* cache
* serialize back into route-safe values

---

# **10. What Comes Next**

This chapter deliberately stayed in the “common application patterns” range.

The next chapter moves into more advanced territory:

* Express-style param middleware
* encrypted vault sessions
* remote snapshot bootstrap and push flows
* live sync attachment patterns
* combining multiple advanced surfaces safely

Those recipes are where `Store.js` stops being “just a store” and starts acting like a broader application state coordination layer.

---

Reply: **“Begin Chapter 8”** to continue.
