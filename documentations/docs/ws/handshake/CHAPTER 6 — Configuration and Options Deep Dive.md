# **RawNode WebSocket — src/ws/core/handshake.js Documentation**

## **CHAPTER 6 — Configuration and Options Deep Dive**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Chapter Scope**

This chapter documents every option that `src/ws/core/handshake.js` actually reads from the `options` object passed to `handleUpgrade(req, socket, head, options = {})`.

The module reads only two option fields:

```js
options.allowedOrigins
options.compress
```

Everything else on the `options` object is ignored by `handshake.js`, although adjacent modules may forward additional fields to other layers such as `WebSocketConnection`. 

---

## **2. Configuration Surface**

### **Public configuration entry point**

```js
handleUpgrade(req, socket, head, options = {})
```

The fourth argument is optional. If omitted, the function uses an empty object:

```js
options = {}
```

Confirmed source signature:

```js
export function handleUpgrade(req, socket, head, options = {}) {
  // ...
}
```



---

## **3. Options Table**

| Option             | Type                                      |                                 Default | Meaning                                                               | Notes                                                                                   |
| ------------------ | ----------------------------------------- | --------------------------------------: | --------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `allowedOrigins`   | Any truthy value with `.includes(origin)` |               Not set by `handshake.js` | Enables strict origin allowlist validation.                           | If truthy, missing or unlisted origins are rejected with `403 Forbidden`.               |
| `compress`         | Any truthy/falsy value                    | Falsy unless caller passes truthy value | Enables accepting `permessage-deflate` when the client advertises it. | Adds `Sec-WebSocket-Extensions: permessage-deflate` and returns `'permessage-deflate'`. |
| Any other property | Any                                       |                                     N/A | Ignored by this module.                                               | May be used by router, realtime, or connection layers, but not by `handshake.js`.       |

> Warning
> `handshake.js` does not validate option types. A truthy `allowedOrigins` value without `.includes()` can throw at runtime.

---

## **4. Default Behavior With No Options**

Calling `handleUpgrade()` without options is valid:

```js
const extensions = handleUpgrade(req, socket, head);
```

Equivalent configuration:

```js
const extensions = handleUpgrade(req, socket, head, {});
```

### **Behavior with default `{}`**

| Behavior                      | Default result |
| ----------------------------- | -------------- |
| Origin validation             | Disabled       |
| Compression negotiation       | Disabled       |
| Successful return value       | `''`           |
| Failure return value          | `null`         |
| WebSocket version enforcement | Still enabled  |
| Method/header/key validation  | Still enabled  |

The strict WebSocket version check is not configurable in this module. It always compares the request version to `WS_VERSION`, which is exported as `'13'`.  

---

## **5. Option: `allowedOrigins`**

### **Purpose**

`allowedOrigins` enables origin allowlist validation during the HTTP Upgrade handshake. It is the only origin-related configuration used by `handshake.js`.

### **Source behavior**

```js
if (options.allowedOrigins) {
  if (!origin || !options.allowedOrigins.includes(origin)) {
    abortHandshake(socket, 403, 'Forbidden');
    return null;
  }
}
```



### **Recommended shape**

```js
{
  allowedOrigins: [
    'https://app.example.com',
    'https://admin.example.com'
  ]
}
```

The code only requires that `allowedOrigins` is truthy and has an `.includes(origin)` method. An array is the clearest and safest choice.

---

## **6. `allowedOrigins` Behavior Matrix**

| `allowedOrigins` value        | Request `Origin` header   | Result               |
| ----------------------------- | ------------------------- | -------------------- |
| `undefined`                   | Missing                   | Origin check skipped |
| `undefined`                   | Present                   | Origin check skipped |
| `null`                        | Missing                   | Origin check skipped |
| `null`                        | Present                   | Origin check skipped |
| `[]`                          | Missing                   | `403 Forbidden`      |
| `[]`                          | Any origin                | `403 Forbidden`      |
| `['https://app.example.com']` | Missing                   | `403 Forbidden`      |
| `['https://app.example.com']` | `https://app.example.com` | Passes               |
| `['https://app.example.com']` | `https://evil.example`    | `403 Forbidden`      |

> Note
> An empty array is truthy in JavaScript, so `allowedOrigins: []` enables origin validation and rejects every request because no origin can be included.

---

## **7. `allowedOrigins` Failure Response**

When origin validation fails, the module calls:

```js
abortHandshake(socket, 403, 'Forbidden');
```

The generated response is:

```txt
HTTP/1.1 403 Forbidden
Connection: close

```

Then the helper calls:

```js
socket.end(response);
socket.destroy();
```



### **Operational effect**

| Step                                     | Behavior                          |
| ---------------------------------------- | --------------------------------- |
| Request origin is missing or not allowed | Upgrade fails                     |
| HTTP response                            | `403 Forbidden`                   |
| Return value                             | `null`                            |
| Socket lifecycle                         | `end(response)`, then `destroy()` |
| Caller responsibility                    | Stop handling the socket          |

---

## **8. CSWSH Protection Boundary**

Origin allowlisting can help mitigate Cross-Site WebSocket Hijacking for browser clients, but only when configured.

### **Implemented by `handshake.js`**

| Protection                                                  |      Status |
| ----------------------------------------------------------- | ----------: |
| Reject missing `Origin` when allowlist is enabled           | ✅ Confirmed |
| Reject origin not present in `allowedOrigins`               | ✅ Confirmed |
| Allow all origins when `allowedOrigins` is omitted or falsy | ✅ Confirmed |

### **Not implemented by `handshake.js`**

| Feature                           |            Status |
| --------------------------------- | ----------------: |
| Wildcard origin matching          | ❌ Not implemented |
| Regex origin matching             | ❌ Not implemented |
| Case-normalized origin comparison | ❌ Not implemented |
| URL parsing before comparison     | ❌ Not implemented |
| Cookie/session authentication     | ❌ Not implemented |
| Token validation                  | ❌ Not implemented |
| IP-based allow/deny lists         | ❌ Not implemented |

> Warning
> The comparison is exact `.includes(origin)` behavior. If your allowlist contains `https://example.com`, it does not automatically match `https://example.com/`, `http://example.com`, or subdomains.

---

## **9. Safe `allowedOrigins` Patterns**

### **9.1 Single production frontend**

```js
const extensions = handleUpgrade(req, socket, head, {
  allowedOrigins: ['https://app.example.com']
});

if (extensions === null) return;
```

### **9.2 Multiple trusted frontends**

```js
const extensions = handleUpgrade(req, socket, head, {
  allowedOrigins: [
    'https://app.example.com',
    'https://admin.example.com',
    'https://dashboard.example.com'
  ]
});

if (extensions === null) return;
```

### **9.3 Environment-based allowlist**

```js
const allowedOrigins =
  process.env.NODE_ENV === 'production'
    ? ['https://app.example.com']
    : ['http://localhost:5173', 'http://127.0.0.1:5173'];

const extensions = handleUpgrade(req, socket, head, {
  allowedOrigins
});

if (extensions === null) return;
```

> Tip
> Use exact origins, including scheme and port where applicable.

---

## **10. Unsafe or Fragile `allowedOrigins` Patterns**

### **10.1 Passing a truthy non-array without `.includes()`**

```js
handleUpgrade(req, socket, head, {
  allowedOrigins: true
});
```

This can throw because the code attempts:

```js
options.allowedOrigins.includes(origin)
```

### **10.2 Expecting wildcard support**

```js
handleUpgrade(req, socket, head, {
  allowedOrigins: ['*.example.com']
});
```

This does not implement wildcard matching. It only checks whether the exact `Origin` string is included.

### **10.3 Assuming origin validation is enabled by default**

```js
handleUpgrade(req, socket, head);
```

This performs no origin check.

---

## **11. Option: `compress`**

### **Purpose**

`compress` enables handshake-level acceptance of `permessage-deflate`.

### **Source behavior**

```js
let negotiatedExtensions = '';

if (options.compress && headers['sec-websocket-extensions']) {
  if (headers['sec-websocket-extensions'].includes('permessage-deflate')) {
    negotiatedExtensions = 'permessage-deflate';
    responseHeaders.push(`Sec-WebSocket-Extensions: ${negotiatedExtensions}`);
  }
}
```



### **Recommended shape**

```js
{
  compress: true
}
```

The code treats any truthy value as enabled and any falsy value as disabled.

---

## **12. `compress` Behavior Matrix**

| `compress` value | Client `Sec-WebSocket-Extensions` header     | Result                                   |
| ---------------: | -------------------------------------------- | ---------------------------------------- |
|      `undefined` | Missing                                      | No compression                           |
|      `undefined` | `permessage-deflate`                         | No compression                           |
|          `false` | `permessage-deflate`                         | No compression                           |
|           `true` | Missing                                      | No compression                           |
|           `true` | `x-custom`                                   | No compression                           |
|           `true` | `permessage-deflate`                         | Compression accepted                     |
|           `true` | `permessage-deflate; client_max_window_bits` | Compression accepted, parameters ignored |

When compression is not accepted but the rest of the handshake is valid, the function still returns success with:

```js
''
```

When compression is accepted, it returns:

```js
'permessage-deflate'
```



---

## **13. `compress` Success Response**

When compression is accepted, the successful `101` response includes:

```txt
Sec-WebSocket-Extensions: permessage-deflate
```

Full response shape:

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

## **14. Compression Parameters Are Not Configurable Here**

`handshake.js` does not read any compression-specific configuration beyond `compress`.

### **Not read by this module**

| Option                    |                              Status |
| ------------------------- | ----------------------------------: |
| `serverNoContextTakeover` |                   ❌ Not implemented |
| `clientNoContextTakeover` |                   ❌ Not implemented |
| `serverMaxWindowBits`     |                   ❌ Not implemented |
| `clientMaxWindowBits`     |                   ❌ Not implemented |
| `level`                   |                   ❌ Not implemented |
| `memLevel`                |                   ❌ Not implemented |
| `threshold`               | ❌ Not implemented in `handshake.js` |
| `compressThresholdBytes`  |        ❌ Not read by `handshake.js` |

`compressThresholdBytes` is a connection-layer send option/default, not a handshake option. `WebSocketConnection` uses a default threshold of `1024` bytes when deciding whether to compress outbound messages after compression has already been negotiated. 

---

## **15. Compression Integration With `WebSocketConnection`**

`handleUpgrade()` returns the negotiated extension string. Callers pass it to `WebSocketConnection`:

```js
const extensions = handleUpgrade(req, socket, head, {
  compress: true
});

if (extensions === null) return;

const ws = new WebSocketConnection(socket, head, extensions);
```

`WebSocketConnection` computes its compression state from:

```js
this.isCompressed = extensions.includes('permessage-deflate');
```



### **Effect of returned value**

| `handleUpgrade()` return | Connection state         |
| ------------------------ | ------------------------ |
| `''`                     | `isCompressed === false` |
| `'permessage-deflate'`   | `isCompressed === true`  |

> Warning
> Pass the returned extension string unchanged. Replacing it with `true`, `false`, or an object can break the connection constructor because the connection calls `.includes(...)` on the value it receives.

---

## **16. Compression Work Is Not Done in `handshake.js`**

`handshake.js` only writes the handshake extension header. Actual compression and decompression are delegated to other modules.

| Layer           | Responsibility                                                                                |
| --------------- | --------------------------------------------------------------------------------------------- |
| `handshake.js`  | Accepts or declines `permessage-deflate` in the HTTP Upgrade response.                        |
| `connection.js` | Uses the negotiated extension string to validate RSV1 frames and decide outbound compression. |
| `compressor.js` | Uses `node:zlib` raw deflate/inflate helpers through promisified functions.                   |

`compressor.js` exports `compressMessage(buffer)` and `decompressMessage(buffer)`, both async functions backed by `zlib.deflateRaw` and `zlib.inflateRaw`. 

---

## **17. Options Ignored by `handshake.js`**

The `options` object can contain extra properties, but this module ignores them.

### **Common extra properties not read here**

| Option                  | Used by `handshake.js`? | Likely owner if present                   |
| ----------------------- | ----------------------: | ----------------------------------------- |
| `heartbeatIntervalMs`   |                    ❌ No | `WebSocketConnection` constructor options |
| `outgoingHighWaterMark` |                    ❌ No | `WebSocketConnection` constructor options |
| `path`                  |                    ❌ No | `RealtimeIO.attach()` path filtering      |
| `dynamicNamespaces`     |                    ❌ No | `RealtimeIO` namespace behavior           |
| `namespaceQueryKey`     |                    ❌ No | `RealtimeIO` namespace resolution         |
| `webrtc`                |                    ❌ No | `SocketIOSkin` / `WebRTCSignalingHub`     |
| `stun`                  |                    ❌ No | `SocketIOSkin` / `StunServer`             |
| `server`                |                    ❌ No | Entrypoint/server wrapper code            |
| `port`                  |                    ❌ No | Entrypoint/server wrapper code            |

For example, `ExpressSkin` forwards `heartbeatIntervalMs` and `outgoingHighWaterMark` to `WebSocketConnection`, not to `handleUpgrade()` behavior. The router still passes its entire `this.options` object into `handleUpgrade()`, but `handshake.js` only reads `allowedOrigins` and `compress`.  

---

## **18. Caller Defaults vs Module Defaults**

`handshake.js` itself uses only the default function parameter:

```js
options = {}
```

Adjacent layers often define their own defaults before calling it.

### **Router skin defaults**

`ExpressSkin` initializes:

```js
this.options = {
  allowedOrigins: options.allowedOrigins || null,
  compress: options.compress || false,
  ...options
};
```

Then passes:

```js
handleUpgrade(req, socket, head, this.options)
```



### **Realtime engine defaults**

`RealtimeIO` initializes:

```js
this.options = {
  path: options.path || '/',
  dynamicNamespaces: options.dynamicNamespaces !== false,
  namespaceQueryKey: options.namespaceQueryKey || 'nsp',
  allowedOrigins: options.allowedOrigins || null,
  compress: options.compress || false,
  ...options
};
```

Then passes:

```js
handleUpgrade(req, socket, head, this.options)
```



### **Socket.IO-style skin defaults**

`SocketIOSkin` initializes `allowedOrigins` and `compress`, then delegates upgrade behavior through `RealtimeIO`. 

> Note
> These defaults belong to adjacent modules. The handshake module itself does not create `null` or `false` defaults; it only receives an object and checks truthiness.

---

## **19. Integration: Router Skin Option Flow**

`ExpressSkin` uses the handshake options this way:

```txt
new ExpressSkin(httpServer, options)
        |
        v
this.options = {
  allowedOrigins: options.allowedOrigins || null,
  compress: options.compress || false,
  ...options
}
        |
        v
server.on('upgrade')
        |
        v
route + middleware checks
        |
        v
handleUpgrade(req, socket, head, this.options)
        |
        v
new WebSocketConnection(socket, head, extensions, {
  heartbeatIntervalMs: this.options.heartbeatIntervalMs,
  outgoingHighWaterMark: this.options.outgoingHighWaterMark
})
```

Confirmed behavior:

| Option                  | Used by                          |
| ----------------------- | -------------------------------- |
| `allowedOrigins`        | `handleUpgrade()`                |
| `compress`              | `handleUpgrade()`                |
| `heartbeatIntervalMs`   | `WebSocketConnection` via router |
| `outgoingHighWaterMark` | `WebSocketConnection` via router |



---

## **20. Integration: Realtime Engine Option Flow**

`RealtimeIO.attach(server)` uses options this way:

```txt
new RealtimeIO(options)
        |
        v
this.options includes path, namespace, allowedOrigins, compress
        |
        v
server.on('upgrade')
        |
        v
optional path filtering
        |
        v
handleUpgrade(req, socket, head, this.options)
        |
        v
new WebSocketConnection(socket, head, extensions)
        |
        v
this.plug(ws, req)
```

Confirmed behavior:

| Option              | Used by                              |
| ------------------- | ------------------------------------ |
| `path`              | `RealtimeIO.attach()` path filtering |
| `allowedOrigins`    | `handleUpgrade()`                    |
| `compress`          | `handleUpgrade()`                    |
| `dynamicNamespaces` | `RealtimeIO._createSocket()`         |
| `namespaceQueryKey` | `RealtimeIO._resolveNamespace()`     |



---

## **21. Configuration Examples**

### **21.1 No origin lock, no compression**

```js
const extensions = handleUpgrade(req, socket, head);

if (extensions === null) {
  return;
}
```

Behavior:

| Setting           | Result   |
| ----------------- | -------- |
| Origin check      | Disabled |
| Compression       | Disabled |
| Return on success | `''`     |

---

### **21.2 Origin-locked server**

```js
const extensions = handleUpgrade(req, socket, head, {
  allowedOrigins: ['https://app.example.com']
});

if (extensions === null) {
  return;
}
```

Behavior:

| Request origin            | Result          |
| ------------------------- | --------------- |
| `https://app.example.com` | Passes          |
| Missing `Origin`          | `403 Forbidden` |
| Any other origin          | `403 Forbidden` |

---

### **21.3 Compression-enabled server**

```js
const extensions = handleUpgrade(req, socket, head, {
  compress: true
});

if (extensions === null) {
  return;
}

console.log(extensions);
// '' or 'permessage-deflate'
```

Behavior:

| Client offer                  | Return                 |
| ----------------------------- | ---------------------- |
| No `Sec-WebSocket-Extensions` | `''`                   |
| `permessage-deflate`          | `'permessage-deflate'` |

---

### **21.4 Origin lock plus compression**

```js
const extensions = handleUpgrade(req, socket, head, {
  allowedOrigins: ['https://app.example.com'],
  compress: true
});

if (extensions === null) {
  return;
}
```

This configuration enforces the origin allowlist and accepts `permessage-deflate` only if the client advertises it.

---

### **21.5 Router skin configuration**

```js
import { ExpressSkin } from './src/ws/skins/router/index.js';

const router = new ExpressSkin(httpServer, {
  allowedOrigins: ['https://app.example.com'],
  compress: true,
  heartbeatIntervalMs: 15_000,
  outgoingHighWaterMark: 2 * 1024 * 1024
});
```

In this example:

| Option                  | Owner                 |
| ----------------------- | --------------------- |
| `allowedOrigins`        | `handleUpgrade()`     |
| `compress`              | `handleUpgrade()`     |
| `heartbeatIntervalMs`   | `WebSocketConnection` |
| `outgoingHighWaterMark` | `WebSocketConnection` |



---

### **21.6 Realtime engine configuration**

```js
import { RealtimeIO } from './src/ws/engine/RealtimeIO.js';

const io = new RealtimeIO({
  path: '/ws',
  namespaceQueryKey: 'nsp',
  allowedOrigins: ['https://app.example.com'],
  compress: true
});

io.attach(httpServer);
```

In this example:

| Option              | Owner                            |
| ------------------- | -------------------------------- |
| `path`              | `RealtimeIO.attach()`            |
| `namespaceQueryKey` | `RealtimeIO._resolveNamespace()` |
| `allowedOrigins`    | `handleUpgrade()`                |
| `compress`          | `handleUpgrade()`                |



---

## **22. Configuration Anti-Patterns**

### **22.1 Using a broad allowlist unintentionally**

```js
const extensions = handleUpgrade(req, socket, head, {
  allowedOrigins: null
});
```

This disables origin validation. Use a real list in production browser-facing deployments.

---

### **22.2 Using `compress: true` as a requirement**

```js
const extensions = handleUpgrade(req, socket, head, {
  compress: true
});
```

This does not require clients to support compression. If the client does not advertise `permessage-deflate`, the upgrade can still succeed with `''`.

---

### **22.3 Treating extension string as boolean**

```js
const extensions = handleUpgrade(req, socket, head, {
  compress: true
});

if (!extensions) {
  return; // Wrong: '' can mean successful no-compression upgrade.
}
```

Use:

```js
if (extensions === null) {
  return;
}
```

---

### **22.4 Expecting custom headers from options**

```js
handleUpgrade(req, socket, head, {
  headers: {
    'X-App': 'example'
  }
});
```

`handshake.js` does not read or write custom success headers from options.

---

## **23. Configuration Validation Responsibility**

`handshake.js` does not validate the shape of the `options` object. Production callers should validate configuration before passing it into upgrade handling.

### **Example validation wrapper**

```js
function normalizeHandshakeOptions(options = {}) {
  const out = {};

  if (Array.isArray(options.allowedOrigins)) {
    out.allowedOrigins = options.allowedOrigins;
  }

  out.compress = options.compress === true;

  return out;
}

const extensions = handleUpgrade(
  req,
  socket,
  head,
  normalizeHandshakeOptions(userOptions)
);
```

### **Why this helps**

| Risk                    | Validation benefit                   |
| ----------------------- | ------------------------------------ |
| `allowedOrigins: true`  | Avoids runtime `.includes()` failure |
| `compress: 'yes'`       | Avoids accidental truthy compression |
| Untrusted config object | Narrows options to known fields      |

---

## **24. Runtime Effects of Options**

| Option           |            Mutates socket? |                       Changes response? |                  Changes return value? |                                  Changes later connection behavior? |
| ---------------- | -------------------------: | --------------------------------------: | -------------------------------------: | ------------------------------------------------------------------: |
| `allowedOrigins` |            On failure, yes |        Yes, can produce `403 Forbidden` |                 Yes, can return `null` |                            Prevents connection creation if rejected |
| `compress`       | No direct failure behavior | Yes, can add `Sec-WebSocket-Extensions` | Yes, can return `'permessage-deflate'` | Yes, enables `WebSocketConnection.isCompressed` when passed forward |

---

## **25. Security Notes for Configuration**

| Configuration area         | Security impact                                                                          |
| -------------------------- | ---------------------------------------------------------------------------------------- |
| `allowedOrigins` omitted   | Browser-origin WebSocket attempts are not restricted by this module.                     |
| `allowedOrigins` enabled   | Missing or unlisted origins are rejected before the WebSocket connection is established. |
| `compress` enabled         | Adds CPU/memory cost in later compression paths.                                         |
| `compress` disabled        | RSV1 compressed frames are not considered negotiated by `WebSocketConnection`.           |
| Extra auth-related options | Ignored by this module; use router/realtime middleware for authentication.               |
| TLS options                | Ignored by this module; TLS must be handled by the surrounding server/proxy.             |

> Warning
> `allowedOrigins` is not a replacement for authentication. It is an origin policy check for the HTTP Upgrade request.

---

## **26. Code/Comment Mismatch Notes**

| Area                                          | Comment or implication                         | Executable behavior                                                     | Documentation conclusion                            |
| --------------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------- |
| `options` JSDoc says “Security configuration” | Could imply a broader security options object. | Only `allowedOrigins` and `compress` are read.                          | Document only those two options for `handshake.js`. |
| “CSWSH Protection”                            | Could imply always-on protection.              | Origin validation runs only when `options.allowedOrigins` is truthy.    | Origin protection is opt-in.                        |
| “Extension Negotiation”                       | Could imply full negotiation.                  | Only checks whether the extension header includes `permessage-deflate`. | Document minimal token acceptance only.             |
| “default settings” comment for compression    | Could imply configurable defaults.             | No compression parameters are parsed or emitted.                        | No RFC 7692 tuning is exposed here.                 |

---

## **27. Configuration Checklist**

Use this checklist when configuring `handleUpgrade()` directly:

| Check                           | Recommended action                                                                      |
| ------------------------------- | --------------------------------------------------------------------------------------- |
| Do you serve browser clients?   | Provide `allowedOrigins`.                                                               |
| Do you need compression?        | Set `compress: true`, then pass the returned extension string to `WebSocketConnection`. |
| Do you need authentication?     | Implement it outside `handshake.js`.                                                    |
| Do you need subprotocols?       | This module does not implement them.                                                    |
| Do you need TLS?                | Terminate TLS in Node HTTPS server, reverse proxy, or infrastructure.                   |
| Do you pass extra options?      | Confirm which adjacent module actually reads them.                                      |
| Do you check failure correctly? | Use `extensions === null`.                                                              |
| Do you validate config shape?   | Normalize options before passing them into production upgrade handling.                 |

---

## **28. Chapter 6 Summary**

`handshake.js` has a small configuration surface. It reads `allowedOrigins` to optionally enforce exact origin allowlisting and `compress` to optionally accept `permessage-deflate` when the client advertises it. No other options affect this module. Origin validation is opt-in and exact-match only. Compression negotiation is minimal and does not parse RFC 7692 parameters. Extra options such as heartbeat intervals, queue caps, paths, namespaces, WebRTC settings, and STUN settings belong to adjacent modules, not the handshake layer. A failed configuration-driven origin check returns `null` after writing `403 Forbidden` and destroying the socket; a successful no-extension handshake returns `''`, not `null`.

Reply: “Begin Chapter 7” to continue.
