# **RawNode Reactive — `resources/assets/js/reactive/libs/create-cache.js` Documentation**

## **CHAPTER 17 — Testing, Verification & Production QA**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter gives you a practical test strategy for `create-cache.js`.

It focuses on verifying the behaviors that matter most in production:

* Core cache reads and writes
* Reactive key selection
* TTL/SWR behavior
* `prefetch()` dedupe
* `resource()` loading and error states
* Optimistic mutation
* Invalidation
* Serialization and hydration
* Plugin hooks and stats
* Persistence/cross-tab assumptions

The goal is not to test RawNode Reactive internals exhaustively. The goal is to prove that your application’s cache integration is configured correctly and behaves predictably.

---

# **2. Recommended Testing Layers**

A healthy test plan should cover the cache at four levels.

| Layer                       | Purpose                                       | Example                                                  |
| --------------------------- | --------------------------------------------- | -------------------------------------------------------- |
| **Unit tests**              | Verify direct `createCache()` API behavior    | `set()`, `get()`, `peek()`, `mutate()`                   |
| **Reactive tests**          | Verify signal updates                         | `select(key)`, `stats`, `resource().status()`            |
| **Integration tests**       | Verify real fetch/prefetch/resource workflows | API data, router preloads, SSR hydration                 |
| **Production smoke checks** | Verify runtime assumptions                    | persistence survives reload, cross-tab updates propagate |

---

# **3. Minimal Test Harness**

You can test the module without a full test runner by using a tiny assertion helper.

```js
import createCache from "./create-cache.js";

function assert(condition, message) {
  if (!condition) {
    throw new Error(message || "Assertion failed");
  }
}

function equal(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(
      `${message || "Expected equality"}: expected ${expected}, got ${actual}`
    );
  }
}

async function test(name, fn) {
  try {
    await fn();
    console.log("✅", name);
  } catch (err) {
    console.error("❌", name);
    console.error(err);
  }
}
```

You can then write direct tests:

```js
await test("set/get stores a value", () => {
  const cache = createCache();

  cache.set("x", 123);

  equal(cache.get("x"), 123);
});
```

> Tip
> Keep cache tests isolated. Create a new cache instance per test unless you are intentionally testing persistence or cross-tab behavior.

---

# **4. Core API Tests**

## **4.1 `set()` and `get()`**

```js
await test("set/get stores and retrieves values", () => {
  const cache = createCache();

  cache.set("user:1", { id: 1, name: "Ada" });

  const user = cache.get("user:1");

  assert(user && user.id === 1, "Expected cached user");
  equal(user.name, "Ada");
});
```

### What this verifies

* `set()` writes to the underlying cache
* `get()` reads the same value
* Object values are returned as stored

---

## **4.2 `peek()` does not count as a hit**

```js
await test("peek reads without hit accounting", () => {
  const cache = createCache();

  cache.set("x", 1);

  const hitsBefore = cache.stats.hits();

  equal(cache.peek("x"), 1);
  equal(cache.stats.hits(), hitsBefore, "peek should not increment hits");

  equal(cache.get("x"), 1);
  equal(cache.stats.hits(), hitsBefore + 1, "get should increment hits");
});
```

### What this verifies

* `peek()` reads through the per-key signal
* `peek()` does not use the same hit path as `get()`
* `get()` increments `stats.hits`

---

## **4.3 `del()` removes a key**

```js
await test("del removes a key", () => {
  const cache = createCache();

  cache.set("tmp", "value");

  assert(cache.del("tmp") === true, "Expected delete to return true");
  assert(cache.get("tmp") === undefined, "Expected value to be gone");
});
```

### What this verifies

* `del()` delegates to the underlying delete operation
* Deleted keys return `undefined`

---

# **5. Reactive Selection Tests**

## **5.1 `select(key)` returns a live signal**

```js
import { effect } from "./reactivity.js";

await test("select returns a signal that updates", async () => {
  const cache = createCache();

  const selected = cache.select("count");

  const seen = [];

  const stop = effect(() => {
    seen.push(selected());
  });

  cache.set("count", 1);
  cache.set("count", 2);

  await Promise.resolve();

  stop();

  assert(seen.includes(1), "Expected selected signal to see 1");
  assert(seen.includes(2), "Expected selected signal to see 2");
});
```

### What this verifies

* `select(key)` is suitable for reactive UI bindings
* Updates to the cache propagate through the per-key signal

> Note
> Effects are scheduled by RawNode’s reactivity engine. In simple tests, one or more microtasks may be required before effects flush.

---

## **5.2 `size` and `keys()` update**

```js
await test("size and keys update after writes", async () => {
  const cache = createCache();

  cache.set("a", 1);
  cache.set("b", 2);

  await Promise.resolve();

  equal(cache.size(), 2);

  const keys = cache.keys()();

  assert(keys.includes("a"), "Expected key a");
  assert(keys.includes("b"), "Expected key b");
});
```

### What this verifies

* `cache.size` is a signal
* `cache.keys()` returns a signal
* Structural cache state updates after writes

---

# **6. Prefetch Tests**

## **6.1 `prefetch()` stores fetched data**

```js
await test("prefetch fetches and stores data", async () => {
  const cache = createCache();

  await cache.prefetch("user:1", async () => {
    return { id: 1, name: "Ada" };
  });

  const user = cache.get("user:1");

  equal(user.name, "Ada");
});
```

### What this verifies

* The fetcher result is written into the cache
* The result can be read through `get()`

---

## **6.2 `prefetch()` dedupes same-key calls**

```js
await test("prefetch dedupes same key within interval", async () => {
  const cache = createCache({
    dedupeInterval: 1_000,
  });

  let calls = 0;

  const fetcher = async () => {
    calls++;
    return { ok: true };
  };

  const p1 = cache.prefetch("same", fetcher);
  const p2 = cache.prefetch("same", fetcher);

  assert(p1 === p2, "Expected same Promise from dedupe");

  await p1;

  equal(calls, 1, "Expected one fetcher call");
});
```

### What this verifies

* Same-key prefetches share the same Promise inside `dedupeInterval`
* Dedupe is keyed by `policy.hash(key)`

---

## **6.3 `prefetch()` without fetcher rejects**

```js
await test("prefetch without fetcher rejects", async () => {
  const cache = createCache();

  let failed = false;

  try {
    await cache.prefetch("missing-fetcher");
  } catch (err) {
    failed = true;
    equal(err.message, "no_fetcher");
  }

  assert(failed, "Expected prefetch to reject");
});
```

### What this verifies

* Current implementation requires a fetcher argument
* It does not reuse previously bound fetchers through this public path

---

# **7. Resource Tests**

## **7.1 `resource().refresh()` loads data**

```js
await test("resource refresh loads data", async () => {
  const cache = createCache();

  const res = cache.resource(
    async () => ({ id: 1, name: "Ada" }),
    { key: "user:1" }
  );

  equal(res.status(), "idle");

  await res.refresh("test");

  equal(res.status(), "success");
  equal(res.data().name, "Ada");
});
```

### What this verifies

* `resource()` creates status/data signals
* `refresh()` writes to shared cache storage
* Successful refresh transitions to `"success"`

---

## **7.2 `resource().read()` throws a Promise when empty**

```js
await test("resource read throws Promise while loading", async () => {
  const cache = createCache();

  const res = cache.resource(
    async () => ({ ready: true }),
    { key: "thing" }
  );

  let thrown;

  try {
    res.read();
  } catch (err) {
    thrown = err;
  }

  assert(thrown && typeof thrown.then === "function", "Expected thrown Promise");

  await thrown;

  equal(res.read().ready, true);
});
```

### What this verifies

* `read()` follows Suspense-style behavior
* Empty data triggers a fetch
* After the Promise resolves, `read()` returns the value

---

## **7.3 `resource().cancel()` is best-effort**

```js
await test("resource cancel can be called safely", () => {
  const cache = createCache();

  const res = cache.resource(
    async () => ({ ok: true }),
    { key: "cancel-test" }
  );

  res.cancel();

  assert(true, "cancel should not throw");
});
```

### What this verifies

* `cancel()` is safe to call
* Actual cancellation depends on `AbortController` support and fetcher behavior

---

# **8. Mutation Tests**

## **8.1 Optimistic mutation without remote**

```js
await test("mutate applies optimistic value without remote", async () => {
  const cache = createCache();

  cache.set("count", 1);

  const result = await cache.mutate("count", (prev) => prev + 1);

  equal(result, 2);
  equal(cache.get("count"), 2);
});
```

### What this verifies

* `mutate()` reads the previous value
* Applies the optimistic value immediately
* Returns the optimistic value when no `remote` is provided

---

## **8.2 Server-wins mutation**

```js
await test("mutate server-wins applies server value", async () => {
  const cache = createCache();

  cache.set("profile", { name: "Old" });

  const result = await cache.mutate(
    "profile",
    (prev) => ({ ...prev, name: "Optimistic" }),
    {
      conflict: "server-wins",
      remote: async () => ({ name: "Server" }),
    }
  );

  assert(result.ok === true, "Expected successful mutation");
  equal(cache.get("profile").name, "Server");
});
```

### What this verifies

* Default / explicit `"server-wins"` replaces optimistic value with server result
* Remote result is written into the cache

---

## **8.3 Client-wins mutation**

```js
await test("mutate client-wins keeps optimistic value", async () => {
  const cache = createCache();

  cache.set("profile", { name: "Old" });

  const result = await cache.mutate(
    "profile",
    () => ({ name: "Client" }),
    {
      conflict: "client-wins",
      remote: async () => ({ name: "Server" }),
    }
  );

  assert(result.ok === true, "Expected successful mutation");
  equal(cache.get("profile").name, "Client");
});
```

### What this verifies

* `"client-wins"` keeps the optimistic value
* Remote value is returned in result but not applied to cache

---

## **8.4 Rollback on remote error**

```js
await test("mutate rolls back on remote error by default", async () => {
  const cache = createCache({
    onError() {
      // Silence expected test error.
    },
  });

  cache.set("profile", { name: "Old" });

  const result = await cache.mutate(
    "profile",
    () => ({ name: "Optimistic" }),
    {
      remote: async () => {
        throw new Error("server failed");
      },
    }
  );

  assert(result.ok === false, "Expected failed mutation result");
  equal(cache.get("profile").name, "Old");
});
```

### What this verifies

* Remote failure returns `{ ok:false, error }`
* Default behavior rolls back to previous value
* `onError` is called but can be overridden

---

# **9. Invalidation Tests**

## **9.1 Predicate invalidation**

```js
await test("invalidate by predicate returns count", () => {
  const cache = createCache({ ttl: 60_000 });

  cache.set("user:1", { id: 1 });
  cache.set("user:2", { id: 2 });
  cache.set("post:1", { id: 1 });

  const count = cache.invalidate((key) => String(key).startsWith("user:"));

  equal(count, 2);
});
```

### What this verifies

* Predicate invalidation scans keys
* Return value is the number of invalidated entries

---

## **9.2 Tag invalidation**

```js
await test("invalidate by tag returns count", () => {
  const cache = createCache({ ttl: 60_000 });

  cache.set("post:1", { id: 1 }, { tags: ["#posts"] });
  cache.set("post:2", { id: 2 }, { tags: ["#posts"] });

  const count = cache.invalidate("#posts");

  equal(count, 2);
});
```

### What this verifies

* Tags are passed into the underlying map
* Tag invalidation works when tag names do not collide with keys

> Tip
> Prefix tags with `#` or `tag:` to avoid collisions with real string keys.

---

# **10. Serialization and Hydration Tests**

## **10.1 Round-trip primitive keys**

```js
await test("serialize/hydrate round-trips primitive keys", async () => {
  const source = createCache();

  source.set("user:1", { id: 1, name: "Ada" });

  const snap = source.serialize();

  const target = createCache();

  target.hydrate(snap);

  // Hydration is sliced, so allow async restore to complete.
  await Promise.resolve();
  await Promise.resolve();

  const user = target.get("user:1");

  assert(user, "Expected hydrated user");
  equal(user.name, "Ada");
});
```

### What this verifies

* `serialize()` emits a snapshot
* `hydrate()` restores it
* Primitive keys round-trip cleanly

---

## **10.2 Filtered serialization**

```js
await test("serialize filter keeps selected entries", () => {
  const cache = createCache();

  cache.set("public:page", { title: "Home" });
  cache.set("private:session", { token: "secret" });

  const snap = cache.serialize({
    filter(key) {
      return typeof key === "string" && key.startsWith("public:");
    },
  });

  const keys = snap.entries.map((entry) => entry[0]);

  assert(keys.includes("public:page"), "Expected public entry");
  assert(!keys.includes("private:session"), "Expected private entry removed");
});
```

### What this verifies

* `serialize({ filter })` can whitelist snapshot entries
* Useful for SSR safety

---

# **11. Plugin and Stats Tests**

## **11.1 Plugin hooks fire**

```js
await test("plugin hooks fire for hit and miss", () => {
  const events = [];

  const cache = createCache({
    plugins: [
      {
        name: "test-plugin",
        onHit({ key }) {
          events.push(`hit:${key}`);
        },
        onMiss({ key }) {
          events.push(`miss:${key}`);
        },
      },
    ],
  });

  cache.set("x", 1);
  cache.get("x");
  cache.get("missing");

  assert(events.includes("hit:x"), "Expected hit hook");
  assert(events.includes("miss:missing"), "Expected miss hook");
});
```

### What this verifies

* Plugins receive hooks
* Hooks are observational and safe

---

## **11.2 Stats update**

```js
await test("stats update for hits and misses", () => {
  const cache = createCache();

  cache.set("x", 1);

  cache.get("x");
  cache.get("missing");

  equal(cache.stats.hits(), 1);
  assert(cache.stats.misses() >= 1, "Expected at least one miss");
});
```

### What this verifies

* `stats.hits` is updated by `get()`
* `stats.misses` is updated by underlying miss events

---

# **12. Subscription Tests**

## **12.1 Subscribe by glob**

```js
await test("subscribe by glob receives matching events", () => {
  const cache = createCache();

  const seen = [];

  const off = cache.subscribe("user:*", (ev) => {
    seen.push(`${ev.type}:${ev.key}`);
  });

  cache.set("user:1", { id: 1 });
  cache.set("post:1", { id: 1 });

  off();

  assert(seen.some((x) => x.includes("user:1")), "Expected user event");
  assert(!seen.some((x) => x.includes("post:1")), "Expected post to be ignored");
});
```

### What this verifies

* Glob subscriptions match `String(key)`
* Non-matching keys are ignored

---

## **12.2 Subscribe by predicate**

```js
await test("subscribe by predicate receives selected events", () => {
  const cache = createCache();

  const seen = [];

  const off = cache.subscribe(
    (key) => String(key).startsWith("todo:"),
    (ev) => seen.push(ev.key)
  );

  cache.set("todo:1", { done: false });
  cache.set("note:1", { text: "ignored" });

  off();

  assert(seen.includes("todo:1"));
  assert(!seen.includes("note:1"));
});
```

### What this verifies

* Predicate subscriptions are useful for custom matching
* They avoid glob limitations for object keys

---

# **13. Browser QA Checklist**

Some features require real browser validation.

## **13.1 Persistence QA**

Use this manual check:

```js
const cache = createCache({
  persist: true,
  persistKey: "qa:persistence:v1",
});

cache.set("qa:value", { ok: true, at: Date.now() });

console.log("reload the page, then run cache.get('qa:value')");
```

After reload:

```js
const cache = createCache({
  persist: true,
  persistKey: "qa:persistence:v1",
});

setTimeout(() => {
  console.log(cache.get("qa:value"));
}, 500);
```

Expected:

* Value may restore asynchronously
* Restore is best-effort
* If storage driver is unavailable, value may not persist

---

## **13.2 Cross-tab QA**

Open two tabs with the same origin and same config:

```js
const cache = createCache({
  persist: true,
  persistKey: "qa:cross-tab:v1",
  broadcast: true,
});

cache.subscribe("*", (ev) => console.log("[tab event]", ev));
```

In Tab A:

```js
cache.set("shared", { from: "tab-a", at: Date.now() });
```

Expected in Tab B:

* A corresponding cache event may appear if `BroadcastChannel` is available
* Behavior is best-effort and runtime-dependent

---

# **14. Known Testing Caveats**

## **14.1 Hydration is sliced**

`hydrate()` calls the underlying restore path with `{ sliced: true }`.

That means tests may need to wait at least one or more ticks before asserting hydrated values.

```js
await Promise.resolve();
await Promise.resolve();
```

For larger snapshots, you may need a longer wait or a helper that polls until a key appears.

---

## **14.2 TTL tests need real time**

TTL/SWR behavior is time-based.

For deterministic automated tests, prefer:

* very small TTL values
* explicit waits
* or a test environment that can fake timers

Example:

```js
await new Promise((resolve) => setTimeout(resolve, 20));
```

---

## **14.3 Persistence tests are environment-dependent**

Persistence depends on:

* selected driver
* browser storage availability
* dynamic import availability for IDB driver
* storage quota and privacy mode

Do not treat persistence tests as pure unit tests. Treat them as browser integration tests.

---

## **14.4 Offline queue behavior requires integration tests**

`offline.queue: true` creates a queue and enqueues custom jobs during mutation, but this cache module does not expose the queue instance or install a custom dispatcher.

So automated tests should verify only what the module itself guarantees:

* optimistic update is applied
* remote path runs when provided
* rollback behavior works
* errors are reported

Do not assume full offline replay unless your app provides the external dispatcher.

---

# **15. Final Test Suite Checklist**

Before shipping a feature that depends on `createCache()`, verify:

## **15.1 Core behavior**

* [ ] `set()` / `get()` work for all key types you use.
* [ ] `peek()` does not accidentally affect hit statistics.
* [ ] `del()` removes entries as expected.
* [ ] `clear()` resets expected state.

## **15.2 Reactive behavior**

* [ ] `select(key)` updates UI/effects.
* [ ] `resource().data()` and `resource().status()` update correctly.
* [ ] `stats` signals can be read safely.

## **15.3 Fetch behavior**

* [ ] `prefetch()` writes fetched values.
* [ ] duplicate `prefetch()` calls are deduped.
* [ ] fetch errors are routed through `onError` or handled by the caller.

## **15.4 Mutation behavior**

* [ ] optimistic updates apply immediately.
* [ ] rollback behavior is correct.
* [ ] conflict policy is explicit.
* [ ] UI surfaces failed mutation state.

## **15.5 SSR / hydration**

* [ ] only public keys are serialized.
* [ ] JSON is safely escaped before embedding in HTML.
* [ ] client hydrates before first cache-dependent render.
* [ ] primitive keys are used for SSR cache entries.

## **15.6 Browser-only features**

* [ ] persistence survives reload in supported browsers.
* [ ] cross-tab sync works where required.
* [ ] focus/reconnect invalidation does not cause unwanted misses.
* [ ] private data is not persisted or broadcast.

---

# **16. Summary**

Testing `create-cache.js` is straightforward when you separate concerns:

* Unit-test direct cache behavior.
* Test reactivity with `select()` and `resource()`.
* Test network workflows with `prefetch()` and controlled fetchers.
* Test SSR with `serialize()` / `hydrate()`.
* Treat persistence, cross-tab, and offline behavior as browser integration features.

With these checks in place, `createCache()` becomes a reliable production data layer rather than a hidden source of state surprises.

---

Reply: **“Begin Chapter 18”** to continue.
