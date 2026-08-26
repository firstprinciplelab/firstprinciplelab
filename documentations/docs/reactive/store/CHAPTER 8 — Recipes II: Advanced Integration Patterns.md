# **RawNode Reactive — Store.js Documentation**

## **CHAPTER 8 — Recipes II: Advanced Integration Patterns**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter covers the advanced patterns that make `Store.js` feel bigger than a normal frontend store.

These recipes focus on the module’s higher-level coordination features:

* request-aware param binding
* encrypted-at-rest local state
* server-backed snapshot bootstrap
* best-effort realtime synchronization
* full debug snapshot export and restore
* combined boot flows that keep state domains separate

The goal is not to show “clever” code. The goal is to show how to use the advanced APIs **without blurring the boundaries** between:

* durable app state
* transient UI state
* cached route/model state
* encrypted vault state
* server-synced state
* live-synced state

> **Note**
> Some of these advanced features depend on behavior in the shared internal dependencies. Where the dependency contract needs extra runtime verification, that is called out explicitly.

---

# **2. How to Read These Recipes**

Each recipe includes:

1. **Scenario**
2. **Code**
3. **Explanation**
4. **Gotchas + best practices**

These recipes continue the numbering from Chapter 7.

---

# **3. Recipe Index**

| Recipe    | Scenario                                                                      | Main APIs Used                                                              | Complexity   |
| --------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------ |
| Recipe 6  | Bind request params into `req.models` with Express-ish middleware             | `param()`, `paramMiddleware()`                                              | Intermediate |
| Recipe 7  | Store a sensitive access token in the encrypted vault                         | `store.vault.unlock()`, `set()`, `saveNow()`, `lock()`, `wipe()`            | Intermediate |
| Recipe 8  | Bootstrap durable app state from a remote snapshot after auth                 | `enableRemotePersistence()`, `pullRemoteSnapshot()`, `pushOnChange`         | Advanced     |
| Recipe 9  | Attach best-effort live sync for a narrow preference surface                  | `enableLiveSync()`, returned `detach()` handle                              | Advanced     |
| Recipe 10 | Export and restore both app + UI cache snapshots for debugging or migration   | `serializeAll()`, `appCache.hydrate()`, `uiCache.hydrate()`                 | Advanced     |
| Recipe 11 | Build a resilient application boot sequence that keeps state domains separate | `uiKeys`, `param()`, `enableRemotePersistence()`, `vault`, `getAsSignals()` | Advanced     |

---

# **4. Recipe 6 — Express-Style Param Binding with `req.models`**

## **Scenario**

You have a request pipeline that already uses an Express-like shape:

```js
(req, res, next) => { ... }
```

You want to:

* resolve `req.params.slug` into a real document object
* place that object at `req.models.doc`
* let downstream controller code work with the resolved model directly

This is exactly what `store.paramMiddleware()` is for.

---

## **Code**

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";

// Small cache object so the example is self-contained and does not rely
// on any particular createCache().has() implementation.
const docMap = new Map();
const docCache = {
  has(key) {
    return docMap.has(key);
  },
  get(key) {
    return docMap.get(key);
  },
  set(key, value) {
    docMap.set(key, value);
  },
};

store.param("doc", async (slug, ctx) => {
  return {
    slug,
    title: `Document: ${slug}`,
    preview: !!ctx.preview,
  };
}, {
  alias: ["slug"],
  where: /^[a-z0-9-]+$/i,
  key: (doc) => doc.slug,
  cache: docCache,
  cacheKey: (slug) => `doc:${slug}`,
});

const bindDoc = store.paramMiddleware("doc", "slug", {
  preview: true,
});

function runMiddleware(middleware, req, res = {}) {
  return new Promise((resolve, reject) => {
    middleware(req, res, (error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

const req = {
  params: {
    slug: "getting-started",
  },
};

await runMiddleware(bindDoc, req);

console.log(req.models.doc);
// {
//   slug: "getting-started",
//   title: "Document: getting-started",
//   preview: true
// }

console.log(req.params.slug);
// The resolved model object, not the raw slug string
```

---

## **Explanation**

This recipe uses the param system in the most server-friendly way.

### **Step 1 — Register a canonical resolver**

The canonical param name is `doc`.

### **Step 2 — Map the route field**

The route field is `slug`, so the resolver is aliased to `"slug"`.

### **Step 3 — Bind it into middleware**

`store.paramMiddleware("doc", "slug", { preview: true })` creates an async middleware that:

* reads `req.params.slug`
* resolves the model
* writes the resolved object to `req.models.doc`
* replaces `req.params.slug` with the resolved model
* passes control to `next()`

That gives downstream code a nice, resolved shape without repeating lookup logic in every controller.

---

## **Why this pattern is good**

This pattern is excellent when you want:

* centralized param validation
* centralized loading logic
* reusable request pipelines
* route params that become real models before controller code runs

It is also easy to unit test because the middleware function is just a normal async function with `(req, res, next)` behavior.

---

## **Gotchas + Best Practices**

### **The middleware mutates `req.params[paramField]`**

After successful resolution, this:

```js
req.params.slug
```

is no longer a string. It becomes the resolved model object.

> **Warning**
> If downstream code still needs the raw slug string, copy it before running the middleware.

A simple pattern is:

```js
req.rawParams = { ...req.params };
```

before the middleware runs.

---

### **Errors are forwarded to `next(error)`**

If the loader throws, validation fails, or the param is not registered, the middleware calls:

```js
next(error)
```

Make sure your request pipeline actually has an error handler.

---

### **Do not overwrite `req` or `res` through `opts`**

The middleware builds the resolver context like this:

```js
{ req, res, ...opts }
```

So if you pass `opts.req` or `opts.res`, you can override the automatically injected references.

That is legal JavaScript, but almost never what you want.

---

### **A small custom cache is a good fit for server adapters**

This recipe used a tiny cache object on purpose. It keeps the example deterministic and avoids depending on the exact `.has()` surface of the bundled cache factory.

---

# **5. Recipe 7 — Keep a Sensitive Access Token in the Vault**

## **Scenario**

You need to keep a client-side access token available between sessions, but you do **not** want it to sit in ordinary app persistence.

You want to:

* unlock the vault with a passphrase
* store the token there
* save the encrypted snapshot immediately
* lock or wipe the vault during sign-out flows

---

## **Code**

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";

const secret = "correct horse battery staple";

async function unlockVaultSession() {
  await store.vault.unlock(secret);

  const currentToken = store.vault.get("accessToken");

  if (currentToken === undefined) {
    store.vault.set("accessToken", "abc123");
    await store.vault.saveNow();
  }

  return store.vault.get("accessToken");
}

function secureLogout() {
  store.logout();
  store.vault.lock({ clearMemory: true });
}

async function forgetEverything() {
  await store.vault.wipe();
}

const token = await unlockVaultSession();

console.log("token:", token);
console.log("unlocked:", store.vault.isUnlocked());

secureLogout();

console.log("unlocked after logout:", store.vault.isUnlocked());
console.log("token after logout:", store.vault.get("accessToken"));
```

---

## **Explanation**

This recipe keeps the sensitive token in its own state domain:

* **not** in `store.cache`
* **not** in remote snapshot sync
* **not** in live sync
* **not** in the normal app persistence namespace

The flow is:

### **1. Unlock the vault**

This establishes a crypto key and attempts to hydrate the encrypted snapshot.

### **2. Read from vault memory**

Once unlocked, `store.vault.get("accessToken")` reads from the vault’s in-memory cache.

### **3. Save immediately when needed**

`store.vault.saveNow()` forces the encrypted snapshot write instead of waiting for the throttled auto-save path.

### **4. Lock or wipe later**

Use:

* `lock({ clearMemory: true })` to remove the key and clear in-memory plaintext
* `wipe()` when the encrypted persisted state itself should also be removed

---

## **Why this pattern is good**

This is the cleanest built-in pattern when a value is:

* sensitive enough to avoid normal app persistence
* still needed on the client
* small enough to fit the vault’s whole-snapshot persistence model

It also keeps your regular app state model clean. Your durable app cache can still hold ordinary values like `user` and `theme`, while the token stays isolated.

---

## **Gotchas + Best Practices**

### **Vault protection is at-rest only**

The source code is explicit: the vault protects stored data **at rest**, not against active XSS.

> **Warning**
> If hostile script runs in your page while the vault is unlocked, it can still read decrypted vault values from memory.

---

### **Do not rely on `vault.get(key, fallback)`**

The `EncryptedVault` passthrough forwards its second argument into the raw cache getter, but the shared cache dependency does not expose fallback semantics the same way `store.cache.get()` does.

Do this:

```js
const token = store.vault.get("accessToken");
const safeToken = token === undefined ? null : token;
```

Not this:

```js
const safeToken = store.vault.get("accessToken", null);
```

if you need deterministic fallback behavior.

---

### **`store.vault.set()` is not the same as `store.cache.set()`**

`store.cache.set()` returns the stored value.

`store.vault.set()` delegates to the raw vault cache and does **not** have the same return-value contract.

Use it like a statement, not a chainable expression:

```js
store.vault.set("accessToken", "abc123");
```

---

### **`wipe()` is stronger than `lock()`**

Use `wipe()` only when you truly want to remove persisted vault data.

That is a better fit for:

* account deletion
* passphrase reset
* “forget this device” flows

---

# **6. Recipe 8 — Bootstrap Durable App State from a Remote Snapshot**

## **Scenario**

Your application wants to restore durable app state from the server after the user is authenticated.

You want to:

* avoid an automatic pull before auth is ready
* load only a narrow subset of state from the server
* push changes back automatically once sync is enabled
* keep flash/UI state local

---

## **Code**

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";

store.enableRemotePersistence({
  pullUrl: "/api/me/store",
  pushUrl: "/api/me/store",
  pullOnStart: false,
  pushOnChange: true,
  pushThrottleMs: 1200,
  allow: ["user", "theme"],
  strategy: "replace",
  credentials: "same-origin",
  headers() {
    return {
      "X-CSRF-TOKEN": window.csrfToken ?? "",
    };
  },
});

async function bootstrapAfterAuth() {
  try {
    const ok = await store.pullRemoteSnapshot();

    if (!ok) {
      store.addNotification("Using local state.");
      return false;
    }

    store.addNotification("Server state loaded.");
    return true;
  } catch (error) {
    console.warn("[bootstrap] remote snapshot failed:", error);
    store.addNotification("Server sync unavailable.");
    return false;
  }
}

// Example app boot after auth:
await bootstrapAfterAuth();

// Later changes to allowed app keys are pushed automatically.
store.cache.set("theme", "dark");
store.cache.set("user", { id: 1, name: "Ada" });

// UI-only flash state stays local.
store.setErrors({ email: ["Required"] });
store.setOldInput({ email: "ada@example.com" });
```

---

## **Explanation**

This pattern makes remote persistence explicit and controlled.

### **Why `pullOnStart: false`**

The remote synchronizer exists, but it does not pull immediately. That lets you delay the first network read until:

* auth is ready
* CSRF state is present
* the user has actually entered the app shell

### **Why use `allow`**

The remote snapshot surface is intentionally narrow:

* `user`
* `theme`

That keeps server-backed snapshot sync focused on durable, meaningful app state.

### **Why UI-only state stays local**

Remote persistence works on `appCache`, not on the full routed `store.cache` pair. So keys like:

* `errors`
* `old`
* `notifications`

are not part of the remote sync target.

### **Why `pushOnChange: true`**

Once remote sync is enabled, ordinary writes to allowed app keys can be pushed back automatically with throttling.

---

## **Why this pattern is good**

This is a strong production pattern when you want:

* server-backed durable preferences
* server-backed identity-ish state
* controlled bootstrap timing
* local-only flash state

It also keeps your app resilient. If the pull fails, the store is still usable locally.

---

## **Gotchas + Best Practices**

### **`"replace"` is not a destructive full replace**

This strategy calls `hydrate(...)` on the app cache.

That means it **overlays snapshot entries**, but it does **not** clear unrelated local app keys first.

> **Best practice**
> If you need a true mirror of the server snapshot, clear the target keys or app cache explicitly before hydrating.

---

### **Manual `pullRemoteSnapshot()` can reject**

A non-OK HTTP response resolves `false`.

A thrown `fetch()` or header function error can reject.

So this is the correct calling pattern:

```js
try {
  const ok = await store.pullRemoteSnapshot();
} catch (error) {
  // handle network-level failure
}
```

---

### **Re-enabling remote sync replaces the old session**

Unlike live sync, remote snapshot sync is internally managed.

If you call `enableRemotePersistence()` again, the previous remote-sync instance is stopped first.

That makes reconfiguration easy and predictable.

---

### **Keep the remote state surface narrow**

An explicit allow-list is a very good default in production.

---

# **7. Recipe 9 — Best-Effort Live Sync for a Narrow Preference Surface**

## **Scenario**

You want low-latency synchronization of a small, non-sensitive preference surface, such as theme preferences, through `RawNode.Live`.

You also want to avoid stacked live-sync sessions.

---

## **Code**

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";

let liveHandle = null;

function enablePreferenceSync() {
  liveHandle?.detach();

  liveHandle = store.enableLiveSync({
    room: "preferences",
    event: "preferences:cache",
    allowKeys: ["theme"],
  });

  return liveHandle;
}

function disablePreferenceSync() {
  liveHandle?.detach();
  liveHandle = null;
}

enablePreferenceSync();

// Intended local write path:
store.cache.set("theme", "dark");

// Later, if the user disables realtime sync:
disablePreferenceSync();
```

---

## **Explanation**

This recipe treats live sync as an **attachable session**, not as an always-on global mode.

That matches the actual API shape:

* `store.enableLiveSync(...)` returns a handle
* the handle exposes `.detach()`
* the store does **not** keep that handle internally for you

### **Why `allowKeys` is explicit**

The shared live-sync dependency reads:

* `allowKeys`
* `denyKeys`

So this recipe uses the exact dependency-side option name instead of relying on the wrapper’s internal `allow` default.

### **Why the handle is stored**

This prevents stacked live-sync attachments if your app later:

* re-enters a screen
* changes the room name
* changes the filter set

---

## **Why this pattern is good**

This is the safest way to adopt live sync because it keeps the scope:

* narrow
* detachable
* easy to reason about
* low-risk compared to syncing broad application state

Theme and similar preferences are great candidates because they are:

* low sensitivity
* small
* user-facing
* tolerant of best-effort propagation

---

## **Gotchas + Best Practices**

### **⚠️ Needs verification — use `allowKeys`, not `allow`**

`Store.js` computes an internal `allow` array, but the supplied `attachLiveSyncedCache()` implementation reads `allowKeys`.

So this is preferred:

```js
store.enableLiveSync({ allowKeys: ["theme"] });
```

over this:

```js
store.enableLiveSync({ allow: ["theme"] });
```

until you verify the exact runtime version you ship.

---

### **⚠️ Needs verification — update propagation**

The shared live-sync dependency applies remote patches for:

* `set`
* `delete`
* `clear`

but the shared cache dependency can emit `update` events for existing-key writes.

That means existing-key updates deserve runtime verification in your exact build.

> **Best practice**
> Treat live sync as best-effort until you have tested the exact event behavior of your deployed dependency versions.

---

### **Always keep the detach handle**

Repeated calls to `enableLiveSync()` can stack independent listeners if you do not detach the previous handle.

---

### **Do not put secrets on live sync**

Live sync is a poor fit for:

* vault data
* tokens
* large caches
* anything that needs authoritative replay rather than patch-style propagation

---

# **8. Recipe 10 — Export and Restore Both App + UI Cache Snapshots**

## **Scenario**

You are debugging state, building a migration helper, or creating a dev-only state export/import tool.

You want to:

* capture both durable app state and transient UI state
* clear the routed caches
* restore both halves manually

This recipe uses the routed cache’s debug-only helper:

```js
store.cache.serializeAll()
```

---

## **Code**

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";

// Make a custom UI-only key so both domains are visible.
store.uiKeys.add("wizardStep");

store.cache.set("theme", "dark");
store.cache.set("user", { id: 1, name: "Ada" });
store.cache.set("wizardStep", 3);
store.setErrors({ email: ["Required"] });

const full = store.cache.serializeAll();

console.log(full.app);
console.log(full.ui);

// Simulate a reset
store.cache.clear();

console.log(store.cache.get("theme"));      // undefined
console.log(store.cache.get("wizardStep")); // undefined
console.log(store.cache.get("errors"));     // undefined

// Manual restore
store.appCache.hydrate(full.app);
store.uiCache.hydrate(full.ui);

console.log(store.cache.get("theme"));      // "dark"
console.log(store.cache.get("wizardStep")); // 3
console.log(store.cache.get("errors"));     // { email: ["Required"] }
```

---

## **Explanation**

This pattern is important because the normal routed cache API is deliberately asymmetric:

### **Normal snapshot behavior**

```js
store.cache.serialize()
store.cache.hydrate(...)
```

only target the persistent app cache.

### **Full debug snapshot behavior**

```js
store.cache.serializeAll()
```

returns both:

* `app`
* `ui`

### **Manual restore is required**

There is no built-in `hydrateAll()` helper in `Store.js`.

So if you want to restore both halves, you must do it yourself:

```js
store.appCache.hydrate(full.app);
store.uiCache.hydrate(full.ui);
```

---

## **Why this pattern is good**

This is useful for:

* devtools
* reproduction snapshots
* debugging support tickets
* manual migration utilities
* test setup/teardown flows

It is also the clearest way to prove to yourself how the state domains are separated.

---

## **Gotchas + Best Practices**

### **`store.cache.clear()` does not re-seed defaults**

After a clear, values like `theme`, `errors`, and `old` can become `undefined`.

If you want the usual seed defaults again, write them again explicitly.

---

### **This does not include `store.models`**

The model cache is separate from the routed cache pair.

If you want model-cache export/import too, handle it separately.

---

### **This does not include the vault**

The vault is a separate encrypted storage domain with its own snapshot mechanism.

Do **not** assume `serializeAll()` captures vault contents.

---

### **Use this for debugging and migration, not for your normal persistence contract**

The built-in architecture already defines the intended persistence boundary. `serializeAll()` is a power-user escape hatch.

---

# **9. Recipe 11 — Resilient Application Bootstrap with Separate State Domains**

## **Scenario**

You are building a larger application and want a boot flow that is explicit about state domains.

You want to:

* define custom UI-only keys early
* register a route-model resolver
* bootstrap durable state from a server snapshot
* unlock the vault only when a secret is available
* return a signal-friendly store handle for the UI

This is a capstone recipe: it combines multiple advanced surfaces without mixing their responsibilities.

---

## **Code**

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";

// 1) Define UI-only policy early.
[
  "flashBanner",
  "dialogState",
].forEach((key) => store.uiKeys.add(key));

// 2) Register a param resolver with a tiny custom cache.
const docMap = new Map();
const docCache = {
  has(key) {
    return docMap.has(key);
  },
  get(key) {
    return docMap.get(key);
  },
  set(key, value) {
    docMap.set(key, value);
  },
};

store.param("doc", async (slug, ctx) => {
  const res = await fetch(`/api/docs/${slug}`);
  if (!res.ok) {
    throw new Error(`Failed to load document: ${slug}`);
  }

  const doc = await res.json();

  return {
    ...doc,
    routeName: ctx.routeName ?? "unknown",
  };
}, {
  alias: ["slug"],
  where: /^[a-z0-9-]+$/i,
  key: (doc) => doc.slug,
  cache: docCache,
  cacheKey: (slug) => `doc:${slug}`,
});

// 3) Configure remote persistence for durable app state only.
store.enableRemotePersistence({
  pullUrl: "/api/me/store",
  pushUrl: "/api/me/store",
  pullOnStart: false,
  pushOnChange: true,
  pushThrottleMs: 1200,
  allow: ["user", "theme"],
  strategy: "replace",
  credentials: "same-origin",
});

async function bootApp({ route, vaultSecret }) {
  let remoteLoaded = false;

  try {
    remoteLoaded = await store.pullRemoteSnapshot();
  } catch (error) {
    console.warn("[boot] remote snapshot failed:", error);
  }

  if (vaultSecret) {
    try {
      await store.vault.unlock(vaultSecret);
    } catch (error) {
      console.warn("[boot] vault unlock failed:", error);
      store.addNotification("Vault unavailable on this device.");
    }
  }

  let doc = null;

  if (route?.params?.slug) {
    doc = await store.resolveParam("slug", route.params.slug, {
      routeName: route.name,
    });
  }

  if (!remoteLoaded) {
    store.addNotification("Loaded local application state.");
  }

  return {
    doc,
    $store: store.getAsSignals(),
  };
}

const app = await bootApp({
  route: {
    name: "docs.show",
    params: {
      slug: "getting-started",
    },
  },
  vaultSecret: "correct horse battery staple",
});

console.log(app.doc?.slug);
console.log(app.$store.theme());
console.log(store.cache.get("flashBanner"));
```

---

## **Explanation**

This recipe succeeds because it keeps the state domains separate from the start.

### **UI-only policy is decided first**

`flashBanner` and `dialogState` are routed into the UI cache before any writes happen.

### **Route-model data is not treated like generic app state**

The document resolver has its own cache and its own validation logic.

### **Remote bootstrap is limited to durable app state**

Only `user` and `theme` participate in the remote snapshot flow.

### **Sensitive state stays in the vault**

The vault is unlocked only when a secret is present, and it stays separate from both app and route-model state.

### **The UI gets a signal-friendly façade**

`store.getAsSignals()` is returned at the end so components can consume state reactively without losing access to real store methods.

---

## **Why this pattern is good**

This is a strong architecture template because it avoids the most common store mistake:

## **putting everything in one bucket**

Instead, it makes the application boot process honest about what each kind of state is for.

That gives you:

* better persistence hygiene
* safer handling of sensitive values
* cleaner route-model flows
* easier debugging
* fewer accidental sync leaks

---

## **Gotchas + Best Practices**

### **Do UI routing before creating selectors**

If a component creates a selector for `flashBanner` before the key is added to `uiKeys`, that selector can bind to the wrong backing cache.

Set policy first. Create selectors second.

---

### **Keep remote state narrow**

This recipe syncs only `user` and `theme`. That is a very good production default.

---

### **Do not store secrets in the remote snapshot or app cache**

If the value belongs in the vault, keep it there.

---

### **Let route-model state be its own thing**

The document is resolved through the param system, not shoved into a generic app-state key unless your UI genuinely needs a derived app-level reference.

---

### **Treat failures as recoverable**

This recipe does not fail the whole boot flow just because:

* the server snapshot is unavailable
* the vault cannot be unlocked

That is often the right UX choice for resilient frontend apps.

---

# **10. What These Advanced Recipes Teach**

The advanced patterns in this chapter all point to the same architectural lesson:

## **`Store.js` works best when each state domain stays honest**

### **Param middleware**

Use it when route params should become validated, loaded models before request logic continues.

### **Vault flows**

Use them for encrypted-at-rest local values, not for general app state.

### **Remote snapshot bootstrap**

Use it for durable, server-owned or server-aware app state.

### **Live sync**

Use it narrowly and deliberately for best-effort patch propagation.

### **Full snapshot export/import**

Use it for debugging and migration, not as your everyday persistence contract.

### **Combined boot flows**

Build them around separation, not convenience.

---

# **11. Summary**

Chapter 7 showed how to use `Store.js` for common application work.

This chapter showed how to use the advanced surfaces without collapsing everything into one global object.

The most important takeaways are:

* middleware-style param binding is practical and testable
* the vault is its own security and persistence domain
* remote sync should stay narrow and explicit
* live sync needs explicit handle management and runtime verification
* full snapshot export/import is available, but intentionally manual
* the best boot flows are the ones that respect the store’s built-in separation of concerns

The next chapter moves away from recipes and into a systematic discussion of runtime cost: what is cheap, what scales well, what gets hot, and how to keep `Store.js` usage efficient in real applications.

---

Reply: **“Begin Chapter 9”** to continue.
