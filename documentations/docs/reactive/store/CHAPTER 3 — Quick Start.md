# **RawNode Reactive — Store.js Documentation**

## **CHAPTER 3 — Quick Start**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter gets you productive with `Store.js` as fast as possible.

By the end of this chapter, you will know how to:

* import and use the exported singleton `store`
* read and write durable application state
* work with flash/UI-only state like `errors` and `old`
* consume store values reactively through selectors and `$store`
* register and resolve route-style params
* use the encrypted vault in the smallest safe way
* preview remote persistence and live sync without diving into internals

This is **not** the full reference yet. The goal here is simple: show the **smallest correct ways** to use the module based on the actual source code.

---

# **2. What You Need Before You Start**

For the examples in this chapter, assume you are inside a RawNode project where this file exists:

```js
/resources/assets/js/reactive/core/Store.js
```

## **Environment Expectations**

| Feature                                   | Works where                                 | Notes                                                       |
| ----------------------------------------- | ------------------------------------------- | ----------------------------------------------------------- |
| `store.cache`, `store.models`, param APIs | standard ES module environments             | the module is imported directly                             |
| `store.vault`                             | browser environment                         | requires `window.crypto.subtle` for passphrase-based unlock |
| remote persistence                        | environments with `fetch`                   | expects JSON snapshot endpoints                             |
| live sync                                 | environments with `globalThis.RawNode.Live` | otherwise live sync is disabled with a warning              |

> **Note**
> The store is created immediately when the module is imported. There is no separate `init()` step.

> **Note**
> Persisted state and remote snapshots may arrive **after** the initial import. On first read, you may briefly see the built-in defaults before hydration catches up.

---

# **3. The Smallest Useful Example**

This is the fastest end-to-end example that proves the module is working.

It shows:

* default state
* durable app-state updates
* UI-only notification behavior
* manual DOM rendering without any extra framework helpers

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Store.js Quick Start</title>
</head>
<body>
  <button id="login">Login</button>
  <button id="theme">Toggle theme</button>
  <button id="logout">Logout</button>

  <pre id="out"></pre>

  <script type="module">
    import { store } from "/resources/assets/js/reactive/core/Store.js";

    const out = document.getElementById("out");

    function render() {
      out.textContent = JSON.stringify({
        user: store.cache.get("user"),
        theme: store.cache.get("theme"),
        notifications: store.cache.get("notifications"),
        errors: store.cache.get("errors"),
        old: store.cache.get("old"),
      }, null, 2);
    }

    document.getElementById("login").addEventListener("click", () => {
      store.login({ id: 1, name: "Ada" });
      render();
    });

    document.getElementById("theme").addEventListener("click", () => {
      store.toggleTheme();
      render();
    });

    document.getElementById("logout").addEventListener("click", () => {
      store.logout();
      render();
    });

    render();

    // Re-render once after 3.1 seconds so you can observe
    // the built-in notification auto-removal.
    setInterval(render, 3100);
  </script>
</body>
</html>
```

---

# **4. What This Example Proves**

When you load the page, the store should already contain the built-in defaults unless persistence restores something else later:

| Key             | Expected default |
| --------------- | ---------------- |
| `user`          | `null`           |
| `theme`         | `"light"`        |
| `notifications` | `[]`             |
| `errors`        | `{}`             |
| `old`           | `{}`             |

When you click **Login**:

* `store.login()` writes the user into durable app state
* if the user object contains a `name`, the store also creates a notification like:

  * `Welcome back, Ada!`
* that notification is stored in UI-only state
* that notification is automatically removed after about **3 seconds**

When you click **Toggle theme**:

* `theme` flips between `"light"` and `"dark"`

When you click **Logout**:

* `user` becomes `null`
* a new UI-only notification is added:

  * `You have been logged out.`

> **Tip**
> This example intentionally uses a manual `render()` function. `Store.js` is a **state module**, not a DOM renderer. You can wire it to the DOM however you want.

---

# **5. Your First Durable App-State Writes**

The main entry point for app data is:

```js
store.cache
```

That routed cache decides whether a key belongs in durable app state or ephemeral UI state. For normal app data, you can just use it directly.

## **Minimal example**

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";

console.log(store.cache.get("theme")); // "light" on a fresh start

store.cache.set("theme", "dark");
store.cache.set("user", { id: 1, name: "Ada" });

console.log(store.cache.get("theme")); // "dark"
console.log(store.cache.get("user"));  // { id: 1, name: "Ada" }
```

## **Expected behavior**

* `theme` is durable application state
* `user` is durable application state
* both are routed into the persistent `appCache`
* both are eligible for normal app snapshot serialization

---

## **Use the built-in helpers when the intent is clearer**

`Store.js` includes a few convenience methods that encode common behavior.

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";

store.login({ id: 7, name: "Tariq" });
console.log(store.cache.get("user"));
// { id: 7, name: "Tariq" }

store.toggleTheme();
console.log(store.cache.get("theme"));
// "dark" or "light", depending on the previous value

store.logout();
console.log(store.cache.get("user"));
// null
```

### **Why these helpers are useful**

* `login(userData)` sets `user` and optionally adds a welcome notification
* `logout()` clears `user` and adds a logout notification
* `toggleTheme()` only toggles between `"light"` and `"dark"`

> **Note**
> `toggleTheme()` is intentionally binary. It is not a generalized theme registry.

---

# **6. Your First Flash / UI-Only State**

The store treats these keys specially by default:

* `notifications`
* `errors`
* `old`

Those keys are routed into the non-persistent `uiCache`.

## **Minimal example**

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";

store.setErrors({
  email: ["Email is required."],
});

store.setOldInput({
  email: "ada@example.com",
});

console.log(store.cache.get("errors"));
// { email: ["Email is required."] }

console.log(store.cache.get("old"));
// { email: "ada@example.com" }

store.clearFlash();

console.log(store.cache.get("errors"));
// {}

console.log(store.cache.get("old"));
// {}
```

---

## **What makes this different from app state**

These values:

* are **not** persisted by the routed cache
* are **not** included in the normal `store.cache.serialize()` snapshot
* are **not** broadcast through the app cache’s cross-tab mechanism

That makes them ideal for:

* validation errors
* old form input
* one-shot UI notices
* transient display-only state

---

## **Proof: UI keys do not appear in the normal app snapshot**

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";

store.cache.set("theme", "dark");
store.setErrors({ email: ["Required"] });
store.setOldInput({ email: "ada@example.com" });

const snapshot = store.cache.serialize();

console.log(snapshot.entries.some(([key]) => key === "theme"));
// true

console.log(snapshot.entries.some(([key]) => key === "errors"));
// false

console.log(snapshot.entries.some(([key]) => key === "old"));
// false
```

> **Tip**
> This is one of the module’s most important design decisions. Treat `errors`, `old`, and notifications as **ephemeral UI state**, not durable application state.

---

# **7. Your First Reactive Reads**

There are two friendly ways to read store values reactively:

1. `store.cache.select(key)`
2. `store.getAsSignals()`

---

## **Option A — Direct selectors**

`store.cache.select(key)` returns a selector/accessor from the underlying cache system.

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";

const theme = store.cache.select("theme");
const user = store.cache.select("user");

console.log(theme()); // "light" on a fresh start
console.log(user());  // null on a fresh start

store.login({ id: 1, name: "Ada" });
store.toggleTheme();

console.log(theme()); // "dark"
console.log(user());  // { id: 1, name: "Ada" }
```

This is the most direct reactive read path.

---

## **Option B — Signal-style proxy access**

`getAsSignals()` gives you a proxy where:

* real methods still behave like methods
* unknown properties behave like selectors

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";

const $store = store.getAsSignals();

console.log($store.theme()); // "light"
console.log($store.user());  // null

$store.login({ id: 1, name: "Ada" });
$store.toggleTheme();

console.log($store.user());  // { id: 1, name: "Ada" }
console.log($store.theme()); // "dark"
```

---

## **Why `$store` feels ergonomic**

This works:

```js
$store.login({ id: 1, name: "Ada" }); // method
$store.user();                        // state selector
```

The proxy always checks real store properties first. Only when a property does **not** exist on the store does it turn that property into `store.cache.select(prop)`.

> **Warning**
> Real store methods and properties win over state keys. If you create a state key with the same name as a real method, the method wins.

---

# **8. Watching Changes with `subscribe()`**

When you want to observe store changes without reaching for a full rendering layer, subscribe to the cache.

## **Minimal example**

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";

const stop = store.cache.subscribe("*", (evt) => {
  console.log("cache event:", evt);
});

store.login({ id: 1, name: "Ada" });
store.toggleTheme();
store.setErrors({ email: ["Required"] });

stop();
```

## **What this does**

Because the routed cache subscribes to **both** the app cache and the UI cache, you can observe:

* durable state changes
* flash/UI changes

through one subscription API.

> **Note**
> `subscribe()` is pattern-based. In quick-start code, `"*"` is the easiest way to observe everything.

---

# **9. Your First Param Resolver**

One of the most powerful features in `Store.js` is its built-in param system.

This is useful when a route parameter like `slug` or `id` should resolve into a real model or document object.

## **Minimal example**

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";

store.param(
  "doc",
  async (slug) => {
    return {
      slug,
      title: `Document: ${slug}`,
    };
  },
  {
    alias: ["slug"],
    where: /^[a-z0-9-]+$/i,
    key: (doc) => doc.slug,
    cache: "models",
  }
);

const doc = await store.resolveParam("slug", "getting-started");

console.log(doc);
// { slug: "getting-started", title: "Document: getting-started" }

console.log(store.serializeParam("slug", doc));
// "getting-started"
```

---

## **What this example proves**

* `doc` is the canonical param name
* `slug` is an alias that resolves to the same param entry
* `where` validates the raw value
* `resolveParam()` turns a raw param into a loaded object
* `serializeParam()` turns that object back into a route-safe value
* `cache: "models"` stores the result in `store.models`

---

## **When to use this immediately**

Use this feature early when:

* your router accepts objects for URL generation
* your controllers need resolved models instead of raw strings
* you want route-bound data to reuse the built-in model cache

> **Tip**
> This param system is one of the fastest ways to remove repetitive “fetch by slug, then validate, then cache” glue from routing code.

---

# **10. Your First Vault Session**

The vault is **optional** and separate from the normal store cache.

Use it when a value should be persisted in encrypted form rather than sitting in ordinary store persistence.

## **Minimal example**

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";

await store.vault.unlock("correct horse battery staple");

store.vault.set("token", "abc123");

console.log(store.vault.isUnlocked());
// true

console.log(store.vault.get("token"));
// "abc123"

await store.vault.saveNow();

store.vault.lock({ clearMemory: true });

console.log(store.vault.isUnlocked());
// false

console.log(store.vault.get("token"));
// undefined
```

---

## **What this example proves**

* the vault starts locked
* `unlock(secret)` is required before encrypted persistence can work
* values are available in memory while the vault is unlocked
* `saveNow()` writes the encrypted snapshot
* `lock({ clearMemory: true })` removes the crypto key and clears the in-memory vault cache

> **Warning**
> The source code is explicit: vault encryption protects data **at rest**, not against XSS. While unlocked, decrypted values exist in memory.

> **Note**
> Passphrase-based unlock requires browser WebCrypto support.

---

# **11. Your First Remote Snapshot Sync**

You do **not** need this on day one, but the smallest successful setup is straightforward.

## **Minimal example**

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";

store.enableRemotePersistence({
  pullUrl: "/api/store/snapshot",
  pushUrl: "/api/store/snapshot",
  pullOnStart: true,
  pushOnChange: true,
  pushThrottleMs: 1200,
  strategy: "merge",
});

// Optional manual control:
await store.pullRemoteSnapshot();
await store.pushRemoteSnapshot();
```

## **What this does**

* remote sync operates on the **persistent app cache**
* it does **not** sync `notifications`, `errors`, or `old`
* startup pull is non-blocking
* push can happen automatically on change and/or manually

> **Note**
> `"merge"` only fills missing local keys from the pulled snapshot. It does not deep-merge nested objects.

---

# **12. Your First Live Sync Session**

Live sync is separate from remote snapshot sync.

It uses the `attachLiveSyncedCache()` integration and depends on `RawNode.Live`.

## **Minimal example**

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";

const live = store.enableLiveSync({
  room: "app",
  allowKeys: ["user", "theme"],
});

// later
live.detach();
```

---

## **What to expect**

* changes are synced as patch events rather than full snapshots
* self-originated echo loops are avoided internally
* if `RawNode.Live` is not available, live sync is disabled and a warning is logged

> **⚠️ Needs verification**
> `store.enableLiveSync()` computes an internal `allow` array, but the live-sync dependency reads `allowKeys` / `denyKeys`. In real-world usage, prefer `allowKeys` and `denyKeys` when filtering synced keys.

---

# **13. First-Hour Gotchas**

These are the mistakes most developers make first.

## **Quick correction table**

| Mistake                                                  | What happens                            | Correct approach                                               |
| -------------------------------------------------------- | --------------------------------------- | -------------------------------------------------------------- |
| writing directly to `store.cache.app` too early          | you bypass the routing policy           | use `store.cache` first                                        |
| expecting `errors` or `old` in `store.cache.serialize()` | they are excluded from normal snapshots | use `serializeAll()` only when you explicitly need both caches |
| expecting `store.cache.set()` to be chainable            | it returns the value you passed         | call `set()` separately for each key                           |
| expecting `clear()` to reseed defaults                   | it clears both caches                   | re-apply defaults manually if you truly clear everything       |
| assuming `$store.someKey` always means state             | real methods/properties win first       | avoid naming state keys after store methods                    |
| assuming hydration is complete immediately               | persisted/remote state may arrive later | design startup UI with that delay in mind                      |

---

## **Important example: `set()` is not chainable**

This is **wrong**:

```js
store.cache
  .set("theme", "dark")
  .set("user", { id: 1, name: "Ada" });
```

This is **correct**:

```js
store.cache.set("theme", "dark");
store.cache.set("user", { id: 1, name: "Ada" });
```

---

## **Important example: routed state vs exposed internals**

This is the safe default:

```js
store.setErrors({ email: ["Required"] });
```

This bypasses the intended safety boundary:

```js
store.cache.app.set("errors", { email: ["Required"] });
```

Use exposed internals only when you intentionally want to override the store’s policy layer.

---

# **14. Recommended “First 10 Minutes” Path**

If you are adopting this module today, this is the order that gives the smoothest start.

## **Step 1 — Read and write through `store.cache`**

```js
store.cache.get("theme");
store.cache.set("theme", "dark");
```

## **Step 2 — Use helpers for common auth/flash flows**

```js
store.login({ id: 1, name: "Ada" });
store.setErrors({ email: ["Required"] });
store.clearFlash();
```

## **Step 3 — Read reactively through selectors or `$store`**

```js
const theme = store.cache.select("theme");
const $store = store.getAsSignals();
```

## **Step 4 — Add param resolvers once routing needs them**

```js
store.param("doc", async (slug) => ({ slug }));
```

## **Step 5 — Add vault, remote sync, or live sync only when the app truly needs them**

That keeps the basic store mental model clean while still letting the module scale with your application.

---

# **15. Summary**

`Store.js` is very fast to adopt once you start with the right entry points.

For most first-use cases, you only need to remember this:

* use **`store.cache`** for ordinary state
* use **helper methods** like `login()`, `toggleTheme()`, `setErrors()`, and `clearFlash()` when they express your intent better
* use **`store.cache.select()`** or **`store.getAsSignals()`** for reactive reads
* use **`param()` / `resolveParam()` / `serializeParam()`** when routing needs model-style resolution
* use **`store.vault`** only for sensitive, encrypted-at-rest values
* add **remote** or **live** sync only when you explicitly need synchronization

At this point, you can already build real application flows with the module.

The next chapter will move from guided usage into the full public surface and document every method, property, return shape, and behavioral contract in detail.

---

Reply: **“Begin Chapter 4”** to continue.
