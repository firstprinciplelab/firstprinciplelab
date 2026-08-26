# **RawNode Reactive — Store.js Documentation**

## **CHAPTER 12 — Compatibility**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`Store.js` is designed for modern RawNode Reactive applications, especially browser-first apps that need persistent state, reactive cache reads, flash-state separation, optional remote persistence, optional live sync, and encrypted-at-rest local storage.

Compatibility depends on which part of the module you use.

The basic store features are lightweight and broadly compatible with modern JavaScript runtimes. Advanced features require browser APIs such as `IndexedDB`, `BroadcastChannel`, `fetch`, `crypto.subtle`, `TextEncoder`, `CryptoKey`, and `RawNode.Live`.

This chapter explains compatibility by feature area, so you can decide what is safe in:

* modern browsers
* older browsers
* SSR / server-like environments
* RawNode View / hydration flows
* WordPress / RawPress-style pages
* multi-tab and cross-device setups

---

# **2. Compatibility Summary**

## **2.1 Fast compatibility table**

| Feature                      | Browser Runtime                  | SSR / Node Runtime                   | Required APIs                                        | Notes                                       |
| ---------------------------- | -------------------------------- | ------------------------------------ | ---------------------------------------------------- | ------------------------------------------- |
| import `store`               | ✅ modern ESM                     | ⚠️ depends on dependencies           | ES modules                                           | singleton is created immediately            |
| `store.cache.get/set/select` | ✅                                | ⚠️ dependency-dependent              | `Map`, `Set`, `Proxy` indirectly                     | basic cache operations are browser-friendly |
| flash helpers                | ✅                                | ⚠️ timers required for notifications | `setTimeout` for notification removal                | `errors` / `old` are UI-only                |
| `getAsSignals()`             | ✅                                | ✅ if `Proxy` exists                  | `Proxy`                                              | returns selectors through cache             |
| `store.models`               | ✅                                | ⚠️ persistence may fall back         | cache dependency APIs                                | persisted + broadcast when available        |
| local persistence            | ✅ when persistence APIs exist    | ⚠️ may fall back or no-op            | dependency-specific persistence support              | usually IndexedDB-backed                    |
| cross-tab broadcast          | ✅ when available                 | ❌ normally unavailable               | `BroadcastChannel` or dependency fallback            | only for broadcast-enabled caches           |
| vault passphrase unlock      | ✅ modern secure browser contexts | ❌ generally not SSR-safe             | `window`, `document`, `crypto.subtle`, `TextEncoder` | throws without WebCrypto                    |
| vault `CryptoKey` unlock     | ✅ when `CryptoKey` exists        | ⚠️ only if WebCrypto globals exist   | `CryptoKey`, WebCrypto                               | still browser-leaning                       |
| remote snapshot sync         | ✅                                | ⚠️ if `fetch` exists                 | `fetch`, JSON                                        | network endpoint required                   |
| live sync                    | ✅ only with RawNode.Live         | ❌ unless RawNode.Live exists         | `globalThis.RawNode.Live`                            | returns no-op handle if unavailable         |
| param APIs                   | ✅                                | ✅ mostly                             | `Map`, `Promise`                                     | loader decides environment needs            |
| param middleware             | ✅ / server adapter               | ✅                                    | Express-like `req`, `res`, `next`                    | not tied to DOM                             |

---

# **3. Baseline JavaScript Requirements**

`Store.js` is written as a modern JavaScript module.

## **3.1 Required language features**

| Feature             | Used by                                               | Required?                       |
| ------------------- | ----------------------------------------------------- | ------------------------------- |
| ES modules          | imports / export                                      | Yes                             |
| classes             | `EncryptedVault`, `RemoteSnapshotSync`, `GlobalStore` | Yes                             |
| `async` / `await`   | vault, params, remote sync                            | Yes                             |
| `Promise`           | async flows, timers                                   | Yes                             |
| `Map`               | param registry                                        | Yes                             |
| `Set`               | UI key routing, filters                               | Yes                             |
| `Proxy`             | `getAsSignals()`                                      | Required only for signal bridge |
| optional chaining   | unsubscribe cleanup                                   | Yes in source                   |
| nullish coalescing  | default option handling                               | Yes in source                   |
| spread syntax       | arrays, objects, headers                              | Yes                             |
| `Number.isFinite()` | integer clamping                                      | Yes                             |

## **3.2 Practical baseline**

A practical baseline is:

```text
Modern evergreen browser with native ES modules.
```

That includes current versions of:

* Chromium-based browsers
* Firefox
* Safari
* modern Edge

The module is not designed for legacy browsers without transpilation.

---

# **4. Import and Module Compatibility**

## **4.1 Module format**

The provided source is ESM:

```js
import { createCache } from '../libs/create-cache.js';
import { idbPersistence } from '../libs/persistenceidb.js';
import { attachLiveSyncedCache } from '../libs/live-sync-cache.js';

export const store = new GlobalStore();
```

That means you should import it with ESM syntax:

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";
```

---

## **4.2 Browser usage**

Use a module script:

```html
<script type="module">
  import { store } from "/resources/assets/js/reactive/core/Store.js";

  store.toggleTheme();
  console.log(store.cache.get("theme"));
</script>
```

---

## **4.3 Bundler usage**

The module should work in ESM-aware bundlers, assuming the dependency paths resolve correctly.

Example:

```js
import { store } from "./resources/assets/js/reactive/core/Store.js";

store.login({ id: 1, name: "Ada" });
```

---

## **4.4 Common import gotcha**

Because `store` is a singleton, importing it from multiple files returns the same instance:

```js
import { store as a } from "./Store.js";
import { store as b } from "./Store.js";

console.log(a === b); // true
```

This is usually what you want in the browser.

It is more sensitive in SSR, where shared module instances can accidentally share state across requests.

---

# **5. Browser API Compatibility**

## **5.1 Required and optional browser APIs**

| API                   | Used by                             | Required for basic store?        | Behavior if missing                                          |
| --------------------- | ----------------------------------- | -------------------------------- | ------------------------------------------------------------ |
| `window` / `document` | vault WebCrypto check               | No                               | vault passphrase unlock fails                                |
| `setTimeout`          | notifications, throttle             | Yes for timers                   | notification auto-remove / throttling unavailable if missing |
| `setInterval`         | remote periodic push                | Only if `pushIntervalMs > 0`     | interval push unavailable                                    |
| `clearInterval`       | remote stop                         | Only if interval push used       | cleanup unavailable                                          |
| `fetch`               | remote snapshot sync                | Only for remote sync             | manual/automatic pull/push fails                             |
| `TextEncoder`         | passphrase key derivation           | Only for vault passphrase unlock | unlock can fail                                              |
| `crypto.subtle`       | passphrase key derivation           | Only for vault passphrase unlock | unlock throws                                                |
| `CryptoKey`           | direct key unlock check             | Only for direct key path         | passphrase path may still work                               |
| `IndexedDB`           | persistence dependency              | Dependency-level                 | may fall back to memory depending on driver                  |
| `BroadcastChannel`    | persistence / cache sync dependency | No                               | cross-tab broadcast may degrade                              |
| `RawNode.Live`        | live sync                           | Only for live sync               | no-op handle returned                                        |

---

## **5.2 Feature-to-API map**

```text
Basic cache state
  -> createCache dependency
  -> Map/Set/signals/persistence behavior from dependency

Flash helpers
  -> setTimeout for notification removal

Param system
  -> Map + async loader support

Remote sync
  -> fetch + JSON endpoints

Vault
  -> browser + WebCrypto + TextEncoder + IndexedDB persistence driver

Live sync
  -> globalThis.RawNode.Live room API
```

---

# **6. Persistence Compatibility**

`Store.js` creates several cache domains with persistence settings:

| Domain        | Persistence setting in `Store.js`                         |
| ------------- | --------------------------------------------------------- |
| `appCache`    | `persist: true`, `persistKey: "app_state"`                |
| `uiCache`     | `persist: false`                                          |
| `models`      | `persist: true`, `persistKey: "app_models"`               |
| `vault.cache` | `persist: false`; vault persistence is handled separately |
| `vault._p`    | `idbPersistence(...)` encrypted snapshot driver           |

---

## **6.1 App and model persistence**

`appCache` and `models` rely on `createCache()` persistence behavior.

That means compatibility depends on the actual `create-cache.js` implementation and its persistence driver support.

### **Expected browser behavior**

In a compatible browser:

* `appCache` can persist durable app state
* `models` can persist model cache data
* UI-only state does not persist

### **Limited environment behavior**

In a limited environment:

* persistence may be unavailable
* persistence may fall back to memory
* startup may still work, but reload continuity may not

> **Note**
> The store itself does not block or throw merely because ordinary persistence is unavailable. The dependency layer decides how to degrade.

---

## **6.2 Vault persistence**

The vault uses `idbPersistence()` directly and stores a single encrypted snapshot under the record key:

```js
"snapshot"
```

Vault persistence expects browser persistence capabilities and WebCrypto when encrypted payloads are enabled.

### **Vault compatibility requirements**

| Requirement                | Why it matters                                                     |
| -------------------------- | ------------------------------------------------------------------ |
| `window` and `document`    | `hasSubtleCrypto()` only returns true in browser-like environments |
| `window.crypto.subtle`     | PBKDF2 + AES-GCM key derivation                                    |
| `TextEncoder`              | passphrase encoding                                                |
| `CryptoKey`                | direct key unlock path                                             |
| persistence driver support | encrypted snapshot storage                                         |

---

## **6.3 Persistence is asynchronous**

Local persistence restoration may complete after the `store` singleton has already been created.

That means startup code should not assume persisted state is fully restored synchronously.

```js
console.log(store.cache.get("theme"));
// may show the seeded default before restored state appears,
// depending on createCache() persistence timing
```

### **Best practice**

Design startup UI to tolerate:

* default values first
* restored values later
* remote snapshot values later still

---

# **7. Cross-Tab Compatibility**

`Store.js` enables broadcast on:

* `appCache`
* `models`

It disables broadcast on:

* `uiCache`
* `vault.cache`

---

## **7.1 Intended behavior**

| Domain         | Cross-tab behavior                   |
| -------------- | ------------------------------------ |
| app state      | broadcast-enabled through dependency |
| UI/flash state | not broadcast                        |
| model cache    | broadcast-enabled                    |
| vault memory   | not broadcast by `createCache()`     |
| remote sync    | network-based, not tab-based         |
| live sync      | RawNode.Live-based                   |

---

## **7.2 Browser requirement**

Cross-tab cache broadcast commonly depends on:

```js
BroadcastChannel
```

or a dependency-level fallback.

If `BroadcastChannel` is unavailable, app state may still work locally, but cross-tab propagation may not.

---

## **7.3 Good cross-tab candidates**

These are good in `appCache`:

```js
store.cache.set("theme", "dark");
store.cache.set("user", { id: 1, name: "Ada" });
```

These are intentionally not cross-tab by default:

```js
store.setErrors({ email: ["Required"] });
store.addNotification("Saved.");
```

---

# **8. Remote Snapshot Compatibility**

Remote snapshot sync is enabled manually:

```js
store.enableRemotePersistence({
  pullUrl: "/api/store/snapshot",
  pushUrl: "/api/store/snapshot",
});
```

---

## **8.1 Required APIs**

Remote sync requires:

* `fetch`
* JSON-compatible snapshot payloads
* a server that accepts `GET` and `PUT`
* a compatible snapshot shape

---

## **8.2 Request shape**

### **Pull**

```http
GET /api/store/snapshot
Accept: application/json
```

### **Push**

```http
PUT /api/store/snapshot
Content-Type: application/json
Accept: application/json
```

The pushed body is:

```js
JSON.stringify(store.appCache.serialize())
```

after filtering.

---

## **8.3 Server response compatibility**

The server should return a snapshot object compatible with the cache’s `hydrate()` shape:

```js
{
  v: 1,
  entries: [
    ["theme", "dark", {}],
    ["user", { "id": 1, "name": "Ada" }, {}]
  ]
}
```

The exact `v` value and metadata shape are determined by the cache dependency’s snapshot contract.

---

## **8.4 Environment behavior**

| Environment                   | Remote sync behavior                                     |
| ----------------------------- | -------------------------------------------------------- |
| modern browser with `fetch`   | supported                                                |
| Node 18+ with `fetch`         | possible, but singleton SSR concerns apply               |
| older browser without `fetch` | unsupported unless polyfilled                            |
| offline browser               | fetch rejects or returns false depending on failure mode |
| authenticated app             | use `headers` and `credentials` options                  |

---

## **8.5 Compatibility gotcha: credentials**

The default is:

```js
credentials: "same-origin"
```

That is good for same-origin apps.

For cross-origin APIs, configure explicitly and ensure the server supports the required CORS and credential policy:

```js
store.enableRemotePersistence({
  pullUrl: "https://api.example.com/store",
  pushUrl: "https://api.example.com/store",
  credentials: "include",
});
```

> **Warning**
> Cross-origin credentialed requests require correct server-side CORS headers. `Store.js` does not handle that for you.

---

# **9. Live Sync Compatibility**

Live sync is enabled manually:

```js
const live = store.enableLiveSync({
  room: "app",
  allowKeys: ["user", "theme"],
});
```

---

## **9.1 Required runtime contract**

The live-sync dependency expects:

```js
globalThis.RawNode?.Live
```

with a room API like:

```js
const room = RawNode.Live.room(roomName);

room.on(eventName, handler);
room.emit(eventName, payload);
room.off(channelOrHandler);
```

If this is unavailable, live sync logs a warning and returns:

```js
{ detach() {} }
```

That makes calling `.detach()` safe even when the runtime does not support live sync.

---

## **9.2 Supported environments**

| Environment                                | Live sync support                                        |
| ------------------------------------------ | -------------------------------------------------------- |
| RawNode.Live-enabled browser app           | supported                                                |
| ordinary browser without RawNode.Live      | disabled with warning                                    |
| SSR / Node                                 | unsupported unless RawNode.Live-compatible global exists |
| WordPress / RawPress page with Live loaded | supported after Live runtime is present                  |

---

## **9.3 Option compatibility warning**

`store.enableLiveSync()` computes an internal `allow` field, but the supplied live-sync adapter expects:

* `allowKeys`
* `denyKeys`

So the most compatible production usage is:

```js
store.enableLiveSync({
  room: "app",
  allowKeys: ["user", "theme"],
});
```

not just:

```js
store.enableLiveSync({
  allow: ["user", "theme"],
});
```

> **⚠️ Needs verification**
> Verify the exact option names in the deployed `live-sync-cache.js` version before relying on key filtering for safety.

---

# **10. Vault Compatibility**

The vault is the most environment-sensitive feature in `Store.js`.

It exists immediately:

```js
store.vault
```

but it only becomes useful after unlocking:

```js
await store.vault.unlock(secret);
```

---

## **10.1 Passphrase unlock requirements**

Passphrase unlock requires:

| API                    | Purpose                       |
| ---------------------- | ----------------------------- |
| `window`               | browser environment detection |
| `document`             | browser environment detection |
| `window.crypto.subtle` | PBKDF2 and AES-GCM operations |
| `TextEncoder`          | passphrase and salt encoding  |
| `Promise`              | async crypto operations       |

If these are missing, `unlock(secret)` throws:

```text
WebCrypto (crypto.subtle) not available in this environment.
```

---

## **10.2 Direct `CryptoKey` unlock requirements**

The direct key path checks:

```js
typeof CryptoKey !== "undefined" && secret instanceof CryptoKey
```

So it requires a runtime where `CryptoKey` exists globally.

Example:

```js
await store.vault.unlock(existingCryptoKey);
```

If the secret is not recognized as a `CryptoKey`, the module treats it as a passphrase and tries to derive a key.

---

## **10.3 Secure context note**

In browsers, WebCrypto availability can depend on secure context rules.

Use the vault in:

* HTTPS pages
* localhost development
* browser environments where `crypto.subtle` is available

Avoid assuming vault support on:

* plain HTTP production pages
* unusual embedded browsers
* restricted WebViews
* server-side execution

---

## **10.4 Vault fallback behavior**

The vault does not expose a built-in “unencrypted fallback mode.”

If unlock cannot establish a key, encrypted persistence cannot proceed.

You may still interact with `store.vault.cache` as a raw cache if you bypass the vault lifecycle, but that is not the intended public security model.

> **Best practice**
> Feature-detect vault support and show a clear UI state instead of silently storing sensitive values somewhere else.

```js
async function tryUnlockVault(secret) {
  try {
    await store.vault.unlock(secret);
    return true;
  } catch (error) {
    console.warn("Vault unavailable:", error);
    return false;
  }
}
```

---

# **11. Param API Compatibility**

The param system is one of the most portable parts of the module.

It primarily relies on:

* `Map`
* functions
* `async` / `await`
* your loader implementation

---

## **11.1 Browser use**

```js
store.param("doc", async (slug) => {
  const res = await fetch(`/api/docs/${encodeURIComponent(slug)}`);
  return res.json();
}, {
  alias: ["slug"],
  where: /^[a-z0-9-]+$/i,
  key: (doc) => doc.slug,
});
```

This requires `fetch` because the loader uses it.

The param system itself does not require `fetch`.

---

## **11.2 Server-like use**

```js
store.param("doc", async (slug, ctx) => {
  return ctx.repository.findBySlug(slug);
}, {
  alias: ["slug"],
  where: /^[a-z0-9-]+$/i,
});
```

This can work in a server-like environment if you are careful with singleton state and request isolation.

---

## **11.3 Middleware compatibility**

`paramMiddleware()` expects an Express-ish shape:

```js
(req, res, next) => {}
```

It is compatible with adapters that provide:

* `req.params`
* optional `res`
* `next(error?)`

It is not tied to the DOM.

---

## **11.4 Cache compatibility for params**

Param caching expects a cache-like object with:

```js
{
  has(key) {},
  get(key) {},
  set(key, value, opts) {}
}
```

The built-in default is `store.models`.

For maximum portability, especially in SSR tests, a small custom cache can be useful:

```js
const map = new Map();

const cache = {
  has: (key) => map.has(key),
  get: (key) => map.get(key),
  set: (key, value) => map.set(key, value),
};
```

---

# **12. SSR and Server-Side Compatibility**

`Store.js` can be imported in server-like environments only if its dependencies are import-safe there.

However, using it as a singleton in SSR requires care.

---

## **12.1 The singleton concern**

This module exports:

```js
export const store = new GlobalStore();
```

That means every import shares one instance.

In a browser, that is usually correct.

In a long-running server process, that can be dangerous if you store per-request data:

```js
// Risky in SSR:
store.cache.set("user", req.user);
```

A later request may observe state from an earlier request unless you isolate or reset state.

---

## **12.2 Safer SSR patterns**

### **Pattern A — Client-only store**

Use `Store.js` only after hydration in the browser.

```html
<script type="module">
  import { store } from "/resources/assets/js/reactive/core/Store.js";
  // client-only state setup
</script>
```

### **Pattern B — Request data through render context**

Pass request data through the SSR render context instead of the singleton store.

```js
renderView("dashboard", {
  user: req.user,
  theme: req.theme,
});
```

### **Pattern C — Clear and re-seed carefully**

If you must use the singleton in SSR tests or controlled environments:

```js
store.cache.clear();

store.cache.set("user", null);
store.cache.set("theme", "light");
store.cache.set("notifications", []);
store.cache.set("errors", {});
store.cache.set("old", {});
```

This still does not create true request isolation. It only resets shared state.

---

## **12.3 SSR and vault**

Vault passphrase unlock is not SSR-safe as written because `hasSubtleCrypto()` requires:

```js
typeof window !== "undefined" && typeof document !== "undefined"
```

So in SSR:

```js
await store.vault.unlock("secret");
```

will normally reject unless you are in a browser-like environment with those globals.

---

## **12.4 SSR and remote sync**

Remote sync can technically work in server environments that provide `fetch`, but singleton state makes it risky.

Avoid starting long-lived remote sync from SSR module imports.

---

## **12.5 SSR and live sync**

Live sync requires `globalThis.RawNode.Live`.

It is not automatically SSR-compatible.

---

# **13. Hydration and Isomorphic RawNode Compatibility**

`Store.js` integrates naturally with RawNode’s hydration model because it provides a single state object that templates, components, and controllers can read after boot.

But it does not itself hydrate DOM.

Hydration is handled by other modules such as the view engine, directive compiler, component layer, or Live DOM adapter.

---

## **13.1 Store hydration vs DOM hydration**

These are separate concerns:

| Concern                           | Owner                                          |
| --------------------------------- | ---------------------------------------------- |
| cache snapshot hydration          | `store.cache.hydrate(snapshot)`                |
| encrypted vault hydration         | `store.vault.unlock(secret)`                   |
| server snapshot pull              | `store.pullRemoteSnapshot()`                   |
| DOM hydration / directive binding | RawNode view / component / DOM adapter modules |

---

## **13.2 Server-provided state**

A typical hydration flow can set store values from a server payload:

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
  const ctx = payload.ctx || {};

  for (const [key, value] of Object.entries(ctx)) {
    store.cache.set(key, value);
  }
</script>
```

---

## **13.3 Flash state during hydration**

If the server provides validation errors or old input, set them through the flash helpers:

```js
store.setErrors(payload.ctx?.errors || {});
store.setOldInput(payload.ctx?.old || {});
```

Do not expect flash state to be part of the normal app snapshot.

---

## **13.4 Hydration timing**

Because store persistence and remote pulls can be asynchronous, hydration-sensitive UI should tolerate staged state:

```text
SSR HTML
  -> client module import
  -> store defaults
  -> local persistence restore
  -> optional server payload merge
  -> optional remote snapshot pull
  -> reactive UI updates
```

---

# **14. WordPress / RawPress Compatibility**

RawNode Reactive can run in WordPress / RawPress-style environments where server-rendered pages are enhanced by client-side modules.

`Store.js` is compatible with that style, but the environment must serve ESM correctly and expose any optional runtimes you depend on.

---

## **14.1 ESM serving requirements**

The server must serve JavaScript modules with the correct MIME type.

Use:

```html
<script type="module">
  import { store } from "/resources/assets/js/reactive/core/Store.js";
</script>
```

Avoid loading `Store.js` as a non-module script unless your build pipeline produces a compatible bundle.

---

## **14.2 Admin / auth page caution**

For WordPress-like pages, be cautious about enabling SPA, remote sync, or live sync globally across admin/login pages.

`Store.js` itself does not intercept links or forms, but it may persist state if imported and used on those pages.

### **Best practice**

Initialize the store only where needed:

```js
if (document.body.matches(".rawnode-app")) {
  const { store } = await import("/resources/assets/js/reactive/core/Store.js");
  store.toggleTheme();
}
```

---

## **14.3 Server-generated flash state**

WordPress / RawPress-style server responses often include validation errors or old input.

Map them into UI-only store state:

```js
store.setErrors(window.__RAW_FLASH__?.errors || {});
store.setOldInput(window.__RAW_FLASH__?.old || {});
```

This keeps them out of durable app persistence.

---

## **14.4 Remote persistence endpoints**

Remote persistence expects endpoints that return and accept cache snapshots.

In WordPress-like environments, make sure your REST endpoint:

* authenticates the user
* checks nonce / CSRF where appropriate
* returns JSON
* accepts `PUT`
* restricts allowed keys server-side

Example client config:

```js
store.enableRemotePersistence({
  pullUrl: "/wp-json/rawnode/v1/store",
  pushUrl: "/wp-json/rawnode/v1/store",
  allow: ["theme"],
  credentials: "same-origin",
  headers() {
    return {
      "X-WP-Nonce": window.wpApiSettings?.nonce || "",
    };
  },
});
```

---

# **15. RawNode View Engine Compatibility**

`Store.js` is especially useful with RawNode’s Blade-like view layer because it exposes:

```js
store.getAsSignals()
```

for signal-style access and helper methods for flash state.

---

## **15.1 Passing the store to views**

A typical view context can expose:

```js
const $store = store.getAsSignals();
```

Then template/controller code can use:

```js
$store.theme()
$store.user()
$store.errors()
$store.login(...)
```

---

## **15.2 Flash helper compatibility**

RawNode-style view helpers often need:

* old input
* validation errors
* current user
* theme

These map naturally:

| View concern      | Store key / API             |
| ----------------- | --------------------------- |
| current user      | `store.cache.get("user")`   |
| theme             | `store.cache.get("theme")`  |
| validation errors | `store.cache.get("errors")` |
| old input         | `store.cache.get("old")`    |
| flash clear       | `store.clearFlash()`        |
| notification      | `store.addNotification()`   |

---

## **15.3 Compatibility with `old()` / error helpers**

If your engine reads from the store, these helpers are straightforward:

```js
function old(key, fallback = "") {
  const oldInput = store.cache.get("old", {});
  return key.split(".").reduce((obj, part) => obj?.[part], oldInput) ?? fallback;
}

function error(key) {
  const errors = store.cache.get("errors", {});
  const value = errors[key];
  return Array.isArray(value) ? value[0] : value;
}
```

---

# **16. Compatibility with Model.js and Route-Model Patterns**

The provided project also includes a `Model.js` module that references the exported store.

`Store.js` is compatible with that style because it exposes:

* `store.models`
* `store.param()`
* `store.serializeParam()`
* `store.resolveParam()`

---

## **16.1 Route key compatibility**

`serializeParam()` supports model-style object hooks even when no store param is registered:

```js
const model = {
  toRouteKey() {
    return "getting-started";
  },
};

store.serializeParam("slug", model);
// "getting-started"
```

It also checks:

* `toRouteKey()`
* `getRouteKey()`
* `toParam(name)`

This makes it compatible with model objects that know how to serialize themselves.

---

## **16.2 Registered param compatibility**

For tighter integration, register the model type:

```js
store.param("doc", async (slug) => {
  return Doc.findBySlug(slug);
}, {
  alias: ["slug"],
  key: (doc) => doc.slug,
  cache: "models",
});
```

---

# **17. Degradation Behavior**

Not every feature fails the same way.

## **17.1 Degradation matrix**

| Missing capability             | What happens                                                  |
| ------------------------------ | ------------------------------------------------------------- |
| `RawNode.Live` missing         | live sync logs a warning and returns a no-op detach handle    |
| remote endpoint returns non-OK | pull/push resolves `false`                                    |
| remote sync disabled           | manual pull/push resolves `false`                             |
| vault locked                   | `saveNow()` resolves `false`                                  |
| vault secret missing           | `unlock()` throws                                             |
| WebCrypto missing              | passphrase unlock throws                                      |
| bad param name                 | `resolveParam()` throws                                       |
| missing param resolver         | `resolveParam()` throws                                       |
| failed param constraint        | `resolveParam()` throws                                       |
| cache `.has()` missing         | `.has()`-dependent paths may fail or skip intended cache hits |

---

## **17.2 Best compatibility posture**

Write app code that treats advanced features as optional:

```js
async function safePullRemote() {
  try {
    return await store.pullRemoteSnapshot();
  } catch {
    return false;
  }
}

async function safeUnlockVault(secret) {
  try {
    await store.vault.unlock(secret);
    return true;
  } catch {
    return false;
  }
}

function safeEnableLiveSync() {
  return store.enableLiveSync({
    room: "app",
    allowKeys: ["theme"],
  });
}
```

---

# **18. Testing Compatibility**

## **18.1 Test basic store availability**

```js
console.assert(store.cache.get("theme") !== undefined);
console.assert(typeof store.toggleTheme === "function");
console.assert(typeof store.getAsSignals === "function");
```

---

## **18.2 Test UI routing**

```js
console.assert(store.cache.isUiKey("errors") === true);
console.assert(store.cache.isUiKey("theme") === false);
```

---

## **18.3 Test vault support**

```js
async function canUseVault() {
  try {
    await store.vault.unlock("test-passphrase");
    store.vault.lock({ clearMemory: true });
    return true;
  } catch {
    return false;
  }
}
```

---

## **18.4 Test remote support**

```js
store.enableRemotePersistence({
  pullOnStart: false,
  pushOnChange: false,
});

const ok = await store.pullRemoteSnapshot();
console.log("remote compatible:", ok);
```

---

## **18.5 Test live sync support**

```js
const live = store.enableLiveSync({
  room: "compat-test",
  allowKeys: ["theme"],
});

console.log("detach function exists:", typeof live.detach === "function");

live.detach();
```

---

## **18.6 Test param compatibility with a custom cache**

```js
const map = new Map();

store.param("compatDoc", async (slug) => ({ slug }), {
  alias: ["compatSlug"],
  cache: {
    has: (key) => map.has(key),
    get: (key) => map.get(key),
    set: (key, value) => map.set(key, value),
  },
});

const doc = await store.resolveParam("compatSlug", "intro");

console.assert(doc.slug === "intro");
```

---

# **19. Recommended Compatibility Presets**

## **19.1 Browser SPA preset**

```js
store.uiKeys.add("modalState");

store.enableRemotePersistence({
  pullUrl: "/api/me/store",
  pushUrl: "/api/me/store",
  allow: ["user", "theme"],
  credentials: "same-origin",
});
```

Good for browser-first apps with durable preferences and server-backed state.

---

## **19.2 Hydrated RawNode View preset**

```js
const $store = store.getAsSignals();

store.setErrors(window.__RAW_FLASH__?.errors || {});
store.setOldInput(window.__RAW_FLASH__?.old || {});

export { $store };
```

Good for SSR → hydration flows where the server already rendered the page.

---

## **19.3 WordPress / RawPress REST preset**

```js
store.enableRemotePersistence({
  pullUrl: "/wp-json/rawnode/v1/store",
  pushUrl: "/wp-json/rawnode/v1/store",
  allow: ["theme"],
  credentials: "same-origin",
  headers() {
    return {
      "X-WP-Nonce": window.wpApiSettings?.nonce || "",
    };
  },
});
```

Good for narrow preference sync in a WordPress-like environment.

---

## **19.4 Vault-capable browser preset**

```js
async function unlockIfSupported(passphrase) {
  if (!globalThis.crypto?.subtle) {
    store.addNotification("Secure vault is not available in this browser.");
    return false;
  }

  await store.vault.unlock(passphrase);
  return true;
}
```

Good for graceful vault detection.

---

## **19.5 Live sync preset**

```js
let live = null;

function enableLivePreferences() {
  live?.detach();

  live = store.enableLiveSync({
    room: "preferences",
    allowKeys: ["theme"],
  });
}

function disableLivePreferences() {
  live?.detach();
  live = null;
}
```

Good for optional RawNode.Live environments.

---

# **20. Compatibility Checklist**

Use this checklist before shipping `Store.js` in a new environment.

## **20.1 Basic runtime**

* Does the environment support ES modules?
* Does it support `Map`, `Set`, `Proxy`, `Promise`, and `async` / `await`?
* Are dependency import paths served correctly?
* Is `store` intended to be a singleton in this environment?

---

## **20.2 Browser persistence**

* Is IndexedDB available if you need durable persistence?
* Is BroadcastChannel available if you need cross-tab updates?
* Have you tested persistence restore timing?
* Are UI-only keys excluded from normal persistence?

---

## **20.3 Vault**

* Is `crypto.subtle` available?
* Is the page served from a secure context?
* Is `TextEncoder` available?
* Is the vault unlocked only when needed?
* Is the vault locked with `clearMemory: true` on logout?

---

## **20.4 Remote sync**

* Is `fetch` available?
* Do endpoints support `GET` and `PUT`?
* Are credentials configured correctly?
* Are CSRF / nonce headers configured where needed?
* Is an explicit `allow` list used?
* Does the server validate snapshot keys and shapes?

---

## **20.5 Live sync**

* Is `globalThis.RawNode.Live` loaded before `enableLiveSync()`?
* Does the room object support `on`, `off`, and `emit`?
* Are `allowKeys` / `denyKeys` used explicitly?
* Is the detach handle stored and cleaned up?
* Have update/delete/clear semantics been tested?

---

## **20.6 SSR / hydration**

* Is the singleton safe for the way you render requests?
* Are per-request values kept out of shared global state?
* Is client hydration tolerant of async persistence restore?
* Is server-provided flash state routed through flash helpers?
* Is sensitive state excluded from hydration payloads?

---

# **21. Summary**

`Store.js` is highly usable in modern browser environments and integrates naturally with RawNode Reactive’s app, view, and hydration layers.

The compatibility story is feature-based:

* **basic store usage** works in modern ESM JavaScript environments
* **flash state** works anywhere timers and the cache dependency work
* **param APIs** are portable and mostly runtime-agnostic
* **remote sync** requires `fetch` and compatible JSON endpoints
* **live sync** requires `RawNode.Live`
* **vault encryption** requires browser WebCrypto and a secure browser-like environment
* **SSR usage** requires careful singleton-state discipline

The most important compatibility habit is to keep optional features optional. Detect what exists, handle graceful failure, and keep state domains narrow.

The next chapter answers the most common developer questions directly in FAQ form.

---

Reply: **“Begin Chapter 13”** to continue.
