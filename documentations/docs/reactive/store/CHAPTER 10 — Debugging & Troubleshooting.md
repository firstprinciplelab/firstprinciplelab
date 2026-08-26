# **RawNode Reactive — Store.js Documentation**

## **CHAPTER 10 — Debugging & Troubleshooting**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter is the practical failure handbook for `Store.js`.

The store is intentionally layered, which means most bugs are not random. They usually come from one of these causes:

* a key is routed to a different cache than expected
* a value is `undefined` when the caller expected a default
* persistence or hydration is asynchronous
* an advanced feature was enabled with the wrong option shape
* remote or live sync is attached but not actually moving the keys you expect
* the vault is locked, unavailable, or unable to decrypt its snapshot
* param resolution is missing a resolver, alias, cache method, or constraint

This chapter teaches you how to diagnose those cases quickly, using only surfaces that actually exist on the module and its exposed cache objects.

---

# **2. The Debugging Mental Model**

Before debugging any issue, identify which **state domain** you are dealing with.

`Store.js` has several domains that look similar from the outside but behave differently internally.

```text
Problem appears in UI
        |
        v
Which state domain owns the key?
        |
        +--> appCache     durable, persisted, broadcast
        |
        +--> uiCache      transient, not persisted, not broadcast
        |
        +--> models       TTL model/document cache
        |
        +--> vault        encrypted-at-rest, opt-in unlock
        |
        +--> remote sync  appCache snapshot over HTTP
        |
        +--> live sync    appCache patch events through RawNode.Live
```

The most important debugging question is:

## **“Which cache should this key be in?”**

Once you answer that, the rest becomes much easier.

---

# **3. Quick Diagnostic Checklist**

Use this checklist before diving into advanced debugging.

## **3.1 State placement**

```js
console.log("is UI key?", store.cache.isUiKey("errors"));
console.log("app value:", store.appCache.get("errors"));
console.log("ui value:", store.uiCache.get("errors"));
console.log("routed value:", store.cache.get("errors"));
```

If the routed value differs from the raw cache you are inspecting, you are probably looking at the wrong state domain.

---

## **3.2 Snapshot contents**

```js
const appOnly = store.cache.serialize();
const all = store.cache.serializeAll();

console.log("normal snapshot:", appOnly);
console.log("debug snapshot:", all);
```

Remember:

* `serialize()` includes **app state only**
* `serializeAll()` includes **app + UI state**
* neither includes `store.models`
* neither includes `store.vault`

---

## **3.3 Default state**

```js
console.log({
  user: store.cache.get("user"),
  theme: store.cache.get("theme"),
  notifications: store.cache.get("notifications"),
  errors: store.cache.get("errors"),
  old: store.cache.get("old"),
});
```

If these are `undefined`, something probably called:

```js
store.cache.clear();
```

because `clear()` does **not** re-run default seeding.

---

## **3.4 Cache health**

If your runtime exposes the raw cache diagnostics from `createCache()`:

```js
console.log("app:", store.appCache.info?.());
console.log("ui:", store.uiCache.info?.());
console.log("models:", store.models.info?.());

console.log("app stats:", {
  hits: store.appCache.stats?.hits?.(),
  misses: store.appCache.stats?.misses?.(),
  inflight: store.appCache.stats?.inflight?.(),
});
```

Use optional chaining so the snippet remains safe across dependency versions.

---

## **3.5 Advanced feature status**

```js
console.log("remote enabled:", !!store._remote);
console.log("vault unlocked:", store.vault.isUnlocked());
console.log("registered params:", [...store._params.keys()]);
console.log("param aliases:", [...store._paramAliases.entries()]);
```

> **Warning**
> `_remote`, `_params`, and `_paramAliases` are internal details. They are useful for debugging, but application logic should not depend on them.

---

# **4. Troubleshooting Matrix**

## **4.1 Core cache and state routing**

| Symptom                                                                 | Likely Cause                                                         | How to Confirm                                               | Fix                                                                   |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------- |
| `errors` or `old` does not appear in `store.cache.serialize()`          | those keys are UI-only by design                                     | inspect `store.cache.serializeAll().ui`                      | use `serializeAll()` for debugging, or keep normal snapshots app-only |
| `notifications` disappear after a few seconds                           | `addNotification()` auto-removes after about 3 seconds               | watch `store.cache.get("notifications")` over time           | build a custom notification layer if you need persistent notices      |
| a custom UI key is being persisted                                      | the key was not added to `store.uiKeys` before first write           | check `store.appCache.get(key)` and `store.uiCache.get(key)` | add the key early and migrate/delete any old app-cache value          |
| a value is in `appCache` but `store.cache.get()` returns something else | the key now routes to `uiCache`                                      | run `store.cache.isUiKey(key)`                               | inspect both raw caches and migrate intentionally                     |
| `store.cache.clear()` removes defaults                                  | `clear()` clears both caches and does not re-run `_ensureDefaults()` | read `user`, `theme`, `errors`, `old` after clear            | manually re-seed defaults after clearing                              |
| `store.cache.set()` cannot be chained                                   | routed `set()` returns the stored value                              | inspect `store.cache.set("x", 1)`                            | call each `set()` separately                                          |
| `$store.theme` is a function, not a string                              | `getAsSignals()` returns selectors                                   | `typeof $store.theme` is `"function"`                        | call `$store.theme()`                                                 |
| `$store.login` does not expose a state key called `login`               | real store members win over state keys                               | `prop in store` is true                                      | avoid state keys that collide with method/property names              |
| `store.cache.has()` fails or behaves unexpectedly                       | cache dependency version may not expose `.has()`                     | check `typeof store.appCache.has`                            | use `store.cache.get(key) !== undefined` as a conservative fallback   |
| a selector still reads the old cache after changing `uiKeys`            | routing is chosen when `select()` is called                          | create selector before/after `uiKeys.add()` and compare      | configure `uiKeys` before creating long-lived selectors               |

---

## **4.2 Flash and form state**

| Symptom                                                | Likely Cause                                           | How to Confirm                               | Fix                                                                                     |
| ------------------------------------------------------ | ------------------------------------------------------ | -------------------------------------------- | --------------------------------------------------------------------------------------- |
| old validation errors remain after a successful submit | `clearFlash()` was not called or errors were not reset | inspect `store.cache.get("errors")`          | call `store.clearFlash()` before validation and reset on success                        |
| notifications remain after `clearFlash()`              | `clearFlash()` only resets `errors` and `old`          | inspect `notifications` after `clearFlash()` | clear notifications manually if needed                                                  |
| `setErrors()` removes previous error fields            | it replaces the whole `errors` value                   | compare before/after object                  | merge in app code before calling `setErrors()`                                          |
| `old` input does not survive reload                    | `old` is intentionally UI-only                         | inspect `store.cache.isUiKey("old")`         | store durable drafts under a different app-state key                                    |
| form errors appear in another tab unexpectedly         | errors were written directly to `appCache`             | inspect `store.appCache.get("errors")`       | use `store.setErrors()` or `store.cache.set("errors", ...)`, not `store.appCache.set()` |

---

## **4.3 Param resolution**

| Symptom                                                | Likely Cause                                                                      | How to Confirm                                   | Fix                                                                 |
| ------------------------------------------------------ | --------------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------- |
| `resolveParam()` throws `No param resolver registered` | no resolver exists for the canonical name or alias                                | run `store.getParam(name)`                       | call `store.param(...)` before resolving                            |
| `resolveParam()` throws `Param 'x' failed constraint`  | `where` rejected the key                                                          | log the raw key and constraint                   | adjust `where` or pass a valid route param                          |
| `serializeParam()` returns `undefined`                 | no rule matched, `key()` returned nullish, or serialization failed                | inspect `store.getParam(name)` and `entry.key`   | provide a `key()` function or let the router fallback intentionally |
| alias does not work                                    | alias option was not set or another alias overwrote it                            | inspect `store._paramAliases`                    | use `aliases` or `alias` consistently                               |
| param cache never hits                                 | cache object lacks `has()`, cache key changes, or data expires                    | log `entry.cacheKey(raw)` and `cache.has?.(key)` | provide stable `cacheKey()` and a compatible cache                  |
| loader runs repeatedly                                 | no cache hit is detected                                                          | inspect custom cache methods                     | use a cache with synchronous `has/get/set`                          |
| `ttlMs` does not affect built-in cache timing          | `Store.js` forwards `{ ttlMs }`, while the visible cache dependency expects `ttl` | inspect cache metadata after write               | rely on default model TTL or use a custom cache that honors `ttlMs` |
| middleware replaces `req.params.slug` unexpectedly     | this is built-in behavior                                                         | inspect `req.params` before/after middleware     | copy raw params before running middleware if needed                 |
| middleware error is swallowed by app                   | pipeline lacks an error-aware `next(error)` handler                               | add logging around `next`                        | install proper middleware error handling                            |

---

## **4.4 Vault**

| Symptom                                             | Likely Cause                                                         | How to Confirm                              | Fix                                                                                    |
| --------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------- |
| `unlock()` throws `WebCrypto ... not available`     | passphrase unlock requires browser WebCrypto                         | check `window.crypto?.subtle`               | use a supported browser environment or provide a valid `CryptoKey` path                |
| `unlock(secret)` throws immediately                 | secret is missing or falsy                                           | inspect the argument                        | pass a non-empty passphrase or `CryptoKey`                                             |
| `saveNow()` returns `false`                         | vault is locked                                                      | `store.vault.isUnlocked()` returns `false`  | call `await store.vault.unlock(secret)` first                                          |
| vault data disappears after `lock()`                | default `clearMemory` is `true`                                      | check how `lock()` was called               | use `lock({ clearMemory: false })` only when intentionally keeping plaintext in memory |
| vault data remains in memory after locking          | `clearMemory: false` was used                                        | inspect `store.vault.get(key)` after lock   | use `lock({ clearMemory: true })` for safer logout flows                               |
| wrong passphrase behaves like an empty vault        | persistence driver may resolve decode failures as no snapshot        | inspect console warnings and vault contents | treat recovery as explicit; call `wipe()` only when you truly want to reset            |
| `vault.get(key, fallback)` does not return fallback | vault delegates to raw cache getter, not routed cache fallback logic | test missing key with fallback              | use manual fallback: `v === undefined ? fallback : v`                                  |
| `vault.set()` chaining behaves strangely            | it delegates to raw cache `set()`                                    | inspect return value                        | use `vault.set()` as a statement                                                       |
| `wipe()` removes more than expected                 | persistence clear may clear the driver store broadly                 | inspect persistence driver behavior         | avoid sharing the same driver store for unrelated vault-like data                      |

---

## **4.5 Remote snapshot persistence**

| Symptom                                                     | Likely Cause                                                  | How to Confirm                                 | Fix                                                                        |
| ----------------------------------------------------------- | ------------------------------------------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------- |
| `pullRemoteSnapshot()` returns `false`                      | remote persistence is disabled or response is non-OK          | check `!!store._remote` and network response   | call `enableRemotePersistence()` and verify endpoint                       |
| `pushRemoteSnapshot()` returns `false`                      | remote disabled, non-OK response, or push already in progress | check `!!store._remote` and server logs        | enable remote sync and handle soft failure                                 |
| startup render shows old local defaults before server state | pull is intentionally async and non-blocking                  | log before/after manual `pullRemoteSnapshot()` | render a loading/rehydrating state if needed                               |
| server snapshot does not include `errors` or `old`          | remote sync targets `appCache`, not `uiCache`                 | inspect `store.cache.serialize()`              | keep flash state local or sync it explicitly outside this module           |
| `"merge"` does not overwrite local values                   | merge only fills missing keys                                 | inspect local key before pull                  | use `"replace"` or clear target keys manually                              |
| `"replace"` does not remove local keys absent from server   | replace calls `hydrate()`, not destructive clear              | compare keys before/after pull                 | clear app cache or specific keys before pull if true mirroring is required |
| headers are missing or stale                                | `headers` function returns unexpected object                  | log `headers()` output                         | make header function deterministic and auth-aware                          |
| repeated network pushes                                     | `pushOnChange` plus frequent app-cache writes                 | inspect write frequency                        | narrow `allow`, increase `pushThrottleMs`, or disable push-on-change       |
| remote merge crashes on `.has()`                            | cache dependency lacks `.has()`                               | check `typeof store.appCache.has`              | use `"replace"` or patch/verify cache `has()` support                      |

---

## **4.6 Live sync**

| Symptom                                       | Likely Cause                                                                   | How to Confirm                           | Fix                                                                     |
| --------------------------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------- | ----------------------------------------------------------------------- |
| console warns `RawNode.Live is not available` | live runtime is missing                                                        | check `globalThis.RawNode?.Live`         | load/configure RawNode.Live before enabling sync                        |
| live sync attaches but no keys are filtered   | wrapper computes `allow`, dependency reads `allowKeys`                         | inspect options passed                   | pass `allowKeys` and `denyKeys` explicitly                              |
| repeated live events or duplicate updates     | multiple live sessions are attached                                            | count calls to `enableLiveSync()`        | store the handle and call `handle.detach()` before reattaching          |
| existing-key updates do not propagate         | dependency may publish `update`, while remote apply handles `set/delete/clear` | test first write vs second write         | verify runtime behavior; use remote snapshot sync for stronger recovery |
| `clear` does not sync with allow-list         | clear patch may have no key and fail filter                                    | test clear with filters                  | avoid relying on filtered live clear events                             |
| secrets sync by accident                      | broad live sync configuration                                                  | inspect live options and outbound events | use explicit `allowKeys`, never broad-sync sensitive keys               |
| detach does not seem to work                  | old handle was not saved or wrong handle detached                              | log handle identity                      | keep one live handle per sync scope                                     |

---

# **5. Logging Hooks and Console Warnings**

`Store.js` does not expose a dedicated logger interface, but it does emit several useful warnings through `console.warn()`.

## **5.1 Warnings emitted by `Store.js`**

| Warning prefix                           | Where it comes from             | Meaning                                  |
| ---------------------------------------- | ------------------------------- | ---------------------------------------- |
| `[Store] Throttled fn error:`            | internal `throttle()` wrapper   | a throttled callback threw synchronously |
| `[Vault] saveNow failed:`                | vault throttled save path       | auto-save attempted and failed           |
| `[Vault] Failed to decrypt snapshot...`  | vault unlock restore path       | snapshot decryption or hydration failed  |
| `[RemoteSnapshot] push failed:`          | remote push-on-change path      | throttled push rejected                  |
| `[RemoteSnapshot] pull failed:`          | remote startup pull             | startup pull rejected                    |
| `[RemoteSnapshot] interval push failed:` | periodic remote push            | interval push rejected                   |
| `[Store] serializeParam('...') failed:`  | `serializeParam()` key function | registered `key()` function threw        |

## **5.2 Warning emitted by live sync dependency**

| Warning prefix                                                         | Meaning                                                               |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `[live-sync-cache] RawNode.Live is not available; live sync disabled.` | `enableLiveSync()` was called without a usable `RawNode.Live` runtime |

---

## **5.3 Debugging with scoped console wrappers**

For local debugging, you can wrap advanced calls with small helpers.

```js
async function debugPull() {
  try {
    console.log("[debug] before pull", store.cache.serialize());
    const ok = await store.pullRemoteSnapshot();
    console.log("[debug] pull ok?", ok);
    console.log("[debug] after pull", store.cache.serialize());
  } catch (error) {
    console.error("[debug] pull rejected", error);
  }
}
```

```js
async function debugVaultUnlock(secret) {
  try {
    console.log("[debug] vault unlocked before?", store.vault.isUnlocked());
    const ok = await store.vault.unlock(secret);
    console.log("[debug] unlock result", ok);
    console.log("[debug] vault unlocked after?", store.vault.isUnlocked());
    console.log("[debug] vault snapshot", store.vault.cache.serialize?.());
  } catch (error) {
    console.error("[debug] vault unlock rejected", error);
  }
}
```

---

# **6. Inspecting Internal State Safely**

## **6.1 Inspect the routed cache**

```js
function inspectKey(key) {
  console.log({
    key,
    isUiKey: store.cache.isUiKey(key),
    routed: store.cache.get(key),
    app: store.appCache.get(key),
    ui: store.uiCache.get(key),
  });
}

inspectKey("theme");
inspectKey("errors");
inspectKey("notifications");
```

This is the fastest way to spot routing mistakes.

---

## **6.2 Inspect all main cache domains**

```js
function inspectStoreSnapshots() {
  console.log("app snapshot:", store.appCache.serialize());
  console.log("ui snapshot:", store.uiCache.serialize());
  console.log("models snapshot:", store.models.serialize());
}
```

This shows the three ordinary cache domains separately.

---

## **6.3 Inspect the debug snapshot**

```js
const full = store.cache.serializeAll();

console.log("app entries:", full.app.entries);
console.log("ui entries:", full.ui.entries);
```

Use this when you want to prove whether a key is persistent or transient.

---

## **6.4 Inspect registered param resolvers**

```js
function inspectParams() {
  console.log("params:", [...store._params.keys()]);
  console.log("aliases:", [...store._paramAliases.entries()]);

  for (const [name, entry] of store._params.entries()) {
    console.log(name, {
      hasLoader: typeof entry.load === "function",
      hasKey: typeof entry.key === "function",
      hasWhere: !!entry.where,
      cacheKeyExample: entry.cacheKey?.("example"),
      cache: entry.cache,
    });
  }
}

inspectParams();
```

> **Warning**
> This uses internal maps. It is appropriate for diagnostics and devtools, not for ordinary app logic.

---

## **6.5 Inspect remote sync configuration**

```js
function inspectRemote() {
  const r = store._remote;

  if (!r) {
    console.log("remote persistence is disabled");
    return;
  }

  console.log({
    pullUrl: r.pullUrl,
    pushUrl: r.pushUrl,
    pullOnStart: r.pullOnStart,
    pushOnChange: r.pushOnChange,
    pushThrottleMs: r.pushThrottleMs,
    pushIntervalMs: r.pushIntervalMs,
    strategy: r.strategy,
    allow: r.allow ? [...r.allow] : null,
    deny: r.deny ? [...r.deny] : null,
    pulling: r._pulling,
    pushing: r._pushing,
  });
}

inspectRemote();
```

---

## **6.6 Inspect vault state**

```js
function inspectVault() {
  console.log({
    unlocked: store.vault.isUnlocked(),
    key: store.vault.key,
    throttleMs: store.vault.throttleMs,
    channel: store.vault.channel,
    kdf: store.vault.kdf,
    snapshot: store.vault.cache.serialize?.(),
  });
}

inspectVault();
```

> **Warning**
> Do not print sensitive vault values in production logs.

---

# **7. Common Mistakes and Correct Fixes**

## **7.1 Mistake: using raw app cache for flash state**

### **Problem**

```js
store.appCache.set("errors", {
  email: ["Required"],
});
```

This bypasses the routed cache and may persist state that was supposed to be transient.

### **Fix**

```js
store.setErrors({
  email: ["Required"],
});
```

or:

```js
store.cache.set("errors", {
  email: ["Required"],
});
```

---

## **7.2 Mistake: changing `uiKeys` after the value already exists**

### **Problem**

```js
store.cache.set("modalOpen", true);
store.uiKeys.add("modalOpen");
```

The first write went to `appCache`.

### **Fix**

Configure routing first:

```js
store.uiKeys.add("modalOpen");
store.cache.set("modalOpen", true);
```

If you already persisted the old value:

```js
store.appCache.del("modalOpen");
```

---

## **7.3 Mistake: assuming `serializeAll()` restores automatically**

### **Problem**

```js
const full = store.cache.serializeAll();

store.cache.clear();

store.cache.hydrate(full);
// wrong shape for routed hydrate
```

### **Fix**

```js
const full = store.cache.serializeAll();

store.cache.clear();

store.appCache.hydrate(full.app);
store.uiCache.hydrate(full.ui);
```

---

## **7.4 Mistake: assuming `clearFlash()` clears notifications**

### **Problem**

```js
store.clearFlash();
console.log(store.cache.get("notifications"));
// still present
```

### **Fix**

```js
store.clearFlash();
store.cache.set("notifications", []);
```

---

## **7.5 Mistake: treating the vault as a normal cache**

### **Problem**

```js
store.vault.set("token", "abc123").set("refresh", "xyz");
```

`store.vault.set()` delegates to the raw cache and does not follow the same return contract as `store.cache.set()`.

### **Fix**

```js
store.vault.set("token", "abc123");
store.vault.set("refresh", "xyz");
await store.vault.saveNow();
```

---

## **7.6 Mistake: enabling live sync repeatedly**

### **Problem**

```js
store.enableLiveSync({ room: "app", allowKeys: ["theme"] });
store.enableLiveSync({ room: "app", allowKeys: ["theme"] });
```

This can stack listeners.

### **Fix**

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

## **7.7 Mistake: expecting remote sync to include UI state**

### **Problem**

```js
store.setErrors({ email: ["Required"] });
await store.pushRemoteSnapshot();
```

`errors` is UI-only and remote sync targets `appCache`.

### **Fix**

Keep flash state local, or sync a separate durable key intentionally:

```js
store.cache.set("profileDraft", {
  email: "ada@example.com",
});
await store.pushRemoteSnapshot();
```

---

## **7.8 Mistake: relying on `ttlMs` without runtime verification**

### **Problem**

```js
store.param("doc", loadDoc, {
  ttlMs: 30_000,
});
```

`Store.js` forwards `{ ttlMs }`, while the visible cache dependency expects per-write `ttl`.

### **Fix**

Use the model cache default TTL, verify runtime support, or pass a custom cache that honors `ttlMs`.

```js
const map = new Map();

const ttlCache = {
  has(key) {
    const rec = map.get(key);
    return !!rec && Date.now() < rec.expiresAt;
  },
  get(key) {
    return map.get(key)?.value;
  },
  set(key, value, opts = {}) {
    map.set(key, {
      value,
      expiresAt: Date.now() + (opts.ttlMs || 60_000),
    });
  },
};

store.param("doc", loadDoc, {
  cache: ttlCache,
  ttlMs: 30_000,
});
```

---

# **8. Debugging Remote Persistence in Detail**

Remote sync failures are usually easier to debug when you separate the lifecycle into four phases.

## **8.1 Phase 1 — Is remote sync enabled?**

```js
console.log(Boolean(store._remote));
```

If this is `false`, calls to:

```js
store.pullRemoteSnapshot()
store.pushRemoteSnapshot()
```

resolve to `false`.

---

## **8.2 Phase 2 — Is the endpoint responding?**

```js
store.enableRemotePersistence({
  pullUrl: "/api/me/store",
  pushUrl: "/api/me/store",
  pullOnStart: false,
  pushOnChange: false,
});

const ok = await store.pullRemoteSnapshot();
console.log("pull ok?", ok);
```

If `ok` is `false`, the HTTP response was probably non-OK or remote sync was disabled.

---

## **8.3 Phase 3 — Is filtering removing your keys?**

```js
store.enableRemotePersistence({
  allow: ["theme"],
  pullOnStart: false,
  pushOnChange: false,
});

store.cache.set("theme", "dark");
store.cache.set("user", { id: 1 });

const snap = store._remote._filterSnapshot(store.appCache.serialize());

console.log(snap.entries.map(([key]) => key));
// should include "theme", not "user"
```

> **Note**
> `_filterSnapshot()` is internal. This is a debugging snippet, not a public usage pattern.

---

## **8.4 Phase 4 — Is the strategy doing what you expect?**

### **Merge mode**

```js
store.cache.set("theme", "local");

store.enableRemotePersistence({
  strategy: "merge",
  pullOnStart: false,
});
```

A remote `theme` entry will not overwrite local `theme` in merge mode.

### **Replace mode**

```js
store.enableRemotePersistence({
  strategy: "replace",
  pullOnStart: false,
});
```

A remote `theme` entry can overwrite local `theme`, but unrelated local keys are not removed automatically.

---

# **9. Debugging Param Resolution in Detail**

Param bugs are common because a resolver combines several moving parts.

Use this flow.

---

## **9.1 Confirm registration**

```js
const entry = store.getParam("slug");

console.log(entry);
```

If `entry` is `undefined`, either:

* the resolver was never registered
* the alias is wrong
* the registration happened after resolution

---

## **9.2 Confirm aliasing**

```js
console.log(store.getParam("doc") === store.getParam("slug"));
```

If this is `false`, `"slug"` may not be registered as an alias for `"doc"`.

---

## **9.3 Confirm reverse serialization**

```js
const doc = { slug: "getting-started" };

console.log(store.serializeParam("slug", doc));
```

Expected:

```js
"getting-started"
```

If the result is `undefined`, check whether the param entry has a `key()` function.

---

## **9.4 Confirm constraint behavior**

```js
try {
  await store.resolveParam("slug", "not/allowed");
} catch (error) {
  console.error(error.message);
}
```

If the error is:

```text
Param 'doc' failed constraint
```

then your `where` constraint is doing its job.

---

## **9.5 Confirm cache hit behavior**

Use a custom debug cache:

```js
const debugCache = {
  data: new Map(),

  has(key) {
    console.log("[cache.has]", key);
    return this.data.has(key);
  },

  get(key) {
    console.log("[cache.get]", key);
    return this.data.get(key);
  },

  set(key, value, opts) {
    console.log("[cache.set]", key, value, opts);
    this.data.set(key, value);
  },
};

store.param("debugDoc", async (slug) => {
  console.log("[loader]", slug);
  return { slug };
}, {
  alias: ["debugSlug"],
  cache: debugCache,
  cacheKey: (slug) => `debugDoc:${slug}`,
});

await store.resolveParam("debugSlug", "a");
await store.resolveParam("debugSlug", "a");
```

This lets you see exactly whether the loader is being skipped on the second call.

---

# **10. Debugging Vault Problems in Detail**

## **10.1 Check environment support**

```js
console.log({
  hasWindow: typeof window !== "undefined",
  hasDocument: typeof document !== "undefined",
  hasCrypto: !!globalThis.crypto,
  hasSubtle: !!globalThis.crypto?.subtle,
  hasCryptoKey: typeof CryptoKey !== "undefined",
});
```

Passphrase unlock requires browser WebCrypto support.

---

## **10.2 Check lock state**

```js
console.log("unlocked?", store.vault.isUnlocked());
```

If locked:

```js
await store.vault.unlock("correct horse battery staple");
```

---

## **10.3 Force a manual save**

```js
store.vault.set("debug", { at: Date.now() });

const saved = await store.vault.saveNow();

console.log("saved?", saved);
```

If `saved` is `false`, the vault is locked.

---

## **10.4 Confirm lock behavior**

```js
await store.vault.unlock("correct horse battery staple");
store.vault.set("debug", "secret");

store.vault.lock({ clearMemory: false });
console.log(store.vault.get("debug"));
// "secret"

store.vault.lock({ clearMemory: true });
console.log(store.vault.get("debug"));
// undefined
```

This demonstrates the difference between removing the crypto key and clearing plaintext memory.

---

# **11. Debugging Live Sync in Detail**

## **11.1 Confirm RawNode.Live exists**

```js
console.log(globalThis.RawNode?.Live);
```

If this is missing, `enableLiveSync()` will return a no-op handle after logging a warning.

---

## **11.2 Use explicit filter option names**

Prefer this:

```js
const live = store.enableLiveSync({
  room: "app",
  allowKeys: ["theme"],
});
```

over this:

```js
store.enableLiveSync({
  room: "app",
  allow: ["theme"],
});
```

because the supplied live-sync dependency reads `allowKeys` and `denyKeys`.

---

## **11.3 Test attach/detach discipline**

```js
let live = store.enableLiveSync({
  room: "debug",
  allowKeys: ["theme"],
});

store.cache.set("theme", "dark");

live.detach();

store.cache.set("theme", "light");
```

If changes still appear after `detach()`, check whether another live handle was attached earlier.

---

## **11.4 Use remote snapshot sync for recovery**

Live sync is best-effort patch propagation. If you need bootstrap or recovery after missed events, pair it with remote snapshot sync.

```js
store.enableRemotePersistence({
  pullUrl: "/api/me/store",
  pushUrl: "/api/me/store",
  allow: ["theme"],
});

const live = store.enableLiveSync({
  room: "prefs",
  allowKeys: ["theme"],
});
```

---

# **12. Debugging Hydration and SSR-Like Flows**

`Store.js` itself does not render HTML, but it is often used in SSR/hydration flows.

The common debugging issue is that the store is available immediately, while local persistence or remote pull may finish later.

## **12.1 Symptom: initial render shows default `theme`, then changes**

### **Cause**

The constructor seeds defaults synchronously, but persisted state restore or remote pull can happen later.

### **Fix**

Render defensively:

```js
const $store = store.getAsSignals();

function renderThemeClass() {
  const theme = $store.theme() || "light";
  document.documentElement.dataset.theme = theme;
}
```

Or explicitly wait for a remote pull when your UX needs it:

```js
store.enableRemotePersistence({
  pullOnStart: false,
});

await store.pullRemoteSnapshot();

renderApp();
```

---

## **12.2 Symptom: server-provided flash data disappears from normal snapshots**

### **Cause**

`errors`, `old`, and `notifications` are UI-only keys.

### **Fix**

If the server needs to provide flash state during hydration, set it directly through the routed cache on boot:

```js
store.setErrors(window.__RAW_FLASH__?.errors || {});
store.setOldInput(window.__RAW_FLASH__?.old || {});
```

Do not expect it to live in `store.cache.serialize()`.

---

# **13. DevTools-Style Helper Snippets**

These helpers are safe to keep in a local debug file.

## **13.1 State domain inspector**

```js
export function inspectStoreKey(key) {
  return {
    key,
    isUiKey: store.cache.isUiKey(key),
    routed: store.cache.get(key),
    app: store.appCache.get(key),
    ui: store.uiCache.get(key),
    model: store.models.get?.(key),
  };
}
```

Usage:

```js
console.table([
  inspectStoreKey("theme"),
  inspectStoreKey("errors"),
  inspectStoreKey("old"),
]);
```

---

## **13.2 Snapshot summary**

```js
export function snapshotSummary() {
  const app = store.appCache.serialize();
  const ui = store.uiCache.serialize();
  const models = store.models.serialize();

  return {
    appKeys: app.entries.map(([key]) => key),
    uiKeys: ui.entries.map(([key]) => key),
    modelKeys: models.entries.map(([key]) => key),
  };
}

console.log(snapshotSummary());
```

---

## **13.3 Flash reset helper for tests**

```js
export function resetFlashForTest() {
  store.cache.set("notifications", []);
  store.clearFlash();
}
```

---

## **13.4 Full app/UI reset helper**

```js
export function resetRoutedStoreForTest() {
  store.cache.clear();

  store.cache.set("user", null);
  store.cache.set("theme", "light");
  store.cache.set("notifications", []);
  store.cache.set("errors", {});
  store.cache.set("old", {});
}
```

> **Note**
> This resets only the routed app/UI cache pair. It does not clear `store.models` or `store.vault`.

---

## **13.5 Remote sync probe**

```js
export async function probeRemoteSync() {
  const before = store.cache.serialize();

  let pulled = false;
  let pushed = false;

  try {
    pulled = await store.pullRemoteSnapshot();
  } catch (error) {
    console.error("[probeRemoteSync] pull rejected:", error);
  }

  try {
    pushed = await store.pushRemoteSnapshot();
  } catch (error) {
    console.error("[probeRemoteSync] push rejected:", error);
  }

  const after = store.cache.serialize();

  return {
    enabled: !!store._remote,
    pulled,
    pushed,
    before,
    after,
  };
}
```

---

# **14. Recovery Playbooks**

## **14.1 Recover from accidentally persisted UI keys**

### **Problem**

An older build wrote `errors`, `old`, or a custom UI key into `appCache`.

### **Recovery**

```js
[
  "notifications",
  "errors",
  "old",
  "flashBanner",
  "wizardStep",
].forEach((key) => {
  try {
    store.appCache.del(key);
  } catch {}
});
```

Then ensure custom UI keys are registered early:

```js
store.uiKeys.add("flashBanner");
store.uiKeys.add("wizardStep");
```

---

## **14.2 Recover from broken remote state**

### **Problem**

The server snapshot contains bad or stale values.

### **Recovery**

Disable sync, reset local keys, then re-enable with a narrow allow-list.

```js
store.disableRemotePersistence();

store.cache.set("theme", "light");
store.cache.set("user", null);

store.enableRemotePersistence({
  pullUrl: "/api/me/store",
  pushUrl: "/api/me/store",
  allow: ["user", "theme"],
  pullOnStart: false,
  pushOnChange: true,
});

await store.pushRemoteSnapshot();
```

---

## **14.3 Recover from an unusable vault**

### **Problem**

The user cannot unlock the vault, or persisted vault data is no longer useful.

### **Recovery**

Only do this when the user explicitly wants to forget the encrypted local data.

```js
await store.vault.wipe();
```

Then start fresh:

```js
await store.vault.unlock("new passphrase");
store.vault.set("token", "new-token");
await store.vault.saveNow();
```

---

## **14.4 Recover from stacked live sync listeners**

### **Problem**

Multiple live sync sessions were attached.

### **Recovery**

Track handles from now on. For current unknown stacked sessions, reload the page or rebuild the app shell, then attach only once.

```js
let live = null;

export function configureLiveSync() {
  live?.detach();

  live = store.enableLiveSync({
    room: "app",
    allowKeys: ["theme"],
  });
}

export function stopLiveSync() {
  live?.detach();
  live = null;
}
```

---

# **15. Testing Patterns for Store Bugs**

## **15.1 Test routed state**

```js
function assert(condition, message) {
  if (!condition) throw new Error(message);
}

store.uiKeys.add("testFlash");
store.cache.set("testFlash", "hello");

assert(store.uiCache.get("testFlash") === "hello", "testFlash should be UI-only");
assert(store.appCache.get("testFlash") === undefined, "testFlash should not be in appCache");
```

---

## **15.2 Test flash reset**

```js
store.setErrors({ email: ["Required"] });
store.setOldInput({ email: "ada@example.com" });

store.clearFlash();

console.assert(Object.keys(store.cache.get("errors")).length === 0);
console.assert(Object.keys(store.cache.get("old")).length === 0);
```

---

## **15.3 Test param serialization**

```js
store.param("doc", async (slug) => ({ slug }), {
  alias: ["slug"],
  key: (doc) => doc.slug,
});

const out = store.serializeParam("slug", { slug: "intro" });

console.assert(out === "intro");
```

---

## **15.4 Test param resolution with a deterministic custom cache**

```js
let loads = 0;
const map = new Map();

store.param("cachedDoc", async (slug) => {
  loads++;
  return { slug };
}, {
  alias: ["cachedSlug"],
  cache: {
    has: (key) => map.has(key),
    get: (key) => map.get(key),
    set: (key, value) => map.set(key, value),
  },
});

await store.resolveParam("cachedSlug", "intro");
await store.resolveParam("cachedSlug", "intro");

console.assert(loads === 1);
```

---

# **16. What Not to Debug as a Store Problem**

Some problems may appear near the store, but are not actually caused by `Store.js`.

## **16.1 DOM does not update**

The store may have updated correctly, but your view layer may not be subscribed.

Check:

```js
console.log(store.cache.get("theme"));
```

If the value is correct, debug the renderer or binding layer.

---

## **16.2 Server rejects remote snapshot**

`Store.js` sends JSON snapshots. If your server rejects them, inspect:

* route path
* method: `PUT`
* headers
* credentials
* request body shape
* CSRF/auth requirements

---

## **16.3 Vault does not protect against script access**

That is not a bug. The vault is encrypted-at-rest protection only.

If hostile script runs while the vault is unlocked, the data is readable from memory.

---

## **16.4 Live sync is not authoritative persistence**

Live sync is patch propagation. Missed events, reconnects, or version drift need a snapshot/bootstrap strategy.

Use remote snapshot persistence for recovery.

---

# **17. Summary**

Most `Store.js` bugs become straightforward once you identify the correct state domain.

## **Debug in this order**

1. **Check routing**

   * Is the key app state or UI state?

2. **Check snapshots**

   * Are you expecting UI state in an app-only snapshot?

3. **Check defaults**

   * Did `clear()` remove seeded values?

4. **Check advanced feature enablement**

   * Is remote sync enabled?
   * Is the vault unlocked?
   * Is RawNode.Live available?

5. **Check option names**

   * Remote sync uses `allow` / `deny`
   * Live sync dependency uses `allowKeys` / `denyKeys`
   * Param config accepts `ttlMs`, but cache write options may expect `ttl`

6. **Check dependency contracts**

   * especially `.has()` on cache-like objects

7. **Check cleanup**

   * unsubscribe cache listeners
   * detach live sync handles
   * lock vaults on sensitive exits

The next chapter focuses on security and safety: what the store protects, what it does not protect, and how to keep persistent, synced, and encrypted state from becoming a liability.

---

Reply: **“Begin Chapter 11”** to continue.
