# **RawNode WebSocket — src/ws/core/handshake.js Documentation**

## **CHAPTER 15 — Consumer Contracts, Adapter Boundaries, and Hardened Wrapper Patterns**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Chapter Scope**

This chapter documents how external consumers should wrap, adapt, and call `src/ws/core/handshake.js` safely without changing its public contract.

The module exposes one public function:

```js
handleUpgrade(req, socket, head, options = {}) → string | null
```

It is designed for Node HTTP `upgrade` event inputs. It does not normalize arbitrary request objects, validate every possible header type, authenticate users, negotiate subprotocols, process `head`, or construct `WebSocketConnection`.

This chapter provides caller-owned wrapper patterns for production integration while preserving the confirmed behavior of `handshake.js`.

---

## **2. Consumer Contract Summary**

| Contract                                       | Required caller behavior                                           |
| ---------------------------------------------- | ------------------------------------------------------------------ |
| Call from a Node-style HTTP upgrade flow       | Pass `req`, `socket`, and `head` from `server.on('upgrade', ...)`. |
| Treat only `null` as failure                   | `''` is a successful no-extension handshake.                       |
| Stop immediately after failure                 | A failed socket is already destroyed or ended/destroyed.           |
| Pass returned extension string unchanged       | `WebSocketConnection` expects a string-like value.                 |
| Pass original `head` into the connection layer | `handshake.js` does not consume `head`.                            |
| Normalize options before production use        | `allowedOrigins` and `compress` are truthiness-based.              |
| Keep auth outside this module                  | Use middleware, route checks, or application logic.                |
| Keep TLS outside this module                   | Use HTTPS server, reverse proxy, or infrastructure TLS.            |

---

## **3. Direct Consumer Pattern**

### **Recommended shape**

```js
server.on('upgrade', (req, socket, head) => {
  const extensions = handleUpgrade(req, socket, head, {
    allowedOrigins: ['https://app.example.com'],
    compress: true
  });

  if (extensions === null) {
    return;
  }

  const ws = new WebSocketConnection(socket, head, extensions);
});
```

### **Why this is correct**

| Line                                                | Reason                                                             |
| --------------------------------------------------- | ------------------------------------------------------------------ |
| `handleUpgrade(req, socket, head, options)`         | Lets the handshake module validate and write the HTTP response.    |
| `if (extensions === null) return`                   | Preserves the difference between failure and no-extension success. |
| `new WebSocketConnection(socket, head, extensions)` | Transfers the open upgraded socket into the connection layer.      |
| `head` passed unchanged                             | Preserves any leftover bytes after the HTTP upgrade boundary.      |
| `extensions` passed unchanged                       | Preserves compression negotiation state.                           |

---

## **4. Consumer Anti-Patterns**

### **4.1 Falsy return checks**

```js
const extensions = handleUpgrade(req, socket, head, options);

if (!extensions) {
  return;
}
```

This is incorrect because successful handshakes without negotiated extensions return:

```js
''
```

Use:

```js
if (extensions === null) {
  return;
}
```

---

### **4.2 Reusing the socket after failure**

```js
const extensions = handleUpgrade(req, socket, head, options);

if (extensions === null) {
  socket.write('HTTP/1.1 500 Internal Server Error\r\n\r\n');
}
```

This is unsafe. On failure, `handshake.js` has already destroyed the socket or called `socket.end(response)` followed by `socket.destroy()`.

---

### **4.3 Replacing the extension string**

```js
const extensions = handleUpgrade(req, socket, head, options);

if (extensions === null) return;

const ws = new WebSocketConnection(socket, head, Boolean(extensions));
```

This is unsafe because the connection layer expects a string-like extension value and checks for `permessage-deflate`.

Correct:

```js
const ws = new WebSocketConnection(socket, head, extensions);
```

---

### **4.4 Dropping `head`**

```js
const ws = new WebSocketConnection(socket, Buffer.alloc(0), extensions);
```

This can lose bytes that arrived with the HTTP upgrade event.

Correct:

```js
const ws = new WebSocketConnection(socket, head, extensions);
```

---

## **5. Hardened Option Normalizer**

`handshake.js` reads only:

```js
options.allowedOrigins
options.compress
```

It does not validate either option’s type. Production callers should normalize configuration before upgrade traffic begins.

### **Normalizer**

```js
export function normalizeHandshakeOptions(input = {}) {
  const allowedOrigins = Array.isArray(input.allowedOrigins)
    ? input.allowedOrigins.filter((origin) => (
        typeof origin === 'string' &&
        origin.length > 0
      ))
    : null;

  return {
    allowedOrigins,
    compress: input.compress === true
  };
}
```

### **Usage**

```js
const handshakeOptions = normalizeHandshakeOptions({
  allowedOrigins: process.env.WS_ALLOWED_ORIGINS
    ?.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),

  compress: process.env.WS_COMPRESS === 'true'
});
```

### **Protection gained**

| Risk                           | Normalizer effect                                         |
| ------------------------------ | --------------------------------------------------------- |
| `allowedOrigins: true`         | Converts to `null`; avoids `.includes()` runtime failure. |
| `allowedOrigins` as raw string | Converts only if caller splits into array first.          |
| Empty allowlist entries        | Removes them.                                             |
| `compress: 'false'`            | Converts to `false`.                                      |
| Accidental truthy compression  | Prevented unless value is exactly `true`.                 |

---

## **6. Hardened Direct Upgrade Wrapper**

This wrapper keeps `handshake.js` unchanged while adding caller-owned option normalization and connection construction.

```js
import { handleUpgrade } from './src/ws/core/handshake.js';
import { WebSocketConnection } from './src/ws/core/connection.js';

export function createUpgradeHandler({
  allowedOrigins = null,
  compress = false,
  connectionOptions = {},
  onConnection
} = {}) {
  const handshakeOptions = normalizeHandshakeOptions({
    allowedOrigins,
    compress
  });

  return function onUpgrade(req, socket, head) {
    const extensions = handleUpgrade(req, socket, head, handshakeOptions);

    if (extensions === null) {
      return;
    }

    const ws = new WebSocketConnection(
      socket,
      head,
      extensions,
      connectionOptions
    );

    if (typeof onConnection === 'function') {
      onConnection(ws, req);
    }
  };
}
```

### **Usage**

```js
server.on('upgrade', createUpgradeHandler({
  allowedOrigins: ['https://app.example.com'],
  compress: true,
  connectionOptions: {
    heartbeatIntervalMs: 30_000,
    outgoingHighWaterMark: 4 * 1024 * 1024
  },
  onConnection(ws, req) {
    ws.on('message', (message) => {
      ws.send(message);
    });
  }
}));
```

### **Boundary note**

| Option                  | Owner                 |
| ----------------------- | --------------------- |
| `allowedOrigins`        | `handshake.js`        |
| `compress`              | `handshake.js`        |
| `heartbeatIntervalMs`   | `WebSocketConnection` |
| `outgoingHighWaterMark` | `WebSocketConnection` |
| `onConnection`          | Caller wrapper        |

---

## **7. Pre-Handshake Route Filter Wrapper**

`handshake.js` does not inspect `req.url`. Route filtering must happen before calling it.

```js
function createPathFilteredUpgradeHandler({
  path = '/ws',
  handshakeOptions,
  onConnection
}) {
  return function onUpgrade(req, socket, head) {
    const pathname = req.url.split('?')[0];

    if (pathname !== path) {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const extensions = handleUpgrade(req, socket, head, handshakeOptions);

    if (extensions === null) {
      return;
    }

    const ws = new WebSocketConnection(socket, head, extensions);
    onConnection?.(ws, req);
  };
}
```

### **Why filtering before handshake matters**

Once `handleUpgrade()` writes `101 Switching Protocols`, the connection has moved out of HTTP status-response territory. HTTP route rejection should happen before the upgrade succeeds.

---

## **8. Pre-Handshake Authentication Wrapper**

`handshake.js` does not authenticate. A caller can reject before upgrade when authentication can be determined from the HTTP request.

```js
function createAuthenticatedUpgradeHandler({
  authenticate,
  handshakeOptions,
  onConnection
}) {
  return function onUpgrade(req, socket, head) {
    const authorized = authenticate(req);

    if (!authorized) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const extensions = handleUpgrade(req, socket, head, handshakeOptions);

    if (extensions === null) {
      return;
    }

    const ws = new WebSocketConnection(socket, head, extensions);
    onConnection?.(ws, req);
  };
}
```

### **Usage**

```js
server.on('upgrade', createAuthenticatedUpgradeHandler({
  handshakeOptions: {
    allowedOrigins: ['https://app.example.com'],
    compress: true
  },

  authenticate(req) {
    const url = new URL(req.url, 'http://localhost');
    return url.searchParams.get('token') === process.env.WS_TOKEN;
  },

  onConnection(ws) {
    ws.send('authenticated');
  }
}));
```

> Warning
> Query-string tokens can appear in logs, browser history, and proxy traces. The wrapper is a pattern, not a recommendation to use query credentials in every deployment.

---

## **9. Adapter Boundary for Non-Node Request Shapes**

`handleUpgrade()` expects Node-style lowercase headers and string-like `upgrade` / `connection` values.

If another server adapter provides headers differently, normalize before calling.

### **Header normalizer**

```js
function normalizeHeaders(headers = {}) {
  const out = {};

  for (const [key, value] of Object.entries(headers)) {
    out[String(key).toLowerCase()] = Array.isArray(value)
      ? value.join(', ')
      : String(value);
  }

  return out;
}
```

### **Request normalizer**

```js
function normalizeUpgradeRequest(input) {
  return {
    method: String(input.method || '').toUpperCase(),
    url: input.url || '/',
    headers: normalizeHeaders(input.headers)
  };
}
```

### **Adapter usage**

```js
const normalizedReq = normalizeUpgradeRequest(adapterReq);

const extensions = handleUpgrade(
  normalizedReq,
  socket,
  head,
  handshakeOptions
);
```

### **Important boundary**

This adapter is caller-owned. `handshake.js` itself does not normalize:

| Field                | Source expectation        |
| -------------------- | ------------------------- |
| `req.method`         | Exact `'GET'`             |
| `headers.upgrade`    | String-like               |
| `headers.connection` | String-like               |
| header keys          | Lowercase Node-style keys |

---

## **10. Observability Wrapper**

`handshake.js` emits no events and logs nothing. Observability belongs outside the module.

### **Wrapper**

```js
function observedHandleUpgrade(req, socket, head, options = {}) {
  const startedAt = Date.now();

  const result = handleUpgrade(req, socket, head, options);

  console.log('[rawnode:ws:handshake]', {
    url: req.url,
    origin: req.headers.origin || null,
    version: req.headers['sec-websocket-version'] || null,
    offeredExtensions: req.headers['sec-websocket-extensions'] || null,
    accepted: result !== null,
    negotiatedExtensions: result,
    durationMs: Date.now() - startedAt
  });

  return result;
}
```

### **Safe logging checklist**

| Data                  |             Log? | Notes                                                  |
| --------------------- | ---------------: | ------------------------------------------------------ |
| Pathname              |     Usually safe | Strip query strings when they may contain credentials. |
| Origin                |           Useful | Helps debug `403 Forbidden`.                           |
| Version               |           Useful | Helps debug `426 Upgrade Required`.                    |
| Extension offer       |           Useful | Helps debug compression negotiation.                   |
| Cookies               |            Avoid | Can contain credentials.                               |
| Authorization headers |            Avoid | Sensitive.                                             |
| Full URL with query   | Avoid by default | May contain tokens.                                    |

---

## **11. Rejection Classification Wrapper**

This wrapper predicts the likely rejection category before calling `handleUpgrade()`. It is useful for metrics and logs.

```js
function classifyHandshakeCandidate(req, socket, options = {}) {
  if (!socket.readable || !socket.writable) {
    return 'socket-unusable';
  }

  const headers = req.headers || {};
  const upgrade = headers.upgrade;
  const connection = headers.connection;
  const key = headers['sec-websocket-key'];
  const version = headers['sec-websocket-version'];
  const origin = headers.origin;

  if (
    req.method !== 'GET' ||
    !upgrade || String(upgrade).toLowerCase() !== 'websocket' ||
    !connection || !String(connection).toLowerCase().includes('upgrade') ||
    !key
  ) {
    return 'bad-request';
  }

  if (version !== '13') {
    return 'wrong-version';
  }

  if (options.allowedOrigins) {
    if (!origin || !options.allowedOrigins.includes(origin)) {
      return 'forbidden-origin';
    }
  }

  return 'candidate-success';
}
```

### **Combined usage**

```js
function observedUpgrade(req, socket, head, options) {
  const predicted = classifyHandshakeCandidate(req, socket, options);
  const extensions = handleUpgrade(req, socket, head, options);

  console.log('[ws:upgrade]', {
    predicted,
    accepted: extensions !== null,
    extensions
  });

  return extensions;
}
```

> Warning
> The classifier uses `String(...)` defensively. The real `handleUpgrade()` source calls `.toLowerCase()` directly on header values. If adapter headers are not string-like, normalize them before calling the real function.

---

## **12. Wrapper Contract Tests**

When using wrappers around `handleUpgrade()`, test the wrapper without changing the module’s own expected behavior.

### **Test: no-extension success still constructs**

```js
const extensions = '';

if (extensions === null) {
  throw new Error('should not fail');
}

// Should continue to connection construction.
```

### **Test: failure stops**

```js
const extensions = null;

if (extensions === null) {
  // Should not construct connection.
}
```

### **Test: compression string is preserved**

```js
const extensions = 'permessage-deflate';

// Wrapper must pass this exact value to WebSocketConnection.
```

### **Test: `head` is preserved**

```js
const originalHead = Buffer.from([0x81, 0x00]);

// Wrapper should pass originalHead unchanged to WebSocketConnection.
```

---

## **13. Consumer Integration Checklist**

| Check                                                   | Required behavior                                        |
| ------------------------------------------------------- | -------------------------------------------------------- |
| Calls `handleUpgrade()` once per upgrade attempt        | Avoid duplicate response writes.                         |
| Checks `extensions === null`                            | Avoid dropping valid `''` success.                       |
| Does not write after `null`                             | Failed socket is terminal.                               |
| Constructs connection only after success                | `101` response must be written first.                    |
| Passes original `socket`                                | The upgraded TCP stream continues on that socket.        |
| Passes original `head`                                  | Preserves leftover bytes.                                |
| Passes returned `extensions` unchanged                  | Preserves compression negotiation.                       |
| Separates handshake options from connection options     | Prevents config confusion.                               |
| Performs route filtering before handshake               | Allows HTTP rejection before upgrade.                    |
| Performs pre-upgrade auth before handshake when desired | Allows HTTP `401` / `403` before upgrade.                |
| Handles post-upgrade auth with WebSocket close behavior | HTTP response status is no longer available after `101`. |

---

## **14. Adapter Compatibility Matrix**

| Consumer environment                        | Directly compatible? | Required action                                                  |
| ------------------------------------------- | -------------------: | ---------------------------------------------------------------- |
| Node `http.Server` `upgrade` event          |                ✅ Yes | Pass `req`, `socket`, `head` directly.                           |
| Node `https.Server` `upgrade` event         |                ✅ Yes | TLS is handled by server; pass upgrade inputs directly.          |
| Custom server with lowercase string headers |              Usually | Ensure socket methods and header values match expectations.      |
| Custom server with mixed-case headers       |     ⚠️ Needs adapter | Normalize header keys to lowercase.                              |
| Custom server with array header values      |     ⚠️ Needs adapter | Join or select string values before calling.                     |
| Browser runtime                             |                 ❌ No | This is a server-side Node module.                               |
| Fetch-style request object                  |      ❌ No direct use | Convert to Node-like shape if socket access exists.              |
| Test double socket                          |     ⚠️ Needs methods | Provide `readable`, `writable`, `write()`, `end()`, `destroy()`. |

---

## **15. Failure Ownership Matrix**

| Failure symptom                                                 | Owner                      | Why                                               |
| --------------------------------------------------------------- | -------------------------- | ------------------------------------------------- |
| `400 Bad Request`                                               | `handshake.js`             | Method/header/key validation failed.              |
| `426 Upgrade Required`                                          | `handshake.js`             | WebSocket version was not `'13'`.                 |
| `403 Forbidden`                                                 | `handshake.js`             | Origin allowlist rejected request.                |
| `404 Not Found` before handshake                                | Caller/router              | Path filtering is outside `handshake.js`.         |
| `401 Unauthorized` before handshake                             | Caller/router middleware   | Authentication is outside `handshake.js`.         |
| WebSocket close `1008 Unauthorized` after upgrade               | Realtime/application layer | Authorization happened after upgrade.             |
| `1002 Protocol Error: Compression not negotiated` after upgrade | Connection layer           | RSV1 frame handling occurs after handshake.       |
| Missing messages after `101`                                    | Caller/connection setup    | `handshake.js` does not construct the connection. |

---

## **16. Safe Wrapper Design Rules**

| Rule                                               | Reason                                       |
| -------------------------------------------------- | -------------------------------------------- |
| Keep wrappers thin                                 | Avoid hiding the `null` vs `''` contract.    |
| Normalize before calling                           | Prevent request/option shape runtime errors. |
| Reject routes before handshake                     | Keeps HTTP status responses available.       |
| Reject pre-upgrade auth before handshake           | Keeps HTTP auth responses available.         |
| Do not mutate `head`                               | Connection layer owns leftover bytes.        |
| Do not mutate `extensions`                         | Connection layer depends on the string.      |
| Do not retry on the same socket after failure      | Failed sockets are terminal.                 |
| Do not call `handleUpgrade()` twice for one socket | Would write duplicate responses.             |
| Do not add undocumented options silently           | Keep source and documentation aligned.       |

---

## **17. Copy/Paste Safe Direct Server**

```js
import { createServer } from 'node:http';
import { handleUpgrade } from './src/ws/core/handshake.js';
import { WebSocketConnection } from './src/ws/core/connection.js';

function normalizeHandshakeOptions(input = {}) {
  return {
    allowedOrigins: Array.isArray(input.allowedOrigins)
      ? input.allowedOrigins
      : null,

    compress: input.compress === true
  };
}

const server = createServer();

const handshakeOptions = normalizeHandshakeOptions({
  allowedOrigins: ['https://app.example.com'],
  compress: true
});

server.on('upgrade', (req, socket, head) => {
  const extensions = handleUpgrade(req, socket, head, handshakeOptions);

  if (extensions === null) {
    return;
  }

  const ws = new WebSocketConnection(socket, head, extensions);

  ws.on('message', (message, isBinary) => {
    console.log('message:', { message, isBinary });
    ws.send(message);
  });
});

server.listen(3000);
```

---

## **18. Copy/Paste Safe Path + Origin + Compression Server**

```js
import { createServer } from 'node:http';
import { handleUpgrade } from './src/ws/core/handshake.js';
import { WebSocketConnection } from './src/ws/core/connection.js';

const server = createServer();

const allowedOrigins = ['https://app.example.com'];

server.on('upgrade', (req, socket, head) => {
  const pathname = req.url.split('?')[0];

  if (pathname !== '/ws') {
    socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }

  const extensions = handleUpgrade(req, socket, head, {
    allowedOrigins,
    compress: true
  });

  if (extensions === null) {
    return;
  }

  const ws = new WebSocketConnection(socket, head, extensions);

  ws.on('message', (message) => {
    ws.send(message);
  });
});

server.listen(3000);
```

---

## **19. Copy/Paste Safe Observed Server**

```js
import { createServer } from 'node:http';
import { handleUpgrade } from './src/ws/core/handshake.js';
import { WebSocketConnection } from './src/ws/core/connection.js';

const server = createServer();

const options = {
  allowedOrigins: ['https://app.example.com'],
  compress: true
};

server.on('upgrade', (req, socket, head) => {
  const startedAt = Date.now();

  const extensions = handleUpgrade(req, socket, head, options);

  console.log('[rawnode:upgrade]', {
    path: req.url.split('?')[0],
    origin: req.headers.origin || null,
    version: req.headers['sec-websocket-version'] || null,
    accepted: extensions !== null,
    negotiatedExtensions: extensions,
    durationMs: Date.now() - startedAt
  });

  if (extensions === null) {
    return;
  }

  const ws = new WebSocketConnection(socket, head, extensions);

  ws.on('message', (message) => {
    ws.send(message);
  });
});

server.listen(3000);
```

---

## **20. Chapter 15 Summary**

Consumers should treat `handshake.js` as a narrow, synchronous protocol gate. Safe integration means normalizing configuration before calling, filtering routes or authentication before the upgrade when HTTP status responses are needed, checking only `extensions === null` for failure, never writing to a failed socket, and passing both the returned extension string and original `head` buffer unchanged into `WebSocketConnection`. Wrappers may add observability, routing, authentication, and adapter normalization, but they should not alter the module’s core contract: `null` is failure, `''` is successful no-extension upgrade, and `'permessage-deflate'` is successful compression negotiation.

Reply: “Begin Chapter 16” to continue.
