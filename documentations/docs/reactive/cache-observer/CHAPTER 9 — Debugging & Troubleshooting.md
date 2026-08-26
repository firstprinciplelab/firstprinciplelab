# **RawNode Reactive — `cache-observer.js` Documentation**

## **CHAPTER 9 — Debugging & Troubleshooting**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **9.1 What You Can Debug (and What You Can’t)**

`cache-observer.js` gives you **three** practical “visibility layers” for diagnosing behavior:

### **Layer A — Event stream (primary) ✅ Confirmed**

You can listen to observer events using:

* `observer.on(eventName, handler, opts?)`
* `observer.misses(handler, opts?)` *(alias for `on("miss", ...)`)*

This is the most reliable way to understand what the observer thinks is happening.

### **Layer B — Metrics snapshots (secondary) ✅ Confirmed**

You can pull a lightweight snapshot any time:

* `observer.metrics()`

It reports:

* event counters (`counts`)
* time buckets histogram (`hist`)
* queue listener count approximation (`listeners`)
* cache size estimation (`size`)
* last event + duration (`last`)

### **Layer C — Plugin bus taps (advanced) ✅ Confirmed**

You can register plugins that receive:

* `onEvent({ ev, payload })`
* `onMetric({ counts, ev, dt })`
* `onError(error)`

This is the best route for building devtools overlays / structured logs without polluting app code.

> Note
> The observer **swallows plugin errors** by design (plugins cannot crash the app). That means plugin bugs can be “quiet” unless you add your own logging.

---

# **9.2 The #1 Debug Reality: Everything Is Scheduled (Not Immediate)**

Many “it didn’t fire” bugs are really “it fired, but it’s queued.”

## **9.2.1 Events are time-sliced and lane-prioritized ✅ Confirmed**

Internally, the observer uses three lanes:

* **HIGH**: structural or important (`set` for new keys, `evict`, `clear`, `invalidate`, `revalidate`)
* **NORMAL**: most updates (`update`, `refresh`, most handlers)
* **LOW**: hot noisy events (`hit`, `miss`, some coalesced watch/pattern updates)

It also enforces a **work budget** (`budgetMs`) and may yield via:

* `"microtask"` (default)
* `"raf"`
* `"idle"`

So events may arrive **later than you expect**, especially under load.

## **9.2.2 Use `flush()` when debugging ordering ✅ Confirmed**

If you’re writing tests or diagnosing ordering, force the internal queues to drain:

```js
await observer.flush();
```

> Tip
> `flush()` drains the observer’s internal event queues.
> It does **not** wait for network fetches started by `revalidate()` (see §9.7.4).

---

# **9.3 “Turn the Lights On” — Recommended Debug Setup**

This module doesn’t print by default.

✅ Confirmed: `userOpts.debug` exists in config but is **not used** to emit logs in the provided source.

So the best way to debug is to install a logging plugin.

## **9.3.1 Minimal “log everything” plugin**

```js
import { createCacheObserver } from "./cache-observer.js";

const observer = createCacheObserver(cache);

const off = observer.use({
  onEvent({ ev, payload }) {
    console.log(`[cache] event:${ev}`, payload);
  },
  onMetric({ counts, ev, dt }) {
    // dt = duration measured around the event dispatch wrapper
    console.log(`[cache] metric:${ev}`, { dt, total: counts[ev] });
  },
  onError(err) {
    console.error("[cache] observer internal error:", err);
  }
});

// later: off();
```

### What this reveals immediately

* Are you getting `miss` storms? (likely key mismatch or `null` values)
* Are you getting `hit` storms? (polling loops or too-frequent reads)
* Are invalidations firing unexpectedly?
* Are handlers throwing and getting swallowed? (caught by `onError`)

## **9.3.2 Filtered logging (the “signal-to-noise” preset)**

If `hit` is too noisy:

```js
const off = observer.use({
  onEvent({ ev, payload }) {
    if (ev === "hit") return;
    console.log(`[cache] ${ev}`, payload);
  }
});
```

---

# **9.4 Debugging by Event Type (What to Expect)**

These are the events this module emits **in the provided source**:

| Event        | When it fires                                      | Typical meaning                                    |
| ------------ | -------------------------------------------------- | -------------------------------------------------- |
| `hit`        | `cache.get(key)` returns **non-nullish**           | Cache read succeeded                               |
| `miss`       | `cache.get(key)` returns `null`/`undefined`        | Cache read failed (or value intentionally nullish) |
| `expire`     | TTL-aware “expired” detected via `cache.info(key)` | Value likely expired                               |
| `set`        | First-time `cache.set(key, value, ...)`            | New key inserted                                   |
| `update`     | `cache.set()` on an existing key                   | Existing key replaced                              |
| `evict`      | `cache.del(key)` removed a known key               | Key removed                                        |
| `invalidate` | `cache.invalidate(matcher)` called                 | Bulk invalidation happened                         |
| `clear`      | `cache.clear()` called                             | Cache cleared                                      |
| `revalidate` | `observer.revalidate()` begins fetch for key       | SWR refresh started                                |
| `refresh`    | Fetcher resolved and did `cache.set()`             | Fresh value stored                                 |
| `persist`    | Persistence dump succeeded                         | localStorage write happened                        |
| `error`      | Structured error payload emitted                   | Fetch/persist/watch error captured                 |

> Important nuance ✅ Confirmed
> A **“hit”** is only counted when `cache.get(key)` returns `v != null`.
> If your cache intentionally stores `null`, you will see `miss` events even though the value is “valid” to you.

---

# **9.5 Troubleshooting Matrix (Symptom → Cause → Fix)**

Use this as your first-stop diagnostic table.

---

## **9.5.1 “My handlers never run”**

| Symptom               | Likely cause                                                              | Fix                                                                                             |
| --------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| No logs, no callbacks | You attached listeners but your code never calls the instrumented methods | Ensure you’re calling `cache.get/set/del/...` **after** `createCacheObserver(cache)` wraps them |
| Callbacks run “later” | Events are queued by scheduler/time-slice                                 | `await observer.flush()` during debugging/tests                                                 |
| Nothing runs at all   | `observer.pause()` was called and never resumed                           | Call `observer.resume()`                                                                        |
| Some events missing   | You set handler lane to `"low"` and it coalesced                          | Use `"normal"` lane for debugging, or avoid low-lane on noisy streams                           |

Minimal sanity check:

```js
observer.on("set", (p) => console.log("SET", p), { lane: "high" });
cache.set("x", 1);
await observer.flush(); // should print
```

---

## **9.5.2 “I get MISS events even though I set the key”**

| Symptom                                    | Likely cause                                                              | Fix                                                                                  |
| ------------------------------------------ | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `miss` fires, `cache.get()` returns `null` | You stored `null` (or `undefined`) and the observer treats that as a miss | Store a sentinel object instead of `null`, or treat `miss` as “nullish” not “absent” |
| `miss` fires for keys you think exist      | Your cache’s `get()` returns nullish until hydration/restore completes    | Defer reads until restore is done, or prime the cache synchronously                  |
| `miss` storms during navigation            | Something is repeatedly reading keys that were never set                  | Add logging plugin (see §9.3) and search which codepath is spamming reads            |

---

## **9.5.3 “Pattern observers are stale / don’t remove keys”**

✅ Confirmed behavior in this source:

* Pattern observers only **add/update** entries when a key matches.
* If a key previously matched a **predicate** and later stops matching, the observer does **not** remove it.

| Symptom                                                                | Likely cause                                                             | Fix                                                                                                                                            |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Predicate-based `observe(fn)` still contains keys that no longer match | The pattern update logic doesn’t delete on mismatch                      | Use key-only matchers (glob/prefix) when possible; otherwise rebuild the observer output (stop + recreate) when your predicate semantics shift |
| Tag-based observers contain keys that “lost” tags                      | Tag index is **additive** in this source (doesn’t remove tags on update) | Treat tags as append-only, or enforce tag removal by `cache.del()` then `cache.set()` with new tags, or rebuild observer                       |

---

## **9.5.4 “Cross-tab invalidation loops / weird behavior”**

| Symptom                        | Likely cause                                          | Fix                                                                                                                                          |
| ------------------------------ | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Invalidations bounce endlessly | You broadcast on every received invalidation manually | Only broadcast when initiating locally (`observer.invalidate(..., { broadcast:true })`), and let remote tabs call plain `cache.invalidate()` |
| Messages ignored               | BroadcastChannel unsupported or blocked               | Ensure your environment supports `BroadcastChannel`, or rely on the localStorage fallback                                                    |
| Tab ignores all messages       | Instance ID filter excludes same-tab messages         | That’s intended: same-tab broadcasts are ignored for safety                                                                                  |

> Note
> Cross-tab receives call `cache.invalidate(msg.matcher)` (instrumented) **without re-broadcast**, preventing echo loops.

---

## **9.5.5 “`observer.watch()` throws `s.subscribe is not a function`”**

✅ Confirmed in provided sources:

* `cache-observer.js` calls `s.subscribe(...)` inside `watch()`.
* The provided `reactivity.js` signal implementation does **not** expose a `.subscribe` method.
* `effect-shim.js` exports a **function** `subscribe(src, cb)`, but does not attach `.subscribe` onto signals.

### Fix option A (recommended): Use `observe()` + `subscribe()` from `effect-shim.js`

```js
import { createCacheObserver } from "./cache-observer.js";
import { subscribe } from "./effect-shim.js";

const observer = createCacheObserver(cache);

const { value } = observer.observe("user:1"); // value is a signal/getter
const off = subscribe(value, (next) => {
  console.log("user:1 changed:", next);
});

// later: off();
```

### Fix option B: Use `observe()` + `effect()`

```js
import { effect } from "./effect-shim.js";

const { value } = observer.observe("user:1");

const dispose = effect(() => {
  const v = value();
  console.log("user:1 is now:", v);
});

// later: dispose();
```

### Fix option C (workaround): Patch signals with `.subscribe`

If you truly need `watch()` as-is:

```js
import { signal, subscribe } from "./effect-shim.js";

const s = signal(0);
s.subscribe = (cb) => subscribe(s, cb);
```

> Warning
> This is a workaround, not a guaranteed stable pattern. Prefer option A/B unless your project standardizes this extension.

---

## **9.5.6 “Persistence doesn’t write to localStorage”**

✅ Confirmed in this source:

* Persistence (`persistNow` / `schedulePersist`) exists,
* but `schedulePersist()` is only called after a successful `revalidate()` refresh.

| Symptom                                        | Likely cause                                                                     | Fix                                                                                                                                                                 |
| ---------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| You set values, refresh page, nothing restored | This module does not automatically persist on `cache.set()` in the provided code | If you need persistence on every write, use a cache backend that persists itself, or extend this module in your fork to call `schedulePersist()` on `set/del/clear` |

Also ensure:

* `localStorage` exists and is writable (private mode / storage restrictions can break it)
* `cache._raw` is a `Map` (this module persists by walking `_raw` entries)

---

# **9.6 Inspecting Runtime State Safely**

## **9.6.1 Use `metrics()` as your “health check”**

```js
console.log(observer.metrics());
/*
{
  counts: { hit: 10, miss: 2, set: 5, update: 1, ... },
  hist: { hit: [...], miss: [...] },
  listeners: 3,
  size: 42,
  last: { event: "update", key: null, dt: 0.12 }
}
*/
```

### What to look for

* **`miss` grows rapidly** → key mismatch, nullish storage, or read-before-write
* **`hit` grows rapidly** → hot-loop reads; consider throttling or memoizing consumers
* **`listeners` grows and never drops** → you forgot to call `stop()` or disposer returned from `on()/observe()/watch()`

> Note ✅ Confirmed
> `listeners` is tracked manually and does **not** represent *all* reactive subscriptions.
> For example, `select()` sets up effects but does not increment `listenersCount` in this source.

## **9.6.2 Use the bus for deep debug hooks**

Because `observer.bus` is exposed, you can attach hooks directly:

```js
const off = observer.bus.use({
  onEvent({ ev, payload }) {
    // runs inside the observer dispatch task
    if (ev === "error") debugger;
  }
});
```

---

# **9.7 Common “Gotchas” That Look Like Bugs**

## **9.7.1 Double scheduling: event dispatch then handler scheduling ✅ Confirmed**

`on(event, handler)` does not call your handler immediately. Instead:

1. observer emits → enqueues an internal dispatch task
2. dispatch task calls bus plugins
3. each `on()` handler enqueues its own run task

So handlers can appear “late” even under microtask mode.

### Debug move

Use `lane: "high"` on the handler temporarily:

```js
observer.on("set", console.log, { lane: "high" });
```

## **9.7.2 Low-lane coalescing hides repeated noise ✅ Confirmed**

Some low-lane tasks set a coalesce ID (`fn.__id`), e.g.:

* `hit:<key>`
* `watch:<key>` *(if low lane)*

That means “last write wins” and intermediate repeats may never run.

### Debug move

Use `"normal"` lane when diagnosing correctness.

## **9.7.3 Initial pattern scan depends on cache shape ✅ Confirmed**

Pattern observers attempt an initial scan using:

* `cache._raw.keys()` if available, else
* the observer’s internal `seenKeys` set

If your cache does **not** expose `_raw` and you pre-populated it before creating the observer, the initial scan may not find anything.

### Debug move

Prefer cache implementations that expose `_raw` as a `Map` (or ensure keys are set after observer is created).

## **9.7.4 `await revalidate()` does not mean “all keys refreshed” ✅ Confirmed**

`revalidate()` schedules fetches using `timeSlice()`, starts promises, and returns after iterating (time-sliced) — it does not await each fetch’s completion.

### Debug move

Wait for `refresh` events instead:

```js
const done = new Set();

observer.on("refresh", ({ key }) => {
  done.add(key);
});

await observer.revalidate("user:*");

// now you can poll `done` or add your own promise barrier
```

---

# **9.8 Summary**

By design, `cache-observer.js` is **debuggable without devtools** if you lean on:

* **Events** (`on`, `misses`) for real-time tracing
* **Metrics snapshots** (`metrics()`) for health monitoring
* **Plugins** (`use`, `bus.use`) for structured instrumentation

The most common “bugs” are actually:

* scheduled / sliced execution (`flush()` is your friend)
* low-lane coalescing hiding repeats
* nullish values counted as misses
* pattern/tag membership being additive in this source
* `watch()` relying on `.subscribe` even though the provided signals don’t expose it

---

Reply: **“Begin Chapter 10”** to continue.
