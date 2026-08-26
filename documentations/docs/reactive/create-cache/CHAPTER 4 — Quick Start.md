# **RawNode Reactive Create Cache — `create-cache.js` Documentation**

## **CHAPTER 4 — Quick Start**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Quick Start Goals**

This chapter gets you productive fast with **RawNode Reactive Create Cache**—without needing to understand every feature yet.

By the end of this chapter, you will be able to:

* Create a cache with sane defaults
* Store and read values (`set()` / `get()`)
* Reactively observe cached values (`select()` + `effect()`)
* Prefetch remote data with **deduped** requests (`prefetch()`)
* Use the **SWR resource wrapper** (`resource()`) for “fetch + cache + status”
* Serialize on the server and hydrate on the client (`serialize()` / `hydrate()`)
* Add lightweight instrumentation with plugins (zero risk, errors swallowed)

> Note
> If you haven’t read **Chapter 3 — Mental Model**, you can still use everything here.
> When you want deeper understanding (TTL/SWR/LRU/persistence/cross-tab), Chapter 3 is the map.

---

# **2. Minimal Setup (Browser ESM)**

The module exports both:

* **Named export**: `createCache`
* **Default export**: `createCache`

### **2.1 Browser ESM example (copy/paste)**

```html
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Create Cache — Quick Start</title>
  </head>
  <body>
    <pre id="out"></pre>

    <script type="module">
      import createCache from "./resources/assets/js/reactive/libs/create-cache.js";
      import { effect } from "./resources/assets/js/reactive/libs/reactivity.js";

      const out = document.querySelector("#out");
      const log = (...args) => (out.textContent += args.join(" ") + "\n");

      const cache = createCache({ ttl: 5_000, swr: 15_000 });

      cache.set("greeting", "hello");
      log("get(greeting):", cache.get("greeting")); // hello

      // Reactive read of a single key:
      const greeting = cache.select("greeting");
      effect(() => {
        log("reactive greeting =", greeting());
      });

      cache.set("greeting", "hello again"); // triggers effect
    </script>
  </body>
</html>
```

**Expected behavior**

* `cache.set()` stores a value under a key.
* `cache.get()` reads it.
* `cache.select(key)` returns a **signal-like getter** for that key.
* Updating the key triggers any effects that read `select(key)()`.

> Tip
> Prefer `null` over `undefined` for “intentionally empty” values.
> This cache treats `undefined` as “not present” in several places, which can blur “stored undefined” vs “missing”.

---

# **3. The Smallest Useful Cache (set/get/clear)**

### **3.1 Minimal usage**

```js
import createCache from "./resources/assets/js/reactive/libs/create-cache.js";

const cache = createCache();

cache.set("user:1", { id: 1, name: "Ada" });

console.log(cache.get("user:1"));      // => { id: 1, name: "Ada" }
console.log(cache.peek("user:1"));     // => same value (but doesn't touch LRU)

cache.clear(); // clears memory and internal meta tracking
console.log(cache.get("user:1"));      // => undefined
```

### **3.2 What you should know immediately**

* `get(key)` is the “normal read”.
* `peek(key)` reads via the per-key signal (`rx.select(key)()`) and **does not bump LRU recency**.
* `clear()` clears:

  * the underlying reactive store
  * internal meta (`expiresAt`, estimated bytes)
  * the `bytes` counter signal

> Note
> `clear("expired")` exists too (see Chapter 5). On startup, `createCache()` will call `clear("expired")` automatically unless `evictOnInit: false`.

---

# **4. Reactive Reads With `select()` (Key-as-a-Signal)**

A major “aha” of this module is: **cache entries are reactive primitives**.

### **4.1 Observe a key reactively**

```js
import createCache from "./resources/assets/js/reactive/libs/create-cache.js";
import { effect } from "./resources/assets/js/reactive/libs/reactivity.js";

const cache = createCache();

const profile = cache.select("profile");

effect(() => {
  // This reruns whenever the cached value changes.
  console.log("profile changed:", profile());
});

cache.set("profile", { id: 1, name: "Ada" });
cache.set("profile", { id: 1, name: "Ada Lovelace" });
cache.del("profile"); // legacy alias -> underlying delete
```

### **4.2 `select()` vs `get()` in practice

Use:

* `select(key)` when:

  * you want reactive UI updates
  * you want to bind cached state into an effect/view
* `get(key)` when:

  * you want a synchronous “read-through” value (e.g. inside a handler)
  * you want the LRU touch behavior

> Warning
> In this implementation, `get(key)` only counts as a “hit” when the returned value is **not** `undefined`.
> If you store `undefined`, it will behave like a miss.

---

# **5. Fetch + Cache With `prefetch()` (Deduped Requests)**

`prefetch()` is the “fetch it now, store it, and dedupe repeated calls” tool.

### **5.1 Minimal prefetch**

```js
import createCache from "./resources/assets/js/reactive/libs/create-cache.js";

const cache = createCache({ ttl: 60_000 });

await cache.prefetch("todos", async () => {
  const res = await fetch("/api/todos");
  if (!res.ok) throw new Error("todos_fetch_failed");
  return res.json();
});

console.log("todos:", cache.get("todos"));
```

### **5.2 Deduping: two calls, one network request**

Within `dedupeInterval` (default **200ms**), multiple prefetches for the same key return the same Promise.

```js
const cache = createCache({ dedupeInterval: 250 });

const p1 = cache.prefetch("user:1", () => fetch("/api/user/1").then(r => r.json()));
const p2 = cache.prefetch("user:1", () => fetch("/api/user/1").then(r => r.json()));

console.log(p1 === p2); // => true (within the dedupe window)

await Promise.all([p1, p2]);
console.log(cache.get("user:1")); // cached
```

### **5.3 Important behavior (✅ confirmed)**

* ✅ `prefetch(key, fetcher)` increments `stats.inflight` while running.
* ✅ It calls plugin hooks:

  * `onFetchStart({ key, reason })`
  * `onFetchEnd({ key, durationMs })`
* ✅ When resolved, it stores the value via `rx.set(key, val, { ttl })`.
* ✅ It deletes its internal dedupe record when finished.

### **5.4 `prefetch()` requires a fetcher (✅ confirmed)**

Despite the comment in code, `prefetch()` does **not** reuse an already-bound fetcher.

```js
const cache = createCache();

try {
  await cache.prefetch("x"); // ❌ no fetcher provided
} catch (e) {
  console.log(String(e)); // Error: no_fetcher
}
```

> Note
> If you want a key to have a **long-lived fetcher binding** for SWR revalidation behavior, use `cache.resource(...)` (next section).

---

# **6. SWR Resource Handle With `resource()`**

The cache exposes a high-level **resource wrapper** designed for:

* “fetch once, cache it”
* “refresh later”
* “show loading/error states”
* “SWR-friendly background revalidation” (through the underlying ReactiveMap)

### **6.1 Create a resource**

```js
import createCache from "./resources/assets/js/reactive/libs/create-cache.js";
import { effect } from "./resources/assets/js/reactive/libs/reactivity.js";

const cache = createCache({ ttl: 10_000, swr: 30_000 });

const userRes = cache.resource(
  async () => {
    const r = await fetch("/api/user/1");
    if (!r.ok) throw new Error("user_fetch_failed");
    return r.json();
  },
  { key: "user:1", ttl: 10_000 }
);

// Reactive consumption:
effect(() => {
  console.log("status:", userRes.status()); // 'idle'|'loading'|'success'|'error'|'refreshing'
  console.log("data:", userRes.data());
  console.log("error:", userRes.error());
});
```

### **6.2 Imperative refresh**

```js
await userRes.refresh("manual");
console.log("fresh user:", userRes.data());
```

### **6.3 Suspense-style `read()` (✅ confirmed behavior)**

* If `data()` is `undefined`, `read()` throws a **Promise** that resolves when the fetch completes.
* If `status()` is `"error"`, `read()` throws the stored error.
* Otherwise it returns the cached value.

```js
function renderUser() {
  try {
    const user = userRes.read();
    return `Hello ${user.name}`;
  } catch (thrown) {
    // Suspense-style Promise while loading:
    if (thrown && typeof thrown.then === "function") {
      thrown.then(() => {
        console.log("re-render:", renderUser());
      });
      return "Loading...";
    }
    // Real error:
    return "Error: " + String(thrown);
  }
}

console.log(renderUser());
```

> Warning
> `resource(fetcher, { swr })` currently reads `swr` into a local variable but **does not apply it** to storage in this module.
> ✅ Confirmed: `rx.set()` is called with `{ ttl }` only, and SWR behavior comes from the cache-wide `swr` configured in `createCache({ swr })`.

---

# **7. SSR Snapshot + Client Hydration**

This cache provides **explicit snapshot control**:

* `serialize()` → compact JSON snapshot
* `hydrate(snapshot)` → restore in a time-sliced, non-janky way

### **7.1 Server: serialize into HTML**

```js
import createCache from "./resources/assets/js/reactive/libs/create-cache.js";

export function renderPage() {
  const cache = createCache({ ttl: 60_000 });

  cache.set("boot:user", { id: 1, name: "Ada" });
  cache.set("boot:theme", "dark");

  const snap = cache.serialize();

  return `
    <!doctype html>
    <html>
      <head></head>
      <body>
        <script>
          window.__RNR_CACHE__ = ${JSON.stringify(snap)};
        </script>
        <script type="module" src="/app.js"></script>
      </body>
    </html>
  `;
}
```

### **7.2 Client: hydrate before reading**

```js
import createCache from "./resources/assets/js/reactive/libs/create-cache.js";

const cache = createCache({ ttl: 60_000 });

// Hydrate ASAP (before components mount)
cache.hydrate(window.__RNR_CACHE__);

console.log(cache.get("boot:user"));  // => { id: 1, name: "Ada" }
console.log(cache.get("boot:theme")); // => "dark"
```

> Tip
> Use `serialize({ filter })` to ship only the keys you want to expose to the client.
> (Filtering is a function; it receives each serialized entry’s key/value/meta triple.)

---

# **8. One-Line Instrumentation With Plugins**

Plugins are ideal for:

* request timing
* cache hit/miss telemetry
* debugging without touching application logic

### **8.1 Minimal “logger” plugin**

```js
import createCache from "./resources/assets/js/reactive/libs/create-cache.js";

const cache = createCache({
  plugins: [
    {
      name: "logger",
      onHit: ({ key }) => console.log("[cache hit]", key),
      onMiss: ({ key }) => console.log("[cache miss]", key),
      onFetchStart: ({ key, reason }) => console.log("[fetch start]", key, reason),
      onFetchEnd: ({ key, durationMs }) => console.log("[fetch end]", key, durationMs + "ms"),
      onError: (err, ctx) => console.warn("[cache error]", ctx, err),
    },
  ],
});

cache.set("x", 1);
cache.get("x");          // logs hit
cache.get("missing");    // logs miss
```

> Note
> Plugin hook errors are swallowed by design. Plugins must never break your runtime.

---

# **9. Summary**

You can now:

* create a cache (`createCache`)
* store/read values (`set`, `get`, `peek`, `clear`)
* bind cache state into reactivity (`select` + `effect`)
* prefetch remote data with dedupe (`prefetch`)
* use a resource handle for “fetch + status + refresh” (`resource`)
* ship SSR state and hydrate it safely (`serialize`, `hydrate`)
* add non-invasive instrumentation (`plugins`)

---

Reply: **“Begin Chapter 5”** to continue.
