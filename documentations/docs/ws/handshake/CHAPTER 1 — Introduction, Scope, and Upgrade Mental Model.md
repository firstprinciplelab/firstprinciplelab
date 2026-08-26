# **RawNode WebSocket — src/ws/core/handshake.js Documentation**

## **CHAPTER 1 — Introduction, Scope, and Upgrade Mental Model**

## *(Production-Grade, Enterprise-Level Documentation)*

## **Table of Contents**

| Chapter | Title                                           | Coverage                                                                                    |
| ------: | ----------------------------------------------- | ------------------------------------------------------------------------------------------- |
|       1 | Introduction, Scope, and Upgrade Mental Model   | What `handshake.js` does, where it sits, lifecycle, integration points, confirmed behaviors |
|       2 | Public API Reference                            | `handleUpgrade(req, socket, head, options = {})`, parameters, return values, side effects   |
|       3 | Validation and Failure Semantics                | Required headers, strict version `13`, origin allowlist, HTTP failure responses             |
|       4 | Successful Upgrade Response                     | `101 Switching Protocols`, `Sec-WebSocket-Accept`, response header construction             |
|       5 | Compression Negotiation                         | `permessage-deflate` acceptance behavior and limitations                                    |
|       6 | Configuration and Options Deep Dive             | `allowedOrigins`, `compress`, ignored/unused values, pass-through integration               |
|       7 | Integration Recipes                             | Basic upgrade server, origin lock, compression, router/engine integration, test harnesses   |
|       8 | Performance, Security, and Operational Guidance | Hashing cost, socket lifecycle, CSWSH limits, deployment hardening                          |
|       9 | Troubleshooting Matrix                          | `400`, `426`, `403`, invalid sockets, missing extensions, destroyed sockets                 |
|      10 | Compatibility, FAQ, and Reference Appendix      | Node assumptions, RFC/browser behavior boundaries, constants, checklist                     |

> Note
> This documentation is for **one module only**: `src/ws/core/handshake.js`. Adjacent modules are mentioned only where their source code proves a direct integration point.

---

## **1. Module Summary**

`src/ws/core/handshake.js` implements RawNode WebSocket’s **server-side HTTP Upgrade handshake validator**. Its public export, `handleUpgrade(req, socket, head, options = {})`, inspects an incoming Node HTTP upgrade request, rejects invalid WebSocket attempts with explicit HTTP responses, computes the RFC 6455 `Sec-WebSocket-Accept` value, optionally negotiates `permessage-deflate`, writes the `101 Switching Protocols` response to the socket, and returns the negotiated extension string or `null` on failure. The module imports `createHash` from `node:crypto` and uses `WS_MAGIC_STRING` and `WS_VERSION` from `./constants.js`; `WS_VERSION` is confirmed as the strict string `'13'`, and `WS_MAGIC_STRING` is the RFC 6455 handshake magic string.  

---

## **2. Source-of-Truth Scope**

### **Target module**

```txt
src/ws/core/handshake.js
```

### **Public export**

| Export          | Type     | Purpose                                                                                                                  | Stable?                   |
| --------------- | -------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------- |
| `handleUpgrade` | Function | Validates an HTTP Upgrade request, writes the WebSocket handshake response, and returns negotiated extensions or `null`. | ✅ Confirmed public export |

### **Internal helpers**

| Helper                                                     | Exported? | Purpose                                                                                 | Stable?  |
| ---------------------------------------------------------- | --------: | --------------------------------------------------------------------------------------- | -------- |
| `generateAcceptKey(clientKey)`                             |        No | Computes the `Sec-WebSocket-Accept` value using SHA-1 and Base64.                       | Internal |
| `abortHandshake(socket, code, message, extraHeaders = {})` |        No | Writes an HTTP failure response, calls `socket.end(response)`, then `socket.destroy()`. | Internal |

> Warning
> `generateAcceptKey()` and `abortHandshake()` are not exported. They are important implementation details, but this module does not expose them as stable public API.

---

## **3. Where This Module Fits in the RawNode WebSocket Stack**

`handshake.js` is the **HTTP Upgrade gate** between a Node HTTP server and RawNode’s core WebSocket connection layer.

It does **not** parse WebSocket frames, emit messages, manage ping/pong, reassemble fragments, or handle backpressure. Those responsibilities belong to adjacent modules such as `FrameReceiver` and `WebSocketConnection`.

Confirmed integration points:

| Caller / Adjacent Layer                | How it uses `handleUpgrade()`                                                             | Confirmed behavior                                                                                                                    |
| -------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Router skin: `ExpressSkin`             | Calls `handleUpgrade(req, socket, head, this.options)` after route and middleware checks. | If return value is `null`, upgrade handling stops; otherwise it constructs `new WebSocketConnection(socket, head, extensions, ...)`.  |
| Realtime engine: `RealtimeIO.attach()` | Calls `handleUpgrade(req, socket, head, this.options)` after optional path filtering.     | If successful, creates `new WebSocketConnection(socket, head, extensions)` and plugs it into the realtime engine.                     |
| Core constants: `constants.js`         | Provides `WS_MAGIC_STRING` and `WS_VERSION`.                                              | `WS_VERSION` is `'13'`; `WS_MAGIC_STRING` is the WebSocket accept-key salt.                                                           |
| Core connection: `WebSocketConnection` | Receives the returned extension string.                                                   | `extensions.includes('permessage-deflate')` controls whether the connection treats compression as negotiated.                         |

---

## **4. What `handshake.js` Does**

✅ Confirmed behaviors:

| Responsibility                            | Implemented? | Details                                                                                               |   |                    |
| ----------------------------------------- | -----------: | ----------------------------------------------------------------------------------------------------- | - | ------------------ |
| Socket readability/writability check      |            ✅ | Destroys the socket and returns `null` if `!socket.readable                                           |   | !socket.writable`. |
| HTTP method validation                    |            ✅ | Requires `req.method === 'GET'`.                                                                      |   |                    |
| `Upgrade` header validation               |            ✅ | Requires `headers.upgrade.toLowerCase() === 'websocket'`.                                             |   |                    |
| `Connection` header validation            |            ✅ | Requires `headers.connection.toLowerCase().includes('upgrade')`.                                      |   |                    |
| `Sec-WebSocket-Key` presence check        |            ✅ | Requires a truthy `headers['sec-websocket-key']`.                                                     |   |                    |
| WebSocket version validation              |            ✅ | Requires `headers['sec-websocket-version'] === WS_VERSION`; `WS_VERSION` is `'13'`.                   |   |                    |
| Origin allowlist                          |            ✅ | Enforced only when `options.allowedOrigins` is truthy.                                                |   |                    |
| `Sec-WebSocket-Accept` generation         |            ✅ | Uses SHA-1 over `clientKey + WS_MAGIC_STRING`, Base64 encoded.                                        |   |                    |
| `101 Switching Protocols` response        |            ✅ | Writes HTTP upgrade response headers directly to the socket.                                          |   |                    |
| Optional `permessage-deflate` negotiation |            ✅ | Only when `options.compress` is truthy and the client extension header includes `permessage-deflate`. |   |                    |
| Failure response writing                  |            ✅ | Writes `400`, `426`, or `403` response depending on failure category.                                 |   |                    |
| Socket close on failed handshake          |            ✅ | Calls `socket.end(response)` and `socket.destroy()` in `abortHandshake()`.                            |   |                    |

---

## **5. What `handshake.js` Does Not Do**

❌ Not implemented in this module:

| Not Implemented                       | Clarification                                                                                                                 |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| TLS termination                       | This module operates on an already-created Node socket. TLS must be handled by the surrounding server/deployment.             |
| Authentication                        | No tokens, cookies, sessions, or credentials are validated here. Use router or realtime middleware for application auth.      |
| Subprotocol negotiation               | No `Sec-WebSocket-Protocol` parsing or response is implemented.                                                               |
| `Sec-WebSocket-Key` format validation | The code checks presence only; it does not verify Base64 shape or decoded length.                                             |
| Full RFC 7692 negotiation             | The module accepts the string `permessage-deflate` but does not negotiate parameters such as context takeover or window bits. |
| Frame parsing                         | Frame parsing is handled by `FrameReceiver`, not this module.                                                                 |
| Message emission                      | Message lifecycle is handled by `WebSocketConnection` and higher layers.                                                      |
| Use of `head`                         | `head` is accepted as a parameter but not read or mutated by this module. Adjacent connection code processes `head`.          |
| Rate limiting                         | No per-IP or per-origin rate control is implemented here.                                                                     |
| Request body handling                 | This is an HTTP Upgrade path only.                                                                                            |

---

## **6. Mental Model**

Think of `handleUpgrade()` as a **single synchronous decision point**:

```txt
Node HTTP upgrade event
        |
        v
handleUpgrade(req, socket, head, options)
        |
        +--> socket not readable/writable?
        |       |
        |       +--> socket.destroy()
        |       +--> return null
        |
        +--> invalid method/header/key?
        |       |
        |       +--> HTTP/1.1 400 Bad Request
        |       +--> socket.end(...)
        |       +--> socket.destroy()
        |       +--> return null
        |
        +--> wrong WebSocket version?
        |       |
        |       +--> HTTP/1.1 426 Upgrade Required
        |       +--> Sec-WebSocket-Version: 13
        |       +--> socket.end(...)
        |       +--> socket.destroy()
        |       +--> return null
        |
        +--> origin allowlist enabled and origin rejected?
        |       |
        |       +--> HTTP/1.1 403 Forbidden
        |       +--> socket.end(...)
        |       +--> socket.destroy()
        |       +--> return null
        |
        +--> compute Sec-WebSocket-Accept
        |
        +--> optionally accept permessage-deflate
        |
        +--> socket.write(HTTP/1.1 101 Switching Protocols ...)
        |
        +--> return '' or 'permessage-deflate'
```

> Note
> The function returns an **extension string**, not a connection object. Callers are responsible for constructing `WebSocketConnection` after success.

---

## **7. Lifecycle: From Upgrade Request to WebSocket Connection**

### **Step 1 — Node HTTP server receives an upgrade**

A surrounding server or skin receives:

```js
server.on('upgrade', (req, socket, head) => {
  const extensions = handleUpgrade(req, socket, head, options);
});
```

`handshake.js` itself does not attach the `upgrade` listener. It only performs validation and response writing when called.

### **Step 2 — Socket sanity check**

Before reading headers, the function checks:

```js
if (!socket.readable || !socket.writable) {
  socket.destroy();
  return null;
}
```

This prevents writing a handshake response to a socket that cannot safely participate in the upgrade.

### **Step 3 — Required HTTP/WebSocket header validation**

The function extracts:

```js
const upgrade = headers.upgrade;
const connection = headers.connection;
const key = headers['sec-websocket-key'];
const version = headers['sec-websocket-version'];
const origin = headers.origin;
```

The request is rejected with `400 Bad Request` unless all of the following are true:

```js
req.method === 'GET'
upgrade.toLowerCase() === 'websocket'
connection.toLowerCase().includes('upgrade')
key is truthy
```

### **Step 4 — Strict WebSocket version audit**

The function compares the request version against `WS_VERSION`:

```js
if (version !== WS_VERSION) {
  abortHandshake(socket, 426, 'Upgrade Required', {
    'Sec-WebSocket-Version': WS_VERSION
  });
  return null;
}
```

Since `WS_VERSION` is exported as `'13'`, this module only accepts WebSocket version `13`. 

### **Step 5 — Optional origin allowlist**

Origin checks are conditional:

```js
if (options.allowedOrigins) {
  if (!origin || !options.allowedOrigins.includes(origin)) {
    abortHandshake(socket, 403, 'Forbidden');
    return null;
  }
}
```

This means origin protection is **not active by default** unless the caller passes a truthy `allowedOrigins` value.

### **Step 6 — Accept-key generation**

The function computes:

```js
createHash('sha1')
  .update(clientKey + WS_MAGIC_STRING)
  .digest('base64');
```

The resulting value is written as `Sec-WebSocket-Accept`.

### **Step 7 — Optional compression extension response**

If `options.compress` is truthy and the incoming `Sec-WebSocket-Extensions` header contains the substring `permessage-deflate`, the response includes:

```txt
Sec-WebSocket-Extensions: permessage-deflate
```

The returned extension string is also:

```js
'permessage-deflate'
```

Otherwise, the returned extension string is:

```js
''
```

### **Step 8 — Successful response write**

On success, the module writes:

```txt
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: <computed value>
```

and, when compression is accepted:

```txt
Sec-WebSocket-Extensions: permessage-deflate
```

The function then returns the negotiated extension string.

---

## **8. Request Validation Summary**

| Requirement                                            | Code condition                                  | Failure response                                        |                                   |                                      |
| ------------------------------------------------------ | ----------------------------------------------- | ------------------------------------------------------- | --------------------------------- | ------------------------------------ |
| Socket must be readable and writable                   | `!socket.readable                               |                                                         | !socket.writable`                 | No HTTP response; `socket.destroy()` |
| HTTP method must be `GET`                              | `req.method !== 'GET'`                          | `400 Bad Request`                                       |                                   |                                      |
| `Upgrade` must equal `websocket` case-insensitively    | `upgrade.toLowerCase() !== 'websocket'`         | `400 Bad Request`                                       |                                   |                                      |
| `Connection` must include `upgrade` case-insensitively | `!connection.toLowerCase().includes('upgrade')` | `400 Bad Request`                                       |                                   |                                      |
| `Sec-WebSocket-Key` must exist                         | `!key`                                          | `400 Bad Request`                                       |                                   |                                      |
| `Sec-WebSocket-Version` must equal `'13'`              | `version !== WS_VERSION`                        | `426 Upgrade Required` with `Sec-WebSocket-Version: 13` |                                   |                                      |
| Origin must be allowed when allowlist is configured    | `!origin                                        |                                                         | !allowedOrigins.includes(origin)` | `403 Forbidden`                      |

---

## **9. Failure Response Behavior**

The internal `abortHandshake()` helper builds the response as:

```txt
HTTP/1.1 <code> <message>
Connection: close
<extra headers>

```

Then it performs:

```js
socket.end(response);
socket.destroy();
```

### **Exact failure responses**

| Failure                      | Status line                     | Extra headers               | Socket behavior                   |
| ---------------------------- | ------------------------------- | --------------------------- | --------------------------------- |
| Invalid method/header/key    | `HTTP/1.1 400 Bad Request`      | None                        | `end(response)`, then `destroy()` |
| Wrong WebSocket version      | `HTTP/1.1 426 Upgrade Required` | `Sec-WebSocket-Version: 13` | `end(response)`, then `destroy()` |
| Origin rejected              | `HTTP/1.1 403 Forbidden`        | None                        | `end(response)`, then `destroy()` |
| Socket unreadable/unwritable | No HTTP response                | None                        | `destroy()` only                  |

> Warning
> A failed handshake destroys the socket. Calling code should not attempt to reuse the socket after `handleUpgrade()` returns `null`.

---

## **10. Successful Response Shape**

### **Without compression**

```txt
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: <base64-sha1-accept-key>

```

Return value:

```js
''
```

### **With accepted `permessage-deflate`**

```txt
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: <base64-sha1-accept-key>
Sec-WebSocket-Extensions: permessage-deflate

```

Return value:

```js
'permessage-deflate'
```

> Note
> The function returns an empty string on successful upgrades with no negotiated extensions. It returns `null` only on failure.

---

## **11. Options at a Glance**

| Option           | Type                                      | Default | Meaning                                                               | Notes                                                                            |
| ---------------- | ----------------------------------------- | ------: | --------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `allowedOrigins` | Array-like value with `.includes(origin)` | Not set | Enables origin allowlist validation when truthy.                      | The code assumes `.includes()` exists; it does not validate the option type.     |
| `compress`       | Any truthy/falsy value                    |   Falsy | Enables accepting `permessage-deflate` when the client advertises it. | Only string-level acceptance is implemented.                                     |
| Other properties | Any                                       |     N/A | Ignored by this module.                                               | Router and connection layers may use other options, but `handshake.js` does not. |

---

## **12. Compression Boundary**

`handshake.js` only performs the **handshake-level extension response**. It does not compress or decompress messages.

Confirmed compression flow:

```txt
Client sends:
Sec-WebSocket-Extensions: permessage-deflate

handleUpgrade(..., { compress: true })
        |
        +--> response includes:
             Sec-WebSocket-Extensions: permessage-deflate
        |
        +--> returns:
             'permessage-deflate'
        |
        v
WebSocketConnection(..., extensions)
        |
        +--> this.isCompressed = extensions.includes('permessage-deflate')
```

The actual raw deflate/inflate helpers live in `compressor.js`, and `WebSocketConnection` uses the extension string to decide whether RSV1 compressed frames are valid.  

> Warning
> The source comment says default settings are accepted and `no_context_takeover` is not enforced. The executable behavior confirms there is no detailed RFC 7692 parameter negotiation.

---

## **13. Security Posture**

### **Implemented protections**

| Protection                | Status | Details                                                        |
| ------------------------- | -----: | -------------------------------------------------------------- |
| Strict WebSocket version  |      ✅ | Only version `'13'` is accepted.                               |
| Basic Upgrade validation  |      ✅ | Method, `Upgrade`, `Connection`, and key presence are checked. |
| Optional CSWSH mitigation |      ✅ | Origin allowlist can reject missing or unapproved origins.     |
| Failure socket teardown   |      ✅ | Failed handshakes call `socket.end()` and `socket.destroy()`.  |
| Compression opt-in        |      ✅ | Compression is accepted only if `options.compress` is truthy.  |

### **Important limits**

| Limit                             | Reason                                                                           |
| --------------------------------- | -------------------------------------------------------------------------------- |
| Origin allowlist is not automatic | `allowedOrigins` must be supplied.                                               |
| Header validation is minimal      | The code does not validate `Sec-WebSocket-Key` length or Base64 decoding.        |
| No authentication                 | This module does not inspect cookies, tokens, sessions, or user identity.        |
| No TLS                            | Transport security must be provided by the surrounding HTTP/TLS server or proxy. |
| No subprotocol policy             | `Sec-WebSocket-Protocol` is not handled.                                         |

> Tip
> For production deployments, combine this module with route-level or realtime middleware, TLS termination, and an explicit `allowedOrigins` list.

---

## **14. Runtime Assumptions**

| Runtime Requirement        | Confirmed by source                                                                                 |
| -------------------------- | --------------------------------------------------------------------------------------------------- |
| Node.js server environment | Uses `node:crypto`; parameters are Node HTTP `IncomingMessage` and Node `net.Socket`-style objects. |
| ES module imports          | Uses `import { createHash } from 'node:crypto'`.                                                    |
| Socket-like object         | Requires `readable`, `writable`, `write()`, `end()`, and `destroy()` behavior.                      |
| Node request headers       | Reads `req.headers` and expects lowercase header keys as provided by Node HTTP.                     |
| Constants module           | Requires `WS_MAGIC_STRING` and `WS_VERSION` from `./constants.js`.                                  |

> Note
> The exact minimum Node.js version is not declared in this module. Verify compatibility against package metadata or the deployment environment.

---

## **15. Quick Start**

### **Minimal Node HTTP upgrade server**

```js
import { createServer } from 'node:http';
import { handleUpgrade } from './src/ws/core/handshake.js';
import { WebSocketConnection } from './src/ws/core/connection.js';

const server = createServer();

server.on('upgrade', (req, socket, head) => {
  const extensions = handleUpgrade(req, socket, head, {
    allowedOrigins: ['https://example.com'],
    compress: true
  });

  if (extensions === null) {
    return;
  }

  const ws = new WebSocketConnection(socket, head, extensions);

  ws.on('message', (data, isBinary) => {
    console.log('message:', { data, isBinary });
    ws.send('hello from RawNode WebSocket');
  });
});

server.listen(3000);
```

### **What this example proves**

| Step                                    | Behavior                                                                  |
| --------------------------------------- | ------------------------------------------------------------------------- |
| `handleUpgrade()` validates request     | Rejects invalid requests before connection construction.                  |
| Returned `extensions` is passed forward | Enables `WebSocketConnection` to know whether compression was negotiated. |
| `head` is passed to connection          | `handshake.js` does not consume `head`; connection code processes it.     |

---

## **16. Code/Comment Mismatch and Documentation Notes**

| Area                    | Source comment                                               | Executable behavior                                                                        | Documentation impact                                                                            |
| ----------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| “Security Audits”       | Comment labels the function as security-audited.             | Implements basic handshake checks, strict version, and optional origin allowlist.          | Document the exact checks only; do not imply complete security coverage.                        |
| “RFC 6455 Check”        | Comment appears above method/header/key checks.              | Does not fully validate every RFC 6455 handshake requirement, such as key decoding length. | Describe this as basic RFC 6455 upgrade validation, not complete RFC conformance.               |
| “Extension Negotiation” | Comment says default `permessage-deflate` settings accepted. | Accepts by substring and returns `permessage-deflate`; no parameter negotiation.           | Do not claim full RFC 7692 negotiation.                                                         |
| `head` parameter        | JSDoc includes `head`.                                       | Function does not read `head`.                                                             | Treat `head` as accepted for caller signature compatibility; adjacent connection layer uses it. |

---

## **17. Chapter 1 Summary**

`src/ws/core/handshake.js` is a compact, synchronous HTTP Upgrade validator and response writer. It provides one public function, `handleUpgrade()`, and depends on RawNode’s WebSocket constants for the RFC magic string and strict version `13`. On success, it writes the `101 Switching Protocols` response and returns either `''` or `'permessage-deflate'`. On failure, it returns `null` and closes or destroys the socket according to the failure path. It is intentionally narrow: authentication, frame parsing, message lifecycle, heartbeat, backpressure, and full compression behavior are handled by other RawNode WebSocket modules.

Reply: “Begin Chapter 2” to continue.
