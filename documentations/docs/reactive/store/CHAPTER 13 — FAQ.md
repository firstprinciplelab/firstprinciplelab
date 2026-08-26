# **RawNode Reactive — Store.js Documentation**

## **CHAPTER 13 — FAQ**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter answers the most common questions developers are likely to ask while adopting `Store.js`.

The answers are intentionally direct. They focus on what the module **actually does**, not what a generic state-management library might do.

Use this chapter when you need quick clarification about:

* persistence
* UI-only state
* snapshots
* vault behavior
* route params
* signal access
* remote sync
* live sync
* SSR constraints
* common edge cases

---

# **2. Core Store Questions**

---

## **Q1. What does `Store.js` export?**

`Store.js` exports one singleton:

```js
export const store = new GlobalStore();
```

You import it like this:

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";
```

There is no public `createStore()` factory in this module.

That means every import receives the same store instance.

---

## **Q2. Is `store` a singleton?**

Yes.

This is true:

```js
import { store as a } from "/resources/assets/js/reactive/core/Store.js";
import { store as b } from "/resources/assets/js/reactive/core/Store.js";

console.log(a === b); // true
```

This is ideal for browser apps that want one application-level state coordinator.

It requires extra caution in SSR or long-running server processes, because shared singleton state can leak across requests if you put request-specific data into it.

---

## **Q3. Can I create multiple independent stores from this module?**

Not through the public API provided by this file.

The module exports only:

```js
store
```

The internal `GlobalStore` class is not exported.

If you need multiple isolated store instances, you have three realistic choices:

* wrap the exported `store` with your own scoped abstraction
* edit the module to export a factory or class
* build a sibling module that creates isolated stores from the lower-level cache primitives

---

## **Q4. What is the difference between `store.cache`, `store.appCache`, and `store.uiCache`?**

`store.cache` is the main application-facing cache facade.

It routes keys to one of two internal caches:

| API              | Meaning                            |
| ---------------- | ---------------------------------- |
| `store.cache`    | routed facade over app + UI caches |
| `store.appCache` | persistent app-state cache         |
| `store.uiCache`  | non-persistent UI/flash cache      |

Use this most of the time:

```js
store.cache.set("theme", "dark");
store.cache.set("errors", { email: ["Required"] });
```

Avoid raw cache writes unless you intentionally want to bypass routing:

```js
store.appCache.set("errors", { email: ["Required"] }); // usually wrong
```

---

## **Q5. Which keys are UI-only by default?**

These keys are routed to `uiCache` by default:

```js
notifications
errors
old
```

They are intended for:

* toast notifications
* validation errors
* old form input
* flash-style UI state

They are not persisted or broadcast by the main app cache.

---

## **Q6. Can I add more UI-only keys?**

Yes.

Add keys to:

```js
store.uiKeys
```

Example:

```js
store.uiKeys.add("modalState");
store.uiKeys.add("wizardStep");

store.cache.set("modalState", { open: true });
store.cache.set("wizardStep", 2);
```

Those future reads and writes now route through `uiCache`.

> **Important**
> Add custom UI keys **before** the first write. Changing `uiKeys` does not migrate values that are already stored in `appCache`.

---

## **Q7. Does `store.cache.clear()` reset the default state?**

No.

`store.cache.clear()` clears both:

* `appCache`
* `uiCache`

It does not call `_ensureDefaults()` again.

After this:

```js
store.cache.clear();
```

these values may become `undefined`:

```js
store.cache.get("user");
store.cache.get("theme");
store.cache.get("errors");
store.cache.get("old");
store.cache.get("notifications");
```

Re-seed manually if needed:

```js
store.cache.set("user", null);
store.cache.set("theme", "light");
store.cache.set("notifications", []);
store.cache.set("errors", {});
store.cache.set("old", {});
```

---

# **3. Persistence and Snapshot Questions**

---

## **Q8. What state is persisted by default?**

By default:

| State           | Persisted?             | Notes                   |
| --------------- | ---------------------- | ----------------------- |
| `appCache`      | Yes                    | durable app state       |
| `uiCache`       | No                     | flash/UI state          |
| `models`        | Yes                    | model/document cache    |
| `vault`         | Yes, after unlock/save | encrypted snapshot path |
| remote snapshot | Optional               | enabled manually        |
| live sync       | Optional               | RawNode.Live-based      |

So ordinary durable keys like `user` and `theme` are app-cache state, while `errors`, `old`, and `notifications` are UI-only.

---

## **Q9. Why are `errors` and `old` missing from `store.cache.serialize()`?**

Because `store.cache.serialize()` intentionally serializes only the persistent app cache.

This is expected:

```js
store.setErrors({ email: ["Required"] });
store.setOldInput({ email: "ada@example.com" });

const snap = store.cache.serialize();

console.log(snap.entries.some(([key]) => key === "errors")); // false
console.log(snap.entries.some(([key]) => key === "old"));    // false
```

For debugging, use:

```js
const full = store.cache.serializeAll();
```

That returns both app and UI snapshots:

```js
{
  app: /* app snapshot */,
  ui:  /* ui snapshot */
}
```

---

## **Q10. Is there a `hydrateAll()` method?**

No.

There is:

```js
store.cache.serializeAll()
```

but there is no matching:

```js
store.cache.hydrateAll()
```

To restore both app and UI snapshots manually:

```js
const full = store.cache.serializeAll();

store.cache.clear();

store.appCache.hydrate(full.app);
store.uiCache.hydrate(full.ui);
```

---

## **Q11. Does `store.cache.hydrate(snapshot)` hydrate UI state?**

No.

`store.cache.hydrate(snapshot)` hydrates the persistent app cache only.

It does not hydrate:

* `uiCache`
* `models`
* `vault`

Use raw cache hydration if you intentionally want to restore other domains.

---

## **Q12. Does `store.models` appear in `store.cache.serialize()`?**

No.

`store.models` is a separate cache domain.

This does not include model-cache entries:

```js
store.cache.serialize();
```

If you need to inspect model cache state:

```js
store.models.serialize();
```

---

# **4. Flash, Auth, Theme, and Notification Questions**

---

## **Q13. What does `store.login(userData)` do?**

It writes:

```js
store.cache.set("user", userData);
```

If `userData.name` exists, it also adds a notification:

```js
Welcome back, ${userData.name}!
```

Example:

```js
store.login({ id: 1, name: "Ada" });

console.log(store.cache.get("user"));
// { id: 1, name: "Ada" }
```

---

## **Q14. What does `store.logout()` do?**

It sets:

```js
user = null
```

and adds this notification:

```js
You have been logged out.
```

Example:

```js
store.logout();

console.log(store.cache.get("user"));
// null
```

---

## **Q15. Does `store.toggleTheme()` support more than light and dark?**

No.

The logic is exactly binary:

```js
const next = current === "light" ? "dark" : "light";
```

That means:

```js
store.cache.set("theme", "solarized");
store.toggleTheme();

console.log(store.cache.get("theme"));
// "light"
```

If you need a multi-theme system, write your own theme setter:

```js
function setTheme(theme) {
  store.cache.set("theme", theme);
}
```

---

## **Q16. How long do notifications stay visible?**

`store.addNotification(message)` schedules removal after about **3000 ms**.

The timeout is fixed in the source.

There is no built-in option like:

```js
store.addNotification("Saved", { timeout: 10000 });
```

For custom timing, build a small notification layer on top of `store.cache`.

---

## **Q17. Does `clearFlash()` clear notifications too?**

No.

`clearFlash()` only resets:

```js
errors
old
```

It does not clear:

```js
notifications
```

If you want to clear notifications manually:

```js
store.cache.set("notifications", []);
```

---

## **Q18. Do `setErrors()` and `setOldInput()` merge values?**

No.

They replace the entire value.

This:

```js
store.setErrors({ email: ["Required"] });
store.setErrors({ name: ["Required"] });
```

leaves only:

```js
{ name: ["Required"] }
```

If you want merging, merge yourself first:

```js
const current = store.cache.get("errors", {});

store.setErrors({
  ...current,
  name: ["Required"],
});
```

---

# **5. Signal and Reactivity Questions**

---

## **Q19. What does `store.getAsSignals()` return?**

It returns a `Proxy`.

The proxy behaves like this:

* existing store methods/properties are returned normally
* methods are bound to the store instance
* unknown properties become `store.cache.select(prop)`

Example:

```js
const $store = store.getAsSignals();

$store.login({ id: 1, name: "Ada" });

console.log($store.user());
// { id: 1, name: "Ada" }

console.log($store.theme());
// "light" or current theme
```

---

## **Q20. Why is `$store.theme` a function?**

Because unknown `$store` properties return selectors.

Use:

```js
$store.theme()
```

not:

```js
$store.theme
```

Example:

```js
const $store = store.getAsSignals();

console.log(typeof $store.theme); // "function"
console.log($store.theme());      // current theme value
```

---

## **Q21. What happens if a state key has the same name as a store method?**

The real store method wins.

Example:

```js
store.cache.set("login", "some state value");

const $store = store.getAsSignals();

console.log(typeof $store.login);
// "function"
```

The state key still exists:

```js
console.log(store.cache.get("login"));
// "some state value"
```

But it is not exposed as `$store.login()` because `login` is already a real method.

---

## **Q22. Should I create a new `$store` proxy on every render?**

No.

Create it once per module, component, or view context:

```js
const $store = store.getAsSignals();

function render() {
  console.log($store.theme());
}
```

Avoid:

```js
function render() {
  const $store = store.getAsSignals();
  console.log($store.theme());
}
```

`getAsSignals()` creates a new proxy each time.

---

# **6. Param Resolver Questions**

---

## **Q23. What is `store.param()` for?**

`store.param()` registers a route-model-style resolver.

It lets you turn raw route params into loaded model objects.

Example:

```js
store.param("doc", async (slug) => {
  return { slug, title: `Document: ${slug}` };
}, {
  alias: ["slug"],
  where: /^[a-z0-9-]+$/i,
  key: (doc) => doc.slug,
});
```

Then:

```js
const doc = await store.resolveParam("slug", "getting-started");

console.log(doc.title);
// "Document: getting-started"
```

---

## **Q24. What is the difference between `name` and `alias` in `store.param()`?**

The `name` is the canonical model/resolver name.

The alias is one or more route field names.

Example:

```js
store.param("doc", loadDoc, {
  alias: ["slug"],
});
```

Here:

| Value  | Meaning                 |
| ------ | ----------------------- |
| `doc`  | canonical resolver name |
| `slug` | route param alias       |

So both can locate the same param entry:

```js
store.getParam("doc");
store.getParam("slug");
```

---

## **Q25. Does `store.param()` require the loader to be async?**

No.

The loader may be sync or async.

`resolveParam()` awaits the result either way:

```js
store.param("doc", (slug) => {
  return { slug };
});

const doc = await store.resolveParam("doc", "intro");
```

---

## **Q26. What does `where` do in param configuration?**

`where` validates the resolved param key before the loader runs.

It can be:

* a `RegExp`
* a function

Example with regex:

```js
store.param("doc", loadDoc, {
  where: /^[a-z0-9-]+$/i,
});
```

Example with function:

```js
store.param("user", loadUser, {
  where(id) {
    return Number.isInteger(Number(id));
  },
});
```

If validation fails, `resolveParam()` throws:

```text
Param 'name' failed constraint
```

---

## **Q27. What does `key` do in param configuration?**

`key` reverse-serializes a model object into a route-safe value.

Example:

```js
store.param("doc", loadDoc, {
  alias: ["slug"],
  key: (doc) => doc.slug,
});

const slug = store.serializeParam("slug", {
  slug: "intro",
  title: "Intro",
});

console.log(slug);
// "intro"
```

It is also used by `resolveParam()` when the raw value is already an object.

---

## **Q28. Why does `serializeParam()` return `undefined`?**

`undefined` means the store declined to serialize the value.

That can happen when:

* no param rule exists
* no object self-serialization method exists
* the registered param has no `key()` function
* `key()` returned `null` or `undefined`
* `key()` threw and the store caught the error

This is intentional. It lets routers or callers apply their own fallback logic.

---

## **Q29. What object self-serialization methods does `serializeParam()` support?**

When no store param rule exists, it checks object methods in this order:

```js
toRouteKey()
getRouteKey()
toParam(name)
```

Example:

```js
const doc = {
  slug: "intro",
  toRouteKey() {
    return this.slug;
  },
};

console.log(store.serializeParam("slug", doc));
// "intro"
```

---

## **Q30. Does `ttlMs` work for param caches?**

`Store.js` accepts `ttlMs` in param options and forwards it during cache writes as:

```js
{ ttlMs: entry.ttlMs }
```

However, the bundled `createCache().set()` surface visibly uses `ttl`, not `ttlMs`.

So the safest answer is:

* `ttlMs` is part of the `Store.js` param option shape
* custom caches may honor it
* built-in cache behavior should be verified in your runtime
* `store.models` still has its own default TTL baseline

If exact per-param TTL matters, use a custom cache that supports `{ ttlMs }`.

---

## **Q31. Does `paramMiddleware()` preserve the raw route param?**

No.

On success, it writes the resolved model to:

```js
req.models[paramName]
```

and also replaces:

```js
req.params[paramField]
```

with the resolved model.

If you need the raw param later, copy it before running the middleware:

```js
req.rawParams = { ...req.params };
```

---

# **7. Vault Questions**

---

## **Q32. What is `store.vault` for?**

`store.vault` is for encrypted-at-rest local state.

It is separate from:

* `store.cache`
* `store.models`
* remote snapshot sync
* live sync

Use it for small sensitive values that should avoid normal app persistence.

Example:

```js
await store.vault.unlock("correct horse battery staple");

store.vault.set("token", "abc123");
await store.vault.saveNow();
```

---

## **Q33. Is the vault secure against XSS?**

No.

The source code explicitly describes the vault as **at-rest protection**, not XSS protection.

While the vault is unlocked, decrypted values exist in memory.

That means any script already running in the page can potentially read them:

```js
store.vault.get("token");
```

Use the vault to reduce plaintext persistence exposure, not as a replacement for XSS prevention.

---

## **Q34. What does `vault.unlock(secret)` accept?**

It accepts either:

* a passphrase
* a `CryptoKey`

Passphrase unlock derives an AES-GCM key through WebCrypto.

Example:

```js
await store.vault.unlock("correct horse battery staple");
```

---

## **Q35. What happens if I call `vault.saveNow()` while locked?**

It returns `false`.

Example:

```js
store.vault.lock();

const ok = await store.vault.saveNow();

console.log(ok);
// false
```

Unlock first:

```js
await store.vault.unlock(secret);
await store.vault.saveNow();
```

---

## **Q36. What is the difference between `vault.lock()` and `vault.wipe()`?**

`lock()` removes the active crypto key and clears memory by default.

```js
store.vault.lock();
```

`wipe()` locks, clears memory, and clears persisted vault storage:

```js
await store.vault.wipe();
```

Use `lock()` for ordinary logout-like flows.

Use `wipe()` for “forget this device” or reset flows.

---

## **Q37. Should I use `lock({ clearMemory: false })`?**

Only when you intentionally want decrypted values to remain in memory.

This:

```js
store.vault.lock({ clearMemory: false });
```

removes the crypto key but keeps in-memory vault data.

For safer logout flows, prefer:

```js
store.vault.lock({ clearMemory: true });
```

---

## **Q38. Can I use `store.vault.get(key, fallback)` like `store.cache.get(key, fallback)`?**

Do not rely on that.

`store.cache.get(key, fallback)` implements fallback logic in the routed facade.

`store.vault.get(k, fb)` delegates directly to the raw vault cache.

Use manual fallback for deterministic behavior:

```js
const token = store.vault.get("token");
const safeToken = token === undefined ? null : token;
```

---

# **8. Remote Snapshot Questions**

---

## **Q39. What does `enableRemotePersistence()` sync?**

It syncs `store.appCache`.

It does not sync:

* `uiCache`
* `models`
* `vault`

That means these are excluded by design:

```js
errors
old
notifications
```

unless you bypass the store architecture and sync them yourself elsewhere.

---

## **Q40. What HTTP methods does remote persistence use?**

Remote pull uses:

```http
GET
```

Remote push uses:

```http
PUT
```

The default URL is:

```js
"/api/store/snapshot"
```

unless you override `pullUrl` and/or `pushUrl`.

---

## **Q41. Does remote persistence start automatically?**

No.

You must enable it:

```js
store.enableRemotePersistence();
```

After enabling, it may pull immediately unless you set:

```js
pullOnStart: false
```

Example:

```js
store.enableRemotePersistence({
  pullOnStart: false,
});
```

---

## **Q42. What does `pullRemoteSnapshot()` return?**

It returns a promise.

The promise resolves to:

| Result           | Meaning                                              |
| ---------------- | ---------------------------------------------------- |
| `true`           | pull succeeded                                       |
| `false`          | remote disabled, non-OK response, or already pulling |
| rejected promise | fetch/header-level error or other thrown failure     |

Safe usage:

```js
try {
  const ok = await store.pullRemoteSnapshot();

  if (!ok) {
    store.addNotification("Could not load server state.");
  }
} catch (error) {
  console.warn("Remote pull failed:", error);
}
```

---

## **Q43. What does `pushRemoteSnapshot()` return?**

It returns a promise.

The promise resolves to:

| Result           | Meaning                                              |
| ---------------- | ---------------------------------------------------- |
| `true`           | push succeeded                                       |
| `false`          | remote disabled, non-OK response, or already pushing |
| rejected promise | fetch/header-level error or other thrown failure     |

Safe usage:

```js
try {
  const ok = await store.pushRemoteSnapshot();

  if (!ok) {
    console.warn("Snapshot push did not complete.");
  }
} catch (error) {
  console.warn("Snapshot push failed:", error);
}
```

---

## **Q44. What is the difference between remote `merge` and `replace`?**

Remote pull supports two strategies.

| Strategy    | Behavior                                     |
| ----------- | -------------------------------------------- |
| `"merge"`   | fills only missing local keys                |
| `"replace"` | hydrates snapshot entries into the app cache |

Important: `"replace"` is not a destructive full mirror.

It does not clear unrelated local keys first.

---

## **Q45. Should I use `allow` or `deny` for remote snapshots?**

Prefer `allow`.

Example:

```js
store.enableRemotePersistence({
  allow: ["user", "theme"],
});
```

An allow-list prevents future unknown keys from syncing accidentally.

A deny-list only blocks keys you already know about.

---

# **9. Live Sync Questions**

---

## **Q46. What does `enableLiveSync()` sync?**

It attaches `store.appCache` to a RawNode.Live room.

It does not sync:

* `uiCache`
* `models`
* `vault`

Live sync is patch-based, not full-snapshot based.

---

## **Q47. Does live sync work without RawNode.Live?**

No.

If `globalThis.RawNode?.Live` is missing, the live-sync dependency logs a warning and returns a no-op handle:

```js
{ detach() {} }
```

So this is safe:

```js
const live = store.enableLiveSync({ room: "app" });

live.detach();
```

even if RawNode.Live is unavailable.

---

## **Q48. Should I pass `allow` or `allowKeys` to `enableLiveSync()`?**

Use `allowKeys`.

`store.enableLiveSync()` computes an internal `allow` field, but the supplied live-sync adapter reads:

```js
allowKeys
denyKeys
```

So the safer production call is:

```js
const live = store.enableLiveSync({
  room: "app",
  allowKeys: ["user", "theme"],
});
```

---

## **Q49. Does `enableLiveSync()` replace old live-sync sessions automatically?**

No.

Remote persistence is internally managed; live sync is not.

This can stack sessions:

```js
store.enableLiveSync({ room: "app" });
store.enableLiveSync({ room: "app" });
```

Manage the returned handle yourself:

```js
let live = null;

function enableLive() {
  live?.detach();

  live = store.enableLiveSync({
    room: "app",
    allowKeys: ["theme"],
  });
}

function disableLive() {
  live?.detach();
  live = null;
}
```

---

## **Q50. Is live sync reliable enough for authoritative state?**

Treat live sync as best-effort patch propagation.

It is useful for:

* preferences
* low-risk state
* realtime UI coordination

It is not a replacement for:

* server persistence
* authorization
* snapshot recovery
* conflict resolution
* audit trails

For stronger recovery, pair it with remote snapshot persistence.

---

# **10. Cache and Dependency Contract Questions**

---

## **Q51. Does `store.cache.has(key)` always exist?**

`Store.js` calls `.has()` on cache-like objects.

However, depending on the exact `createCache()` version in your runtime, the visible public facade may or may not expose `.has()`.

Safe defensive check:

```js
const hasTheme =
  typeof store.cache.has === "function"
    ? store.cache.has("theme")
    : store.cache.get("theme") !== undefined;
```

For custom param caches, provide a synchronous `.has()` method:

```js
const cache = {
  has: (key) => map.has(key),
  get: (key) => map.get(key),
  set: (key, value) => map.set(key, value),
};
```

---

## **Q52. Is `store.cache.set()` chainable?**

No.

The routed cache’s `set()` returns the value you passed.

```js
const out = store.cache.set("theme", "dark");

console.log(out);
// "dark"
```

Do not write:

```js
store.cache
  .set("theme", "dark")
  .set("user", { id: 1 });
```

Write:

```js
store.cache.set("theme", "dark");
store.cache.set("user", { id: 1 });
```

---

## **Q53. Is `store.vault.set()` chainable?**

Not in the same way.

`store.vault.set()` delegates to the raw vault cache.

Do not rely on it matching `store.cache.set()` return behavior.

Use it as a statement:

```js
store.vault.set("token", "abc123");
store.vault.set("refreshToken", "xyz789");
await store.vault.saveNow();
```

---

## **Q54. Which cache should I use for model data?**

Use `store.models` when the data is:

* reusable
* model-like
* route-bound
* useful across views
* acceptable for model-cache persistence and broadcast

Example:

```js
store.models.set("doc:intro", {
  slug: "intro",
  title: "Introduction",
});
```

For small, request-local, or test-only resolver caches, a custom `Map`-backed cache may be better.

---

# **11. SSR and Hydration Questions**

---

## **Q55. Is `Store.js` SSR-safe?**

Partially.

The file is singleton-based and browser-leaning because of persistence, timers, vault WebCrypto checks, and optional browser sync features.

The biggest SSR concern is not just API availability. It is shared state:

```js
export const store = new GlobalStore();
```

In a long-lived server process, that singleton can retain data across requests if you use it for request-specific state.

---

## **Q56. Can I use the store during hydration?**

Yes.

A typical hydration flow can merge server-provided state into the store:

```html
<script type="application/json" id="__RAWNODE_STATE__">
  {
    "ctx": {
      "theme": "dark",
      "user": { "id": 1, "name": "Ada" }
    }
  }
</script>

<script type="module">
  import { store } from "/resources/assets/js/reactive/core/Store.js";

  const el = document.getElementById("__RAWNODE_STATE__");
  const payload = JSON.parse(el.textContent || "{}");

  for (const [key, value] of Object.entries(payload.ctx || {})) {
    store.cache.set(key, value);
  }
</script>
```

For flash state, prefer helper methods:

```js
store.setErrors(payload.ctx?.errors || {});
store.setOldInput(payload.ctx?.old || {});
```

---

## **Q57. Why does the UI show defaults first and restored state later?**

Because the store is created immediately, while some restoration paths can be asynchronous.

You may see:

1. seeded defaults
2. local persistence restoration
3. server-provided hydration state
4. optional remote snapshot state

Design your app shell to tolerate staged state.

---

## **Q58. Should I store per-request SSR user data in the singleton store?**

Usually no.

Avoid this in a long-running server process:

```js
store.cache.set("user", req.user);
```

Prefer request-scoped render context:

```js
renderView("dashboard", {
  user: req.user,
});
```

Use the singleton store mainly on the client unless you have a deliberate isolation/reset strategy.

---

# **12. Security Questions**

---

## **Q59. Is `uiCache` secret?**

No.

`uiCache` is transient, not secret.

It avoids persistence and app-cache broadcast, but it is still readable by JavaScript running on the page.

Use it for flash/UI data, not secrets.

---

## **Q60. Where should I store tokens?**

Prefer server-only storage when possible.

If a token must exist client-side and must be persisted, use the vault with caution:

```js
await store.vault.unlock(secret);

store.vault.set("accessToken", token);
await store.vault.saveNow();
```

Do not put tokens in:

```js
store.cache
store.appCache
store.models
remote snapshot sync
live sync
```

unless you have a very specific audited reason.

---

## **Q61. Should I include full snapshots in logs?**

No.

Avoid logging:

```js
store.cache.serializeAll();
store.models.serialize();
store.vault.cache.serialize();
```

If you need debug output, redact aggressively:

```js
console.log({
  appKeys: store.appCache.info?.().keys,
  uiKeys: [...store.uiKeys],
  vaultUnlocked: store.vault.isUnlocked(),
});
```

Never log vault contents in production.

---

## **Q62. Can remote snapshots or live sync cause unsafe state changes?**

Yes, if configured too broadly or backed by untrusted infrastructure.

Remote snapshots hydrate app state from server JSON.

Live sync applies room patch events to app state.

Use narrow filters:

```js
store.enableRemotePersistence({
  allow: ["user", "theme"],
});
```

```js
store.enableLiveSync({
  room: "preferences",
  allowKeys: ["theme"],
});
```

And enforce authorization on the server / live-room layer.

---

# **13. Performance Questions**

---

## **Q63. Are store reads O(1)?**

Typical key reads are average-case constant-time:

```js
store.cache.get("theme");
```

The routed lookup is cheap.

The more important performance concern is writes.

---

## **Q64. Are store writes O(1)?**

Not purely.

The underlying reactive cache can rebuild structural state on mutation, so writes scale with the size of the destination cache domain.

In practice:

* reads are cheap
* writes are domain-sized
* snapshots are linear
* vault and remote operations are payload-sized

Keep high-churn UI state in `uiCache` when appropriate.

---

## **Q65. Why should high-churn UI state go into `uiCache`?**

Because it avoids:

* app-cache persistence work
* app-cache cross-tab broadcast
* remote snapshot inclusion
* larger durable app-cache write cost

Example:

```js
store.uiKeys.add("dragState");
store.uiKeys.add("modalState");
store.uiKeys.add("wizardStep");
```

---

## **Q66. Is `store.addNotification()` suitable for high-volume event streams?**

No.

It stores notifications in an array and copies/filters that array on append/removal.

That is good for small toast queues.

It is not a good fit for:

* chat logs
* audit streams
* analytics events
* high-frequency activity feeds

---

# **14. Practical Design Questions**

---

## **Q67. What is the best first setup for a normal app?**

A good baseline is:

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";

store.uiKeys.add("modalState");

const $store = store.getAsSignals();

export { store, $store };
```

Then use:

```js
store.cache.set("theme", "dark");
store.setErrors({});
store.login({ id: 1, name: "Ada" });
```

Add remote sync, live sync, and vault only when needed.

---

## **Q68. What is the best remote persistence preset?**

For most production apps:

```js
store.enableRemotePersistence({
  pullUrl: "/api/me/store",
  pushUrl: "/api/me/store",
  pullOnStart: true,
  pushOnChange: true,
  pushThrottleMs: 1200,
  allow: ["user", "theme"],
  credentials: "same-origin",
  headers() {
    return {
      "X-CSRF-TOKEN": window.csrfToken ?? "",
    };
  },
});
```

This keeps remote state narrow and durable.

---

## **Q69. What is the best live sync preset?**

For low-risk preferences:

```js
let live = null;

function enablePreferenceSync() {
  live?.detach();

  live = store.enableLiveSync({
    room: "preferences",
    allowKeys: ["theme"],
  });
}

function disablePreferenceSync() {
  live?.detach();
  live = null;
}
```

This avoids stacked sessions and keeps the sync surface small.

---

## **Q70. What is the best vault usage pattern?**

Unlock only when needed, save intentionally, and lock with memory clear.

```js
await store.vault.unlock(passphrase);

store.vault.set("token", token);
await store.vault.saveNow();

store.vault.lock({ clearMemory: true });
```

Do not store the passphrase in the store.

---

## **Q71. How should I organize state domains in a real app?**

Use this rule:

| Kind of state              | Store domain                         |
| -------------------------- | ------------------------------------ |
| durable app metadata       | `store.cache` / app cache            |
| flash and display-only UI  | `store.cache` with `uiKeys`          |
| route-loaded models        | `store.models` or custom param cache |
| sensitive persisted values | `store.vault`                        |
| server-backed preferences  | remote snapshot with `allow`         |
| realtime low-risk values   | live sync with `allowKeys`           |

The module works best when you keep those domains separate.

---

# **15. Edge Case Questions**

---

## **Q72. What happens if I register the same param alias twice?**

The latest alias registration wins.

Aliases are stored in a map:

```js
alias -> canonical param name
```

So if two param registrations claim the same alias, the later one overwrites the earlier mapping.

Use aliases deliberately.

---

## **Q73. What happens if a notification ID collides?**

Notification IDs are created with:

```js
Date.now()
```

If two notifications are created in the same millisecond, they can share an ID.

When the timeout removes one ID, it filters by ID, so both matching notes could be removed together.

This is unlikely for normal toast usage, but possible in high-frequency code.

---

## **Q74. Can I change `store.vault.key` after construction?**

You can mutate the property, but it does not rebuild the already-created persistence driver or throttled save function.

Treat `store.vault.key` as informational after construction.

---

## **Q75. Can I disable caching in `store.param()` with `cache: false`?**

No.

Falsy cache values fall back to `store.models`.

This:

```js
store.param("doc", loadDoc, {
  cache: false,
});
```

still selects the model cache because of the normalization logic.

To avoid built-in caching, pass a custom no-op cache:

```js
const noCache = {
  has() {
    return false;
  },
  get() {
    return undefined;
  },
  set() {},
};

store.param("doc", loadDoc, {
  cache: noCache,
});
```

---

## **Q76. Does remote sync include the vault?**

No.

Remote sync targets:

```js
store.appCache
```

The vault is separate and is not included.

That is intentional.

---

## **Q77. Does live sync include the vault?**

No.

Live sync also targets:

```js
store.appCache
```

Vault data should not be propagated through RawNode.Live by this module.

---

## **Q78. Does `store.cache.subscribe("*", fn)` observe both app and UI state?**

Yes.

The routed cache subscribes to both:

* `appCache`
* `uiCache`

and returns one cleanup function.

Example:

```js
const stop = store.cache.subscribe("*", (event) => {
  console.log(event.type, event.key);
});

store.toggleTheme();
store.setErrors({ email: ["Required"] });

stop();
```

---

## **Q79. Does `store.cache.subscribe("*", fn)` observe `store.models` too?**

No.

`store.models` is separate.

Subscribe to it directly:

```js
const stopModels = store.models.subscribe("*", (event) => {
  console.log("model cache event:", event);
});
```

---

## **Q80. Can I safely use `store.cache.app` and `store.cache.ui`?**

They are intentionally exposed for power users and devtools.

But they bypass the routed policy.

Use them for:

* debugging
* migration
* manual restore
* advanced tooling

Prefer `store.cache` for ordinary app code.

---

# **16. Summary**

The most important FAQ answers are:

* `store` is a singleton.
* `store.cache` is a routed facade.
* `notifications`, `errors`, and `old` are UI-only by default.
* normal snapshots include app state only.
* `serializeAll()` is debug-oriented and has no one-call `hydrateAll()` pair.
* `store.models` is separate from the routed cache.
* the vault protects at rest, not against XSS.
* remote sync targets app state only.
* live sync targets app state only and should use `allowKeys`.
* param resolvers centralize validation, loading, caching, and reverse serialization.
* SSR needs singleton-state discipline.
* the safest architecture is to keep each state domain narrow and intentional.

The next and final chapter is the reference appendix: glossary, event names, lifecycle hooks, state snapshots, default values, option tables, and compact lookup material.

---

Reply: **“Begin Chapter 14”** to continue.
