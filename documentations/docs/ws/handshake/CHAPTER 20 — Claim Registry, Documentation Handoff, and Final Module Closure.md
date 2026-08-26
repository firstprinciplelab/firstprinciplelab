# **RawNode WebSocket — src/ws/core/handshake.js Documentation**

## **CHAPTER 20 — Claim Registry, Documentation Handoff, and Final Module Closure**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Chapter Scope**

This chapter closes the `src/ws/core/handshake.js` module documentation with an audit-ready claim registry: every major documentation claim is mapped to the executable source behavior that proves it, the integration boundary it affects, and the statements that must **not** be made unless the source changes.

> ⚠️ Source access note
> Some previously uploaded files may have expired from the searchable upload index. This chapter is based on the local source snapshot still available in the workspace. Re-upload the files if indexed file citations need to be refreshed.

This chapter does not introduce new APIs. The module still exposes exactly one public export:

```js
handleUpgrade(req, socket, head, options = {}) → string | null
```

---

## **2. Final Module Summary**

`src/ws/core/handshake.js` is the RawNode WebSocket server-side HTTP Upgrade gate. It validates a Node-style upgrade request, rejects invalid requests with deterministic HTTP failure responses, computes `Sec-WebSocket-Accept`, optionally accepts `permessage-deflate`, writes the successful `101 Switching Protocols` response, and returns the negotiated extension string or `null`.

It is intentionally narrow. It does not authenticate users, terminate TLS, parse frames, negotiate subprotocols, process `head`, create `WebSocketConnection`, manage heartbeat, or implement backpressure.

---

## **3. Canonical Public Contract**

```js
import { handleUpgrade } from './src/ws/core/handshake.js';

const extensions = handleUpgrade(req, socket, head, {
  allowedOrigins: ['https://app.example.com'],
  compress: true
});

if (extensions === null) {
  return;
}

const ws = new WebSocketConnection(socket, head, extensions);
```

| Return value           | Meaning                                           | Required caller action                                 |
| ---------------------- | ------------------------------------------------- | ------------------------------------------------------ |
| `null`                 | Handshake failed                                  | Stop immediately; socket is already terminal           |
| `''`                   | Handshake succeeded without negotiated extensions | Construct the connection                               |
| `'permessage-deflate'` | Handshake succeeded with compression accepted     | Construct the connection and pass the string unchanged |

> Warning
> `if (!extensions)` is incorrect because `''` is a valid success value.

---

## **4. Claim Registry — Public API**

| Documentation claim                        | Source behavior that proves it                                            | Stability                                                                                                                  |             |
| ------------------------------------------ | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ----------- |
| The module exports `handleUpgrade`.        | `export function handleUpgrade(req, socket, head, options = {})`          | ✅ Confirmed                                                                                                                |             |
| `handleUpgrade()` accepts four parameters. | Signature includes `req`, `socket`, `head`, and optional `options = {}`.  | ✅ Confirmed                                                                                                                |             |
| The function returns `string               | null`.                                                                    | Failure paths return `null`; success returns `negotiatedExtensions`, initialized as `''` or set to `'permessage-deflate'`. | ✅ Confirmed |
| `generateAcceptKey()` is internal.         | Declared as a local function; not exported.                               | ✅ Confirmed internal                                                                                                       |             |
| `abortHandshake()` is internal.            | Declared as a local function; not exported.                               | ✅ Confirmed internal                                                                                                       |             |
| `head` is accepted but unused.             | The parameter appears in the signature but is not referenced in the body. | ✅ Confirmed                                                                                                                |             |

---

## **5. Claim Registry — Request Validation**

| Documentation claim                                               | Source behavior that proves it                  | Response on failure    |                                           |                                      |
| ----------------------------------------------------------------- | ----------------------------------------------- | ---------------------- | ----------------------------------------- | ------------------------------------ |
| The socket must be readable and writable.                         | `if (!socket.readable                           |                        | !socket.writable)`                        | No HTTP response; `socket.destroy()` |
| Method must be exactly `GET`.                                     | `req.method !== 'GET'`                          | `400 Bad Request`      |                                           |                                      |
| `Upgrade` must be `websocket` case-insensitively.                 | `upgrade.toLowerCase() !== 'websocket'`         | `400 Bad Request`      |                                           |                                      |
| `Connection` must include `upgrade` case-insensitively.           | `!connection.toLowerCase().includes('upgrade')` | `400 Bad Request`      |                                           |                                      |
| `Sec-WebSocket-Key` must be truthy.                               | `!key`                                          | `400 Bad Request`      |                                           |                                      |
| WebSocket version must equal `WS_VERSION`.                        | `if (version !== WS_VERSION)`                   | `426 Upgrade Required` |                                           |                                      |
| `WS_VERSION` is strict version `13`.                              | `constants.js` exports `WS_VERSION = '13'`.     | N/A                    |                                           |                                      |
| Origin validation is opt-in.                                      | `if (options.allowedOrigins)`                   | N/A                    |                                           |                                      |
| Missing or unlisted origin is rejected when allowlist is enabled. | `!origin                                        |                        | !options.allowedOrigins.includes(origin)` | `403 Forbidden`                      |

---

## **6. Claim Registry — Failure Semantics**

| Failure path                       | Exact behavior                                                                                    | Return |
| ---------------------------------- | ------------------------------------------------------------------------------------------------- | ------ |
| Socket unreadable or unwritable    | Calls `socket.destroy()` only.                                                                    | `null` |
| Invalid method/header/key          | Calls `abortHandshake(socket, 400, 'Bad Request')`.                                               | `null` |
| Wrong or missing WebSocket version | Calls `abortHandshake(socket, 426, 'Upgrade Required', { 'Sec-WebSocket-Version': WS_VERSION })`. | `null` |
| Missing or rejected origin         | Calls `abortHandshake(socket, 403, 'Forbidden')`.                                                 | `null` |

### **Internal failure helper**

```js
function abortHandshake(socket, code, message, extraHeaders = {}) {
  let response = `HTTP/1.1 ${code} ${message}\r\nConnection: close\r\n`;
  for (const [k, v] of Object.entries(extraHeaders)) {
    response += `${k}: ${v}\r\n`;
  }
  response += '\r\n';
  socket.end(response);
  socket.destroy();
}
```

> ✅ Confirmed
> HTTP-level failure paths call `socket.end(response)` and then `socket.destroy()`.

---

## **7. Claim Registry — Successful Upgrade**

| Documentation claim                                 | Source behavior that proves it                                           |
| --------------------------------------------------- | ------------------------------------------------------------------------ |
| Success writes `HTTP/1.1 101 Switching Protocols`.  | The response header array begins with that literal string.               |
| Success always includes `Upgrade: websocket`.       | Literal success header.                                                  |
| Success always includes `Connection: Upgrade`.      | Literal success header.                                                  |
| Success always includes `Sec-WebSocket-Accept`.     | Header is built from `acceptKey`.                                        |
| Success does not call `socket.end()`.               | No `socket.end()` call exists on success path.                           |
| Success does not call `socket.destroy()`.           | No `socket.destroy()` call exists on success path.                       |
| Success writes exactly through `socket.write(...)`. | Final success operation is `socket.write(responseHeaders.join('\r\n'))`. |

### **Success response without compression**

```txt
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: <computed accept key>

```

Return:

```js
''
```

### **Success response with compression**

```txt
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: <computed accept key>
Sec-WebSocket-Extensions: permessage-deflate

```

Return:

```js
'permessage-deflate'
```

---

## **8. Claim Registry — Accept-Key Computation**

| Documentation claim                            | Source behavior that proves it                            |
| ---------------------------------------------- | --------------------------------------------------------- |
| Accept key uses SHA-1.                         | `createHash('sha1')`                                      |
| Accept key appends the WebSocket magic string. | `.update(clientKey + WS_MAGIC_STRING)`                    |
| Accept key is Base64 encoded.                  | `.digest('base64')`                                       |
| `WS_MAGIC_STRING` is the RFC handshake salt.   | Constant value is `258EAFA5-E914-47DA-95CA-C5AB0DC85B11`. |
| Key validity is not deeply checked.            | Source only checks `!key` before hashing.                 |

### **Internal helper**

```js
function generateAcceptKey(clientKey) {
  return createHash('sha1')
    .update(clientKey + WS_MAGIC_STRING)
    .digest('base64');
}
```

### **Known sample**

```txt
Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==
Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=
```

---

## **9. Claim Registry — Compression**

| Documentation claim                                          | Source behavior that proves it                                                                                                   |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| Compression is disabled unless `options.compress` is truthy. | Compression branch starts with `if (options.compress && ...)`.                                                                   |
| The client must send `Sec-WebSocket-Extensions`.             | Branch checks `headers['sec-websocket-extensions']`.                                                                             |
| The extension header must include `permessage-deflate`.      | Branch checks `.includes('permessage-deflate')`.                                                                                 |
| Accepted compression response is only `permessage-deflate`.  | Response pushes `Sec-WebSocket-Extensions: ${negotiatedExtensions}` after setting `negotiatedExtensions = 'permessage-deflate'`. |
| No compression parameters are negotiated.                    | No parsing of extension parameters exists.                                                                                       |
| The module does not compress or decompress payloads.         | No zlib import or payload compression logic exists in `handshake.js`.                                                            |

### **Compression decision**

```js
let negotiatedExtensions = '';

if (options.compress && headers['sec-websocket-extensions']) {
  if (headers['sec-websocket-extensions'].includes('permessage-deflate')) {
    negotiatedExtensions = 'permessage-deflate';
    responseHeaders.push(`Sec-WebSocket-Extensions: ${negotiatedExtensions}`);
  }
}
```

---

## **10. Claim Registry — Options**

| Option                        | Read by module? | Effect                                                            | Default from this module      |
| ----------------------------- | --------------: | ----------------------------------------------------------------- | ----------------------------- |
| `allowedOrigins`              |           ✅ Yes | Enables exact origin allowlist validation when truthy.            | Not set; absent means skipped |
| `compress`                    |           ✅ Yes | Enables accepting `permessage-deflate` when client advertises it. | Falsy when absent             |
| `heartbeatIntervalMs`         |            ❌ No | Not a handshake option.                                           | N/A                           |
| `outgoingHighWaterMark`       |            ❌ No | Not a handshake option.                                           | N/A                           |
| `path`                        |            ❌ No | Not read by `handshake.js`.                                       | N/A                           |
| `namespaceQueryKey`           |            ❌ No | Not read by `handshake.js`.                                       | N/A                           |
| `headers` / `responseHeaders` |            ❌ No | Custom success headers are not supported here.                    | N/A                           |
| `protocols` / `subprotocol`   |            ❌ No | Subprotocol negotiation is not supported here.                    | N/A                           |

> Warning
> A truthy `allowedOrigins` value must provide `.includes(origin)`. The module does not type-check this option.

---

## **11. Claim Registry — Integration Boundaries**

| Adjacent concern                   | Owner                                          | `handshake.js` role                             |
| ---------------------------------- | ---------------------------------------------- | ----------------------------------------------- |
| HTTP Upgrade validation            | `handshake.js`                                 | Primary owner                                   |
| Route/path filtering               | Caller, router skin, realtime engine           | Not implemented here                            |
| Authentication                     | Caller, router middleware, realtime middleware | Not implemented here                            |
| `WebSocketConnection` construction | Caller or skin layer                           | Not implemented here                            |
| Leftover `head` bytes              | `WebSocketConnection`                          | `handshake.js` does not consume them            |
| Frame parsing                      | `FrameReceiver` / connection layer             | Not implemented here                            |
| Heartbeat                          | Connection layer                               | Not implemented here                            |
| Backpressure                       | Connection/event layers                        | Not implemented here                            |
| Compression runtime                | Connection + compressor                        | `handshake.js` only negotiates extension string |
| Namespaces, rooms, events          | Realtime/event modules                         | Not implemented here                            |
| Redis fanout                       | Redis adapter                                  | Not implemented here                            |
| WebRTC signaling                   | WebRTC signaling module                        | Not implemented here                            |
| STUN                               | STUN helper                                    | Not implemented here                            |

---

## **12. Statements That Must Not Be Made**

Unless the source changes, documentation for `handshake.js` must not claim the following.

| Unsupported statement                  | Correct statement                                               |
| -------------------------------------- | --------------------------------------------------------------- |
| “Authenticates WebSocket clients.”     | It performs no authentication.                                  |
| “Validates cookies or sessions.”       | It does not read cookies or sessions.                           |
| “Validates bearer tokens.”             | It does not read authorization headers.                         |
| “Terminates TLS.”                      | TLS is external.                                                |
| “Implements rate limiting.”            | Rate limiting is external.                                      |
| “Negotiates WebSocket subprotocols.”   | It does not read or write `Sec-WebSocket-Protocol`.             |
| “Fully validates `Sec-WebSocket-Key`.” | It checks only truthiness.                                      |
| “Supports wildcard origins.”           | Origin matching is `.includes(origin)` on the configured value. |
| “Supports regex origins.”              | No regex matching exists.                                       |
| “Fully negotiates RFC 7692.”           | It only accepts the `permessage-deflate` token.                 |
| “Processes `head`.”                    | `head` is accepted but unused.                                  |
| “Creates a WebSocket connection.”      | Caller constructs the connection after success.                 |
| “Emits events.”                        | The module emits no events.                                     |
| “Logs diagnostics.”                    | The module logs nothing.                                        |
| “Supports custom success headers.”     | Success headers are fixed except optional compression.          |

---

## **13. Documentation Handoff to Connection Module**

`handleUpgrade()` hands off two critical values after success:

```js
socket
head
extensions
```

### **Required handoff pattern**

```js
const extensions = handleUpgrade(req, socket, head, options);

if (extensions === null) {
  return;
}

const ws = new WebSocketConnection(socket, head, extensions);
```

### **Handoff meanings**

| Value        | Meaning                                                      |
| ------------ | ------------------------------------------------------------ |
| `socket`     | The upgraded TCP stream.                                     |
| `head`       | Bytes after the HTTP upgrade boundary, if any.               |
| `extensions` | Negotiated extension string: `''` or `'permessage-deflate'`. |

### **Connection-layer compatibility**

The connection layer expects the extension argument to be string-like because it checks whether it includes:

```txt
permessage-deflate
```

Therefore, callers must not convert the string into a boolean, object, or array.

---

## **14. Documentation Handoff to Router Skin**

When used by a router skin, the handshake module should be described as the protocol upgrade step after route and middleware checks.

```txt
upgrade event
        |
        v
router path match
        |
        v
global + route middleware
        |
        v
handleUpgrade(req, socket, head, options)
        |
        v
WebSocketConnection construction
        |
        v
route handler
```

| Router concern                  | Owner                      |
| ------------------------------- | -------------------------- |
| Route registration              | Router skin                |
| Path matching                   | Router skin                |
| Middleware execution            | Router skin                |
| Auth rejection before handshake | Router middleware          |
| HTTP Upgrade validation         | `handshake.js`             |
| Connection construction         | Router skin                |
| Message handling                | Route handler / connection |

---

## **15. Documentation Handoff to Realtime Engine**

When used by a realtime engine, the handshake module should be described as the protocol-level gate before event socket wrapping.

```txt
server upgrade event
        |
        v
optional realtime path filter
        |
        v
handleUpgrade(req, socket, head, options)
        |
        v
WebSocketConnection construction
        |
        v
RealtimeIO.plug(ws, req)
        |
        v
namespace / middleware / event socket lifecycle
```

| Realtime concern         | Owner                         |
| ------------------------ | ----------------------------- |
| Base path filtering      | Realtime engine               |
| Namespace resolution     | Realtime engine               |
| Middleware authorization | Realtime engine               |
| HTTP Upgrade validation  | `handshake.js`                |
| Event packet handling    | Event socket/protocol modules |
| Rooms                    | Room manager                  |
| Broadcasts               | Realtime/adapter layers       |

---

## **16. Final Verification Checklist**

Before marking the `handshake.js` documentation complete, confirm each item remains true.

| Requirement                                                               | Status |
| ------------------------------------------------------------------------- | -----: |
| Public API table includes `handleUpgrade`.                                |      ✅ |
| Internal helpers are marked internal.                                     |      ✅ |
| `null`, `''`, and `'permessage-deflate'` return values are distinguished. |      ✅ |
| Socket sanity failure is documented separately from HTTP failures.        |      ✅ |
| `400`, `426`, and `403` failure responses are documented exactly.         |      ✅ |
| Strict version `13` is documented.                                        |      ✅ |
| `allowedOrigins` is documented as opt-in exact inclusion behavior.        |      ✅ |
| `compress` is documented as minimal `permessage-deflate` acceptance.      |      ✅ |
| Accept-key computation is documented.                                     |      ✅ |
| `head` is documented as unused by this module.                            |      ✅ |
| Subprotocols are explicitly marked unsupported.                           |      ✅ |
| Authentication, TLS, and rate limiting are explicitly marked external.    |      ✅ |
| Connection construction is documented as caller-owned.                    |      ✅ |
| Recipes and tests use `extensions === null`.                              |      ✅ |
| No unsupported APIs are invented.                                         |      ✅ |

---

## **17. Final Source-Truth Checklist**

Use this checklist when reviewing future edits to either the source or the documentation.

| Source fact                                            | Documentation must say                         |
| ------------------------------------------------------ | ---------------------------------------------- |
| Only `handleUpgrade` is exported.                      | Only `handleUpgrade` is public API.            |
| `options = {}` default exists.                         | Options are optional.                          |
| `allowedOrigins` is read only if truthy.               | Origin validation is opt-in.                   |
| `compress` is read only if truthy.                     | Compression negotiation is opt-in.             |
| `head` is unused.                                      | Caller must pass `head` to connection layer.   |
| `Sec-WebSocket-Key` only checked for truthiness.       | No full key validation claim.                  |
| Compression uses `.includes('permessage-deflate')`.    | Minimal token acceptance only.                 |
| Success writes fixed headers.                          | No custom success header claim.                |
| Failures call `abortHandshake()` except socket sanity. | Socket sanity has no HTTP response.            |
| `abortHandshake()` destroys socket.                    | Failed sockets are terminal.                   |
| Success does not destroy socket.                       | Caller continues with connection construction. |

---

## **18. Final Consumer Checklist**

A consumer integrating `handleUpgrade()` directly should verify:

| Check                                                                  | Required answer  |
| ---------------------------------------------------------------------- | ---------------- |
| Am I calling from a Node HTTP/HTTPS upgrade event?                     | Yes              |
| Do my request headers use Node lowercase keys?                         | Yes              |
| Is my socket readable and writable?                                    | Yes              |
| Do I check `extensions === null`?                                      | Yes              |
| Do I allow `extensions === ''` as success?                             | Yes              |
| Do I pass `extensions` unchanged?                                      | Yes              |
| Do I pass `head` unchanged?                                            | Yes              |
| Do I configure `allowedOrigins` for browser-facing deployments?        | Yes, when needed |
| Do I normalize `allowedOrigins` to an array or falsy value?            | Yes              |
| Do I normalize `compress` to a boolean when config comes from strings? | Yes              |
| Do I handle auth outside this module?                                  | Yes              |
| Do I handle TLS outside this module?                                   | Yes              |
| Do I handle route filtering outside this module?                       | Yes              |
| Do I avoid logging secrets while debugging?                            | Yes              |

---

## **19. Final Maintainer Checklist**

A maintainer editing `handshake.js` should verify:

| Check                                                            | Required answer |
| ---------------------------------------------------------------- | --------------- |
| Does the public export remain stable?                            | Yes             |
| Do failure paths still return `null`?                            | Yes             |
| Does no-extension success still return `''`?                     | Yes             |
| Does compression success still return `'permessage-deflate'`?    | Yes             |
| Are failure status codes unchanged unless deliberately breaking? | Yes             |
| Is `Sec-WebSocket-Version: 13` still sent on `426`?              | Yes             |
| Does success keep the socket open?                               | Yes             |
| Do failed sockets remain terminal?                               | Yes             |
| Does the source still avoid consuming `head`?                    | Yes             |
| Do tests cover `101`, `400`, `426`, `403`, and socket sanity?    | Yes             |
| Are new options both implemented and documented?                 | Yes             |
| Are unsupported claims removed from docs?                        | Yes             |

---

## **20. Final Documentation Closure**

`src/ws/core/handshake.js` is fully documented as a protocol-level HTTP Upgrade module. Its complete behavior can be reduced to five deterministic outputs:

| Input category                                       | Output                                                                                   |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Unusable socket                                      | Destroy socket, return `null`, no HTTP response                                          |
| Invalid method/header/key                            | Write `400 Bad Request`, close/destroy socket, return `null`                             |
| Wrong or missing version                             | Write `426 Upgrade Required`, close/destroy socket, return `null`                        |
| Missing or rejected origin when allowlist is enabled | Write `403 Forbidden`, close/destroy socket, return `null`                               |
| Valid upgrade                                        | Write `101 Switching Protocols`, keep socket open, return `''` or `'permessage-deflate'` |

All other concerns belong outside this module.

---

## **21. Chapter 20 Summary**

This chapter registers the final source-backed claims for `handshake.js` and defines the documentation handoff to consumers, maintainers, router integrations, realtime integrations, and connection-layer owners. The module’s final contract is intentionally small: one public export, strict WebSocket version `13`, optional exact origin allowlisting, minimal `permessage-deflate` acceptance, fixed HTTP success/failure responses, no `head` processing, no authentication, no TLS, no subprotocols, no frame parsing, and no connection construction. Correct callers check `extensions === null`, stop after failure, and pass successful extension strings plus the original `head` buffer into `WebSocketConnection`.

Reply: “Begin Chapter 21” to continue.
