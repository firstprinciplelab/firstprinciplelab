# **RawNode Reactive — `resources/assets/js/reactive/libs/storage.js` Documentation**

## **CHAPTER 16 — Production Deployment Checklist & Final Quality Gate**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **16.1 Chapter Purpose**

This chapter is the **final production-readiness pass** for RawNode Reactive Storage.

It does not introduce new APIs. Instead, it turns the full documentation into an actionable deployment guide:

* How to configure the driver safely
* How to choose persistence policy per environment
* How to validate IndexedDB availability
* How to plan TTL, cleanup, compaction, and quota handling
* How to harden key naming and snapshots
* How to verify the module before shipping

Use this chapter before deploying `storage.js` into a production RawNode Reactive app.

---

# **16.2 Recommended Production Baseline**

For most apps, start with this baseline:

```js
import {
  configureIDBScheduler,
  idbPersistence,
  estimateIDBUsage,
  sweepExpired,
  compactIDB,
} from "./storage.js";

configureIDBScheduler({
  mode: "raf",
  sliceMs: 6,
});

export const cache = idbPersistence({
  dbName: "rawnode-reactive-cache",
  version: 1,
  store: "kv",

  indexes: {
    ttlIndex: true,
    tagIndex: true,
  },

  payload: {
    maxChunkBytes: 512 * 1024,
    useCompression: false,
    useEncryption: false,
  },

  scheduler: {
    mode: "raf",
    sliceMs: 6,
  },

  channel: "rnr-idb",

  onError(error) {
    console.warn("[rawnode-storage]", {
      name: error?.name,
      message: error?.message,
      stack: error?.stack,
    });
  },
});
```

This configuration prioritizes:

* Smooth UI behavior (`raf`, small slices)
* Default schema compatibility (`store: "kv"`)
* TTL and tag indexes enabled
* Predictable maintenance helper behavior
* No compression/encryption surprises unless deliberately enabled later

> Tip
> Keep `store: "kv"` unless you have a strong reason to customize it. Several maintenance helpers assume the default `"kv"` store.

---

# **16.3 Production Decision Matrix**

Use this matrix when choosing options.

| Requirement                        | Recommended Configuration                                                     | Why                                                     |
| ---------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------- |
| General cache/resource persistence | `idbPersistence({ store: "kv" })`                                             | Keeps maintenance helpers compatible                    |
| Smooth UI during scans/writes      | `scheduler: { mode: "raf", sliceMs: 5-8 }`                                    | Yields between slices in render-friendly timing         |
| Background cleanup                 | `configureIDBScheduler({ mode: "idle" })` before maintenance-heavy flows      | Lets cleanup run opportunistically where supported      |
| Large JSON payloads                | Increase `payload.maxChunkBytes`; optionally enable compression               | Reduces chunk count and/or storage usage                |
| Frequent invalidation by group     | Enable `indexes.tagIndex` and use `tags`                                      | Supports tag-based scans                                |
| Expiring cached API data           | Enable `indexes.ttlIndex`; always write with `ttl`                            | Makes sweep operations more useful                      |
| Sensitive data                     | Prefer not storing it; if unavoidable, enable encryption and verify `rec.enc` | Encryption is best-effort and metadata is still visible |
| Cross-tab invalidation             | Keep `channel: "rnr-idb"` and listen with native `BroadcastChannel`           | Built-in helper has event-shape caveats                 |
| Snapshot-based debugging           | Disable compression/encryption/chunking for that store                        | Snapshot export is safest for simple JSON entries       |

---

# **16.4 Environment Probe Before Real Use**

`available()` tells you whether IndexedDB is detected, but the safest production pattern is a real write/read/delete probe.

```js
import { idbPersistence } from "./storage.js";

export async function probeStorage(dbName = "rawnode-reactive-cache") {
  const driver = idbPersistence({
    dbName,
    onError(error) {
      console.warn("[storage probe]", error?.name, error?.message);
    },
  });

  if (!driver.available()) {
    return {
      ok: false,
      mode: "memory",
      reason: "IndexedDB is not available",
    };
  }

  const key = "__rnr_probe__";

  try {
    await driver.set(key, { ok: true, at: Date.now() }, { ttl: 5_000 });

    const value = await driver.get(key);
    await driver.del(key);

    return {
      ok: !!(value && value.ok === true),
      mode: "indexeddb",
      reason: value && value.ok === true ? "read/write successful" : "probe read failed",
    };
  } catch (error) {
    return {
      ok: false,
      mode: "indexeddb",
      reason: error?.message || String(error),
    };
  } finally {
    await driver.close();
  }
}
```

> Note
> `set()` is intentionally fail-soft in some paths, so the real test is the follow-up `get()`.

---

# **16.5 Key Naming Strategy**

A production cache should never use random, inconsistent key names. Good keys make invalidation, scans, and debugging predictable.

## **16.5.1 Recommended key namespaces**

```txt
api:<method>:<url-or-resource-id>
route:<path>
resource:<type>:<id>
user:<id>:<scope>
settings:<name>
hydration:<route-or-component>
debug:<name>
```

## **16.5.2 Example key helpers**

```js
export const cacheKeys = {
  api(method, url) {
    return `api:${String(method).toUpperCase()}:${url}`;
  },

  route(path) {
    return `route:${path}`;
  },

  user(id, scope = "profile") {
    return `user:${id}:${scope}`;
  },

  resource(type, id) {
    return `resource:${type}:${id}`;
  },
};
```

## **16.5.3 Avoid sensitive metadata in keys**

Avoid keys like:

```txt
auth:refresh-token
email:alice@example.com
payment-card:4242
private-message:user-123
```

Prefer opaque or scoped identifiers:

```txt
session:state
user:u_9f31b2:profile
resource:avatar:u_9f31b2
```

> Warning
> Encryption only protects payload bytes when it succeeds. Keys, tags, TTL timestamps, chunk keys, and metadata remain visible.

---

# **16.6 TTL Policy for Production**

TTL is one of the most important production controls because it limits cache growth.

## **16.6.1 Suggested TTL tiers**

| Data Type            |                 Suggested TTL | Reason                             |
| -------------------- | ----------------------------: | ---------------------------------- |
| User profile summary |                `5–15 minutes` | Usually changes occasionally       |
| Feature flags        |                 `1–5 minutes` | Often needs freshness              |
| Route HTML snapshot  |        `30 seconds–5 minutes` | Depends on app update frequency    |
| Static lookup tables |                  `1–24 hours` | Usually stable                     |
| Session-related data | Very short, or do not persist | Avoid sensitive long-lived storage |
| Debug snapshots      |                Manual cleanup | Should not live forever            |

## **16.6.2 TTL constants**

```js
export const TTL = {
  SECOND: 1_000,
  MINUTE: 60_000,
  HOUR: 3_600_000,

  API_FAST: 30_000,
  API_NORMAL: 5 * 60_000,
  API_STABLE: 60 * 60_000,
};
```

## **16.6.3 Usage**

```js
import { cache } from "./cache.js";
import { TTL } from "./ttl.js";

await cache.set("api:GET:/api/me", { id: 1, name: "Ada" }, {
  ttl: TTL.API_NORMAL,
  tags: ["api", "user"],
});
```

> Warning
> TTL is soft expiration. Expired records may remain on disk until read, swept, or compacted.

---

# **16.7 Maintenance Schedule**

A production cache should have a simple maintenance rhythm.

## **16.7.1 Startup sweep**

Run this when the app starts:

```js
import { sweepExpired } from "./storage.js";

await sweepExpired("rawnode-reactive-cache");
```

This removes expired records from the default `"kv"` store.

---

## **16.7.2 Quota-aware compaction**

Run compaction when storage usage is high:

```js
import { estimateIDBUsage, compactIDB } from "./storage.js";

export async function compactIfNeeded(dbName = "rawnode-reactive-cache") {
  const { usage, quota } = await estimateIDBUsage();

  if (!quota) {
    return { ran: false, reason: "quota unavailable" };
  }

  const ratio = usage / quota;

  if (ratio < 0.85) {
    return { ran: false, reason: "usage below threshold", usage, quota };
  }

  const result = await compactIDB(dbName);

  return {
    ran: true,
    usage,
    quota,
    freed: result.freed,
  };
}
```

---

## **16.7.3 Interval-based maintenance**

```js
import { sweepExpired, compactIDB } from "./storage.js";

export function startStorageMaintenance({
  dbName = "rawnode-reactive-cache",
  sweepEveryMs = 30 * 60_000,
  compactEveryMs = 6 * 60 * 60_000,
} = {}) {
  const sweepTimer = setInterval(() => {
    sweepExpired(dbName).catch(() => {});
  }, sweepEveryMs);

  const compactTimer = setInterval(() => {
    compactIDB(dbName).catch(() => {});
  }, compactEveryMs);

  return () => {
    clearInterval(sweepTimer);
    clearInterval(compactTimer);
  };
}
```

> Tip
> If your app stores large chunked values, compaction matters. Deletes and prefix clears can leave orphan chunks that are later reclaimed by compaction.

---

# **16.8 Cross-Tab Production Listener**

For production, prefer the native `BroadcastChannel` API directly.

```js
export function listenToStorageEvents({
  dbName = "rawnode-reactive-cache",
  channel = "rnr-idb",
  onSet,
  onDel,
  onClear,
  onSweep,
} = {}) {
  if (typeof BroadcastChannel !== "function") {
    return () => {};
  }

  const bc = new BroadcastChannel(channel);

  const listener = (event) => {
    const msg = event?.data;
    if (!msg || msg.db !== dbName) return;

    if (msg.type === "set") {
      onSet?.(msg.key, msg);
    } else if (msg.type === "del") {
      onDel?.(msg.key, msg);
    } else if (msg.type === "clear") {
      onClear?.(msg.prefix, msg);
    } else if (msg.type === "sweep") {
      onSweep?.(msg.removed, msg);
    }
  };

  bc.addEventListener("message", listener);

  return () => {
    bc.removeEventListener("message", listener);
    bc.close();
  };
}
```

Example:

```js
const stopListening = listenToStorageEvents({
  onSet(key) {
    console.log("cache updated:", key);
  },

  onClear(prefix) {
    console.log("cache cleared:", prefix || "all");
  },
});
```

> Note
> The exported `onIDBBroadcast()` helper exists, but direct `BroadcastChannel` usage is more explicit because browser message payloads are normally available as `event.data`.

---

# **16.9 Production-Safe Snapshot Workflow**

Snapshots are useful for debugging and support, but they should be handled carefully.

## **16.9.1 Export a prefix-scoped diagnostic bundle**

```js
import { exportIDBSnapshot } from "./storage.js";

export async function exportRouteCacheDiagnostics() {
  const json = await exportIDBSnapshot("rawnode-reactive-cache", {
    prefix: "route:",
    limitBytes: 250_000,
  });

  return {
    exportedAt: new Date().toISOString(),
    dbName: "rawnode-reactive-cache",
    prefix: "route:",
    payload: json,
  };
}
```

## **16.9.2 Redact keys before sharing**

```js
export function redactSnapshot(snapshotJson) {
  let rows = [];

  try {
    rows = JSON.parse(snapshotJson);
  } catch {
    return "[]";
  }

  return JSON.stringify(rows.map((row) => ({
    key: String(row.key).replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/g, "[email]"),
    value: row.value,
  })));
}
```

## **16.9.3 Snapshot caveats**

Snapshots are safest when values are:

* small
* JSON-compatible
* uncompressed
* unencrypted
* not chunked

If entries require the internal decode path, snapshot export may output `value: null`.

> Warning
> Do not log snapshots from production users unless your privacy policy and support workflow explicitly allow it.

---

# **16.10 Custom Codec Deployment Checklist**

The default codec is JSON. If you replace it, validate the codec before production.

## **16.10.1 Good codec properties**

A production codec should be:

* deterministic
* pure
* reversible
* safe for untrusted input
* able to handle corrupted input by throwing

## **16.10.2 Codec test harness**

```js
export async function testCodecRoundTrip(codec) {
  const samples = [
    null,
    true,
    123,
    "hello",
    { a: 1, b: [2, 3] },
  ];

  for (const sample of samples) {
    const encoded = codec.serialize(sample);
    const decoded = codec.deserialize(encoded);

    if (JSON.stringify(decoded) !== JSON.stringify(sample)) {
      throw new Error(`Codec roundtrip failed for ${JSON.stringify(sample)}`);
    }
  }

  return true;
}
```

## **16.10.3 Use in driver**

```js
import { idbPersistence } from "./storage.js";

const codec = {
  serialize(value) {
    return JSON.stringify(value);
  },

  deserialize(text) {
    return JSON.parse(String(text));
  },
};

await testCodecRoundTrip(codec);

const cache = idbPersistence({
  dbName: "rawnode-reactive-cache",
  codec,
});
```

> Warning
> Never use a codec that evaluates code, revives functions, or interprets untrusted strings as executable input.

---

# **16.11 Encryption Deployment Checklist**

Encryption is optional and best-effort. Use this checklist before enabling it.

## **16.11.1 Requirements**

* Web Crypto must be available.
* You must provide a stable `CryptoKey` or a `deriveKey()` function.
* You must understand that keys/tags/metadata remain visible.
* You must verify that records actually contain `rec.enc`.

## **16.11.2 Encryption verification probe**

```js
import { idbPersistence } from "./storage.js";

export async function verifyEncryptionAtRest({
  dbName = "rawnode-reactive-cache",
  key,
} = {}) {
  const driver = idbPersistence({
    dbName,
    payload: {
      maxChunkBytes: 512 * 1024,
      useCompression: false,
      useEncryption: true,
    },
    crypto: { key, ivBytes: 12 },
  });

  const probeKey = "__encryption_probe__";
  await driver.set(probeKey, { secret: "probe" });

  let record = null;

  await driver.withTxn((tx) => new Promise((resolve) => {
    const req = tx.objectStore("kv").get(probeKey);
    req.onsuccess = () => {
      record = req.result;
      resolve();
    };
    req.onerror = () => resolve();
  }), "readonly");

  await driver.del(probeKey);
  await driver.close();

  return !!(record && record.enc && record.enc.alg === "AES-GCM");
}
```

> Warning
> If encryption fails, the encode path may still store the value unencrypted. Verify before depending on it.

---

# **16.12 Final Production Quality Gate**

Before shipping, verify each item below.

## **16.12.1 API choice**

* [ ] New code uses `idbPersistence()`, not the legacy `createIDBDriver()`.
* [ ] Legacy code that imports the default export still works.
* [ ] No code assumes `mset()` is atomic.
* [ ] No code assumes `has()` respects TTL.

---

## **16.12.2 Configuration**

* [ ] `dbName` is unique to the app/environment.
* [ ] `store` remains `"kv"` unless custom tooling exists.
* [ ] `indexes.ttlIndex` is enabled if TTL cleanup matters.
* [ ] `indexes.tagIndex` is enabled if tag scanning matters.
* [ ] `payload.maxChunkBytes` is appropriate for expected payload size.
* [ ] `onError` is configured for real logging.

---

## **16.12.3 Persistence behavior**

* [ ] A real write/read/delete probe passes in target browsers.
* [ ] App handles `available() === false`.
* [ ] App treats `get()` returning `null` as a normal cache miss.
* [ ] App can recover by refetching/recomputing missing values.

---

## **16.12.4 Cleanup**

* [ ] Expired records are swept periodically.
* [ ] Compaction is scheduled when chunking or prefix clears are used.
* [ ] Quota usage is monitored if the app caches large data.
* [ ] Prefix clears are followed by occasional compaction.

---

## **16.12.5 Security**

* [ ] No secrets are stored unless absolutely necessary.
* [ ] Keys and tags do not contain sensitive user data.
* [ ] Broadcasts are disabled or monitored if metadata leakage matters.
* [ ] Snapshots are not logged or shared carelessly.
* [ ] Encryption, if enabled, has been verified with a probe.

---

## **16.12.6 Compatibility**

* [ ] Target browsers support IndexedDB.
* [ ] Unicode-heavy apps run where `TextEncoder/TextDecoder` exist.
* [ ] Compression is treated as optional.
* [ ] Encryption is treated as optional and verified.
* [ ] SSR paths tolerate memory-only fallback.

---

# **16.13 Final Summary**

RawNode Reactive Storage is production-ready when it is treated as what the code actually implements:

* A **feature-rich browser cache driver**
* A **best-effort persistence layer**, not an authoritative database
* A **soft-expiring TTL store**, not secure deletion
* A **cooperatively scheduled storage engine**, not a blocking localStorage replacement
* A **zero-dependency IndexedDB adapter** with safe memory fallback

The best production posture is simple:

```txt
Use idbPersistence()
Keep default store names
Use TTLs
Use prefixes and tags intentionally
Sweep expired records
Compact occasionally
Log onError
Treat null reads as cache misses
Never store secrets casually
```

---

# **CHAPTER 16 COMPLETE**

Reply: **“Begin Chapter 17”** to continue.
