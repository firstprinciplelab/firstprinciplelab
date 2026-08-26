# **RawNode WebSocket — src/ws/core/handshake.js Documentation**

## **CHAPTER 4 — Successful Upgrade Response**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Chapter Scope**

This chapter documents the successful HTTP Upgrade path in `src/ws/core/handshake.js`: how `handleUpgrade()` computes `Sec-WebSocket-Accept`, constructs the `101 Switching Protocols` response, writes it to the socket, and returns the negotiated extension string. The function reaches this path only after socket, method/header/key, version, and optional origin checks have passed. 

---

## **2. Success Preconditions**

A request reaches the success response block only when all validation stages pass.

| Requirement                        | Confirmed condition                                                        |
| ---------------------------------- | -------------------------------------------------------------------------- |
| Socket is usable                   | `socket.readable` and `socket.writable` are both truthy.                   |
| Method is valid                    | `req.method === 'GET'`.                                                    |
| Upgrade header is valid            | `headers.upgrade.toLowerCase() === 'websocket'`.                           |
| Connection header is valid         | `headers.connection.toLowerCase().includes('upgrade')`.                    |
| Client key exists                  | `headers['sec-websocket-key']` is truthy.                                  |
| WebSocket version is accepted      | `headers['sec-websocket-version'] === WS_VERSION`.                         |
| Origin is accepted when configured | `options.allowedOrigins.includes(origin)` when `allowedOrigins` is truthy. |

`WS_VERSION` is exported as the strict string `'13'`, so successful upgrades require WebSocket version `13`. 

---

## **3. Successful Upgrade Mental Model**

```txt
Validation passed
        |
        v
Read Sec-WebSocket-Key
        |
        v
Generate Sec-WebSocket-Accept
        |
        v
Build HTTP/1.1 101 response headers
        |
        v
Maybe append Sec-WebSocket-Extensions
        |
        v
Write response to socket
        |
        v
Return negotiated extension string
```

The success path does **not** create a `WebSocketConnection`. It writes the HTTP upgrade response and returns a string. Callers such as `ExpressSkin` and `RealtimeIO` use that returned string when they construct `new WebSocketConnection(socket, head, extensions)`.  

---

## **4. `Sec-WebSocket-Accept` Generation**

### **Internal helper**

```js
function generateAcceptKey(clientKey) {
  return createHash('sha1')
    .update(clientKey + WS_MAGIC_STRING)
    .digest('base64');
}
```

The helper is not exported. It is called only inside `handleUpgrade()` after all validation checks pass. 

### **Inputs**

| Input             | Source                         | Meaning                                    |
| ----------------- | ------------------------------ | ------------------------------------------ |
| `clientKey`       | `headers['sec-websocket-key']` | Client-provided handshake key.             |
| `WS_MAGIC_STRING` | `./constants.js`               | RFC 6455 WebSocket handshake magic string. |

`WS_MAGIC_STRING` is exported as:

```txt
258EAFA5-E914-47DA-95CA-C5AB0DC85B11
```



### **Computation**

```txt
Sec-WebSocket-Accept =
  Base64(
    SHA1(
      Sec-WebSocket-Key + WS_MAGIC_STRING
    )
  )
```

### **What is validated before generation**

| Check                        |                     Implemented? |
| ---------------------------- | -------------------------------: |
| `Sec-WebSocket-Key` exists   |                      ✅ Confirmed |
| Key Base64 syntax is valid   | ❌ Not implemented in this module |
| Key decodes to 16 bytes      | ❌ Not implemented in this module |
| Accept key uses SHA-1        |                      ✅ Confirmed |
| Accept key is Base64 encoded |                      ✅ Confirmed |

> Warning
> The success path uses the client key exactly as provided after a truthiness check. This module does not decode or length-check the key.

---

## **5. Base Success Response Headers**

After computing the accept key, the function initializes this response header array:

```js
const responseHeaders = [
  'HTTP/1.1 101 Switching Protocols',
  'Upgrade: websocket',
  'Connection: Upgrade',
  `Sec-WebSocket-Accept: ${acceptKey}`
];
```



### **Base response shape**

```txt
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: <computed accept key>

```

### **Header reference**

| Header line                                    | Always included on success? | Source                                            |
| ---------------------------------------------- | --------------------------: | ------------------------------------------------- |
| `HTTP/1.1 101 Switching Protocols`             |                       ✅ Yes | Literal string in `handleUpgrade()`.              |
| `Upgrade: websocket`                           |                       ✅ Yes | Literal string in `handleUpgrade()`.              |
| `Connection: Upgrade`                          |                       ✅ Yes | Literal string in `handleUpgrade()`.              |
| `Sec-WebSocket-Accept: <acceptKey>`            |                       ✅ Yes | Computed using `generateAcceptKey()`.             |
| `Sec-WebSocket-Extensions: permessage-deflate` |                 Conditional | Added only when compression negotiation succeeds. |

---

## **6. Response Termination**

The function ends the response header block by appending `'\r\n'` and then joining the array with `'\r\n'`:

```js
responseHeaders.push('\r\n');
socket.write(responseHeaders.join('\r\n'));
```



### **Resulting structure**

The response is written as one string. The final blank line separates HTTP headers from the upgraded WebSocket stream.

```txt
HTTP/1.1 101 Switching Protocols\r\n
Upgrade: websocket\r\n
Connection: Upgrade\r\n
Sec-WebSocket-Accept: <computed>\r\n
\r\n
```

> Note
> No HTTP response body is written on success. After this point, the socket is expected to be treated as a WebSocket transport by the caller.

---

## **7. Socket Write Behavior on Success**

On successful upgrade, this module performs exactly one socket write:

```js
socket.write(responseHeaders.join('\r\n'));
```

It does not call:

```js
socket.end()
socket.destroy()
```

on the success path. 

### **Success path socket lifecycle**

| Operation                   | Performed? | Notes                                                                          |
| --------------------------- | ---------: | ------------------------------------------------------------------------------ |
| `socket.write(...)`         |      ✅ Yes | Writes the `101 Switching Protocols` response.                                 |
| `socket.end(...)`           |       ❌ No | The connection must remain open.                                               |
| `socket.destroy()`          |       ❌ No | Only failure paths destroy the socket.                                         |
| Event listener registration |       ❌ No | Connection listeners are registered by `WebSocketConnection`, not this module. |
| Processing `head`           |       ❌ No | `head` is accepted but not consumed here.                                      |

---

## **8. Return Value on Success**

The success return value is the negotiated extension string.

| Return value           | Meaning                                                         |
| ---------------------- | --------------------------------------------------------------- |
| `''`                   | Upgrade succeeded without any negotiated extensions.            |
| `'permessage-deflate'` | Upgrade succeeded and the module accepted `permessage-deflate`. |

The function returns `null` only on failure paths. 

### **Correct caller pattern**

```js
const extensions = handleUpgrade(req, socket, head, options);

if (extensions === null) {
  return;
}

// Success: extensions is '' or 'permessage-deflate'.
const ws = new WebSocketConnection(socket, head, extensions);
```

### **Incorrect caller pattern**

```js
const extensions = handleUpgrade(req, socket, head, options);

if (!extensions) {
  // Incorrect: '' means successful upgrade with no extensions.
  return;
}
```

> Warning
> Treat only `null` as handshake failure. An empty string is a valid success result.

---

## **9. Success Without Compression**

When no compression is negotiated, `negotiatedExtensions` remains the empty string:

```js
let negotiatedExtensions = '';
```

The response includes no `Sec-WebSocket-Extensions` header. 

### **Response**

```txt
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: <computed accept key>

```

### **Return**

```js
''
```

### **Caller impact**

When passed to `WebSocketConnection`, the empty string means:

```js
extensions.includes('permessage-deflate') === false
```

Therefore, the connection does not treat compression as negotiated. 

---

## **10. Success With `permessage-deflate`**

Compression is accepted only when both conditions are true:

```js
options.compress
headers['sec-websocket-extensions']
```

and the extension header includes the substring:

```txt
permessage-deflate
```

When accepted, the module sets:

```js
negotiatedExtensions = 'permessage-deflate';
responseHeaders.push(`Sec-WebSocket-Extensions: ${negotiatedExtensions}`);
```



### **Response**

```txt
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: <computed accept key>
Sec-WebSocket-Extensions: permessage-deflate

```

### **Return**

```js
'permessage-deflate'
```

### **Caller impact**

`WebSocketConnection` derives compression state from:

```js
this.isCompressed = extensions.includes('permessage-deflate');
```



> Note
> Detailed compression behavior is not implemented in `handshake.js`. Compression and decompression are handled later by `WebSocketConnection` and `compressor.js`.  

---

## **11. What the Success Response Does Not Include**

The success response is intentionally narrow.

| Header / Feature                     |   Included? | Notes                                                             |
| ------------------------------------ | ----------: | ----------------------------------------------------------------- |
| `Sec-WebSocket-Accept`               |       ✅ Yes | Always included on success.                                       |
| `Sec-WebSocket-Extensions`           | Conditional | Only `permessage-deflate` is conditionally included.              |
| `Sec-WebSocket-Protocol`             |        ❌ No | No subprotocol negotiation exists in this module.                 |
| Cookies                              |        ❌ No | This module does not set cookies.                                 |
| Authentication result headers        |        ❌ No | Authentication is not implemented here.                           |
| Custom response headers from options |        ❌ No | `options` does not support custom success headers in this module. |
| HTTP body                            |        ❌ No | The response is headers-only.                                     |
| TLS metadata                         |        ❌ No | TLS is outside this module.                                       |

> Warning
> Do not document or depend on subprotocol negotiation from this module. The source does not read or write `Sec-WebSocket-Protocol`.

---

## **12. Interaction With `head`**

The `handleUpgrade()` signature accepts `head`:

```js
handleUpgrade(req, socket, head, options = {})
```

However, the function does not read or mutate `head`. 

### **Where `head` is consumed**

`WebSocketConnection` accepts the same `head` buffer and processes it if it contains leftover bytes:

```js
if (head && head.length > 0) {
  this.receiver.process(head);
}
```



### **Integration pattern**

```js
const extensions = handleUpgrade(req, socket, head, options);
if (extensions === null) return;

const ws = new WebSocketConnection(socket, head, extensions);
```

> Note
> The handshake module completes HTTP response writing. The connection module owns any leftover bytes and WebSocket frame parsing after upgrade.

---

## **13. Integration With Router Skin**

`ExpressSkin` calls `handleUpgrade()` after route matching and middleware execution:

```js
const extensions = handleUpgrade(req, socket, head, this.options);
if (extensions === null) return;

const ws = new WebSocketConnection(socket, head, extensions, {
  heartbeatIntervalMs: this.options.heartbeatIntervalMs,
  outgoingHighWaterMark: this.options.outgoingHighWaterMark
});
```



### **Router integration behavior**

| Step                                    | Owner                                    |
| --------------------------------------- | ---------------------------------------- |
| Route path matching                     | `ExpressSkin`                            |
| Middleware execution                    | `ExpressSkin`                            |
| Handshake validation and `101` response | `handleUpgrade()`                        |
| WebSocket connection creation           | `ExpressSkin`                            |
| Message/event lifecycle                 | `WebSocketConnection` and caller handler |

---

## **14. Integration With Realtime Engine**

`RealtimeIO.attach(server)` also calls `handleUpgrade()` after optional path filtering:

```js
const extensions = handleUpgrade(req, socket, head, this.options);
if (extensions === null) return;

const ws = new WebSocketConnection(socket, head, extensions);
this.plug(ws, req);
```



### **Realtime integration behavior**

| Step                            | Owner                 |
| ------------------------------- | --------------------- |
| HTTP server `upgrade` listener  | `RealtimeIO.attach()` |
| Optional path filtering         | `RealtimeIO.attach()` |
| Handshake response              | `handleUpgrade()`     |
| Core connection creation        | `RealtimeIO.attach()` |
| Namespace/event socket wrapping | `RealtimeIO.plug()`   |

---

## **15. Successful Upgrade Flow Diagram**

```txt
HTTP server upgrade event
        |
        v
handleUpgrade(req, socket, head, options)
        |
        v
Validate socket + request headers + version + origin
        |
        v
Generate accept key
        |
        v
responseHeaders = [
  "HTTP/1.1 101 Switching Protocols",
  "Upgrade: websocket",
  "Connection: Upgrade",
  "Sec-WebSocket-Accept: ..."
]
        |
        v
options.compress && client offered permessage-deflate?
        |
        +-- yes --> append "Sec-WebSocket-Extensions: permessage-deflate"
        |
        +-- no  --> leave extension list empty
        |
        v
socket.write(responseHeaders.join("\r\n"))
        |
        v
return "" or "permessage-deflate"
        |
        v
caller constructs WebSocketConnection
```

---

## **16. Minimal Success Test Harness**

This test-style example verifies that a valid request produces a `101 Switching Protocols` response.

```js
import { handleUpgrade } from './src/ws/core/handshake.js';

function fakeSocket() {
  return {
    readable: true,
    writable: true,
    written: '',
    write(chunk) {
      this.written += chunk;
      return true;
    },
    end(chunk = '') {
      this.written += chunk;
    },
    destroy() {
      this.destroyed = true;
    }
  };
}

const req = {
  method: 'GET',
  headers: {
    upgrade: 'websocket',
    connection: 'Upgrade',
    'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==',
    'sec-websocket-version': '13'
  }
};

const socket = fakeSocket();

const extensions = handleUpgrade(req, socket, Buffer.alloc(0));

console.log(extensions); // ''
console.log(socket.written.startsWith('HTTP/1.1 101 Switching Protocols')); // true
console.log(socket.destroyed); // undefined
```

### **Expected result**

| Assertion                                               | Expected                |
| ------------------------------------------------------- | ----------------------- |
| `extensions`                                            | `''`                    |
| Response starts with `HTTP/1.1 101 Switching Protocols` | `true`                  |
| Response includes `Sec-WebSocket-Accept`                | `true`                  |
| `socket.destroyed`                                      | Not set by success path |

---

## **17. Compression Success Test Harness**

This example verifies the conditional extension response.

```js
import { handleUpgrade } from './src/ws/core/handshake.js';

const req = {
  method: 'GET',
  headers: {
    upgrade: 'websocket',
    connection: 'keep-alive, Upgrade',
    'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==',
    'sec-websocket-version': '13',
    'sec-websocket-extensions': 'permessage-deflate; client_max_window_bits'
  }
};

const socket = {
  readable: true,
  writable: true,
  written: '',
  write(chunk) {
    this.written += chunk;
    return true;
  },
  end() {},
  destroy() {}
};

const extensions = handleUpgrade(req, socket, Buffer.alloc(0), {
  compress: true
});

console.log(extensions); // 'permessage-deflate'
console.log(socket.written.includes('Sec-WebSocket-Extensions: permessage-deflate')); // true
```

> Warning
> The module accepts `permessage-deflate` by substring detection. It does not preserve or negotiate extension parameters such as `client_max_window_bits`.

---

## **18. Success Response Troubleshooting**

| Symptom                                               | Likely cause                                                                 | How to confirm                                        | Fix                                                                  |
| ----------------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------------------- |
| Caller treats valid no-compression upgrade as failure | Code checks `if (!extensions)`                                               | Log the return value; it is `''`                      | Use `if (extensions === null)`                                       |
| Client receives `101` but compression is inactive     | `compress` option was falsy or client did not advertise `permessage-deflate` | Check response for missing `Sec-WebSocket-Extensions` | Pass `{ compress: true }` and verify client offer                    |
| Client receives `101` but subprotocol is missing      | Module does not implement `Sec-WebSocket-Protocol`                           | Inspect response headers                              | Do not rely on subprotocols from this module                         |
| Frames in `head` are not handled by `handleUpgrade()` | `head` is intentionally not consumed here                                    | Inspect caller construction of `WebSocketConnection`  | Pass `head` into `new WebSocketConnection(socket, head, extensions)` |
| Response is written but no messages arrive            | Caller did not construct connection or attach handlers                       | Confirm `new WebSocketConnection(...)` is executed    | Create connection after successful return                            |
| Client rejects handshake                              | Invalid or non-standard `Sec-WebSocket-Key` may still produce a response     | Inspect browser/client error logs                     | Ensure client sends a valid browser/WebSocket handshake              |
| Compression frame later closes with protocol error    | RSV1 frame received but extension string was not passed forward              | Check `extensions` passed to connection               | Pass returned `extensions` unchanged                                 |
| Server crashes on fake socket tests                   | Fake socket lacks `write`, `end`, or `destroy`                               | Stack trace references socket method                  | Use a Node-style socket or complete test double                      |

---

## **19. Security Notes for the Success Path**

| Topic               | Behavior                                                                                                     |
| ------------------- | ------------------------------------------------------------------------------------------------------------ |
| Origin allowlist    | Already enforced before success only when `options.allowedOrigins` is truthy.                                |
| Version enforcement | Only version `'13'` can reach success.                                                                       |
| Authentication      | Not performed by this module.                                                                                |
| TLS                 | Not performed by this module.                                                                                |
| Subprotocol policy  | Not implemented.                                                                                             |
| Compression         | Optional and accepted only when `options.compress` is truthy and the client advertises `permessage-deflate`. |
| Key validation      | Presence is checked, but Base64 and decoded length are not validated.                                        |

> Tip
> For browser-facing production servers, pair the success path with explicit `allowedOrigins` and application middleware in the router or realtime layer.

---

## **20. Code/Comment Mismatch Notes**

| Area                   | Comment or implication                                                                | Executable behavior                                                                                                   | Documentation conclusion                                                  |
| ---------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Extension negotiation  | Comment says default settings are accepted and `no_context_takeover` is not enforced. | Code only checks whether the extension header includes `permessage-deflate`, then returns that exact extension token. | Document string-level acceptance only.                                    |
| `head` parameter       | Signature includes `head`.                                                            | `handleUpgrade()` does not read it.                                                                                   | `head` belongs to caller/connection integration.                          |
| Security audit wording | Comment describes security audits.                                                    | Success path depends on earlier basic validation, strict version, and optional origin allowlist.                      | Document exact checks; do not imply complete security coverage.           |
| RFC 6455 behavior      | Accept-key generation follows the expected WebSocket formula.                         | Key format and decoded length are not checked.                                                                        | Document accept-key generation separately from full handshake validation. |

---

## **21. Chapter 4 Summary**

On successful validation, `handleUpgrade()` computes `Sec-WebSocket-Accept` using SHA-1 over the client key plus `WS_MAGIC_STRING`, writes a headers-only `HTTP/1.1 101 Switching Protocols` response, optionally adds `Sec-WebSocket-Extensions: permessage-deflate`, and returns either `''` or `'permessage-deflate'`. It does not destroy the socket, does not create a connection object, does not process `head`, and does not negotiate subprotocols. Callers must test for `null` only, then pass the returned extension string into `WebSocketConnection`.

Reply: “Begin Chapter 5” to continue.
