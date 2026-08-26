# **RawNode Reactive — `resources/assets/js/reactive/libs/resource.js` Documentation**

## **CHAPTER 16 — Testing, Verification & Production Quality Gates**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **16.1 Purpose of This Chapter**

This chapter shows how to test `resource.js` behavior in a way that matches the module’s actual runtime design.

A Resource is not just a function that returns data. It has:

* **reactive state**
* **async fetch lifecycle**
* **cache write-through**
* **dedupe**
* **abort behavior**
* **event fan-out**
* **retry**
* **Suspense-style throwing**
* **best-effort plugin hooks**

So your tests should verify not only “did fetch return data?” but also:

* Did `status()` transition correctly?
* Did `error()` get set/reset correctly?
* Did dedupe avoid duplicate fetches?
* Did `cancel()` trigger abort?
* Did `mutate()` update through the cache?
* Did events/plugins fire as expected?
* Did SSR hydration use the cache correctly?

> Note
> This chapter uses plain JavaScript test helpers instead of assuming a specific test runner. You can adapt the examples to Vitest, Jest, Mocha, Playwright, or RawNode’s own test harness.

---

# **16.2 Minimal Test Harness**

Because `resource.js` relies on async microtasks and reactive effects, tests usually need a small helper for “let scheduled work run”.

```js
export async function tick(times = 1) {
  for (let i = 0; i < times; i++) {
    await Promise.resolve();
  }
}
```

For event-heavy tests, you may need more than one tick:

```js
await tick(3);
```

Why?

* `refresh()` returns a Promise for the fetch lifecycle.
* Resource events are scheduled through an internal queue using `queueMicrotask(flush)`.
* Cache mirroring effects may also update in later scheduler waves.

> Tip
> When testing resource-local `.on(...)` handlers or plugin fan-out, always allow at least one microtask after `refresh()` resolves.

---

# **16.3 Testing the Basic Refresh Lifecycle**

## **Scenario**

Verify that a resource starts idle, enters loading, resolves ready, and stores data.

## **Code**

```js
import { resource } from "./resource.js";

function assert(condition, message) {
  if (!condition) throw new Error(message || "Assertion failed");
}

async function testBasicRefresh() {
  const res = resource(async () => {
    return { id: 1, name: "Ada" };
  }, {
    key: "user:1"
  });

  assert(res.status() === "idle", "starts idle");
  assert(res.data() === undefined, "starts without data");
  assert(res.error() === null, "starts without error");

  const p = res.refresh();

  // Status is set synchronously inside refresh's Promise chain,
  // so one tick gives the refresh body a chance to enter.
  await Promise.resolve();

  assert(
    res.status() === "loading" || res.status() === "ready",
    "status becomes loading or resolves quickly"
  );

  const value = await p;

  assert(value.name === "Ada", "refresh resolves returned data");
  assert(res.status() === "ready", "status becomes ready");
  assert(res.data().name === "Ada", "data signal updated");
  assert(res.error() === null, "error remains null");

  res.dispose();
}

await testBasicRefresh();
```

## **What this verifies**

* `refresh()` invokes the fetcher.
* Successful fetch sets:

  * `status("ready")`
  * `error(null)`
  * `updatedAt(Date.now())`
* The resolved value becomes visible through `data()`.

## **Gotcha**

Very fast synchronous fetchers can go from `"loading"` to `"ready"` before your test observes `"loading"`. Test final state unless you specifically need transition timing.

---

# **16.4 Testing Error Behavior**

## **Scenario**

Verify that a failed fetch sets `error()` and `status("error")`, and that the error is re-thrown from `refresh()`.

## **Code**

```js
import { resource } from "./resource.js";

function assert(condition, message) {
  if (!condition) throw new Error(message || "Assertion failed");
}

async function testRefreshError() {
  const expected = new Error("network_down");

  const res = resource(async () => {
    throw expected;
  }, {
    key: "broken"
  });

  let caught = null;

  try {
    await res.refresh();
  } catch (e) {
    caught = e;
  }

  assert(caught === expected, "refresh rethrows fetcher error");
  assert(res.status() === "error", "status becomes error");
  assert(res.error() === expected, "error signal stores thrown error");

  res.dispose();
}

await testRefreshError();
```

## **What this verifies**

On rejection, `resource.js`:

* writes the error into `error`
* sets `status("error")`
* emits an `"error"` event
* calls `opts.onError` if provided
* rethrows the error from `refresh()`

---

# **16.5 Testing Success After Error**

## **Scenario**

Verify that a later successful refresh clears the previous error.

## **Code**

```js
import { resource } from "./resource.js";

function assert(condition, message) {
  if (!condition) throw new Error(message || "Assertion failed");
}

async function testRecoverAfterError() {
  let fail = true;

  const res = resource(async () => {
    if (fail) throw new Error("first_fail");
    return { ok: true };
  }, {
    key: "recover"
  });

  try {
    await res.refresh();
  } catch {}

  assert(res.status() === "error", "first refresh errors");
  assert(res.error(), "error is stored");

  fail = false;
  await res.refresh();

  assert(res.status() === "ready", "second refresh becomes ready");
  assert(res.error() === null, "error cleared on success");
  assert(res.data().ok === true, "data updated");

  res.dispose();
}

await testRecoverAfterError();
```

## **Gotcha**

`data()` is the “last good value”. If a resource already had data and then errors, the data is not automatically cleared. That is intentional SWR-style behavior.

---

# **16.6 Testing `load(...args)` and Key Rebinding**

## **Scenario**

Verify that `load(...)` forwards params to the fetcher and recomputes the key.

## **Code**

```js
import { resource } from "./resource.js";

function assert(condition, message) {
  if (!condition) throw new Error(message || "Assertion failed");
}

async function testLoadParams() {
  const seen = [];

  const res = resource(async (id) => {
    seen.push(id);
    return { id };
  }, {
    key: (id = "unset") => `user:${id}`
  });

  await res.load(1);
  assert(res.data().id === 1, "loaded first id");

  await res.load(2);
  assert(res.data().id === 2, "loaded second id");

  assert(seen.length === 2, "fetcher called twice");
  assert(seen[0] === 1, "first param forwarded");
  assert(seen[1] === 2, "second param forwarded");

  res.dispose();
}

await testLoadParams();
```

## **What this verifies**

`load(...args)` does three things:

1. Stores request params.
2. Recomputes `_keyStr` using `keyFn(...args)`.
3. Calls `refresh({ reason: "load" })`.

> Tip
> Always provide default values in `key(...)` because the key function is called once at creation before any `load(...)` args exist.

---

# **16.7 Testing Singleflight Dedupe**

## **Scenario**

Verify that two refresh calls for the same key within the dedupe window share one fetch.

## **Code**

```js
import { resource } from "./resource.js";

function assert(condition, message) {
  if (!condition) throw new Error(message || "Assertion failed");
}

async function testSingleflightSameInstance() {
  let calls = 0;

  const res = resource(async () => {
    calls++;
    await new Promise((r) => setTimeout(r, 20));
    return { calls };
  }, {
    key: "dedupe:test",
    dedupeWindow: 1_000
  });

  const a = res.refresh();
  const b = res.refresh();

  const [va, vb] = await Promise.all([a, b]);

  assert(calls === 1, "only one fetcher call");
  assert(va === vb, "both refreshes receive same resolved value");

  res.dispose();
}

await testSingleflightSameInstance();
```

## **Cross-instance dedupe test**

```js
import { resource } from "./resource.js";
import { createCache } from "./create-cache.js";

function assert(condition, message) {
  if (!condition) throw new Error(message || "Assertion failed");
}

async function testSingleflightAcrossInstances() {
  const cache = createCache();

  let calls = 0;

  const fetcher = async () => {
    calls++;
    await new Promise((r) => setTimeout(r, 20));
    return { ok: true };
  };

  const a = resource(fetcher, { cache, key: "same:key", dedupeWindow: 1_000 });
  const b = resource(fetcher, { cache, key: "same:key", dedupeWindow: 1_000 });

  await Promise.all([
    a.refresh(),
    b.refresh()
  ]);

  assert(calls === 1, "shared key dedupes across instances");

  a.dispose();
  b.dispose();
}

await testSingleflightAcrossInstances();
```

## **Gotcha**

Singleflight is keyed only by `_keyStr`. If two different resource instances use the same key but different fetchers, the first request can satisfy the second within the dedupe window. Use unique keys unless sharing is intentional.

---

# **16.8 Testing Abort and Cancellation**

## **Scenario**

Verify that `cancel()` aborts the current request when `AbortController` exists.

## **Code**

```js
import { resource } from "./resource.js";

function assert(condition, message) {
  if (!condition) throw new Error(message || "Assertion failed");
}

async function testCancelAbortsSignal() {
  let receivedSignal = null;
  let aborted = false;

  const res = resource(async (_params, { signal }) => {
    receivedSignal = signal;

    signal.addEventListener?.("abort", () => {
      aborted = true;
    });

    await new Promise((resolve) => setTimeout(resolve, 50));
    return "late";
  }, {
    key: "abort:test"
  });

  const p = res.refresh().catch(() => {});

  await Promise.resolve();

  res.cancel("test-cancel");

  await p;

  assert(receivedSignal, "fetcher received signal");
  assert(aborted === true, "signal was aborted");

  res.dispose();
}

await testCancelAbortsSignal();
```

## **Gotcha**

`cancel()` does not itself set a special `"cancelled"` status. If your fetcher rejects on abort, the resource may enter `"error"`. Handle abort-flavored errors in your fetcher if you do not want them treated as normal errors.

---

# **16.9 Testing Retry**

## **Scenario**

Verify that `refresh()` retries according to policy.

## **Code**

```js
import { resource } from "./resource.js";

function assert(condition, message) {
  if (!condition) throw new Error(message || "Assertion failed");
}

async function testRetry() {
  let calls = 0;

  const res = resource(async () => {
    calls++;

    if (calls < 3) {
      throw new Error("temporary_failure");
    }

    return { ok: true };
  }, {
    key: "retry:test",
    retry: {
      attempts: 3,
      backoff: "fixed",
      baseDelayMs: 1,
      maxDelayMs: 1
    }
  });

  const value = await res.refresh();

  assert(value.ok === true, "eventually succeeds");
  assert(calls === 3, "called exactly three times");

  res.dispose();
}

await testRetry();
```

## **What this verifies**

`refresh()` merges retry options from:

1. built-in defaults,
2. `opts.retry`,
3. `userOpts.retry`.

Then it retries `_runOnce(...)` until the attempt limit is reached.

---

# **16.10 Testing Event Emission**

## **Scenario**

Verify resource-local events fire for refresh success.

## **Code**

```js
import { resource } from "./resource.js";

function assert(condition, message) {
  if (!condition) throw new Error(message || "Assertion failed");
}

async function tick(times = 1) {
  for (let i = 0; i < times; i++) await Promise.resolve();
}

async function testEvents() {
  const events = [];

  const res = resource(async () => {
    return { ok: true };
  }, {
    key: "events:test",
    schedule: { mode: "microtask", sliceMs: 50 }
  });

  res.on("refresh", (payload) => {
    events.push(["refresh", payload.reason]);
  });

  res.on("success", (payload) => {
    events.push(["success", payload.value.ok]);
  });

  await res.refresh({ reason: "unit-test" });

  // Let scheduled event handlers flush.
  await tick(3);

  assert(events.some((e) => e[0] === "refresh"), "refresh event fired");
  assert(events.some((e) => e[0] === "success"), "success event fired");

  res.dispose();
}

await testEvents();
```

## **Gotcha**

Resource-local event handlers are scheduled through the internal fan-out queue. They are not guaranteed to run synchronously before `refresh()` resolves.

---

# **16.11 Testing Callback Hooks (`onSuccess`, `onError`, `onSettled`)**

## **Scenario**

Verify option callbacks are scheduled and receive expected metadata.

## **Code**

```js
import { resource } from "./resource.js";

function assert(condition, message) {
  if (!condition) throw new Error(message || "Assertion failed");
}

async function tick(times = 1) {
  for (let i = 0; i < times; i++) await Promise.resolve();
}

async function testOptionCallbacks() {
  const calls = [];

  const res = resource(async () => {
    return { value: 123 };
  }, {
    key: "callbacks:test",
    onSuccess(data, meta) {
      calls.push(["success", data.value, meta.key]);
    },
    onSettled(resOrErr, meta) {
      calls.push(["settled", resOrErr.value, meta.key]);
    },
    schedule: { mode: "microtask", sliceMs: 50 }
  });

  await res.refresh();
  await tick(3);

  assert(calls.some((c) => c[0] === "success"), "onSuccess called");
  assert(calls.some((c) => c[0] === "settled"), "onSettled called");

  res.dispose();
}

await testOptionCallbacks();
```

## **Important nuance**

`onSettled(resOrErr, meta)` receives:

* the current `error()` if an error exists
* otherwise the current `data()`

It is not called with separate `(data, error)` arguments.

---

# **16.12 Testing Plugin Hooks**

## **Scenario**

Verify that global resource plugins observe lifecycle activity.

## **Code**

```js
import { resource, useResourcePlugin } from "./resource.js";

function assert(condition, message) {
  if (!condition) throw new Error(message || "Assertion failed");
}

async function testPluginHooks() {
  const seen = [];

  const uninstall = useResourcePlugin({
    onResourceCreate({ key }) {
      seen.push(["create", key]);
    },
    onRequestStart({ key, reason }) {
      seen.push(["start", key, reason]);
    },
    onRequestEnd({ key }) {
      seen.push(["end", key]);
    },
    onResourceEvent({ name, key }) {
      seen.push(["event", name, key]);
    },
    onDispose({ key }) {
      seen.push(["dispose", key]);
    }
  });

  const res = resource(async () => "ok", { key: "plugin:test" });

  await res.refresh({ reason: "test" });

  res.dispose();
  uninstall();

  assert(seen.some((e) => e[0] === "create"), "create observed");
  assert(seen.some((e) => e[0] === "start"), "request start observed");
  assert(seen.some((e) => e[0] === "end"), "request end observed");
  assert(seen.some((e) => e[0] === "event" && e[1] === "success"), "success event observed");
  assert(seen.some((e) => e[0] === "dispose"), "dispose observed");
}

await testPluginHooks();
```

## **Gotcha**

Plugin hooks are global to the module instance. If your test file installs plugins and does not uninstall them, later tests can receive unexpected events.

---

# **16.13 Testing `select()`**

## **Scenario**

Verify that `select(selector)` creates a derived getter from `data()`.

## **Code**

```js
import { resource } from "./resource.js";

function assert(condition, message) {
  if (!condition) throw new Error(message || "Assertion failed");
}

async function testSelect() {
  const res = resource(async () => {
    return { user: { name: "Ada" } };
  }, {
    key: "select:test"
  });

  const name = res.select((data) => data?.user?.name || "unknown");

  assert(name() === "unknown", "selector has default before data");

  await res.refresh();

  assert(name() === "Ada", "selector updates after refresh");

  res.dispose();
}

await testSelect();
```

## **Best practice**

Selectors should return stable/simple values when possible. If a selector creates a fresh object each time, downstream consumers may observe new references frequently.

---

# **16.14 Testing Suspense-Style `get()`**

## **Scenario**

Verify `get()` throws a Promise while data is missing and `suspense: true`.

## **Code**

```js
import { resource } from "./resource.js";

function assert(condition, message) {
  if (!condition) throw new Error(message || "Assertion failed");
}

async function testSuspenseGet() {
  let calls = 0;

  const res = resource(async () => {
    calls++;
    return { ready: true };
  }, {
    key: "suspense:test",
    suspense: true
  });

  let thrown = null;

  try {
    res.get();
  } catch (e) {
    thrown = e;
  }

  assert(thrown && typeof thrown.then === "function", "get throws Promise");

  await thrown;

  const value = res.get();

  assert(value.ready === true, "get returns data after promise resolves");
  assert(calls >= 1, "fetcher was called");

  res.dispose();
}

await testSuspenseGet();
```

## **Gotcha**

When `status() === "error"` and `error()` is truthy, `get()` throws the error. Test both paths separately.

---

# **16.15 Testing SSR Hydration Behavior**

## **Scenario**

Verify that a shared cache can be hydrated and used by resources.

## **Code**

```js
import { createCache } from "./create-cache.js";
import { resource, rehydrate } from "./resource.js";

function assert(condition, message) {
  if (!condition) throw new Error(message || "Assertion failed");
}

async function testRehydrateSharedCache() {
  const cache = createCache();

  const snap = {
    v: 1,
    entries: [
      ["user:1", { id: 1, name: "Ada" }, {}]
    ]
  };

  rehydrate(cache, snap);

  const res = resource(async () => {
    throw new Error("should_not_fetch_for_this_test");
  }, {
    cache,
    key: "user:1"
  });

  // Cache hydration/mirroring may be sliced; allow scheduler to work.
  await Promise.resolve();
  await Promise.resolve();

  const cached = res.peek();

  assert(cached && cached.name === "Ada", "cache contains hydrated data");

  res.dispose();
}

await testRehydrateSharedCache();
```

## **Important**

For production SSR, do not rely on `dehydrate(resource)` to extract live resource data. The current helper does not have access to the resource’s internal cache. Use your app-level `cache.serialize()` instead.

---

# **16.16 Testing `mutate()`**

## **Scenario**

Verify optimistic mutation updates the cache-backed value.

## **Code**

```js
import { createCache } from "./create-cache.js";
import { resource } from "./resource.js";

function assert(condition, message) {
  if (!condition) throw new Error(message || "Assertion failed");
}

async function tick(times = 1) {
  for (let i = 0; i < times; i++) await Promise.resolve();
}

async function testMutate() {
  const cache = createCache();

  const res = resource(async () => ({ count: 1 }), {
    cache,
    key: "counter"
  });

  await res.refresh();

  assert(res.data().count === 1, "starts at count 1");

  await res.mutate((prev) => ({ count: prev.count + 1 }));

  await tick(2);

  assert(res.data().count === 2, "mutate updates data through cache");

  res.dispose();
}

await testMutate();
```

## **What this verifies**

`resource.mutate(...)` delegates to `cache.mutate(...)`. The exact advanced semantics—remote write, rollback, conflict merge—belong to the cache layer.

---

# **16.17 Production Quality Gate Checklist**

Before shipping a feature using `resource()`, run this checklist.

## **Identity & cache**

* ✅ Every resource has a stable, explicit `key`.
* ✅ Param-driven resources include params in the key.
* ✅ Shared data uses a shared `cache`.
* ✅ Persistent data uses an intentional `persistKey` / namespace.
* ✅ Sensitive data is not stored in keys.

## **Fetcher correctness**

* ✅ Fetcher accepts `(params, { signal, ctx })`.
* ✅ Fetcher passes `signal` to `fetch()` or equivalent request client.
* ✅ Fetcher throws for real errors.
* ✅ Abort errors are handled intentionally.

## **State behavior**

* ✅ UI handles:

  * `"idle"`
  * `"loading"`
  * `"refreshing"`
  * `"ready"`
  * `"error"`
* ✅ UI does not rely on `status() === "stale"` because current code does not set that status.
* ✅ UI can tolerate “last good data” during refresh/error.

## **Scheduling**

* ✅ Heavy event handlers use `priority: "low"` or `schedule.mode: "idle"`.
* ✅ Tests allow microtasks for event handlers.
* ✅ Plugins avoid expensive synchronous work.

## **Lifecycle**

* ✅ View-scoped resources call `dispose()`.
* ✅ Per-resource focus/reconnect hooks are avoided unless lifecycle is controlled.
* ✅ Global plugins are uninstalled in tests/devtools teardown.

## **SSR/hydration**

* ✅ App owns a shared cache.
* ✅ Server uses `cache.serialize()`.
* ✅ Client uses `rehydrate(cache, snap)`.
* ✅ Hydration snapshots are trusted and safely embedded.

---

# **16.18 Common Test Anti-Patterns**

## **Anti-pattern 1 — Expecting event handlers to run synchronously**

```js
res.on("success", () => {
  called = true;
});

await res.refresh();

assert(called); // ❌ may fail
```

Fix:

```js
await res.refresh();
await Promise.resolve();
await Promise.resolve();

assert(called); // ✅ safer
```

---

## **Anti-pattern 2 — Testing dedupe with different keys**

```js
const a = resource(fetcher, { key: "a" });
const b = resource(fetcher, { key: "b" });

await Promise.all([a.refresh(), b.refresh()]);
// ❌ No dedupe expected because keys differ.
```

Fix:

```js
const a = resource(fetcher, { key: "same" });
const b = resource(fetcher, { key: "same" });
```

---

## **Anti-pattern 3 — Forgetting to uninstall global plugins**

```js
useResourcePlugin({ onResourceEvent() {} }); // ❌ leaks into later tests
```

Fix:

```js
const off = useResourcePlugin({ onResourceEvent() {} });

try {
  // test
} finally {
  off();
}
```

---

## **Anti-pattern 4 — Assuming `initialData` hydrates the cache**

```js
const res = resource(fetcher, {
  key: "x",
  initialData: "seed"
});

console.log(res.peek()); // ❌ likely undefined
```

Fix:

```js
// Use a shared cache and hydrate it,
// or write the value through cache/mutate if you need cache presence.
```

---

# **16.19 Summary**

Testing `resource.js` well means testing the full lifecycle:

* **refresh** success/error
* **load** params + key rebinding
* **dedupe** within the window
* **abort** on cancel/supersede
* **retry** behavior
* **events and plugins**
* **cache-backed mutation**
* **Suspense throws**
* **SSR cache hydration**

The best tests use:

* explicit keys,
* a shared test cache,
* tiny deterministic fetchers,
* microtask ticks for scheduled fan-out,
* and explicit `dispose()` / plugin cleanup.

---

Reply: **“Begin Chapter 17”** to continue.
