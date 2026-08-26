# **RawNode Reactive — `cache-observer.js` Documentation**

## **CHAPTER 6 — Configuration & Options Deep Dive**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

`createCacheObserver(cache, userOpts)` is intentionally **configurable**, because it sits at the intersection of:

* **Reactive UI** (signals, effects, selectors)
* **Cache ergonomics** (events, watches, invalidation)
* **Performance policy** (time slicing + scheduling mode)
* **Optional platform features** (LocalStorage persistence, cross-tab broadcast)

This chapter documents **every supported `userOpts` field**, how defaults are computed, and what each option *actually* changes at runtime — strictly based on the module’s source code.

> **Note**
> `createCacheObserver()` applies its configuration immediately and also **monkey patches** methods on the provided `cache` instance. Your options are not “passive”; they determine the behavior of the wrapped cache and the observer’s internal scheduler.

---

# **2. Configuration Resolution Model**

## **2.1 How defaults are computed**

Internally, options are built like this:

1. Read the **global Helpers policy** (if available) from `helpers.js` via `getHelpersPolicy()`.
2. Create a `cfg` object with defaults, then shallow-merge `userOpts` on top.
3. Compute `POLICY`:

   * `mode` = `cfg.schedule`
   * `budgetMs` = clamped integer from `cfg.budgetMs`
4. Write the policy back to `helpers.js` using `setHelpersPolicy()` (if present) so the rest of the stack can align.

### **Important side effect**

✅ **Confirmed:** `createCacheObserver()` will call:

* `setHelpersPolicy({ mode: POLICY.mode, sliceMs: POLICY.budgetMs })`

That means **your cache observer may change scheduling behavior across other modules** that consult `helpers.js`.

> **Warning**
> If you run multiple observers (or other modules) with different scheduling expectations, whichever module calls `setHelpersPolicy()` last effectively “wins” the shared policy.

---

## **2.2 Options override rules**

* `userOpts` overrides defaults via `Object.assign(defaults, userOpts || {})`.
* `budgetMs` is normalized to an integer and clamped:

  * `1 ≤ budgetMs ≤ 50`
* `schedule` is not validated beyond usage:

  * only `"raf"` and `"idle"` get special behavior; everything else behaves as `"microtask"`.

---

# **3. Options Reference**

## **3.1 Options table**

| Option     | Type                                                     |                                    Default | Meaning                                                              | Notes                                                                                               |
| ---------- | -------------------------------------------------------- | -----------------------------------------: | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `schedule` | `"microtask" \| "raf" \| "idle" \| string`               | `getHelpersPolicy().mode` or `"microtask"` | Controls how the observer yields between drain slices.               | Values other than `"raf"`/`"idle"` behave like `"microtask"`.                                       |
| `budgetMs` | `number`                                                 |        `getHelpersPolicy().sliceMs` or `7` | Per-drain time budget (ms) before yielding.                          | Clamped to `1..50`.                                                                                 |
| `emitHits` | `boolean`                                                |                                     `true` | Emits `"hit"` events when `cache.get()` returns a non-nullish value. | Uses low-priority coalesced events.                                                                 |
| `persist`  | `false \| true \| { key?: string, throttleMs?: number }` |                                    `false` | Enables LocalStorage snapshot persistence (write-only).              | Requires `localStorage` and `cache._raw instanceof Map`. No restore behavior exists in this module. |
| `crossTab` | `false \| true \| { channel?: string }`                  |                                    `false` | Enables cross-tab broadcast for invalidation/revalidation messages.  | Prefers `BroadcastChannel`, falls back to `storage` events.                                         |
| `fetcher`  | `null \| (key, prev, meta, signal) => Promise<any>`      |                                     `null` | Enables SWR-style `revalidate()` refresh behavior.                   | If not a function, `revalidate()` becomes a no-op.                                                  |
| `plugins`  | `Array<object>`                                          |                                       `[]` | Pre-installs observer bus plugins.                                   | Plugins are “never-throw”; errors are swallowed.                                                    |
| `debug`    | `boolean`                                                |                                    `false` | Reserved flag.                                                       | ✅ Confirmed: present in config; ⚠️ Needs verification: not used elsewhere in this module.           |

---

# **4. Scheduler Options (`schedule`, `budgetMs`)**

## **4.1 Mental model: “Drain slices”**

The observer maintains three internal lanes:

* **HIGH** (structural / important)
* **NORMAL** (standard)
* **LOW** (metrics-like events: hits/misses, coalesced)

Work is processed in a fair round-robin loop:

```
HIGH → NORMAL → LOW → (yield) → repeat
```

`budgetMs` is the **maximum work time per drain pass** before yielding.

### **What “yield” means**

* `schedule: "microtask"` → yields via `Promise.resolve()` (fastest)
* `schedule: "raf"` → yields via `requestAnimationFrame` (aligns with frames)
* `schedule: "idle"` → yields via `requestIdleCallback` with a 50ms timeout fallback

> **Tip**
> If you have heavy UI work happening near cache reads/writes, `"raf"` often produces smoother behavior than `"microtask"` because it naturally batches work per frame.

---

## **4.2 `budgetMs` clamping and implications**

✅ **Confirmed behavior:**

* `budgetMs` is integer-coerced: `cfg.budgetMs | 0`
* Default fallback: `7`
* Clamp: `1..50`

### Practical guidance

* `budgetMs: 5–10`
  Balanced default. Keeps drains short enough to reduce long tasks.
* `budgetMs: 1–3`
  Extremely cooperative; maximum responsiveness; may increase total processing overhead.
* `budgetMs: 16–50`
  More throughput per drain; risk of jank if you emit many events or update many observers at once.

---

## **4.3 Recommended scheduler presets**

### **Preset: UI-first**

```js
const observer = createCacheObserver(cache, {
  schedule: "raf",
  budgetMs: 8,
});
```

### **Preset: background-first**

```js
const observer = createCacheObserver(cache, {
  schedule: "idle",
  budgetMs: 10,
});
```

### **Preset: lowest latency**

```js
const observer = createCacheObserver(cache, {
  schedule: "microtask",
  budgetMs: 7,
});
```

> **Note**
> These are usage recommendations. The module itself does not enforce environment-specific defaults other than using `helpers.js` policy when present.

---

# **5. Instrumentation Options (`emitHits`, `debug`)**

## **5.1 `emitHits`**

When `emitHits: true`, successful `cache.get(key)` calls (where the value is **non-nullish**) enqueue a low-priority `"hit"` event:

* Event name: `"hit"`
* Payload: `{ key, value }`
* Lane: LOW
* **Coalesced by key**: multiple hits for the same key can collapse to the last one before drain runs.

✅ **Confirmed detail:** A “hit” requires `value != null`.

> **Warning**
> This means `null` is treated as a cache miss-like result. If your cache intentionally stores `null`, the observer will:
>
> * **not** emit `"hit"` for that read
> * enqueue a `"miss"` event instead
>   This is by design of the check `v != null`, not a bug in your app.

---

## **5.2 `debug`**

✅ **Confirmed:** `debug` exists in the config object.
⚠️ **Needs verification:** This module does not branch on `cfg.debug` anywhere else.

Practical takeaway:

* You can set `debug: true` for forward compatibility,
* but do not expect it to change behavior today.

---

# **6. Persistence (`persist`)**

## **6.1 What persistence does (and does not do)**

✅ **Confirmed:** When enabled, persistence writes a snapshot to LocalStorage:

* Key: `persist.key || "rnr-cache"`
* Value: `stableStringify(dumpObject)`

✅ **Confirmed limitations:**

* This module **does not restore** from LocalStorage on startup.
* Persistence is best-effort and failure-safe (errors produce `"error"` events).

> **Warning**
> If you need “restore on boot”, that must be implemented outside this module (e.g., load from LocalStorage and manually seed your cache before creating the observer).

---

## **6.2 Accepted forms**

### `persist: false`

Persistence disabled (default).

### `persist: true`

Uses implicit defaults:

* `key: "rnr-cache"`
* `throttleMs: 250`

### `persist: { key, throttleMs }`

Custom configuration.

---

## **6.3 Requirements for persistence to actually write**

Persistence writes are skipped unless:

1. `localStorage` exists, and
2. `cache._raw instanceof Map`

✅ **Confirmed:** the module explicitly checks `cache._raw instanceof Map`.

That means persistence is designed primarily for caches that expose their backing store as:

```js
cache._raw = new Map();
```

---

## **6.4 What gets written**

The module iterates `cache._raw.entries()` and builds a plain object:

* If an entry looks like `{ v: ... }`, it stores `rec.v`
* Otherwise, it stores the whole record

This is intentionally shape-agnostic:

```js
dump[k] = (rec && rec.v !== undefined) ? rec.v : rec;
```

> **Note**
> This allows compatibility with “record caches” that store TTL metadata alongside `v`.

---

## **6.5 When persistence writes occur**

✅ **Confirmed:** persistence writes are scheduled from the **SWR revalidation path**:

* After a successful `fetcher()` refresh and `cache.set(k, v)`, it calls `schedulePersist()`.

⚠️ **Needs verification:** There is no persistence scheduling on ordinary `cache.set()` calls in this module.

Practical implication:

* If you want persistence snapshots on every write, you need to do one of:

  * call your own persistence layer,
  * or plug in via events (see §8),
  * or rely on `revalidate()` as the persistence trigger.

---

## **6.6 Persistence example**

```js
import { createCacheObserver } from "./cache-observer.js";

const observer = createCacheObserver(cache, {
  persist: {
    key: "my-app-cache",
    throttleMs: 500,
  },
});
```

---

# **7. Cross-Tab Synchronization (`crossTab`)**

## **7.1 What it’s for**

Cross-tab sync is meant to keep caches “loosely consistent” when:

* you invalidate data in one tab,
* and want other tabs to invalidate / refresh too.

This module broadcasts **coarse messages**:

* `{ kind: "invalidate", matcher }`
* `{ kind: "revalidate", matcher }`

And includes an instance identifier to avoid echo loops.

---

## **7.2 Accepted forms**

### `crossTab: false`

Disabled (default).

### `crossTab: true`

Enabled with default channel name:

* `BroadcastChannel("rnr-cache")` if available

### `crossTab: { channel: string }`

Custom channel name when using `BroadcastChannel`.

---

## **7.3 Transport behavior

### Preferred: `BroadcastChannel`

✅ **Confirmed:** If `BroadcastChannel` exists:

* Observer opens channel: `new BroadcastChannel(channelName)`
* Incoming messages are handled as:

  * ignore if `msg.from === INSTANCE_ID`
  * if `kind === "invalidate"` → `cache.invalidate(msg.matcher)`
  * if `kind === "revalidate"` → `revalidate(msg.matcher)` (best effort)

### Fallback: LocalStorage `"storage"` events

✅ **Confirmed:** If BroadcastChannel is unavailable but `localStorage` exists:

* It writes to `localStorage["__rnr_cache_msg"]`
* Other tabs receive a `"storage"` event
* They parse the message and call `cache.invalidate(m.matcher)`

> **Warning**
> In the LocalStorage fallback path, the code does **not** branch on `kind`; it always invalidates.
> So broadcasting `"revalidate"` effectively becomes “invalidate only” in fallback mode.

---

## **7.4 Broadcast usage**

Broadcasting happens only when you opt-in per call:

* `observer.invalidate(matcher, { broadcast: true })`
* `observer.revalidate(matcher, { broadcast: true })`

This is deliberate: it prevents noisy network-wide cache churn.

---

# **8. Fetcher + SWR Revalidation (`fetcher`)**

## **8.1 What enabling `fetcher` unlocks**

If you provide a function:

```js
fetcher: async (key, prev, meta, signal) => { ... }
```

then `observer.revalidate()` becomes active.

If `fetcher` is not a function:

* ✅ **Confirmed:** `revalidate()` returns immediately and does nothing.

---

## **8.2 Fetcher signature (code-truth)**

When invoked, the module calls:

* `key` → string
* `prev` → `cache.get(key)` at the time revalidation starts
* `meta` → `{ age: (orig.info && orig.info(key)) || null }`
* `signal` → `AbortController.signal` if available

> **Note**
> The `meta.age` field actually contains whatever `cache.info(key)` returns (or `null`).
> If your `info()` returns `{ ttl, age }`, that entire object becomes `meta.age`. This is the exact behavior.

---

## **8.3 Singleflight behavior**

✅ **Confirmed:**

* The observer keeps an internal `inFlight` map keyed by cache key.
* If a key is already in flight, it skips starting another fetch for that key.

This prevents duplicate fetches across overlapping `revalidate()` calls.

---

## **8.4 Timeout behavior (`revalidate(..., { timeoutMs })`)**

✅ **Confirmed:**

* `timeoutMs` stops *scheduling new fetches* after the deadline.
* It does **not** cancel already-started fetches.
* The deadline check is performed while iterating keys.

So:

* `timeoutMs` is “budget for starting work”, not “network request timeout”.

If you need true cancellation:

* implement it in your `fetcher()` using the passed `signal`.

---

## **8.5 A critical gotcha: `revalidate()` does not await fetch completion**

✅ **Confirmed:**

* The module starts `fetcher()` calls inside an async IIFE and stores the promise in `inFlight`,
* but it does **not** `await` those promises before returning from `revalidate()`.

Practical implication:

* `await observer.revalidate(...)` means:

  * “I have scheduled refreshes”
  * not “refreshes are finished”

If you need “wait until finished”, you must build that on top (e.g., watch `"refresh"` events, or expose `inFlight` externally via a plugin).

---

## **8.6 Fetcher example**

```js
const observer = createCacheObserver(cache, {
  fetcher: async (key, prev, meta, signal) => {
    // Example: fetch JSON for a cache key treated as a URL
    const res = await fetch(key, { signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  },
});
```

---

# **9. Plugins (`plugins`)**

## **9.1 Plugin system overview**

The observer uses a tiny internal plugin bus:

* `bus.use(pluginObject)` to install
* `bus.call(hookName, ...args)` to emit hooks
* Errors inside plugins are swallowed (never-throw policy)

✅ **Confirmed:** installed plugins may implement:

* `onEvent({ ev, payload })`
* `onMetric({ counts, ev, dt })`
* `onError(error)`

> **Tip**
> Plugins are the cleanest way to integrate logging, analytics, devtools overlays, or production telemetry without coupling those concerns into your cache logic.

---

## **9.2 Installing plugins**

### Via config

```js
const observer = createCacheObserver(cache, {
  plugins: [
    {
      onEvent({ ev, payload }) {
        console.log("[cache]", ev, payload);
      },
      onError(err) {
        console.warn("[cache error]", err);
      },
    },
  ],
});
```

### At runtime

```js
const off = observer.use({
  onMetric(m) {
    // m.counts, m.ev, m.dt
  },
});

// later
off();
```

---

## **9.3 Recommended plugin patterns**

### “Only log high-signal events”

```js
const observer = createCacheObserver(cache, {
  plugins: [{
    onEvent({ ev, payload }) {
      if (ev === "error" || ev === "invalidate" || ev === "clear") {
        console.log(ev, payload);
      }
    }
  }]
});
```

### “Collect metrics for an overlay”

```js
const metrics = [];
const observer = createCacheObserver(cache, {
  plugins: [{
    onMetric({ ev, dt }) {
      metrics.push({ ev, dt, at: Date.now() });
      if (metrics.length > 200) metrics.shift();
    }
  }]
});
```

---

# **10. Copy/Paste Config Examples (Runnable)**

Below is a minimal cache implementation you can use to try configurations quickly.

> **Note**
> This is a demo cache for documentation/testing only — not a canonical RawNode cache.

```js
function createMemoryCache() {
  const _raw = new Map(); // key -> { v, t0, ttl }

  return {
    _raw,

    get(key) {
      const rec = _raw.get(key);
      if (!rec) return undefined;
      if (rec.ttl > 0 && (Date.now() - rec.t0) >= rec.ttl) {
        // expired: keep record for info(), but treat as missing
        return undefined;
      }
      return rec.v;
    },

    set(key, value, ttl = 0 /*ms*/, swr = 0) {
      _raw.set(String(key), { v: value, t0: Date.now(), ttl: ttl | 0, swr: swr | 0 });
      return true;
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
      return { ttl: rec.ttl, age: Date.now() - rec.t0 };
    },
  };
}
```

---

## **10.1 Balanced defaults**

```js
import { createCacheObserver } from "./cache-observer.js";

const cache = createMemoryCache();

const observer = createCacheObserver(cache, {
  schedule: "microtask",
  budgetMs: 7,
});
```

---

## **10.2 UI-friendly scheduling + reduced noise**

```js
const observer = createCacheObserver(cache, {
  schedule: "raf",
  budgetMs: 8,
  emitHits: false,
});
```

---

## **10.3 Cross-tab invalidation**

```js
const observer = createCacheObserver(cache, {
  crossTab: { channel: "my-app-cache" },
});

observer.invalidate("user:*", { broadcast: true });
```

---

## **10.4 SWR refresh + persistence snapshot on refresh**

```js
const observer = createCacheObserver(cache, {
  fetcher: async (key) => {
    // key is treated as a URL here for demo purposes
    const r = await fetch(`/api/cache/${encodeURIComponent(key)}`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  },

  persist: { key: "my-cache-snapshot", throttleMs: 400 },
});

observer.revalidate("user:*", { broadcast: true, timeoutMs: 100 });
```

---

# **11. Summary**

In this module:

* `schedule` + `budgetMs` define the **cooperative scheduler** used to drain observer work.
* The observer will **align** the shared `helpers.js` policy to those values.
* `emitHits` controls whether read hits produce low-priority events.
* `persist` provides **LocalStorage write snapshots** (best-effort, Map-backed, no restore).
* `crossTab` provides **best-effort invalidation/revalidation signaling** across tabs.
* `fetcher` enables SWR-style refresh via `revalidate()`.
* `plugins` let you hook events/metrics/errors without coupling.

---

Reply: **“Begin Chapter 7”** to continue.
