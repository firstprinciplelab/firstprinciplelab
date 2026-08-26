# **RawNode Reactive — cache-observer.js Documentation**

## **CHAPTER 10 — Security & Safety Notes**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Security Surface Overview**

`cache-observer.js` is not a DOM module and does not parse/execute HTML. Its security and safety profile is primarily shaped by three features:

1. **Data persistence** (optional): snapshotting the cache to `localStorage`.
2. **Cross-tab coordination** (optional): `BroadcastChannel` (or `localStorage` storage-events fallback) for invalidations/revalidations.
3. **User-provided code hooks**: `fetcher` (network/data loader) and `plugins` (event/metric/error hooks).

> **Note**
> The module’s **defaults are conservative** for security-sensitive apps:
>
> * `persist: false`
> * `crossTab: false`
> * no fetcher by default (`fetcher: null`)
>
> The main risk is not “remote exploitation”, but **accidental data exposure** (persisting/logging sensitive values) and **trust boundary confusion** (treating cross-tab messaging as authentication or integrity).

---

# **2. Data-at-Rest: Persistence to localStorage**

## **2.1 What persistence does (and does not) do**

If `persist` is enabled, the observer defines an internal `persistNow()` that:

* Reads `cache._raw` **only if it is a `Map`**.
* Creates a plain object dump of entries.
* Serializes using `stableStringify(...)`.
* Writes to `localStorage.setItem(persistKey, json)`.

**Important limitation (✅ Confirmed):** in the current code, persistence is only scheduled from **`revalidate()` success**:

```js
if (persistCfg) schedulePersist();
```

There is **no automatic persistence** on every `cache.set()` / `cache.del()` / `cache.clear()`.

> **Implication**
> `persist: true` does not mean “every write is persisted”. It currently means: “if you use `revalidate()` and it refreshes values, a persisted snapshot may be written later.”

## **2.2 Security properties of localStorage persistence**

### ✅ Confirmed behaviors

* The data is stored **unencrypted**.
* The storage is readable by **any JavaScript running on the same origin**.
* The storage persists across reloads until cleared (browser behavior).
* Failures (quota exceeded, serialization issues, etc.) are caught and emitted via `emit("error", ...)`.

### Risks & guidance

> **Warning**
> Do **not** persist secrets, tokens, session identifiers, private profile data, or anything you wouldn’t be comfortable exposing to:
>
> * any third-party script running on your origin,
> * browser extensions with page access,
> * anyone with local machine access via DevTools.

Because persistence is “snapshot style”, it’s easy to accidentally persist a *lot* more than intended.

### Subtle data-shape leak (✅ Confirmed)

The persistence dump stores each `_raw` entry as:

```js
dump[k] = rec && rec.v !== undefined ? rec.v : rec;
```

So if your cache uses internal record objects (`{ v, ttl, ... }`), you may persist **either the raw record or just the value**, depending on whether `rec.v` is defined.

> **Best practice**
> If you enable persistence, use a cache implementation where `_raw` maps keys → raw values (not internal record objects), or accept that metadata could be persisted.

## **2.3 Recommended “safe persistence” posture**

### ✅ Strict mode: disable persistence

```js
import { createCacheObserver } from "./cache-observer.js";

const obs = createCacheObserver(cache, {
  persist: false,
});
```

### 🧪 “Allowed persistence” mode: only for non-sensitive UI cache

```js
const obs = createCacheObserver(cache, {
  persist: { key: "rnr-cache:ui", throttleMs: 500 },
});
```

Use a dedicated key namespace (`rnr-cache:ui`, `rnr-cache:public`, etc.) to reduce collisions.

---

# **3. Cross-Tab Messaging: BroadcastChannel / storage-event**

## **3.1 What crossTab actually means here**

If `crossTab` is enabled, the module will:

* Try `new BroadcastChannel(channelName)` if supported.
* Otherwise add a `window.addEventListener("storage", ...)` listener for key `__rnr_cache_msg`.

When you call:

* `observer.invalidate(matcher, { broadcast: true })`
* `observer.revalidate(matcher, { broadcast: true })`

…the observer will broadcast a message:

```js
{
  scope: "rnr-cache",
  from: INSTANCE_ID,
  kind: "invalidate" | "revalidate",
  matcher
}
```

Incoming messages are ignored if:

* `msg.scope !== "rnr-cache"`
* `msg.from === INSTANCE_ID` (self-message suppression)

Then:

* `"invalidate"` triggers `cache.invalidate(msg.matcher)`
* `"revalidate"` triggers `revalidate(msg.matcher)` best-effort

> **Note**
> Cross-tab messaging here is **coordination**, not security.
> It provides **no authentication**, **no integrity**, and **no authorization** beyond browser same-origin boundaries.

## **3.2 Trust boundaries & threat model**

### ✅ Confirmed: same-origin only

* `BroadcastChannel` is scoped to **same origin**.
* `storage` events are also same-origin and only fire across documents of the same origin.

### What that means

* Any script running on your origin can send invalidation events.
* If your origin includes third-party scripts, treat cross-tab invalidation as **untrusted input** in the broad sense.

> **Warning**
> Do not use cross-tab invalidation as a “security signal” (e.g., “log out user everywhere”).
> This mechanism can be triggered by any code running on the origin.

## **3.3 Serialization gotcha: broadcast matchers must be serializable**

### BroadcastChannel path (✅ Confirmed)

BroadcastChannel uses structured cloning. If `matcher` contains non-cloneable values (like functions), posting may throw, and the code **swallows the error**.

### localStorage path (✅ Confirmed and important)

The fallback uses:

```js
localStorage.setItem("__rnr_cache_msg", JSON.stringify(msg));
```

If `matcher` is a function, `JSON.stringify` will omit it. The receiver will then do:

```js
cache.invalidate(m.matcher);
```

…and if `m.matcher` is `undefined`, the observer’s invalidate matcher logic treats `null/undefined` as “match all” (`arg == null ? true : ...`), leading to **invalidate everything**.

> **Warning**
> When using `{ broadcast: true }`, only broadcast **serializable matchers**:
>
> ✅ Good:
>
> * `"users:*"` (glob string)
> * `"users:"` (prefix-style)
> * `{ tag: "users" }`
>
> ⚠️ Risky / not recommended:
>
> * `(key) => key.startsWith("users:")` (predicate function)

### Recommended safe usage pattern

```js
// ✅ Cross-tab safe: string glob
observer.invalidate("users:*", { broadcast: true });

// ✅ Cross-tab safe: tag selector
observer.invalidate({ tag: "users" }, { broadcast: true });

// ❌ Not cross-tab safe (predicate) — do not broadcast
observer.invalidate((key) => key.startsWith("users:"), { broadcast: true });
```

## **3.4 Collision avoidance**

If multiple apps share an origin:

* Use a dedicated channel: `crossTab: { channel: "my-app-cache" }`
* Avoid conflicts with other code that might also use `__rnr_cache_msg` or `"rnr-cache"`.

```js
const observer = createCacheObserver(cache, {
  crossTab: { channel: "myapp:rnr-cache" },
});
```

---

# **4. Event Payloads Can Leak Sensitive Values**

The observer emits events via its internal bus (`bus.call("onEvent", ...)`) and exposes:

* `observer.on(eventName, handler)`
* `observer.bus` (full bus)
* `observer.use(plugin)` (plugin install)

Many events carry **values**:

* `"hit"` includes `{ key, value }` (only if `emitHits: true`)
* `"set"` includes `{ key, value, prev }`
* `"update"` includes `{ key, value, prev }`
* `"evict"` includes `{ key, prev }`
* `"refresh"` includes `{ key, value }`

> **Warning**
> If you attach logging plugins or forward events to analytics, you may accidentally exfiltrate cached data.

## **4.1 Hardening: reduce “ambient value logging”**

### Disable hit events (reduces high-volume value exposure)

```js
const observer = createCacheObserver(cache, {
  emitHits: false,
});
```

This prevents `"hit"` events from being emitted, but **does not** remove values from `"set"`/`"update"` payloads.

### Use a redacting plugin for observability pipelines

You can install a plugin that redacts values before logging externally.

```js
const observer = createCacheObserver(cache, {
  plugins: [
    {
      onEvent({ ev, payload }) {
        // Only log keys/types — avoid dumping full values
        if (payload && typeof payload === "object") {
          const safe = { ...payload };
          if ("value" in safe) safe.value = "[REDACTED]";
          if ("prev" in safe) safe.prev = "[REDACTED]";
          console.log("[cache]", ev, safe);
        } else {
          console.log("[cache]", ev, payload);
        }
      }
    }
  ]
});
```

> **Note**
> Plugins are treated as trusted code. The observer never prevents a plugin from reading event values.

---

# **5. User-Provided fetcher Safety**

## **5.1 What the observer guarantees**

If you provide `fetcher`, `revalidate()` will:

* Build a key list from:

  * glob string / prefix string / tag / predicate / exact key
* Single-flight per key (`inFlight` map)
* Create an `AbortController` if available and pass `signal` to your fetcher
* Catch errors and emit `"error"` event; errors do **not** throw outward
* On success: `cache.set(key, value)` and emit `"refresh"`

Fetcher signature (✅ Confirmed):

```js
fetcher(key, prev, meta, signal) => Promise<any>
```

`meta` is passed as:

```js
{ age: (orig.info && orig.info(k)) || null }
```

So `meta.age` is actually either the output of `cache.info(k)` or `null`.

## **5.2 What you must secure yourself**

The observer **does not**:

* sanitize keys,
* validate URLs,
* restrict network destinations,
* protect against SSRF-like mistakes (mostly a server concern, but relevant in SSR contexts),
* enforce timeouts (it has `timeoutMs` for overall slicing, not per-request network timeouts).

> **Best practice**
> If cache keys can be influenced by user input, treat keys as **untrusted strings** inside your fetcher:
>
> * validate format (`users:123`, not arbitrary URLs)
> * encode when building URLs (`encodeURIComponent`)
> * apply allow-lists for endpoint domains (SSR environments)
> * handle aborts properly

### Safe fetcher example

```js
const observer = createCacheObserver(cache, {
  fetcher: async (key, prev, meta, signal) => {
    // Allow only "users:<id>" keys
    if (!/^users:\d+$/.test(key)) return prev;

    const id = key.split(":")[1];
    const res = await fetch(`/api/users/${encodeURIComponent(id)}`, { signal });

    if (!res.ok) throw new Error(`Fetch failed: ${res.status}`);
    return res.json();
  }
});
```

---

# **6. “Invalidate All” is Easy to Trigger**

Several flows treat a `null`/`undefined` matcher as “match everything”.

* `cache.invalidate(arg)` wrapper uses: `arg == null ? true : ...`
* Cross-tab localStorage broadcast can drop non-serializable matchers, resulting in `undefined`.

> **Warning**
> Avoid calling `invalidate(undefined)` accidentally, especially when wiring UI buttons, devtools actions, or cross-tab signals.

### Defensive wrapper pattern

```js
function safeInvalidate(observer, matcher, opts) {
  if (matcher == null) return;           // ignore accidental nullish
  observer.invalidate(matcher, opts);
}

// Use:
safeInvalidate(observer, "users:*", { broadcast: true });
```

---

# **7. SSR / Node Safety Notes**

The module is written to run in both browser and Node-like environments (`/* eslint-env browser, node */`), but:

* `localStorage` persistence requires a real browser `localStorage`.
* `BroadcastChannel` requires browser support.
* The module **monkeypatches** cache methods (`get/set/del/invalidate/clear`).

> **Warning**
> In SSR environments, never share a single global cache across users/requests if it can contain user-specific data.
> That’s a general SSR safety rule, but it becomes more critical when you add:
>
> * persistence
> * cross-tab coordination (in browser)
> * instrumentation plugins that may log values

---

# **8. Security Hardening Checklist**

Use this as a production sanity pass:

* [ ] **Disable persistence** unless you are caching non-sensitive data.
* [ ] If persistence is enabled: use a **namespaced key** (`persist.key`) and accept it’s **unencrypted**.
* [ ] If cross-tab is enabled: use a **custom channel name** and broadcast only **serializable matchers**.
* [ ] Avoid logging full event payloads; redact `value`/`prev`.
* [ ] Treat `fetcher` keys as untrusted strings; validate and sanitize.
* [ ] Avoid `invalidate(undefined)` flows; add small defensive guards in app code.

---

# **9. Summary**

`cache-observer.js` is safe-by-design in the sense that it:

* does not execute code from strings,
* does not interact with the DOM,
* wraps plugin calls and internal scheduling in defensive `try/catch`,
* defaults to non-persistent, single-tab behavior.

The practical security risks are almost entirely **opt-in**:

* persisting cache snapshots into `localStorage`,
* broadcasting invalidations across tabs,
* logging event payloads,
* writing a `fetcher` that trusts cache keys too much.

---

Reply: **“Begin Chapter 11”** to continue.
