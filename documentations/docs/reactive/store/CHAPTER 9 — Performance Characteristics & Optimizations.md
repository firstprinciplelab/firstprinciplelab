# **RawNode Reactive — Store.js Documentation**

## **CHAPTER 9 — Performance Characteristics & Optimizations**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`Store.js` is fast in the places that matter most for ordinary application work, but it is **not** “free” in the simplistic sense of “all store operations are O(1).”

The module sits on top of multiple cache domains, and those cache domains come from a shared reactive cache layer that does more than just store key/value pairs. In practice, that means:

* **reads are usually cheap**
* **writes are more expensive than they first appear**
* **snapshot operations are linear in the number of entries**
* **network, encryption, and serialization dominate advanced features**
* **the best performance wins come from putting the right data in the right state domain**

This chapter explains the real cost model of `Store.js`, including:

* average-case complexity where it is inferable
* hot paths in normal application usage
* memory characteristics
* optimization patterns that match the actual implementation
* anti-patterns that quietly make the store heavier than it needs to be

> **Note**
> Complexity statements in this chapter are based on the code actually used by `Store.js`, especially the shipped `create-cache.js`, `reactive-map.js`, `persistenceidb.js`, and `live-sync-cache.js` dependencies.

---

# **2. The Performance Mental Model**

The easiest way to reason about `Store.js` is to split its work into **four cost classes**.

## **2.1 Cost class A — Cheap key-local reads**

These are the most lightweight operations:

* `store.cache.get(key)`
* `store.cache.select(key)`
* `store.getAsSignals()` property access for unknown keys
* `store.getParam(name)`
* `store.serializeParam(name, value)` in the simple primitive/object-key path

These are generally **average-case O(1)** or very close to it.

---

## **2.2 Cost class B — Domain-sized writes**

A write to one key is not just “set one key.”

With the shipped reactive cache dependency, every mutation also rebuilds structural reactive state for that cache domain, including arrays of:

* keys
* values
* entries

That means a single write to a cache domain behaves more like:

## **“O(size of that cache domain)”**

than pure constant time.

This is the most important performance fact in the whole chapter.

---

## **2.3 Cost class C — Snapshot work**

These operations are explicitly snapshot-sized:

* `store.cache.serialize()`
* `store.cache.serializeAll()`
* `store.cache.hydrate(...)`
* `store.vault.saveNow()`
* `store.pullRemoteSnapshot()`
* `store.pushRemoteSnapshot()`

These costs scale with:

* number of entries
* payload size
* JSON work
* encryption/compression work
* network work

---

## **2.4 Cost class D — Background overhead**

Even when you are not actively calling methods, the store has background behavior from the shared cache layer:

* sweep timers
* focus/visibility/online listeners
* persistence restore
* optional persistence saves
* optional cross-tab broadcast
* optional remote sync listeners/timers
* optional live sync listeners
* notification removal timers

So the cost model is not only about “what one method call does.” It is also about **what the module keeps alive after import**.

---

## **2.5 Visual summary**

```text
cheap path
  get/select/$store.key()
      |
      v
  average O(1)

write path
  set/del/helper methods
      |
      v
  update cache entry
  + rebuild structural signals for that cache domain
  + maybe schedule persistence
  + maybe broadcast cross-tab
      |
      v
  roughly O(n_domain)

snapshot/sync path
  serialize/hydrate/vault save/remote push/pull
      |
      v
  iterate entries + encode/decode + maybe crypto/network
      |
      v
  O(n_entries + payload_size)
```

---

# **3. Cost Model by Public Surface**

## **3.1 Core store operations**

The table below uses these symbols:

* **`n_app`** = number of entries in the persistent app cache
* **`n_ui`** = number of entries in the UI cache
* **`n_models`** = number of entries in the model cache
* **`n_vault`** = number of entries in the in-memory vault cache
* **`m_notes`** = number of notifications currently in the array

### **Core operation table**

| Operation                        | Approximate cost                            | What dominates the cost                               | Notes                                          |
| -------------------------------- | ------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------- |
| `store.cache.get(key)`           | average **O(1)**                            | routed key pick + underlying Map-backed lookup        | app/UI routing itself is constant-time-ish     |
| `store.cache.select(key)`        | average **O(1)**                            | routed key pick + per-key signal lookup               | selector creation is cheap                     |
| `store.cache.set(key, value)`    | roughly **O(n_app)** or **O(n_ui)**         | underlying cache mutation + structural signal rebuild | write cost depends on destination cache domain |
| `store.cache.del(key)`           | roughly **O(n_app)** or **O(n_ui)**         | delete + structural signal rebuild                    | same domain-size rule as set                   |
| `store.cache.clear()`            | **O(n_app + n_ui)**                         | clear both caches and reset signals                   | clear is full-domain work                      |
| `store.cache.serialize()`        | **O(n_app)**                                | iterate snapshot entries                              | app cache only                                 |
| `store.cache.serializeAll()`     | **O(n_app + n_ui)**                         | snapshot both caches                                  | debug-oriented                                 |
| `store.cache.hydrate(snapshot)`  | **O(n_snapshot + n_app_after)**             | sliced restore + final structural rebuild             | app cache only                                 |
| `store.login(userData)`          | roughly **O(n_app)** plus notification cost | user write, plus possible notification append         | welcome note only when `userData.name` exists  |
| `store.logout()`                 | roughly **O(n_app + n_ui + m_notes)**       | user clear + notification append                      | notification makes it more than a single write |
| `store.toggleTheme()`            | roughly **O(n_app)**                        | one app-cache write                                   | binary light/dark toggle                       |
| `store.setErrors(errors)`        | roughly **O(n_ui)**                         | one UI-cache write                                    | replacement, not merge                         |
| `store.setOldInput(input)`       | roughly **O(n_ui)**                         | one UI-cache write                                    | replacement, not merge                         |
| `store.clearFlash()`             | roughly **O(n_ui)** twice                   | two UI-cache writes                                   | resets `errors` and `old` separately           |
| `store.addNotification(message)` | roughly **O(m_notes + n_ui)**               | array copy/filter work + UI-cache write               | one removal timer per notification             |

---

## **3.2 Param-system operations**

| Operation                                       | Approximate cost                               | What dominates the cost                           | Notes                                        |
| ----------------------------------------------- | ---------------------------------------------- | ------------------------------------------------- | -------------------------------------------- |
| `store.param(name, loader, opts)`               | **O(a)**                                       | alias registration count `a`                      | registration itself is cheap                 |
| `store.getParam(name)`                          | average **O(1)**                               | alias map lookup + param map lookup               | read-only lookup path                        |
| `store.serializeParam(name, value)`             | usually **O(1)**                               | map lookup + primitive checks + optional `key()`  | user-provided serializer can cost more       |
| `store.resolveParam(name, raw, ctx)` cache hit  | usually **O(1)** plus validation               | alias lookup, `where`, cache key, cache hit check | assumes cache hit APIs are constant-time-ish |
| `store.resolveParam(name, raw, ctx)` cache miss | dominated by loader                            | async fetch/load path + optional cache write      | write cost depends on chosen cache           |
| `store.paramMiddleware(...)`                    | same as `resolveParam()` plus request mutation | model resolution + `req` writes                   | middleware wrapper overhead itself is tiny   |

> **Important**
> Param resolution cost depends heavily on which cache you choose. Using the built-in `store.models` cache is heavier than using a tiny custom `Map`-style cache because `store.models` also pays the shared cache layer’s structural, persistence, and broadcast costs.

---

## **3.3 Vault, remote sync, and live sync operations**

| Operation                                | Approximate cost                       | What dominates the cost                        | Notes                                         |
| ---------------------------------------- | -------------------------------------- | ---------------------------------------------- | --------------------------------------------- |
| `store.vault.unlock(secret)`             | **O(payload + n_vault_after)**         | PBKDF2/AES setup, decode/decrypt, hydrate      | unlock is front-loaded work                   |
| `store.vault.saveNow()`                  | **O(n_vault + payload_size)**          | serialize + encode + encrypt + IndexedDB write | whole-snapshot persistence                    |
| `store.vault.lock()`                     | **O(n_vault)** when clearing memory    | cache clear + listener removal                 | `clearMemory: false` is cheaper but less safe |
| `store.vault.wipe()`                     | `lock()` cost + persistence clear cost | memory clear + IndexedDB clear                 | broader than a single-key delete              |
| `store.enableRemotePersistence()`        | **O(1)** immediate setup               | object creation, listener/timer setup          | startup pull is async                         |
| `store.pullRemoteSnapshot()` `"replace"` | **O(n_remote + n_app_after)**          | fetch, JSON parse, filtered hydrate            | batched/sliced restore path                   |
| `store.pullRemoteSnapshot()` `"merge"`   | can approach **O(n_remote * n_app)**   | per-entry `has`/`set` loop                     | materially heavier for large pulls            |
| `store.pushRemoteSnapshot()`             | **O(n_app + payload_size)**            | serialize + JSON stringify + network           | app cache only                                |
| `store.enableLiveSync()`                 | **O(1)** setup                         | room listener + cache subscription             | returned handle must be managed               |
| one live-synced local patch              | usually **O(1)** plus emit cost        | event packaging + room emit                    | patch volume matters more than key count      |
| one live-synced remote patch apply       | roughly destination write cost         | remote patch + local cache write               | remote `set` still pays local write cost      |

---

## **3.4 A crucial write-cost footnote**

It is tempting to describe cache writes as O(1) because the underlying storage uses `Map`.

That would be incomplete.

The shipped reactive map rebuilds structural arrays after each mutation, so practical write cost is tied to **the number of entries in that cache domain**, not only to the one key being written.

This is why cache-domain sizing matters so much in `Store.js`.

---

# **4. What Actually Gets Hot in Real Applications**

## **4.1 Ordinary reads are cheap**

The best-performing usage pattern in the whole module is:

* read one key
* observe one key
* update only when necessary

Good examples:

```js
const theme = store.cache.select("theme");
const user = store.cache.select("user");

console.log(theme());
console.log(user());
```

and:

```js
const $store = store.getAsSignals();
console.log($store.theme());
```

These paths are lightweight because they rely on per-key lookup and per-key signal access.

---

## **4.2 Writes are where the real work begins**

A single write to:

```js
store.cache.set("theme", "dark");
```

does not just store `"dark"`.

On the destination cache domain it also triggers structural bookkeeping that updates cache-wide reactive arrays such as:

* keys
* values
* entries
* size

That makes writes scale with the size of the target cache domain.

### **Practical implication**

A small `uiCache` is cheap to mutate repeatedly.
A large `appCache` is more expensive to mutate repeatedly.
A large `models` cache can become costly if you treat it like a fast scratchpad.

---

## **4.3 UI-only routing is a real optimization, not just a semantic nicety**

This is one of the best performance features in `Store.js`:

```js
store.uiKeys.add("sidebarOpen");
store.cache.set("sidebarOpen", true);
```

Why it helps:

* UI-only writes stay out of the persistent app cache
* they avoid app-cache cross-tab broadcast
* they avoid app-cache persistence snapshots
* they keep the high-churn domain smaller

This is both a **correctness win** and a **performance win**.

---

## **4.4 Notifications are intentionally simple, but not built for high-volume feeds**

`store.addNotification(message)` is elegant, but its data structure is an array.

That means each append does:

* current array read
* array spread copy
* one UI-cache write

And each timed removal does:

* current array read
* `filter(...)`
* one UI-cache write

So notification cost grows with the number of active notifications.

### **Practical implication**

For small toast queues, this is perfectly fine.
For high-frequency event feeds, it is the wrong abstraction.

> **Best practice**
> Use the built-in notification helper for UI toasts and small notice queues, not for chat logs, activity streams, or event firehoses.

---

## **4.5 Param resolution hot paths depend on the chosen cache**

The param system itself is lightweight.

The expensive part is usually one of these:

* the loader function
* the cache you choose
* repeated miss paths
* unnecessarily heavy cache writes

A resolver backed by a tiny custom cache can be very cheap:

```js
const map = new Map();
const cache = {
  has: (k) => map.has(k),
  get: (k) => map.get(k),
  set: (k, v) => map.set(k, v),
};
```

A resolver backed by `store.models` is more capable, but also heavier because `store.models` is:

* persisted
* cross-tab broadcast
* TTL-managed
* structurally reactive

### **Practical implication**

Use `store.models` when the data deserves that treatment.
Use a tiny custom cache when you only want fast in-memory reuse.

---

## **4.6 Snapshot paths are intentionally linear**

These operations are supposed to walk the whole snapshot:

* `serialize()`
* `serializeAll()`
* vault save
* remote push
* remote pull
* hydrate

There is nothing wrong with that. The trick is to call them at the right times, not constantly.

---

# **5. Hidden Background Work and Idle Overhead**

A lot of `Store.js` performance discussion misses the background layer.

This module creates several long-lived cache instances immediately at import time:

* `appCache`
* `uiCache`
* `models`
* `vault.cache`

That matters because the shared cache dependency brings along timers and listeners.

---

## **5.1 Import-time background overhead**

### **What exists immediately after import**

| Background item                           | How many with default `Store.js` construction? | Notes                        |
| ----------------------------------------- | ---------------------------------------------- | ---------------------------- |
| sweep timers                              | **4**                                          | one per cache instance       |
| `visibilitychange` listeners              | **4**                                          | one per cache instance       |
| `focus` listeners                         | **4**                                          | one per cache instance       |
| `online` listeners                        | **4**                                          | one per cache instance       |
| persisted-cache restore attempts          | **2**                                          | `appCache` and `models` only |
| cross-tab broadcast-enabled cache domains | **2**                                          | `appCache` and `models`      |

### **Default sweep cadence**

| Cache domain  | Default TTL  | Sweep interval behavior    |
| ------------- | ------------ | -------------------------- |
| `appCache`    | `0`          | about every **5 seconds**  |
| `uiCache`     | `0`          | about every **5 seconds**  |
| `models`      | `10 minutes` | about every **10 seconds** |
| `vault.cache` | `0`          | about every **5 seconds**  |

> **Note**
> These timers come from the shared reactive cache dependency. `Store.js` itself does not create them directly, but it does create the cache instances that arm them.

---

## **5.2 Focus/online listeners are not free**

Each cache instance also registers default focus/visibility/online listeners through the cache dependency.

Those listeners invalidate the cache domain, which means their runtime cost scales with the number of entries in that domain.

### **Practical implication**

Large cache domains increase the cost of “ambient” lifecycle events such as:

* tab focus
* tab visibility changes
* reconnect events

That is another reason to keep the durable app cache and model cache intentional rather than oversized.

---

## **5.3 Feature-specific runtime overhead**

### **Vault**

When unlocked, the vault adds:

* one cache subscription
* throttled save scheduling on changes
* encryption/encoding work on persistence

### **Remote snapshot sync**

When enabled, it can add:

* one cache subscription
* one throttle timer path
* one interval timer if `pushIntervalMs > 0`
* startup network pull if `pullOnStart !== false`

### **Live sync**

Each attached session adds:

* one room event listener
* one cache subscription
* outgoing patch emissions for local changes

### **Notifications**

Each call to `addNotification()` adds one `setTimeout(...)`.

---

# **6. Memory Characteristics**

Performance is not only about CPU time. `Store.js` also has very real memory behavior.

## **6.1 Cache storage is bounded, but that is not the whole story**

The constructor sets these entry caps:

| Domain        | Max size |
| ------------- | -------: |
| `appCache`    |    `500` |
| `uiCache`     |    `500` |
| `models`      |    `500` |
| `vault.cache` |    `200` |

That gives you LRU-style entry limits at the storage level.

---

## **6.2 Structural arrays duplicate references**

The shared reactive map maintains structural signals for:

* all keys
* all values
* all entries
* size

That means each cache domain stores more than just its main `Map`.

In memory terms, large cache domains also keep array views of the same domain.

### **Practical implication**

A cache with 400 entries is not just “400 map entries.” It also has cache-wide structural arrays that are rebuilt on each mutation.

This is one of the reasons write cost is linear and memory overhead is higher than a bare `Map`.

---

## **6.3 Per-key signals are sticky**

The shared reactive map visibly keeps per-key signals in a `Map`.

On delete and clear, those signals are set back to `undefined`, but they are not visibly removed from that signal registry.

### **Practical implication**

If your app continuously creates **many unique one-off keys**, the number of signal objects created over the lifetime of the app can grow even if the entry store later evicts or deletes those keys.

This is especially important for:

* unbounded dynamic cache keys
* ever-changing param cache keys
* temporary keys derived from timestamps or UUIDs
* using the store as a log or append-only record list

> **Best practice**
> Reuse stable key shapes when possible. Avoid treating cache keys like disposable event IDs.

---

## **6.4 Snapshots create additional temporary memory pressure**

These operations temporarily duplicate data into snapshot payloads:

* `serialize()`
* `serializeAll()`
* `vault.saveNow()`
* `pushRemoteSnapshot()`
* remote pull JSON parsing
* hydrate workflows

In plain terms:

* the live cache exists
* then the snapshot object exists
* then JSON string payloads may exist
* then encryption/compression buffers may exist

The larger the domain, the more obvious this becomes.

---

## **6.5 Vault payloads are heavier by design**

The vault persistence path can include:

* serialization
* optional compression
* encryption
* chunking in IndexedDB storage

That is exactly what you want for encrypted-at-rest state, but it is a heavier memory and CPU path than ordinary app-cache persistence.

---

## **6.6 Notification arrays copy on each change**

Notifications are stored as arrays, so each append/removal creates a new array.

That is good for immutability-style updates, but it also means:

* more allocations
* more garbage collection pressure
* more work as the notification list grows

Again, fine for small UI toasts. Not ideal for high-volume streams.

---

# **7. Optimization Patterns That Match the Real Code**

## **7.1 Route high-churn state into `uiCache` early**

This is the single most valuable optimization available in normal application code.

```js
[
  "sidebarOpen",
  "wizardStep",
  "toastQueue",
  "dialogState",
].forEach((key) => store.uiKeys.add(key));
```

### **Why this helps**

* keeps hot writes out of `appCache`
* avoids app-cache persistence snapshots
* avoids app-cache cross-tab broadcast
* keeps `appCache` structurally smaller

---

## **7.2 Reuse one `$store` proxy per module or component**

This is good:

```js
const $store = store.getAsSignals();

function render() {
  console.log($store.theme());
}
```

This is wasteful in hot render paths:

```js
function render() {
  const $store = store.getAsSignals();
  console.log($store.theme());
}
```

### **Why**

`getAsSignals()` creates a new `Proxy` every time you call it.

The proxy itself is not huge, but recreating it on every render or every event loop turn is unnecessary churn.

---

## **7.3 Prefer narrow subscriptions over global `"*"` subscriptions**

This is cheap and targeted:

```js
const stop = store.cache.subscribe("theme", (event) => {
  console.log(event);
});
```

This is broader and usually noisier:

```js
const stop = store.cache.subscribe("*", renderEverything);
```

### **Why**

The routed cache subscribes to both app and UI caches, so `"*"` subscribers can become a bottleneck if they trigger large rerenders on every store event.

> **Best practice**
> Use per-key selectors or narrow subscriptions whenever you can.

---

## **7.4 Use hydrate-style bulk restore instead of one `set()` per entry**

For large imports, this:

```js
store.appCache.hydrate(snapshot);
```

is better than:

```js
for (const [key, value, meta] of snapshot.entries) {
  store.appCache.set(key, value, meta);
}
```

### **Why**

The underlying restore path applies entries and then rebuilds structural state at the end, while repeated `set()` calls rebuild structural state on every entry.

This is one of the reasons remote `"replace"` can be faster than remote `"merge"` for large snapshots.

---

## **7.5 Prefer `"replace"` over `"merge"` for large remote pulls**

For very large remote snapshots:

```js
store.enableRemotePersistence({
  strategy: "replace",
});
```

can be materially cheaper than:

```js
store.enableRemotePersistence({
  strategy: "merge",
});
```

### **Why**

* `"replace"` delegates to `hydrate(...)`
* `"merge"` loops over remote entries and calls `set()` per missing key

With the shipped cache dependency, repeated `set()` calls are expensive because each one rebuilds structural arrays.

> **Practical rule**
> Use `"merge"` for conservative bootstrap semantics. Use `"replace"` when snapshot size is large and you care about bulk-restore efficiency more than “only fill missing keys” behavior.

---

## **7.6 Batch vault writes logically, then save once**

This is better:

```js
await store.vault.unlock(secret);

store.vault.set("token", "abc123");
store.vault.set("refreshToken", "xyz789");
store.vault.set("deviceId", "dev-1");

await store.vault.saveNow();
```

than this:

```js
await store.vault.unlock(secret);

store.vault.set("token", "abc123");
await store.vault.saveNow();

store.vault.set("refreshToken", "xyz789");
await store.vault.saveNow();
```

### **Why**

`saveNow()` serializes and persists the **whole vault snapshot** each time.

---

## **7.7 Keep remote snapshot allow-lists narrow**

This is a strong production default:

```js
store.enableRemotePersistence({
  allow: ["user", "theme"],
});
```

### **Why**

Smaller snapshots mean:

* cheaper serialize/stringify work
* smaller network payloads
* cheaper remote merge/filter passes
* less server-side state complexity

---

## **7.8 Keep live sync even narrower**

This is better:

```js
const live = store.enableLiveSync({
  room: "prefs",
  allowKeys: ["theme"],
});
```

than syncing a large mixed app-state surface.

### **Why**

Live sync is patch-oriented. Small, stable key sets are where it shines.

---

## **7.9 Use a custom param cache when persistence is unnecessary**

If your route-model cache does not need:

* persistence
* broadcast
* reactive structural state
* TTL management

then a tiny custom cache can be cheaper than `store.models`.

```js
const map = new Map();

const paramCache = {
  has: (k) => map.has(k),
  get: (k) => map.get(k),
  set: (k, v) => map.set(k, v),
};

store.param("doc", async (slug) => fetchDoc(slug), {
  alias: ["slug"],
  cache: paramCache,
});
```

### **Why**

The param system only needs `has`, `get`, and `set` for its core caching behavior.

---

# **8. Avoid This List**

These are the patterns most likely to make `Store.js` slower than necessary.

## **8.1 Using `addNotification()` for event streams**

Bad fit for:

* logs
* chat messages
* analytics events
* rapid-fire activity feeds

Use a dedicated domain structure instead.

---

## **8.2 Recreating `$store` in hot render loops**

Bad pattern:

```js
function render() {
  const $store = store.getAsSignals();
  // ...
}
```

Reuse one proxy instead.

---

## **8.3 Using global `"*"` subscriptions to rerender the entire app**

This is easy to write and easy to regret.

Prefer fine-grained subscriptions and selectors.

---

## **8.4 Pulling large remote snapshots in `"merge"` mode repeatedly**

Large merge pulls pay repeated per-entry write costs.

For big snapshot restores, bulk hydrate is usually friendlier.

---

## **8.5 Calling `saveNow()` or `pushRemoteSnapshot()` inside tight loops**

These methods serialize whole snapshots. Calling them after every tiny change defeats built-in throttling and multiplies full-snapshot work.

---

## **8.6 Treating `store.models` like a high-frequency scratch buffer**

`store.models` is a capable cache, but it is not a zero-overhead scratchpad.

It is a better fit for:

* reusable route/model data
* document caches
* cross-tab-persistent model state

than for:

* rapidly changing temporary computation results

---

## **8.7 Generating endless unique keys**

Bad examples:

* timestamp-based cache keys for every event
* UUID-per-render keys
* route-model keys that are never reused
* using the store as a log stream

This can cause signal-object growth over the lifetime of the app.

---

## **8.8 Making the durable app cache hold transient UI noise**

Putting hot UI toggles in `appCache` means they pay:

* structural write cost
* persistence scheduling
* broadcast overhead

when they could have stayed local and lightweight in `uiCache`.

---

# **9. Recommended Performance Presets**

## **9.1 General app shell**

| Goal                           | Recommended choice                             |
| ------------------------------ | ---------------------------------------------- |
| durable identity + preferences | keep in `appCache` through `store.cache`       |
| transient panels/modals        | add keys to `store.uiKeys` early               |
| reactive reads                 | use selectors or one reused `$store`           |
| notifications                  | keep the built-in helper for small toast usage |

---

## **9.2 Form-heavy application**

| Goal                      | Recommended choice                                    |
| ------------------------- | ----------------------------------------------------- |
| validation state          | use `errors` and `old`                                |
| frequent UI changes       | keep them in `uiCache`                                |
| avoid whole-app rerenders | subscribe to specific keys or use per-field selectors |
| flash reset               | use `clearFlash()` only when needed, not continuously |

---

## **9.3 Route-model-heavy docs or catalog app**

| Goal                                                    | Recommended choice                     |
| ------------------------------------------------------- | -------------------------------------- |
| reusable loaded docs                                    | use `store.models`                     |
| extremely hot resolver traffic without persistence need | use a small custom cache               |
| URL round-tripping                                      | always provide `key()` in param config |
| large restore flows                                     | prefer hydrate-style restore paths     |

---

## **9.4 Sync-heavy dashboard**

| Goal                        | Recommended choice                                           |
| --------------------------- | ------------------------------------------------------------ |
| remote snapshot continuity  | narrow `allow` list                                          |
| realtime preference sync    | narrow `allowKeys` list                                      |
| avoid stacked live sessions | hold and detach the returned handle                          |
| reduce network churn        | keep `pushThrottleMs` reasonable and avoid manual push loops |

---

## **9.5 Sensitive local state**

| Goal                           | Recommended choice                                         |
| ------------------------------ | ---------------------------------------------------------- |
| encrypted-at-rest values       | use `store.vault`                                          |
| fewer expensive snapshot saves | batch writes, then `saveNow()` once                        |
| smaller vault payloads         | keep only sensitive essentials in the vault                |
| logout hygiene                 | `lock({ clearMemory: true })` or `wipe()` when appropriate |

---

# **10. Measuring and Debugging Performance**

`Store.js` does not expose one monolithic performance dashboard, but the raw cache instances created by the shared cache factory do expose useful diagnostics.

## **10.1 What you can inspect**

These raw cache surfaces are helpful:

* `store.appCache.info()`
* `store.uiCache.info()`
* `store.models.info()`
* `store.appCache.stats`
* `store.models.stats`

Example:

```js
console.log(store.appCache.info());
// { size: <number>, keys: [...] }

console.log(store.appCache.stats.hits());
console.log(store.appCache.stats.misses());
console.log(store.appCache.stats.inflight());
```

> **Note**
> These diagnostics belong to the raw cache instances, not to the routed `store.cache` facade.

---

## **10.2 Good things to watch in development**

### **App-cache size**

If `store.appCache.info().size` keeps rising with UI-only concerns, routing is probably wrong.

### **Model-cache churn**

If `store.models` grows fast but entries are rarely reused, a lighter custom cache may be better.

### **Notification volume**

If the notification array is constantly large, the built-in helper is doing work it was never meant to do.

### **Remote snapshot payload size**

If pushes feel heavy, inspect how many keys are actually being serialized.

### **Vault payload size**

If unlock or save feels slow, the vault likely holds too much non-essential data.

---

## **10.3 A practical debugging snippet**

```js
function logStoreHealth() {
  console.log("app", store.appCache.info());
  console.log("ui", store.uiCache.info());
  console.log("models", store.models.info());

  console.log("app hits:", store.appCache.stats.hits());
  console.log("app misses:", store.appCache.stats.misses());
  console.log("models hits:", store.models.stats.hits());
  console.log("models misses:", store.models.stats.misses());
}

logStoreHealth();
```

This is a simple way to spot:

* oversized domains
* unexpected cache misses
* a model cache that is working hard but not helping much

---

# **11. Summary**

`Store.js` performs best when you lean into its design instead of fighting it.

## **The main truths to remember**

### **Reads are usually cheap**

Key lookups and selectors are the happy path.

### **Writes are domain-sized**

Because the underlying reactive cache rebuilds structural state on mutation, write cost scales with the size of the target cache domain.

### **Snapshots are intentionally linear**

Serialization, hydration, vault persistence, and remote sync all scale with snapshot size and payload size.

### **The biggest win is correct state placement**

Putting high-churn UI state in `uiCache` is both semantically correct and materially faster.

### **Bulk restore beats repeated `set()`**

Hydrate-style paths are better for large imports and remote snapshot restore.

### **Advanced features should stay narrow**

Small allow-lists, small vault payloads, and small live-sync surfaces produce the best results.

### **Unbounded dynamic keys are a hidden memory trap**

Stable key design matters.

The next chapter moves from runtime cost to failure handling and diagnosis: how to debug the store effectively, what symptoms usually mean, and how to recover from the most common misconfigurations and edge cases.

---

Reply: **“Begin Chapter 10”** to continue.
