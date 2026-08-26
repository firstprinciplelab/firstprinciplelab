# **RawNode Reactive — Store.js Documentation**

## **CHAPTER 4 — API Reference: Public Surface**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter documents the **publicly reachable surface** of the exported singleton:

```js
export const store = new GlobalStore();
```

Because `Store.js` exports **one object**, the API reference for this module is really the API reference for that singleton and its intentionally exposed members.

This chapter focuses on the **core public surface** you will touch most often:

* the exported `store` singleton itself
* the routed `store.cache` facade
* the low-level cache properties exposed on `store`
* flash/UI helper methods
* auth/theme/notification helper methods
* the signal bridge via `getAsSignals()`

Advanced areas are introduced here for completeness, but their deep reference is deferred to **Chapter 5**:

* param registration and resolution
* the encrypted vault
* remote snapshot persistence
* live sync

---

# **2. Scope, Status Labels, and Code-Truth Rules**

To keep the reference precise, this chapter uses these labels:

* **✅ Confirmed** — directly supported by the provided `Store.js` code and the dependency behavior visible here
* **⚠️ Needs verification** — `Store.js` expects this surface, but the shared dependency snapshot shows a possible mismatch
* **🧪 Advanced** — intentional surface, but documented in depth in Chapter 5
* **❌ Internal** — reachable at runtime, but clearly not part of the intended public contract

> **Note**
> `Store.js` exposes several raw cache instances created by `createCache()`. Those instances inherit the dependency’s broader cache API. This chapter documents the parts `Store.js` itself establishes or depends on, without drifting into full `create-cache.js` documentation.

---

# **3. Public API Surface Overview**

## **3.1 Primary public surface**

| Member                             | Type                | Purpose                                                | Stable?             | Covered here? |
| ---------------------------------- | ------------------- | ------------------------------------------------------ | ------------------- | ------------- |
| `store`                            | singleton object    | application-wide state coordinator                     | ✅ Confirmed         | Yes           |
| `store.cache`                      | routed cache facade | unified cache-like API over app + UI caches            | ✅ Confirmed         | Yes           |
| `store.appCache`                   | raw cache instance  | persistent app cache                                   | ⚠️ Low-level public | Yes           |
| `store.uiCache`                    | raw cache instance  | non-persistent UI cache                                | ⚠️ Low-level public | Yes           |
| `store.uiKeys`                     | `Set<string>`       | routing policy for UI-only keys                        | ⚠️ Low-level public | Yes           |
| `store.models`                     | raw cache instance  | TTL-backed model cache                                 | ⚠️ Low-level public | Yes           |
| `store.setErrors()`                | method              | replace `errors` flash state                           | ✅ Confirmed         | Yes           |
| `store.setOldInput()`              | method              | replace `old` flash state                              | ✅ Confirmed         | Yes           |
| `store.clearFlash()`               | method              | reset `errors` and `old`                               | ✅ Confirmed         | Yes           |
| `store.login()`                    | method              | set `user`, optionally add welcome notification        | ✅ Confirmed         | Yes           |
| `store.logout()`                   | method              | clear `user`, add logout notification                  | ✅ Confirmed         | Yes           |
| `store.toggleTheme()`              | method              | toggle between `light` and `dark`                      | ✅ Confirmed         | Yes           |
| `store.addNotification()`          | method              | append a transient notification                        | ✅ Confirmed         | Yes           |
| `store.getAsSignals()`             | method              | expose state keys as reactive selectors via `Proxy`    | ✅ Confirmed         | Yes           |
| `store.vault`                      | object              | encrypted-at-rest storage domain                       | 🧪 Advanced         | Chapter 5     |
| `store.param()`                    | method              | register param resolver                                | 🧪 Advanced         | Chapter 5     |
| `store.getParam()`                 | method              | retrieve registered param metadata                     | 🧪 Advanced         | Chapter 5     |
| `store.serializeParam()`           | method              | reverse-transform objects into route-safe param values | 🧪 Advanced         | Chapter 5     |
| `store.resolveParam()`             | method              | resolve raw params into loaded models                  | 🧪 Advanced         | Chapter 5     |
| `store.paramMiddleware()`          | method              | Express-ish middleware adapter                         | 🧪 Advanced         | Chapter 5     |
| `store.enableRemotePersistence()`  | method              | start HTTP snapshot sync                               | 🧪 Advanced         | Chapter 5     |
| `store.disableRemotePersistence()` | method              | stop HTTP snapshot sync                                | 🧪 Advanced         | Chapter 5     |
| `store.pullRemoteSnapshot()`       | method              | manually pull server snapshot                          | 🧪 Advanced         | Chapter 5     |
| `store.pushRemoteSnapshot()`       | method              | manually push server snapshot                          | 🧪 Advanced         | Chapter 5     |
| `store.enableLiveSync()`           | method              | attach RawNode.Live cache sync                         | 🧪 Advanced         | Chapter 5     |

---

## **3.2 Exposed but internal members**

These exist on the instance, but they are not good candidates for app-level code.

| Member                      | Type                         | Why it exists                       | Status     |
| --------------------------- | ---------------------------- | ----------------------------------- | ---------- |
| `store._params`             | `Map`                        | internal canonical param registry   | ❌ Internal |
| `store._paramAliases`       | `Map`                        | internal alias lookup map           | ❌ Internal |
| `store._remote`             | `RemoteSnapshotSync \| null` | internal remote-sync handle         | ❌ Internal |
| `store._ensureDefaults()`   | method                       | constructor helper for default keys | ❌ Internal |
| `store._resolveParamName()` | method                       | canonical-name resolver for params  | ❌ Internal |

> **Warning**
> If your code reaches into underscore-prefixed members, you are depending on implementation details rather than the intended module contract.

---

# **4. The Exported Singleton: `store`**

## **4.1 Signature**

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";
```

Conceptually:

```js
const store = new GlobalStore();
```

No factory is exported from this file.

---

## **4.2 Purpose**

`store` is the application-wide coordinator for:

* durable app state
* ephemeral UI/flash state
* model caching
* auth/theme convenience methods
* notifications
* optional advanced features like param resolution and encrypted storage

---

## **4.3 Parameters**

None.

The instance is created immediately at module evaluation time.

---

## **4.4 Return value**

A singleton `GlobalStore` instance.

---

## **4.5 Import-time side effects**

Importing the module immediately:

* creates `appCache`
* creates `uiCache`
* creates `store.cache`
* creates `store.models`
* creates `store.vault`
* seeds defaults for:

  * `user`
  * `theme`
  * `notifications`
  * `errors`
  * `old`

---

## **4.6 Runtime environment**

**General:** any ES module runtime that can execute the file and its dependencies.

**Full behavior:** browser-leaning. Persistence, broadcast, timers, and crypto-related features depend on the environment and the dependency stack.

---

## **4.7 Example A — Basic import**

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";

console.log(store.cache.get("user"));   // null on a clean start
console.log(store.cache.get("theme"));  // "light" on a clean start
```

---

## **4.8 Example B — Singleton semantics**

```js
import { store as a } from "/resources/assets/js/reactive/core/Store.js";
import { store as b } from "/resources/assets/js/reactive/core/Store.js";

a.cache.set("theme", "dark");

console.log(b.cache.get("theme")); // "dark"
console.log(a === b);              // true
```

---

# **5. `store.cache` — The Routed Cache Facade**

## **5.1 What it is**

`store.cache` is the main cache-like API most application code should use.

It behaves like one cache, but internally routes keys to one of two underlying caches:

* `appCache` for durable state
* `uiCache` for UI-only / flash state

By default, these keys are routed into `uiCache`:

* `notifications`
* `errors`
* `old`

Everything else goes to `appCache`, unless you modify `store.uiKeys`.

---

## **5.2 Routed cache shape**

```js
{
  app,          // raw app cache instance
  ui,           // raw ui cache instance
  uiKeys,       // Set used for routing
  isUiKey,      // helper
  get,
  set,
  del,
  has,
  select,
  subscribe,
  clear,
  serialize,
  hydrate,
  serializeAll
}
```

---

## **5.3 Structural properties**

| Property                   | Type               | Meaning                                   | Notes                           |
| -------------------------- | ------------------ | ----------------------------------------- | ------------------------------- |
| `store.cache.app`          | raw cache instance | direct handle to persistent app cache     | same object as `store.appCache` |
| `store.cache.ui`           | raw cache instance | direct handle to UI-only cache            | same object as `store.uiCache`  |
| `store.cache.uiKeys`       | `Set<string>`      | routing set used by `isUiKey()`           | same set as `store.uiKeys`      |
| `store.cache.isUiKey(key)` | function           | returns whether a key routes to `uiCache` | symbols never count as UI keys  |

### **Signature**

```js
store.cache.isUiKey(key)
```

### **Parameters**

| Parameter | Type | Required | Meaning           |
| --------- | ---- | -------- | ----------------- |
| `key`     | any  | Yes      | the candidate key |

### **Return value**

`boolean`

### **Behavior notes**

* non-symbol keys are coerced with `String(key)` before lookup
* symbol keys always return `false`
* changing `store.uiKeys` immediately changes future routing decisions

---

## **5.4 Core method table**

| Method         | Signature                              | Return value                | Side effects              | Stable?               |
| -------------- | -------------------------------------- | --------------------------- | ------------------------- | --------------------- |
| `get`          | `store.cache.get(key, fallback?)`      | stored value or fallback    | none                      | ✅ Confirmed           |
| `set`          | `store.cache.set(key, value, opts?)`   | the `value` you passed      | writes to routed cache    | ✅ Confirmed           |
| `del`          | `store.cache.del(key)`                 | delegated delete result     | deletes routed entry      | ✅ Confirmed           |
| `has`          | `store.cache.has(key)`                 | delegated existence result  | none                      | ⚠️ Needs verification |
| `select`       | `store.cache.select(key)`              | reactive selector/accessor  | none                      | ✅ Confirmed           |
| `subscribe`    | `store.cache.subscribe(pattern, fn)`   | unsubscribe function        | subscribes to both caches | ✅ Confirmed           |
| `clear`        | `store.cache.clear()`                  | `undefined`                 | clears app + UI caches    | ✅ Confirmed           |
| `serialize`    | `store.cache.serialize(opts?)`         | snapshot object             | none                      | ✅ Confirmed           |
| `hydrate`      | `store.cache.hydrate(snapshot, opts?)` | delegated hydrate result    | hydrates app cache only   | ✅ Confirmed           |
| `serializeAll` | `store.cache.serializeAll()`           | `{ app, ui }` snapshot pair | none                      | ✅ Confirmed           |

---

## **5.5 `store.cache.get(key, fallback?)`**

### **Signature**

```js
store.cache.get(key, fallback)
```

### **Parameters**

| Parameter  | Type |     Default | Meaning                                              | Notes                                                      |
| ---------- | ---- | ----------: | ---------------------------------------------------- | ---------------------------------------------------------- |
| `key`      | any  |           — | state key to read                                    | routed by `uiKeys`                                         |
| `fallback` | any  | `undefined` | value returned only when stored value is `undefined` | `null`, `false`, `0`, and `""` do **not** trigger fallback |

### **Return value**

The current stored value for that key, or `fallback` if the underlying cache returned `undefined`.

### **Side effects**

None.

### **Runtime environment**

General JS runtime.

### **Example A — Fallback only applies to `undefined`**

```js
store.cache.set("user", null);

console.log(store.cache.get("user", "guest"));    // null
console.log(store.cache.get("missing", "guest")); // "guest"
```

### **Example B — UI routing still uses the same API**

```js
store.setErrors({ email: ["Required"] });

console.log(store.cache.get("errors"));
// { email: ["Required"] }
```

---

## **5.6 `store.cache.set(key, value, opts?)`**

### **Signature**

```js
store.cache.set(key, value, opts)
```

### **Parameters**

| Parameter | Type   |     Default | Meaning                                              | Notes                                         |
| --------- | ------ | ----------: | ---------------------------------------------------- | --------------------------------------------- |
| `key`     | any    |           — | state key to write                                   | routed by `uiKeys`                            |
| `value`   | any    |           — | value to store                                       | stored exactly as passed                      |
| `opts`    | object | `undefined` | forwarded to the selected underlying cache’s `set()` | bundled `createCache()` uses `ttl` and `tags` |

### **Confirmed forwarded option fields**

| Option | Type       |                Default | Meaning                           | Notes                                |
| ------ | ---------- | ---------------------: | --------------------------------- | ------------------------------------ |
| `ttl`  | `number`   | selected cache default | per-entry TTL in milliseconds     | supported by bundled `createCache()` |
| `tags` | `string[]` |                   none | dependency-level tagging metadata | supported by bundled `createCache()` |

### **Return value**

The exact `value` you passed in.

### **Side effects**

Writes to either `appCache` or `uiCache`.

### **Runtime environment**

General JS runtime.

> **Warning**
> `store.cache.set()` is **not chainable**. It returns the stored value, not the cache facade.

### **Example A — Durable write**

```js
store.cache.set("theme", "dark");

console.log(store.cache.get("theme")); // "dark"
```

### **Example B — UI-only write**

```js
store.cache.set("errors", { email: ["Required"] });

console.log(store.cache.ui.get("errors"));
// { email: ["Required"] }
```

---

## **5.7 `store.cache.del(key)`**

### **Signature**

```js
store.cache.del(key)
```

### **Parameters**

| Parameter | Type | Required | Meaning       |
| --------- | ---- | -------- | ------------- |
| `key`     | any  | Yes      | key to delete |

### **Return value**

Delegated from the underlying selected cache’s `del()` method.

With the bundled `createCache()` implementation, that delegated result is expected to be a boolean-like delete status.

### **Side effects**

Deletes the key from the currently routed cache.

### **Example A — Delete app state**

```js
store.cache.set("theme", "dark");
console.log(store.cache.del("theme")); // typically true
console.log(store.cache.get("theme")); // undefined
```

### **Example B — Delete UI state**

```js
store.setErrors({ email: ["Required"] });
store.cache.del("errors");

console.log(store.cache.get("errors")); // undefined
```

---

## **5.8 `store.cache.has(key)`**

### **Signature**

```js
store.cache.has(key)
```

### **Parameters**

| Parameter | Type | Required | Meaning      |
| --------- | ---- | -------- | ------------ |
| `key`     | any  | Yes      | key to check |

### **Return value**

Intended to be the delegated existence result from the selected underlying cache.

### **Side effects**

None.

### **Status**

**⚠️ Needs verification**

`Store.js` clearly expects the selected cache instances to expose `.has(key)`. However, the shared `create-cache.js` facade provided alongside this module does not visibly publish `has()` on its returned object. In other words:

* `Store.js` is written as if `has()` exists
* the shared dependency snapshot does not clearly confirm that public method

### **Safe guidance**

* treat `store.cache.has()` as an intended surface
* verify against the exact `create-cache.js` version in your runtime
* when in doubt, fall back to `store.cache.get(key) !== undefined`

### **Example A — Intended usage**

```js
if (store.cache.has?.("theme")) {
  console.log("theme exists");
}
```

### **Example B — Conservative fallback**

```js
const hasTheme = store.cache.get("theme") !== undefined;
console.log(hasTheme);
```

---

## **5.9 `store.cache.select(key)`**

### **Signature**

```js
store.cache.select(key)
```

### **Parameters**

| Parameter | Type | Required | Meaning                   |
| --------- | ---- | -------- | ------------------------- |
| `key`     | any  | Yes      | key to observe reactively |

### **Return value**

A reactive selector/accessor returned by the selected underlying cache.

In practice, you read it by calling it:

```js
const theme = store.cache.select("theme");
console.log(theme());
```

### **Side effects**

None at creation time.

### **Runtime environment**

General JS runtime with the reactive cache dependency.

### **Example A — App-state selector**

```js
const theme = store.cache.select("theme");

console.log(theme()); // "light" or current value
store.toggleTheme();
console.log(theme()); // updated value
```

### **Example B — UI-state selector**

```js
const errors = store.cache.select("errors");

store.setErrors({ email: ["Required"] });
console.log(errors()); // { email: ["Required"] }
```

> **Note**
> Routing is decided when `select()` is called. If you later change `store.uiKeys`, an already-created selector does not automatically move to a different backing cache.

---

## **5.10 `store.cache.subscribe(pattern, fn)`**

### **Signature**

```js
store.cache.subscribe(pattern, fn)
```

### **Parameters**

| Parameter | Type                                          | Required | Meaning                         | Notes                        |
| --------- | --------------------------------------------- | -------- | ------------------------------- | ---------------------------- |
| `pattern` | exact key, glob string, or predicate function | Yes      | selects which events to observe | delegated to both caches     |
| `fn`      | function                                      | Yes      | event callback                  | called for app and UI events |

### **Callback event shapes**

Because the routed cache delegates to the dependency’s `subscribe()` on both backing caches, the callback can receive events like:

| Event type   | Fields                                |
| ------------ | ------------------------------------- |
| `set`        | `{ type: "set", key, value }`         |
| `update`     | `{ type: "update", key, value }`      |
| `delete`     | `{ type: "delete", key, prev }`       |
| `revalidate` | `{ type: "revalidate", key, reason }` |
| `miss`       | `{ type: "miss", key }`               |

### **Return value**

An unsubscribe function.

### **Side effects**

Subscribes once to `appCache` and once to `uiCache`.

### **Example A — Observe everything**

```js
const stop = store.cache.subscribe("*", (event) => {
  console.log(event.type, event.key);
});

store.login({ id: 1, name: "Ada" });
store.setErrors({ email: ["Required"] });

stop();
```

### **Example B — Observe only a key**

```js
const stop = store.cache.subscribe("theme", (event) => {
  console.log("theme event:", event);
});

store.toggleTheme();
stop();
```

> **Note**
> The returned unsubscribe function tries to unsubscribe from both caches and swallows unsubscribe-time errors.

---

## **5.11 `store.cache.clear()`**

### **Signature**

```js
store.cache.clear()
```

### **Parameters**

None.

### **Return value**

`undefined`

### **Side effects**

Clears:

* `appCache`
* `uiCache`

It does **not** clear:

* `store.models`
* `store.vault`

### **Behavior warning**

`clear()` does **not** re-run `_ensureDefaults()`. After clearing, keys like `user`, `theme`, `errors`, and `old` may become `undefined` until you set them again.

### **Example A — Full routed clear**

```js
store.login({ id: 1, name: "Ada" });
store.setErrors({ email: ["Required"] });

store.cache.clear();

console.log(store.cache.get("user"));   // undefined
console.log(store.cache.get("errors")); // undefined
```

### **Example B — Re-seeding manually**

```js
store.cache.clear();

store.cache.set("theme", "light");
store.cache.set("user", null);
store.setErrors({});
store.setOldInput({});
```

---

## **5.12 `store.cache.serialize(opts?)`**

### **Signature**

```js
store.cache.serialize(opts)
```

### **Parameters**

| Parameter | Type   | Default | Meaning                             | Notes                        |
| --------- | ------ | ------: | ----------------------------------- | ---------------------------- |
| `opts`    | object |    `{}` | forwarded to `appCache.serialize()` | only app cache is serialized |

### **Confirmed option fields**

| Option   | Type     | Default | Meaning                                                                | Notes                                |
| -------- | -------- | ------: | ---------------------------------------------------------------------- | ------------------------------------ |
| `filter` | function |    none | keeps only entries for which `filter(key, value, meta)` returns truthy | supported by bundled `createCache()` |

### **Return value**

A snapshot object shaped like:

```js
{
  v: /* version */,
  entries: [
    [key, value, meta],
    // ...
  ]
}
```

### **Side effects**

None.

### **Important behavior**

Only `appCache` is serialized.

UI keys such as `errors`, `old`, and `notifications` are excluded by design.

### **Example A — Serialize app state only**

```js
store.cache.set("theme", "dark");
store.setErrors({ email: ["Required"] });

const snap = store.cache.serialize();

console.log(snap.entries.some(([k]) => k === "theme"));  // true
console.log(snap.entries.some(([k]) => k === "errors")); // false
```

### **Example B — Filter the snapshot**

```js
store.cache.set("theme", "dark");
store.cache.set("user", { id: 1, name: "Ada" });

const snap = store.cache.serialize({
  filter(key) {
    return key === "theme";
  },
});

console.log(snap.entries);
// contains only the theme entry
```

---

## **5.13 `store.cache.hydrate(snapshot, opts?)`**

### **Signature**

```js
store.cache.hydrate(snapshot, opts)
```

### **Parameters**

| Parameter  | Type   | Required | Meaning                              | Notes                                                         |
| ---------- | ------ | -------- | ------------------------------------ | ------------------------------------------------------------- |
| `snapshot` | object | Yes      | snapshot object with `entries` array | forwarded to `appCache.hydrate()`                             |
| `opts`     | any    | No       | forwarded second argument            | bundled `createCache().hydrate()` does not visibly consume it |

### **Return value**

Delegated from `appCache.hydrate(snapshot, opts)`.

With the shared dependency snapshot, the underlying `hydrate()` does not return a meaningful value.

### **Side effects**

Hydrates the **persistent app cache only**.

The UI cache is left unchanged.

### **Example A — Restore app snapshot**

```js
const snap = {
  v: 1,
  entries: [
    ["theme", "dark", {}],
    ["user", { id: 1, name: "Ada" }, {}],
  ],
};

store.cache.hydrate(snap);

console.log(store.cache.get("theme")); // "dark"
console.log(store.cache.get("user"));  // { id: 1, name: "Ada" }
```

### **Example B — UI state survives separate hydration**

```js
store.setErrors({ email: ["Required"] });

store.cache.hydrate({
  v: 1,
  entries: [["theme", "dark", {}]],
});

console.log(store.cache.get("theme"));  // "dark"
console.log(store.cache.get("errors")); // still { email: ["Required"] }
```

---

## **5.14 `store.cache.serializeAll()`**

### **Signature**

```js
store.cache.serializeAll()
```

### **Parameters**

None.

### **Return value**

```js
{
  app: store.appCache.serialize(),
  ui: store.uiCache.serialize(),
}
```

### **Side effects**

None.

### **Purpose**

Debug-oriented full snapshotting of both routed caches.

### **Important limitation**

There is **no matching `hydrateAll()`** helper in `Store.js`.

If you snapshot both caches, restoring both requires using the raw caches directly:

```js
store.appCache.hydrate(full.app);
store.uiCache.hydrate(full.ui);
```

### **Example A — Full debug snapshot**

```js
store.cache.set("theme", "dark");
store.setErrors({ email: ["Required"] });

const full = store.cache.serializeAll();

console.log(Object.keys(full)); // ["app", "ui"]
```

### **Example B — Manual full restore**

```js
const full = store.cache.serializeAll();

store.cache.clear();

store.appCache.hydrate(full.app);
store.uiCache.hydrate(full.ui);
```

---

## **5.15 `store.cache` examples in real use**

### **Example A — One facade, two lifetimes**

```js
store.cache.set("theme", "dark");
store.cache.set("errors", { email: ["Required"] });

console.log(store.cache.app.get("theme"));   // "dark"
console.log(store.cache.ui.get("theme"));    // undefined

console.log(store.cache.app.get("errors"));  // undefined
console.log(store.cache.ui.get("errors"));   // { email: ["Required"] }
```

### **Example B — Identity checks**

```js
console.log(store.cache.app === store.appCache); // true
console.log(store.cache.ui === store.uiCache);   // true
console.log(store.cache.uiKeys === store.uiKeys); // true
```

---

# **6. Low-Level Cache Properties on `store`**

These properties are intentionally exposed, but they are lower-level than `store.cache`.

For most application code, `store.cache` is the safer default.

---

## **6.1 `store.appCache`**

### **Type**

Raw cache instance created by `createCache()`.

### **Default configuration**

| Option       | Value         |
| ------------ | ------------- |
| `maxSize`    | `500`         |
| `ttl`        | `0`           |
| `persist`    | `true`        |
| `persistKey` | `"app_state"` |
| `broadcast`  | `true`        |

### **Purpose**

Holds durable application state.

### **When to use directly**

Only when you intentionally want to bypass routing and operate on the persistent layer itself.

### **Risk**

Using it directly can persist keys that were supposed to stay UI-only.

---

## **6.2 `store.uiCache`**

### **Type**

Raw cache instance created by `createCache()`.

### **Default configuration**

| Option      | Value   |
| ----------- | ------- |
| `maxSize`   | `500`   |
| `ttl`       | `0`     |
| `persist`   | `false` |
| `broadcast` | `false` |

### **Purpose**

Holds non-persistent flash/UI state.

### **When to use directly**

Mostly for debugging or manual restore flows such as restoring the `ui` portion of `serializeAll()`.

---

## **6.3 `store.models`**

### **Type**

Raw cache instance created by `createCache()`.

### **Default configuration**

| Option       | Value            |
| ------------ | ---------------- |
| `maxSize`    | `500`            |
| `ttl`        | `10 * 60 * 1000` |
| `persist`    | `true`           |
| `persistKey` | `"app_models"`   |
| `broadcast`  | `true`           |

### **Purpose**

Dedicated cache for model-like or document-like data, especially param-resolution results.

### **Important distinction**

`store.models` is **not** part of `store.cache`.

That means:

* `store.cache.clear()` does not clear it
* `store.cache.serialize()` does not include it
* `getAsSignals()` does not expose it as unknown state keys

---

## **6.4 `store.uiKeys`**

### **Type**

`Set<string>`

### **Purpose**

Controls which keys route into `uiCache`.

### **Default contents**

```js
new Set(["notifications", "errors", "old"])
```

### **Behavior notes**

* affects future routing decisions
* shared by `store.cache.uiKeys`
* changing it does not migrate existing values between caches

---

## **6.5 Dependency note for raw cache instances**

`store.appCache`, `store.uiCache`, and `store.models` are direct `createCache()` instances. In the provided dependency snapshot, that means they visibly expose methods like:

* `get`
* `peek`
* `set`
* `mutate`
* `invalidate`
* `prefetch`
* `keys`
* `size`
* `clear`
* `resource`
* `subscribe`
* `serialize`
* `hydrate`
* `policy`
* `stats`
* `del`
* `value`
* `info`
* `select`

> **⚠️ Needs verification**
> `Store.js` uses `.has()` on cache instances, but the shared `create-cache.js` facade shown here does not visibly export `has()`. Verify against your exact project version before relying on raw `.has()` calls.

---

## **6.6 Example A — Extending UI-only routing**

```js
store.uiKeys.add("flashBanner");

store.cache.set("flashBanner", { text: "Saved!" });

console.log(store.uiCache.get("flashBanner"));
// { text: "Saved!" }
```

---

## **6.7 Example B — Using `store.models` directly**

```js
store.models.set("doc:getting-started", {
  slug: "getting-started",
  title: "Getting Started",
});

const doc = store.models.get("doc:getting-started");
console.log(doc.title); // "Getting Started"
```

> **Tip**
> Use `store.models` when you want a cache domain that is separate from the main app/UI routing policy.

---

# **7. Flash / UI Helper Methods**

These methods intentionally target the UI/flash portion of state.

---

## **7.1 Helper table**

| Method        | Signature                       | Default arguments | Return value | Side effects                      |
| ------------- | ------------------------------- | ----------------- | ------------ | --------------------------------- |
| `setErrors`   | `store.setErrors(errors = {})`  | `{}`              | `undefined`  | replaces `errors`                 |
| `setOldInput` | `store.setOldInput(input = {})` | `{}`              | `undefined`  | replaces `old`                    |
| `clearFlash`  | `store.clearFlash()`            | none              | `undefined`  | resets `errors` and `old` to `{}` |

---

## **7.2 `store.setErrors(errors = {})`**

### **Signature**

```js
store.setErrors(errors = {})
```

### **Parameters**

| Parameter | Type | Default | Meaning                                | Notes                                    |
| --------- | ---- | ------: | -------------------------------------- | ---------------------------------------- |
| `errors`  | any  |    `{}` | replacement value for the `errors` key | usually an object of validation messages |

### **Return value**

`undefined`

### **Side effects**

Writes `errors` through `store.cache`, which routes it into `uiCache`.

### **Behavior**

This is a **replacement**, not a merge.

### **Example A**

```js
store.setErrors({
  email: ["Email is required."],
});
```

### **Example B**

```js
store.setErrors({});
```

---

## **7.3 `store.setOldInput(input = {})`**

### **Signature**

```js
store.setOldInput(input = {})
```

### **Parameters**

| Parameter | Type | Default | Meaning                             |
| --------- | ---- | ------: | ----------------------------------- |
| `input`   | any  |    `{}` | replacement value for the `old` key |

### **Return value**

`undefined`

### **Side effects**

Writes `old` through `store.cache`, which routes it into `uiCache`.

### **Behavior**

This is a **replacement**, not a merge.

### **Example A**

```js
store.setOldInput({
  email: "ada@example.com",
  name: "Ada",
});
```

### **Example B**

```js
store.setOldInput({});
```

---

## **7.4 `store.clearFlash()`**

### **Signature**

```js
store.clearFlash()
```

### **Parameters**

None.

### **Return value**

`undefined`

### **Side effects**

Sets:

* `errors` to `{}`
* `old` to `{}`

### **Important note**

It does **not** clear `notifications`.

### **Example A — Validation reset**

```js
store.setErrors({ email: ["Required"] });
store.setOldInput({ email: "ada@example.com" });

store.clearFlash();

console.log(store.cache.get("errors")); // {}
console.log(store.cache.get("old"));    // {}
```

### **Example B — Notifications survive**

```js
store.addNotification("Saved.");
store.clearFlash();

console.log(store.cache.get("notifications").length >= 1); // true
```

---

## **7.5 Flash helper usage pattern**

```js
async function submitForm(payload) {
  store.clearFlash();

  const failed = !payload.email;

  if (failed) {
    store.setErrors({ email: ["Email is required."] });
    store.setOldInput(payload);
    return;
  }

  store.addNotification("Form submitted.");
}
```

This is the cleanest built-in flow for:

* validation feedback
* preserving old input
* clearing stale flash state between attempts

---

# **8. Auth, Theme, and Notification Helper Methods**

These are convenience methods, not a complete auth framework.

They exist to centralize common app-level state updates.

---

## **8.1 Helper table**

| Method            | Signature                        | Return value | Side effects                                         | Notes                                            |
| ----------------- | -------------------------------- | ------------ | ---------------------------------------------------- | ------------------------------------------------ |
| `login`           | `store.login(userData)`          | `undefined`  | sets `user`; may add notification                    | notification only when `userData.name` is truthy |
| `logout`          | `store.logout()`                 | `undefined`  | sets `user` to `null`; adds notification             | always adds logout notification                  |
| `toggleTheme`     | `store.toggleTheme()`            | `undefined`  | flips `theme` between `light` and `dark`             | any non-`light` value becomes `light`            |
| `addNotification` | `store.addNotification(message)` | `undefined`  | appends notification; schedules removal in 3 seconds | routed to `uiCache`                              |

---

## **8.2 `store.login(userData)`**

### **Signature**

```js
store.login(userData)
```

### **Parameters**

| Parameter  | Type | Required | Meaning                      |
| ---------- | ---- | -------- | ---------------------------- |
| `userData` | any  | Yes      | replacement value for `user` |

### **Return value**

`undefined`

### **Side effects**

* sets `user` to `userData`
* if `userData && userData.name`, adds notification:

  * `Welcome back, ${userData.name}!`

### **Behavior notes**

* no schema validation is performed
* passing a falsy or oddly shaped value still writes it to `user`

### **Example A — Typical login**

```js
store.login({ id: 1, name: "Ada" });

console.log(store.cache.get("user"));
// { id: 1, name: "Ada" }
```

### **Example B — No-name login**

```js
store.login({ id: 1 });

console.log(store.cache.get("user"));
// { id: 1 }

// no welcome notification is added because `.name` is missing
```

---

## **8.3 `store.logout()`**

### **Signature**

```js
store.logout()
```

### **Parameters**

None.

### **Return value**

`undefined`

### **Side effects**

* sets `user` to `null`
* adds notification:

  * `You have been logged out.`

### **Example A**

```js
store.logout();

console.log(store.cache.get("user")); // null
```

### **Example B — Even if already logged out**

```js
store.cache.set("user", null);
store.logout();

console.log(store.cache.get("user")); // null
```

---

## **8.4 `store.toggleTheme()`**

### **Signature**

```js
store.toggleTheme()
```

### **Parameters**

None.

### **Return value**

`undefined`

### **Side effects**

Reads current `theme` and writes the next value:

* `"light"` → `"dark"`
* anything else → `"light"`

### **Example A — Normal toggle**

```js
store.cache.set("theme", "light");
store.toggleTheme();

console.log(store.cache.get("theme")); // "dark"
```

### **Example B — Non-standard theme normalizes back to light**

```js
store.cache.set("theme", "solarized");
store.toggleTheme();

console.log(store.cache.get("theme")); // "light"
```

---

## **8.5 `store.addNotification(message)`**

### **Signature**

```js
store.addNotification(message)
```

### **Parameters**

| Parameter | Type | Required | Meaning                       | Notes                               |
| --------- | ---- | -------- | ----------------------------- | ----------------------------------- |
| `message` | any  | Yes      | value assigned to `note.text` | typically a string, but not coerced |

### **Return value**

`undefined`

### **Side effects**

* reads current `notifications` array
* appends a new note shaped like:

  ```js
  { id: Date.now(), text: message }
  ```
* schedules automatic removal of that note after **3000 ms**

### **Behavior notes**

* the notification array lives in `uiCache`
* removal happens by filtering on the generated `id`
* `Date.now()` is used as the identifier

> **Warning**
> Because the ID is based on `Date.now()`, notifications created in the same millisecond could theoretically collide and be removed together.

### **Example A — Manual notification**

```js
store.addNotification("Saved successfully.");

console.log(store.cache.get("notifications"));
// [{ id: 1712345678901, text: "Saved successfully." }, ...]
```

### **Example B — Auto-removal**

```js
store.addNotification("Temporary message");

setTimeout(() => {
  console.log(store.cache.get("notifications"));
  // the added note should be gone after roughly 3 seconds
}, 3100);
```

---

## **8.6 Helper methods in combination**

```js
store.login({ id: 7, name: "Lin" });
store.toggleTheme();
store.addNotification("Dashboard ready.");

console.log(store.cache.get("user"));
console.log(store.cache.get("theme"));
console.log(store.cache.get("notifications"));
```

This combination is typical in app-shell boot or post-auth flows.

---

# **9. `store.getAsSignals()` — Signal Bridge**

## **9.1 What it is**

`getAsSignals()` returns a `Proxy` over the store instance.

That proxy behaves like this:

1. symbol property access returns the real property
2. known real store members return the real property or a bound method
3. unknown property names become `store.cache.select(prop)`

This is what makes patterns like `$store.user()` possible.

---

## **9.2 Signature**

```js
store.getAsSignals()
```

### **Parameters**

None.

### **Return value**

A new `Proxy` object wrapping the store.

### **Side effects**

None.

### **Runtime environment**

Requires `Proxy` support.

---

## **9.3 Mental model**

```js
const $store = store.getAsSignals();

$store.login(...)   // real method, bound to store
$store.user()       // selector returned from store.cache.select("user")
$store.errors()     // selector returned from store.cache.select("errors")
```

---

## **9.4 Important behavior rules**

| Rule                           | Meaning                                                                                    |
| ------------------------------ | ------------------------------------------------------------------------------------------ |
| real members win first         | methods like `login`, `logout`, and properties like `cache` are not shadowed by state keys |
| unknown names become selectors | `$store.theme` is not a raw value; it is a selector/accessor                               |
| methods are bound              | extracting a method from the proxy still preserves `this`                                  |
| each call returns a new proxy  | `store.getAsSignals() !== store.getAsSignals()`                                            |

---

## **9.5 Example A — Basic signal-style usage**

```js
const $store = store.getAsSignals();

console.log($store.theme()); // "light"
console.log($store.user());  // null

$store.login({ id: 1, name: "Ada" });
$store.toggleTheme();

console.log($store.user());  // { id: 1, name: "Ada" }
console.log($store.theme()); // "dark"
```

---

## **9.6 Example B — Bound methods survive extraction**

```js
const $store = store.getAsSignals();

const login = $store.login;
login({ id: 1, name: "Ada" });

console.log($store.user());
// { id: 1, name: "Ada" }
```

---

## **9.7 Example C — Name collision behavior**

```js
store.cache.set("toggleTheme", "state-value");

const $store = store.getAsSignals();

console.log(typeof $store.toggleTheme); // "function"
console.log(store.cache.get("toggleTheme")); // "state-value"
```

The real method wins. The state key still exists, but it is not exposed through that colliding proxy property.

---

## **9.8 Example D — Remember to call selectors**

```js
const $store = store.getAsSignals();

console.log(typeof $store.theme); // "function"
console.log($store.theme());      // current theme value
```

> **Tip**
> Think of `$store.someKey` as “a selector function for someKey,” not as “the value itself.”

---

# **10. Common Edge Cases and Best Practices**

## **10.1 Prefer `store.cache` over raw caches**

Use this:

```js
store.cache.set("errors", { email: ["Required"] });
```

Avoid this unless you intentionally want to bypass routing:

```js
store.appCache.set("errors", { email: ["Required"] });
```

The second form can put UI-only state into the persistent app cache.

---

## **10.2 Do not assume `clear()` restores defaults**

After:

```js
store.cache.clear();
```

these may be `undefined`:

* `user`
* `theme`
* `notifications`
* `errors`
* `old`

If you need defaults again, re-seed them manually.

---

## **10.3 `serializeAll()` is for inspection, not a full persistence contract**

It is useful for debugging and custom migration flows, but there is no one-call `hydrateAll()` companion.

---

## **10.4 Do not treat `store.models` as part of `store.cache`**

This is wrong:

```js
store.cache.get("doc:getting-started");
```

if the value was stored in `store.models`.

Use:

```js
store.models.get("doc:getting-started");
```

---

## **10.5 Be careful when changing `uiKeys` after selectors already exist**

```js
const flash = store.cache.select("flashBanner");
store.uiKeys.add("flashBanner");
```

That existing selector was created before the routing change. It does not automatically rebind to the new backing cache.

---

## **10.6 Use optional chaining around `.has()` if your dependency version is uncertain**

Until you verify the exact cache dependency surface in your runtime:

```js
const exists = store.cache.has?.("theme") ?? (store.cache.get("theme") !== undefined);
```

---

# **11. Summary**

The core public surface of `Store.js` is deliberately small and practical:

* **`store`** is the singleton application coordinator
* **`store.cache`** is the main routed cache facade you should reach for first
* **`store.appCache`**, **`store.uiCache`**, **`store.models`**, and **`store.uiKeys`** are exposed power-user surfaces
* **flash helpers** manage `errors` and `old` cleanly
* **auth/theme/notification helpers** centralize common app-state transitions
* **`getAsSignals()`** gives you ergonomic reactive access without losing method calls

This chapter gives you the stable, day-to-day API you are most likely to use.

The next chapter covers the advanced surfaces that make this module especially powerful: param registration and resolution, the encrypted vault, HTTP snapshot sync, and RawNode.Live realtime synchronization.

---

Reply: **“Begin Chapter 5”** to continue.
