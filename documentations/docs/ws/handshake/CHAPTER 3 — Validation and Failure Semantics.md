# **RawNode WebSocket — src/ws/core/handshake.js Documentation**

## **CHAPTER 3 — Validation and Failure Semantics**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Chapter Scope**

This chapter documents how `handleUpgrade()` decides whether an incoming HTTP Upgrade request is valid, how it rejects invalid requests, which exact HTTP failure responses it writes, and what happens to the socket on each failure path.

The validation logic is entirely synchronous and is performed before the caller constructs a `WebSocketConnection`. The function returns `null` on every failure path. 

---

## **2. Validation Pipeline Overview**

`handleUpgrade()` performs validation in this order:

```txt
handleUpgrade(req, socket, head, options)
        |
        v
1. Socket sanity check
        |
        v
2. HTTP method + core WebSocket header validation
        |
        v
3. Strict WebSocket version validation
        |
        v
4. Optional Origin allowlist validation
        |
        v
5. Accept-key generation and 101 response
```

Failure at any validation stage stops the pipeline immediately.

|                        Stage | Failure return                 |         HTTP response written? | Socket destroyed? |
| ---------------------------: | ------------------------------ | -----------------------------: | ----------------: |
|          Socket sanity check | `null`                         |                             No |               Yes |
| Method/header/key validation | `null`                         |         Yes, `400 Bad Request` |               Yes |
|           Version validation | `null`                         |    Yes, `426 Upgrade Required` |               Yes |
|            Origin validation | `null`                         |           Yes, `403 Forbidden` |               Yes |
|        Successful validation | `''` or `'permessage-deflate'` | Yes, `101 Switching Protocols` |                No |

---

## **3. Socket Sanity Check**

The first validation checks whether the socket can still be read from and written to:

```js
if (!socket.readable || !socket.writable) {
  socket.destroy();
  return null;
}
```

### **Confirmed behavior**

| Condition                  | Behavior                                     |
| -------------------------- | -------------------------------------------- |
| `socket.readable` is falsy | Calls `socket.destroy()` and returns `null`. |
| `socket.writable` is falsy | Calls `socket.destroy()` and returns `null`. |
| Both are truthy            | Continues to header validation.              |

### **Important distinction**

This path does **not** call `abortHandshake()`. Therefore, no HTTP status line is written.

```txt
Unreadable/unwritable socket
        |
        +--> socket.destroy()
        +--> return null
```

> Warning
> If this path is reached, the client receives no explicit `400`, `403`, or `426` response from this module. The socket is destroyed immediately.

---

## **4. Headers Read During Validation**

After the socket sanity check, the function reads `req.headers` and extracts these fields:

```js
const headers = req.headers;

const upgrade = headers.upgrade;
const connection = headers.connection;
const key = headers['sec-websocket-key'];
const version = headers['sec-websocket-version'];
const origin = headers.origin;
```

| Header                     |   Required? | Used for                                                                                                               |
| -------------------------- | ----------: | ---------------------------------------------------------------------------------------------------------------------- |
| `upgrade`                  |         Yes | Confirms this is a WebSocket upgrade attempt.                                                                          |
| `connection`               |         Yes | Confirms the request includes an upgrade connection directive.                                                         |
| `sec-websocket-key`        |         Yes | Input to `Sec-WebSocket-Accept` generation.                                                                            |
| `sec-websocket-version`    |         Yes | Must equal RawNode’s `WS_VERSION`.                                                                                     |
| `origin`                   | Conditional | Required only when `options.allowedOrigins` is truthy.                                                                 |
| `sec-websocket-extensions` | Conditional | Used later for optional compression negotiation, not for rejection unless absent compression is expected by user code. |

> Note
> Node’s HTTP server normalizes incoming header keys to lowercase. This module reads lowercase keys directly.

---

## **5. HTTP Method Validation**

The request method must be exactly:

```txt
GET
```

The code checks:

```js
req.method !== 'GET'
```

If the method is anything other than `GET`, the module rejects the request with:

```txt
HTTP/1.1 400 Bad Request
Connection: close

```

### **Examples**

| `req.method` | Result             |
| ------------ | ------------------ |
| `'GET'`      | Passes this check. |
| `'POST'`     | `400 Bad Request`  |
| `'PUT'`      | `400 Bad Request`  |
| `'get'`      | `400 Bad Request`  |

> Warning
> The method check is case-sensitive. The executable code accepts only `'GET'`.

---

## **6. `Upgrade` Header Validation**

The `Upgrade` header must exist and equal `websocket` case-insensitively:

```js
!upgrade || upgrade.toLowerCase() !== 'websocket'
```

### **Accepted examples**

```txt
Upgrade: websocket
Upgrade: WebSocket
Upgrade: WEBSOCKET
```

### **Rejected examples**

```txt
Upgrade: h2c
Upgrade: ws
```

Missing `Upgrade` is also rejected.

### **Failure response**

```txt
HTTP/1.1 400 Bad Request
Connection: close

```

---

## **7. `Connection` Header Validation**

The `Connection` header must exist and include the substring `upgrade` after lowercasing:

```js
!connection || !connection.toLowerCase().includes('upgrade')
```

### **Accepted examples**

```txt
Connection: Upgrade
Connection: keep-alive, Upgrade
Connection: upgrade
```

### **Rejected examples**

```txt
Connection: keep-alive
Connection: close
```

Missing `Connection` is also rejected.

### **Failure response**

```txt
HTTP/1.1 400 Bad Request
Connection: close

```

> Note
> The code uses `.includes('upgrade')`; it does not parse comma-separated tokens into a normalized token list.

---

## **8. `Sec-WebSocket-Key` Presence Validation**

The module requires a truthy `Sec-WebSocket-Key` header:

```js
!key
```

If the key is missing or falsy, the request is rejected.

### **What is confirmed**

| Validation                                           | Implemented? |
| ---------------------------------------------------- | -----------: |
| Header exists / truthy                               |        ✅ Yes |
| Base64 format check                                  |         ❌ No |
| Decoded length check                                 |         ❌ No |
| Cryptographic accept-key generation after validation |        ✅ Yes |

### **Failure response**

```txt
HTTP/1.1 400 Bad Request
Connection: close

```

> Warning
> This module does not verify that `Sec-WebSocket-Key` decodes to a 16-byte value. It only checks that the header is present and truthy before generating the accept key.

---

## **9. Combined `400 Bad Request` Validation Block**

These checks are grouped into one condition:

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

Any of the following produces the same failure response:

| Failed condition                        | Response          |
| --------------------------------------- | ----------------- |
| Method is not `GET`                     | `400 Bad Request` |
| Missing `Upgrade` header                | `400 Bad Request` |
| `Upgrade` is not `websocket`            | `400 Bad Request` |
| Missing `Connection` header             | `400 Bad Request` |
| `Connection` does not include `upgrade` | `400 Bad Request` |
| Missing `Sec-WebSocket-Key`             | `400 Bad Request` |

The exact response body is empty. The socket receives only HTTP headers and a blank line.

---

## **10. WebSocket Version Validation**

After the basic header checks pass, the module validates:

```js
if (version !== WS_VERSION) {
  abortHandshake(socket, 426, 'Upgrade Required', {
    'Sec-WebSocket-Version': WS_VERSION
  });
  return null;
}
```

`WS_VERSION` is exported from `constants.js` as:

```js
export const WS_VERSION = '13';
```



### **Accepted version**

```txt
Sec-WebSocket-Version: 13
```

### **Rejected versions**

```txt
Sec-WebSocket-Version: 8
Sec-WebSocket-Version: 7
Sec-WebSocket-Version: 12
```

Missing `Sec-WebSocket-Version` is also rejected because `undefined !== '13'`.

### **Failure response**

```txt
HTTP/1.1 426 Upgrade Required
Connection: close
Sec-WebSocket-Version: 13

```

> Note
> The version comparison is exact. The accepted value is the string `'13'`.

---

## **11. Origin Allowlist Validation**

Origin validation is conditional. It runs only when `options.allowedOrigins` is truthy:

```js
if (options.allowedOrigins) {
  if (!origin || !options.allowedOrigins.includes(origin)) {
    abortHandshake(socket, 403, 'Forbidden');
    return null;
  }
}
```

### **Behavior matrix**

| `options.allowedOrigins` | Request `Origin`         | Result               |
| ------------------------ | ------------------------ | -------------------- |
| Falsy                    | Missing                  | Origin check skipped |
| Falsy                    | Present                  | Origin check skipped |
| Truthy                   | Missing                  | `403 Forbidden`      |
| Truthy                   | Present but not included | `403 Forbidden`      |
| Truthy                   | Present and included     | Passes               |

### **Failure response**

```txt
HTTP/1.1 403 Forbidden
Connection: close

```

### **Confirmed allowlist example**

```js
const extensions = handleUpgrade(req, socket, head, {
  allowedOrigins: [
    'https://app.example.com',
    'https://admin.example.com'
  ]
});
```

A request with:

```txt
Origin: https://app.example.com
```

passes the origin check.

A request with:

```txt
Origin: https://evil.example
```

fails with `403 Forbidden`.

> Warning
> `allowedOrigins` is not type-checked. If it is truthy but does not provide an `.includes()` method, this module can throw at runtime instead of producing a clean HTTP rejection.

---

## **12. Cross-Site WebSocket Hijacking Boundary**

The origin allowlist can be used as a CSWSH mitigation, but only when the caller supplies `allowedOrigins`.

### **Implemented**

| Protection                                        |            Status |
| ------------------------------------------------- | ----------------: |
| Reject missing `Origin` when allowlist is enabled |       ✅ Confirmed |
| Reject origin not included in allowlist           |       ✅ Confirmed |
| Allow all origins when allowlist is omitted       |       ✅ Confirmed |
| Parse wildcard origins                            | ❌ Not implemented |
| Pattern or regex matching                         | ❌ Not implemented |
| Cookie/session authentication                     | ❌ Not implemented |
| Token validation                                  | ❌ Not implemented |

> Tip
> In production browser-facing deployments, pass an explicit `allowedOrigins` array and perform application authentication in router or realtime middleware.

---

## **13. Failure Helper: `abortHandshake()`**

All HTTP-level failures use the internal helper:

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



### **Response construction**

The helper always includes:

```txt
Connection: close
```

It appends any `extraHeaders`, then appends the final blank line:

```txt
\r\n
```

### **Socket lifecycle**

Every `abortHandshake()` call performs:

```js
socket.end(response);
socket.destroy();
```

| Operation              | Meaning                                                           |
| ---------------------- | ----------------------------------------------------------------- |
| `socket.end(response)` | Attempts to write the failure response and end the writable side. |
| `socket.destroy()`     | Destroys the socket immediately after `end()` is called.          |

> Warning
> Since `socket.destroy()` is called immediately after `socket.end(response)`, callers should not assume the socket remains reusable or writable after `handleUpgrade()` returns `null`.

---

## **14. Exact Failure Responses**

### **14.1 Invalid method/header/key**

Triggered by:

```js
abortHandshake(socket, 400, 'Bad Request');
```

Response:

```txt
HTTP/1.1 400 Bad Request
Connection: close

```

### **14.2 Unsupported or missing WebSocket version**

Triggered by:

```js
abortHandshake(socket, 426, 'Upgrade Required', {
  'Sec-WebSocket-Version': WS_VERSION
});
```

Response:

```txt
HTTP/1.1 426 Upgrade Required
Connection: close
Sec-WebSocket-Version: 13

```

### **14.3 Rejected origin**

Triggered by:

```js
abortHandshake(socket, 403, 'Forbidden');
```

Response:

```txt
HTTP/1.1 403 Forbidden
Connection: close

```

### **14.4 Unreadable or unwritable socket**

Triggered by:

```js
socket.destroy();
return null;
```

No HTTP response is written.

---

## **15. Failure Return Values**

Every failure path returns exactly:

```js
null
```

### **Correct caller pattern**

```js
const extensions = handleUpgrade(req, socket, head, options);

if (extensions === null) {
  // Failed handshake.
  // Socket has already been destroyed or ended/destroyed.
  return;
}
```

### **Incorrect caller pattern**

```js
const extensions = handleUpgrade(req, socket, head, options);

if (!extensions) {
  // Incorrect: successful no-extension handshakes return ''.
  return;
}
```

> Note
> `null` means failure. An empty string `''` means success with no negotiated extension.

---

## **16. Failure Semantics by Scenario**

| Scenario                        | Validation stage         | Response               | Return | Socket lifecycle             |
| ------------------------------- | ------------------------ | ---------------------- | ------ | ---------------------------- |
| Socket not readable             | Socket sanity            | None                   | `null` | `destroy()`                  |
| Socket not writable             | Socket sanity            | None                   | `null` | `destroy()`                  |
| Method is `POST`                | Basic request validation | `400 Bad Request`      | `null` | `end(response)`, `destroy()` |
| Missing `Upgrade`               | Basic request validation | `400 Bad Request`      | `null` | `end(response)`, `destroy()` |
| `Upgrade: h2c`                  | Basic request validation | `400 Bad Request`      | `null` | `end(response)`, `destroy()` |
| Missing `Connection`            | Basic request validation | `400 Bad Request`      | `null` | `end(response)`, `destroy()` |
| `Connection: keep-alive`        | Basic request validation | `400 Bad Request`      | `null` | `end(response)`, `destroy()` |
| Missing `Sec-WebSocket-Key`     | Basic request validation | `400 Bad Request`      | `null` | `end(response)`, `destroy()` |
| Missing `Sec-WebSocket-Version` | Version validation       | `426 Upgrade Required` | `null` | `end(response)`, `destroy()` |
| `Sec-WebSocket-Version: 8`      | Version validation       | `426 Upgrade Required` | `null` | `end(response)`, `destroy()` |
| Missing `Origin` with allowlist | Origin validation        | `403 Forbidden`        | `null` | `end(response)`, `destroy()` |
| Origin not in allowlist         | Origin validation        | `403 Forbidden`        | `null` | `end(response)`, `destroy()` |

---

## **17. What Validation Does Not Cover**

`handleUpgrade()` performs basic WebSocket Upgrade validation, but it does not implement every possible handshake policy.

| Area                          |  Implemented? | Details                                        |
| ----------------------------- | ------------: | ---------------------------------------------- |
| HTTP method check             |             ✅ | Must be `GET`.                                 |
| `Upgrade` check               |             ✅ | Must equal `websocket` case-insensitively.     |
| `Connection` check            |             ✅ | Must include `upgrade` case-insensitively.     |
| Key presence check            |             ✅ | Requires truthy `Sec-WebSocket-Key`.           |
| WebSocket version check       |             ✅ | Must equal `'13'`.                             |
| Origin allowlist              | ✅ Conditional | Only when `options.allowedOrigins` is truthy.  |
| Key Base64 validation         |             ❌ | Not implemented.                               |
| Key decoded length validation |             ❌ | Not implemented.                               |
| Subprotocol negotiation       |             ❌ | No `Sec-WebSocket-Protocol` handling.          |
| Authentication                |             ❌ | No token, cookie, session, or user validation. |
| TLS enforcement               |             ❌ | Must be handled externally.                    |
| Rate limiting                 |             ❌ | Not implemented.                               |
| IP allow/deny list            |             ❌ | Not implemented.                               |
| Header size validation        |             ❌ | Left to Node/proxy/runtime behavior.           |
| Request body handling         |             ❌ | Not relevant to this upgrade path.             |

---

## **18. Runtime Error Boundaries**

The function has no `try/catch`.

### **Handled by explicit validation**

| Issue                        | Handling                  |
| ---------------------------- | ------------------------- |
| Invalid method/header/key    | HTTP `400`, socket closed |
| Wrong version                | HTTP `426`, socket closed |
| Rejected origin              | HTTP `403`, socket closed |
| Socket not readable/writable | Socket destroyed          |

### **Not explicitly handled**

| Issue                                              | Possible outcome |
| -------------------------------------------------- | ---------------- |
| `req` is missing or malformed                      | Runtime error    |
| `req.headers` is missing                           | Runtime error    |
| `socket.destroy` is not a function                 | Runtime error    |
| `socket.end` is not a function on failure path     | Runtime error    |
| `socket.write` is not a function on success path   | Runtime error    |
| `allowedOrigins` is truthy but lacks `.includes()` | Runtime error    |

> Warning
> `handleUpgrade()` assumes Node HTTP `upgrade` event inputs. It is not a general-purpose request validator for arbitrary objects.

---

## **19. Validation Flow Diagram**

```txt
Incoming upgrade attempt
        |
        v
socket.readable && socket.writable?
        |
        +-- no --> socket.destroy()
        |          return null
        |
        v
req.method === 'GET'?
upgrade === 'websocket'?
connection includes 'upgrade'?
sec-websocket-key exists?
        |
        +-- no --> HTTP/1.1 400 Bad Request
        |          Connection: close
        |          socket.end(...)
        |          socket.destroy()
        |          return null
        |
        v
sec-websocket-version === '13'?
        |
        +-- no --> HTTP/1.1 426 Upgrade Required
        |          Connection: close
        |          Sec-WebSocket-Version: 13
        |          socket.end(...)
        |          socket.destroy()
        |          return null
        |
        v
allowedOrigins configured?
        |
        +-- no ------------------+
        |                        |
        v                        |
origin exists and is allowed?    |
        |                        |
        +-- no --> HTTP/1.1 403 Forbidden
        |          Connection: close
        |          socket.end(...)
        |          socket.destroy()
        |          return null
        |
        v
Validation passed
        |
        v
Generate Sec-WebSocket-Accept
Write 101 response
Return negotiated extension string
```

---

## **20. Minimal Rejection Test Harness**

The following example shows how to inspect failure behavior with a fake socket. This is useful for unit testing the handshake module without opening a real network socket.

```js
import { handleUpgrade } from './src/ws/core/handshake.js';

function createFakeSocket() {
  return {
    readable: true,
    writable: true,
    written: '',
    destroyed: false,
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
  method: 'POST',
  headers: {}
};

const socket = createFakeSocket();

const result = handleUpgrade(req, socket, Buffer.alloc(0));

console.log(result);           // null
console.log(socket.destroyed); // true
console.log(socket.written);   // HTTP/1.1 400 Bad Request...
```

> Note
> This test harness relies only on the socket methods that `handshake.js` actually calls.

---

## **21. Production Guidance for Failure Handling**

### **Do not write again after failure**

```js
const extensions = handleUpgrade(req, socket, head, options);

if (extensions === null) {
  return; // socket already handled
}
```

Do not attempt:

```js
if (extensions === null) {
  socket.write('another response'); // unsafe: socket may already be destroyed
}
```

### **Use exact `null` checks**

Because success without extensions returns `''`, use:

```js
if (extensions === null) return;
```

not:

```js
if (!extensions) return;
```

### **Keep authentication outside this module**

`handleUpgrade()` validates protocol-level upgrade requirements. Application authorization belongs in a caller layer, such as router middleware or realtime middleware.

---

## **22. Code/Comment Mismatch Notes**

| Area               | Comment or label                         | Executable behavior                                                                                          | Documentation conclusion                                                    |
| ------------------ | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| “Security Audits”  | Suggests a security-focused handler.     | Performs socket sanity, basic header checks, strict version, optional origin allowlist, and socket teardown. | Document exact checks only.                                                 |
| “RFC 6455 Check”   | May imply full RFC handshake validation. | Does not validate key Base64 format or decoded length; does not negotiate subprotocols.                      | Treat as basic RFC 6455 upgrade validation, not full handshake conformance. |
| “CSWSH Protection” | Comment appears above origin audit.      | Protection is active only when `options.allowedOrigins` is truthy.                                           | Origin allowlist is opt-in.                                                 |
| `head` parameter   | Included in signature.                   | Not read during validation or failure handling.                                                              | `head` is accepted for caller compatibility, not used in this module.       |

---

## **23. Chapter 3 Summary**

`handleUpgrade()` rejects invalid upgrade attempts through four deterministic failure paths: unreadable/unwritable sockets are destroyed without an HTTP response; invalid method/header/key requests receive `400 Bad Request`; wrong or missing WebSocket versions receive `426 Upgrade Required` with `Sec-WebSocket-Version: 13`; and rejected origins receive `403 Forbidden`. All HTTP-level failures call `socket.end(response)` followed by `socket.destroy()`, and all failures return `null`. Successful handshakes continue to accept-key generation and response writing, which is covered in the next chapter.

Reply: “Begin Chapter 4” to continue.
