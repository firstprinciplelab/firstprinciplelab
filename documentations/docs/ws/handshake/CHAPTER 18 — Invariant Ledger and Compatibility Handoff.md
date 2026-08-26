# **RawNode WebSocket — src/ws/core/handshake.js Documentation**

## **CHAPTER 18 — Invariant Ledger and Compatibility Handoff**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Chapter Scope**

This chapter records the stable behavioral invariants for `src/ws/core/handshake.js` so maintainers, integrators, test authors, and downstream module owners can preserve compatibility.

The module exposes one public function:

```js
handleUpgrade(req, socket, head, options = {}) → string | null
```

It does not expose its internal helpers:

```js
generateAcceptKey(clientKey)
abortHandshake(socket, code, message, extraHeaders = {})
```

> ⚠️ Note
> Some earlier uploaded files may have expired from the searchable upload index. This chapter is based on the local source snapshot available in the workspace. Re-upload the files if they need to be loaded again through file search.

---

## **2. One-Page Contract**

| Contract Area                     | Confirmed Behavior                                                                                  |
| --------------------------------- | --------------------------------------------------------------------------------------------------- |
| Public export                     | `handleUpgrade`                                                                                     |
| Runtime layer                     | Node server-side HTTP Upgrade handling                                                              |
| Input shape                       | Node-style `req`, `socket`, `head`, and optional `options`                                          |
| Failure return                    | `null`                                                                                              |
| Success return without extensions | `''`                                                                                                |
| Success return with compression   | `'permessage-deflate'`                                                                              |
| Success socket behavior           | Writes `101 Switching Protocols`; does not end or destroy socket                                    |
| Failure socket behavior           | Destroys socket, or writes HTTP failure then destroys socket                                        |
| Strict WebSocket version          | `13`                                                                                                |
| Origin policy                     | Optional; enabled only when `options.allowedOrigins` is truthy                                      |
| Compression policy                | Optional; enabled only when `options.compress` is truthy and client advertises `permessage-deflate` |
| Subprotocol negotiation           | Not implemented                                                                                     |
| Authentication                    | Not implemented                                                                                     |
| TLS                               | Not implemented                                                                                     |
| Frame parsing                     | Not implemented in this module                                                                      |
| `head` processing                 | Not implemented in this module                                                                      |

---

## **3. Invariant Ledger**

### **3.1 Export invariant**

| Invariant                  | Value                                            |       |
| -------------------------- | ------------------------------------------------ | ----- |
| Public export name         | `handleUpgrade`                                  |       |
| Public signature           | `handleUpgrade(req, socket, head, options = {})` |       |
| Return type                | `string                                          | null` |
| Internal helpers exported? | No                                               |       |

### **Compatibility risk**

Changing the export name, signature, or return type breaks every direct caller, including router/realtime integrations that expect:

```js
const extensions = handleUpgrade(req, socket, head, options);

if (extensions === null) {
  return;
}
```

### **Regression test**

```js
assert.equal(typeof handleUpgrade, 'function');
```

---

## **4. Return-Value Invariants**

| Return value           | Meaning                                           | Caller action                                                 |
| ---------------------- | ------------------------------------------------- | ------------------------------------------------------------- |
| `null`                 | Handshake failed                                  | Stop immediately                                              |
| `''`                   | Handshake succeeded without negotiated extensions | Construct `WebSocketConnection`                               |
| `'permessage-deflate'` | Handshake succeeded with compression accepted     | Construct `WebSocketConnection` and pass the string unchanged |

### **Do not collapse these values**

Incorrect:

```js
if (!extensions) {
  return;
}
```

Correct:

```js
if (extensions === null) {
  return;
}
```

### **Why this matters**

The empty string is a valid success value. Converting the return value into a boolean, object, array, or status enum changes the integration contract.

---

## **5. Validation-Order Invariant**

`handleUpgrade()` validates in this order:

```txt
1. Socket readable/writable
2. Basic request method/header/key validation
3. WebSocket version
4. Optional origin allowlist
5. Accept-key generation
6. Optional compression extension
7. Success response write
8. Return negotiated extension string
```

### **Why order matters**

|                  Order position | Observable effect                                            |
| ------------------------------: | ------------------------------------------------------------ |
|              Socket check first | Unusable sockets are destroyed without HTTP response.        |
| Basic validation before version | Bad method/header/key gets `400`, not `426`.                 |
|           Version before origin | Wrong version gets `426`, even if origin would also fail.    |
|  Origin before success response | Rejected origins receive `403`, not `101` followed by close. |
|    Compression after validation | Invalid requests never negotiate compression.                |

### **Regression test examples**

```js
// Missing version with otherwise valid request => 426.
assert.ok(socket.written.startsWith('HTTP/1.1 426 Upgrade Required'));

// Bad method with wrong version => 400 because basic validation runs first.
assert.ok(socket.written.startsWith('HTTP/1.1 400 Bad Request'));
```

---

## **6. Socket Lifecycle Invariants**

### **6.1 Success path**

On success, the module performs:

```js
socket.write(responseHeaders.join('\r\n'));
```

It does **not** call:

```js
socket.end()
socket.destroy()
```

### **6.2 HTTP failure path**

For `400`, `426`, and `403`, the module performs:

```js
socket.end(response);
socket.destroy();
```

### **6.3 Socket sanity failure path**

For unreadable or unwritable sockets, the module performs:

```js
socket.destroy();
return null;
```

No HTTP response is written.

### **Lifecycle table**

| Path                  | Writes HTTP response? | Calls `end()`? | Calls `destroy()`? | Return                         |
| --------------------- | --------------------: | -------------: | -----------------: | ------------------------------ |
| Success               |            Yes, `101` |             No |                 No | `''` or `'permessage-deflate'` |
| `400` failure         |                   Yes |            Yes |                Yes | `null`                         |
| `426` failure         |                   Yes |            Yes |                Yes | `null`                         |
| `403` failure         |                   Yes |            Yes |                Yes | `null`                         |
| Socket sanity failure |                    No |             No |                Yes | `null`                         |

---

## **7. Request Header Invariants**

`handleUpgrade()` reads these exact Node-style lowercase fields:

```js
headers.upgrade
headers.connection
headers['sec-websocket-key']
headers['sec-websocket-version']
headers.origin
headers['sec-websocket-extensions']
```

### **Required for success**

| Field                              | Required value                                |
| ---------------------------------- | --------------------------------------------- |
| `req.method`                       | Exact string `'GET'`                          |
| `headers.upgrade`                  | Lowercases to `'websocket'`                   |
| `headers.connection`               | Lowercases to a string containing `'upgrade'` |
| `headers['sec-websocket-key']`     | Truthy                                        |
| `headers['sec-websocket-version']` | Exact string `'13'`                           |

### **Conditional fields**

| Field                                 | Required when                           |
| ------------------------------------- | --------------------------------------- |
| `headers.origin`                      | `options.allowedOrigins` is truthy      |
| `headers['sec-websocket-extensions']` | Needed only for compression negotiation |

> Warning
> Header key normalization is not performed by this module. Node HTTP normally supplies lowercase keys; custom adapters must normalize before calling.

---

## **8. HTTP Response Invariants**

### **8.1 Successful response without compression**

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

### **8.2 Successful response with compression**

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

### **8.3 Invalid method/header/key response**

```txt
HTTP/1.1 400 Bad Request
Connection: close

```

Return:

```js
null
```

### **8.4 Wrong or missing version response**

```txt
HTTP/1.1 426 Upgrade Required
Connection: close
Sec-WebSocket-Version: 13

```

Return:

```js
null
```

### **8.5 Rejected origin response**

```txt
HTTP/1.1 403 Forbidden
Connection: close

```

Return:

```js
null
```

---

## **9. Accept-Key Invariant**

The module computes `Sec-WebSocket-Accept` using:

```js
createHash('sha1')
  .update(clientKey + WS_MAGIC_STRING)
  .digest('base64');
```

Where:

```js
WS_MAGIC_STRING === '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'
```

### **Known sample**

For:

```txt
Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==
```

Expected accept value:

```txt
s3pPLMBiTxaQ9kYGzzhZRbK+xOo=
```

### **Regression test**

```js
assert.ok(socket.written.includes(
  'Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo='
));
```

> Warning
> The module checks only that the client key is truthy. It does not validate Base64 format or decoded length.

---

## **10. Version Invariant**

The module enforces:

```js
WS_VERSION === '13'
```

Every request with:

```js
headers['sec-websocket-version'] !== '13'
```

receives:

```txt
HTTP/1.1 426 Upgrade Required
Connection: close
Sec-WebSocket-Version: 13

```

### **Important cases**

| Request version                    | Result                                                   |
| ---------------------------------- | -------------------------------------------------------- |
| `'13'`                             | Passes version check                                     |
| `'8'`                              | `426 Upgrade Required`                                   |
| `'7'`                              | `426 Upgrade Required`                                   |
| `undefined`                        | `426 Upgrade Required`                                   |
| `13` as number in a custom adapter | Fails because comparison is strict against string `'13'` |

---

## **11. Origin Invariant**

Origin validation runs only when:

```js
options.allowedOrigins
```

is truthy.

Then the request must satisfy:

```js
origin && options.allowedOrigins.includes(origin)
```

### **Origin behavior table**

| `allowedOrigins`              | `Origin`                  | Result               |
| ----------------------------- | ------------------------- | -------------------- |
| `undefined`                   | missing                   | Origin check skipped |
| `null`                        | missing                   | Origin check skipped |
| `[]`                          | any value                 | `403 Forbidden`      |
| `['https://app.example.com']` | missing                   | `403 Forbidden`      |
| `['https://app.example.com']` | `https://app.example.com` | Passes               |
| `['https://app.example.com']` | `https://evil.example`    | `403 Forbidden`      |

### **Compatibility rule**

Do not document wildcard, regex, subdomain, or URL-normalized matching unless the source changes to implement it.

---

## **12. Compression Invariant**

Compression is accepted only when:

```js
options.compress &&
headers['sec-websocket-extensions'] &&
headers['sec-websocket-extensions'].includes('permessage-deflate')
```

### **Compression behavior table**

| Server option | Client extension header                      | Response extension                             | Return                 |
| ------------: | -------------------------------------------- | ---------------------------------------------- | ---------------------- |
|         Falsy | missing                                      | None                                           | `''`                   |
|         Falsy | `permessage-deflate`                         | None                                           | `''`                   |
|        Truthy | missing                                      | None                                           | `''`                   |
|        Truthy | `x-custom`                                   | None                                           | `''`                   |
|        Truthy | `permessage-deflate`                         | `Sec-WebSocket-Extensions: permessage-deflate` | `'permessage-deflate'` |
|        Truthy | `permessage-deflate; client_max_window_bits` | `Sec-WebSocket-Extensions: permessage-deflate` | `'permessage-deflate'` |

### **Not implemented**

| Feature                                  |                         Status |
| ---------------------------------------- | -----------------------------: |
| `server_no_context_takeover` negotiation |                Not implemented |
| `client_no_context_takeover` negotiation |                Not implemented |
| `server_max_window_bits` negotiation     |                Not implemented |
| `client_max_window_bits` negotiation     |                Not implemented |
| Multiple extension negotiation           |                Not implemented |
| Compression-level tuning                 | Not implemented in this module |
| Actual compression/decompression         | Not implemented in this module |

---

## **13. `head` Ownership Invariant**

`handleUpgrade()` accepts `head` but does not read or mutate it.

### **Correct handoff**

```js
const extensions = handleUpgrade(req, socket, head, options);

if (extensions === null) {
  return;
}

const ws = new WebSocketConnection(socket, head, extensions);
```

### **Compatibility rule**

`head` belongs to the connection layer after a successful handshake. Do not consume it in the handshake module unless the connection-layer handoff is redesigned deliberately.

---

## **14. Adjacent Module Handoff Invariant**

After success, callers pass the returned extension string into `WebSocketConnection`.

```js
const ws = new WebSocketConnection(socket, head, extensions);
```

The connection layer expects a string-like value because it checks:

```js
extensions.includes('permessage-deflate')
```

### **Handoff table**

| `handleUpgrade()` return | Connection effect                    |
| ------------------------ | ------------------------------------ |
| `''`                     | Compression not negotiated           |
| `'permessage-deflate'`   | Compression negotiated               |
| `null`                   | Caller must not construct connection |

### **Do not pass**

```js
true
false
{ extensions }
['permessage-deflate']
```

Pass the returned value unchanged.

---

## **15. Non-API Invariant**

The following symbols are internal and should remain undocumented as public API unless exported intentionally:

| Symbol                                                     | Role                                             |
| ---------------------------------------------------------- | ------------------------------------------------ |
| `generateAcceptKey(clientKey)`                             | Computes the accept key                          |
| `abortHandshake(socket, code, message, extraHeaders = {})` | Writes HTTP failure response and destroys socket |

### **Documentation rule**

They may be documented as internal machinery, but not as stable importable APIs.

---

## **16. Invariant-Based Regression Matrix**

| Invariant                        | Test input                                     | Expected result                                              |
| -------------------------------- | ---------------------------------------------- | ------------------------------------------------------------ |
| Success return is `''`           | Valid request, no compression                  | Return `''`, write `101`                                     |
| Compression return is string     | Valid request, compression offered and enabled | Return `'permessage-deflate'`                                |
| Failure return is `null`         | Invalid method                                 | Return `null`                                                |
| Socket sanity writes no response | `socket.writable = false`                      | Return `null`, no written data                               |
| `400` status stable              | Missing `Upgrade`                              | Write `HTTP/1.1 400 Bad Request`                             |
| `426` status stable              | Missing version                                | Write `HTTP/1.1 426 Upgrade Required`                        |
| Version hint stable              | Wrong version                                  | Include `Sec-WebSocket-Version: 13`                          |
| `403` status stable              | Disallowed origin                              | Write `HTTP/1.1 403 Forbidden`                               |
| Origin exact match               | Origin differs by scheme/host/port             | Reject unless exact value is listed                          |
| Key presence only                | Key is `'abc'`                                 | Still reaches success if other checks pass                   |
| No subprotocol                   | Client sends `Sec-WebSocket-Protocol`          | Response does not include subprotocol                        |
| No custom success headers        | Options contain custom fields                  | Response contains only fixed headers plus optional extension |

---

## **17. Maintainer Compatibility Checklist**

Before changing `handshake.js`, verify each answer remains “yes” unless the change is intentionally breaking.

| Question                                                      | Must remain true? |
| ------------------------------------------------------------- | ----------------: |
| Does failure return `null`?                                   |                 ✅ |
| Does success without extensions return `''`?                  |                 ✅ |
| Does accepted compression return `'permessage-deflate'`?      |                 ✅ |
| Does success keep the socket open?                            |                 ✅ |
| Do HTTP failure paths close/destroy the socket?               |                 ✅ |
| Does socket sanity failure skip HTTP response?                |                 ✅ |
| Is version still strict string `'13'`?                        |                 ✅ |
| Does wrong version still include `Sec-WebSocket-Version: 13`? |                 ✅ |
| Is origin validation still opt-in?                            |                 ✅ |
| Is origin matching still source-documented accurately?        |                 ✅ |
| Is compression still source-documented accurately?            |                 ✅ |
| Does the module still avoid processing `head`?                |                 ✅ |
| Are internal helpers still internal?                          |                 ✅ |
| Are unsupported APIs still not documented?                    |                 ✅ |

---

## **18. Integrator Handoff Checklist**

Before using `handleUpgrade()` in an application:

| Check                   | Required action                                             |
| ----------------------- | ----------------------------------------------------------- |
| Route policy            | Filter route/path before calling if needed.                 |
| Origin policy           | Pass exact `allowedOrigins` for browser-facing deployments. |
| Auth policy             | Authenticate before handshake if HTTP rejection is desired. |
| TLS policy              | Use HTTPS server, reverse proxy, or infrastructure TLS.     |
| Rate limits             | Apply before or around the upgrade handler.                 |
| Compression             | Set `compress: true` only when desired.                     |
| Failure check           | Use `extensions === null`.                                  |
| Connection construction | Construct `WebSocketConnection` only after success.         |
| Extension handoff       | Pass returned string unchanged.                             |
| Head handoff            | Pass original `head` unchanged.                             |
| Logging                 | Avoid sensitive query strings, cookies, and auth headers.   |

---

## **19. Documentation Consistency Checklist**

When updating docs for this module, confirm:

| Statement type     | Required standard                                                         |
| ------------------ | ------------------------------------------------------------------------- |
| Public API claims  | Must refer only to `handleUpgrade()`                                      |
| Option claims      | Must mention only `allowedOrigins` and `compress` for this module         |
| Failure behavior   | Must include `400`, `426`, `403`, and socket sanity destroy path          |
| Success behavior   | Must include `101`, accept key, optional extension header                 |
| Compression claims | Must state minimal `permessage-deflate` acceptance only                   |
| Origin claims      | Must state opt-in exact `.includes()` behavior                            |
| Security claims    | Must not claim authentication, TLS, rate limiting, or subprotocol support |
| Integration claims | Must state callers construct `WebSocketConnection` after success          |
| Internal helpers   | Must be marked internal                                                   |
| Uncertainty        | Must be marked only when source does not prove behavior                   |

---

## **20. Chapter 18 Summary**

The compatibility surface of `handshake.js` is small but strict. The key invariants are: one public export, `null` for failure, `''` for no-extension success, `'permessage-deflate'` for compression success, fixed HTTP response shapes, strict version `13`, opt-in exact origin allowlisting, minimal compression acceptance, no subprotocol handling, no authentication, no TLS, no `head` processing, and no connection construction. Preserving these invariants keeps direct callers, router skin integration, realtime engine integration, connection-layer compression detection, and production tests aligned with the actual source.

Reply: “Begin Chapter 19” to continue.
