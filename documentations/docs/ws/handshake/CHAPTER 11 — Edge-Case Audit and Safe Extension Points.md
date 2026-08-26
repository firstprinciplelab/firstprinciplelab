# **RawNode WebSocket — src/ws/core/handshake.js Documentation**

## **CHAPTER 11 — Edge-Case Audit and Safe Extension Points**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Chapter Scope**

This supplemental chapter audits the edge cases and safe extension boundaries of `src/ws/core/handshake.js`.

It does **not** introduce new public APIs. The module still exposes only `handleUpgrade(req, socket, head, options = {})`, while `generateAcceptKey()` and `abortHandshake()` remain internal helpers. The function validates a Node-style HTTP Upgrade request, writes either a failure response or a `101 Switching Protocols` response, optionally accepts `permessage-deflate`, and returns `null`, `''`, or `'permessage-deflate'`. 

---

## **2. Stability Contract Recap**

| Contract                                          | Stable for callers? | Notes                                        |
| ------------------------------------------------- | ------------------: | -------------------------------------------- |
| `handleUpgrade()` export                          |               ✅ Yes | The only public export in `handshake.js`.    |
| `options.allowedOrigins`                          |               ✅ Yes | Read by this module when truthy.             |
| `options.compress`                                |               ✅ Yes | Read by this module when truthy.             |
| `null` failure return                             |               ✅ Yes | All explicit failure paths return `null`.    |
| `''` no-extension success return                  |               ✅ Yes | Successful upgrade without compression.      |
| `'permessage-deflate'` compression success return |               ✅ Yes | Successful upgrade with accepted extension.  |
| `generateAcceptKey()`                             |                ❌ No | Internal helper only.                        |
| `abortHandshake()`                                |                ❌ No | Internal helper only.                        |
| Response header customization                     |                ❌ No | Not implemented in this module.              |
| Subprotocol negotiation                           |                ❌ No | No `Sec-WebSocket-Protocol` handling exists. |

> Warning
> Maintaining caller compatibility means preserving the exact difference between `null` and `''`. `null` means failure; `''` means success without negotiated extensions.

---

## **3. Edge-Case Taxonomy**

`handshake.js` is intentionally small, but its behavior depends on several assumptions about the objects passed to it.

| Edge-case group          | Risk type                             | Source behavior                                                           |
| ------------------------ | ------------------------------------- | ------------------------------------------------------------------------- |
| Socket shape             | Runtime failure or immediate destroy  | Reads `readable` / `writable`; calls `write()`, `end()`, `destroy()`.     |
| Request shape            | Runtime failure                       | Reads `req.method` and `req.headers`.                                     |
| Header value shape       | Runtime failure                       | Calls `.toLowerCase()` on `upgrade` and `connection`.                     |
| Origin option shape      | Runtime failure or unintended match   | Calls `options.allowedOrigins.includes(origin)`.                          |
| Compression header shape | Runtime failure or missed negotiation | Calls `.includes('permessage-deflate')`.                                  |
| Failure socket lifecycle | Response may not be reusable          | Calls `socket.end(response)` and then `socket.destroy()`.                 |
| Success socket lifecycle | Caller must continue setup            | Writes `101`, but does not create connection object.                      |
| Extension string         | Later connection behavior             | `WebSocketConnection` calls `extensions.includes('permessage-deflate')`.  |

---

## **4. Socket Edge Cases**

### **4.1 Socket not readable or not writable**

The first runtime branch is:

```js
if (!socket.readable || !socket.writable) {
  socket.destroy();
  return null;
}
```

Confirmed behavior:

| Socket state     | Behavior                          |
| ---------------- | --------------------------------- |
| `readable` falsy | `socket.destroy()`, return `null` |
| `writable` falsy | `socket.destroy()`, return `null` |
| both truthy      | Continue validation               |

No HTTP failure response is written on this path. 

### **4.2 Socket missing methods**

The module assumes the socket has these methods:

```js
socket.write(...)
socket.end(...)
socket.destroy()
```

| Missing method | Path that can fail                               |
| -------------- | ------------------------------------------------ |
| `destroy()`    | Socket sanity failure and all HTTP failure paths |
| `end()`        | HTTP failure paths                               |
| `write()`      | Successful handshake path                        |

> Warning
> Test doubles must include all three methods even if a specific test expects only success or only failure.

---

## **5. Request Object Edge Cases**

The function assumes a Node HTTP upgrade request shape:

```js
req.method
req.headers
```

It does not guard against `req` or `req.headers` being missing.

### **Adapter risk**

If a custom server adapter calls `handleUpgrade()` with a non-Node request object, the following can fail before any HTTP response is produced:

```js
const headers = req.headers;
const upgrade = headers.upgrade;
```

### **Safe adapter pattern**

```js
function toNodeUpgradeShape(input) {
  return {
    method: String(input.method || '').toUpperCase(),
    url: input.url || '/',
    headers: normalizeHeaderObject(input.headers || {})
  };
}

function normalizeHeaderObject(headers) {
  const out = {};

  for (const [key, value] of Object.entries(headers)) {
    out[String(key).toLowerCase()] = Array.isArray(value)
      ? value.join(', ')
      : String(value);
  }

  return out;
}
```

This wrapper is not part of `handshake.js`; it is a caller-side adapter pattern for nonstandard request sources.

---

## **6. Header Value Edge Cases**

### **6.1 `Upgrade` and `Connection` must be string-like**

The module calls:

```js
upgrade.toLowerCase()
connection.toLowerCase()
```

If either value is present but not string-like, the function can throw.

| Header value | Behavior                                               |
| ------------ | ------------------------------------------------------ |
| Missing      | Clean `400 Bad Request`                                |
| String       | Validated normally                                     |
| Array        | Can throw because arrays do not have `.toLowerCase()`  |
| Object       | Can throw because objects do not have `.toLowerCase()` |

### **6.2 Header keys are expected to be lowercase**

The code reads:

```js
headers.upgrade
headers.connection
headers['sec-websocket-key']
headers['sec-websocket-version']
headers.origin
headers['sec-websocket-extensions']
```

Node HTTP normally exposes lowercase header keys. Custom adapters should normalize header names before calling `handleUpgrade()`.

---

## **7. Method Edge Cases**

The method check is exact:

```js
req.method !== 'GET'
```

| Method value | Result              |
| ------------ | ------------------- |
| `'GET'`      | Passes method check |
| `'get'`      | `400 Bad Request`   |
| `'POST'`     | `400 Bad Request`   |
| missing      | `400 Bad Request`   |

> Note
> There is no `.toUpperCase()` normalization inside this module.

---

## **8. Origin Allowlist Edge Cases**

Origin validation is opt-in:

```js
if (options.allowedOrigins) {
  if (!origin || !options.allowedOrigins.includes(origin)) {
    abortHandshake(socket, 403, 'Forbidden');
    return null;
  }
}
```



### **8.1 Empty array rejects all origins**

```js
allowedOrigins: []
```

An empty array is truthy, so validation is enabled. Since no origin can be included in an empty array, every request fails with:

```txt
HTTP/1.1 403 Forbidden
Connection: close

```

### **8.2 String allowlists are fragile**

A string has `.includes()`, so this technically works at runtime:

```js
allowedOrigins: 'https://app.example.com'
```

But string `.includes()` performs substring matching, not origin-list matching.

| Origin                    | String `.includes()` result |
| ------------------------- | --------------------------: |
| `https://app.example.com` |                      `true` |
| `app.example.com`         |                      `true` |
| `https://evil.example`    |                     `false` |

> Warning
> Use an array for `allowedOrigins`. A string may unintentionally allow substring matches.

### **8.3 `Set` is not compatible as-is**

```js
allowedOrigins: new Set(['https://app.example.com'])
```

A `Set` has `.has()`, not `.includes()`. Passing a `Set` directly can throw.

### **8.4 Exact origin comparison**

With array input, matching is exact:

```js
['https://app.example.com'].includes(origin)
```

These values are not equivalent to the code:

```txt
https://app.example.com
https://app.example.com/
http://app.example.com
https://app.example.com:443
https://www.app.example.com
```

---

## **9. Safe Origin Normalization Wrapper**

Use a caller-side normalizer when configuration comes from environment variables, user input, or a config file.

```js
function normalizeAllowedOrigins(value) {
  if (Array.isArray(value)) {
    return value.filter((origin) => (
      typeof origin === 'string' &&
      origin.length > 0
    ));
  }

  if (typeof value === 'string') {
    return value
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean);
  }

  return null;
}

const handshakeOptions = {
  allowedOrigins: normalizeAllowedOrigins(process.env.WS_ALLOWED_ORIGINS),
  compress: process.env.WS_COMPRESS === 'true'
};
```

### **Why this wrapper is safer**

| Risk                           | Wrapper effect                           |
| ------------------------------ | ---------------------------------------- |
| `allowedOrigins: true`         | Converts to `null` instead of throwing   |
| comma-separated env string     | Converts to array                        |
| empty entries                  | Removes them                             |
| accidental substring allowlist | Avoids raw string `.includes()` matching |
| `compress: 'false'`            | Converts to boolean `false`              |

---

## **10. Compression Edge Cases**

Compression is accepted only when all three conditions are true:

```js
options.compress
headers['sec-websocket-extensions']
headers['sec-websocket-extensions'].includes('permessage-deflate')
```



### **10.1 Case-sensitive extension check**

The code checks for the lowercase substring:

```txt
permessage-deflate
```

| Client extension header                      |               Accepted by this code? |
| -------------------------------------------- | -----------------------------------: |
| `permessage-deflate`                         |                                ✅ Yes |
| `permessage-deflate; client_max_window_bits` |                                ✅ Yes |
| `x-custom, permessage-deflate`               |                                ✅ Yes |
| `Permessage-Deflate`                         | ❌ No, based on exact source behavior |
| missing                                      |                                 ❌ No |

### **10.2 Substring match, not parser**

Because the code uses `.includes('permessage-deflate')`, it does not parse structured extension tokens. It does not validate separators, parameter names, parameter values, duplicates, or extension order.

### **10.3 Compression option is truthiness-based**

| `compress` value | Effect                                                   |
| ---------------- | -------------------------------------------------------- |
| `true`           | Enables negotiation check                                |
| `false`          | Disables negotiation                                     |
| `'false'`        | Enables negotiation because non-empty strings are truthy |
| `1`              | Enables negotiation                                      |
| `0`              | Disables negotiation                                     |

> Warning
> Normalize `compress` to a boolean before passing runtime configuration into `handleUpgrade()`.

---

## **11. Response Construction Edge Cases**

### **11.1 Success response is fixed**

On success, the response header array begins with:

```js
[
  'HTTP/1.1 101 Switching Protocols',
  'Upgrade: websocket',
  'Connection: Upgrade',
  `Sec-WebSocket-Accept: ${acceptKey}`
]
```

Compression may add:

```txt
Sec-WebSocket-Extensions: permessage-deflate
```

No other success headers are supported by this module. 

### **11.2 No custom success headers**

These are not read:

```js
options.headers
options.responseHeaders
options.protocols
options.subprotocol
```

### **11.3 No response body**

The module pushes a final blank line and writes the joined header string:

```js
responseHeaders.push('\r\n');
socket.write(responseHeaders.join('\r\n'));
```

This creates a headers-only `101` response.

---

## **12. Failure Response Edge Cases**

All HTTP-level failures use:

```js
abortHandshake(socket, code, message, extraHeaders = {})
```

The helper builds a response containing:

```txt
Connection: close
```

then calls:

```js
socket.end(response);
socket.destroy();
```



### **Failure response table**

| Failure                   | Status                 | Extra headers               |
| ------------------------- | ---------------------- | --------------------------- |
| Invalid method/header/key | `400 Bad Request`      | None                        |
| Wrong version             | `426 Upgrade Required` | `Sec-WebSocket-Version: 13` |
| Rejected origin           | `403 Forbidden`        | None                        |
| Socket sanity failure     | No HTTP response       | None                        |

### **Operational implication**

The failure response is best-effort. The module immediately calls `destroy()` after `end()`, so callers should not attempt additional writes or reuse.

---

## **13. Return Value Edge Cases**

### **13.1 `''` is success**

The function initializes:

```js
let negotiatedExtensions = '';
```

and returns it after a successful response when no extension was accepted. 

Correct:

```js
const extensions = handleUpgrade(req, socket, head, options);

if (extensions === null) {
  return;
}
```

Incorrect:

```js
const extensions = handleUpgrade(req, socket, head, options);

if (!extensions) {
  return; // rejects valid no-extension success
}
```

### **13.2 Returned value is string-like by design**

`WebSocketConnection` expects a string-like value because it computes:

```js
this.isCompressed = extensions.includes('permessage-deflate');
```



Do not convert the return to:

```js
true
false
{ extensions }
```

Pass it unchanged.

---

## **14. `head` Edge Case**

`handleUpgrade()` accepts `head` but does not read or mutate it. The adjacent `WebSocketConnection` processes `head` when it is present and non-empty:

```js
if (head && head.length > 0) {
  this.receiver.process(head);
}
```



### **Safe integration**

```js
const extensions = handleUpgrade(req, socket, head, options);

if (extensions === null) {
  return;
}

const ws = new WebSocketConnection(socket, head, extensions);
```

### **Unsafe integration**

```js
const extensions = handleUpgrade(req, socket, head, options);

if (extensions === null) return;

// Drops leftover bytes:
const ws = new WebSocketConnection(socket, Buffer.alloc(0), extensions);
```

> Warning
> Dropping `head` can lose bytes that arrived immediately after the HTTP upgrade boundary.

---

## **15. Safe Extension Points for Maintainers**

The following are reasonable future enhancement areas, but they are **not implemented today**.

| Potential enhancement                                  | Current behavior                | Compatibility rule                                          |
| ------------------------------------------------------ | ------------------------------- | ----------------------------------------------------------- |
| Validate `Sec-WebSocket-Key` Base64 and decoded length | Only truthy presence is checked | Preserve `400 Bad Request` for invalid key                  |
| Normalize header values                                | Assumes string-like headers     | Preserve accepted current valid Node request behavior       |
| Support `Set` for `allowedOrigins`                     | Requires `.includes()`          | Preserve array `.includes()` semantics                      |
| Add subprotocol negotiation                            | Not implemented                 | Do not change current response unless explicitly configured |
| Add custom success headers                             | Not implemented                 | Preserve existing base `101` response                       |
| Parse `permessage-deflate` parameters                  | Not implemented                 | Preserve simple `compress: true` behavior                   |
| Add structured diagnostics                             | No logs/events                  | Do not leak sensitive request data by default               |
| Delay destroy after failure response                   | Calls `end()` then `destroy()`  | Preserve terminal `null` failure contract                   |

---

## **16. Compatibility-Preserving Patch Rules**

If modifying `handshake.js`, preserve these invariants unless intentionally making a breaking change.

| Invariant                                                                 | Why it matters                                         |
| ------------------------------------------------------------------------- | ------------------------------------------------------ |
| `handleUpgrade()` remains the public export                               | Callers import it directly.                            |
| Failed handshake returns `null`                                           | Router/realtime callers stop on `extensions === null`. |
| Successful no-extension handshake returns `''`                            | `WebSocketConnection` accepts the string.              |
| Compression success returns `'permessage-deflate'`                        | Connection derives `isCompressed` from `.includes()`.  |
| Socket sanity failure does not write HTTP response                        | Current behavior destroys immediately.                 |
| Invalid method/header/key uses `400 Bad Request`                          | Existing tests and clients may depend on it.           |
| Wrong version uses `426 Upgrade Required` and `Sec-WebSocket-Version: 13` | Version constant is strict `'13'`.                     |
| Rejected origin uses `403 Forbidden`                                      | Existing origin-policy behavior.                       |
| `head` remains caller/connection-owned                                    | Connection processes `head`, not handshake.            |

---

## **17. Edge-Case Test Matrix**

| Test name                       | Input                                                | Expected                               |
| ------------------------------- | ---------------------------------------------------- | -------------------------------------- |
| unreadable socket               | `socket.readable = false`                            | `null`, `destroy()`, no HTTP response  |
| unwritable socket               | `socket.writable = false`                            | `null`, `destroy()`, no HTTP response  |
| lowercase method                | `method: 'get'`                                      | `400 Bad Request`                      |
| valid mixed-case upgrade        | `Upgrade: WebSocket`                                 | Passes upgrade check                   |
| missing connection              | no `connection` header                               | `400 Bad Request`                      |
| connection without upgrade      | `Connection: keep-alive`                             | `400 Bad Request`                      |
| missing key                     | no `sec-websocket-key`                               | `400 Bad Request`                      |
| missing version                 | no `sec-websocket-version`                           | `426 Upgrade Required`                 |
| wrong version                   | version `'8'`                                        | `426 Upgrade Required`                 |
| allowed origin                  | origin exactly in array                              | Continues                              |
| missing origin with allowlist   | no `origin`                                          | `403 Forbidden`                        |
| empty allowlist                 | `allowedOrigins: []`                                 | `403 Forbidden`                        |
| compression disabled            | client offers extension, `compress: false`           | Success, return `''`                   |
| compression offered and enabled | client offers `permessage-deflate`, `compress: true` | Success, return `'permessage-deflate'` |
| compression not offered         | no extension header, `compress: true`                | Success, return `''`                   |
| fake socket success             | has `write()`                                        | writes `101`                           |
| fake socket failure             | has `end()` and `destroy()`                          | writes failure and marks destroyed     |

---

## **18. Recommended Maintainer Test Harness**

```js
import { handleUpgrade } from './src/ws/core/handshake.js';

function fakeSocket({ readable = true, writable = true } = {}) {
  return {
    readable,
    writable,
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

function validReq(extraHeaders = {}) {
  return {
    method: 'GET',
    headers: {
      upgrade: 'websocket',
      connection: 'Upgrade',
      'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==',
      'sec-websocket-version': '13',
      ...extraHeaders
    }
  };
}

{
  const socket = fakeSocket();
  const extensions = handleUpgrade(validReq(), socket, Buffer.alloc(0));

  console.assert(extensions === '');
  console.assert(socket.written.startsWith('HTTP/1.1 101 Switching Protocols'));
  console.assert(socket.destroyed === false);
}

{
  const socket = fakeSocket();
  const extensions = handleUpgrade(
    validReq({
      'sec-websocket-extensions': 'permessage-deflate; client_max_window_bits'
    }),
    socket,
    Buffer.alloc(0),
    { compress: true }
  );

  console.assert(extensions === 'permessage-deflate');
  console.assert(socket.written.includes('Sec-WebSocket-Extensions: permessage-deflate'));
}

{
  const socket = fakeSocket();
  const extensions = handleUpgrade(
    { method: 'POST', headers: {} },
    socket,
    Buffer.alloc(0)
  );

  console.assert(extensions === null);
  console.assert(socket.written.startsWith('HTTP/1.1 400 Bad Request'));
  console.assert(socket.destroyed === true);
}
```

---

## **19. Review Checklist for Future Changes**

Before merging changes to `handshake.js`, verify:

| Review item              | Pass condition                                                            |
| ------------------------ | ------------------------------------------------------------------------- |
| Public API               | `handleUpgrade()` remains exported with compatible signature.             |
| Return contract          | Failure is still `null`; success is still a string.                       |
| Socket failure lifecycle | Failed sockets remain terminal.                                           |
| Success lifecycle        | Successful sockets remain open.                                           |
| Accept-key formula       | Uses client key plus `WS_MAGIC_STRING`, SHA-1, Base64.                    |
| Version behavior         | Still enforces `WS_VERSION` unless change is deliberate.                  |
| Origin behavior          | Existing array allowlists still work.                                     |
| Compression behavior     | Existing `compress: true` + `permessage-deflate` clients still work.      |
| Connection integration   | Returned extension string still works with `WebSocketConnection`.         |
| Head ownership           | `head` is still passed to connection layer, not consumed here.            |
| Test doubles             | Unit tests cover success, `400`, `426`, `403`, and socket sanity failure. |

---

## **20. Non-Goals Confirmed for This Module**

| Non-goal               | Reason                                              |
| ---------------------- | --------------------------------------------------- |
| Full authentication    | No credential validation exists in this module.     |
| TLS termination        | No TLS APIs are imported or configured.             |
| Route matching         | No path inspection exists in `handleUpgrade()`.     |
| Frame parsing          | Handled by `FrameReceiver` / `WebSocketConnection`. |
| Heartbeat              | Started by `WebSocketConnection`, not handshake.    |
| Backpressure           | Managed after connection construction.              |
| Rooms/namespaces       | Higher-level realtime/event layers.                 |
| Redis cluster behavior | Separate adapter layer.                             |
| WebRTC signaling       | Separate signaling plugin/module.                   |
| STUN                   | Separate UDP helper.                                |

---

## **21. Chapter 11 Summary**

`src/ws/core/handshake.js` is stable because it is narrow: one public function, two read options, deterministic validation, fixed success/failure response shapes, and a small return-value contract. The most important edge cases are not hidden algorithms; they are object-shape assumptions and truthiness rules. Callers should pass Node-style request/socket objects, normalize headers and options when adapting from other runtimes, use arrays for `allowedOrigins`, use booleans for `compress`, treat only `null` as failure, and pass the returned extension string plus original `head` buffer into `WebSocketConnection`.

Reply: “Begin Chapter 12” to continue.
