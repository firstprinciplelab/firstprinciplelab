# **RawNode Reactive — `resources/assets/js/reactive/libs/cache-observer.js` Documentation**

## **CHAPTER 18 — Testing Strategy, Verification Harness & CI Recipes**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **18.1 Purpose of This Chapter**

This chapter gives you a practical testing strategy for `cache-observer.js`.

Because Cache Observer is **scheduler-driven**, many behaviors are intentionally asynchronous or cooperatively delayed. That means tests should not assume:

```js
cache.set("x", 1);
// handler already ran here ❌
```

Instead, tests should:

```js
cache.set("x", 1);
await observer.flush();
// handler has had a chance to run ✅
```

This chapter focuses on testable, confirmed behavior:

* construction and required cache contract
* event emission
* exact-key observation
* pattern observation
* metrics
* pause/resume behavior
* invalidation behavior
* SWR revalidation behavior
* plugin hooks
* known compatibility checks such as `watch()` and `signal.subscribe`

---

# **18.2 Testing Philosophy**

Cache Observer tests should verify **observable outcomes**, not private internals.

Do not test private structures such as:

* `keySignals`
* `patternObservers`
* `tagIndex`
* `lanes`
* `coalesceLow`
* `inFlight`

Instead, test public effects through:

* `observer.on(...)`
* `observer.observe(...)`
* `observer.select(...)`
* `observer.metrics()`
* `observer.flush()`
* cache method results after instrumentation

> Tip
> `flush()` is the most important test helper in this module. Use it after cache activity before making assertions about events or observer-driven state.

---

# **18.3 Minimal Test Cache Fixture**

Use a small cache fixture that exposes the optional methods needed for meaningful tests.

```js
export function createTestCache() {
  const _raw = new Map();

  function globToRe(glob) {
    const s = String(glob)
      .replace(/[.+^${}()|[\]\\]/g, "\\$&")
      .replace(/\*/g, ".*?");
    return new RegExp("^" + s + "$");
  }

  return {
    _raw,

    get(key) {
      const rec = _raw.get(String(key));
      if (!rec) return undefined;

      if (rec.ttl > 0 && Date.now() - rec.t0 >= rec.ttl) {
        return undefined;
      }

      return rec.v;
    },

    set(key, value, ttl = 0, swr = 0) {
      _raw.set(String(key), {
        v: value,
        ttl: ttl | 0,
        swr: swr | 0,
        t0: Date.now(),
      });

      return value;
    },

    has(key) {
      return _raw.has(String(key));
    },

    del(key) {
      return _raw.delete(String(key));
    },

    clear() {
      _raw.clear();
    },

    info(key) {
      const rec = _raw.get(String(key));
      if (!rec) return null;

      return {
        ttl: rec.ttl,
        swr: rec.swr,
        age: Date.now() - rec.t0,
      };
    },

    invalidate(matcher) {
      const keys = Array.from(_raw.keys());

      const match =
        matcher == null
          ? () => true
          : typeof matcher === "function"
            ? matcher
            : typeof matcher === "string"
              ? (key) => globToRe(matcher).test(key)
              : () => false;

      for (const key of keys) {
        if (match(key)) this.del(key);
      }
    },
  };
}
```

## Why this fixture is useful

It includes:

* `_raw: Map` for enumeration and size metrics
* `has()` for reliable `set` vs `update`
* `del()` for eviction
* `clear()` for structural reset
* `info()` for TTL-aware expire tests
* `invalidate()` for matcher-driven invalidation tests

> Warning
> This is a test fixture, not a complete production cache. In production, your cache may need more sophisticated TTL, SWR, storage, serialization, or restore behavior.

---

# **18.4 Minimal Assertion Helpers**

You can use any test runner. The examples below are runner-agnostic.

```js
export function assert(condition, message = "Assertion failed") {
  if (!condition) throw new Error(message);
}

export function assertEqual(actual, expected, message = "Expected values to be equal") {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${expected}, got ${actual}`);
  }
}

export function assertDeepEqual(actual, expected, message = "Expected values to be deeply equal") {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);

  if (a !== b) {
    throw new Error(`${message}: expected ${b}, got ${a}`);
  }
}
```

---

# **18.5 Test: Constructor Requires `get` and `set`**

## Scenario

`createCacheObserver(cache)` should reject invalid cache objects.

## Code

```js
import { createCacheObserver } from "./cache-observer.js";
import { assert } from "./test-assert.js";

export function testRequiresGetSet() {
  let threw = false;

  try {
    createCacheObserver({});
  } catch (e) {
    threw = String(e && e.message).includes("cache with get/set required");
  }

  assert(threw, "createCacheObserver should throw if cache lacks get/set");
}
```

## What this verifies

✅ Confirmed behavior:

```js
throw new Error("[cache-observer] cache with get/set required");
```

---

# **18.6 Test: `set` and `update` Events**

## Scenario

The first `cache.set()` for a key should emit `set`. Later sets should emit `update`.

## Code

```js
import { createCacheObserver } from "./cache-observer.js";
import { createTestCache } from "./test-cache.js";
import { assertDeepEqual } from "./test-assert.js";

export async function testSetAndUpdateEvents() {
  const cache = createTestCache();
  const observer = createCacheObserver(cache, {
    emitHits: false,
  });

  const events = [];

  observer.on("set", ({ key, value, prev }) => {
    events.push(["set", key, value, prev]);
  });

  observer.on("update", ({ key, value, prev }) => {
    events.push(["update", key, value, prev]);
  });

  cache.set("a", 1);
  cache.set("a", 2);

  await observer.flush();

  assertDeepEqual(events, [
    ["set", "a", 1, undefined],
    ["update", "a", 2, 1],
  ]);
}
```

## Gotcha

The event handlers are scheduled. Without:

```js
await observer.flush();
```

your assertion may run before handlers execute.

---

# **18.7 Test: `hit` and `miss` Events**

## Scenario

`cache.get()` should emit:

* `hit` if value is non-nullish and `emitHits === true`
* `miss` if value is `null` or `undefined`

## Code

```js
import { createCacheObserver } from "./cache-observer.js";
import { createTestCache } from "./test-cache.js";
import { assert } from "./test-assert.js";

export async function testHitAndMissEvents() {
  const cache = createTestCache();
  const observer = createCacheObserver(cache, {
    emitHits: true,
  });

  const hits = [];
  const misses = [];

  observer.on("hit", ({ key, value }) => {
    hits.push({ key, value });
  });

  observer.misses(({ key }) => {
    misses.push(key);
  });

  cache.set("exists", 123);

  cache.get("exists");
  cache.get("missing");

  await observer.flush();

  assert(hits.some((x) => x.key === "exists" && x.value === 123), "expected hit for exists");
  assert(misses.includes("missing"), "expected miss for missing");
}
```

## Nullish value test

```js
export async function testNullIsMiss() {
  const cache = createTestCache();
  const observer = createCacheObserver(cache);

  const misses = [];

  observer.misses(({ key }) => {
    misses.push(key);
  });

  cache.set("null-value", null);
  cache.get("null-value");

  await observer.flush();

  assert(misses.includes("null-value"), "null values are treated as misses");
}
```

---

# **18.8 Test: Exact-Key Observation**

## Scenario

`observe("key")` should return a signal whose value follows the cache key.

## Code

```js
import { createCacheObserver } from "./cache-observer.js";
import { createTestCache } from "./test-cache.js";
import { assertEqual } from "./test-assert.js";

export async function testExactObserve() {
  const cache = createTestCache();
  const observer = createCacheObserver(cache);

  const h = observer.observe("profile");

  assertEqual(h.value(), undefined, "initial value should be undefined");

  cache.set("profile", "Ada");

  await observer.flush();

  assertEqual(h.value(), "Ada", "observed signal should update after set");

  cache.del("profile");

  await observer.flush();

  assertEqual(h.value(), undefined, "observed signal should clear after delete");

  h.stop();
}
```

## What this verifies

✅ Confirmed behavior:

* exact-key signals are initialized from `cache.get(key)`
* `cache.set()` updates the signal
* `cache.del()` sets the signal to `undefined`

---

# **18.9 Test: Prefix Pattern Observation**

## Scenario

`observe("user:")` should produce a signal of matching key/value pairs.

## Code

```js
import { createCacheObserver } from "./cache-observer.js";
import { createTestCache } from "./test-cache.js";
import { assert } from "./test-assert.js";

export async function testPrefixObserve() {
  const cache = createTestCache();

  cache.set("user:1", { id: 1 });
  cache.set("post:1", { id: 1 });

  const observer = createCacheObserver(cache, {
    emitHits: false,
  });

  const users = observer.observe("user:");

  await observer.flush();

  let snapshot = users.value();

  assert("user:1" in snapshot, "prefix observer should include user:1");
  assert(!("post:1" in snapshot), "prefix observer should exclude post:1");

  cache.set("user:2", { id: 2 });

  await observer.flush();

  snapshot = users.value();

  assert("user:2" in snapshot, "prefix observer should include later matching keys");

  users.stop();
}
```

## Gotcha

Initial fill is cooperative. Always flush before asserting initial pattern results.

---

# **18.10 Test: Glob Pattern Observation**

## Scenario

`observe("user:*:settings")` should include keys matching the generated glob regex.

## Code

```js
import { createCacheObserver } from "./cache-observer.js";
import { createTestCache } from "./test-cache.js";
import { assert } from "./test-assert.js";

export async function testGlobObserve() {
  const cache = createTestCache();
  const observer = createCacheObserver(cache, {
    emitHits: false,
  });

  const settings = observer.observe("user:*:settings");

  cache.set("user:1:settings", { theme: "dark" });
  cache.set("user:2:settings", { theme: "light" });
  cache.set("user:3:profile", { name: "Ava" });

  await observer.flush();

  const snapshot = settings.value();

  assert("user:1:settings" in snapshot, "should include user:1 settings");
  assert("user:2:settings" in snapshot, "should include user:2 settings");
  assert(!("user:3:profile" in snapshot), "should exclude non-matching key");

  settings.stop();
}
```

---

# **18.11 Test: Tag Observation**

## Scenario

Values with `__tags: []` should populate the internal tag index and allow `observe({ tag })`.

## Code

```js
import { createCacheObserver } from "./cache-observer.js";
import { createTestCache } from "./test-cache.js";
import { assert } from "./test-assert.js";

export async function testTagObserve() {
  const cache = createTestCache();
  const observer = createCacheObserver(cache);

  cache.set("post:1", { id: 1, __tags: ["posts"] });
  cache.set("post:2", { id: 2, __tags: ["posts"] });
  cache.set("user:1", { id: 1, __tags: ["users"] });

  const posts = observer.observe({ tag: "posts" });

  await observer.flush();

  const snapshot = posts.value();

  assert("post:1" in snapshot, "posts tag should include post:1");
  assert("post:2" in snapshot, "posts tag should include post:2");
  assert(!("user:1" in snapshot), "posts tag should exclude user:1");

  posts.stop();
}
```

## Confirmed limitation

Tags are additive on update. A separate test can document the current behavior:

```js
export async function testTagsAreAdditiveOnUpdate() {
  const cache = createTestCache();
  const observer = createCacheObserver(cache);

  cache.set("post:1", { id: 1, __tags: ["drafts"] });
  cache.set("post:1", { id: 1, __tags: ["published"] });

  const drafts = observer.observe({ tag: "drafts" });
  const published = observer.observe({ tag: "published" });

  await observer.flush();

  assert("post:1" in drafts.value(), "old tag remains until delete/clear");
  assert("post:1" in published.value(), "new tag is added");

  drafts.stop();
  published.stop();
}
```

This is not a failure; it verifies the current implementation.

---

# **18.12 Test: `select()` With Explicit Dependencies**

## Scenario

`select(selector, deps)` should recompute when dependency keys update.

## Code

```js
import { createCacheObserver } from "./cache-observer.js";
import { createTestCache } from "./test-cache.js";
import { assertEqual } from "./test-assert.js";

export async function testSelectWithDeps() {
  const cache = createTestCache();
  const observer = createCacheObserver(cache);

  const total = observer.select(
    (get) => (get("a") || 0) + (get("b") || 0),
    ["a", "b"]
  );

  await observer.flush();

  assertEqual(total(), 0, "initial total should be 0");

  cache.set("a", 2);
  cache.set("b", 3);

  await observer.flush();

  assertEqual(total(), 5, "total should recompute from deps");
}
```

## Gotcha

Do not rely on dependency-less `select()` for ordinary key updates.

```js
const derived = observer.select((get) => get("a"));
// This fallback primarily recomputes on internal version changes,
// such as clear(), not every ordinary set.
```

---

# **18.13 Test: Metrics Snapshot**

## Scenario

`metrics()` should expose event counters and size.

## Code

```js
import { createCacheObserver } from "./cache-observer.js";
import { createTestCache } from "./test-cache.js";
import { assert } from "./test-assert.js";

export async function testMetrics() {
  const cache = createTestCache();
  const observer = createCacheObserver(cache, {
    emitHits: true,
  });

  cache.set("a", 1);
  cache.get("a");
  cache.get("missing");

  await observer.flush();

  const m = observer.metrics();

  assert(m.counts.set >= 1, "metrics should count set");
  assert(m.counts.hit >= 1, "metrics should count hit");
  assert(m.counts.miss >= 1, "metrics should count miss");
  assert(m.size >= 1, "metrics should expose size");
}
```

## Confirmed shape

```js
{
  counts: {},
  hist: {},
  listeners: number,
  size: number,
  last: { event, key, dt }
}
```

`last.key` exists but is not assigned by this module.

---

# **18.14 Test: Pause / Resume Behavior**

## Scenario

`pause()` drops observer scheduling while underlying cache writes still happen.

## Code

```js
import { createCacheObserver } from "./cache-observer.js";
import { createTestCache } from "./test-cache.js";
import { assert, assertEqual } from "./test-assert.js";

export async function testPauseDropsObserverWork() {
  const cache = createTestCache();
  const observer = createCacheObserver(cache);

  const seen = [];

  observer.on("set", ({ key }) => {
    seen.push(key);
  });

  observer.pause();

  cache.set("a", 1);

  observer.resume();

  await observer.flush();

  assertEqual(cache.get("a"), 1, "underlying cache still writes while paused");
  assert(!seen.includes("a"), "observer event was not queued while paused");
}
```

## What this verifies

✅ Confirmed behavior:

* `pause()` prevents `enqueue(...)` from storing work.
* It does not buffer and replay missed observer tasks.

---

# **18.15 Test: Clear Resets Observed Values**

## Scenario

`cache.clear()` should clear key signals and pattern observer outputs.

## Code

```js
import { createCacheObserver } from "./cache-observer.js";
import { createTestCache } from "./test-cache.js";
import { assertEqual, assertDeepEqual } from "./test-assert.js";

export async function testClearResetsSignalsAndPatterns() {
  const cache = createTestCache();
  const observer = createCacheObserver(cache);

  const exact = observer.observe("user:1");
  const users = observer.observe("user:");

  cache.set("user:1", { id: 1 });

  await observer.flush();

  cache.clear();

  await observer.flush();

  assertEqual(exact.value(), undefined, "exact key signal should clear");
  assertDeepEqual(Object.keys(users.value()), [], "pattern output should be empty");

  exact.stop();
  users.stop();
}
```

---

# **18.16 Test: Revalidation Events**

## Scenario

If `fetcher` is provided, `revalidate()` should emit:

* `revalidate`
* `refresh`
* plus `set`/`update` from the internal `cache.set()`

## Code

```js
import { createCacheObserver } from "./cache-observer.js";
import { createTestCache } from "./test-cache.js";
import { assert } from "./test-assert.js";

export async function testRevalidateRefreshesKey() {
  const cache = createTestCache();

  const observer = createCacheObserver(cache, {
    fetcher: async (key, prev, meta, signal) => {
      return { key, refreshed: true };
    },
  });

  const events = [];

  observer.on("revalidate", ({ key }) => {
    events.push(["revalidate", key]);
  });

  observer.on("refresh", ({ key, value }) => {
    events.push(["refresh", key, value.refreshed]);
  });

  cache.set("api:user:1", { stale: true });

  await observer.revalidate("api:*");

  // revalidate() launches async refresh work, but does not await all fetches.
  await Promise.resolve();
  await observer.flush();

  assert(events.some((x) => x[0] === "revalidate" && x[1] === "api:user:1"), "expected revalidate event");
  assert(events.some((x) => x[0] === "refresh" && x[1] === "api:user:1" && x[2] === true), "expected refresh event");
}
```

## Gotcha

A robust test should account for the fact that `revalidate()` does not await every fetch promise as a group.

Use `"refresh"` events for completion tracking.

---

# **18.17 Test: Plugin Hooks**

## Scenario

Plugins installed with `observer.use(plugin)` should receive `onEvent` and `onMetric`.

## Code

```js
import { createCacheObserver } from "./cache-observer.js";
import { createTestCache } from "./test-cache.js";
import { assert } from "./test-assert.js";

export async function testPluginHooks() {
  const cache = createTestCache();
  const observer = createCacheObserver(cache);

  const seenEvents = [];
  const seenMetrics = [];

  const off = observer.use({
    onEvent({ ev, payload }) {
      seenEvents.push(ev);
    },

    onMetric({ ev, dt }) {
      seenMetrics.push(ev);
    },
  });

  cache.set("a", 1);

  await observer.flush();

  assert(seenEvents.includes("set"), "plugin should receive onEvent set");
  assert(seenMetrics.includes("set"), "plugin should receive onMetric set");

  off();
}
```

---

# **18.18 Test: Plugin Short-Circuiting**

## Scenario

A plugin hook returning `false` should prevent later plugins from receiving that hook call.

## Code**

```js
import { createObserverBus } from "./cache-observer.js";
import { assertDeepEqual } from "./test-assert.js";

export function testObserverBusShortCircuit() {
  const bus = createObserverBus();

  const calls = [];

  bus.use({
    onThing() {
      calls.push("first");
      return false;
    },
  });

  bus.use({
    onThing() {
      calls.push("second");
    },
  });

  const result = bus.call("onThing");

  assertDeepEqual(calls, ["first"], "second plugin should not run");
  assertDeepEqual(result, false, "bus.call should return false");
}
```

## Note

This test uses `createObserverBus()` directly because `observer.on(...)` and internal cache behavior do not use plugin return values to cancel cache actions.

---

# **18.19 Compatibility Test: `watch()` Requires `.subscribe()`**

## Scenario

The current `watch()` implementation assumes signals support `.subscribe()`.

## Code**

```js
import { createCacheObserver } from "./cache-observer.js";
import { createTestCache } from "./test-cache.js";
import { assert } from "./test-assert.js";

export function testWatchCompatibility() {
  const cache = createTestCache();
  const observer = createCacheObserver(cache);

  let compatible = true;

  try {
    const off = observer.watch("a", () => {});
    off();
  } catch (e) {
    compatible = false;
  }

  assert(
    compatible,
    "observer.watch requires signal.subscribe; use observe()+effect() if unavailable"
  );
}
```

## Alternative test if your runtime does not provide `.subscribe()`

If your signal implementation does not expose `.subscribe`, do **not** fail CI on this test. Instead, document the expected incompatibility:

```js
export function testWatchMayBeUnavailable() {
  const cache = createTestCache();
  const observer = createCacheObserver(cache);

  let threw = false;

  try {
    observer.watch("a", () => {});
  } catch (e) {
    threw = String(e && e.message).includes("subscribe");
  }

  assert(threw, "watch is expected to throw when signals lack .subscribe");
}
```

> Tip
> Prefer `observe()` plus `effect()` for maximum compatibility with the provided `effect-shim.js`.

---

# **18.20 Suggested CI Test Runner**

Here is a tiny no-framework runner for documentation examples and internal verification.

```js
import { testRequiresGetSet } from "./tests/test-requires-get-set.js";
import { testSetAndUpdateEvents } from "./tests/test-set-update.js";
import { testHitAndMissEvents, testNullIsMiss } from "./tests/test-hit-miss.js";
import { testExactObserve } from "./tests/test-exact-observe.js";
import { testPrefixObserve } from "./tests/test-prefix-observe.js";
import { testGlobObserve } from "./tests/test-glob-observe.js";
import { testTagObserve, testTagsAreAdditiveOnUpdate } from "./tests/test-tags.js";
import { testSelectWithDeps } from "./tests/test-select.js";
import { testMetrics } from "./tests/test-metrics.js";
import { testPauseDropsObserverWork } from "./tests/test-pause.js";
import { testClearResetsSignalsAndPatterns } from "./tests/test-clear.js";
import { testRevalidateRefreshesKey } from "./tests/test-revalidate.js";
import { testPluginHooks } from "./tests/test-plugins.js";
import { testObserverBusShortCircuit } from "./tests/test-bus.js";

const tests = [
  testRequiresGetSet,
  testSetAndUpdateEvents,
  testHitAndMissEvents,
  testNullIsMiss,
  testExactObserve,
  testPrefixObserve,
  testGlobObserve,
  testTagObserve,
  testTagsAreAdditiveOnUpdate,
  testSelectWithDeps,
  testMetrics,
  testPauseDropsObserverWork,
  testClearResetsSignalsAndPatterns,
  testRevalidateRefreshesKey,
  testPluginHooks,
  testObserverBusShortCircuit,
];

for (const test of tests) {
  const name = test.name || "anonymousTest";

  try {
    await test();
    console.log("✓", name);
  } catch (e) {
    console.error("✗", name);
    console.error(e);
    process.exitCode = 1;
  }
}
```

---

# **18.21 Summary**

A strong Cache Observer test suite should verify:

* construction failures for invalid caches
* scheduled event delivery with `flush()`
* `set` vs `update` classification
* `hit`, `miss`, and nullish semantics
* exact-key and pattern observation
* tag indexing behavior, including additive updates
* selector recomputation with explicit deps
* metrics snapshots
* pause/resume behavior
* clear behavior
* SWR revalidation events
* plugin hooks and bus short-circuiting
* `watch()` compatibility with your signal runtime

The guiding rule is:

> Test through the public observer surface, and flush scheduled work before asserting.

---

Reply: **“Begin Chapter 19”** to continue.
