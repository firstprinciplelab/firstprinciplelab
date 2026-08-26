# **RawNode Reactive — storage.js Documentation**

Source: `resources/assets/js/reactive/libs/storage.js` 

## **CHAPTER 10 — Security & Safety Notes**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **10.1 What “Security” Means for storage.js**

`storage.js` is a persistence layer. Its “security” story is primarily about:

* **What you store** (secrets vs cacheable data)
* **Who can read it** (anything running on the same origin can typically read IndexedDB)
* **How long it lives** (TTL is *soft eviction*, not guaranteed secure erase)
* **Whether bytes are protected at rest** (optional AES-GCM encryption, best-effort)

> Note
> This module is **not a security boundary**. If malicious code runs on your origin (XSS, compromised third-party script), **it can usually access IndexedDB**, and may also read BroadcastChannel messages.

---

# **10.2 Data Confidentiality: Default Behavior (Unencrypted at Rest)**

By default, `idbPersistence()` stores values as bytes (ArrayBuffer) in IndexedDB after codec serialization (JSON by default), **without encryption**.

### ✅ Confirmed behavior

* `payload.useEncryption` defaults to `false`.
* If you do nothing, values are stored in plaintext-equivalent form (JSON string bytes).
  (They are not “human readable” in the DB UI unless decoded, but **they are not protected**.)

### Practical guidance

* **Do not store secrets** (auth tokens, refresh tokens, private keys, raw credentials).
* Use it for:

  * cached HTML fragments (non-sensitive)
  * API responses that are safe to cache
  * computed resources that can be re-fetched

> Tip
> If you absolutely must persist sensitive data, treat this as an advanced use case and enable encryption *and* design your key management carefully (next section).

---

# **10.3 Encryption (AES‑GCM): What It Protects — and What It Doesn’t**

`idbPersistence()` can encrypt the serialized payload using **Web Crypto AES‑GCM** when:

* `payload.useEncryption === true`, and
* you provide either:

  * `crypto.key` (a `CryptoKey`), or
  * `crypto.deriveKey` (async function returning a `CryptoKey`)

### ✅ Confirmed behavior: AES-GCM with random IV

* IV bytes are random via `crypto.getRandomValues(...)`
* IV length defaults to `12`, clamped to `[12..16]`
* Encryption metadata stored alongside the record: `{ alg: "AES-GCM", iv: <base64> }`

### ⚠️ Critical nuance: encryption is **best‑effort and silent**

Encryption is wrapped in `try { ... } catch {}` with **no error propagation** if it fails. That means:

* You can enable encryption,
* but if encryption fails (missing crypto support, bad key, subtle failure),
* the record may still be written **unencrypted**.

> Warning
> If you need a hard guarantee that “this write is encrypted or it fails”, you must add your own verification strategy (see **10.3.3**).

---

## **10.3.1 Metadata leakage: keys, tags, TTL, and chunk IDs are not encrypted**

Even when encryption succeeds, only the **payload bytes** are encrypted.

These remain in plaintext:

* `key`
* `expiresAt` (TTL timestamp)
* `size`
* `tags` (stored in `meta` and in the `tags` store)
* `chunks` array and chunk keys (chunk keys include the original key)
* the fact that encryption is enabled (`rec.enc` exists)

> Tip
> Never put PII/secrets into **keys** or **tags**.
> Prefer opaque keys like `user:123` → still not great; better `u:4f8a...` (random/hashed IDs).

---

## **10.3.2 Safe encryption patterns (copy/paste ready)**

### Pattern A — Provide a precomputed `CryptoKey` (simple, but key persistence is your job)

```js
import { idbPersistence } from "./storage.js";

const key = await crypto.subtle.generateKey(
  { name: "AES-GCM", length: 256 },
  false, // extractable: false (safer; but you can't export it)
  ["encrypt", "decrypt"]
);

const driver = idbPersistence({
  dbName: "app-cache",
  payload: { useEncryption: true },
  crypto: { key, ivBytes: 12 },
});

// Stored encrypted *for this session* (until page reload loses the key)
await driver.set("profile", { name: "Ada" });
```

**Gotcha:** if you reload the page and don’t have the same key, old entries become unreadable (reads return `null`).

---

### Pattern B — Provide `deriveKey()` (recommended structure)

The code currently calls `deriveKey("")` (empty string). So your derive function must not rely on the argument being meaningful.

```js
import { idbPersistence } from "./storage.js";

const enc = new TextEncoder();

/**
 * deriveKey(passphrase) is invoked as deriveKey("") by the module.
 * Design it to pull secrets from closure/session, not the parameter.
 */
async function deriveKey(_ignoredPassphrase) {
  // Example only: use a session-bound secret you already have.
  // Do NOT hardcode secrets into JS shipped to clients.
  const secret = sessionStorage.getItem("sessionSecret");
  if (!secret) throw new Error("Missing session secret");

  const baseKey = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "PBKDF2" },
    false,
    ["deriveKey"]
  );

  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: enc.encode("rnr-idb"),
      iterations: 100_000,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

const driver = idbPersistence({
  dbName: "app-cache",
  payload: { useEncryption: true },
  crypto: { deriveKey, ivBytes: 12 },
});

await driver.set("prefs", { theme: "dark" });
```

> Warning
> Storing or deriving secrets in client-side JS is inherently limited. If your threat model includes XSS, client-side encryption does not reliably protect you.

---

## **10.3.3 Verifying encryption actually happened (pragmatic approach)**

Because encryption failures are swallowed, verification means **inspecting the stored record** and checking `rec.enc`.

`withTxn()` does not return values directly (it resolves on completion), but you can capture results via closure:

```js
import { idbPersistence } from "./storage.js";

const driver = idbPersistence({
  dbName: "app-cache",
  payload: { useEncryption: true },
  crypto: { key: await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt","decrypt"]) },
});

await driver.set("secret", { token: "..." });

let rec = null;

await driver.withTxn((tx) => new Promise((done) => {
  const req = tx.objectStore("kv").get("secret");
  req.onsuccess = () => { rec = req.result; done(); };
  req.onerror = () => done();
}), "readonly");

// If encryption succeeded, rec.enc should exist with AES-GCM + IV.
console.log("Encrypted?", !!(rec && rec.enc && rec.enc.alg === "AES-GCM"));
```

---

# **10.4 Integrity & Corruption Detection: Adler‑32 Checksums**

The module computes an **Adler‑32** checksum for stored bytes and validates it during decode.

### ✅ Confirmed behavior

* Checksum stored on the record (when available)
* On read, checksum mismatch throws `Error("checksum_mismatch")`
* Public APIs (`get`, `scan`) catch decode errors and return `null` rather than crashing

> Note
> Adler‑32 is **not cryptographic integrity**. It detects accidental corruption, not malicious tampering.

### Security implication

* Checksums help you fail safe (return `null`) when bytes are corrupted.
* They do **not** prevent an attacker who can write to your IDB from manipulating content.

---

# **10.5 TTL Is Soft Eviction, Not Secure Deletion**

TTL behavior is “cache-like”:

* A record with `expiresAt` is treated as expired once `Date.now() >= expiresAt`
* Reads return `null`
* The module schedules/best-effort deletes later (or you can sweep)

### ✅ Confirmed consequences

* Expired bytes may remain in IndexedDB until:

  * a background delete happens, or
  * you call `sweep()` / `sweepExpired()`, or
  * compaction runs due to quota pressure

> Warning
> TTL does **not** guarantee secure erasure. Browsers do not provide reliable “overwrite and wipe” semantics for IndexedDB.

### Best practice

* Treat TTL as a **correctness/performance** tool, not a “privacy delete” tool.
* If you need “right to be forgotten”-grade deletion, you must design for it at a higher level (and understand browser storage limitations).

---

# **10.6 Snapshots (Export/Import): Data Exfiltration & Safety Risks**

The module exposes:

* `exportIDBSnapshot(dbName, opts)` → returns a JSON string of `{ key, value }[]`
* `importIDBSnapshot(dbName, payload)` → parses JSON and writes entries via `mset()`

### 10.6.1 Exports can leak sensitive data

A snapshot is a **portable dump** of your stored decoded values.

* If you store anything sensitive, snapshot export becomes a **data exfiltration vector**.
* Treat snapshot strings like secrets:

  * do not log them
  * do not send them to analytics
  * do not store them in plaintext elsewhere

### 10.6.2 ⚠️ Snapshot export and encrypted/compressed entries

The implementation attempts:

1. `DEFAULT_CODEC.deserialize(_u8ToStr(buf))` (works for plain JSON bytes)
2. fallback: `decodeValue(buf, rec)`

However, `decodeValue` is defined inside `idbPersistence()` and is not obviously in module scope where `exportIDBSnapshot()` runs.

* **✅ Confirmed from this file:** `exportIDBSnapshot()` references `decodeValue(...)`.
* **⚠️ Needs verification in your build/runtime:** whether that symbol is available at runtime.

**Practical effect (in the code as shown):**

* Records that are **compressed/encrypted** are likely to fail the JSON parse path,
* then hit the fallback,
* and may be **skipped** due to decode failure.

> Tip
> If you rely on snapshot export for backups/migrations, validate it early **before** enabling compression/encryption in production.

### 10.6.3 Import overwrites keys (be intentional)

`importIDBSnapshot()` writes entries with:

* `driver.mset(rows.map(({key, value}) => [key, value]))`

This means:

* TTL and tags are not restored (only key/value)
* Existing values for the same keys are overwritten

**Safety guidance:**

* Use a prefix namespace (e.g. `app:v2:`) when importing, so you can roll back safely.
* Validate payload size and contents before import if payload might be user-controlled.

---

# **10.7 BroadcastChannel: Cross‑Tab Information Leakage**

`idbPersistence()` can broadcast events like:

* `{ type: "set", key }`
* `{ type: "del", key }`
* `{ type: "clear", prefix? }`
* `{ type: "sweep", removed }`

### ✅ Confirmed behavior

* Messages include db name and timestamp plus event info
* Values are not broadcast — only metadata like keys/counts

### Security implications

* Any script on the **same origin** can subscribe to the same BroadcastChannel name and observe:

  * which keys are being written/deleted
  * when sweeps happen
  * key prefixes being cleared

> Tip
> If key names reveal sensitive meaning (e.g. `auth:refreshToken`), BroadcastChannel becomes a passive leak even without values. Use opaque keys or disable broadcast.

### Disabling broadcasts (recommended for sensitive contexts)

Provide a falsy channel:

```js
import { idbPersistence } from "./storage.js";

const driver = idbPersistence({
  dbName: "app-cache",
  channel: "", // falsy => channel not opened
});
```

---

# **10.8 Custom Codecs: Deserialization Safety**

`idbPersistence()` allows a custom codec:

* `codec.serialize(value) -> string`
* `codec.deserialize(string) -> any`

### Safe rule of thumb

* A codec should be **pure** and **deterministic**.
* Avoid codecs that:

  * `eval()` data
  * revive functions
  * interpret arbitrary code
  * perform network calls during deserialize

> Warning
> Never deserialize untrusted strings with an unsafe codec.
> Even though this module typically stores data you wrote yourself, snapshot import or external DB manipulation can break that assumption.

### A safe(ish) “JSON-only” codec pattern

```js
const codec = {
  serialize: (v) => JSON.stringify(v),
  deserialize: (s) => JSON.parse(String(s)),
};
```

(That’s also the module default.)

---

# **10.9 Security Controls Matrix (What Each Knob Really Guarantees)**

| Control                                                | What it helps with                       | What it does **not** protect                                                          | Status            |
| ------------------------------------------------------ | ---------------------------------------- | ------------------------------------------------------------------------------------- | ----------------- |
| `payload.useEncryption: true`                          | Encrypts payload bytes at rest (AES‑GCM) | XSS / malicious same-origin scripts; key/tag leakage; silent failures unless verified | ✅ Confirmed       |
| `payload.useCompression: true` + `meta.compress: true` | Reduces storage size, can help quota     | Security; may reduce snapshot export reliability depending on runtime symbol scope    | ✅ + ⚠️ (snapshot) |
| TTL (`meta.ttl`)                                       | Limits cache lifetime logically          | Secure deletion; data may remain until sweep/compaction                               | ✅ Confirmed       |
| `channel: ""`                                          | Stops cross-tab broadcast                | Same-origin IDB reads; key leakage inside DB itself                                   | ✅ Confirmed       |
| Opaque keys/tags                                       | Reduces metadata leakage impact          | Payload confidentiality                                                               | ✅ Confirmed       |
| Checksum                                               | Detects accidental corruption            | Cryptographic integrity / tamper proofing                                             | ✅ Confirmed       |

---

# **10.10 Recommended Hardening Checklist**

If your app handles anything user-sensitive (even if you *think* it’s “just cache”):

1. **Use opaque keys**
   Avoid keys like `email:alice@example.com` or `auth:token`.

2. **Disable BroadcastChannel unless you need it**
   Set `channel: ""`.

3. **Do not encode secrets into tags**
   Tags are stored in plaintext and indexed.

4. **If encryption is enabled, verify it early**
   Add a startup check that writes a probe record and verifies `rec.enc`.

5. **Treat TTL as cache policy, not privacy delete**
   Periodically call `sweep()` or `sweepExpired()` as maintenance, but don’t assume it erases bytes securely.

6. **Be cautious with snapshots**

   * Don’t export in production unless necessary
   * Don’t log snapshot payloads
   * Consider blocking snapshot export when encryption is enabled (policy decision)

---

# **10.11 Summary**

`storage.js` is designed to be **practical and resilient** (best-effort encryption/compression, silent fallback, non-crashing reads), but you should treat it like any browser persistence layer:

* **Same-origin scripts can read it**
* **Keys/tags leak meaning if you let them**
* **TTL is not secure deletion**
* **Encryption helps, but you must manage keys and verify behavior**

---

# **CHAPTER 10 COMPLETE**

Reply: **“Begin Chapter 11”** to continue.
