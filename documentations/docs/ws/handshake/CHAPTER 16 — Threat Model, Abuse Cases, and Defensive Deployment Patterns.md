# **RawNode WebSocket — src/ws/core/handshake.js Documentation**

## **CHAPTER 16 — Threat Model, Abuse Cases, and Defensive Deployment Patterns**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Chapter Scope**

This chapter documents the threat model for `src/ws/core/handshake.js`: what the module defends against, what it does not defend against, how abuse can appear in production, and where callers should add controls.

> ⚠️ Note
> Some previously uploaded files are no longer available through the searchable upload index. This chapter is based on the local source snapshot still present in the workspace. Re-upload the files if you want them loaded again through file search.

The module still exposes only:

```js
handleUpgrade(req, socket, head, options = {}) → string | null
```

It validates a Node-style HTTP Upgrade request, writes a WebSocket `101 Switching Protocols` response on success, writes HTTP failure responses on selected invalid inputs, optionally accepts `permessage-deflate`, and returns `null`, `''`, or `'permessage-deflate'`.

---

## **2. Threat Model Summary**

`handshake.js` is a **protocol gate**, not a complete application security layer.

| Threat / Concern                                    | Covered by `handshake.js`? | Confirmed behavior                                                                                 |
| --------------------------------------------------- | -------------------------: | -------------------------------------------------------------------------------------------------- |
| Non-WebSocket HTTP request reaching upgrade handler |                ✅ Partially | Rejects invalid method/header/key with `400 Bad Request`.                                          |
| Unsupported WebSocket protocol version              |                      ✅ Yes | Requires `Sec-WebSocket-Version: 13`; otherwise `426 Upgrade Required`.                            |
| Cross-site browser-origin upgrades                  |                 ✅ Optional | Enforced only when `options.allowedOrigins` is truthy.                                             |
| Missing origin when origin policy is enabled        |                      ✅ Yes | Rejects with `403 Forbidden`.                                                                      |
| Compression negotiation abuse                       |                  ✅ Minimal | Compression is accepted only when `compress` is truthy and client advertises `permessage-deflate`. |
| Unusable socket                                     |                      ✅ Yes | Destroys unreadable or unwritable sockets immediately.                                             |
| User authentication                                 |                       ❌ No | No token, cookie, session, or credential validation.                                               |
| TLS / encrypted transport                           |                       ❌ No | Must be handled by HTTPS/proxy/infrastructure.                                                     |
| Rate limiting                                       |                       ❌ No | Must be handled before or around the handshake.                                                    |
| IP allow/deny policy                                |                       ❌ No | Caller or infrastructure responsibility.                                                           |
| Subprotocol policy                                  |                       ❌ No | No `Sec-WebSocket-Protocol` handling.                                                              |
| Full `Sec-WebSocket-Key` validation                 |                       ❌ No | Key only needs to be truthy.                                                                       |
| Full RFC 7692 compression parameter negotiation     |                       ❌ No | Only accepts the bare `permessage-deflate` token.                                                  |

---

## **3. Security Boundary Diagram**

```txt
Client / Browser / Bot
        |
        v
Network / TLS / Proxy / Load Balancer
        |
        |  Not handled by handshake.js:
        |  - TLS
        |  - IP rate limiting
        |  - proxy timeouts
        |  - WAF rules
        v
Node HTTP upgrade event
        |
        v
handleUpgrade(req, socket, head, options)
        |
        |  Handled here:
        |  - socket usable?
        |  - method/header/key present?
        |  - WebSocket version === '13'?
        |  - optional origin allowlist?
        |  - optional permessage-deflate?
        v
HTTP 101 success or HTTP failure response
        |
        v
Caller constructs WebSocketConnection
        |
        |  Not handled by handshake.js:
        |  - frame parsing
        |  - heartbeat
        |  - close frames
        |  - auth after upgrade
        |  - backpressure
        |  - message limits
        v
Application / Router / Realtime layer
```

---

## **4. Confirmed Defensive Controls**

### **4.1 Socket sanity check**

The first defensive gate is:

```js
if (!socket.readable || !socket.writable) {
  socket.destroy();
  return null;
}
```

| Defense                            | Effect                                                             |
| ---------------------------------- | ------------------------------------------------------------------ |
| Avoid writing to unusable sockets  | The module destroys sockets that are not readable or writable.     |
| Avoid continuing invalid lifecycle | The function returns `null` immediately.                           |
| No HTTP response on this path      | The client may see a dropped connection rather than a status line. |

### **4.2 Basic WebSocket upgrade validation**

The module rejects invalid upgrade attempts when any of these fail:

```js
req.method === 'GET'
upgrade.toLowerCase() === 'websocket'
connection.toLowerCase().includes('upgrade')
key is truthy
```

Failure response:

```txt
HTTP/1.1 400 Bad Request
Connection: close

```

### **4.3 Strict version gate**

The module requires:

```txt
Sec-WebSocket-Version: 13
```

Failure response:

```txt
HTTP/1.1 426 Upgrade Required
Connection: close
Sec-WebSocket-Version: 13

```

### **4.4 Optional origin allowlist**

When configured:

```js
{
  allowedOrigins: ['https://app.example.com']
}
```

the module rejects missing or unlisted origins with:

```txt
HTTP/1.1 403 Forbidden
Connection: close

```

### **4.5 Compression opt-in**

Compression is not accepted unless:

```js
options.compress
```

is truthy and the request header includes:

```txt
permessage-deflate
```

---

## **5. Abuse Case Matrix**

| Abuse case                                 | What attacker/client does                            | Module response                                 | Remaining risk                                                                |
| ------------------------------------------ | ---------------------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------- |
| Plain HTTP request sent to upgrade handler | Sends non-`GET` or missing WebSocket headers         | `400 Bad Request`                               | Caller/proxy should avoid routing normal HTTP traffic into upgrade-only code. |
| Old WebSocket client                       | Sends version other than `13`                        | `426 Upgrade Required`                          | None inside this module; client must upgrade.                                 |
| Browser from untrusted site                | Sends valid WebSocket headers with unlisted `Origin` | `403 Forbidden` only if allowlist is configured | If `allowedOrigins` is omitted, the module does not block by origin.          |
| Non-browser client with no origin          | Omits `Origin`                                       | Allowed unless allowlist is configured          | Decide endpoint policy for non-browser clients.                               |
| Bot floods upgrade attempts                | Sends many malformed or valid handshakes             | Some invalid requests rejected                  | No rate limiting; use proxy/caller controls.                                  |
| Client sends invalid but truthy key        | Sends malformed `Sec-WebSocket-Key`                  | Can still reach success response                | Add caller-side validation if strict key validation is required.              |
| Compression parameter probing              | Sends `permessage-deflate` with parameters           | Response is only `permessage-deflate`           | No parameter negotiation or rejection.                                        |
| Subprotocol probing                        | Sends `Sec-WebSocket-Protocol`                       | Ignored                                         | No subprotocol allow/deny policy.                                             |
| Header value type mismatch in adapter      | Supplies arrays/objects instead of strings           | May throw                                       | Normalize adapter input before calling.                                       |
| Reuse after failed handshake               | Caller writes to socket after `null`                 | Socket may already be destroyed                 | Caller must stop immediately.                                                 |

---

## **6. Cross-Site WebSocket Hijacking Analysis**

### **6.1 What the module can do**

The module can reject requests by exact origin when `allowedOrigins` is configured:

```js
if (options.allowedOrigins) {
  if (!origin || !options.allowedOrigins.includes(origin)) {
    abortHandshake(socket, 403, 'Forbidden');
    return null;
  }
}
```

### **6.2 What this means**

| Configuration                                 | Result                                           |
| --------------------------------------------- | ------------------------------------------------ |
| `allowedOrigins` omitted                      | No origin-based rejection.                       |
| `allowedOrigins: null`                        | No origin-based rejection.                       |
| `allowedOrigins: []`                          | Origin validation enabled; all origins rejected. |
| `allowedOrigins: ['https://app.example.com']` | Only exact matching origin passes.               |

### **6.3 What this does not mean**

`allowedOrigins` does **not**:

| Non-feature                    | Reason                                   |
| ------------------------------ | ---------------------------------------- |
| Authenticate users             | Origin is not identity.                  |
| Validate cookies               | Cookies are not inspected.               |
| Validate bearer tokens         | Authorization headers are not inspected. |
| Support wildcards              | Matching uses `.includes(origin)`.       |
| Support regex                  | No regex path exists.                    |
| Normalize URLs                 | Exact value is compared.                 |
| Allow subdomains automatically | No subdomain expansion exists.           |

> Warning
> For browser-facing production deployments, configure `allowedOrigins` and still implement application authentication outside `handshake.js`.

---

## **7. Authentication Threat Boundary**

`handshake.js` performs no authentication.

### **Not read by this module**

```txt
Cookie
Authorization
X-API-Key
query tokens
session IDs
JWTs
CSRF tokens
```

### **Pre-upgrade authentication pattern**

Use this when an unauthorized client should receive an HTTP status before the WebSocket upgrade succeeds.

```js
server.on('upgrade', (req, socket, head) => {
  if (!isAuthorized(req)) {
    socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }

  const extensions = handleUpgrade(req, socket, head, {
    allowedOrigins: ['https://app.example.com'],
    compress: true
  });

  if (extensions === null) return;

  const ws = new WebSocketConnection(socket, head, extensions);
});
```

### **Post-upgrade authentication pattern**

Use this only when authentication must occur over WebSocket messages or a higher-level realtime protocol.

```txt
HTTP Upgrade succeeds
        |
        v
WebSocketConnection created
        |
        v
Application waits for auth event/message
        |
        +-- valid --> continue
        |
        +-- invalid --> close using WebSocket close behavior
```

> Note
> After `101 Switching Protocols`, HTTP `401` or `403` responses are no longer available for that socket.

---

## **8. Rate-Limiting Threat Boundary**

The module does not track clients, IP addresses, attempts, or timing.

### **Caller-owned rate-limit gate**

```js
server.on('upgrade', (req, socket, head) => {
  const ip = req.socket.remoteAddress;

  if (!allowUpgradeAttempt(ip)) {
    socket.write('HTTP/1.1 429 Too Many Requests\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }

  const extensions = handleUpgrade(req, socket, head, options);

  if (extensions === null) return;

  const ws = new WebSocketConnection(socket, head, extensions);
});
```

### **Recommended enforcement points**

| Enforcement point | Use for                               |
| ----------------- | ------------------------------------- |
| Reverse proxy     | Coarse IP and connection rate limits. |
| Load balancer     | Regional or edge throttling.          |
| Caller wrapper    | Application-specific limits.          |
| Router middleware | Route-level authorization and quotas. |
| Realtime layer    | Post-upgrade event-level limits.      |

---

## **9. Compression Threat Boundary**

Compression is negotiated minimally. The module does not implement full compression hardening.

### **Confirmed behavior**

```js
if (options.compress && headers['sec-websocket-extensions']) {
  if (headers['sec-websocket-extensions'].includes('permessage-deflate')) {
    negotiatedExtensions = 'permessage-deflate';
    responseHeaders.push(`Sec-WebSocket-Extensions: ${negotiatedExtensions}`);
  }
}
```

### **Security implications**

| Topic                           | Behavior                                                    |
| ------------------------------- | ----------------------------------------------------------- |
| Compression disabled by default | Unless caller passes truthy `compress`.                     |
| Client parameters               | Not parsed or preserved.                                    |
| Context takeover controls       | Not negotiated here.                                        |
| zlib memory limits              | Not configured here.                                        |
| Compression CPU cost            | Occurs later in connection/compressor modules.              |
| RSV1 enforcement                | Connection layer checks whether compression was negotiated. |

### **Defensive pattern**

Disable compression unless payload profile benefits from it:

```js
const extensions = handleUpgrade(req, socket, head, {
  allowedOrigins: ['https://app.example.com'],
  compress: false
});
```

Enable only after testing CPU/memory impact:

```js
const extensions = handleUpgrade(req, socket, head, {
  allowedOrigins: ['https://app.example.com'],
  compress: true
});
```

---

## **10. Header Validation Threat Boundary**

### **Confirmed validation**

| Field                              | Validation                                                   |
| ---------------------------------- | ------------------------------------------------------------ |
| `req.method`                       | Must equal `'GET'`.                                          |
| `headers.upgrade`                  | Must exist and lowercase to `'websocket'`.                   |
| `headers.connection`               | Must exist and lowercase to a string containing `'upgrade'`. |
| `headers['sec-websocket-key']`     | Must be truthy.                                              |
| `headers['sec-websocket-version']` | Must equal `'13'`.                                           |
| `headers.origin`                   | Required only when `allowedOrigins` is truthy.               |

### **Not validated**

| Field / property    | Missing validation                                  |
| ------------------- | --------------------------------------------------- |
| `Sec-WebSocket-Key` | Base64 format and decoded length are not checked.   |
| `Connection`        | Not tokenized; substring search is used.            |
| `Upgrade`           | Lowercase equality is used, not structured parsing. |
| Header value type   | Non-string present values may throw.                |
| Header size         | Not enforced by this module.                        |
| Duplicate headers   | Not handled explicitly by this module.              |

### **Strict wrapper for key validation**

This wrapper adds caller-owned key validation before `handleUpgrade()`.

```js
function hasValidWebSocketKey(req) {
  const key = req.headers['sec-websocket-key'];

  if (typeof key !== 'string') {
    return false;
  }

  let decoded;

  try {
    decoded = Buffer.from(key, 'base64');
  } catch {
    return false;
  }

  return decoded.length === 16;
}

server.on('upgrade', (req, socket, head) => {
  if (!hasValidWebSocketKey(req)) {
    socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }

  const extensions = handleUpgrade(req, socket, head, options);

  if (extensions === null) return;

  const ws = new WebSocketConnection(socket, head, extensions);
});
```

> Note
> This stricter validation is not part of `handshake.js`; it is a caller-owned hardening layer.

---

## **11. Socket Lifecycle Threat Boundary**

### **Failure lifecycle**

HTTP-level failure paths call:

```js
socket.end(response);
socket.destroy();
```

Socket sanity failure calls:

```js
socket.destroy();
```

### **Success lifecycle**

Success path calls:

```js
socket.write(responseHeaders.join('\r\n'));
```

It does not call:

```js
socket.end()
socket.destroy()
```

### **Security consequence**

| Mistake                                   | Risk                                                |
| ----------------------------------------- | --------------------------------------------------- |
| Writing after failure                     | Socket may already be destroyed.                    |
| Reusing failed sockets                    | Undefined/unsafe lifecycle.                         |
| Ending socket after success               | Breaks upgraded connection.                         |
| Not constructing connection after success | Client receives `101` but no frame handling occurs. |
| Dropping `head`                           | Early WebSocket bytes can be lost.                  |

---

## **12. Deployment Hardening Checklist**

| Control                  | Implemented in `handshake.js`? | Recommended deployment action                |
| ------------------------ | -----------------------------: | -------------------------------------------- |
| Strict WebSocket version |                          ✅ Yes | Keep default behavior.                       |
| Origin allowlist         |                     ✅ Optional | Configure for browser-facing deployments.    |
| Authentication           |                           ❌ No | Add caller/router/realtime middleware.       |
| TLS                      |                           ❌ No | Use HTTPS server or reverse proxy.           |
| Rate limiting            |                           ❌ No | Add proxy or caller-side throttling.         |
| IP allow/deny            |                           ❌ No | Add infrastructure or caller policy.         |
| Strict key validation    |                           ❌ No | Add wrapper if required.                     |
| Header normalization     |                           ❌ No | Normalize non-Node adapter inputs.           |
| Compression hardening    |                      ❌ Minimal | Disable compression unless needed.           |
| Subprotocol policy       |                           ❌ No | Do not rely on this module for subprotocols. |
| Logging                  |                           ❌ No | Add safe caller-owned observability.         |
| Metrics                  |                           ❌ No | Count accepted/rejected upgrades in wrapper. |

---

## **13. Safe Observability Without Leaking Secrets**

### **Recommended fields**

```js
console.log('[rawnode:ws:upgrade]', {
  path: req.url.split('?')[0],
  origin: req.headers.origin || null,
  version: req.headers['sec-websocket-version'] || null,
  accepted: extensions !== null,
  negotiatedExtensions: extensions
});
```

### **Avoid logging**

| Field                    | Reason                                                     |
| ------------------------ | ---------------------------------------------------------- |
| Full query string        | May contain tokens.                                        |
| Cookies                  | May contain session identifiers.                           |
| Authorization header     | Sensitive credential.                                      |
| Raw request headers      | May include secrets.                                       |
| Full `Sec-WebSocket-Key` | Usually not a credential, but unnecessary for normal logs. |

---

## **14. Threat-Focused Troubleshooting Matrix**

| Symptom                                     | Security-relevant interpretation                        | How to confirm                  | Action                                           |
| ------------------------------------------- | ------------------------------------------------------- | ------------------------------- | ------------------------------------------------ |
| Many `400` responses                        | Bots, bad proxy forwarding, or non-WebSocket traffic    | Log method/header presence      | Add proxy routing checks or rate limits.         |
| Many `426` responses                        | Old or malformed clients                                | Log `sec-websocket-version`     | Require modern client or fix proxy.              |
| Many `403` responses                        | Origin allowlist mismatch or active cross-site attempts | Log sanitized origin            | Verify allowlist; keep enforcement if expected.  |
| Many accepted upgrades from unknown origins | `allowedOrigins` omitted or too broad                   | Log origin on accepted upgrades | Configure exact allowlist.                       |
| CPU increases after enabling compression    | Later zlib work enabled by negotiation                  | Track compression accept count  | Disable compression or restrict usage.           |
| Clients receive `101` then no messages      | Caller did not construct connection or dropped `head`   | Inspect integration code        | Pass socket, head, and extensions to connection. |
| Runtime throws on headers                   | Adapter passed non-string values                        | Inspect adapter request shape   | Normalize before calling.                        |
| Runtime throws on `allowedOrigins`          | Truthy value lacks `.includes()`                        | Inspect config                  | Normalize to array or null.                      |

---

## **15. Minimal Secure Baseline Pattern**

This baseline uses only behavior proven by the module and caller-owned controls.

```js
import { createServer } from 'node:http';
import { handleUpgrade } from './src/ws/core/handshake.js';
import { WebSocketConnection } from './src/ws/core/connection.js';

const server = createServer();

const options = {
  allowedOrigins: ['https://app.example.com'],
  compress: false
};

server.on('upgrade', (req, socket, head) => {
  const pathname = req.url.split('?')[0];

  if (pathname !== '/ws') {
    socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }

  if (!isAllowedIp(req.socket.remoteAddress)) {
    socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }

  if (!isAuthenticatedUpgrade(req)) {
    socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }

  const extensions = handleUpgrade(req, socket, head, options);

  if (extensions === null) {
    return;
  }

  const ws = new WebSocketConnection(socket, head, extensions);

  ws.on('message', (message, isBinary) => {
    handleApplicationMessage(ws, message, isBinary);
  });
});

server.listen(3000);
```

### **What this baseline covers**

| Control           | Owner                                   |
| ----------------- | --------------------------------------- |
| Path filtering    | Caller                                  |
| IP policy         | Caller                                  |
| Authentication    | Caller                                  |
| Origin policy     | `handshake.js` through `allowedOrigins` |
| WebSocket version | `handshake.js`                          |
| Upgrade response  | `handshake.js`                          |
| Frame lifecycle   | `WebSocketConnection`                   |

---

## **16. Security Review Questions**

Use these questions before deploying code that calls `handleUpgrade()`.

| Question                                                              | Expected answer                                 |
| --------------------------------------------------------------------- | ----------------------------------------------- |
| Are browser-facing origins explicitly allowlisted?                    | Yes, through `allowedOrigins`.                  |
| Are origin strings exact?                                             | Yes, including scheme and port when applicable. |
| Is user authentication implemented outside `handshake.js`?            | Yes.                                            |
| Is TLS handled by server/proxy/infrastructure?                        | Yes, if needed.                                 |
| Are malformed or excessive upgrade attempts rate-limited?             | Yes, outside this module.                       |
| Is compression disabled unless needed?                                | Yes.                                            |
| Are logs free of credentials and full query strings?                  | Yes.                                            |
| Does caller stop on `extensions === null`?                            | Yes.                                            |
| Does caller allow `extensions === ''` as success?                     | Yes.                                            |
| Does caller pass original `head` and returned `extensions` unchanged? | Yes.                                            |
| Are non-Node request adapters normalized?                             | Yes, if applicable.                             |
| Are internal helpers still internal?                                  | Yes.                                            |

---

## **17. Chapter 16 Summary**

`handshake.js` provides a narrow but important security boundary: it rejects malformed upgrade attempts, enforces WebSocket version `13`, optionally blocks unapproved origins, avoids unusable sockets, and only accepts `permessage-deflate` when explicitly enabled and advertised. It does not authenticate users, terminate TLS, rate-limit clients, validate every header detail, negotiate subprotocols, or fully tune compression. Production hardening should therefore wrap the module with caller-owned routing, authentication, rate limiting, safe logging, option normalization, TLS/proxy configuration, and connection-layer setup. The safest integration still preserves the core contract: `null` means failed handshake, `''` means successful no-extension upgrade, and `'permessage-deflate'` means compression was accepted.

Reply: “Begin Chapter 17” to continue.
