# **RawNode WebSocket — src/ws/core/handshake.js Documentation**

## **CHAPTER 14 — Annotated Source Walkthrough and Maintainer Map**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Chapter Scope**

This chapter walks through `src/ws/core/handshake.js` in source order and maps each executable block to its runtime purpose, integration impact, and maintainer risk.

It does **not** introduce new APIs. The module still exposes only:

```js
handleUpgrade(req, socket, head, options = {}) → string | null
```

Internal helpers remain internal:

```js
generateAcceptKey(clientKey)
abortHandshake(socket, code, message, extraHeaders = {})
```

---

## **2. Source-Level Module Shape**

The module has four structural parts:

| Source section        | Role                                                      | Public? |
| --------------------- | --------------------------------------------------------- | ------: |
| Imports               | Pulls in Node hashing and RawNode WebSocket constants.    |      No |
| `handleUpgrade()`     | Main exported HTTP Upgrade validator and response writer. |   ✅ Yes |
| `generateAcceptKey()` | Computes `Sec-WebSocket-Accept`.                          |    ❌ No |
| `abortHandshake()`    | Writes HTTP failure response and destroys socket.         |    ❌ No |

### **Source imports**

```js
import { createHash } from 'node:crypto';
import { WS_MAGIC_STRING, WS_VERSION } from './constants.js';
```

### **Confirmed imported constants**

| Constant          | Value                                    | Used for                            |
| ----------------- | ---------------------------------------- | ----------------------------------- |
| `WS_MAGIC_STRING` | `'258EAFA5-E914-47DA-95CA-C5AB0DC85B11'` | `Sec-WebSocket-Accept` computation  |
| `WS_VERSION`      | `'13'`                                   | Strict WebSocket version validation |

---

## **3. Top-Level API Boundary**

### **Exported function**

```js
export function handleUpgrade(req, socket, head, options = {}) {
  // ...
}
```

### **Public contract**

| Input / output                | Contract                                            |
| ----------------------------- | --------------------------------------------------- |
| `req`                         | Node HTTP upgrade request-like object.              |
| `socket`                      | Node socket-like object.                            |
| `head`                        | Accepted by signature but not used in this module.  |
| `options.allowedOrigins`      | Optional origin allowlist.                          |
| `options.compress`            | Optional compression negotiation flag.              |
| Return `null`                 | Failed handshake.                                   |
| Return `''`                   | Successful handshake without negotiated extensions. |
| Return `'permessage-deflate'` | Successful handshake with accepted compression.     |

> Warning
> Maintainers should not change the return contract casually. Adjacent modules and caller code rely on `null` meaning failure and string values meaning success.

---

## **4. Annotated Control Flow**

```txt
handleUpgrade()
        |
        v
[1] Socket sanity check
        |
        v
[2] Header extraction
        |
        v
[3] Basic method/header/key validation
        |
        v
[4] WebSocket version validation
        |
        v
[5] Optional origin validation
        |
        v
[6] Accept-key generation
        |
        v
[7] Success response header assembly
        |
        v
[8] Optional compression response header
        |
        v
[9] Socket write
        |
        v
[10] Return negotiated extension string
```

Every failure before step `[6]` returns `null`.

---

## **5. Block 1 — Socket Sanity Check**

### **Source**

```js
if (!socket.readable || !socket.writable) {
  socket.destroy();
  return null;
}
```

### **Purpose**

This block prevents the module from attempting to write either a failure response or a `101` response to a socket that is already not readable or not writable.

### **Runtime behavior**

| Condition                  | Behavior                                     |
| -------------------------- | -------------------------------------------- |
| `socket.readable` is falsy | Calls `socket.destroy()` and returns `null`. |
| `socket.writable` is falsy | Calls `socket.destroy()` and returns `null`. |
| Both are truthy            | Continues to request header validation.      |

### **Maintainer notes**

| Change                           | Compatibility impact                                         |
| -------------------------------- | ------------------------------------------------------------ |
| Adding an HTTP response here     | Would change the current no-response socket-sanity behavior. |
| Removing this check              | Could cause writes to unusable sockets.                      |
| Returning `''` instead of `null` | Would incorrectly signal success.                            |
| Calling `socket.end()` here      | Would change the current immediate-destroy behavior.         |

> ✅ Confirmed
> Socket sanity failure returns `null` and writes no HTTP status response.

---

## **6. Block 2 — Header Extraction**

### **Source**

```js
const headers = req.headers;

const upgrade = headers.upgrade;
const connection = headers.connection;
const key = headers['sec-websocket-key'];
const version = headers['sec-websocket-version'];
const origin = headers.origin;
```

### **Purpose**

This block extracts the request values needed for validation and response generation.

### **Header map**

| Extracted value | Header source                      | Used by                                            |
| --------------- | ---------------------------------- | -------------------------------------------------- |
| `upgrade`       | `headers.upgrade`                  | Basic WebSocket upgrade validation                 |
| `connection`    | `headers.connection`               | Basic WebSocket upgrade validation                 |
| `key`           | `headers['sec-websocket-key']`     | Required presence check and accept-key computation |
| `version`       | `headers['sec-websocket-version']` | Strict version validation                          |
| `origin`        | `headers.origin`                   | Optional origin allowlist validation               |

### **Maintainer notes**

The code assumes Node-style lowercase header keys. If a non-Node adapter is introduced, normalize headers before this module or add explicit normalization as a deliberate compatibility change.

---

## **7. Block 3 — Basic Method/Header/Key Validation**

### **Source**

```js
if (
  req.method !== 'GET' ||
  !upgrade || upgrade.toLowerCase() !== 'websocket' ||
  !connection || !connection.toLowerCase().includes('upgrade') ||
  !key
) {
  abortHandshake(socket, 400, 'Bad Request');
  return null;
}
```

### **Purpose**

This block rejects requests that do not look like valid WebSocket upgrade attempts.

### **Validation rules**

| Rule                | Required behavior                                     |
| ------------------- | ----------------------------------------------------- |
| Method              | Must be exactly `'GET'`.                              |
| `Upgrade`           | Must exist and equal `'websocket'` after lowercasing. |
| `Connection`        | Must exist and include `'upgrade'` after lowercasing. |
| `Sec-WebSocket-Key` | Must be truthy.                                       |

### **Failure response**

```txt
HTTP/1.1 400 Bad Request
Connection: close

```

### **Maintainer notes**

| Area               | Existing behavior          | Do not accidentally change                        |
| ------------------ | -------------------------- | ------------------------------------------------- |
| Method case        | Exact `'GET'` only         | Adding normalization changes accepted inputs.     |
| `Upgrade` check    | Lowercase equality         | Token parsing would alter behavior.               |
| `Connection` check | Lowercase substring search | Strict token parsing would alter behavior.        |
| Key validation     | Presence only              | Adding Base64 validation changes accepted inputs. |
| Failure status     | `400 Bad Request`          | Other status codes change diagnostics.            |

> Warning
> The `Sec-WebSocket-Key` check is not a full validity check. It only confirms the key is present/truthy.

---

## **8. Block 4 — Strict Version Validation**

### **Source**

```js
if (version !== WS_VERSION) {
  abortHandshake(socket, 426, 'Upgrade Required', { 'Sec-WebSocket-Version': WS_VERSION });
  return null;
}
```

### **Purpose**

This block accepts only RawNode’s configured WebSocket version, which is currently:

```js
'13'
```

### **Failure response**

```txt
HTTP/1.1 426 Upgrade Required
Connection: close
Sec-WebSocket-Version: 13

```

### **Maintainer notes**

| Change                             | Compatibility impact                                                        |
| ---------------------------------- | --------------------------------------------------------------------------- |
| Changing `WS_VERSION`              | Changes which clients can connect.                                          |
| Removing the extra response header | Reduces client diagnostic information.                                      |
| Returning `400` instead of `426`   | Changes established failure semantics.                                      |
| Accepting multiple versions        | Expands protocol compatibility and requires additional behavior validation. |

> ✅ Confirmed
> Missing version also fails because `undefined !== '13'`.

---

## **9. Block 5 — Optional Origin Allowlist**

### **Source**

```js
if (options.allowedOrigins) {
  if (!origin || !options.allowedOrigins.includes(origin)) {
    abortHandshake(socket, 403, 'Forbidden');
    return null;
  }
}
```

### **Purpose**

This block optionally rejects upgrade requests from missing or unapproved origins.

### **Behavior**

| Configuration                                           | Behavior                                  |
| ------------------------------------------------------- | ----------------------------------------- |
| `options.allowedOrigins` falsy                          | Origin validation is skipped.             |
| `options.allowedOrigins` truthy and `origin` missing    | Rejects with `403 Forbidden`.             |
| `options.allowedOrigins` truthy and origin not included | Rejects with `403 Forbidden`.             |
| `options.allowedOrigins` truthy and origin included     | Continues to success response generation. |

### **Failure response**

```txt
HTTP/1.1 403 Forbidden
Connection: close

```

### **Maintainer notes**

| Area              | Existing behavior                  | Risk                                                   |
| ----------------- | ---------------------------------- | ------------------------------------------------------ |
| Option activation | Truthiness-based                   | `[]` enables validation and rejects all origins.       |
| Match operation   | `.includes(origin)`                | Array gives exact match; string gives substring match. |
| Missing origin    | Rejected when allowlist is enabled | Non-browser clients may be affected.                   |
| Type checking     | None                               | Truthy values without `.includes()` can throw.         |

> Warning
> Do not document wildcard, regex, subdomain, or URL-normalized matching unless the source is changed to implement it.

---

## **10. Block 6 — Accept-Key Generation**

### **Source**

```js
const acceptKey = generateAcceptKey(key);
```

### **Internal helper**

```js
function generateAcceptKey(clientKey) {
  return createHash('sha1')
    .update(clientKey + WS_MAGIC_STRING)
    .digest('base64');
}
```

### **Purpose**

This computes the value used in the server’s `Sec-WebSocket-Accept` response header.

### **Formula**

```txt
Sec-WebSocket-Accept =
  Base64(
    SHA1(
      Sec-WebSocket-Key + WS_MAGIC_STRING
    )
  )
```

### **Maintainer notes**

| Change                     | Compatibility impact                      |
| -------------------------- | ----------------------------------------- |
| Changing hash algorithm    | Breaks WebSocket handshake compatibility. |
| Changing magic string      | Breaks WebSocket handshake compatibility. |
| Changing digest encoding   | Breaks `Sec-WebSocket-Accept`.            |
| Moving key validation here | May alter which requests reach success.   |

> ✅ Confirmed
> The helper is internal. It is not exported as public API.

---

## **11. Block 7 — Base Success Response Assembly**

### **Source**

```js
const responseHeaders = [
  'HTTP/1.1 101 Switching Protocols',
  'Upgrade: websocket',
  'Connection: Upgrade',
  `Sec-WebSocket-Accept: ${acceptKey}`
];
```

### **Purpose**

This builds the mandatory success response headers for a WebSocket upgrade.

### **Base success response**

```txt
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: <computed accept key>

```

### **Maintainer notes**

| Header                             | Change risk                                |
| ---------------------------------- | ------------------------------------------ |
| `HTTP/1.1 101 Switching Protocols` | Required for upgrade success.              |
| `Upgrade: websocket`               | Required by WebSocket clients.             |
| `Connection: Upgrade`              | Required by WebSocket clients.             |
| `Sec-WebSocket-Accept`             | Required and computed from the client key. |

> Warning
> There is no hook for custom success headers in this module.

---

## **12. Block 8 — Compression Negotiation**

### **Source**

```js
let negotiatedExtensions = '';
if (options.compress && headers['sec-websocket-extensions']) {
  if (headers['sec-websocket-extensions'].includes('permessage-deflate')) {
    negotiatedExtensions = 'permessage-deflate';
    responseHeaders.push(`Sec-WebSocket-Extensions: ${negotiatedExtensions}`);
  }
}
```

### **Purpose**

This block optionally accepts `permessage-deflate` during the HTTP Upgrade response.

### **Behavior matrix**

| `options.compress` | Client extension header                       | Return                 | Response extension header                      |
| -----------------: | --------------------------------------------- | ---------------------- | ---------------------------------------------- |
|              Falsy | Missing or present                            | `''`                   | None                                           |
|             Truthy | Missing                                       | `''`                   | None                                           |
|             Truthy | Present but no `permessage-deflate` substring | `''`                   | None                                           |
|             Truthy | Contains `permessage-deflate`                 | `'permessage-deflate'` | `Sec-WebSocket-Extensions: permessage-deflate` |

### **Maintainer notes**

| Area                  | Existing behavior                        | Risk                                             |
| --------------------- | ---------------------------------------- | ------------------------------------------------ |
| Option activation     | Truthiness-based                         | Strings like `'false'` enable negotiation.       |
| Token match           | Substring `.includes()`                  | Not a full extension parser.                     |
| Case handling         | Source-level case-sensitive token search | Mixed-case offers are not accepted by this code. |
| Parameter negotiation | None                                     | Do not claim RFC 7692 tuning.                    |
| Response              | Always only `permessage-deflate`         | Client parameters are not preserved.             |

> ✅ Confirmed
> This module negotiates the extension string only. It does not compress or decompress payloads.

---

## **13. Block 9 — Response Termination and Socket Write**

### **Source**

```js
responseHeaders.push('\r\n'); // End of headers
socket.write(responseHeaders.join('\r\n'));
```

### **Purpose**

This terminates the HTTP header block and writes the successful upgrade response to the socket.

### **Runtime behavior**

| Operation                      | Behavior                             |
| ------------------------------ | ------------------------------------ |
| `responseHeaders.push('\r\n')` | Adds final header terminator marker. |
| `responseHeaders.join('\r\n')` | Creates the response string.         |
| `socket.write(...)`            | Writes the `101` response.           |
| `socket.end()`                 | Not called on success.               |
| `socket.destroy()`             | Not called on success.               |

### **Maintainer notes**

| Change                                   | Compatibility impact                                                   |
| ---------------------------------------- | ---------------------------------------------------------------------- |
| Calling `socket.end()` after success     | Would close the upgraded connection.                                   |
| Calling `socket.destroy()` after success | Would terminate the connection immediately.                            |
| Waiting for `drain` here                 | Would change synchronous behavior.                                     |
| Checking `socket.write()` return         | Could support backpressure diagnostics, but current source ignores it. |

> Warning
> The success path writes the response and returns immediately. Runtime socket lifecycle is owned by the caller and `WebSocketConnection`.

---

## **14. Block 10 — Return Negotiated Extensions**

### **Source**

```js
return negotiatedExtensions;
```

### **Purpose**

This tells the caller what, if any, extension was negotiated during the handshake.

### **Return values**

| Value                  | Meaning                                |
| ---------------------- | -------------------------------------- |
| `''`                   | Success without negotiated extensions. |
| `'permessage-deflate'` | Success with compression accepted.     |

Failure paths return earlier with:

```js
return null;
```

### **Maintainer notes**

This is one of the highest-impact lines in the module.

| Change                             | Impact                                                                 |
| ---------------------------------- | ---------------------------------------------------------------------- |
| Returning `false` for no extension | Breaks connection constructor expectations if passed through.          |
| Returning `null` for no extension  | Makes success indistinguishable from failure.                          |
| Returning an array                 | Breaks callers expecting a string.                                     |
| Returning an object                | Breaks `extensions.includes(...)` in `WebSocketConnection`.            |
| Returning header text              | May still be string-like, but changes compression detection semantics. |

> ✅ Confirmed
> Adjacent connection code expects a string-like extension value and checks whether it includes `permessage-deflate`.

---

## **15. Internal Helper — `abortHandshake()`**

### **Source**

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

### **Purpose**

This helper writes a pre-upgrade HTTP failure response and terminates the socket.

### **Response construction**

```txt
HTTP/1.1 <code> <message>
Connection: close
<extra headers>

```

### **Call sites**

| Call site                 |                 Status | Extra headers               |
| ------------------------- | ---------------------: | --------------------------- |
| Invalid method/header/key |      `400 Bad Request` | None                        |
| Wrong version             | `426 Upgrade Required` | `Sec-WebSocket-Version: 13` |
| Rejected origin           |        `403 Forbidden` | None                        |

### **Maintainer notes**

| Change                          | Impact                                            |
| ------------------------------- | ------------------------------------------------- |
| Removing `Connection: close`    | Changes failure response semantics.               |
| Removing `socket.destroy()`     | Failed sockets may remain open longer.            |
| Removing `socket.end(response)` | Clients may not receive HTTP failure diagnostics. |
| Exporting the helper            | Expands public API surface.                       |
| Adding response body            | Changes current headers-only failure responses.   |

> Warning
> `abortHandshake()` is internal. Do not present it as a stable public function.

---

## **16. Internal Helper — `generateAcceptKey()`**

### **Source**

```js
function generateAcceptKey(clientKey) {
  return createHash('sha1')
    .update(clientKey + WS_MAGIC_STRING)
    .digest('base64');
}
```

### **Purpose**

This helper isolates the WebSocket accept-key computation.

### **Input and output**

| Item              | Meaning                                    |
| ----------------- | ------------------------------------------ |
| `clientKey`       | Value from `headers['sec-websocket-key']`. |
| `WS_MAGIC_STRING` | Fixed WebSocket handshake salt.            |
| Return value      | Base64-encoded SHA-1 digest string.        |

### **Maintainer notes**

The helper is deterministic and has no side effects. It does not validate the key before hashing.

> ✅ Confirmed
> Key validation in this module is a truthiness check before the helper is called.

---

## **17. Source-to-Behavior Mapping Table**

| Source block           | Observable behavior                                             | Return                               |
| ---------------------- | --------------------------------------------------------------- | ------------------------------------ |
| Socket sanity check    | Destroys unusable socket without HTTP response.                 | `null`                               |
| Basic validation block | Writes `400 Bad Request`.                                       | `null`                               |
| Version block          | Writes `426 Upgrade Required` with `Sec-WebSocket-Version: 13`. | `null`                               |
| Origin block           | Writes `403 Forbidden`.                                         | `null`                               |
| Accept-key helper      | Generates `Sec-WebSocket-Accept`.                               | Internal string                      |
| Base response headers  | Writes `101 Switching Protocols`.                               | `''` or extension string             |
| Compression block      | Optionally adds `Sec-WebSocket-Extensions`.                     | `'permessage-deflate'` when accepted |
| Final return           | Reports extension state to caller.                              | `''` or `'permessage-deflate'`       |

---

## **18. Source-to-Integration Mapping Table**

| `handshake.js` output  | Caller action                                                        | Integration consequence                         |
| ---------------------- | -------------------------------------------------------------------- | ----------------------------------------------- |
| `null`                 | Stop immediately.                                                    | Socket is already terminal.                     |
| `''`                   | Construct `WebSocketConnection(socket, head, '')`.                   | Connection runs without negotiated compression. |
| `'permessage-deflate'` | Construct `WebSocketConnection(socket, head, 'permessage-deflate')`. | Connection treats compression as negotiated.    |

### **Correct integration**

```js
const extensions = handleUpgrade(req, socket, head, options);

if (extensions === null) {
  return;
}

const ws = new WebSocketConnection(socket, head, extensions);
```

### **Incorrect integration**

```js
const extensions = handleUpgrade(req, socket, head, options);

if (!extensions) {
  return; // rejects valid no-extension success
}
```

---

## **19. Maintainer Risk Register**

| Risk                                     | Source area           | Symptom                                          |
| ---------------------------------------- | --------------------- | ------------------------------------------------ |
| Confusing `''` with failure              | Final return contract | No-compression clients cannot connect.           |
| Changing failure return to `false`       | Failure paths         | Strict `null` callers break.                     |
| Changing extension return to object      | Compression block     | `WebSocketConnection` `.includes()` fails.       |
| Adding `socket.end()` on success         | Socket write block    | Client receives `101` then disconnects.          |
| Removing `socket.destroy()` on failure   | `abortHandshake()`    | Bad clients may linger.                          |
| Adding undocumented header options       | Response assembly     | Documentation and behavior drift.                |
| Adding subprotocol behavior silently     | Response assembly     | Clients may observe new negotiated protocol.     |
| Parsing compression parameters partially | Compression block     | Clients may infer unsupported RFC 7692 behavior. |
| Consuming `head` here                    | Function body         | Connection layer may miss early frame bytes.     |
| Exporting internal helpers               | Module exports        | Public API surface expands.                      |

---

## **20. Safe Refactor Boundaries**

Refactors are safest when they preserve observable behavior.

### **Low-risk refactors**

| Refactor                              | Safe if                                          |
| ------------------------------------- | ------------------------------------------------ |
| Extract validation predicates         | Status codes and return values remain unchanged. |
| Rename local variables                | Public API and behavior remain unchanged.        |
| Reformat response header construction | Exact response semantics remain unchanged.       |
| Add comments                          | No runtime behavior changes.                     |
| Add tests                             | No source behavior changes.                      |

### **Medium-risk refactors**

| Refactor                               | Risk to evaluate                                   |
| -------------------------------------- | -------------------------------------------------- |
| Normalize header values                | May accept inputs previously rejected or thrown.   |
| Validate key format                    | May reject clients previously accepted.            |
| Delay socket destruction after failure | May change observable client response timing.      |
| Add diagnostic callbacks               | Could expose sensitive metadata if not controlled. |
| Change origin option type support      | Could alter existing `allowedOrigins` behavior.    |

### **High-risk refactors**

| Refactor                                    | Why high risk                              |
| ------------------------------------------- | ------------------------------------------ |
| Change return values                        | Breaks callers and connection integration. |
| Add subprotocol negotiation                 | Expands protocol behavior.                 |
| Add full compression parameter negotiation  | Changes extension semantics.               |
| Move connection construction into handshake | Changes module responsibility.             |
| Process `head` in handshake                 | Changes frame byte ownership.              |

---

## **21. Annotated Minimal Source Skeleton**

The following skeleton preserves the module’s current responsibilities without presenting internal helpers as public API.

```js
export function handleUpgrade(req, socket, head, options = {}) {
  // 1. Reject unusable sockets immediately.
  if (!socket.readable || !socket.writable) {
    socket.destroy();
    return null;
  }

  // 2. Read Node-style lowercase headers.
  const headers = req.headers;
  const upgrade = headers.upgrade;
  const connection = headers.connection;
  const key = headers['sec-websocket-key'];
  const version = headers['sec-websocket-version'];
  const origin = headers.origin;

  // 3. Reject invalid upgrade requests.
  if (
    req.method !== 'GET' ||
    !upgrade || upgrade.toLowerCase() !== 'websocket' ||
    !connection || !connection.toLowerCase().includes('upgrade') ||
    !key
  ) {
    abortHandshake(socket, 400, 'Bad Request');
    return null;
  }

  // 4. Enforce version 13.
  if (version !== WS_VERSION) {
    abortHandshake(socket, 426, 'Upgrade Required', {
      'Sec-WebSocket-Version': WS_VERSION
    });
    return null;
  }

  // 5. Optionally enforce exact origin allowlist.
  if (options.allowedOrigins) {
    if (!origin || !options.allowedOrigins.includes(origin)) {
      abortHandshake(socket, 403, 'Forbidden');
      return null;
    }
  }

  // 6. Compute accept key and build 101 response.
  const acceptKey = generateAcceptKey(key);
  const responseHeaders = [
    'HTTP/1.1 101 Switching Protocols',
    'Upgrade: websocket',
    'Connection: Upgrade',
    `Sec-WebSocket-Accept: ${acceptKey}`
  ];

  // 7. Optionally accept permessage-deflate.
  let negotiatedExtensions = '';
  if (options.compress && headers['sec-websocket-extensions']) {
    if (headers['sec-websocket-extensions'].includes('permessage-deflate')) {
      negotiatedExtensions = 'permessage-deflate';
      responseHeaders.push(`Sec-WebSocket-Extensions: ${negotiatedExtensions}`);
    }
  }

  // 8. Write success response and return extension string.
  responseHeaders.push('\r\n');
  socket.write(responseHeaders.join('\r\n'));

  return negotiatedExtensions;
}
```

---

## **22. What Reviewers Should Look For in Pull Requests**

| Review question                                                      | Expected answer                                        |
| -------------------------------------------------------------------- | ------------------------------------------------------ |
| Does the PR preserve `null` failure returns?                         | Yes, unless explicitly breaking.                       |
| Does success without compression still return `''`?                  | Yes.                                                   |
| Does compression success still return `'permessage-deflate'`?        | Yes.                                                   |
| Does the success path keep the socket open?                          | Yes.                                                   |
| Do failure paths remain terminal?                                    | Yes.                                                   |
| Does the module still avoid processing `head`?                       | Yes.                                                   |
| Are new options documented and implemented?                          | Both, or neither.                                      |
| Are internals still internal?                                        | Yes, unless export is intentional.                     |
| Does any new behavior require router/connection docs?                | Update adjacent docs only for real integration points. |
| Are tests updated for `400`, `426`, `403`, `101`, and socket sanity? | Yes.                                                   |

---

## **23. Final Maintainer Checklist**

Before editing or documenting `handshake.js`, verify:

| Check                                                         | Required result |
| ------------------------------------------------------------- | --------------- |
| Public export remains `handleUpgrade`.                        | ✅               |
| Module remains server-side Node code.                         | ✅               |
| `WS_VERSION` behavior is understood.                          | ✅               |
| `WS_MAGIC_STRING` behavior is understood.                     | ✅               |
| `allowedOrigins` exact-match behavior is understood.          | ✅               |
| `compress` truthiness behavior is understood.                 | ✅               |
| `head` is not consumed here.                                  | ✅               |
| `WebSocketConnection` receives the returned extension string. | ✅               |
| No unsupported APIs are documented.                           | ✅               |
| Internal helpers are not promoted accidentally.               | ✅               |

---

## **24. Chapter 14 Summary**

`handshake.js` is easiest to maintain when treated as a linear, synchronous protocol gate: validate socket state, validate required upgrade fields, enforce version `13`, optionally enforce exact origin allowlisting, compute `Sec-WebSocket-Accept`, optionally accept `permessage-deflate`, write the `101` response, and return a string extension result. Its most important invariants are small but strict: failed handshakes return `null`, no-extension successes return `''`, compression successes return `'permessage-deflate'`, failed sockets are terminal, successful sockets remain open, and `head` remains owned by the connection layer.

Reply: “Begin Chapter 15” to continue.
