# **RawNode WebSocket — src/ws/core/handshake.js Documentation**

## **CHAPTER 13 — Production Runbooks and Release Acceptance Criteria**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Chapter Scope**

This chapter turns the confirmed behavior of `src/ws/core/handshake.js` into production runbooks, rollout checks, and release acceptance criteria.

The module still has one public export:

```js
handleUpgrade(req, socket, head, options = {}) → string | null
```

It validates a Node-style HTTP Upgrade request, writes either a failure response or a `101 Switching Protocols` response, optionally accepts `permessage-deflate`, and returns:

| Return value           | Meaning                                            |
| ---------------------- | -------------------------------------------------- |
| `null`                 | Failed handshake                                   |
| `''`                   | Successful handshake without negotiated extensions |
| `'permessage-deflate'` | Successful handshake with accepted compression     |

This chapter does not introduce new APIs. All wrappers, logging helpers, and operational examples are caller-owned patterns around the confirmed `handleUpgrade()` behavior.

---

## **2. Production Readiness Summary**

A deployment that uses `handleUpgrade()` directly is production-ready only when these responsibilities are assigned clearly.

| Concern                                  | Owner                                              |
| ---------------------------------------- | -------------------------------------------------- |
| HTTP Upgrade validation                  | `handleUpgrade()`                                  |
| Strict WebSocket version `13`            | `handleUpgrade()`                                  |
| Optional exact origin allowlist          | `handleUpgrade()` through `options.allowedOrigins` |
| Optional `permessage-deflate` acceptance | `handleUpgrade()` through `options.compress`       |
| WebSocket connection construction        | Caller or skin layer                               |
| Leftover `head` bytes                    | `WebSocketConnection`, not `handshake.js`          |
| Frame parsing                            | `FrameReceiver` / `WebSocketConnection`            |
| Heartbeat                                | `WebSocketConnection`                              |
| Backpressure                             | `WebSocketConnection`                              |
| Authentication                           | Caller middleware or higher-level skin             |
| TLS                                      | HTTPS server, reverse proxy, or infrastructure     |
| Rate limiting                            | Caller, proxy, load balancer, or infrastructure    |
| Observability                            | Caller wrapper or surrounding server               |

> Warning
> `handleUpgrade()` is not a full server. It is the protocol gate for the WebSocket HTTP Upgrade step.

---

## **3. Deployment Runbook Index**

| Runbook | Use when                                             |
| ------: | ---------------------------------------------------- |
|       1 | Bringing up a direct `handleUpgrade()` deployment    |
|       2 | Verifying a valid `101 Switching Protocols` response |
|       3 | Diagnosing `400 Bad Request`                         |
|       4 | Diagnosing `426 Upgrade Required`                    |
|       5 | Diagnosing `403 Forbidden`                           |
|       6 | Diagnosing no HTTP response                          |
|       7 | Diagnosing successful handshake but no messages      |
|       8 | Diagnosing missing compression                       |
|       9 | Diagnosing origin allowlist mismatches               |
|      10 | Validating proxy and load balancer forwarding        |
|      11 | Rolling out a handshake change safely                |
|      12 | Rolling back a bad handshake release                 |

---

## **4. Runbook 1 — Bring Up a Direct Handshake Deployment**

### **Goal**

Accept WebSocket upgrade requests, write the handshake response, and construct the connection only after success.

### **Minimal production shape**

```js
import { createServer } from 'node:http';
import { handleUpgrade } from './src/ws/core/handshake.js';
import { WebSocketConnection } from './src/ws/core/connection.js';

const server = createServer();

const handshakeOptions = {
  allowedOrigins: ['https://app.example.com'],
  compress: true
};

server.on('upgrade', (req, socket, head) => {
  const extensions = handleUpgrade(req, socket, head, handshakeOptions);

  if (extensions === null) {
    return;
  }

  const ws = new WebSocketConnection(socket, head, extensions);

  ws.on('message', (message, isBinary) => {
    console.log({ message, isBinary });
  });
});

server.listen(3000);
```

### **Acceptance checks**

| Check                                              | Expected result                     |
| -------------------------------------------------- | ----------------------------------- |
| Valid browser client connects from allowed origin  | `101 Switching Protocols`           |
| Valid client from unlisted origin                  | `403 Forbidden`                     |
| Client using version other than `13`               | `426 Upgrade Required`              |
| Non-WebSocket HTTP request sent to upgrade handler | `400 Bad Request`                   |
| Success without compression                        | Return value `''`                   |
| Success with accepted compression                  | Return value `'permessage-deflate'` |
| Failed handshake                                   | Return value `null`; caller stops   |

---

## **5. Runbook 2 — Verify a Valid `101 Switching Protocols` Response**

### **Expected success response without compression**

```txt
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: <computed accept key>

```

### **Expected success response with compression**

```txt
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: <computed accept key>
Sec-WebSocket-Extensions: permessage-deflate

```

### **Server-side confirmation wrapper**

```js
function handleUpgradeWithAudit(req, socket, head, options) {
  const result = handleUpgrade(req, socket, head, options);

  console.log('[ws:upgrade]', {
    url: req.url,
    origin: req.headers.origin || null,
    version: req.headers['sec-websocket-version'] || null,
    accepted: result !== null,
    negotiatedExtensions: result
  });

  return result;
}
```

### **Interpretation**

| `accepted` | `negotiatedExtensions` | Meaning                                |
| ---------: | ---------------------- | -------------------------------------- |
|    `false` | `null`                 | Handshake failed                       |
|     `true` | `''`                   | Handshake succeeded without extensions |
|     `true` | `'permessage-deflate'` | Handshake succeeded with compression   |

> Warning
> Do not convert `result` to a boolean before passing it to `WebSocketConnection`. The connection expects the returned extension string.

---

## **6. Runbook 3 — Diagnose `400 Bad Request`**

### **Meaning**

`400 Bad Request` is produced when the basic method/header/key validation block fails.

### **Confirmed triggers**

| Trigger                                         | Required fix                              |
| ----------------------------------------------- | ----------------------------------------- |
| `req.method !== 'GET'`                          | Use a WebSocket client that sends `GET`.  |
| Missing `Upgrade` header                        | Forward or send `Upgrade: websocket`.     |
| `Upgrade` is not `websocket` case-insensitively | Correct the upgrade header.               |
| Missing `Connection` header                     | Forward or send `Connection: Upgrade`.    |
| `Connection` does not include `upgrade`         | Include the `upgrade` token.              |
| Missing `Sec-WebSocket-Key`                     | Use a proper WebSocket handshake request. |

### **Diagnostic logging**

```js
console.log('[ws:400-check]', {
  method: req.method,
  upgrade: req.headers.upgrade,
  connection: req.headers.connection,
  hasKey: !!req.headers['sec-websocket-key']
});
```

### **Expected failure response**

```txt
HTTP/1.1 400 Bad Request
Connection: close

```

### **Operational fixes**

| Environment        | Fix                                                                      |
| ------------------ | ------------------------------------------------------------------------ |
| Browser client     | Use native `new WebSocket(url)` or a compliant WebSocket client library. |
| Reverse proxy      | Forward `Upgrade`, `Connection`, and WebSocket headers.                  |
| Custom test client | Include all required WebSocket handshake headers.                        |
| Unit test          | Use lowercase Node-style header keys.                                    |

---

## **7. Runbook 4 — Diagnose `426 Upgrade Required`**

### **Meaning**

`426 Upgrade Required` means the request did not provide the exact WebSocket version accepted by RawNode.

The module compares:

```js
version !== WS_VERSION
```

`WS_VERSION` is:

```js
'13'
```

### **Expected failure response**

```txt
HTTP/1.1 426 Upgrade Required
Connection: close
Sec-WebSocket-Version: 13

```

### **Diagnostic logging**

```js
console.log('[ws:426-check]', {
  version: req.headers['sec-websocket-version']
});
```

### **Common causes**

| Cause                              | Fix                                                   |
| ---------------------------------- | ----------------------------------------------------- |
| Header missing                     | Ensure client/proxy forwards `Sec-WebSocket-Version`. |
| Old WebSocket client               | Use a client that sends version `13`.                 |
| Custom test request forgot version | Add `'sec-websocket-version': '13'`.                  |
| Header key casing in fake request  | Use lowercase key in test objects.                    |

---

## **8. Runbook 5 — Diagnose `403 Forbidden`**

### **Meaning**

`403 Forbidden` means origin allowlist validation failed.

Origin validation runs only when:

```js
options.allowedOrigins
```

is truthy.

Then the request must have:

```js
headers.origin
```

and that origin must pass:

```js
options.allowedOrigins.includes(origin)
```

### **Expected failure response**

```txt
HTTP/1.1 403 Forbidden
Connection: close

```

### **Diagnostic logging**

```js
console.log('[ws:403-check]', {
  origin: req.headers.origin || null,
  allowedOrigins: options.allowedOrigins || null
});
```

### **Common causes**

| Cause                  | Explanation                                                                                     | Fix                                                                  |
| ---------------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Missing `Origin`       | Allowlist is enabled, but request has no origin.                                                | Add an origin-capable client or disable allowlist for that endpoint. |
| Wrong scheme           | `http://` and `https://` are different strings.                                                 | Add the exact origin.                                                |
| Wrong port             | `https://app.example.com` and `https://app.example.com:443` are different strings to this code. | Match the exact browser-sent origin.                                 |
| Trailing slash         | Origins normally do not include trailing path slash.                                            | Store exact origin strings only.                                     |
| Empty allowlist        | `[]` is truthy and rejects all origins.                                                         | Use a populated array or `null`.                                     |
| Invalid allowlist type | Truthy object without `.includes()` can throw.                                                  | Normalize to an array.                                               |

---

## **9. Runbook 6 — Diagnose No HTTP Response**

### **Meaning**

If `handleUpgrade()` returns `null` and no HTTP response is written, the socket sanity check likely failed.

The first branch is:

```js
if (!socket.readable || !socket.writable) {
  socket.destroy();
  return null;
}
```

### **Diagnostic logging before calling**

```js
console.log('[ws:socket-check]', {
  readable: socket.readable,
  writable: socket.writable,
  destroyed: socket.destroyed
});
```

### **Common causes**

| Cause                                                  | Fix                                                   |
| ------------------------------------------------------ | ----------------------------------------------------- |
| Socket already closed by client                        | Stop handling and let cleanup finish.                 |
| Proxy or server aborted connection                     | Check proxy/server timeout behavior.                  |
| Test double has `readable: false` or `writable: false` | Set both to `true` in success/failure response tests. |
| Socket was reused after a previous failed handshake    | Do not reuse sockets after `null`.                    |

> Warning
> The socket sanity failure path does not use `abortHandshake()`. It destroys the socket without writing `400`, `403`, or `426`.

---

## **10. Runbook 7 — Success Response but No Messages**

### **Meaning**

`handleUpgrade()` wrote the `101` response, but the caller did not complete the post-handshake connection setup.

### **Correct post-handshake sequence**

```js
const extensions = handleUpgrade(req, socket, head, options);

if (extensions === null) {
  return;
}

const ws = new WebSocketConnection(socket, head, extensions);
```

### **Common causes**

| Cause                                  | How to confirm                                     | Fix                                           |
| -------------------------------------- | -------------------------------------------------- | --------------------------------------------- |
| Caller returned after `''`             | Log `extensions`; it is probably the empty string. | Use `extensions === null`, not `!extensions`. |
| No `WebSocketConnection` constructed   | Add a log after construction.                      | Construct connection after success.           |
| Dropped `head` buffer                  | Inspect constructor call.                          | Pass original `head`.                         |
| Extension string replaced with boolean | Inspect constructor argument.                      | Pass returned string unchanged.               |
| Message handlers not attached          | Inspect connection setup.                          | Attach handlers after construction.           |

---

## **11. Runbook 8 — Missing Compression**

### **Meaning**

Compression is not negotiated unless both the server and client participate.

### **Required conditions**

| Condition     | Required value                       |
| ------------- | ------------------------------------ |
| Server option | `compress` is truthy                 |
| Client header | `Sec-WebSocket-Extensions` exists    |
| Client offer  | Header contains `permessage-deflate` |

### **Diagnostic logging**

```js
console.log('[ws:compression-check]', {
  compressOption: !!options.compress,
  extensionOffer: req.headers['sec-websocket-extensions'] || null
});
```

### **Expected result when accepted**

```txt
Sec-WebSocket-Extensions: permessage-deflate
```

and:

```js
handleUpgrade(...) === 'permessage-deflate'
```

### **Common causes**

| Cause                                         | Result                                  | Fix                                                |
| --------------------------------------------- | --------------------------------------- | -------------------------------------------------- |
| `compress: false`                             | No extension accepted                   | Pass `compress: true` if desired.                  |
| Client did not offer extension                | No extension accepted                   | Use a client that advertises `permessage-deflate`. |
| Client offer uses different case              | No extension accepted by current code   | Use lowercase `permessage-deflate`.                |
| Caller treats `''` as failure                 | Valid no-compression upgrade is dropped | Use strict `null` failure checks.                  |
| Caller does not pass extension string forward | Later RSV1 frames can fail              | Pass returned `extensions` unchanged.              |

> Warning
> The module does not negotiate or preserve RFC 7692 parameters. The response is only `permessage-deflate`.

---

## **12. Runbook 9 — Origin Allowlist Rollout**

### **Goal**

Enable `allowedOrigins` without accidentally blocking valid clients.

### **Step 1 — Log origins before enforcing**

Caller-owned audit wrapper:

```js
function auditOrigin(req) {
  console.log('[ws:origin-audit]', {
    url: req.url,
    origin: req.headers.origin || null
  });
}
```

### **Step 2 — Build exact allowlist**

```js
const allowedOrigins = [
  'https://app.example.com',
  'https://admin.example.com'
];
```

### **Step 3 — Enforce**

```js
const extensions = handleUpgrade(req, socket, head, {
  allowedOrigins,
  compress: true
});
```

### **Step 4 — Verify expected failures**

| Test client                               | Expected                                                        |
| ----------------------------------------- | --------------------------------------------------------------- |
| Browser from allowed frontend             | Success                                                         |
| Browser from unlisted frontend            | `403 Forbidden`                                                 |
| Non-browser client without origin         | `403 Forbidden`                                                 |
| Valid client with wrong WebSocket version | `426 Upgrade Required`, not `403`, if version check fails first |

### **Rollback**

Set `allowedOrigins` to `null` or omit it to skip origin validation.

> Warning
> Do not use a single string as an allowlist. Strings have `.includes()` and can create substring matching behavior.

---

## **13. Runbook 10 — Proxy and Load Balancer Verification**

### **Required headers at Node server**

`handleUpgrade()` must receive:

```txt
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Key: <client key>
Sec-WebSocket-Version: 13
```

When origin allowlisting is enabled, it must also receive:

```txt
Origin: <exact allowed origin>
```

### **Server-side debug wrapper**

```js
function logUpgradeHeaders(req) {
  console.log('[ws:proxy-check]', {
    upgrade: req.headers.upgrade,
    connection: req.headers.connection,
    hasKey: !!req.headers['sec-websocket-key'],
    version: req.headers['sec-websocket-version'],
    origin: req.headers.origin || null,
    extensions: req.headers['sec-websocket-extensions'] || null
  });
}
```

### **Proxy failure interpretation**

| Observed status        | Proxy/header issue to inspect                                     |
| ---------------------- | ----------------------------------------------------------------- |
| `400 Bad Request`      | `Upgrade`, `Connection`, or `Sec-WebSocket-Key` missing/rewritten |
| `426 Upgrade Required` | `Sec-WebSocket-Version` missing/rewritten                         |
| `403 Forbidden`        | `Origin` missing/rewritten while allowlist is enabled             |
| `101` then disconnect  | Proxy timeout or downstream connection issue outside handshake    |

---

## **14. Runbook 11 — Safe Rollout for Handshake Changes**

### **Pre-release checks**

| Check                              | Required result                                               |
| ---------------------------------- | ------------------------------------------------------------- |
| Direct success without compression | Returns `''`; writes `101`.                                   |
| Direct success with compression    | Returns `'permessage-deflate'`; writes extension header.      |
| Invalid method/header/key          | Returns `null`; writes `400`.                                 |
| Wrong version                      | Returns `null`; writes `426` and `Sec-WebSocket-Version: 13`. |
| Rejected origin                    | Returns `null`; writes `403`.                                 |
| Socket sanity failure              | Returns `null`; writes no HTTP response; destroys socket.     |
| `head` behavior                    | Still not consumed by `handleUpgrade()`.                      |
| Internal helpers                   | Still not exported unless intentionally changed.              |

### **Canary metrics**

Track these counters from caller code:

| Metric                              | Meaning                                           |
| ----------------------------------- | ------------------------------------------------- |
| `ws_upgrade_attempt_total`          | Every call into `handleUpgrade()`.                |
| `ws_upgrade_accept_total`           | `result !== null`.                                |
| `ws_upgrade_reject_total`           | `result === null`.                                |
| `ws_upgrade_compression_total`      | `result === 'permessage-deflate'`.                |
| `ws_upgrade_origin_missing_total`   | Origin allowlist configured and `Origin` missing. |
| `ws_upgrade_version_mismatch_total` | Version not equal to `'13'`.                      |

These metrics are not emitted by the module. They must be implemented by the caller.

---

## **15. Runbook 12 — Rollback a Bad Handshake Release**

### **Rollback triggers**

| Trigger                                    | Likely bad change                               |
| ------------------------------------------ | ----------------------------------------------- |
| Spike in `400`                             | Header validation or proxy forwarding changed.  |
| Spike in `426`                             | Version header handling changed.                |
| Spike in `403`                             | Origin allowlist changed.                       |
| Drop in successful no-compression clients  | `''` return value mishandled.                   |
| Compression clients failing later          | Extension string changed or not passed forward. |
| Clients receive `101` then immediate close | Caller or connection construction changed.      |
| No HTTP failures visible                   | Socket lifecycle or premature destroy changed.  |

### **Rollback-safe invariants**

A safe rollback should restore:

| Invariant                 | Expected               |
| ------------------------- | ---------------------- |
| Failure return            | `null`                 |
| Success without extension | `''`                   |
| Compression success       | `'permessage-deflate'` |
| Invalid basic request     | `400 Bad Request`      |
| Wrong version             | `426 Upgrade Required` |
| Rejected origin           | `403 Forbidden`        |
| Successful socket         | Remains open           |
| Failed socket             | Terminal; caller stops |

---

## **16. Production Observability Wrapper**

This caller-owned wrapper classifies likely rejection reasons without modifying `handshake.js`.

```js
function classifyUpgradeAttempt(req, socket, options = {}) {
  if (!socket.readable || !socket.writable) {
    return 'socket-unusable';
  }

  const headers = req.headers || {};
  const upgrade = headers.upgrade;
  const connection = headers.connection;
  const key = headers['sec-websocket-key'];
  const version = headers['sec-websocket-version'];
  const origin = headers.origin;

  if (
    req.method !== 'GET' ||
    !upgrade || String(upgrade).toLowerCase() !== 'websocket' ||
    !connection || !String(connection).toLowerCase().includes('upgrade') ||
    !key
  ) {
    return 'bad-request';
  }

  if (version !== '13') {
    return 'wrong-version';
  }

  if (options.allowedOrigins) {
    if (!origin || !options.allowedOrigins.includes(origin)) {
      return 'forbidden-origin';
    }
  }

  return 'candidate-success';
}

function observedHandleUpgrade(req, socket, head, options = {}) {
  const predicted = classifyUpgradeAttempt(req, socket, options);
  const result = handleUpgrade(req, socket, head, options);

  console.log('[rawnode:handshake]', {
    predicted,
    accepted: result !== null,
    negotiatedExtensions: result
  });

  return result;
}
```

> Warning
> This wrapper uses `String(...)` defensively for logging/classification. The actual `handleUpgrade()` source calls `.toLowerCase()` directly on header values, so non-string adapter inputs can still throw inside the real function.

---

## **17. Release Acceptance Criteria**

A release that touches `handshake.js` should be accepted only when all of these remain true.

| Category                   | Acceptance criterion                                                          |
| -------------------------- | ----------------------------------------------------------------------------- |
| Public export              | `handleUpgrade` remains exported.                                             |
| Signature                  | Accepts `(req, socket, head, options = {})`.                                  |
| Failure contract           | Explicit failure paths return `null`.                                         |
| Success contract           | No-extension success returns `''`.                                            |
| Compression contract       | Accepted compression returns `'permessage-deflate'`.                          |
| Socket sanity              | Unusable socket is destroyed without HTTP response.                           |
| Basic validation           | Invalid method/header/key gets `400 Bad Request`.                             |
| Version validation         | Non-`13` version gets `426 Upgrade Required`.                                 |
| Version hint               | `426` includes `Sec-WebSocket-Version: 13`.                                   |
| Origin validation          | Enabled only when `allowedOrigins` is truthy.                                 |
| Origin rejection           | Missing/unlisted origin gets `403 Forbidden`.                                 |
| Accept key                 | Computed with SHA-1 over client key plus WebSocket magic string, then Base64. |
| Success response           | Writes `HTTP/1.1 101 Switching Protocols`.                                    |
| Compression response       | Adds only `Sec-WebSocket-Extensions: permessage-deflate`.                     |
| `head` ownership           | `head` remains unprocessed by handshake.                                      |
| No connection construction | Caller still constructs `WebSocketConnection`.                                |
| No subprotocol claim       | No `Sec-WebSocket-Protocol` behavior is documented or implied.                |

---

## **18. Production Checklist**

Before enabling traffic:

| Check                                                          | Done |
| -------------------------------------------------------------- | ---: |
| `allowedOrigins` is an array or intentionally omitted          |    ☐ |
| `allowedOrigins` entries exactly match browser origins         |    ☐ |
| `compress` is a boolean or intentionally truthy/falsy          |    ☐ |
| Reverse proxy forwards WebSocket upgrade headers               |    ☐ |
| Reverse proxy preserves `Origin` when allowlist is enabled     |    ☐ |
| Caller checks `extensions === null`                            |    ☐ |
| Caller passes returned `extensions` unchanged                  |    ☐ |
| Caller passes original `head` to `WebSocketConnection`         |    ☐ |
| Authentication is handled outside `handshake.js`               |    ☐ |
| TLS is handled outside `handshake.js`                          |    ☐ |
| Rate limiting is handled outside `handshake.js`                |    ☐ |
| Logs do not expose tokens, cookies, or sensitive query strings |    ☐ |
| Unit tests cover `101`, `400`, `426`, `403`, and socket sanity |    ☐ |

---

## **19. Do-Not-Change List for Maintainers**

These source-level behaviors are easy to break accidentally.

| Behavior                                                        | Why not to change accidentally                  |
| --------------------------------------------------------------- | ----------------------------------------------- |
| `return null` on failure                                        | Callers use strict failure checks.              |
| `return ''` on success without extensions                       | Falsy value is part of the current contract.    |
| `return 'permessage-deflate'` on compression success            | Connection layer uses string inclusion.         |
| No `socket.end()` on success                                    | Would close the upgraded connection.            |
| `socket.end(response)` then `socket.destroy()` on HTTP failures | Current failure lifecycle is terminal.          |
| No HTTP response on socket sanity failure                       | Current behavior destroys immediately.          |
| Exact version `'13'`                                            | Current protocol compatibility boundary.        |
| Exact origin `.includes(origin)` behavior                       | Current security policy boundary.               |
| No subprotocol response                                         | Avoids inventing unsupported protocol behavior. |
| No `head` processing                                            | Prevents stealing bytes from connection layer.  |

---

## **20. Chapter 13 Summary**

Production use of `handshake.js` depends less on complex configuration and more on preserving a small set of exact contracts: `null` is failure, `''` is successful no-extension upgrade, `'permessage-deflate'` is successful compression negotiation, failed sockets are terminal, successful sockets remain open, and the caller must construct `WebSocketConnection` with the original `head` and returned extension string. Operational readiness requires explicit origin configuration, proxy header verification, caller-owned authentication, caller-owned observability, and regression tests for `101`, `400`, `426`, `403`, socket sanity, and compression negotiation.

Reply: “Begin Chapter 14” to continue.
