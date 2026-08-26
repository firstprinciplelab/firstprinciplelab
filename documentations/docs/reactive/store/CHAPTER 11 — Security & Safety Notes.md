# **RawNode Reactive — Store.js Documentation**

## **CHAPTER 11 — Security & Safety Notes**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`Store.js` is a state coordination module, not a security boundary by itself.

It gives you several safety-oriented tools:

* UI-only routing for flash state
* persistent app-state isolation
* encrypted-at-rest vault storage
* remote snapshot filtering
* RawNode.Live key filtering
* param validation hooks
* explicit lock/wipe methods for vault data

But those tools only protect you when you use them intentionally.

This chapter explains:

* what the module protects
* what it does **not** protect
* where sensitive state can accidentally leak
* how to configure remote and live sync safely
* how to avoid XSS-adjacent mistakes
* how to treat snapshots, params, vaults, and debug output safely

> **Core rule**
> `Store.js` helps you separate state by lifetime and sensitivity. It does not replace authentication, authorization, output escaping, CSP, endpoint validation, or secure server-side controls.

---

# **2. Security Boundary Overview**

The store has several state domains. Each domain has a different safety profile.

| State Domain         | Default Persistence                  | Default Broadcast / Sync    | Security Meaning                                                 |
| -------------------- | ------------------------------------ | --------------------------- | ---------------------------------------------------------------- |
| `store.appCache`     | Yes                                  | Cross-tab broadcast enabled | durable app state; do not store secrets casually                 |
| `store.uiCache`      | No                                   | No                          | safer for flash/UI state, but not secret storage                 |
| `store.cache`        | routed facade                        | app-only for snapshots      | convenient policy layer; use it instead of raw caches            |
| `store.models`       | Yes                                  | Cross-tab broadcast enabled | cached model data; avoid sensitive raw payloads                  |
| `store.vault`        | encrypted snapshot after unlock/save | no app-cache broadcast      | encrypted-at-rest, but plaintext in memory while unlocked        |
| remote snapshot sync | optional HTTP GET/PUT                | server round-trip           | trust boundary includes your endpoint                            |
| live sync            | optional RawNode.Live patches        | room-based realtime sync    | trust boundary includes room membership and sender authorization |

---

# **3. The Most Important Security Principle**

## **Do not store secrets in `store.cache`**

This is the most important practical rule.

The main app cache is created with persistence enabled and cross-tab broadcast enabled. That makes it useful for durable state like `theme` and ordinary `user` metadata, but it also means sensitive values can travel farther than you expect.

Avoid this:

```js
store.cache.set("accessToken", "secret-token");
store.cache.set("refreshToken", "secret-refresh-token");
store.cache.set("privateKey", "secret-key-material");
```

Prefer the vault for sensitive local persisted values:

```js
await store.vault.unlock("correct horse battery staple");

store.vault.set("accessToken", "secret-token");
await store.vault.saveNow();
```

Even then, read the vault warnings carefully: the vault protects **at rest**, not against active script execution.

---

# **4. State Classification Guide**

Before storing a value, classify it.

## **4.1 Recommended classification table**

| Data Type                      | Recommended Domain                                           | Why                                        |
| ------------------------------ | ------------------------------------------------------------ | ------------------------------------------ |
| theme preference               | `store.cache` / `appCache`                                   | durable, low sensitivity                   |
| logged-in user display profile | `store.cache` / `appCache`                                   | durable app metadata                       |
| validation errors              | `errors` via `store.setErrors()`                             | flash state; should not persist            |
| old form input                 | `old` via `store.setOldInput()`                              | flash state; should not persist            |
| toast messages                 | `notifications` via `store.addNotification()`                | short-lived UI-only state                  |
| modal open state               | custom `store.uiKeys` entry                                  | transient UI state                         |
| route-resolved document        | `store.models` or custom cache                               | reusable model data                        |
| API token                      | `store.vault`                                                | sensitive; should avoid normal persistence |
| refresh token                  | preferably server-only; otherwise `store.vault` with caution | high sensitivity                           |
| CSRF token                     | usually server/page context, not broad store state           | avoid unnecessary persistence              |
| encryption key material        | avoid storing; if unavoidable, keep in memory only           | high sensitivity                           |
| server snapshot                | remote endpoint + explicit allow-list                        | server trust boundary                      |

---

## **4.2 Safe default rule**

When unsure, choose the least durable domain that still works.

```text
temporary UI state     -> uiCache
ordinary app state     -> appCache
route/model cache      -> models
sensitive persisted    -> vault
server-owned state     -> remote snapshot with allow-list
realtime low-risk      -> live sync with allowKeys
```

---

# **5. UI-Only State Is Safer, Not Secret**

`Store.js` routes these keys into `uiCache` by default:

* `notifications`
* `errors`
* `old`

That means they are not persisted by the routed cache and are not broadcast by the app cache.

This is good for flash state.

It does **not** make them secret.

```js
store.setErrors({
  email: ["Email is required."],
});

console.log(store.cache.get("errors"));
// still readable by JavaScript running on the page
```

## **5.1 What UI-only routing protects against**

UI-only routing helps prevent:

* validation errors surviving reloads
* old input being included in normal snapshots
* temporary messages being pushed to remote snapshots
* flash state being broadcast across tabs through `appCache`

## **5.2 What UI-only routing does not protect against**

UI-only routing does not protect against:

* XSS
* malicious browser extensions
* same-page JavaScript reading values
* accidental console logging
* manual writes to `store.appCache`

---

## **5.3 Safe use**

```js
store.setErrors({
  email: ["Email is required."],
});

store.setOldInput({
  email: "ada@example.com",
});
```

## **5.4 Unsafe bypass**

```js
store.appCache.set("errors", {
  email: ["Email is required."],
});
```

That bypasses the routed cache and can place flash state into durable app state.

> **Best practice**
> Use `store.cache`, `store.setErrors()`, `store.setOldInput()`, and `store.clearFlash()` for flash state. Avoid direct `appCache` writes unless you intentionally want persistence.

---

# **6. Vault Security Model**

The vault is the module’s dedicated encrypted-at-rest storage domain.

It is created as:

```js
store.vault
```

and remains locked until you call:

```js
await store.vault.unlock(secret);
```

---

## **6.1 What the vault protects**

The vault protects persisted vault data **at rest**.

That means the saved snapshot is encrypted before being stored through the persistence driver.

This is useful for reducing exposure from:

* casual local storage inspection
* disk theft
* shared-device persistence exposure
* accidental plaintext persistence in normal app cache

---

## **6.2 What the vault does not protect**

The source code explicitly states that passphrase-derived AES-GCM protection does **not** protect against XSS.

If malicious JavaScript can run in your page while the vault is unlocked, it can still read decrypted values from memory.

```js
await store.vault.unlock("secret");

store.vault.set("token", "abc123");

console.log(store.vault.get("token"));
// any script running in the same page context can do this too
```

> **Warning**
> The vault is not a substitute for XSS prevention, CSP, safe template output, dependency review, or server-side secret handling.

---

## **6.3 Vault lifecycle safety**

| Action                         | Security Meaning                                                        |
| ------------------------------ | ----------------------------------------------------------------------- |
| `unlock(secret)`               | derives or accepts a crypto key and hydrates decrypted data into memory |
| `saveNow()`                    | persists encrypted snapshot when unlocked                               |
| `lock()`                       | removes crypto key and clears memory by default                         |
| `lock({ clearMemory: false })` | removes key but keeps decrypted values in memory                        |
| `wipe()`                       | locks, clears memory, and clears persisted vault storage                |

---

## **6.4 Safer logout flow**

Use this when logging out:

```js
function logoutSecurely() {
  store.logout();
  store.vault.lock({ clearMemory: true });
}
```

This clears the active user and removes decrypted vault values from memory.

---

## **6.5 Stronger “forget this device” flow**

Use this when local encrypted data should be removed entirely:

```js
async function forgetThisDevice() {
  store.logout();
  await store.vault.wipe();
}
```

---

## **6.6 Avoid `clearMemory: false` in normal logout**

This is convenient but less safe:

```js
store.vault.lock({ clearMemory: false });
```

It removes the active crypto key but keeps decrypted values inside the vault cache.

Only use it for controlled transitions where keeping plaintext in memory is intentional.

---

## **6.7 Passphrase safety**

The default passphrase-derived key uses:

* PBKDF2
* AES-GCM 256-bit key derivation
* default salt: `"rawnode-store-vault"`
* default iterations: `150000`
* default hash: `"SHA-256"`

That is useful, but application security still depends heavily on passphrase quality.

### **Good passphrase guidance**

Use long, unique passphrases.

Avoid:

* short phrases
* reused passwords
* predictable app names
* user identifiers
* values stored elsewhere in the same page

---

## **6.8 Do not store vault passphrases in the store**

Avoid this:

```js
store.cache.set("vaultPassphrase", userInput);
```

Also avoid this:

```js
store.vault.set("vaultPassphrase", userInput);
```

The passphrase should be handled as unlock material, not as store state.

---

# **7. Snapshot Safety**

`Store.js` has several snapshot paths:

* `store.cache.serialize()`
* `store.cache.serializeAll()`
* `store.models.serialize()`
* `store.vault.cache.serialize()`
* remote snapshot push
* remote snapshot pull

Snapshots are powerful and dangerous because they can capture many keys at once.

---

## **7.1 Normal snapshot**

```js
const snap = store.cache.serialize();
```

This includes **app cache only**.

It excludes UI-only state like:

* `notifications`
* `errors`
* `old`

That is safer for normal app persistence.

---

## **7.2 Debug snapshot**

```js
const full = store.cache.serializeAll();
```

This includes both:

* app snapshot
* UI snapshot

That means it can include validation errors, old input, notification text, and any custom UI-only keys.

> **Warning**
> Treat `serializeAll()` output as sensitive debug material. Do not upload it to support tools, logs, or analytics without filtering.

---

## **7.3 Model cache snapshot**

`store.models` is separate from `store.cache`.

If you serialize it manually, it may include cached server data:

```js
const models = store.models.serialize();
```

Be careful with:

* user profiles
* private documents
* API payloads
* route-resolved model data
* cached search results

---

## **7.4 Vault raw snapshot**

Avoid logging this:

```js
console.log(store.vault.cache.serialize());
```

Even though persisted vault storage is encrypted, the in-memory vault cache contains decrypted values while unlocked.

---

## **7.5 Safe debug snapshot helper**

For support/debugging, filter aggressively:

```js
function safeStoreDebugSnapshot() {
  const redacted = store.cache.serialize({
    filter(key) {
      return ["theme", "user"].includes(String(key));
    },
  });

  return {
    app: redacted,
    uiKeys: [...store.uiKeys],
    vaultUnlocked: store.vault.isUnlocked(),
  };
}
```

Do not include vault contents.

---

# **8. Remote Snapshot Security**

Remote snapshot persistence is enabled with:

```js
store.enableRemotePersistence(opts);
```

It sends and receives JSON snapshots over HTTP.

That makes the remote endpoint part of your application’s security boundary.

---

## **8.1 What remote sync does**

Remote sync can:

* pull a JSON snapshot with `GET`
* hydrate or merge that snapshot into `appCache`
* push the current app snapshot with `PUT`
* include headers and credentials
* filter keys with `allow` / `deny`

---

## **8.2 What remote sync does not do**

Remote sync does **not**:

* authenticate the user by itself
* authorize which keys a user may read/write
* validate server payload schemas
* sanitize values
* encrypt payloads beyond transport security
* prevent a compromised endpoint from sending bad state
* deep-merge safely
* protect against CSRF by itself

---

## **8.3 Use HTTPS and server-side auth**

The store will call whatever URLs you provide.

Use secure endpoints:

```js
store.enableRemotePersistence({
  pullUrl: "/api/me/store",
  pushUrl: "/api/me/store",
  credentials: "same-origin",
  headers() {
    return {
      "X-CSRF-TOKEN": window.csrfToken ?? "",
    };
  },
});
```

Your server should verify:

* user identity
* CSRF token where applicable
* allowed keys
* payload size
* payload shape
* ownership of the snapshot being read or written

---

## **8.4 Always prefer an explicit allow-list**

This is safer:

```js
store.enableRemotePersistence({
  pullUrl: "/api/me/store",
  pushUrl: "/api/me/store",
  allow: ["user", "theme"],
});
```

This is riskier:

```js
store.enableRemotePersistence({
  pullUrl: "/api/me/store",
  pushUrl: "/api/me/store",
});
```

Without an allow-list, app-cache keys can be included unless denied by the module’s internal deny-list.

> **Best practice**
> In production, treat `allow` as required. Keep remote snapshots narrow.

---

## **8.5 Do not remote-sync secrets**

Avoid:

```js
store.cache.set("accessToken", "abc123");

store.enableRemotePersistence({
  allow: ["accessToken"],
});
```

If the token must exist client-side, use the vault and do not include it in remote snapshot sync.

---

## **8.6 Validate remote snapshots before trusting them**

`RemoteSnapshotSync` expects a snapshot shape with entries.

The server should return only trusted data. If you need client-side validation, wrap pull manually:

```js
store.enableRemotePersistence({
  pullOnStart: false,
  pushOnChange: false,
});

async function pullSafely() {
  const ok = await store.pullRemoteSnapshot();

  if (!ok) {
    store.addNotification("Could not load server state.");
  }
}
```

For stronger validation, build a server endpoint that only returns known keys and schema-valid values.

---

## **8.7 Understand `"merge"` vs `"replace"` safety**

### **`"merge"`**

Safer when local state should not be overwritten casually.

```js
store.enableRemotePersistence({
  strategy: "merge",
});
```

It only fills missing local keys.

### **`"replace"`**

Useful when the server is more authoritative.

```js
store.enableRemotePersistence({
  strategy: "replace",
});
```

But it hydrates entries over the existing cache. It does not destructively clear unrelated local keys.

> **Security note**
> Neither strategy validates whether the server value is safe or correct. That is your endpoint’s responsibility.

---

# **9. Live Sync Security**

Live sync is enabled with:

```js
const handle = store.enableLiveSync(opts);
```

It connects `appCache` to a RawNode.Live room through `attachLiveSyncedCache()`.

---

## **9.1 What live sync does**

Live sync can:

* publish local cache events to a room
* receive remote patch events from a room
* apply remote `set`, `delete`, and `clear` patches
* avoid echo loops using an `originId`
* filter keys with dependency-level `allowKeys` and `denyKeys`

---

## **9.2 What live sync does not do**

Live sync does **not**:

* authenticate patch senders
* authorize room membership
* encrypt patch payloads itself
* sign patches
* validate incoming values
* protect against malicious room participants
* guarantee replay or recovery
* replace server-side access control

The generated `originId` prevents self-echo. It is **not** a security token.

---

## **9.3 Use explicit `allowKeys`**

Use this:

```js
const live = store.enableLiveSync({
  room: "preferences",
  allowKeys: ["theme"],
});
```

Avoid broad sync:

```js
const live = store.enableLiveSync({
  room: "app",
});
```

---

## **9.4 Important option-name safety note**

`store.enableLiveSync()` computes an `allow` array internally, but the supplied live-sync adapter reads:

* `allowKeys`
* `denyKeys`

So for security-sensitive filtering, prefer the dependency-level names directly:

```js
store.enableLiveSync({
  room: "app",
  allowKeys: ["user", "theme"],
  denyKeys: ["accessToken", "refreshToken", "secretDraft"],
});
```

> **⚠️ Needs verification**
> Verify live-sync filtering in your deployed dependency version before relying on it for sensitive boundaries.

---

## **9.5 Never live-sync secrets**

Avoid:

```js
store.enableLiveSync({
  room: "app",
  allowKeys: ["accessToken"],
});
```

Even if your RawNode.Live layer is authenticated, tokens and secrets should not be propagated as cache patches unless you have a very specific, audited design.

---

## **9.6 Treat remote `clear` and `delete` patches carefully**

The live-sync adapter can apply:

* `cache.del(key)`
* `cache.clear()`

from remote patches.

That means a trusted live room can alter local app state.

Use room-level access control in RawNode.Live and keep the key surface small.

---

## **9.7 Detach live sync when no longer needed**

Live sync returns a handle:

```js
const live = store.enableLiveSync({
  room: "preferences",
  allowKeys: ["theme"],
});

// later
live.detach();
```

Keep this handle.

Repeated calls can stack listeners if you do not detach old sessions.

---

# **10. Param Resolver Safety**

The param system is powerful because it turns raw route values into models.

That also means it sits near user-controlled input.

```js
store.param("doc", async (slug) => {
  return fetch(`/api/docs/${slug}`).then((r) => r.json());
}, {
  alias: ["slug"],
  where: /^[a-z0-9-]+$/i,
});
```

---

## **10.1 Always validate route params**

Use `where` for route params that come from URLs.

```js
store.param("doc", loadDoc, {
  alias: ["slug"],
  where: /^[a-z0-9-]+$/i,
});
```

For numeric IDs:

```js
store.param("user", loadUser, {
  alias: ["userId"],
  where: /^\d+$/,
});
```

---

## **10.2 Avoid stateful regular expressions**

`resolveParam()` calls:

```js
entry.where.test(String(key))
```

If your regex has the `g` or `y` flag, `.test()` can be stateful because of `lastIndex`.

Avoid:

```js
where: /^[a-z0-9-]+$/gi
```

Prefer:

```js
where: /^[a-z0-9-]+$/i
```

---

## **10.3 Encode URL path segments in loaders**

Do not blindly interpolate raw route params into URLs.

Riskier:

```js
store.param("doc", async (slug) => {
  return fetch(`/api/docs/${slug}`).then((r) => r.json());
});
```

Safer:

```js
store.param("doc", async (slug) => {
  const safeSlug = encodeURIComponent(String(slug));
  return fetch(`/api/docs/${safeSlug}`).then((r) => r.json());
}, {
  where: /^[a-z0-9-]+$/i,
});
```

The `where` constraint reduces invalid input, and `encodeURIComponent()` prevents path construction bugs.

---

## **10.4 Keep loaders authorization-aware**

A successful param shape does not mean the current user is allowed to access the model.

Your loader endpoint must still enforce authorization.

```js
store.param("invoice", async (id) => {
  const res = await fetch(`/api/invoices/${encodeURIComponent(id)}`);

  if (!res.ok) {
    throw new Error("Invoice is unavailable.");
  }

  return res.json();
}, {
  where: /^\d+$/,
});
```

Authorization belongs on the server.

---

## **10.5 Be careful with `serializeParam()` object hooks**

If no store rule exists, `serializeParam()` may call object methods like:

* `toRouteKey()`
* `getRouteKey()`
* `toParam(name)`

That is useful, but it means object serialization can execute application code.

Do not pass untrusted objects into route generation.

---

## **10.6 Middleware mutates request params**

`paramMiddleware()` replaces:

```js
req.params[paramField]
```

with the resolved model.

That is convenient, but it can surprise downstream code.

If you need raw params for auditing or authorization, copy them first:

```js
req.rawParams = { ...req.params };
```

---

# **11. Cache Internals and Policy Bypass Risks**

`Store.js` exposes raw cache internals for power users and devtools:

```js
store.appCache
store.uiCache
store.cache.app
store.cache.ui
store.uiKeys
```

That is useful, but it also means application code can bypass safety policies.

---

## **11.1 Bypassing UI-only routing**

Unsafe:

```js
store.appCache.set("old", {
  email: "ada@example.com",
});
```

This puts `old` input into persistent app state.

Safe:

```js
store.setOldInput({
  email: "ada@example.com",
});
```

---

## **11.2 Bypassing vault separation**

Unsafe:

```js
store.cache.set("token", "abc123");
```

Safer:

```js
await store.vault.unlock(secret);
store.vault.set("token", "abc123");
await store.vault.saveNow();
```

---

## **11.3 Changing `uiKeys` after data exists**

This can cause split-domain confusion:

```js
store.cache.set("modalState", { open: true });
store.uiKeys.add("modalState");
```

The old value may already live in `appCache`.

Safer:

```js
store.uiKeys.add("modalState");
store.cache.set("modalState", { open: true });
```

If you need migration:

```js
store.appCache.del("modalState");
```

---

# **12. XSS and DOM Safety**

`Store.js` does not render DOM directly.

That means it does not itself insert HTML, run template expressions, morph nodes, or attach event handlers.

However, store values are often later consumed by views, templates, directives, and DOM utilities.

So the store can become the carrier for unsafe values.

---

## **12.1 Treat store values as data, not trusted HTML**

Avoid storing raw HTML unless your rendering layer has an explicit safe-html path and the content is trusted.

Risky:

```js
store.cache.set("profileBioHtml", userSubmittedHtml);
```

Safer:

```js
store.cache.set("profileBio", userSubmittedText);
```

Then render as text in your view layer.

---

## **12.2 Do not store unsanitized server HTML for later injection**

Avoid:

```js
const html = await fetch("/api/widget-html").then((r) => r.text());
store.cache.set("widgetHtml", html);
```

If later code injects that with an unsafe HTML API, your store becomes part of an XSS path.

---

## **12.3 Store errors as structured text**

Prefer:

```js
store.setErrors({
  email: ["Email is required."],
});
```

Avoid:

```js
store.setErrors({
  email: ['<script>alert("x")</script>'],
});
```

Even if your renderer escapes strings today, keeping error values as plain text avoids future unsafe rendering mistakes.

---

# **13. Logging and DevTools Safety**

Debug output can leak more than production code.

Be especially careful with:

* snapshots
* vault contents
* model cache entries
* remote payloads
* raw user data
* validation errors
* old input

---

## **13.1 Avoid logging full store snapshots in production**

Risky:

```js
console.log(store.cache.serializeAll());
console.log(store.models.serialize());
console.log(store.vault.cache.serialize());
```

Safer:

```js
console.log({
  appKeys: store.appCache.info?.().keys,
  uiKeys: [...store.uiKeys],
  vaultUnlocked: store.vault.isUnlocked(),
});
```

---

## **13.2 Redact sensitive values**

```js
function redactUser(user) {
  if (!user || typeof user !== "object") return user;

  return {
    id: user.id,
    name: user.name,
    email: user.email ? "[redacted]" : undefined,
  };
}

console.log({
  user: redactUser(store.cache.get("user")),
  theme: store.cache.get("theme"),
});
```

---

## **13.3 Do not log vault data**

Avoid this entirely:

```js
console.log(store.vault.get("token"));
console.log(store.vault.cache.serialize());
```

If you need to debug vault state, log only structural status:

```js
console.log({
  unlocked: store.vault.isUnlocked(),
  key: store.vault.key,
});
```

---

# **14. Server-Side and SSR Safety**

`Store.js` exports a singleton.

That is convenient in the browser, but it matters for SSR-like environments.

---

## **14.1 Singleton risk in server processes**

A singleton can accidentally retain state across requests if used in a long-lived server process.

Risky server-side pattern:

```js
import { store } from "./Store.js";

export async function handleRequest(req) {
  store.cache.set("user", req.user);
  // render...
}
```

If multiple requests share the same module instance, state isolation becomes your responsibility.

---

## **14.2 Safer SSR guidance**

For SSR, prefer one of these strategies:

* use the store only on the client
* clear and re-seed between requests
* avoid putting per-request secrets into the singleton
* pass request data through render context instead of global store
* create a separate request-scoped store abstraction outside this module if needed

---

## **14.3 Hydration payload safety**

If server state is injected into the page and later merged into the store, escape it safely.

Use JSON script tags carefully:

```html
<script type="application/json" id="__RAWNODE_STATE__">
  {"ctx":{"theme":"light"}}
</script>
```

When generating this server-side, escape characters that can break out of script context, especially `<`, `>`, and `&`.

---

# **15. Cross-Tab Broadcast Safety**

`appCache` and `models` are configured with broadcast enabled.

That means durable state changes may propagate across tabs through the underlying cache layer.

---

## **15.1 Good broadcast candidates**

* theme
* non-sensitive user display metadata
* feature flags
* lightweight preferences

---

## **15.2 Poor broadcast candidates**

* tokens
* one-time codes
* sensitive drafts
* private form data
* decrypted vault content
* short-lived validation errors

UI-only state avoids app-cache broadcast by default.

---

## **15.3 Keep high-sensitivity values out of broadcast-enabled caches**

```js
// Avoid
store.cache.set("twoFactorCode", code);

// Prefer short-lived local variable or controlled vault flow
const twoFactorCode = code;
```

For highly sensitive or short-lived data, the safest storage is often **no store at all**.

---

# **16. Deny Lists Are Not Enough**

Remote sync defaults to denying:

* `errors`
* `old`

Live sync can deny keys with `denyKeys`.

But deny-lists are reactive: they protect against known bad keys, not unknown future keys.

---

## **16.1 Safer remote sync**

Prefer allow-list:

```js
store.enableRemotePersistence({
  allow: ["user", "theme"],
});
```

---

## **16.2 Safer live sync**

Prefer allow-list:

```js
store.enableLiveSync({
  room: "preferences",
  allowKeys: ["theme"],
});
```

---

## **16.3 Why allow-lists are safer**

A future developer may add:

```js
store.cache.set("secretDraft", value);
```

If your sync uses a broad deny-list, that new key may accidentally sync.

With an allow-list, it will not.

---

# **17. Safe Presets**

## **17.1 Production remote persistence preset**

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

### **Why this is safer**

* remote state is narrow
* cookies stay same-origin
* CSRF header is included
* UI-only keys remain local
* secrets are excluded

---

## **17.2 Production live sync preset**

```js
let live = null;

export function enablePreferenceLiveSync() {
  live?.detach();

  live = store.enableLiveSync({
    room: "preferences",
    allowKeys: ["theme"],
  });
}

export function disablePreferenceLiveSync() {
  live?.detach();
  live = null;
}
```

### **Why this is safer**

* only one low-sensitivity key syncs
* old handles are detached
* room purpose is clear
* secrets never enter the live channel

---

## **17.3 Production vault preset**

```js
export async function unlockSensitiveState(passphrase) {
  await store.vault.unlock(passphrase);
}

export async function saveSensitiveToken(token) {
  if (!store.vault.isUnlocked()) {
    throw new Error("Vault must be unlocked before saving sensitive state.");
  }

  store.vault.set("accessToken", token);
  await store.vault.saveNow();
}

export function lockSensitiveState() {
  store.vault.lock({ clearMemory: true });
}
```

### **Why this is safer**

* token never enters app cache
* save requires unlocked state
* lock clears plaintext memory
* passphrase is not stored

---

## **17.4 Strict UI routing preset**

```js
[
  "notifications",
  "errors",
  "old",
  "modalState",
  "toastQueue",
  "wizardStep",
].forEach((key) => store.uiKeys.add(key));
```

### **Why this is safer**

* flash and workflow UI state stay out of app persistence
* accidental remote sync is less likely
* custom transient keys follow the same policy as built-in flash keys

---

# **18. Security Review Checklist**

Use this checklist before shipping a feature that stores or syncs data.

## **18.1 Store placement**

* Is this value sensitive?
* Should it survive reload?
* Should it cross tabs?
* Should it sync to a server?
* Should it sync through RawNode.Live?
* Should it be encrypted at rest?
* Can it be kept out of the store entirely?

---

## **18.2 Remote sync**

* Is an `allow` list configured?
* Does the server authenticate the user?
* Does the server authorize snapshot ownership?
* Does the server validate keys and payload shapes?
* Are CSRF protections present where needed?
* Is the endpoint HTTPS in production?
* Are secrets excluded?

---

## **18.3 Live sync**

* Is `allowKeys` configured?
* Is room membership protected?
* Are sensitive keys excluded?
* Is the detach handle managed?
* Has update/delete/clear behavior been tested?
* Is there a fallback snapshot/bootstrap path if patches are missed?

---

## **18.4 Vault**

* Is the passphrase handled outside store state?
* Is `lock({ clearMemory: true })` used on logout?
* Is `wipe()` used only for intentional reset?
* Are vault contents never logged?
* Is the app protected against XSS independently?

---

## **18.5 Params**

* Does every user-controlled route param have `where` validation?
* Are URL segments encoded before fetch?
* Does the server enforce authorization?
* Are route-object serializers trusted?
* Are regex constraints free of `g` / `y` statefulness?

---

# **19. Summary**

`Store.js` gives you strong tools for **state separation**, but secure outcomes depend on how you use them.

## **The safest mental model**

* `appCache` is durable and convenient, but not for secrets.
* `uiCache` is transient, but still readable by page JavaScript.
* `models` is useful for cached data, but can still persist sensitive payloads if you put them there.
* `vault` protects persisted data at rest, but not against XSS.
* remote sync must be authenticated, authorized, validated, and narrowly filtered.
* live sync must be treated as a trusted-room patch channel, not as a secure transport by itself.
* param resolvers must validate user-controlled input and still rely on server authorization.

## **The best default posture**

Use:

```js
store.cache
```

for ordinary app state.

Use:

```js
store.uiKeys
```

for transient display state.

Use:

```js
store.vault
```

for sensitive encrypted-at-rest values.

Use:

```js
allow
```

for remote snapshots.

Use:

```js
allowKeys
```

for live sync.

And keep secrets out of logs, snapshots, live rooms, remote payloads, and ordinary persisted cache state.

The next chapter covers compatibility: browser APIs, SSR constraints, IndexedDB/WebCrypto expectations, RawNode.Live requirements, and what behavior changes across environments.

---

Reply: **“Begin Chapter 12”** to continue.
