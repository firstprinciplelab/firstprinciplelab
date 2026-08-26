# **RawNode Reactive — `resources/assets/js/reactive/libs/cache-observer.js` Documentation**

## **CHAPTER 17 — Known Limitations, Safe Extension Points & Version Notes**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **17.1 Purpose of This Chapter**

This chapter documents the parts of `cache-observer.js` that are **safe to rely on**, the parts that are **intentionally best-effort**, and the places where maintainers may reasonably extend the module in a future version.

It is especially useful if you are:

* integrating Cache Observer into a production RawNode Reactive app,
* maintaining the module source,
* writing tests against cache observer behavior,
* deciding whether to patch or extend behavior such as `watch()`, persistence, invalidation, or cross-tab handling.

> Note
> This chapter does **not** introduce new public APIs.
> It describes confirmed behavior, current limitations, and safe implementation-level improvement points.

---

# **17.2 Stability Classification**

Throughout the documentation, behaviors are grouped into three practical categories.

| Label                        | Meaning                                                                                                            |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `✅ Confirmed`                | Directly supported by the provided source code. Safe to document as current behavior.                              |
| `⚠️ Needs verification`      | The module assumes something about another internal module or runtime that may vary. Verify in the deployed build. |
| `🧪 Experimental / optional` | The feature exists, but is lightly integrated, environment-dependent, or not complete as a full subsystem.         |

---

# **17.3 Stable Public Surface**

The stable public exports are:

```js
export function createObserverBus() { ... }
export function createCacheObserver(cache, userOpts = {}) { ... }
```

The stable observer methods returned by `createCacheObserver()` are:

```js
{
  on,
  observe,
  select,
  watch,
  misses,
  metrics,
  flush,
  pause,
  resume,
  invalidate,
  revalidate,
  use,
  bus,
}
```

## **17.3.1 What is safe to build on**

You can safely build application code around:

* exact-key observation via `observe("key")`
* pattern observation via glob/prefix/tag/predicate
* event listeners via `on(eventName, handler)`
* miss listeners via `misses(handler)`
* derived selectors via `select(selector, deps, opts)`
* metrics snapshots via `metrics()`
* queue draining via `flush()`
* plugin instrumentation via `use(plugin)` / `bus.use(plugin)`
* SWR-style revalidation when `fetcher` is supplied

## **17.3.2 What is not exposed**

The module does **not** expose:

* original cache methods after wrapping
* internal `keySignals`
* internal `patternObservers`
* internal `tagIndex`
* internal `inFlight`
* internal scheduler queues
* a destroy/uninstall method for the whole observer
* a restore method for the patched cache

> Warning
> If you need a full observer teardown, you must manage it externally by disposing listeners/plugins/effects and, if necessary, restoring cache methods yourself.

---

# **17.4 Current Limitation: No Full Observer Destroy API**

## **17.4.1 Confirmed behavior**

`createCacheObserver(cache)` captures original methods internally:

```js
const orig = {
  get: cache.get && cache.get.bind(cache),
  set: cache.set && cache.set.bind(cache),
  del: cache.del && cache.del.bind(cache),
  has: cache.has && cache.has.bind(cache),
  clear: cache.clear && cache.clear.bind(cache),
  invalidate: cache.invalidate && cache.invalidate.bind(cache),
  info: cache.info && cache.info.bind(cache),
};
```

But it does **not** return a public method like:

```js
observer.destroy()
observer.restore()
observer.dispose()
```

So once created, the observer remains attached to that cache object unless you manually restore methods.

## **17.4.2 Practical production approach**

Use one observer per cache instance and share it.

```js
// cache-runtime.js
export const cache = createAppCache();
export const observer = createCacheObserver(cache);
```

Do not repeatedly attach new observers to the same cache.

## **17.4.3 Safe extension point for maintainers**

A future version could return a `destroy()` method that:

1. restores original cache methods,
2. closes `BroadcastChannel` if open,
3. removes fallback `storage` listener if installed,
4. clears observer plugin registrations,
5. prevents future scheduling,
6. resets listener counts.

Potential shape:

```js
// Possible future API — not present in current source
observer.destroy();
```

> Warning
> This is not part of the current public API. Do not document it as available unless it is added to the source.

---

# **17.5 Current Limitation: `watch()` Requires Signal `.subscribe()`**

## **17.5.1 Confirmed behavior**

`watch()` currently does this:

```js
const off = s.subscribe((v) => {
  // ...
});
```

That means the internal signal returned from `signal(...)` must provide:

```js
signal.subscribe(callback) => disposer
```

## **17.5.2 Compatibility risk**

The provided `effect-shim.js` exports a standalone helper:

```js
subscribe(src, cb, opts)
```

But `cache-observer.js` imports only:

```js
import { signal, effect, batch, onCleanup } from "./effect-shim.js";
```

It does **not** import `subscribe`.

So if the runtime `signal()` does not attach `.subscribe()` to signal instances, then:

```js
observer.watch("key", cb)
```

can throw:

```txt
TypeError: s.subscribe is not a function
```

## **17.5.3 Safe usage alternative**

Prefer `observe()` plus `effect()` when you do not know whether `.subscribe()` exists.

```js
import { effect } from "./effect-shim.js";

const h = observer.observe("user:42");

const stop = effect(() => {
  console.log("user:42 changed:", h.value());
});

// later
stop();
h.stop();
```

## **17.5.4 Safe maintainer patch**

A source-level improvement would be to import `subscribe` and use it as fallback.

```js
import { signal, effect, batch, onCleanup, subscribe } from "./effect-shim.js";
```

Then inside `watch()`:

```js
const off =
  typeof s.subscribe === "function"
    ? s.subscribe((v) => runWith(v))
    : subscribe(s, (v) => runWith(v));
```

> Note
> This is a suggested maintenance patch, not current API behavior.

---

# **17.6 Current Limitation: Persistence Is Write-Only and Narrowly Triggered**

## **17.6.1 Confirmed behavior**

The persistence block exists only when `persist` is enabled:

```js
const persistCfg =
  cfg.persist && typeof cfg.persist === "object"
    ? cfg.persist
    : cfg.persist
      ? { key: "rnr-cache", throttleMs: 250 }
      : null;
```

`persistNow()` writes to `localStorage` only if:

* `persistCfg` exists,
* `localStorage` exists,
* `cache._raw instanceof Map`.

It serializes a snapshot with:

```js
stableStringify(dump)
```

## **17.6.2 Current limitation**

Persistence is scheduled after successful `revalidate()` refreshes:

```js
if (persistCfg) schedulePersist();
```

It is **not** automatically scheduled after every ordinary:

* `cache.set()`
* `cache.del()`
* `cache.clear()`
* `cache.invalidate()`

## **17.6.3 What this means**

`persist: true` is not a complete persistence engine.

It is best understood as:

> “When revalidation refreshes cache entries, optionally write a throttled snapshot.”

It is **not**:

> “Every cache mutation is durably persisted and restored.”

## **17.6.4 Safe extension point for maintainers**

A future version could schedule persistence from mutation paths:

```js
cache.set = function observedSet(k, v, ttl = 0, swr = 0) {
  // current behavior...
  if (persistCfg) schedulePersist();
};

cache.del = function observedDel(k) {
  // current behavior...
  if (persistCfg) schedulePersist();
};

cache.clear = function observedClear() {
  // current behavior...
  if (persistCfg) schedulePersist();
};
```

A restore helper could also be added, but would need a clear cache-record contract.

> Warning
> Restore is not trivial because `_raw` may store either raw values or metadata records. Any restore feature should be implemented against the real cache format, not guessed.

---

# **17.7 Current Limitation: Invalidation Can Bypass Per-Key Observer Cleanup**

## **17.7.1 Confirmed behavior**

Inside `cache.invalidate`, if the original cache has its own `invalidate`, the observer delegates:

```js
if (orig.invalidate && orig.invalidate !== cache.invalidate) {
  orig.invalidate(arg);
}
```

Otherwise it loops keys and deletes matching ones:

```js
for (let i = 0; i < keys.length; i++) {
  const k = keys[i];
  if (target(k)) orig.del ? orig.del(k) : cache.del(k);
}
```

## **17.7.2 Why this matters**

If `orig.del` exists, the fallback invalidation path calls `orig.del(k)` directly.

That can bypass the observer-wrapped `cache.del(k)` behavior, meaning it may not perform all of these observer-side actions:

* set the exact-key signal to `undefined`,
* remove the key from pattern observer outputs,
* remove the key from tag sets,
* emit per-key `evict` events.

The module still emits:

```js
emit("invalidate", { matcher: arg }, HIGH);
```

…but individual key eviction behavior may not run through the observer wrapper.

## **17.7.3 Production-safe approach**

If you rely on per-key cleanup during invalidation, implement `cache.invalidate()` yourself and make it call the instrumented delete path after observer installation is considered.

A cache-level implementation can use `this.del(k)`:

```js
invalidate(matcher) {
  const keys = Array.from(this._raw.keys());

  const re =
    typeof matcher === "string"
      ? globToRe(matcher)
      : null;

  for (const key of keys) {
    const ok =
      matcher == null
        ? true
        : typeof matcher === "function"
          ? matcher(key)
          : re
            ? re.test(key)
            : false;

    if (ok) this.del(key);
  }
}
```

## **17.7.4 Safe maintainer patch**

A source-level improvement would be to use the observed delete path consistently in fallback invalidation:

```js
if (target(k)) cache.del(k);
```

instead of:

```js
if (target(k)) orig.del ? orig.del(k) : cache.del(k);
```

> Warning
> This can change event behavior by causing per-key `evict` emissions during bulk invalidation. That is usually desirable, but it is a behavioral change and should be tested.

---

# **17.8 Current Limitation: Pattern Observers Do Not Remove Value-Dependent Mismatches**

## **17.8.1 Confirmed behavior**

On `cache.set(k, v)`, pattern observers are updated only when:

```js
const will = !!match(k, v);
if (will === true) {
  // add/update output object
}
```

There is no corresponding `else` branch that removes a key when it no longer matches.

## **17.8.2 Where this matters**

This affects matchers whose result can change based on value:

```js
const activeUsers = observer.observe(({ value }) => value?.active);
```

If a user changes:

```js
cache.set("user:1", { active: true });
cache.set("user:1", { active: false });
```

The key may remain in the pattern output because it was never explicitly removed on mismatch.

## **17.8.3 Production-safe approach**

Use one of these patterns:

### Prefer key-shape matchers for stable membership

```js
const users = observer.observe("user:");
```

### Use eviction for membership removal

```js
cache.del("user:1");
cache.set("user:1", { active: false });
```

### Recreate the observer when predicate semantics matter

```js
let active = observer.observe(({ value }) => value?.active);

function rebuildActiveObserver() {
  active.stop();
  active = observer.observe(({ value }) => value?.active);
}
```

## **17.8.4 Safe maintainer patch**

A future version could remove keys when they stop matching:

```js
if (will === true) {
  // add/update
} else {
  const cur = po.sig();
  if (Object.prototype.hasOwnProperty.call(cur, k)) {
    const next = Object.assign({}, cur);
    delete next[k];
    enqueue(() => po.sig.set(next), po.lane);
  }
}
```

> Note
> This would make predicate and tag observers more intuitive, but may increase write cost because every set would potentially allocate removal snapshots for observers that previously contained the key.

---

# **17.9 Current Limitation: Tags Are Additive Until Delete/Clear**

## **17.9.1 Confirmed behavior**

On `cache.set(k, v)`, tags are indexed if:

```js
v && v.__tags && Array.isArray(v.__tags)
```

Each tag gets the key added:

```js
tagIndex.get(t).add(k);
```

There is no diff against previous tags.

## **17.9.2 Why this matters**

If a value changes tags, old tag memberships can remain.

```js
cache.set("post:1", { id: 1, __tags: ["drafts"] });
cache.set("post:1", { id: 1, __tags: ["published"] });
```

The key may remain in both:

* `drafts`
* `published`

until:

* `cache.del("post:1")`, or
* `cache.clear()`.

## **17.9.3 Production-safe approach**

Treat tags as stable metadata.

Good:

```js
{ __tags: ["posts"] }
{ __tags: ["session"] }
{ __tags: ["catalog"] }
```

Risky:

```js
{ __tags: ["currently-visible"] }
{ __tags: ["hovered"] }
{ __tags: ["drafts"] } // if it later becomes "published"
```

## **17.9.4 Safe maintainer patch**

Track previous tags per key and update the tag index by diffing old/new sets.

Possible internal structure:

```js
const keyTags = new Map(); // key -> Set<tag>
```

On set:

```js
const oldTags = keyTags.get(k) || new Set();
const newTags = new Set(Array.isArray(v?.__tags) ? v.__tags : []);

for (const t of oldTags) {
  if (!newTags.has(t)) tagIndex.get(t)?.delete(k);
}

for (const t of newTags) {
  if (!tagIndex.has(t)) tagIndex.set(t, new Set());
  tagIndex.get(t).add(k);
}

keyTags.set(k, newTags);
```

> Note
> This is a reasonable future improvement, but it adds memory overhead proportional to tagged keys.

---

# **17.10 Current Limitation: Cross-Tab Fallback Is Invalidate-Oriented**

## **17.10.1 Confirmed behavior**

When `BroadcastChannel` exists, incoming messages support:

```js
if (msg.kind === "invalidate") cache.invalidate(msg.matcher);
if (msg.kind === "revalidate") revalidate(msg.matcher).catch(() => {});
```

When `BroadcastChannel` does not exist but `localStorage` does, the storage event fallback parses the message and calls:

```js
cache.invalidate(m.matcher);
```

It does not branch on `m.kind`.

## **17.10.2 Production implication**

Cross-tab `revalidate` broadcasts are fully meaningful only when `BroadcastChannel` is available.

With storage-event fallback:

* `invalidate` works as expected,
* `revalidate` behaves like invalidation on receiving tabs.

## **17.10.3 Production-safe approach**

Use cross-tab broadcast primarily for invalidation.

```js
observer.invalidate("user:*", { broadcast: true });
```

If you need cross-tab revalidation, design it as:

1. broadcast invalidation,
2. allow each tab’s application logic to decide when to revalidate.

## **17.10.4 Safe maintainer patch**

A future storage fallback could branch on `kind`:

```js
if (m.kind === "invalidate") cache.invalidate(m.matcher);
if (m.kind === "revalidate") revalidate(m.matcher).catch(() => {});
```

> Warning
> Storage messages are JSON serialized. Function matchers will not survive. Keep cross-tab matchers serializable.

---

# **17.11 Current Limitation: `revalidate()` Does Not Await All Fetches**

## **17.11.1 Confirmed behavior**

`revalidate()` launches an async IIFE per key:

```js
const p = (async () => {
  try {
    // fetch and set
  } finally {
    inFlight.delete(k);
  }
})();
inFlight.set(k, { p, ac });
```

But the outer `revalidate()` only awaits the `timeSlice(...)` loop that launches work.

It does not collect and await all `p` values.

## **17.11.2 Production implication**

This:

```js
await observer.revalidate("user:*");
```

means:

> “The observer has finished the cooperative launch pass.”

It does **not** mean:

> “All network refreshes have completed.”

## **17.11.3 Completion tracking pattern**

Use `"refresh"` events:

```js
function waitForRefreshes(observer, expectedKeys) {
  const remaining = new Set(expectedKeys);

  return new Promise((resolve) => {
    const off = observer.on("refresh", ({ key }) => {
      remaining.delete(key);

      if (remaining.size === 0) {
        off();
        resolve();
      }
    });
  });
}
```

Example:

```js
const expected = ["user:1", "user:2"];

const done = waitForRefreshes(observer, expected);

observer.revalidate("user:*");

await done;
```

## **17.11.4 Safe maintainer patch**

A future version could add an option:

```js
await observer.revalidate("user:*", { awaitAll: true });
```

But the current source does not include this.

> Note
> Adding `awaitAll` would need careful timeout semantics. The existing `timeoutMs` stops launching new work; it does not abort requests already started.

---

# **17.12 Current Limitation: `pause()` Drops Scheduled Work Instead of Buffering**

## **17.12.1 Confirmed behavior**

The scheduler function starts with:

```js
if (paused === true) return;
```

That means when paused:

* tasks are not stored,
* tasks are not replayed,
* signal updates/events/pattern updates scheduled during pause are lost.

Underlying cache mutations still occur.

## **17.12.2 Production implication**

`pause()` is a mute switch, not a transaction.

Good use:

```js
observer.pause();
// warm cache before UI observers exist
observer.resume();
```

Risky use:

```js
observer.pause();
cache.set("user:1", nextValue);
// UI observers will not necessarily receive this update
observer.resume();
```

## **17.12.3 Safe maintainer patch**

A future version could add a buffering mode:

```js
observer.pause({ buffer: true });
observer.resume({ replay: true });
```

But this is not present today.

> Warning
> Buffered replay could create memory growth during long pauses. The current “drop while paused” behavior is simpler and predictable once understood.

---

# **17.13 Current Limitation: Helper Policy Is Global**

## **17.13.1 Confirmed behavior**

`createCacheObserver()` reads helper policy:

```js
const globalPol = getHelpersPolicy && getHelpersPolicy();
```

Then writes back:

```js
setHelpersPolicy && setHelpersPolicy({
  mode: POLICY.mode,
  sliceMs: POLICY.budgetMs
});
```

## **17.13.2 Production implication**

Creating a cache observer can affect other modules that read the shared helpers policy.

This is intentional stack-wide scheduler alignment, but can surprise you if:

* one observer is configured for `"idle"`,
* another is configured for `"microtask"`,
* router/directive/binding systems expect a different policy.

## **17.13.3 Production-safe approach**

Centralize scheduling policy.

```js
const SCHEDULER_POLICY = {
  schedule: "raf",
  budgetMs: 8,
};

const observer = createCacheObserver(cache, {
  ...SCHEDULER_POLICY,
});
```

Do not let different modules choose unrelated scheduling modes unless you understand the global policy interaction.

---

# **17.14 Version Notes for `vNext`**

The source header labels this module:

```js
// resources/assets/js/reactive/libs/cache-observer.js (vNext)
```

Based on the implementation, `vNext` should be read as:

* modernized cooperative scheduling,
* stack-wide helpers policy alignment,
* cross-tab own-message suppression,
* plugin bus retained for compatibility,
* optional persistence/revalidation integrations.

## **17.14.1 Strong current behaviors**

These are mature enough to depend on:

* event bus and plugin hooks,
* exact-key signals,
* glob/prefix observers,
* metrics snapshots,
* cooperative scheduler,
* cross-tab own-message filtering,
* singleflight per-key revalidation.

## **17.14.2 Areas to verify before hard production reliance**

These should be tested in your app/runtime:

* `watch()` compatibility with signal `.subscribe`,
* persistence write timing,
* invalidation cleanup semantics,
* tag membership update semantics,
* cross-tab revalidation fallback behavior.

---

# **17.15 Maintainer Patch Priority Matrix**

If you maintain this module, the highest-value improvements are:

| Priority | Patch                                                          | Why                                                     |
| -------: | -------------------------------------------------------------- | ------------------------------------------------------- |
|        1 | Add `watch()` fallback to exported `subscribe()`               | Prevents runtime failure if signals lack `.subscribe()` |
|        2 | Ensure fallback invalidation uses observed `cache.del()`       | Keeps signals/patterns/events consistent                |
|        3 | Schedule persistence on `set/del/clear` when `persist` enabled | Makes `persist` match user expectations                 |
|        4 | Remove pattern observer keys when match becomes false          | Makes predicate observers more intuitive                |
|        5 | Diff tags on update                                            | Fixes stale tag membership                              |
|        6 | Add destroy/restore API                                        | Helps tests and dynamic app lifecycles                  |
|        7 | Improve storage fallback to branch on message `kind`           | Makes cross-tab fallback semantics clearer              |
|        8 | Optionally await revalidate fetch completion                   | Supports deterministic refresh workflows                |

---

# **17.16 Summary**

`cache-observer.js` is already a strong reactive instrumentation module, but it is important to understand its current boundaries:

* it patches cache methods in-place,
* it does not expose a full destroy/restore API,
* `watch()` assumes signal `.subscribe()`,
* persistence is write-only and narrowly triggered,
* invalidation may bypass per-key observer cleanup depending on cache shape,
* predicate/tag observers can be additive,
* cross-tab fallback is primarily invalidation-oriented,
* `revalidate()` launches fetches but does not await all completions.

These are not reasons to avoid the module. They are the operational truths that make production integrations predictable.

---

Reply: **“Begin Chapter 18”** to continue.
