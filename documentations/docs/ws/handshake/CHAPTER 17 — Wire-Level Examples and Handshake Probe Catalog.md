# **RawNode WebSocket — src/ws/core/handshake.js Documentation**

## **CHAPTER 17 — Wire-Level Examples and Handshake Probe Catalog**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Chapter Scope**

This chapter documents observable wire-level behavior for `src/ws/core/handshake.js`: request shapes, response shapes, return values, and socket side effects for common handshake probes.

The module’s public API remains:

```js
handleUpgrade(req, socket, head, options = {}) → string | null
```

It validates a Node-style HTTP Upgrade request, writes an HTTP response directly to the socket, and returns one of:

| Return value           | Meaning                                            |
| ---------------------- | -------------------------------------------------- |
| `null`                 | Handshake failed.                                  |
| `''`                   | Handshake succeeded without negotiated extensions. |
| `'permessage-deflate'` | Handshake succeeded with accepted compression.     |

> ⚠️ Needs verification
> Some earlier uploaded files are no longer available through the searchable upload index. This chapter is based on the local source snapshot available in the workspace. Re-upload the files when they need to be loaded again through file search.

---

## **2. Wire-Level Mental Model**

`handshake.js` receives a parsed Node request object, not a raw HTTP string. Wire examples in this chapter show what a client or probe tool sends before Node converts the request into:

```js
req.method
req.headers
socket
head
```

The module then performs this sequence:

```txt
Raw TCP HTTP Upgrade bytes
        |
        v
Node HTTP server parses request
        |
        v
server.on('upgrade', (req, socket, head) => ...)
        |
        v
handleUpgrade(req, socket, head, options)
        |
        +-- failure --> HTTP 400 / 426 / 403 or direct destroy
        |
        +-- success --> HTTP 101 Switching Protocols
```

> ✅ Confirmed
> `handleUpgrade()` itself does not parse the raw HTTP request. It reads the already-parsed `req.method` and `req.headers`.

---

## **3. Probe Result Reference**

| Probe                                   | Expected response                                         | Return value           | Socket behavior                       |
| --------------------------------------- | --------------------------------------------------------- | ---------------------- | ------------------------------------- |
| Valid minimal upgrade                   | `101 Switching Protocols`                                 | `''`                   | `socket.write(...)`                   |
| Valid upgrade with compression accepted | `101 Switching Protocols` plus `Sec-WebSocket-Extensions` | `'permessage-deflate'` | `socket.write(...)`                   |
| Non-`GET` method                        | `400 Bad Request`                                         | `null`                 | `socket.end(...)`, `socket.destroy()` |
| Missing `Upgrade`                       | `400 Bad Request`                                         | `null`                 | `socket.end(...)`, `socket.destroy()` |
| Invalid `Upgrade`                       | `400 Bad Request`                                         | `null`                 | `socket.end(...)`, `socket.destroy()` |
| Missing `Connection`                    | `400 Bad Request`                                         | `null`                 | `socket.end(...)`, `socket.destroy()` |
| `Connection` without `upgrade`          | `400 Bad Request`                                         | `null`                 | `socket.end(...)`, `socket.destroy()` |
| Missing `Sec-WebSocket-Key`             | `400 Bad Request`                                         | `null`                 | `socket.end(...)`, `socket.destroy()` |
| Missing or wrong version                | `426 Upgrade Required`                                    | `null`                 | `socket.end(...)`, `socket.destroy()` |
| Missing origin with allowlist           | `403 Forbidden`                                           | `null`                 | `socket.end(...)`, `socket.destroy()` |
| Disallowed origin                       | `403 Forbidden`                                           | `null`                 | `socket.end(...)`, `socket.destroy()` |
| Socket not readable/writable            | No HTTP response                                          | `null`                 | `socket.destroy()`                    |

---

## **4. Probe 1 — Valid Minimal Upgrade**

### **Request**

```txt
GET /ws HTTP/1.1
Host: localhost:3000
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==
Sec-WebSocket-Version: 13

```

### **Required parsed values**

```js
req.method === 'GET'

req.headers.upgrade === 'websocket'
req.headers.connection === 'Upgrade'
req.headers['sec-websocket-key'] === 'dGhlIHNhbXBsZSBub25jZQ=='
req.headers['sec-websocket-version'] === '13'
```

### **Expected response**

```txt
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=

```

### **Expected return**

```js
''
```

### **Why this succeeds**

| Check                                          | Result                    |
| ---------------------------------------------- | ------------------------- |
| Socket readable/writable                       | Passes                    |
| Method is `GET`                                | Passes                    |
| `Upgrade` lowercases to `websocket`            | Passes                    |
| `Connection` lowercases and includes `upgrade` | Passes                    |
| Key is truthy                                  | Passes                    |
| Version equals `WS_VERSION`                    | Passes                    |
| Origin allowlist                               | Skipped unless configured |
| Compression                                    | Not negotiated            |

---

## **5. Probe 2 — Valid Upgrade With Origin Allowlist**

### **Options**

```js
{
  allowedOrigins: ['https://app.example.com']
}
```

### **Request**

```txt
GET /ws HTTP/1.1
Host: localhost:3000
Origin: https://app.example.com
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==
Sec-WebSocket-Version: 13

```

### **Expected response**

```txt
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=

```

### **Expected return**

```js
''
```

### **Why this succeeds**

The origin value is present and exactly included in `options.allowedOrigins`.

```js
options.allowedOrigins.includes('https://app.example.com') === true
```

---

## **6. Probe 3 — Compression Accepted**

### **Options**

```js
{
  compress: true
}
```

### **Request**

```txt
GET /ws HTTP/1.1
Host: localhost:3000
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==
Sec-WebSocket-Version: 13
Sec-WebSocket-Extensions: permessage-deflate; client_max_window_bits

```

### **Expected response**

```txt
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=
Sec-WebSocket-Extensions: permessage-deflate

```

### **Expected return**

```js
'permessage-deflate'
```

### **Why this succeeds**

The module checks only:

```js
options.compress &&
headers['sec-websocket-extensions'] &&
headers['sec-websocket-extensions'].includes('permessage-deflate')
```

It does not preserve `client_max_window_bits` or negotiate any RFC 7692 parameters.

---

## **7. Probe 4 — Compression Offered but Server Disabled**

### **Options**

```js
{
  compress: false
}
```

### **Request**

```txt
GET /ws HTTP/1.1
Host: localhost:3000
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==
Sec-WebSocket-Version: 13
Sec-WebSocket-Extensions: permessage-deflate

```

### **Expected response**

```txt
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=

```

### **Expected return**

```js
''
```

### **Why this succeeds without compression**

A client offer alone is not enough. The server option must also be truthy.

---

## **8. Probe 5 — Non-`GET` Method**

### **Request**

```txt
POST /ws HTTP/1.1
Host: localhost:3000
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==
Sec-WebSocket-Version: 13

```

### **Expected response**

```txt
HTTP/1.1 400 Bad Request
Connection: close

```

### **Expected return**

```js
null
```

### **Why this fails**

The method check is exact:

```js
req.method !== 'GET'
```

`'POST'` fails. So does lowercase `'get'` in fake or adapter-provided request objects.

---

## **9. Probe 6 — Missing `Upgrade` Header**

### **Request**

```txt
GET /ws HTTP/1.1
Host: localhost:3000
Connection: Upgrade
Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==
Sec-WebSocket-Version: 13

```

### **Expected response**

```txt
HTTP/1.1 400 Bad Request
Connection: close

```

### **Expected return**

```js
null
```

### **Why this fails**

The module checks:

```js
!upgrade || upgrade.toLowerCase() !== 'websocket'
```

Missing `upgrade` triggers the `400 Bad Request` path.

---

## **10. Probe 7 — Invalid `Upgrade` Header**

### **Request**

```txt
GET /ws HTTP/1.1
Host: localhost:3000
Upgrade: h2c
Connection: Upgrade
Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==
Sec-WebSocket-Version: 13

```

### **Expected response**

```txt
HTTP/1.1 400 Bad Request
Connection: close

```

### **Expected return**

```js
null
```

### **Why this fails**

The only accepted upgrade value is one that lowercases to:

```txt
websocket
```

---

## **11. Probe 8 — Missing `Connection` Header**

### **Request**

```txt
GET /ws HTTP/1.1
Host: localhost:3000
Upgrade: websocket
Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==
Sec-WebSocket-Version: 13

```

### **Expected response**

```txt
HTTP/1.1 400 Bad Request
Connection: close

```

### **Expected return**

```js
null
```

### **Why this fails**

The module checks:

```js
!connection || !connection.toLowerCase().includes('upgrade')
```

A missing `connection` header triggers the `400 Bad Request` path.

---

## **12. Probe 9 — `Connection` Without `upgrade`**

### **Request**

```txt
GET /ws HTTP/1.1
Host: localhost:3000
Upgrade: websocket
Connection: keep-alive
Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==
Sec-WebSocket-Version: 13

```

### **Expected response**

```txt
HTTP/1.1 400 Bad Request
Connection: close

```

### **Expected return**

```js
null
```

### **Why this fails**

The module lowercases the `Connection` value and requires the substring:

```txt
upgrade
```

`keep-alive` does not include that substring.

---

## **13. Probe 10 — Missing `Sec-WebSocket-Key`**

### **Request**

```txt
GET /ws HTTP/1.1
Host: localhost:3000
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Version: 13

```

### **Expected response**

```txt
HTTP/1.1 400 Bad Request
Connection: close

```

### **Expected return**

```js
null
```

### **Why this fails**

The key must be truthy:

```js
!key
```

> Warning
> The module checks key presence only. It does not validate Base64 format or decoded byte length.

---

## **14. Probe 11 — Non-Standard but Truthy Key**

### **Request**

```txt
GET /ws HTTP/1.1
Host: localhost:3000
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Key: abc
Sec-WebSocket-Version: 13

```

### **Expected response**

```txt
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: <computed from "abc" + WS_MAGIC_STRING>

```

### **Expected return**

```js
''
```

### **Why this succeeds**

The module does not decode or validate the key. It only checks that the key is truthy, then computes:

```js
createHash('sha1')
  .update(clientKey + WS_MAGIC_STRING)
  .digest('base64')
```

---

## **15. Probe 12 — Missing WebSocket Version**

### **Request**

```txt
GET /ws HTTP/1.1
Host: localhost:3000
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==

```

### **Expected response**

```txt
HTTP/1.1 426 Upgrade Required
Connection: close
Sec-WebSocket-Version: 13

```

### **Expected return**

```js
null
```

### **Why this fails**

The module compares:

```js
version !== WS_VERSION
```

With a missing header:

```js
undefined !== '13'
```

so the request fails with `426 Upgrade Required`.

---

## **16. Probe 13 — Wrong WebSocket Version**

### **Request**

```txt
GET /ws HTTP/1.1
Host: localhost:3000
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==
Sec-WebSocket-Version: 8

```

### **Expected response**

```txt
HTTP/1.1 426 Upgrade Required
Connection: close
Sec-WebSocket-Version: 13

```

### **Expected return**

```js
null
```

### **Why this fails**

`WS_VERSION` is the strict string:

```js
'13'
```

The module does not accept version `8`, `7`, `12`, or any missing value.

---

## **17. Probe 14 — Missing Origin With Allowlist Enabled**

### **Options**

```js
{
  allowedOrigins: ['https://app.example.com']
}
```

### **Request**

```txt
GET /ws HTTP/1.1
Host: localhost:3000
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==
Sec-WebSocket-Version: 13

```

### **Expected response**

```txt
HTTP/1.1 403 Forbidden
Connection: close

```

### **Expected return**

```js
null
```

### **Why this fails**

When `allowedOrigins` is truthy, missing `origin` is rejected:

```js
if (!origin || !options.allowedOrigins.includes(origin)) {
  abortHandshake(socket, 403, 'Forbidden');
  return null;
}
```

---

## **18. Probe 15 — Disallowed Origin**

### **Options**

```js
{
  allowedOrigins: ['https://app.example.com']
}
```

### **Request**

```txt
GET /ws HTTP/1.1
Host: localhost:3000
Origin: https://evil.example
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==
Sec-WebSocket-Version: 13

```

### **Expected response**

```txt
HTTP/1.1 403 Forbidden
Connection: close

```

### **Expected return**

```js
null
```

### **Why this fails**

The comparison is exact array inclusion:

```js
['https://app.example.com'].includes('https://evil.example') === false
```

---

## **19. Probe 16 — Empty Origin Allowlist**

### **Options**

```js
{
  allowedOrigins: []
}
```

### **Request**

```txt
GET /ws HTTP/1.1
Host: localhost:3000
Origin: https://app.example.com
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==
Sec-WebSocket-Version: 13

```

### **Expected response**

```txt
HTTP/1.1 403 Forbidden
Connection: close

```

### **Expected return**

```js
null
```

### **Why this fails**

An empty array is truthy, so origin validation is enabled. No origin can be included in an empty array.

```js
[].includes('https://app.example.com') === false
```

---

## **20. Probe 17 — Compression Header Case Mismatch**

### **Options**

```js
{
  compress: true
}
```

### **Request**

```txt
GET /ws HTTP/1.1
Host: localhost:3000
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==
Sec-WebSocket-Version: 13
Sec-WebSocket-Extensions: Permessage-Deflate

```

### **Expected response**

```txt
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=

```

### **Expected return**

```js
''
```

### **Why compression is not accepted**

The source checks the lowercase substring exactly:

```js
headers['sec-websocket-extensions'].includes('permessage-deflate')
```

`'Permessage-Deflate'` does not include `'permessage-deflate'` under JavaScript’s case-sensitive string matching.

---

## **21. Probe 18 — Socket Not Writable**

### **Parsed test setup**

```js
const socket = {
  readable: true,
  writable: false,
  destroy() {
    this.destroyed = true;
  }
};
```

### **Expected response**

No HTTP response is written.

### **Expected return**

```js
null
```

### **Expected socket side effect**

```js
socket.destroy()
```

### **Why this fails**

The module checks socket state before reading headers:

```js
if (!socket.readable || !socket.writable) {
  socket.destroy();
  return null;
}
```

---

## **22. Raw TCP Probe Client**

The following probe sends a raw WebSocket upgrade request to a local server. It is useful for inspecting wire-level responses from a deployment that calls `handleUpgrade()`.

```js
// tools/probe-handshake.mjs
import net from 'node:net';

const host = '127.0.0.1';
const port = 3000;

const request = [
  'GET /ws HTTP/1.1',
  'Host: localhost:3000',
  'Upgrade: websocket',
  'Connection: Upgrade',
  'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
  'Sec-WebSocket-Version: 13',
  '',
  ''
].join('\r\n');

const socket = net.createConnection({ host, port }, () => {
  socket.write(request);
});

socket.on('data', (chunk) => {
  console.log(chunk.toString('utf8'));
  socket.destroy();
});

socket.on('error', (error) => {
  console.error(error);
});
```

### **Expected output for a valid no-compression handshake**

```txt
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=

```

---

## **23. Raw TCP Compression Probe**

```js
// tools/probe-handshake-compress.mjs
import net from 'node:net';

const request = [
  'GET /ws HTTP/1.1',
  'Host: localhost:3000',
  'Upgrade: websocket',
  'Connection: Upgrade',
  'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
  'Sec-WebSocket-Version: 13',
  'Sec-WebSocket-Extensions: permessage-deflate; client_max_window_bits',
  '',
  ''
].join('\r\n');

const socket = net.createConnection({ host: '127.0.0.1', port: 3000 }, () => {
  socket.write(request);
});

socket.on('data', (chunk) => {
  console.log(chunk.toString('utf8'));
  socket.destroy();
});
```

### **Expected output when the server passes `{ compress: true }`**

```txt
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=
Sec-WebSocket-Extensions: permessage-deflate

```

### **Expected output when compression is disabled**

```txt
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=

```

---

## **24. Raw TCP Rejection Probe**

```js
// tools/probe-handshake-wrong-version.mjs
import net from 'node:net';

const request = [
  'GET /ws HTTP/1.1',
  'Host: localhost:3000',
  'Upgrade: websocket',
  'Connection: Upgrade',
  'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
  'Sec-WebSocket-Version: 8',
  '',
  ''
].join('\r\n');

const socket = net.createConnection({ host: '127.0.0.1', port: 3000 }, () => {
  socket.write(request);
});

socket.on('data', (chunk) => {
  console.log(chunk.toString('utf8'));
});

socket.on('close', () => {
  console.log('socket closed');
});
```

### **Expected output**

```txt
HTTP/1.1 426 Upgrade Required
Connection: close
Sec-WebSocket-Version: 13

```

---

## **25. Probe Catalog as Automated Unit Cases**

| Test case                | Request mutation               | Options                     | Expected                                                   |
| ------------------------ | ------------------------------ | --------------------------- | ---------------------------------------------------------- |
| `valid-minimal`          | None                           | `{}`                        | Return `''`, write `101`.                                  |
| `valid-origin`           | Add allowed `origin`           | `{ allowedOrigins: [...] }` | Return `''`, write `101`.                                  |
| `valid-compress`         | Add `permessage-deflate` offer | `{ compress: true }`        | Return `'permessage-deflate'`, write `101` plus extension. |
| `post-method`            | `method: 'POST'`               | `{}`                        | Return `null`, write `400`.                                |
| `lowercase-method`       | `method: 'get'`                | `{}`                        | Return `null`, write `400`.                                |
| `missing-upgrade`        | Delete `upgrade`               | `{}`                        | Return `null`, write `400`.                                |
| `bad-upgrade`            | `upgrade: 'h2c'`               | `{}`                        | Return `null`, write `400`.                                |
| `missing-connection`     | Delete `connection`            | `{}`                        | Return `null`, write `400`.                                |
| `connection-no-upgrade`  | `connection: 'keep-alive'`     | `{}`                        | Return `null`, write `400`.                                |
| `missing-key`            | Delete `sec-websocket-key`     | `{}`                        | Return `null`, write `400`.                                |
| `bad-version`            | `version: '8'`                 | `{}`                        | Return `null`, write `426`.                                |
| `missing-version`        | Delete version                 | `{}`                        | Return `null`, write `426`.                                |
| `missing-origin`         | No origin                      | `{ allowedOrigins: [...] }` | Return `null`, write `403`.                                |
| `bad-origin`             | Disallowed origin              | `{ allowedOrigins: [...] }` | Return `null`, write `403`.                                |
| `empty-origin-list`      | Any origin                     | `{ allowedOrigins: [] }`    | Return `null`, write `403`.                                |
| `compress-disabled`      | Add extension offer            | `{ compress: false }`       | Return `''`, no extension response.                        |
| `compress-case-mismatch` | `Permessage-Deflate`           | `{ compress: true }`        | Return `''`, no extension response.                        |
| `socket-unreadable`      | `socket.readable = false`      | Any                         | Return `null`, no HTTP response.                           |
| `socket-unwritable`      | `socket.writable = false`      | Any                         | Return `null`, no HTTP response.                           |

---

## **26. Response Classification Table**

Use this table to classify what happened from the first response line.

| First line                         | Classification                                              | Next diagnostic step                                           |
| ---------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------- |
| `HTTP/1.1 101 Switching Protocols` | Successful handshake                                        | Check returned extension string and connection construction.   |
| `HTTP/1.1 400 Bad Request`         | Method/header/key validation failure                        | Check `GET`, `Upgrade`, `Connection`, and `Sec-WebSocket-Key`. |
| `HTTP/1.1 426 Upgrade Required`    | Version validation failure                                  | Check `Sec-WebSocket-Version`. It must be `13`.                |
| `HTTP/1.1 403 Forbidden`           | Origin allowlist failure                                    | Check `Origin` and `allowedOrigins`.                           |
| No response                        | Socket sanity failure or connection aborted before response | Check socket state and network/proxy behavior.                 |

---

## **27. Wire-Level Gotchas**

| Gotcha                                       | Explanation                                                                                                |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `''` is not visible on the wire              | It is the JavaScript return value after a successful no-extension response.                                |
| `null` is not visible on the wire            | It is the JavaScript return value after failure. The wire response may be `400`, `426`, `403`, or nothing. |
| `head` is not visible in the response        | It contains bytes after the HTTP upgrade boundary and belongs to the connection layer.                     |
| Compression may not appear even when offered | The server must pass a truthy `compress` option.                                                           |
| Origin is exact-match only                   | `https://app.example.com` is not automatically equivalent to other schemes, ports, or subdomains.          |
| Subprotocols never appear                    | This module does not write `Sec-WebSocket-Protocol`.                                                       |
| Custom success headers never appear          | This module has no custom success header option.                                                           |
| Key shape is not deeply validated            | Any truthy key reaches accept-key generation after other checks pass.                                      |

---

## **28. Chapter 17 Summary**

Wire-level behavior for `handshake.js` is deterministic. Valid upgrade requests receive `HTTP/1.1 101 Switching Protocols`; successful no-extension upgrades return `''`; successful compression negotiation returns `'permessage-deflate'`; invalid method/header/key requests receive `400 Bad Request`; wrong or missing versions receive `426 Upgrade Required` with `Sec-WebSocket-Version: 13`; rejected origins receive `403 Forbidden`; and unusable sockets are destroyed without an HTTP response. The module never writes subprotocol headers, never adds custom success headers, never processes `head`, and never constructs `WebSocketConnection`. Callers must classify failure by `extensions === null`, pass successful extension strings unchanged, and forward the original `head` buffer to the connection layer.

Reply: “Begin Chapter 18” to continue.
