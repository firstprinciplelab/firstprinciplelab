# **RawNode WebSocket — src/ws/core/handshake.js Documentation**

## **CHAPTER 19 — Formal Behavioral Specification and Decision Tables**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Chapter Scope**

This chapter defines `src/ws/core/handshake.js` as a formal behavior contract: inputs, assumptions, branch order, response selection, return values, socket side effects, and testable postconditions.

The module exposes one public API:

```js
handleUpgrade(req, socket, head, options = {}) → string | null
```

It validates a Node-style HTTP Upgrade request, writes an HTTP response directly to the socket, optionally accepts `permessage-deflate`, and returns one of:

```js
null
''
'permessage-deflate'
```

> ⚠️ Source access note
> Some earlier uploaded files may have expired from the searchable upload index. This chapter is based on the local source snapshot available in the workspace. Re-upload the files if you want them loaded again through file search.

---

## **2. Formal Input Model**

`handleUpgrade()` expects four inputs.

| Input     | Expected shape                   | Used by this module? | Notes                                                                 |
| --------- | -------------------------------- | -------------------: | --------------------------------------------------------------------- |
| `req`     | Node HTTP request-like object    |                ✅ Yes | Reads `req.method` and `req.headers`.                                 |
| `socket`  | Node socket-like object          |                ✅ Yes | Reads `readable` / `writable`; calls `write()`, `end()`, `destroy()`. |
| `head`    | `Buffer` from Node upgrade event |                 ❌ No | Accepted by signature but not read or mutated.                        |
| `options` | Object                           |            ✅ Partial | Reads only `allowedOrigins` and `compress`.                           |

### **Required request fields**

```js
req.method
req.headers.upgrade
req.headers.connection
req.headers['sec-websocket-key']
req.headers['sec-websocket-version']
```

### **Conditional request fields**

```js
req.headers.origin
req.headers['sec-websocket-extensions']
```

### **Required socket fields and methods**

```js
socket.readable
socket.writable
socket.write(...)
socket.end(...)
socket.destroy()
```

> Warning
> The module assumes these fields and methods exist. It is not a generic shape validator for arbitrary objects.

---

## **3. Formal Boolean Definitions**

For decision-table purposes, define these booleans:

| Symbol | Definition                                                                   |
| ------ | ---------------------------------------------------------------------------- |
| `S`    | `socket.readable && socket.writable`                                         |
| `M`    | `req.method === 'GET'`                                                       |
| `U`    | `headers.upgrade && headers.upgrade.toLowerCase() === 'websocket'`           |
| `C`    | `headers.connection && headers.connection.toLowerCase().includes('upgrade')` |
| `K`    | `!!headers['sec-websocket-key']`                                             |
| `V`    | `headers['sec-websocket-version'] === WS_VERSION`                            |
| `A`    | `!!options.allowedOrigins`                                                   |
| `O`    | `headers.origin && options.allowedOrigins.includes(headers.origin)`          |
| `P`    | `!!options.compress`                                                         |
| `X`    | `!!headers['sec-websocket-extensions']`                                      |
| `D`    | `headers['sec-websocket-extensions'].includes('permessage-deflate')`         |

Since `WS_VERSION` is exported as:

```js
'13'
```

the version condition is:

```js
V = headers['sec-websocket-version'] === '13'
```

---

## **4. Formal Branch Priority**

`handleUpgrade()` evaluates decisions in this exact priority order:

```txt
1. S  — socket usability
2. M/U/C/K — basic request validity
3. V — WebSocket version
4. A/O — optional origin allowlist
5. accept-key generation
6. P/X/D — optional compression acceptance
7. success response write
8. return negotiated extension string
```

This order determines which response is written when multiple conditions are invalid.

### **Priority examples**

| Input state                                    | Response               | Reason                                            |
| ---------------------------------------------- | ---------------------- | ------------------------------------------------- |
| Bad method and wrong version                   | `400 Bad Request`      | Basic validation runs before version validation.  |
| Valid headers but wrong version and bad origin | `426 Upgrade Required` | Version validation runs before origin validation. |
| Valid version but disallowed origin            | `403 Forbidden`        | Origin validation runs before success response.   |
| Unwritable socket with otherwise valid request | No HTTP response       | Socket sanity check runs first.                   |

---

## **5. State Machine Specification**

```txt
START
  |
  v
CHECK_SOCKET
  |
  +-- S is false --> SOCKET_DESTROYED
  |                   return null
  |
  v
CHECK_BASIC_REQUEST
  |
  +-- M/U/C/K not all true --> WRITE_400
  |                            socket.end(response)
  |                            socket.destroy()
  |                            return null
  |
  v
CHECK_VERSION
  |
  +-- V is false --> WRITE_426
  |                   socket.end(response)
  |                   socket.destroy()
  |                   return null
  |
  v
CHECK_ORIGIN
  |
  +-- A true and O false --> WRITE_403
  |                           socket.end(response)
  |                           socket.destroy()
  |                           return null
  |
  v
GENERATE_ACCEPT_KEY
  |
  v
BUILD_101_RESPONSE
  |
  v
CHECK_COMPRESSION
  |
  +-- P && X && D --> ADD_EXTENSION_HEADER
  |                    negotiatedExtensions = 'permessage-deflate'
  |
  +-- otherwise --> negotiatedExtensions = ''
  |
  v
WRITE_101
  |
  v
RETURN_EXTENSION_STRING
```

---

## **6. Decision Table — Failure Selection**

|     `S` |     `M` |     `U` |     `C` |     `K` |     `V` |     `A` |     `O` | Result                           | Return                         |
| ------: | ------: | ------: | ------: | ------: | ------: | ------: | ------: | -------------------------------- | ------------------------------ |
| `false` |     any |     any |     any |     any |     any |     any |     any | Destroy socket, no HTTP response | `null`                         |
|  `true` | `false` |     any |     any |     any |     any |     any |     any | `400 Bad Request`                | `null`                         |
|  `true` |  `true` | `false` |     any |     any |     any |     any |     any | `400 Bad Request`                | `null`                         |
|  `true` |  `true` |  `true` | `false` |     any |     any |     any |     any | `400 Bad Request`                | `null`                         |
|  `true` |  `true` |  `true` |  `true` | `false` |     any |     any |     any | `400 Bad Request`                | `null`                         |
|  `true` |  `true` |  `true` |  `true` |  `true` | `false` |     any |     any | `426 Upgrade Required`           | `null`                         |
|  `true` |  `true` |  `true` |  `true` |  `true` |  `true` |  `true` | `false` | `403 Forbidden`                  | `null`                         |
|  `true` |  `true` |  `true` |  `true` |  `true` |  `true` | `false` | ignored | Continue to success              | `''` or `'permessage-deflate'` |
|  `true` |  `true` |  `true` |  `true` |  `true` |  `true` |  `true` |  `true` | Continue to success              | `''` or `'permessage-deflate'` |

---

## **7. Decision Table — Success and Compression**

Compression is considered only after socket, basic request, version, and optional origin validation pass.

|     `P` |     `X` |     `D` | Response extension header                      | Return value           |
| ------: | ------: | ------: | ---------------------------------------------- | ---------------------- |
| `false` | `false` |     N/A | None                                           | `''`                   |
| `false` |  `true` |  `true` | None                                           | `''`                   |
|  `true` | `false` |     N/A | None                                           | `''`                   |
|  `true` |  `true` | `false` | None                                           | `''`                   |
|  `true` |  `true` |  `true` | `Sec-WebSocket-Extensions: permessage-deflate` | `'permessage-deflate'` |

### **Compression predicate**

```js
compressionAccepted =
  options.compress &&
  headers['sec-websocket-extensions'] &&
  headers['sec-websocket-extensions'].includes('permessage-deflate')
```

### **Compression output**

```js
if (compressionAccepted) {
  negotiatedExtensions = 'permessage-deflate';
} else {
  negotiatedExtensions = '';
}
```

---

## **8. Formal Response Specification**

### **8.1 Socket sanity failure**

Condition:

```js
!socket.readable || !socket.writable
```

Side effects:

```js
socket.destroy();
```

Return:

```js
null
```

HTTP response:

```txt
none
```

---

### **8.2 Basic request failure**

Condition:

```js
req.method !== 'GET' ||
!upgrade ||
upgrade.toLowerCase() !== 'websocket' ||
!connection ||
!connection.toLowerCase().includes('upgrade') ||
!key
```

Response:

```txt
HTTP/1.1 400 Bad Request
Connection: close

```

Side effects:

```js
socket.end(response);
socket.destroy();
```

Return:

```js
null
```

---

### **8.3 Version failure**

Condition:

```js
version !== WS_VERSION
```

Response:

```txt
HTTP/1.1 426 Upgrade Required
Connection: close
Sec-WebSocket-Version: 13

```

Side effects:

```js
socket.end(response);
socket.destroy();
```

Return:

```js
null
```

---

### **8.4 Origin failure**

Condition:

```js
options.allowedOrigins &&
(!origin || !options.allowedOrigins.includes(origin))
```

Response:

```txt
HTTP/1.1 403 Forbidden
Connection: close

```

Side effects:

```js
socket.end(response);
socket.destroy();
```

Return:

```js
null
```

---

### **8.5 Success without compression**

Conditions:

```js
S &&
M &&
U &&
C &&
K &&
V &&
(!A || O) &&
!(P && X && D)
```

Response:

```txt
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: <computed accept key>

```

Side effects:

```js
socket.write(response);
```

Return:

```js
''
```

---

### **8.6 Success with compression**

Conditions:

```js
S &&
M &&
U &&
C &&
K &&
V &&
(!A || O) &&
P &&
X &&
D
```

Response:

```txt
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: <computed accept key>
Sec-WebSocket-Extensions: permessage-deflate

```

Side effects:

```js
socket.write(response);
```

Return:

```js
'permessage-deflate'
```

---

## **9. Accept-Key Function Specification**

The internal helper computes:

```js
generateAcceptKey(clientKey)
```

as:

```js
Base64(SHA1(clientKey + WS_MAGIC_STRING))
```

Where:

```js
WS_MAGIC_STRING = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'
```

### **Formal definition**

```txt
acceptKey(clientKey) =
  base64(
    sha1(
      concat(clientKey, '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    )
  )
```

### **Known expected value**

Input:

```txt
dGhlIHNhbXBsZSBub25jZQ==
```

Output:

```txt
s3pPLMBiTxaQ9kYGzzhZRbK+xOo=
```

### **Important boundary**

The key is not decoded or length-checked before hashing. The only source-level key validation is truthiness.

---

## **10. `abortHandshake()` Function Specification**

The internal helper:

```js
abortHandshake(socket, code, message, extraHeaders = {})
```

constructs:

```txt
HTTP/1.1 <code> <message>
Connection: close
<extra headers>

```

Then performs:

```js
socket.end(response);
socket.destroy();
```

### **Call-site table**

| Call site                | `code` | `message`            | `extraHeaders`                            |
| ------------------------ | -----: | -------------------- | ----------------------------------------- |
| Basic validation failure |  `400` | `'Bad Request'`      | `{}`                                      |
| Version failure          |  `426` | `'Upgrade Required'` | `{ 'Sec-WebSocket-Version': WS_VERSION }` |
| Origin failure           |  `403` | `'Forbidden'`        | `{}`                                      |

> Warning
> `abortHandshake()` is not exported. It is internal machinery, not a stable API.

---

## **11. Preconditions and Postconditions**

### **11.1 Preconditions for clean execution**

For `handleUpgrade()` to complete without runtime shape errors, callers should provide:

| Precondition                                                    | Reason                                           |
| --------------------------------------------------------------- | ------------------------------------------------ |
| `req.headers` exists                                            | The module reads `req.headers` directly.         |
| `headers.upgrade` is missing or string-like                     | Present values use `.toLowerCase()`.             |
| `headers.connection` is missing or string-like                  | Present values use `.toLowerCase()`.             |
| `headers['sec-websocket-extensions']` is missing or string-like | Present values use `.includes(...)`.             |
| `socket.destroy` exists                                         | Used on socket sanity failure and HTTP failures. |
| `socket.end` exists                                             | Used on HTTP failures.                           |
| `socket.write` exists                                           | Used on success.                                 |
| Truthy `allowedOrigins` has `.includes()`                       | Used during origin validation.                   |

### **11.2 Postcondition after `null`**

If the function returns:

```js
null
```

then one of these is true:

| Failure class         | Socket state action                                        |
| --------------------- | ---------------------------------------------------------- |
| Socket sanity failure | `socket.destroy()` was called.                             |
| HTTP-level failure    | `socket.end(response)` and `socket.destroy()` were called. |

Caller postcondition:

```txt
Do not write to or reuse the socket.
```

### **11.3 Postcondition after `''`**

If the function returns:

```js
''
```

then:

| Postcondition                      | Value |
| ---------------------------------- | ----- |
| HTTP success response written      | Yes   |
| Compression extension accepted     | No    |
| Socket destroyed by this module    | No    |
| Caller should construct connection | Yes   |

### **11.4 Postcondition after `'permessage-deflate'`**

If the function returns:

```js
'permessage-deflate'
```

then:

| Postcondition                      | Value |
| ---------------------------------- | ----- |
| HTTP success response written      | Yes   |
| Compression extension accepted     | Yes   |
| Response includes extension header | Yes   |
| Socket destroyed by this module    | No    |
| Caller should construct connection | Yes   |

---

## **12. Exception Boundary Specification**

`handleUpgrade()` has no explicit `try/catch`.

### **Clean HTTP rejection paths**

These are converted into HTTP responses:

| Issue                                                | Response                       |
| ---------------------------------------------------- | ------------------------------ |
| Invalid method/header/key                            | `400 Bad Request`              |
| Wrong or missing version                             | `426 Upgrade Required`         |
| Missing or rejected origin when allowlist is enabled | `403 Forbidden`                |
| Socket not readable/writable                         | No HTTP response; destroy only |

### **Out-of-contract runtime error risks**

These can throw instead of producing a clean HTTP response:

| Out-of-contract input                             | Possible failure              |
| ------------------------------------------------- | ----------------------------- |
| `req` missing                                     | Cannot read properties        |
| `req.headers` missing                             | Cannot read header fields     |
| Present `upgrade` value lacks `.toLowerCase()`    | Runtime error                 |
| Present `connection` value lacks `.toLowerCase()` | Runtime error                 |
| Truthy `allowedOrigins` lacks `.includes()`       | Runtime error                 |
| Present extension header lacks `.includes()`      | Runtime error                 |
| Fake socket lacks `write()`                       | Runtime error on success      |
| Fake socket lacks `end()`                         | Runtime error on HTTP failure |
| Fake socket lacks `destroy()`                     | Runtime error on failure      |

> Tip
> Normalize adapter inputs before calling `handleUpgrade()` if they do not come directly from Node’s HTTP `upgrade` event.

---

## **13. Formal Pseudocode Contract**

The following pseudocode mirrors the executable behavior without adding unsupported features.

```txt
function handleUpgrade(req, socket, head, options = {}):

  if socket.readable is false OR socket.writable is false:
    socket.destroy()
    return null

  headers = req.headers

  upgrade = headers.upgrade
  connection = headers.connection
  key = headers['sec-websocket-key']
  version = headers['sec-websocket-version']
  origin = headers.origin

  if req.method is not 'GET'
     OR upgrade is missing
     OR lowercase(upgrade) is not 'websocket'
     OR connection is missing
     OR lowercase(connection) does not include 'upgrade'
     OR key is missing:
       abortHandshake(socket, 400, 'Bad Request')
       return null

  if version is not WS_VERSION:
       abortHandshake(socket, 426, 'Upgrade Required',
         { 'Sec-WebSocket-Version': WS_VERSION })
       return null

  if options.allowedOrigins is truthy:
       if origin is missing OR options.allowedOrigins does not include origin:
           abortHandshake(socket, 403, 'Forbidden')
           return null

  acceptKey = base64(sha1(key + WS_MAGIC_STRING))

  responseHeaders = [
    'HTTP/1.1 101 Switching Protocols',
    'Upgrade: websocket',
    'Connection: Upgrade',
    'Sec-WebSocket-Accept: ' + acceptKey
  ]

  negotiatedExtensions = ''

  if options.compress is truthy
     AND headers['sec-websocket-extensions'] exists
     AND headers['sec-websocket-extensions'] includes 'permessage-deflate':
       negotiatedExtensions = 'permessage-deflate'
       append 'Sec-WebSocket-Extensions: permessage-deflate'

  append final CRLF marker
  socket.write(join responseHeaders with CRLF)

  return negotiatedExtensions
```

---

## **14. Conformance Requirements for Callers**

A caller conforms to the `handshake.js` contract when it does all of the following:

| Requirement                         | Correct behavior                                                                                  |
| ----------------------------------- | ------------------------------------------------------------------------------------------------- |
| Calls once per socket upgrade       | Avoid duplicate HTTP responses.                                                                   |
| Uses strict failure check           | `extensions === null`                                                                             |
| Stops after failure                 | Does not write to failed sockets.                                                                 |
| Constructs connection after success | Calls connection constructor only after `''` or `'permessage-deflate'`.                           |
| Preserves `head`                    | Passes original `head` to the connection layer.                                                   |
| Preserves extension string          | Passes returned string unchanged.                                                                 |
| Normalizes options                  | Uses array or falsy value for `allowedOrigins`; boolean or intentional truthiness for `compress`. |
| Handles auth externally             | Does not assume handshake performs authentication.                                                |
| Handles TLS externally              | Does not assume handshake performs encryption.                                                    |

---

## **15. Conformance Requirements for Tests**

A complete unit suite for `handshake.js` should verify:

| Test                                            | Expected assertion                                    |
| ----------------------------------------------- | ----------------------------------------------------- |
| Valid request                                   | Return `''`; write `101`; no destroy                  |
| Valid compression request                       | Return `'permessage-deflate'`; write extension header |
| Bad method                                      | Return `null`; write `400`                            |
| Missing `Upgrade`                               | Return `null`; write `400`                            |
| Missing `Connection`                            | Return `null`; write `400`                            |
| Missing key                                     | Return `null`; write `400`                            |
| Missing version                                 | Return `null`; write `426` with version hint          |
| Wrong version                                   | Return `null`; write `426` with version hint          |
| Missing origin with allowlist                   | Return `null`; write `403`                            |
| Disallowed origin                               | Return `null`; write `403`                            |
| Unreadable socket                               | Return `null`; no HTTP response; destroy              |
| Unwritable socket                               | Return `null`; no HTTP response; destroy              |
| Key sample                                      | Accept key equals expected RFC sample output          |
| Client compression offer with `compress: false` | Return `''`; no extension header                      |
| Mixed-case compression offer                    | Return `''` under current source behavior             |

---

## **16. Non-Conformance Examples**

### **16.1 Treating `''` as failure**

```js
const extensions = handleUpgrade(req, socket, head, options);

if (!extensions) {
  return;
}
```

Why non-conformant:

```txt
'' is success, not failure.
```

---

### **16.2 Calling connection after failure**

```js
const extensions = handleUpgrade(req, socket, head, options);

const ws = new WebSocketConnection(socket, head, extensions);
```

Why non-conformant:

```txt
extensions may be null, and the socket may already be destroyed.
```

---

### **16.3 Dropping `head`**

```js
const ws = new WebSocketConnection(socket, Buffer.alloc(0), extensions);
```

Why non-conformant:

```txt
handleUpgrade() does not consume head; connection layer owns it.
```

---

### **16.4 Replacing extension string**

```js
const ws = new WebSocketConnection(socket, head, {
  compression: extensions === 'permessage-deflate'
});
```

Why non-conformant:

```txt
The connection layer expects the returned extension string, not an object.
```

---

## **17. What a Future Formal Spec Must Not Claim**

Unless the source changes, a formal specification for this module must not claim:

| Unsupported claim                          | Correct statement                                             |        |
| ------------------------------------------ | ------------------------------------------------------------- | ------ |
| “Authenticates WebSocket clients.”         | It does not authenticate.                                     |        |
| “Supports `Sec-WebSocket-Protocol`.”       | It does not read or write subprotocol headers.                |        |
| “Fully validates RFC 6455 handshake keys.” | It only checks key truthiness.                                |        |
| “Negotiates RFC 7692 parameters.”          | It only accepts `permessage-deflate` by substring.            |        |
| “Handles WebSocket frames.”                | Frame handling is outside this module.                        |        |
| “Processes leftover `head` bytes.”         | It accepts but does not use `head`.                           |        |
| “Creates the WebSocket connection.”        | Callers construct `WebSocketConnection`.                      |        |
| “Logs or emits diagnostics.”               | It does not log or emit events.                               |        |
| “Supports wildcard origins.”               | Origin matching is `.includes(origin)` on the provided value. |        |
| “Returns a boolean success flag.”          | It returns `string                                            | null`. |

---

## **18. Chapter 19 Summary**

The formal behavior of `handshake.js` is deterministic and compact. It first rejects unusable sockets, then validates method/header/key fields, then enforces strict version `13`, then optionally enforces an exact origin allowlist, then computes `Sec-WebSocket-Accept`, optionally adds `Sec-WebSocket-Extensions: permessage-deflate`, writes the `101 Switching Protocols` response, and returns the negotiated extension string. The branch order is part of the observable contract because it determines whether invalid requests receive `400`, `426`, `403`, or no HTTP response. Callers conform by checking only `extensions === null` for failure, stopping after failure, and passing successful extension strings plus the original `head` buffer into the connection layer unchanged.

Reply: “Begin Chapter 20” to continue.
