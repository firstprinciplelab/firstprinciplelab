# **RawNode WebSocket — src/ws/core/handshake.js Documentation**

## **CHAPTER 9 — Troubleshooting Matrix**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Chapter Scope**

This chapter provides a practical troubleshooting guide for `src/ws/core/handshake.js`. It covers failed upgrades, unexpected return values, socket lifecycle surprises, missing compression negotiation, proxy/header issues, integration mistakes, and test-harness failures.

`handleUpgrade(req, socket, head, options = {})` has a compact failure model: it returns `null` for every failed handshake, returns `''` for successful upgrades without negotiated extensions, and returns `'permessage-deflate'` when compression is accepted. Its HTTP-level failure paths write `400 Bad Request`, `426 Upgrade Required`, or `403 Forbidden`, then close/destroy the socket through the internal `abortHandshake()` helper. 

---

## **2. Fast Diagnostic Map**

| Observed result                        | Most likely category                                    | First place to check                                             |
| -------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------------- |
| `handleUpgrade()` returns `null`       | Handshake failed                                        | Socket readability/writability, method, headers, version, origin |
| Client receives `400 Bad Request`      | Method/header/key validation failed                     | `GET`, `Upgrade`, `Connection`, `Sec-WebSocket-Key`              |
| Client receives `426 Upgrade Required` | WebSocket version mismatch                              | `Sec-WebSocket-Version` must be `'13'`                           |
| Client receives `403 Forbidden`        | Origin allowlist rejected request                       | `options.allowedOrigins` and `headers.origin`                    |
| Client receives no HTTP response       | Socket sanity check failed                              | `socket.readable` or `socket.writable` was falsy                 |
| Upgrade succeeds but caller stops      | Caller used `if (!extensions)`                          | Use `extensions === null`                                        |
| Upgrade succeeds but no compression    | Compression was not negotiated                          | `options.compress` and `Sec-WebSocket-Extensions`                |
| Later RSV1 frame closes connection     | Compression string not negotiated or not passed forward | Pass returned `extensions` into `WebSocketConnection`            |
| Route returns `404 Not Found`          | Router skin did not match URL path                      | Route registration and `req.url.split('?')[0]`                   |
| Middleware returns `401 Unauthorized`  | Router middleware rejected before handshake             | Middleware `next(err)` / thrown error                            |

---

## **3. Core Troubleshooting Matrix**

| Symptom                                                                         | Likely cause                                                                             | How to confirm                                                | Fix                                                                                                       |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `handleUpgrade()` returns `null` immediately and no response is written         | `socket.readable` or `socket.writable` is falsy                                          | Inspect socket state before calling `handleUpgrade()`         | Do not call the handshake on a closed or half-destroyed socket                                            |
| Client receives `HTTP/1.1 400 Bad Request`                                      | Request method is not exactly `GET`                                                      | Log `req.method`                                              | Ensure the upgrade request uses `GET`                                                                     |
| Client receives `HTTP/1.1 400 Bad Request`                                      | Missing or invalid `Upgrade` header                                                      | Log `req.headers.upgrade`                                     | Ensure proxy/client sends `Upgrade: websocket`                                                            |
| Client receives `HTTP/1.1 400 Bad Request`                                      | Missing or invalid `Connection` header                                                   | Log `req.headers.connection`                                  | Ensure the header includes `upgrade`, such as `Connection: Upgrade`                                       |
| Client receives `HTTP/1.1 400 Bad Request`                                      | Missing `Sec-WebSocket-Key`                                                              | Log `req.headers['sec-websocket-key']`                        | Use a real WebSocket client or provide the required header                                                |
| Client receives `HTTP/1.1 426 Upgrade Required`                                 | Missing or wrong `Sec-WebSocket-Version`                                                 | Log `req.headers['sec-websocket-version']`                    | Send `Sec-WebSocket-Version: 13`                                                                          |
| Client receives `HTTP/1.1 426 Upgrade Required` and `Sec-WebSocket-Version: 13` | Client uses an unsupported WebSocket version                                             | Inspect response headers                                      | Use an RFC 6455 WebSocket client that sends version `13`                                                  |
| Client receives `HTTP/1.1 403 Forbidden`                                        | `allowedOrigins` is configured and request has no `Origin`                               | Log `req.headers.origin`                                      | Include the exact allowed browser origin, or omit `allowedOrigins` for non-browser clients if appropriate |
| Client receives `HTTP/1.1 403 Forbidden`                                        | Origin string is not exactly included in `allowedOrigins`                                | Compare `origin` to every configured value                    | Use exact scheme/host/port strings such as `https://app.example.com`                                      |
| Server throws instead of returning `403`                                        | `allowedOrigins` is truthy but has no `.includes()` method                               | Inspect `typeof options.allowedOrigins.includes`              | Normalize `allowedOrigins` to an array before calling                                                     |
| Upgrade succeeds but caller treats it as failed                                 | Caller checks `if (!extensions)`                                                         | Log the returned value; it is probably `''`                   | Use `if (extensions === null)`                                                                            |
| Upgrade succeeds but compression is missing                                     | `options.compress` is falsy                                                              | Log the options object passed to `handleUpgrade()`            | Pass `{ compress: true }`                                                                                 |
| Upgrade succeeds but compression is still missing                               | Client did not advertise `permessage-deflate`                                            | Log `req.headers['sec-websocket-extensions']`                 | Ensure client sends an extension header containing `permessage-deflate`                                   |
| Response drops client extension parameters                                      | Module only responds with `permessage-deflate`                                           | Compare client offer to server response                       | Do not rely on parameter preservation in this module                                                      |
| Later connection closes with `1002 Protocol Error: Compression not negotiated`  | RSV1 compressed frame arrived but connection did not receive negotiated extension string | Inspect the `extensions` passed into `WebSocketConnection`    | Pass the exact return value from `handleUpgrade()`                                                        |
| Subprotocol missing from successful response                                    | `handshake.js` does not implement `Sec-WebSocket-Protocol`                               | Inspect response headers                                      | Do not depend on subprotocol negotiation from this module                                                 |
| `head` bytes appear ignored                                                     | `handleUpgrade()` does not process `head`                                                | Check whether caller passes `head` into `WebSocketConnection` | Pass `head` to the connection constructor after success                                                   |
| Socket cannot be reused after failure                                           | Failure path closed/destroyed it                                                         | Confirm return value is `null`                                | Stop handling the socket after failure                                                                    |
| Test double crashes on success                                                  | Fake socket lacks `write()`                                                              | Stack trace references `socket.write`                         | Add `write(chunk)` to the test socket                                                                     |
| Test double crashes on failure                                                  | Fake socket lacks `end()` or `destroy()`                                                 | Stack trace references `socket.end` or `socket.destroy`       | Add both methods to the test socket                                                                       |
| Proxy deployment always returns `400`                                           | Proxy strips `Upgrade` or `Connection`                                                   | Log headers as received by Node                               | Configure proxy to forward WebSocket upgrade headers                                                      |
| Browser client fails only in production                                         | Origin mismatch due scheme, host, or port                                                | Log production `Origin`                                       | Add the exact production origin to `allowedOrigins`                                                       |
| Client receives `101` but no messages work                                      | Caller did not construct `WebSocketConnection` after success                             | Confirm code after `handleUpgrade()` runs                     | Create `new WebSocketConnection(socket, head, extensions)` after success                                  |

The validation and failure responses come directly from `handleUpgrade()` and `abortHandshake()`: invalid method/header/key produces `400`, wrong version produces `426` with `Sec-WebSocket-Version`, and origin rejection produces `403`. 

---

## **4. Exact Failure Response Reference**

### **4.1 `400 Bad Request`**

Generated when any of these fail:

```js
req.method !== 'GET'
!upgrade
upgrade.toLowerCase() !== 'websocket'
!connection
!connection.toLowerCase().includes('upgrade')
!key
```

Response:

```txt
HTTP/1.1 400 Bad Request
Connection: close

```

### **4.2 `426 Upgrade Required`**

Generated when:

```js
version !== WS_VERSION
```

`WS_VERSION` is exported as:

```js
'13'
```

Response:

```txt
HTTP/1.1 426 Upgrade Required
Connection: close
Sec-WebSocket-Version: 13

```

 

### **4.3 `403 Forbidden`**

Generated when `options.allowedOrigins` is truthy and either:

```js
!origin
```

or:

```js
!options.allowedOrigins.includes(origin)
```

Response:

```txt
HTTP/1.1 403 Forbidden
Connection: close

```

### **4.4 Socket sanity failure**

Generated when:

```js
!socket.readable || !socket.writable
```

Behavior:

```js
socket.destroy();
return null;
```

No HTTP response is written on this path. 

---

## **5. Return-Value Problems**

### **Problem: `''` looks like failure**

A successful no-extension handshake returns:

```js
''
```

That value is falsy in JavaScript. This is the most common caller-side integration mistake.

```js
const extensions = handleUpgrade(req, socket, head, options);

if (!extensions) {
  // Wrong: this rejects valid no-compression upgrades.
  return;
}
```

Use the exact failure check:

```js
const extensions = handleUpgrade(req, socket, head, options);

if (extensions === null) {
  return;
}

// Success: extensions is '' or 'permessage-deflate'.
```

### **Return-value table**

| Value                  |  Status | Meaning                                              |
| ---------------------- | ------: | ---------------------------------------------------- |
| `null`                 | Failure | Socket has already been destroyed or ended/destroyed |
| `''`                   | Success | No negotiated extensions                             |
| `'permessage-deflate'` | Success | Compression extension accepted                       |

---

## **6. Header Debugging Checklist**

When a handshake fails, log only the protocol-relevant fields first:

```js
console.log({
  method: req.method,
  upgrade: req.headers.upgrade,
  connection: req.headers.connection,
  keyPresent: !!req.headers['sec-websocket-key'],
  version: req.headers['sec-websocket-version'],
  origin: req.headers.origin,
  extensions: req.headers['sec-websocket-extensions']
});
```

Expected valid baseline:

```txt
method: GET
upgrade: websocket
connection: Upgrade
keyPresent: true
version: 13
```

Origin is required only when `allowedOrigins` is configured. Extension headers are required only if compression negotiation is expected.

> Warning
> Avoid logging full URLs, cookies, tokens, or application credentials while debugging production upgrade traffic.

---

## **7. Proxy and Load Balancer Troubleshooting**

`handleUpgrade()` validates headers as received by the Node HTTP server. If a reverse proxy strips or rewrites WebSocket headers, the module will reject the request.

| Symptom                                | Likely proxy issue                             | Confirm                                        | Fix                                                                 |
| -------------------------------------- | ---------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------- |
| `400 Bad Request`                      | `Upgrade` header missing                       | Log `req.headers.upgrade`                      | Forward `Upgrade: websocket`                                        |
| `400 Bad Request`                      | `Connection` header missing or lacks `upgrade` | Log `req.headers.connection`                   | Forward `Connection: Upgrade` or equivalent proxy upgrade directive |
| `400 Bad Request`                      | `Sec-WebSocket-Key` missing                    | Log key presence                               | Ensure proxy permits WebSocket upgrade headers                      |
| `426 Upgrade Required`                 | Version header stripped                        | Log `sec-websocket-version`                    | Forward `Sec-WebSocket-Version`                                     |
| `403 Forbidden` only behind proxy      | Origin changed or stripped                     | Log `origin` at Node server                    | Preserve browser `Origin` or update allowlist                       |
| Upgrade succeeds but disconnects later | Proxy idle timeout                             | Confirm connection closes after fixed interval | Adjust proxy WebSocket timeout outside this module                  |

> Note
> Timeout behavior is not controlled by `handshake.js`. Once the `101` response is written, runtime connection lifecycle belongs to `WebSocketConnection` and the surrounding infrastructure.

---

## **8. Origin Allowlist Troubleshooting**

### **8.1 Missing `Origin` with allowlist enabled**

```js
const extensions = handleUpgrade(req, socket, head, {
  allowedOrigins: ['https://app.example.com']
});
```

If the client sends no `Origin`, the result is:

```txt
HTTP/1.1 403 Forbidden
```

### **8.2 Origin string mismatch**

These are different exact strings:

```txt
https://app.example.com
https://app.example.com/
http://app.example.com
https://app.example.com:443
https://www.app.example.com
```

The code uses exact `.includes(origin)` behavior. It does not parse URLs, normalize trailing slashes, expand wildcards, or compare subdomains.

### **8.3 Empty array rejects every origin**

```js
allowedOrigins: []
```

An empty array is truthy, so origin validation is enabled, but no origin can match.

### **8.4 Truthy non-array can throw**

```js
allowedOrigins: true
```

This can throw because the module calls:

```js
options.allowedOrigins.includes(origin)
```

Normalize before calling:

```js
function normalizeAllowedOrigins(value) {
  return Array.isArray(value) ? value : null;
}
```

---

## **9. Compression Troubleshooting**

Compression negotiation is intentionally minimal.

### **Compression decision**

```txt
options.compress is truthy
AND
Sec-WebSocket-Extensions header exists
AND
header includes "permessage-deflate"
```

If all three are true, the response includes:

```txt
Sec-WebSocket-Extensions: permessage-deflate
```

and the function returns:

```js
'permessage-deflate'
```

Otherwise, a valid handshake still succeeds without compression and returns:

```js
''
```



### **Compression matrix**

|     Server option | Client offer                                 | Result                                         |
| ----------------: | -------------------------------------------- | ---------------------------------------------- |
| `compress: false` | `permessage-deflate`                         | No compression                                 |
|  `compress: true` | Missing header                               | No compression                                 |
|  `compress: true` | `x-custom`                                   | No compression                                 |
|  `compress: true` | `permessage-deflate`                         | Compression accepted                           |
|  `compress: true` | `permessage-deflate; client_max_window_bits` | Compression accepted, parameters not preserved |

### **Later RSV1 protocol error**

If compression was not negotiated but a compressed RSV1 frame arrives, the adjacent connection layer closes with:

```txt
1002 Protocol Error: Compression not negotiated
```

`WebSocketConnection` computes compression state from:

```js
extensions.includes('permessage-deflate')
```

so callers must pass the exact extension string returned by `handleUpgrade()` into the connection constructor. 

---

## **10. Router Skin Troubleshooting**

When using `ExpressSkin`, not every failure comes from `handshake.js`.

`ExpressSkin` performs route matching and middleware execution before calling `handleUpgrade()`. If no route matches, it writes:

```txt
HTTP/1.1 404 Not Found
Connection: close

```

If middleware rejects or throws, it writes:

```txt
HTTP/1.1 <err.statusCode || 401> <err.message || Unauthorized>
Connection: close

```

Only after those checks pass does it call `handleUpgrade(req, socket, head, this.options)`. 

| Symptom                | Owner                  | Likely cause                                             | Fix                                    |
| ---------------------- | ---------------------- | -------------------------------------------------------- | -------------------------------------- |
| `404 Not Found`        | Router skin            | `req.url.split('?')[0]` did not match a registered route | Register the exact route path          |
| `401 Unauthorized`     | Router skin middleware | Middleware rejected or threw without custom status       | Fix middleware or set `err.statusCode` |
| `400 Bad Request`      | `handshake.js`         | Protocol headers invalid                                 | Check method and upgrade headers       |
| `403 Forbidden`        | `handshake.js`         | Origin rejected                                          | Fix `allowedOrigins`                   |
| `426 Upgrade Required` | `handshake.js`         | Wrong WebSocket version                                  | Use version `13`                       |

---

## **11. Realtime Engine Troubleshooting**

When using `RealtimeIO.attach(server)`, the engine first performs path filtering. If `options.path` is not `'/'` and the request pathname does not start with that base path, the engine returns without handling the socket. After a matching path, it calls `handleUpgrade()`, creates `WebSocketConnection`, and plugs it into the realtime engine. 

| Symptom                                | Likely cause                                                          | How to confirm                            | Fix                                                |
| -------------------------------------- | --------------------------------------------------------------------- | ----------------------------------------- | -------------------------------------------------- |
| Upgrade appears ignored                | `RealtimeIO` path filter did not match                                | Log parsed pathname and `io.options.path` | Connect to the configured base path                |
| Handshake fails with `403`             | Origin allowlist passed through to `handleUpgrade()` rejected request | Log `req.headers.origin`                  | Add exact origin                                   |
| Connection created but app events wait | Realtime middleware authorization is running                          | Check middleware chain                    | Allow middleware to resolve or handle auth failure |
| Socket closes with `1008 Unauthorized` | Realtime middleware rejected after core upgrade                       | Check `_authorize()` error path           | Fix middleware authorization                       |

---

## **12. Connection Construction Troubleshooting**

After a successful handshake, `handleUpgrade()` does not create the connection object. The caller must do that.

Correct pattern:

```js
const extensions = handleUpgrade(req, socket, head, options);

if (extensions === null) {
  return;
}

const ws = new WebSocketConnection(socket, head, extensions);
```

Common mistakes:

| Mistake                                      | Result                                                       | Fix                                  |
| -------------------------------------------- | ------------------------------------------------------------ | ------------------------------------ |
| Not constructing `WebSocketConnection`       | Client receives `101` but no messages are processed          | Construct connection after success   |
| Dropping `head`                              | Early frame bytes may be lost                                | Pass original `head` to connection   |
| Passing boolean instead of extension string  | `.includes()` behavior can break or misrepresent compression | Pass returned `extensions` unchanged |
| Calling connection constructor after failure | Socket is already destroyed                                  | Stop when `extensions === null`      |

`WebSocketConnection` processes leftover `head` bytes through its receiver and starts heartbeat handling in the constructor. 

---

## **13. Test Harness Troubleshooting**

### **13.1 Minimal fake socket**

A test double should support every socket operation used by both success and failure paths:

```js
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
```

### **13.2 Successful handshake assertion**

```js
const req = {
  method: 'GET',
  headers: {
    upgrade: 'websocket',
    connection: 'Upgrade',
    'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==',
    'sec-websocket-version': '13'
  }
};

const socket = createFakeSocket();

const extensions = handleUpgrade(req, socket, Buffer.alloc(0));

console.assert(extensions === '');
console.assert(socket.written.startsWith('HTTP/1.1 101 Switching Protocols'));
console.assert(socket.written.includes('Sec-WebSocket-Accept:'));
console.assert(socket.destroyed === false);
```

### **13.3 Failure assertion**

```js
const req = {
  method: 'POST',
  headers: {}
};

const socket = createFakeSocket();

const extensions = handleUpgrade(req, socket, Buffer.alloc(0));

console.assert(extensions === null);
console.assert(socket.written.startsWith('HTTP/1.1 400 Bad Request'));
console.assert(socket.destroyed === true);
```

> Note
> Unit tests should use lowercase header keys because this module reads Node-style `req.headers` fields such as `headers['sec-websocket-key']`.

---

## **14. Debug Logging Wrapper**

Use a wrapper when diagnosing production or staging upgrade behavior.

```js
import { handleUpgrade } from './src/ws/core/handshake.js';

export function handleUpgradeWithDebug(req, socket, head, options = {}) {
  const info = {
    method: req.method,
    url: req.url,
    upgrade: req.headers?.upgrade,
    connection: req.headers?.connection,
    keyPresent: !!req.headers?.['sec-websocket-key'],
    version: req.headers?.['sec-websocket-version'],
    origin: req.headers?.origin,
    extensionsHeader: req.headers?.['sec-websocket-extensions'],
    allowedOriginsConfigured: !!options.allowedOrigins,
    compressConfigured: !!options.compress
  };

  const result = handleUpgrade(req, socket, head, options);

  console.log('[ws:handshake]', {
    ...info,
    result: result === null ? 'rejected' : 'accepted',
    negotiatedExtensions: result
  });

  return result;
}
```

### **Interpretation**

| Logged field           | Use                                            |
| ---------------------- | ---------------------------------------------- |
| `method`               | Confirms exact `GET`                           |
| `upgrade`              | Confirms WebSocket upgrade request             |
| `connection`           | Confirms connection directive includes upgrade |
| `keyPresent`           | Confirms `Sec-WebSocket-Key` presence          |
| `version`              | Confirms strict version `13`                   |
| `origin`               | Confirms allowlist comparison input            |
| `extensionsHeader`     | Confirms client compression offer              |
| `negotiatedExtensions` | Confirms `''` vs `'permessage-deflate'`        |

---

## **15. Runtime Error Troubleshooting**

`handshake.js` has no explicit `try/catch`. It assumes Node HTTP upgrade inputs and a Node socket-like object.

| Runtime error pattern                                 | Likely cause                            | Fix                                        |
| ----------------------------------------------------- | --------------------------------------- | ------------------------------------------ |
| Cannot read properties of undefined reading `headers` | `req` or `req.headers` is missing       | Use real Node HTTP `upgrade` event objects |
| `upgrade.toLowerCase is not a function`               | Header value is not a string-like value | Normalize adapter-provided headers         |
| `connection.toLowerCase is not a function`            | Header value is not string-like         | Normalize adapter-provided headers         |
| `options.allowedOrigins.includes is not a function`   | Invalid `allowedOrigins` shape          | Use an array                               |
| `socket.write is not a function`                      | Invalid socket/test double              | Use a Node socket or complete fake socket  |
| `socket.end is not a function`                        | Failure-path test double incomplete     | Add `end()`                                |
| `socket.destroy is not a function`                    | Socket/test double incomplete           | Add `destroy()`                            |

> Warning
> This module is not a generic validator for arbitrary objects. It is written for Node’s `server.on('upgrade', (req, socket, head) => {})` shape.

---

## **16. Decision Tree**

```txt
Client cannot connect
        |
        v
Did handleUpgrade() return null?
        |
        +-- yes ------------------------------------------------+
        |                                                       |
        v                                                       |
Was an HTTP response written?                                  |
        |                                                       |
        +-- no --> socket.readable/socket.writable failed      |
        |                                                       |
        +-- yes -----------------------------------------------+
                |
                v
        Which status?
                |
                +-- 400 --> check method, Upgrade, Connection, Sec-WebSocket-Key
                |
                +-- 426 --> check Sec-WebSocket-Version === '13'
                |
                +-- 403 --> check allowedOrigins and Origin
        |
        v
Stop using socket
```

```txt
handleUpgrade() succeeded
        |
        v
Return value?
        |
        +-- "" ------------------------+
        |                              |
        |   Success without extension  |
        |   Do not treat as failure    |
        |                              |
        +-- "permessage-deflate" ------+
        |                              |
        |   Success with compression   |
        |                              |
        v
Pass returned string and original head to WebSocketConnection
```

---

## **17. Misconfiguration Examples and Fixes**

### **17.1 Falsy success rejected**

Incorrect:

```js
if (!handleUpgrade(req, socket, head)) {
  return;
}
```

Correct:

```js
const extensions = handleUpgrade(req, socket, head);
if (extensions === null) return;
```

---

### **17.2 Invalid allowlist shape**

Incorrect:

```js
handleUpgrade(req, socket, head, {
  allowedOrigins: true
});
```

Correct:

```js
handleUpgrade(req, socket, head, {
  allowedOrigins: ['https://app.example.com']
});
```

---

### **17.3 Compression enabled accidentally**

Incorrect:

```js
handleUpgrade(req, socket, head, {
  compress: 'false'
});
```

Because `'false'` is truthy, compression negotiation is enabled.

Correct:

```js
handleUpgrade(req, socket, head, {
  compress: false
});
```

---

### **17.4 Expecting compression to be required**

Incorrect assumption:

```js
const extensions = handleUpgrade(req, socket, head, {
  compress: true
});

// Wrong assumption: extensions must be 'permessage-deflate'
```

Correct:

```js
const compressionNegotiated = extensions === 'permessage-deflate';
```

---

### **17.5 Expecting subprotocol negotiation**

Incorrect expectation:

```txt
Client sends: Sec-WebSocket-Protocol: chat
Server responds with: Sec-WebSocket-Protocol: chat
```

`handshake.js` does not read or write `Sec-WebSocket-Protocol`. Do not expect this module to negotiate subprotocols.

---

## **18. Security-Related Troubleshooting**

| Symptom                                                       | Security-relevant cause                            | Fix                                                                                   |
| ------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Any browser origin can connect                                | `allowedOrigins` omitted or falsy                  | Configure exact `allowedOrigins`                                                      |
| Non-browser CLI client gets `403`                             | Allowlist requires `Origin`, but client omitted it | Decide whether to add origin support to client or disable allowlist for that endpoint |
| Authenticated app still receives unwanted cross-site upgrades | Origin allowlist is not authentication             | Add middleware/session/token checks outside this module                               |
| Compression causes higher CPU later                           | `compress: true` allows connection-layer zlib work | Disable compression or tune send behavior in connection layer                         |
| Sensitive query strings appear in logs                        | Debug wrapper logs full `req.url`                  | Redact query strings before logging                                                   |

> Warning
> Origin allowlisting is useful for browser-origin policy, but it is not user authentication.

---

## **19. Troubleshooting What This Module Does Not Control**

| Problem                 | Not controlled by `handshake.js`         | Correct owner                               |
| ----------------------- | ---------------------------------------- | ------------------------------------------- |
| TLS certificate errors  | TLS is outside this module               | HTTPS server, reverse proxy, infrastructure |
| HTTP route matching     | `handleUpgrade()` does not inspect paths | Caller, `ExpressSkin`, or `RealtimeIO`      |
| Authentication          | No auth logic in this module             | Middleware or application code              |
| WebSocket frame parsing | No frame parsing here                    | `FrameReceiver` / `WebSocketConnection`     |
| Ping/pong heartbeat     | No timers here                           | `WebSocketConnection`                       |
| Backpressure            | No send queue here                       | `WebSocketConnection` / event socket        |
| JSON event packets      | No JSON protocol here                    | Event socket/protocol modules               |
| Redis broadcast         | No Redis behavior here                   | Redis adapter                               |
| WebRTC signaling        | No RTC behavior here                     | WebRTC signaling hub                        |
| STUN                    | No UDP behavior here                     | STUN helper                                 |

---

## **20. Operational Checklist Before Escalation**

Before investigating deeper layers, verify:

| Check                                  | Expected                                                          |
| -------------------------------------- | ----------------------------------------------------------------- |
| `req.method`                           | `'GET'`                                                           |
| `req.headers.upgrade`                  | String equal to `websocket` case-insensitively                    |
| `req.headers.connection`               | String containing `upgrade` case-insensitively                    |
| `req.headers['sec-websocket-key']`     | Present and truthy                                                |
| `req.headers['sec-websocket-version']` | `'13'`                                                            |
| `socket.readable`                      | Truthy                                                            |
| `socket.writable`                      | Truthy                                                            |
| `allowedOrigins`                       | Array or falsy                                                    |
| `origin`                               | Exact match when allowlist enabled                                |
| `compress`                             | Boolean or intentionally truthy/falsy                             |
| Failure check                          | `extensions === null`                                             |
| Connection creation                    | `new WebSocketConnection(socket, head, extensions)` after success |
| `head` forwarding                      | Original `head` passed unchanged                                  |
| Returned extension string              | Passed unchanged                                                  |

---

## **21. Code/Comment Mismatch Notes**

| Area                    | Comment or implication                    | Executable behavior                                                                                                          | Troubleshooting impact                                       |
| ----------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| “Security Audits”       | Could imply broad security coverage       | Only socket sanity, basic header validation, strict version, optional origin allowlist, and failure teardown are implemented | Do not troubleshoot authentication or TLS inside this module |
| “RFC 6455 Check”        | Could imply complete handshake validation | Key presence is checked, but Base64 shape and decoded length are not validated                                               | Some invalid keys can still produce a `101` response         |
| “CSWSH Protection”      | Could imply always-on protection          | Origin check runs only when `options.allowedOrigins` is truthy                                                               | Missing `allowedOrigins` means no origin filtering           |
| “Extension Negotiation” | Could imply full extension negotiation    | Only substring check for `permessage-deflate` is implemented                                                                 | Missing compression parameters are expected                  |
| `head` parameter        | Signature includes it                     | Function does not read it                                                                                                    | Pass it to the connection layer                              |

---

## **22. Chapter 9 Summary**

Most `handshake.js` failures can be diagnosed by checking five inputs: socket readability/writability, method, core WebSocket headers, strict version `13`, and optional origin allowlist. `400 Bad Request` means method/header/key validation failed; `426 Upgrade Required` means the version was not `'13'`; `403 Forbidden` means origin validation failed; and no HTTP response usually means the socket sanity check failed. A successful handshake can return `''`, so callers must use `extensions === null` for failure detection. Compression is accepted only when `compress` is truthy and the client advertises `permessage-deflate`, and the returned extension string must be passed unchanged into `WebSocketConnection`.

Reply: “Begin Chapter 10” to continue.
