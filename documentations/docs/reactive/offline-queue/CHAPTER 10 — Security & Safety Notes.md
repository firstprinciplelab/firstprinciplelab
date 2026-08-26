# **RawNode Reactive — `resources/assets/js/reactive/libs/offline-queue.js` Documentation**

## **CHAPTER 10 — Security & Safety Notes**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Security Scope: What This Module Does (and Does Not) Protect**

`offline-queue.js` is a **durable delivery mechanism**: it persists “jobs” (payloads + metadata) and retries them until they are acknowledged or dropped.

That means security is primarily about:

* **What you put into the queue** (data at rest)
* **Where you send it** (data in transit)
* **How you authenticate** (cookies/tokens/headers)
* **Who can observe it** (cross-tab, logs, plugins)

✅ Confirmed: The module provides default HTTP and WS dispatchers that send data using `fetch()` and a provided WebSocket/RawNode WS client object; it also supports persistence (memory/localStorage/IndexedDB) and cross-tab wake via `BroadcastChannel`.

> Note
> This module **does not** sanitize application data for you. If you enqueue untrusted user content and later render it into the DOM elsewhere, that’s an application-layer XSS concern—not something the queue can “fix”.

---

# **2. Data-at-Rest Security (Persistence Adapters)**

The queue supports three persistence modes:

* `memory` (default)
* `localstorage`
* `indexeddb`

✅ Confirmed: the storage adapter is selected at runtime based on `opts.storage` and environment support (`indexedDB` / `localStorage`). If the requested adapter isn’t supported, it falls back to memory.

## **2.1 localStorage / IndexedDB = same-origin readable**

Anything stored in `localStorage` or `indexedDB` is readable by **any JavaScript running on the same origin**.

That implies:

* If your site ever has an **XSS vulnerability**, an attacker can likely read:

  * queued payloads
  * headers you stored inside payload objects
  * URLs/endpoints
  * tags, dedupe keys, etc.

✅ Confirmed: localStorage stores the entire job list under a predictable key pattern (`rnr:offlineq:${namespace}`), JSON-serialized.

> Warning
> Do **not** enqueue secrets (access tokens, passwords, raw session identifiers, PII you wouldn’t log) when using `localstorage` or `indexeddb`.

## **2.2 Recommended “safe payload” rule**

A strong default rule:

* ✅ enqueue **intent**, not secrets
* ✅ enqueue **resource IDs** and minimal structured data
* ❌ avoid embedding auth tokens in the queued payload

Good payload:

```js
await queue.enqueue({
  kind: "http",
  payload: {
    url: "/api/events",
    method: "POST",
    headers: { "content-type": "application/json" },
    body: { type: "CLICK", id: "btn_save", at: Date.now() }
  }
});
```

Risky payload (avoid):

```js
await queue.enqueue({
  kind: "http",
  payload: {
    url: "https://api.example.com/private",
    headers: { Authorization: "Bearer VERY_SECRET_TOKEN" }, // ❌ stored at rest
    body: { /* ... */ }
  }
});
```

## **2.3 Use memory storage for sensitive “session-only” work**

If a job should never survive a refresh/restart, use `storage: "memory"`:

```js
import { createOfflineQueue } from "./offline-queue.js";

const queue = createOfflineQueue({
  storage: "memory",
  caps: { maxItems: 200, maxBytes: 512 * 1024 }, // smaller footprint for session-only jobs
});
```

✅ Confirmed: `memory` is the default storage, and caps exist for both items and bytes.

---

# **3. Data-in-Transit Security (HTTP Dispatcher)**

The default HTTP dispatcher:

* Reads `payload.url || payload.href`
* Sets an idempotency header by default (`Idempotency-Key`)
* Uses `fetch(url, { method, headers, body, credentials })`
* Defaults `credentials` to `"same-origin"`

✅ Confirmed behavior (default HTTP dispatcher):

* `idempotencyHeader` defaults to `"Idempotency-Key"` (configurable)
* `credentials` defaults to `"same-origin"` unless overridden by `payload.credentials`

## **3.1 URL allowlisting is your responsibility**

The queue does not validate URLs beyond “exists”.

> Warning
> If untrusted code can influence `payload.url`, you can accidentally create an SSRF-like *client-side* exfiltration path (sending data to attacker-controlled endpoints), or leak cookies if credentials are misconfigured.

### Safe pattern: same-origin allowlist wrapper

```js
function createSafeHttpDispatcher({ allowOrigins = [location.origin] } = {}) {
  return async (job, httpCfg) => {
    const p = job.payload || {};
    const raw = p.url || p.href;
    if (!raw) return { ok: false, error: "no_url" };

    const u = new URL(raw, location.origin);

    // allowlist origins
    if (!allowOrigins.includes(u.origin)) {
      return { ok: false, error: "blocked_origin" };
    }

    // force same-origin cookies only
    const credentials = "same-origin";

    const headers = { ...(p.headers || {}) };
    headers["content-type"] ||= "application/json";

    // preserve queue's idempotency behavior
    if (httpCfg?.idempotencyHeader) {
      headers[httpCfg.idempotencyHeader] = String(job.meta.idempotencyKey || job.id);
    }

    const method = String(p.method || "POST").toUpperCase();
    const body = p.body != null ? (typeof p.body === "string" ? p.body : JSON.stringify(p.body)) : undefined;

    const res = await fetch(u.toString(), { method, headers, body, credentials });
    if (res.ok) return { ok: true, acked: true };
    if (res.status === 409 || res.status === 412) return { ok: true, acked: true }; // idempotent replay semantics
    return { ok: false, error: `http_${res.status}` };
  };
}

// Usage
const queue = createOfflineQueue({
  http: { dispatcher: createSafeHttpDispatcher({ allowOrigins: [location.origin] }) },
});
```

## **3.2 Credentials safety**

✅ Confirmed: default HTTP uses `credentials: p.credentials || "same-origin"` (safe default) but allows overriding.

* ✅ Default is safe for most apps: cookies are only sent to same-origin endpoints.
* ❌ If you set `payload.credentials = "include"` for cross-origin requests, you can leak cookies in unexpected ways depending on CORS/server config.

> Tip
> Prefer **same-origin** APIs for queued jobs. If you must use cross-origin, prefer token-based auth with tight scoping, and do not store long-lived tokens inside persisted payloads.

---

# **4. WebSocket Security (Default WS Dispatcher)**

The default WS dispatcher attempts (in order):

1. `ws.emitALO(event, data, { deadlineMs })`
2. `ws.emitAck(event, data, timeoutMs)`
3. `ws.emit(event, data)` (fire-and-forget)
4. native `ws.send(JSON.stringify(pkt))`

✅ Confirmed: it may also fall back to a global WS client (`globalThis.__rawnodeWS`) if `payload.ws` is not provided.

### What to watch out for

* **Global WS object risk**: if multiple runtimes share `__rawnodeWS`, you must ensure it is trusted and authenticated.
* **Event name / topic normalization**: the dispatcher accepts `payload.event || payload.name || payload.topic` as the event name; treat this as part of your validation surface.
* **Ack bridge URL**: if `wsCfg.ackBridgeUrl` is provided, the dispatcher does a best-effort POST with `{ id }`. This is additional network surface and must be treated like any other HTTP endpoint.

> Warning
> If you enable `ackBridgeUrl`, ensure it is same-origin (or allowlisted) and protected against CSRF as needed—because it is an HTTP request your client will make automatically.

### Safe pattern: validate WS event names

```js
const allowedEvents = new Set(["chat:send", "notify:ack", "presence:ping"]);

const queue = createOfflineQueue({
  ws: {
    dispatcher: async (job, wsCfg) => {
      const p = job.payload || {};
      const event = p.event || p.name || p.topic;
      if (!allowedEvents.has(String(event))) {
        return { ok: false, error: "blocked_event" };
      }

      // delegate back to default by calling the queue's built-in behavior:
      // (Since defaultWsDispatcher is not exported, you must implement your own WS send here.)
      const ws = p.ws || globalThis.__rawnodeWS;
      if (!ws || typeof ws.emitALO !== "function") return { ok: false, error: "no_ws" };

      await ws.emitALO(String(event), p.data, { topic: String(event), deadlineMs: wsCfg.ackTimeoutMs || 1500 });
      return { ok: true, acked: true };
    },
  },
});
```

---

# **5. Cross-Tab Messaging Safety (BroadcastChannel)**

If `BroadcastChannel` exists, the queue opens:

* channel name: `rnr:offlineq:${namespace}`
* listens for:

  * `ping` → replies `pong` with `{ size, inflight, online }`
  * `wake` → triggers a drain attempt

✅ Confirmed: the `pong` response includes **queue size, inflight count, and online status** (best-effort).

## **5.1 Risk profile**

BroadcastChannel is **same-origin scoped**, but it still means:

* any page/tab from the same origin can observe these signals
* this can leak operational metadata (queue pressure / online state)

> Note
> This is generally low-risk, but in multi-tenant admin panels or shared kiosk environments, you may want to treat operational metadata as sensitive.

### Mitigation options

* Use a unique `namespace` per app area / tenant.
* Avoid encoding secrets into queue size or tags (don’t do that anyway).
* If you truly need “no cross-tab visibility”, you’d have to remove/patch BroadcastChannel usage (the current module enables it automatically when available).

---

# **6. Plugin & Hook Safety (Trust Boundaries)**

Plugins can observe or influence lifecycle:

* `onItemEnqueue`, `onItemDispatch`, `onItemAck`, `onItemRetry`, `onItemDrop`, `onDrain`, `onError`
* custom dispatch veto: `onCustomDispatch` can return `false` to veto a custom-kind dispatch

✅ Confirmed: custom-kind dispatch uses `bus.call("onCustomDispatch", job)`; returning `false` yields `{ ok:false, error:"custom_dispatch_veto" }`.

## **6.1 Plugins should be treated as privileged code**

The plugin bus is intentionally defensive:

* it swallows plugin errors (never throws)
* any plugin can inspect full job payloads (including anything persisted)

> Warning
> Do not load untrusted third-party plugins into the same execution context as the offline queue. Treat plugins as “first-party privileged extensions”.

## **6.2 Safe pattern: “redacting observer” plugin**

If you want logging/analytics without leaking payload content:

```js
const redact = (job) => ({
  id: job.id,
  kind: job.kind,
  meta: {
    priority: job.meta?.priority,
    attempts: job.meta?.attempts,
    tags: job.meta?.tags,
  },
});

const queue = createOfflineQueue({
  plugins: [
    {
      onItemEnqueue(job) {
        console.log("[offlineq] enqueue", redact(job));
      },
      onItemRetry(job, info) {
        console.log("[offlineq] retry", redact(job), { retryAt: info?.retryAt });
      },
      onError(err, job) {
        console.warn("[offlineq] error", String(err), redact(job));
      },
    },
  ],
});
```

---

# **7. “DOM Gate” Helper: Safety + Compatibility Notes**

The public API includes `withDomGate(fn)`:

* If `defer-dom.js` is not available, it calls `fn()` directly.
* If `defer-dom.js` is available and exports `deferMorph`, it forwards `fn` into that call.

✅ Confirmed: `withDomGate` checks `deferDomMod.deferMorph` and calls it when present.

⚠️ Needs verification (important): In the provided `defer-dom.js`, `deferMorph` is defined as `deferMorph(root, toNodeOrHtml, opts)` and requires a valid DOM root; it will throw if `root` is not an Element/Document/ShadowRoot.

That means: **as written**, `withDomGate(fn)` may throw at runtime when `defer-dom.js` is present (because it passes `fn` where `root` is expected), unless your project’s actual deployed `defer-dom.js` differs from the dependency snippet provided.

> Warning
> Treat `withDomGate()` as **🧪 optional/experimental** until the signature alignment is confirmed in your build.

**Safe usage today (guaranteed):**

```js
await queue.withDomGate(async () => {
  // ✅ confirmed safe when defer-dom is absent
  // do work here
});
```

If you control the module, the intended behavior (based on comments) likely meant `deferDOM(..., fn)` instead of `deferMorph(fn)`. But documentation cannot assume patches—only the current code path.

---

# **8. Security Checklist (Operational Hardening)**

Use this as a deploy-ready baseline:

### **Storage & payload**

* [ ] Don’t persist secrets in payloads when using `localstorage`/`indexeddb`.
* [ ] Prefer minimal payloads (IDs + intent).
* [ ] Use TTL (`meta.expiresAt`) for time-sensitive jobs (so stale work doesn’t replay later). ✅ Confirmed TTL is checked and expired jobs are dropped.

### **HTTP**

* [ ] Allowlist origins/paths for `payload.url`.
* [ ] Keep `credentials: "same-origin"` unless you have a reviewed cross-origin design. ✅ Confirmed default is `"same-origin"`.
* [ ] Ensure server endpoints are idempotent (the queue will retry). ✅ Confirmed idempotency header support exists by default.

### **WebSocket**

* [ ] Validate allowed event names/topics.
* [ ] Avoid relying on a global `__rawnodeWS` unless it’s tightly controlled. ✅ Confirmed fallback exists.
* [ ] Treat `ackBridgeUrl` as an additional HTTP attack surface if enabled. ✅ Confirmed best-effort POST exists.

### **Cross-tab**

* [ ] Use namespaces thoughtfully if multiple apps share an origin. ✅ Confirmed channel is `rnr:offlineq:${namespace}`.

### **Plugins**

* [ ] Treat plugins as privileged; don’t run untrusted code inside hooks.
* [ ] Redact logs (don’t print full payloads).

---

# **9. Summary**

This module is safe-by-design in *mechanics* (defensive hooks, crash-safe attempt accounting, cooperative scheduling), but **security depends on usage**:

* persistence means **data-at-rest** considerations matter
* dispatchers mean **endpoint validation** and **credential discipline** matter
* BroadcastChannel means **same-origin metadata leakage** is possible
* plugins mean **trust boundaries** must be explicit

If you follow the allowlist + minimal-payload rules, `offline-queue.js` becomes a reliable, production-ready delivery layer without expanding your attack surface unnecessarily.

---

Reply: “Begin Chapter 11” to continue.
