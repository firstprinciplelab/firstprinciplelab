# **RawNode WebSocket — src/ws/core/handshake.js Documentation**

## **CHAPTER 2 — Public API Reference**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Chapter Scope**

This chapter documents the public API of `src/ws/core/handshake.js`: the exported `handleUpgrade()` function. It also documents the important internal helpers that shape runtime behavior, without presenting those helpers as stable public API.

`handleUpgrade()` is a synchronous server-side HTTP Upgrade handler. It validates a Node HTTP upgrade request, writes either a WebSocket `101 Switching Protocols` response or a failure response, and returns the negotiated extension string or `null`. The implementation imports `createHash` from `node:crypto` and uses `WS_MAGIC_STRING` plus strict `WS_VERSION` from `./constants.js`.  

---

## **2. Export Table**

| Export          | Type     | Purpose                                                                                                                                                                                | Stable?                   |
| --------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| `handleUpgrade` | Function | Validates a WebSocket HTTP Upgrade request, writes the HTTP response to the socket, optionally negotiates `permessage-deflate`, and returns the negotiated extension string or `null`. | ✅ Confirmed public export |

---

## **3. Public API: `handleUpgrade()`**

### **Signature**

```js
handleUpgrade(req, socket, head, options = {}) → string | null
```

### **Source location**

```txt
src/ws/core/handshake.js
```

### **Import**

```js
import { handleUpgrade } from './src/ws/core/handshake.js';
```

### **Confirmed implementation**

```js
export function handleUpgrade(req, socket, head, options = {}) {
  // ...
}
```

The function is exported directly from `handshake.js`. It is also used by adjacent modules such as the router skin and realtime engine before they construct `WebSocketConnection` instances.   

---

## **4. Parameter Reference**

| Parameter | Type                                     |        Required? | Default | Purpose                                                                                           | Notes                                                                                     |
| --------- | ---------------------------------------- | ---------------: | ------: | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `req`     | Node HTTP `IncomingMessage`-style object |              Yes |     N/A | Supplies `method`, `headers`, `url`, and request metadata from the HTTP upgrade event.            | This module reads `req.method` and `req.headers`.                                         |
| `socket`  | Node `net.Socket`-style object           |              Yes |     N/A | Receives the HTTP success or failure response and becomes the WebSocket TCP transport on success. | Must expose `readable`, `writable`, `write()`, `end()`, and `destroy()`.                  |
| `head`    | `Buffer`                                 | Yes by signature |     N/A | Accepted for compatibility with Node’s `upgrade` event shape.                                     | This module does **not** read or mutate `head`; callers pass it to `WebSocketConnection`. |
| `options` | Object                                   |               No |    `{}` | Controls origin allowlisting and compression negotiation.                                         | Only `allowedOrigins` and `compress` are read by this module.                             |

> Note
> `head` is part of the public signature, but `handleUpgrade()` itself does not consume it. The adjacent connection layer processes leftover bytes when a `WebSocketConnection` is constructed.  

---

## **5. Options Reference**

| Option           | Type                                      | Default | Meaning                                                               | Notes                                                                                                         |
| ---------------- | ----------------------------------------- | ------: | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `allowedOrigins` | Any truthy value with `.includes(origin)` | Not set | Enables origin allowlist validation.                                  | If truthy, missing `Origin` or an origin not included in the list is rejected with `403 Forbidden`.           |
| `compress`       | Any truthy/falsy value                    |   Falsy | Enables accepting `permessage-deflate` when the client advertises it. | The module accepts the extension by substring match only; it does not negotiate detailed RFC 7692 parameters. |
| Other properties | Any                                       |     N/A | Ignored by this module.                                               | Adjacent modules may forward additional options, but `handshake.js` does not read them.                       |

### **`allowedOrigins` behavior**

```js
if (options.allowedOrigins) {
  if (!origin || !options.allowedOrigins.includes(origin)) {
    abortHandshake(socket, 403, 'Forbidden');
    return null;
  }
}
```

Confirmed behavior:

| Input state                                                        | Result                             |
| ------------------------------------------------------------------ | ---------------------------------- |
| `options.allowedOrigins` is falsy                                  | No origin validation is performed. |
| `options.allowedOrigins` is truthy and `headers.origin` is missing | Rejects with `403 Forbidden`.      |
| `options.allowedOrigins` is truthy and does not include `origin`   | Rejects with `403 Forbidden`.      |
| `options.allowedOrigins` includes `origin`                         | Continues the handshake.           |

> Warning
> The code assumes `options.allowedOrigins.includes` exists when `allowedOrigins` is truthy. It does not validate that `allowedOrigins` is an array.

### **`compress` behavior**

```js
if (options.compress && headers['sec-websocket-extensions']) {
  if (headers['sec-websocket-extensions'].includes('permessage-deflate')) {
    negotiatedExtensions = 'permessage-deflate';
    responseHeaders.push(`Sec-WebSocket-Extensions: ${negotiatedExtensions}`);
  }
}
```

Confirmed behavior:

| `options.compress` | Client extension header               | Result                                                                                            |
| -----------------: | ------------------------------------- | ------------------------------------------------------------------------------------------------- |
|              Falsy | Any value                             | No extension response; returns `''` on success.                                                   |
|             Truthy | Missing                               | No extension response; returns `''` on success.                                                   |
|             Truthy | Does not include `permessage-deflate` | No extension response; returns `''` on success.                                                   |
|             Truthy | Includes `permessage-deflate`         | Response includes `Sec-WebSocket-Extensions: permessage-deflate`; returns `'permessage-deflate'`. |

---

## **6. Return Value Reference**

| Return value           | Meaning                                          | Socket state                                                             |
| ---------------------- | ------------------------------------------------ | ------------------------------------------------------------------------ |
| `null`                 | Upgrade failed or socket failed sanity check.    | Socket is destroyed, or ended then destroyed, depending on failure path. |
| `''`                   | Upgrade succeeded with no negotiated extensions. | Socket remains open and upgraded.                                        |
| `'permessage-deflate'` | Upgrade succeeded and compression was accepted.  | Socket remains open and upgraded.                                        |

> Note
> A successful upgrade with no extensions returns an **empty string**, not `null`. Callers should test specifically for `null` to detect failure.

### **Correct failure check**

```js
const extensions = handleUpgrade(req, socket, head, options);

if (extensions === null) {
  return;
}

// extensions is '' or 'permessage-deflate'
```

### **Incorrect failure check**

```js
const extensions = handleUpgrade(req, socket, head, options);

if (!extensions) {
  // Wrong: this treats successful no-extension upgrades as failure.
  return;
}
```

---

## **7. Request Headers Read by the Function**

`handleUpgrade()` reads these values from `req.headers`:

| Header key                 |     Required? | How it is used                                             |
| -------------------------- | ------------: | ---------------------------------------------------------- |
| `upgrade`                  |           Yes | Must exist and equal `'websocket'` after `.toLowerCase()`. |
| `connection`               |           Yes | Must exist and include `'upgrade'` after `.toLowerCase()`. |
| `sec-websocket-key`        |           Yes | Must be truthy; used to compute `Sec-WebSocket-Accept`.    |
| `sec-websocket-version`    |           Yes | Must equal `WS_VERSION`; `WS_VERSION` is `'13'`.           |
| `origin`                   | Conditionally | Required only when `options.allowedOrigins` is truthy.     |
| `sec-websocket-extensions` | Conditionally | Read only when `options.compress` is truthy.               |

The strict version comparison uses `WS_VERSION`, which is exported as the string `'13'` in `constants.js`. 

---

## **8. Validation Rules**

### **Socket sanity validation**

Before reading headers, the function checks:

```js
if (!socket.readable || !socket.writable) {
  socket.destroy();
  return null;
}
```

| Condition                  | Result                                       |
| -------------------------- | -------------------------------------------- |
| `socket.readable` is falsy | Calls `socket.destroy()` and returns `null`. |
| `socket.writable` is falsy | Calls `socket.destroy()` and returns `null`. |
| Both are truthy            | Continues validation.                        |

No HTTP response is written on this path.

---

### **HTTP/WebSocket header validation**

The request is rejected with `400 Bad Request` unless all of these are true:

```js
req.method === 'GET'
upgrade exists
upgrade.toLowerCase() === 'websocket'
connection exists
connection.toLowerCase().includes('upgrade')
key exists
```

| Rule                                                       | Failure response           |
| ---------------------------------------------------------- | -------------------------- |
| Method is not `GET`                                        | `HTTP/1.1 400 Bad Request` |
| Missing `Upgrade` header                                   | `HTTP/1.1 400 Bad Request` |
| `Upgrade` is not `websocket` case-insensitively            | `HTTP/1.1 400 Bad Request` |
| Missing `Connection` header                                | `HTTP/1.1 400 Bad Request` |
| `Connection` does not include `upgrade` case-insensitively | `HTTP/1.1 400 Bad Request` |
| Missing `Sec-WebSocket-Key`                                | `HTTP/1.1 400 Bad Request` |

---

### **Version validation**

The function rejects any version that does not exactly equal `WS_VERSION`:

```js
if (version !== WS_VERSION) {
  abortHandshake(socket, 426, 'Upgrade Required', {
    'Sec-WebSocket-Version': WS_VERSION
  });
  return null;
}
```

Since `WS_VERSION` is `'13'`, the module accepts only WebSocket version `13`. 

| Rule                                  | Failure response                | Extra header                |
| ------------------------------------- | ------------------------------- | --------------------------- |
| `Sec-WebSocket-Version` is not `'13'` | `HTTP/1.1 426 Upgrade Required` | `Sec-WebSocket-Version: 13` |

---

### **Origin validation**

Origin validation runs only when `options.allowedOrigins` is truthy:

```js
if (options.allowedOrigins) {
  if (!origin || !options.allowedOrigins.includes(origin)) {
    abortHandshake(socket, 403, 'Forbidden');
    return null;
  }
}
```

| Rule                                                    | Failure response         |
| ------------------------------------------------------- | ------------------------ |
| `allowedOrigins` configured and request has no `Origin` | `HTTP/1.1 403 Forbidden` |
| `allowedOrigins` configured and origin is not included  | `HTTP/1.1 403 Forbidden` |

---

## **9. Success Response**

On success, the function writes the response headers directly to the socket:

```txt
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: <computed accept key>
```

When compression is accepted, it also writes:

```txt
Sec-WebSocket-Extensions: permessage-deflate
```

The implementation builds an array of response header lines, pushes `'\r\n'`, then writes `responseHeaders.join('\r\n')` to the socket. 

### **Success response without compression**

```txt
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: <computed accept key>

```

Return value:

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

Return value:

```js
'permessage-deflate'
```

---

## **10. Failure Response Reference**

Failures use the internal `abortHandshake()` helper except for the unreadable/unwritable socket sanity path.

### **Internal helper behavior**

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

### **Failure matrix**

| Failure category                    | Status line                     | Extra headers               | Socket operations                               | Return |
| ----------------------------------- | ------------------------------- | --------------------------- | ----------------------------------------------- | ------ |
| Socket not readable or not writable | No HTTP response                | None                        | `socket.destroy()`                              | `null` |
| Invalid method/header/key           | `HTTP/1.1 400 Bad Request`      | None                        | `socket.end(response)`, then `socket.destroy()` | `null` |
| Wrong WebSocket version             | `HTTP/1.1 426 Upgrade Required` | `Sec-WebSocket-Version: 13` | `socket.end(response)`, then `socket.destroy()` | `null` |
| Origin rejected                     | `HTTP/1.1 403 Forbidden`        | None                        | `socket.end(response)`, then `socket.destroy()` | `null` |

> Warning
> After any `null` return, the caller should treat the socket as unusable.

---

## **11. Accept-Key Generation**

### **Internal helper**

```js
function generateAcceptKey(clientKey) {
  return createHash('sha1')
    .update(clientKey + WS_MAGIC_STRING)
    .digest('base64');
}
```

The function concatenates the client-provided `Sec-WebSocket-Key` with `WS_MAGIC_STRING`, hashes it with SHA-1, and Base64-encodes the result. `WS_MAGIC_STRING` is exported from `constants.js` as:

```txt
258EAFA5-E914-47DA-95CA-C5AB0DC85B11
```

 

### **What the code validates**

| Aspect                           | Validated? | Notes                                       |
| -------------------------------- | ---------: | ------------------------------------------- |
| `Sec-WebSocket-Key` exists       |          ✅ | The key must be truthy.                     |
| Key is Base64                    |          ❌ | No decoding or Base64 validation occurs.    |
| Key decodes to 16 bytes          |          ❌ | Not checked by this module.                 |
| Accept key uses RFC magic string |          ✅ | Uses `WS_MAGIC_STRING`.                     |
| SHA-1 + Base64 output            |          ✅ | Uses `createHash('sha1').digest('base64')`. |

---

## **12. Side Effects**

`handleUpgrade()` mutates no module-level state, but it does perform socket side effects.

| Side effect                   | When it happens                                                                 |
| ----------------------------- | ------------------------------------------------------------------------------- |
| `socket.destroy()`            | Socket sanity failure; also after failed handshakes through `abortHandshake()`. |
| `socket.end(response)`        | Failed handshakes through `abortHandshake()`.                                   |
| `socket.write(response)`      | Successful handshakes.                                                          |
| No event listeners registered | This module does not attach listeners.                                          |
| No timers created             | This module does not create intervals or timeouts.                              |
| No `head` mutation            | The `head` buffer is not read or changed.                                       |
| No connection object created  | Callers create `WebSocketConnection` after success.                             |

---

## **13. Emitted Events**

`handleUpgrade()` emits no events.

| Event | Payload | When it fires | Notes                                                         |
| ----- | ------- | ------------- | ------------------------------------------------------------- |
| N/A   | N/A     | N/A           | The module writes directly to the socket and returns a value. |

Adjacent modules may emit events after they construct a `WebSocketConnection`, but those events are outside this module.

---

## **14. Thrown Errors and Error Handling**

The function has no explicit `throw` statements and no `try/catch`.

| Error source                           | Explicitly handled? | Notes                                                      |
| -------------------------------------- | ------------------: | ---------------------------------------------------------- |
| Invalid WebSocket headers              |                   ✅ | Converted to HTTP failure responses.                       |
| Wrong WebSocket version                |                   ✅ | Converted to `426 Upgrade Required`.                       |
| Rejected origin                        |                   ✅ | Converted to `403 Forbidden`.                              |
| Socket write/end/destroy errors        |                   ❌ | Not caught in this module.                                 |
| Invalid `options.allowedOrigins` shape |                   ❌ | A truthy value without `.includes()` can throw at runtime. |
| Invalid `req`/`socket` shape           |                   ❌ | The code assumes Node-style request and socket objects.    |

> Warning
> `handleUpgrade()` is designed for Node HTTP `upgrade` event objects. Passing arbitrary objects can produce runtime errors because the module does not validate object shape beyond the socket readability/writability check.

---

## **15. Close Behavior**

`handleUpgrade()` does not send WebSocket close frames because the WebSocket connection has not been established yet. Failures are HTTP-level failures.

| State                     | Behavior                                                                                 |
| ------------------------- | ---------------------------------------------------------------------------------------- |
| Before successful upgrade | Failure writes HTTP status response and closes/destroys socket.                          |
| After successful upgrade  | The module returns to caller; WebSocket close behavior belongs to `WebSocketConnection`. |
| Socket sanity failure     | Destroys socket without writing an HTTP response.                                        |

---

## **16. Integration Contract with `WebSocketConnection`**

`handleUpgrade()` returns an extension string intended to be passed into `WebSocketConnection`:

```js
const extensions = handleUpgrade(req, socket, head, options);
if (extensions === null) return;

const ws = new WebSocketConnection(socket, head, extensions);
```

`WebSocketConnection` then checks:

```js
this.isCompressed = extensions.includes('permessage-deflate');
```

That means the exact return string from `handleUpgrade()` affects whether the connection treats RSV1 compression as negotiated. 

---

## **17. Public Usage Examples**

### **17.1 Minimal upgrade handler**

```js
import { createServer } from 'node:http';
import { handleUpgrade } from './src/ws/core/handshake.js';
import { WebSocketConnection } from './src/ws/core/connection.js';

const server = createServer();

server.on('upgrade', (req, socket, head) => {
  const extensions = handleUpgrade(req, socket, head);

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

### **17.2 Origin-locked upgrade handler**

```js
const extensions = handleUpgrade(req, socket, head, {
  allowedOrigins: [
    'https://app.example.com',
    'https://admin.example.com'
  ]
});

if (extensions === null) {
  return;
}
```

### **17.3 Compression-enabled upgrade handler**

```js
const extensions = handleUpgrade(req, socket, head, {
  compress: true
});

if (extensions === null) {
  return;
}

const ws = new WebSocketConnection(socket, head, extensions);
```

### **17.4 Safe failure check**

```js
const extensions = handleUpgrade(req, socket, head, options);

if (extensions === null) {
  // Failed handshake. Socket is already closed/destroyed.
  return;
}

// Success. extensions may be ''.
```

---

## **18. Important Internal Machinery**

These helpers are important for understanding behavior, but they are not exported.

| Helper                                                     | Exported? | Purpose                                                         | Stable public API? |
| ---------------------------------------------------------- | --------: | --------------------------------------------------------------- | -----------------: |
| `generateAcceptKey(clientKey)`                             |        No | Computes the `Sec-WebSocket-Accept` response value.             |               ❌ No |
| `abortHandshake(socket, code, message, extraHeaders = {})` |        No | Writes an HTTP failure response and closes/destroys the socket. |               ❌ No |

### **Internal helper: `generateAcceptKey()`**

```js
function generateAcceptKey(clientKey) {
  return createHash('sha1')
    .update(clientKey + WS_MAGIC_STRING)
    .digest('base64');
}
```

### **Internal helper: `abortHandshake()`**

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

> Warning
> Do not import or depend on these helpers unless the module later exports them. They are internal implementation details.

---

## **19. Not Part of This Module’s Stable API**

| Item                             | Reason                                                         |
| -------------------------------- | -------------------------------------------------------------- |
| `generateAcceptKey()`            | Internal helper, not exported.                                 |
| `abortHandshake()`               | Internal helper, not exported.                                 |
| `head` handling                  | Accepted by signature but not processed here.                  |
| Subprotocol negotiation          | No `Sec-WebSocket-Protocol` handling exists.                   |
| Authentication                   | No auth checks exist in `handshake.js`.                        |
| TLS behavior                     | Not handled by this module.                                    |
| Full RFC 7692 option negotiation | Only `permessage-deflate` substring acceptance is implemented. |
| WebSocket close frames           | Not used during HTTP handshake failure.                        |

---

## **20. API Guarantees Confirmed by Source**

| Guarantee                                              |           Confirmed? |
| ------------------------------------------------------ | -------------------: |
| Returns `null` on failed handshake                     |                    ✅ |
| Returns `''` on successful no-extension handshake      |                    ✅ |
| Returns `'permessage-deflate'` when accepted           |                    ✅ |
| Writes `101 Switching Protocols` on success            |                    ✅ |
| Writes `400 Bad Request` for invalid method/header/key |                    ✅ |
| Writes `426 Upgrade Required` for wrong version        |                    ✅ |
| Writes `403 Forbidden` for rejected origin             |                    ✅ |
| Uses strict WebSocket version `'13'`                   |                    ✅ |
| Uses SHA-1 + Base64 accept-key generation              |                    ✅ |
| Destroys socket on failed handshake                    |                    ✅ |
| Processes `head` bytes                                 | ❌ Not in this module |
| Registers socket event listeners                       | ❌ Not in this module |
| Creates `WebSocketConnection`                          | ❌ Not in this module |

---

## **21. Code/Comment Mismatch Notes**

| Area                    | Comment or implication                      | Executable behavior                                                                                   | Documentation conclusion                                     |
| ----------------------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| “Security Audits”       | Suggests security-focused upgrade handling. | Implements strict version check, basic header checks, optional origin allowlist, and socket teardown. | Document exact protections only.                             |
| “RFC 6455 Check”        | May imply broad RFC validation.             | Does not validate Base64 key shape, decoded key length, subprotocols, or all extension rules.         | Treat as basic upgrade validation, not full RFC conformance. |
| “Extension Negotiation” | Mentions accepting default settings.        | Accepts `permessage-deflate` by substring and adds it to the response.                                | Do not claim parameter negotiation.                          |
| `head` parameter        | Present in signature.                       | Unused inside `handleUpgrade()`.                                                                      | Caller compatibility only; connection layer consumes it.     |

---

## **22. Chapter 2 Summary**

`handleUpgrade()` is the only public API exported by `src/ws/core/handshake.js`. It is synchronous, socket-mutating, and intentionally narrow. It validates a Node HTTP upgrade request, enforces strict WebSocket version `13`, optionally checks an origin allowlist, computes `Sec-WebSocket-Accept`, optionally accepts `permessage-deflate`, writes the HTTP response, and returns either `null`, `''`, or `'permessage-deflate'`. It does not authenticate users, negotiate subprotocols, process frames, create connections, or consume `head`.

Reply: “Begin Chapter 3” to continue.
