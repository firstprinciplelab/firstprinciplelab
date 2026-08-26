# **RawNode WebSocket — src/ws/core/handshake.js Documentation**

## **CHAPTER 8 — Performance, Security, and Operational Guidance**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Chapter Scope**

This chapter documents the operational characteristics of `src/ws/core/handshake.js`: performance costs, resource behavior, security boundaries, hardening practices, and deployment guidance. The module’s only public API is `handleUpgrade(req, socket, head, options = {})`, which performs synchronous HTTP Upgrade validation, writes either a failure response or a `101 Switching Protocols` response, and returns `null`, `''`, or `'permessage-deflate'`. 

---

## **2. Performance Profile at a Glance**

`handleUpgrade()` is a small, synchronous function. It does not create timers, attach event listeners, allocate connection state, parse frames, or perform asynchronous work.

| Area                  | Performance behavior                                                |
| --------------------- | ------------------------------------------------------------------- |
| Execution model       | Synchronous                                                         |
| Async operations      | None                                                                |
| Timers                | None                                                                |
| Event listeners       | None                                                                |
| Frame parsing         | None                                                                |
| Message buffering     | None                                                                |
| Main CPU cost         | Header checks, optional origin lookup, SHA-1 accept-key generation  |
| Main allocation cost  | Response header array/string, SHA-1 digest output                   |
| Success socket writes | One `socket.write(...)`                                             |
| Failure socket writes | `socket.end(response)` followed by `socket.destroy()`               |
| Compression work      | No compression/decompression here; only extension-token negotiation |
| `head` handling       | No processing in this module                                        |

---

## **3. Hot Path Behavior**

A successful upgrade follows this path:

```txt
socket readable/writable check
        |
        v
header extraction
        |
        v
method / upgrade / connection / key validation
        |
        v
version check
        |
        v
optional origin allowlist check
        |
        v
SHA-1 accept-key generation
        |
        v
optional permessage-deflate response header
        |
        v
single socket.write(...)
        |
        v
return extension string
```

The hot path performs no network reads and does not wait for a drain event. It writes the HTTP response and returns immediately. 

---

## **4. CPU Cost**

### **4.1 Header validation**

The module performs simple string checks:

```js
upgrade.toLowerCase() === 'websocket'
connection.toLowerCase().includes('upgrade')
version !== WS_VERSION
```

`WS_VERSION` is the strict string `'13'`. 

These checks are small and deterministic. They scale with the length of individual header values, not with message traffic after the connection is established.

### **4.2 Accept-key generation**

The main cryptographic cost is:

```js
createHash('sha1')
  .update(clientKey + WS_MAGIC_STRING)
  .digest('base64');
```

This happens once per successful handshake. The magic string is the fixed WebSocket handshake salt exported from `constants.js`.  

### **4.3 Origin allowlist lookup**

When `options.allowedOrigins` is truthy, the module performs:

```js
options.allowedOrigins.includes(origin)
```

For arrays, this is a linear scan. For normal production allowlists with a small number of exact origins, this is usually acceptable. For very large allowlists, normalize the deployment model before calling this module rather than expecting `handshake.js` to optimize origin matching.

> Warning
> Do not pass a `Set` directly as `allowedOrigins`; `Set` does not provide `.includes()`. The code expects an `.includes(origin)` method.

---

## **5. Memory and Allocation Behavior**

### **5.1 Success path allocations**

On success, the module allocates:

| Allocation                | Purpose                                  |
| ------------------------- | ---------------------------------------- |
| Accept-key digest string  | Value for `Sec-WebSocket-Accept`.        |
| Response header array     | Temporary list of response header lines. |
| Joined response string    | Written to the socket.                   |
| Optional extension string | `'permessage-deflate'` when negotiated.  |

The function does not retain these objects after returning.

### **5.2 Failure path allocations**

HTTP-level failures allocate a response string inside `abortHandshake()`:

```js
let response = `HTTP/1.1 ${code} ${message}\r\nConnection: close\r\n`;
```

It appends any extra headers, terminates the header block, calls `socket.end(response)`, and then calls `socket.destroy()`. 

### **5.3 No retained state**

`handshake.js` has no module-level registry, map, queue, timer, interval, or cache. It does not retain request, socket, or header references after returning.

---

## **6. Socket I/O Characteristics**

| Path                            | Socket operations                               |
| ------------------------------- | ----------------------------------------------- |
| Socket not readable or writable | `socket.destroy()`                              |
| Invalid method/header/key       | `socket.end(response)`, then `socket.destroy()` |
| Wrong WebSocket version         | `socket.end(response)`, then `socket.destroy()` |
| Rejected origin                 | `socket.end(response)`, then `socket.destroy()` |
| Successful upgrade              | `socket.write(response)`                        |

### **6.1 Successful write**

The success path writes once:

```js
socket.write(responseHeaders.join('\r\n'));
```

It does not inspect the return value from `socket.write()`, does not queue the response, and does not wait for `drain`.

### **6.2 Failure close**

Failure responses are best-effort HTTP responses followed by immediate socket destruction.

```js
socket.end(response);
socket.destroy();
```

> Warning
> After `handleUpgrade()` returns `null`, caller code must stop using the socket. The module has already destroyed it or scheduled it for shutdown through `end()` followed by `destroy()`.

---

## **7. Compression Performance Boundary**

`handshake.js` does **not** compress or decompress payloads. It only decides whether the HTTP response should include:

```txt
Sec-WebSocket-Extensions: permessage-deflate
```

The condition is:

```js
options.compress &&
headers['sec-websocket-extensions'] &&
headers['sec-websocket-extensions'].includes('permessage-deflate')
```

When this condition passes, it returns `'permessage-deflate'`; otherwise a successful upgrade returns `''`. 

Actual compression and decompression occur later in `WebSocketConnection` through `compressMessage()` and `decompressMessage()` from `compressor.js`. The connection derives compression state from `extensions.includes('permessage-deflate')`.  

### **Operational implication**

Enabling `compress: true` has little cost inside `handshake.js`, but it can enable later zlib work in the connection layer.

| Layer           | Cost                                                               |
| --------------- | ------------------------------------------------------------------ |
| `handshake.js`  | Header substring check and response header append                  |
| `connection.js` | RSV1 validation, compression decisions, async compression queueing |
| `compressor.js` | Raw zlib deflate/inflate work                                      |

---

## **8. Security Posture**

### **8.1 Confirmed protections**

| Protection                |      Status | Details                                                                                               |
| ------------------------- | ----------: | ----------------------------------------------------------------------------------------------------- |
| Socket sanity check       | ✅ Confirmed | Destroys sockets that are not readable or writable.                                                   |
| HTTP method check         | ✅ Confirmed | Requires `GET`.                                                                                       |
| Upgrade header check      | ✅ Confirmed | Requires `Upgrade: websocket`, case-insensitive through `.toLowerCase()`.                             |
| Connection header check   | ✅ Confirmed | Requires `connection.toLowerCase().includes('upgrade')`.                                              |
| WebSocket key presence    | ✅ Confirmed | Requires truthy `Sec-WebSocket-Key`.                                                                  |
| Strict WebSocket version  | ✅ Confirmed | Requires `Sec-WebSocket-Version: 13`.                                                                 |
| Optional origin allowlist | ✅ Confirmed | Enforced only when `options.allowedOrigins` is truthy.                                                |
| Failure socket teardown   | ✅ Confirmed | HTTP failures call `end(response)` and `destroy()`.                                                   |
| Compression opt-in        | ✅ Confirmed | `permessage-deflate` is accepted only when `options.compress` is truthy and the client advertises it. |

### **8.2 Not implemented in this module**

| Security feature                              |                           Status |
| --------------------------------------------- | -------------------------------: |
| TLS termination                               | ❌ Not implemented in this module |
| Authentication                                | ❌ Not implemented in this module |
| Cookie/session validation                     | ❌ Not implemented in this module |
| Token validation                              | ❌ Not implemented in this module |
| Rate limiting                                 | ❌ Not implemented in this module |
| IP allow/deny lists                           | ❌ Not implemented in this module |
| Subprotocol negotiation                       | ❌ Not implemented in this module |
| `Sec-WebSocket-Key` Base64 validation         | ❌ Not implemented in this module |
| `Sec-WebSocket-Key` decoded length validation | ❌ Not implemented in this module |
| Header-size enforcement                       | ❌ Not implemented in this module |
| Full RFC 7692 parameter negotiation           | ❌ Not implemented in this module |

---

## **9. Cross-Site WebSocket Hijacking Guidance**

`allowedOrigins` is the module’s only CSWSH-related control.

```js
if (options.allowedOrigins) {
  if (!origin || !options.allowedOrigins.includes(origin)) {
    abortHandshake(socket, 403, 'Forbidden');
    return null;
  }
}
```



### **Recommended production configuration**

```js
const extensions = handleUpgrade(req, socket, head, {
  allowedOrigins: [
    'https://app.example.com',
    'https://admin.example.com'
  ],
  compress: true
});
```

### **Origin policy behavior**

| Configuration                                 | Behavior                                                  |
| --------------------------------------------- | --------------------------------------------------------- |
| `allowedOrigins` omitted or falsy             | Origin validation is skipped.                             |
| `allowedOrigins: []`                          | All requests with origin validation enabled are rejected. |
| `allowedOrigins: ['https://app.example.com']` | Only exact matching origin strings pass.                  |
| Missing `Origin` with allowlist enabled       | Rejected with `403 Forbidden`.                            |

> Warning
> Origin checks are exact `.includes(origin)` checks. There is no wildcard, regex, URL parsing, scheme normalization, or subdomain expansion.

---

## **10. Authentication Boundary**

`handleUpgrade()` does not authenticate. It does not inspect credentials, cookies, sessions, bearer tokens, query strings, or application-specific headers.

### **Use caller layers for authentication**

With the router skin, route/global middleware runs before `handleUpgrade()`. If middleware fails, `ExpressSkin` writes an HTTP error response using `err.statusCode || 401` and `err.message || 'Unauthorized'`, then destroys the socket. 

```js
router.ws('/secure', requireAuth, (ws, req) => {
  ws.send('authorized');
});
```

With the realtime engine, middleware authorization occurs after the core connection is created; inbound event packets are buffered until middleware passes, and authorization failure disconnects with `1008 Unauthorized`. 

> Tip
> Use `allowedOrigins` for browser origin policy and middleware for user/application authorization. They solve different problems.

---

## **11. TLS and Proxy Boundary**

`handshake.js` operates on a Node socket passed into the function. It does not create HTTP servers, HTTPS servers, TLS contexts, certificates, or reverse-proxy rules.

| Deployment need                    | Owner                                          |
| ---------------------------------- | ---------------------------------------------- |
| TLS certificates                   | HTTPS server, reverse proxy, or infrastructure |
| HTTP/2 downgrade / upgrade routing | Reverse proxy or server stack                  |
| Header size limits                 | Node server/proxy configuration                |
| IP rate limits                     | Proxy, firewall, load balancer, or caller code |
| Request logging                    | Caller/proxy                                   |
| WebSocket Upgrade validation       | `handleUpgrade()`                              |

> Warning
> Do not document `handleUpgrade()` as a TLS or HTTPS feature. It only handles the WebSocket HTTP Upgrade response after the surrounding server accepts the connection.

---

## **12. Rate Limiting and Abuse Control**

This module does not rate-limit upgrade attempts. In high-traffic deployments, rate limiting should happen before `handleUpgrade()` is called.

### **Caller-side precheck example**

```js
server.on('upgrade', (req, socket, head) => {
  const ip = req.socket.remoteAddress;

  if (!allowUpgradeFrom(ip)) {
    socket.write('HTTP/1.1 429 Too Many Requests\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }

  const extensions = handleUpgrade(req, socket, head, {
    allowedOrigins: ['https://app.example.com'],
    compress: true
  });

  if (extensions === null) return;

  const ws = new WebSocketConnection(socket, head, extensions);
});
```

### **Why precheck first**

Once `handleUpgrade()` succeeds, the socket has received `101 Switching Protocols`. Application-level rejection after that point must use WebSocket close behavior in the connection layer, not HTTP status codes.

---

## **13. Header Normalization and Validation Guidance**

`handleUpgrade()` expects Node-style lowercase request headers:

```js
headers.upgrade
headers.connection
headers['sec-websocket-key']
headers['sec-websocket-version']
headers.origin
```

Node’s HTTP server normally provides lowercase header keys, but the module itself does not normalize an arbitrary object.

### **Operational guidance**

| Scenario                             | Guidance                                                  |
| ------------------------------------ | --------------------------------------------------------- |
| Real Node HTTP `upgrade` event       | Direct use is appropriate.                                |
| Unit tests with fake request objects | Use lowercase header keys.                                |
| Custom request adapters              | Normalize header keys before calling.                     |
| Untrusted option objects             | Normalize `allowedOrigins` and `compress` before startup. |

---

## **14. Configuration Hardening**

### **14.1 Normalize `allowedOrigins`**

```js
function normalizeAllowedOrigins(value) {
  if (!Array.isArray(value)) return null;
  return value.filter((origin) => typeof origin === 'string' && origin.length > 0);
}

const handshakeOptions = {
  allowedOrigins: normalizeAllowedOrigins(process.env.WS_ORIGINS?.split(',')),
  compress: process.env.WS_COMPRESS === 'true'
};
```

### **14.2 Avoid accidental truthy compression**

```js
const options = {
  compress: config.compress === true
};
```

A string such as `'false'` is truthy in JavaScript and would enable compression negotiation.

### **14.3 Avoid string `allowedOrigins`**

A string has an `.includes()` method, but string inclusion means substring matching, not origin-list matching.

```js
// Fragile:
allowedOrigins: 'https://app.example.com'

// Preferred:
allowedOrigins: ['https://app.example.com']
```

> Warning
> Because the module does not type-check `allowedOrigins`, production configuration should be normalized before any upgrade traffic is accepted.

---

## **15. Operational Failure Handling**

Callers should treat `null` as a terminal socket state:

```js
const extensions = handleUpgrade(req, socket, head, options);

if (extensions === null) {
  return;
}
```

Do not write another response after failure:

```js
if (extensions === null) {
  // Wrong: socket may already be destroyed.
  socket.write('HTTP/1.1 500 Internal Server Error\r\n\r\n');
}
```

### **Failure responses generated by this module**

| Failure                      | Response                                                         |
| ---------------------------- | ---------------------------------------------------------------- |
| Invalid method/header/key    | `HTTP/1.1 400 Bad Request`                                       |
| Wrong WebSocket version      | `HTTP/1.1 426 Upgrade Required` with `Sec-WebSocket-Version: 13` |
| Rejected origin              | `HTTP/1.1 403 Forbidden`                                         |
| Socket not readable/writable | No HTTP response; socket destroyed                               |



---

## **16. Observability Guidance**

`handshake.js` emits no events and logs nothing. Observability must be added by the caller.

### **Example: structured logging wrapper**

```js
function upgradeWithLogging(req, socket, head, options) {
  const startedAt = Date.now();

  const extensions = handleUpgrade(req, socket, head, options);

  const log = {
    path: req.url,
    origin: req.headers.origin || null,
    version: req.headers['sec-websocket-version'] || null,
    result: extensions === null ? 'rejected' : 'accepted',
    extensions,
    durationMs: Date.now() - startedAt
  };

  console.log(JSON.stringify(log));

  return extensions;
}
```

### **What this can observe**

| Field        | Useful for                     |
| ------------ | ------------------------------ |
| `origin`     | Origin allowlist debugging     |
| `version`    | Detecting non-RFC-6455 clients |
| `result`     | Upgrade success/rejection rate |
| `extensions` | Compression negotiation audit  |
| `durationMs` | Handshake latency monitoring   |

> Note
> Avoid logging sensitive tokens from URLs or headers unless your application policy allows it.

---

## **17. Load Balancer and Reverse Proxy Guidance**

When RawNode WebSocket runs behind a proxy, ensure the proxy forwards WebSocket Upgrade traffic correctly.

`handshake.js` expects to see:

```txt
Connection: Upgrade
Upgrade: websocket
Sec-WebSocket-Key: <client key>
Sec-WebSocket-Version: 13
```

If a proxy strips or changes these headers, this module returns `400 Bad Request` or `426 Upgrade Required`.

### **Operational checklist**

| Check                                     | Why it matters                                                           |
| ----------------------------------------- | ------------------------------------------------------------------------ |
| Proxy forwards `Upgrade`                  | Required by header validation.                                           |
| Proxy forwards `Connection`               | Must include `upgrade`.                                                  |
| Proxy forwards `Sec-WebSocket-Key`        | Required for accept-key generation.                                      |
| Proxy forwards `Sec-WebSocket-Version`    | Must be `'13'`.                                                          |
| Proxy preserves `Origin`                  | Required when `allowedOrigins` is configured.                            |
| Proxy timeout allows upgraded connections | Connection lifecycle continues after handshake in `WebSocketConnection`. |

---

## **18. Compression Deployment Guidance**

### **Enable compression only when needed**

```js
const extensions = handleUpgrade(req, socket, head, {
  compress: true
});
```

Compression negotiation is cheap in this module, but successful negotiation enables later compression behavior in `WebSocketConnection`.

### **Disable compression for high-frequency tiny messages**

```js
const extensions = handleUpgrade(req, socket, head, {
  compress: false
});
```

If compression is not negotiated, `WebSocketConnection` treats RSV1 compressed frames as a protocol error and closes with `1002 Protocol Error: Compression not negotiated`. 

### **Do not rely on RFC 7692 tuning here**

This module does not negotiate:

| Parameter                    | Supported here? |
| ---------------------------- | --------------: |
| `client_max_window_bits`     |            ❌ No |
| `server_max_window_bits`     |            ❌ No |
| `client_no_context_takeover` |            ❌ No |
| `server_no_context_takeover` |            ❌ No |

---

## **19. High-Concurrency Guidance**

For high numbers of upgrade attempts:

| Concern                 | Guidance                                                                          |
| ----------------------- | --------------------------------------------------------------------------------- |
| Origin lookup           | Keep `allowedOrigins` small and normalized.                                       |
| Abusive clients         | Rate-limit before calling `handleUpgrade()`.                                      |
| Expensive auth          | Do auth before handshake when possible, using router middleware or caller checks. |
| Compression             | Enable only when payload profile benefits from it.                                |
| Logging                 | Log decisions, but avoid synchronous heavy logging on the hot path.               |
| Socket failure handling | Return immediately on `null`.                                                     |
| Header normalization    | Use real Node HTTP upgrade objects or normalize test/adapted inputs.              |

---

## **20. Interaction With Connection-Layer Operations**

After a successful handshake, operational concerns move to `WebSocketConnection`.

| Concern                     | Module that owns it                                                     |
| --------------------------- | ----------------------------------------------------------------------- |
| Leftover `head` bytes       | `WebSocketConnection` processes them through `receiver.process(head)`.  |
| Frame parsing               | `FrameReceiver`                                                         |
| Message emission            | `WebSocketConnection`                                                   |
| Fragmentation               | `WebSocketConnection`                                                   |
| Heartbeat                   | `WebSocketConnection`                                                   |
| Backpressure                | `WebSocketConnection`                                                   |
| Close frames                | `WebSocketConnection`                                                   |
| Cleanup after socket errors | `WebSocketConnection`                                                   |
| Compression/decompression   | `WebSocketConnection` + `compressor.js`                                 |

> Tip
> Keep the handshake layer narrow. Use it to decide whether the protocol upgrade is allowed; use connection and higher-level modules for runtime behavior.

---

## **21. Security Hardening Checklist**

| Check                 | Recommended action                                                                   |
| --------------------- | ------------------------------------------------------------------------------------ |
| Browser-facing server | Configure `allowedOrigins`.                                                          |
| Multiple frontends    | Use exact origin strings in an array.                                                |
| Authentication needed | Use middleware or caller-side checks; not `handshake.js`.                            |
| TLS required          | Use HTTPS server, reverse proxy, or infrastructure TLS.                              |
| Rate limiting needed  | Reject before calling `handleUpgrade()`.                                             |
| Compression enabled   | Confirm CPU/memory budget in connection layer.                                       |
| Unknown clients       | Keep strict version enforcement; this module already requires version `13`.          |
| Subprotocols required | Do not rely on this module; it does not implement them.                              |
| Custom headers needed | Add them outside this module; success response headers are fixed except compression. |
| Sensitive logs        | Avoid logging full URLs or auth-bearing headers.                                     |

---

## **22. Code/Comment Mismatch Notes**

| Area                    | Comment or implication                  | Executable behavior                                                                                               | Operational conclusion                                                      |
| ----------------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| “Security Audits”       | Could imply complete security handling. | Performs socket sanity, basic header validation, strict version, optional origin allowlist, and failure teardown. | Treat as protocol-level validation, not full application security.          |
| “RFC 6455 Check”        | Could imply full handshake validation.  | Does not validate Base64 key shape or decoded key length.                                                         | Use real browser/WebSocket clients or add caller-side validation if needed. |
| “CSWSH Protection”      | Could imply always-on CSWSH protection. | Origin audit runs only when `options.allowedOrigins` is truthy.                                                   | Configure `allowedOrigins` explicitly.                                      |
| “Extension Negotiation” | Could imply full extension negotiation. | Performs substring check for `permessage-deflate`.                                                                | Do not assume RFC 7692 parameter negotiation.                               |
| `head` parameter        | Present in signature.                   | Not read by this module.                                                                                          | Pass `head` to `WebSocketConnection` after success.                         |

---

## **23. Chapter 8 Summary**

`handshake.js` has a small and predictable performance footprint: synchronous header checks, optional exact-origin lookup, one SHA-1 accept-key computation, and one socket write on success. It retains no state, creates no timers, attaches no listeners, and performs no frame or message processing. Its security protections are limited to basic WebSocket Upgrade validation, strict version `13`, optional origin allowlisting, compression opt-in, and deterministic socket teardown on failure. Production deployments should add TLS, authentication, rate limiting, logging, and path policy outside this module, then pass the successful extension string and original `head` buffer into `WebSocketConnection`.

Reply: “Begin Chapter 9” to continue.
