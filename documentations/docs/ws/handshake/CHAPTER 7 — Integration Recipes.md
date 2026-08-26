# **RawNode WebSocket — src/ws/core/handshake.js Documentation**

## **CHAPTER 7 — Integration Recipes**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Chapter Scope**

This chapter provides production-oriented recipes for integrating `src/ws/core/handshake.js` into real RawNode WebSocket server flows.

Every recipe is limited to behavior proven by `handshake.js` and its direct integration points. The module exposes one public API, `handleUpgrade(req, socket, head, options = {})`, which validates the HTTP Upgrade request, writes either a failure response or `101 Switching Protocols`, and returns `null`, `''`, or `'permessage-deflate'`. 

> Warning
> `handleUpgrade()` does not create a `WebSocketConnection`, authenticate users, negotiate subprotocols, terminate TLS, parse frames, or consume the `head` buffer. Recipes that construct a connection do so through the adjacent `WebSocketConnection` module.

---

## **2. Recipe Index**

| Recipe | Scenario                                    | Uses                                      |
| -----: | ------------------------------------------- | ----------------------------------------- |
|      1 | Minimal raw HTTP upgrade server             | `handleUpgrade()` + `WebSocketConnection` |
|      2 | Origin-locked browser WebSocket server      | `allowedOrigins`                          |
|      3 | Compression-enabled upgrade                 | `compress: true` + `permessage-deflate`   |
|      4 | Correct success/failure check               | `extensions === null`                     |
|      5 | Reject non-WebSocket paths before handshake | Pre-handshake route filter                |
|      6 | Route-based upgrade with `ExpressSkin`      | Router skin integration                   |
|      7 | Route-level middleware authorization        | Router middleware before handshake        |
|      8 | Realtime engine attachment                  | `RealtimeIO.attach()` integration         |
|      9 | Unit-test successful handshake output       | Fake socket test harness                  |
|     10 | Unit-test failure responses                 | `400`, `426`, `403` paths                 |
|     11 | Pass leftover `head` correctly              | Connection-layer head processing          |
|     12 | Safe production option normalization        | Prevent invalid `allowedOrigins` shape    |

---

## **3. Recipe 1 — Minimal Raw HTTP Upgrade Server**

### **Scenario**

Use `handleUpgrade()` directly inside a Node HTTP server’s `upgrade` event, then construct a `WebSocketConnection` only after the handshake succeeds.

### **Code**

```js
import { createServer } from 'node:http';
import { handleUpgrade } from './src/ws/core/handshake.js';
import { WebSocketConnection } from './src/ws/core/connection.js';

const server = createServer();

server.on('upgrade', (req, socket, head) => {
  const extensions = handleUpgrade(req, socket, head);

  if (extensions === null) {
    return;
  }

  const ws = new WebSocketConnection(socket, head, extensions);

  ws.on('message', (data, isBinary) => {
    console.log('received:', { data, isBinary });
    ws.send('hello from RawNode WebSocket');
  });
});

server.listen(3000);
```

### **Explanation**

`handleUpgrade()` validates the socket, required HTTP headers, strict WebSocket version, optional origin policy, and optional compression negotiation. On success it writes the `101 Switching Protocols` response and returns an extension string. It does not create the connection object. 

`WebSocketConnection` accepts `(socket, head, extensions = '', options = {})`, wires the socket to `FrameReceiver`, processes leftover `head` bytes when present, and starts the heartbeat timer. 

### **Gotchas**

| Gotcha               | Detail                                                                                  |
| -------------------- | --------------------------------------------------------------------------------------- |
| `''` means success   | A successful no-extension handshake returns the empty string.                           |
| `null` means failure | Failed handshakes return `null` and the socket is already destroyed or ended/destroyed. |
| No auth here         | This recipe accepts any client that passes protocol validation.                         |
| No TLS here          | Use HTTPS or a reverse proxy if transport encryption is required.                       |

### **Best Practices**

Use `extensions === null` as the failure check, pass the returned extension string unchanged into `WebSocketConnection`, and attach message/close handlers immediately after construction.

---

## **4. Recipe 2 — Origin-Locked Browser WebSocket Server**

### **Scenario**

Restrict browser-origin WebSocket upgrades to known frontends.

### **Code**

```js
import { createServer } from 'node:http';
import { handleUpgrade } from './src/ws/core/handshake.js';
import { WebSocketConnection } from './src/ws/core/connection.js';

const server = createServer();

const handshakeOptions = {
  allowedOrigins: [
    'https://app.example.com',
    'https://admin.example.com'
  ]
};

server.on('upgrade', (req, socket, head) => {
  const extensions = handleUpgrade(req, socket, head, handshakeOptions);

  if (extensions === null) {
    return;
  }

  const ws = new WebSocketConnection(socket, head, extensions);

  ws.on('message', (data) => {
    ws.send(`received: ${data}`);
  });
});

server.listen(3000);
```

### **Explanation**

When `options.allowedOrigins` is truthy, `handleUpgrade()` requires a request `Origin` header and checks it with `options.allowedOrigins.includes(origin)`. Missing or unlisted origins are rejected with:

```txt
HTTP/1.1 403 Forbidden
Connection: close

```

The failure path calls `socket.end(response)` and then `socket.destroy()`. 

### **Gotchas**

| Gotcha                                | Detail                                                                                              |
| ------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Exact match only                      | The code uses `.includes(origin)`. It does not parse URLs, normalize origins, or support wildcards. |
| Empty array rejects all               | `[]` is truthy, but no origin can match.                                                            |
| Not authentication                    | Origin checking does not prove user identity.                                                       |
| Non-browser clients may omit `Origin` | With `allowedOrigins` enabled, missing origin is rejected.                                          |

### **Best Practices**

Use exact scheme/host/port values such as `https://app.example.com` or `http://localhost:5173`. Validate the option shape before production startup.

---

## **5. Recipe 3 — Compression-Enabled Upgrade**

### **Scenario**

Allow clients that advertise `permessage-deflate` to negotiate compression during the handshake.

### **Code**

```js
import { createServer } from 'node:http';
import { handleUpgrade } from './src/ws/core/handshake.js';
import { WebSocketConnection } from './src/ws/core/connection.js';

const server = createServer();

server.on('upgrade', (req, socket, head) => {
  const extensions = handleUpgrade(req, socket, head, {
    compress: true
  });

  if (extensions === null) {
    return;
  }

  const ws = new WebSocketConnection(socket, head, extensions);

  console.log('negotiated extensions:', extensions || '(none)');

  ws.on('message', (data, isBinary) => {
    ws.send(data, {
      compress: true
    });
  });
});

server.listen(3000);
```

### **Explanation**

`handshake.js` accepts compression only when `options.compress` is truthy and the client’s `Sec-WebSocket-Extensions` header contains `permessage-deflate`. It adds:

```txt
Sec-WebSocket-Extensions: permessage-deflate
```

and returns:

```js
'permessage-deflate'
```

Otherwise the upgrade can still succeed and return `''`. 

`WebSocketConnection` then computes compression state through:

```js
this.isCompressed = extensions.includes('permessage-deflate');
```

and performs actual raw deflate/inflate work through the adjacent compressor module.  

### **Gotchas**

| Gotcha                                | Detail                                                                                                    |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `compress: true` is not a requirement | Clients that do not offer `permessage-deflate` can still upgrade successfully.                            |
| Parameters are ignored                | The response is only `permessage-deflate`; parameters such as `client_max_window_bits` are not preserved. |
| Compression is not performed here     | `handshake.js` negotiates the extension string only.                                                      |
| RSV1 validation happens later         | The connection closes RSV1 frames if compression was not negotiated.                                      |

### **Best Practices**

Enable compression only when needed, pass `extensions` unchanged, and use connection-level send options to control per-message compression.

---

## **6. Recipe 4 — Correctly Check Handshake Success**

### **Scenario**

Avoid accidentally rejecting valid no-extension handshakes.

### **Code**

```js
const extensions = handleUpgrade(req, socket, head, options);

// Correct:
if (extensions === null) {
  return;
}

// Success:
// extensions is either '' or 'permessage-deflate'.
const ws = new WebSocketConnection(socket, head, extensions);
```

### **Incorrect Pattern**

```js
const extensions = handleUpgrade(req, socket, head, options);

// Incorrect:
if (!extensions) {
  return;
}
```

### **Explanation**

`handleUpgrade()` returns:

| Return value           | Meaning                           |
| ---------------------- | --------------------------------- |
| `null`                 | Failure                           |
| `''`                   | Success, no negotiated extensions |
| `'permessage-deflate'` | Success, compression negotiated   |

The function initializes `negotiatedExtensions` to `''`, returns it after a successful response write, and returns `null` only on failure paths. 

### **Gotchas**

| Gotcha                          | Detail                                                            |
| ------------------------------- | ----------------------------------------------------------------- |
| `''` is falsy                   | `if (!extensions)` breaks valid no-compression clients.           |
| Failed socket is already closed | Do not write a second response after `null`.                      |
| Connection expects string       | `WebSocketConnection` calls `.includes()` on the extension value. |

### **Best Practices**

Always use `extensions === null` for failure detection.

---

## **7. Recipe 5 — Reject Non-WebSocket Paths Before Handshake**

### **Scenario**

Only allow upgrades on a specific URL path and reject everything else before calling `handleUpgrade()`.

### **Code**

```js
import { createServer } from 'node:http';
import { handleUpgrade } from './src/ws/core/handshake.js';
import { WebSocketConnection } from './src/ws/core/connection.js';

const server = createServer();

server.on('upgrade', (req, socket, head) => {
  const path = req.url.split('?')[0];

  if (path !== '/ws') {
    socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }

  const extensions = handleUpgrade(req, socket, head, {
    allowedOrigins: ['https://app.example.com'],
    compress: true
  });

  if (extensions === null) {
    return;
  }

  const ws = new WebSocketConnection(socket, head, extensions);
  ws.on('message', (msg) => ws.send(msg));
});

server.listen(3000);
```

### **Explanation**

`handshake.js` does not inspect paths. It validates the protocol-level upgrade only. Path filtering belongs to the caller or a skin layer.

The router skin performs a similar path match through:

```js
const path = url.split('?')[0];
return this.routes.get(path);
```

and writes `HTTP/1.1 404 Not Found` for unmatched routes. 

### **Gotchas**

| Gotcha                                         | Detail                                                                |
| ---------------------------------------------- | --------------------------------------------------------------------- |
| `handleUpgrade()` does not route               | Every valid upgrade request can pass unless the caller filters first. |
| Do not call handshake after writing 404        | The socket is no longer usable after destroy.                         |
| Query string should be ignored for route match | The router uses `url.split('?')[0]`.                                  |

### **Best Practices**

Perform route/path filtering before handshake validation when multiple HTTP endpoints share the same server.

---

## **8. Recipe 6 — Route-Based Upgrade With `ExpressSkin`**

### **Scenario**

Use the router skin instead of manually handling every `upgrade` event.

### **Code**

```js
import { createServer } from 'node:http';
import { ExpressSkin } from './src/ws/skins/router/index.js';

const server = createServer();

const router = new ExpressSkin(server, {
  allowedOrigins: ['https://app.example.com'],
  compress: true,
  heartbeatIntervalMs: 30_000,
  outgoingHighWaterMark: 4 * 1024 * 1024
});

router.ws('/chat', (ws, req) => {
  ws.on('message', (message) => {
    ws.send(`chat echo: ${message}`);
  });
});

server.listen(3000);
```

### **Explanation**

`ExpressSkin` registers a server `upgrade` listener in its constructor, matches routes with `req.url.split('?')[0]`, runs global and route middleware, calls `handleUpgrade(req, socket, head, this.options)`, and then constructs `WebSocketConnection`. It forwards `heartbeatIntervalMs` and `outgoingHighWaterMark` to the connection constructor. 

### **Gotchas**

| Gotcha                                     | Detail                                                         |   |                    |   |                  |
| ------------------------------------------ | -------------------------------------------------------------- | - | ------------------ | - | ---------------- |
| `ExpressSkin.use()` does not return `this` | The code pushes middleware but does not return a value.        |   |                    |   |                  |
| `ExpressSkin.ws()` does not return `this`  | The code registers a route but does not return a value.        |   |                    |   |                  |
| Unmatched route returns 404                | `HTTP/1.1 404 Not Found` is written before socket destruction. |   |                    |   |                  |
| Middleware failures write HTTP status      | `err.statusCode                                                |   | 401`, `err.message |   | 'Unauthorized'`. |

### **Best Practices**

Use router skin when you have multiple WebSocket endpoints or route-specific middleware. Use raw `handleUpgrade()` when you need a minimal core server.

---

## **9. Recipe 7 — Route-Level Middleware Authorization Before Handshake**

### **Scenario**

Reject unauthorized clients before the WebSocket handshake succeeds.

### **Code**

```js
import { createServer } from 'node:http';
import { ExpressSkin } from './src/ws/skins/router/index.js';

const server = createServer();

const router = new ExpressSkin(server, {
  allowedOrigins: ['https://app.example.com'],
  compress: false
});

function requireToken(req, socket, head, next) {
  const url = new URL(req.url, 'http://localhost');
  const token = url.searchParams.get('token');

  if (token !== process.env.WS_TOKEN) {
    const err = new Error('Unauthorized');
    err.statusCode = 401;
    next(err);
    return;
  }

  next();
}

router.ws('/secure', requireToken, (ws, req) => {
  ws.send('authorized');
});

server.listen(3000);
```

### **Explanation**

`handshake.js` does not authenticate clients. In `ExpressSkin`, middleware runs before `handleUpgrade()`. If middleware rejects, the skin writes:

```txt
HTTP/1.1 <err.statusCode || 401> <err.message || Unauthorized>
Connection: close

```

and destroys the socket. 

### **Gotchas**

| Gotcha                                  | Detail                                                             |
| --------------------------------------- | ------------------------------------------------------------------ |
| Query tokens can be logged              | URLs may appear in logs or proxies.                                |
| Handshake has not completed yet         | Middleware failure sends HTTP response, not WebSocket close frame. |
| Throwing also rejects                   | The router catches thrown middleware errors.                       |
| `handshake.js` itself has no auth hooks | Auth must be caller-managed.                                       |

### **Best Practices**

Prefer headers or cookies handled by your application layer when possible. Use middleware to reject before constructing `WebSocketConnection`.

---

## **10. Recipe 8 — Realtime Engine Attachment With Handshake Options**

### **Scenario**

Use `RealtimeIO.attach(server)` while still applying handshake options such as origin locking and compression.

### **Code**

```js
import { createServer } from 'node:http';
import { RealtimeIO } from './src/ws/engine/RealtimeIO.js';

const server = createServer();

const io = new RealtimeIO({
  path: '/ws',
  allowedOrigins: ['https://app.example.com'],
  compress: true,
  namespaceQueryKey: 'nsp'
});

io.on('connection', (socket) => {
  socket.emit('server:ready', {
    id: socket.id,
    namespace: socket.nsp.name
  });
});

io.attach(server);

server.listen(3000);
```

### **Explanation**

`RealtimeIO.attach(server)` registers an HTTP `upgrade` listener, optionally filters by path, calls `handleUpgrade(req, socket, head, this.options)`, constructs `WebSocketConnection`, and plugs it into the realtime engine. 

### **Gotchas**

| Gotcha                              | Detail                                                                                |
| ----------------------------------- | ------------------------------------------------------------------------------------- |
| Base path filtering is prefix-based | If `path` is not `'/'`, requests whose path does not start with the base are ignored. |
| Handshake options are pass-through  | `allowedOrigins` and `compress` are read by `handshake.js`.                           |
| Auth is middleware-driven           | Use `io.use(fn)` or namespace middleware, not `handshake.js`.                         |
| Inbound packets may buffer          | Realtime sockets are created paused until middleware authorization completes.         |

### **Best Practices**

Use `RealtimeIO` when you need namespaces, middleware, event envelopes, rooms, or reserved-event plugins. Keep handshake options explicit and separate from event-layer authorization.

---

## **11. Recipe 9 — Unit-Test a Successful Handshake Response**

### **Scenario**

Test the successful response headers without opening a TCP server.

### **Code**

```js
import { handleUpgrade } from './src/ws/core/handshake.js';

function fakeSocket() {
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

console.assert(extensions === '');
console.assert(socket.written.startsWith('HTTP/1.1 101 Switching Protocols'));
console.assert(socket.written.includes('Sec-WebSocket-Accept:'));
console.assert(socket.destroyed === false);
```

### **Explanation**

The success path builds a response header array, appends the final blank line, writes the joined response to the socket, and returns the negotiated extension string. It does not call `socket.end()` or `socket.destroy()` on success. 

### **Gotchas**

| Gotcha                                          | Detail                                                     |
| ----------------------------------------------- | ---------------------------------------------------------- |
| Fake socket must expose `write()`               | Success path calls `socket.write(...)`.                    |
| Fake socket must expose `end()` and `destroy()` | Failure paths need them even if this test expects success. |
| Key format is not deeply validated              | The module checks key presence, not decoded length.        |

### **Best Practices**

Use fake sockets for deterministic unit tests, but still run integration tests with real clients for browser compatibility.

---

## **12. Recipe 10 — Unit-Test Failure Responses**

### **Scenario**

Verify exact HTTP failure responses for invalid upgrade attempts.

### **Code**

```js
import { handleUpgrade } from './src/ws/core/handshake.js';

function fakeSocket() {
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

function testBadRequest() {
  const socket = fakeSocket();

  const result = handleUpgrade(
    { method: 'POST', headers: {} },
    socket,
    Buffer.alloc(0)
  );

  console.assert(result === null);
  console.assert(socket.written.startsWith('HTTP/1.1 400 Bad Request'));
  console.assert(socket.destroyed === true);
}

function testWrongVersion() {
  const socket = fakeSocket();

  const result = handleUpgrade(
    {
      method: 'GET',
      headers: {
        upgrade: 'websocket',
        connection: 'Upgrade',
        'sec-websocket-key': 'abc',
        'sec-websocket-version': '8'
      }
    },
    socket,
    Buffer.alloc(0)
  );

  console.assert(result === null);
  console.assert(socket.written.includes('HTTP/1.1 426 Upgrade Required'));
  console.assert(socket.written.includes('Sec-WebSocket-Version: 13'));
}

function testForbiddenOrigin() {
  const socket = fakeSocket();

  const result = handleUpgrade(
    {
      method: 'GET',
      headers: {
        upgrade: 'websocket',
        connection: 'Upgrade',
        'sec-websocket-key': 'abc',
        'sec-websocket-version': '13',
        origin: 'https://evil.example'
      }
    },
    socket,
    Buffer.alloc(0),
    {
      allowedOrigins: ['https://app.example.com']
    }
  );

  console.assert(result === null);
  console.assert(socket.written.startsWith('HTTP/1.1 403 Forbidden'));
}

testBadRequest();
testWrongVersion();
testForbiddenOrigin();
```

### **Explanation**

`handleUpgrade()` failure paths write:

| Failure                   | Response                                                         |
| ------------------------- | ---------------------------------------------------------------- |
| Invalid method/header/key | `HTTP/1.1 400 Bad Request`                                       |
| Wrong version             | `HTTP/1.1 426 Upgrade Required` plus `Sec-WebSocket-Version: 13` |
| Rejected origin           | `HTTP/1.1 403 Forbidden`                                         |

All HTTP-level failures use `abortHandshake()`, which calls `socket.end(response)` followed by `socket.destroy()`. 

### **Gotchas**

| Gotcha                                        | Detail                                                                       |
| --------------------------------------------- | ---------------------------------------------------------------------------- |
| Socket sanity failure writes no HTTP response | If `readable` or `writable` is false, the function only destroys the socket. |
| Missing version gives `426`                   | It fails the strict version comparison.                                      |
| Missing origin with allowlist gives `403`     | Origin is required when `allowedOrigins` is truthy.                          |

### **Best Practices**

Assert both the return value and the socket side effects.

---

## **13. Recipe 11 — Preserve and Pass Leftover `head` Bytes**

### **Scenario**

Ensure leftover bytes from Node’s `upgrade` event are processed by the connection layer.

### **Code**

```js
server.on('upgrade', (req, socket, head) => {
  const extensions = handleUpgrade(req, socket, head, {
    compress: true
  });

  if (extensions === null) {
    return;
  }

  // Do not discard head.
  const ws = new WebSocketConnection(socket, head, extensions);

  ws.on('message', (message) => {
    console.log(message);
  });
});
```

### **Explanation**

`handleUpgrade()` accepts `head` in its signature but does not read or mutate it. `WebSocketConnection` processes it when `head && head.length > 0` by passing it to the receiver.  

### **Gotchas**

| Gotcha                                 | Detail                                                                 |
| -------------------------------------- | ---------------------------------------------------------------------- |
| Discarding `head` can lose frame bytes | Any early bytes after the HTTP upgrade belong to the WebSocket stream. |
| `handshake.js` does not process frames | Frame handling starts in `WebSocketConnection` and `FrameReceiver`.    |
| Pass `extensions` and `head` together  | Both affect connection behavior.                                       |

### **Best Practices**

Always pass the original `head` buffer into `new WebSocketConnection(socket, head, extensions)` after a successful handshake.

---

## **14. Recipe 12 — Normalize Options Before Calling `handleUpgrade()`**

### **Scenario**

Prevent accidental runtime errors from malformed configuration.

### **Code**

```js
function normalizeHandshakeOptions(input = {}) {
  const options = {};

  if (Array.isArray(input.allowedOrigins)) {
    options.allowedOrigins = input.allowedOrigins;
  }

  options.compress = input.compress === true;

  return options;
}

const options = normalizeHandshakeOptions({
  allowedOrigins: process.env.WS_ORIGINS?.split(',').filter(Boolean),
  compress: process.env.WS_COMPRESS === 'true'
});

server.on('upgrade', (req, socket, head) => {
  const extensions = handleUpgrade(req, socket, head, options);

  if (extensions === null) {
    return;
  }

  const ws = new WebSocketConnection(socket, head, extensions);
});
```

### **Explanation**

`handshake.js` checks `if (options.allowedOrigins)` and then calls `options.allowedOrigins.includes(origin)`. It does not verify that `allowedOrigins` is an array. It also treats any truthy `compress` value as enabling compression negotiation. 

### **Gotchas**

| Gotcha                           | Detail                                                            |
| -------------------------------- | ----------------------------------------------------------------- |
| `allowedOrigins: true` can throw | Truthy value without `.includes()` is invalid for this code path. |
| `compress: 'false'` is truthy    | Strings can unintentionally enable compression.                   |
| Extra options are ignored here   | Only `allowedOrigins` and `compress` affect `handshake.js`.       |

### **Best Practices**

Normalize configuration once during startup and pass the normalized object into all handshake calls.

---

## **15. Recipe 13 — Detect Whether Compression Was Actually Negotiated**

### **Scenario**

Log or branch based on actual negotiation, not merely the server option.

### **Code**

```js
const extensions = handleUpgrade(req, socket, head, {
  compress: true
});

if (extensions === null) {
  return;
}

const compressionNegotiated = extensions === 'permessage-deflate';

console.log({
  compressionNegotiated,
  extensions
});

const ws = new WebSocketConnection(socket, head, extensions);
```

### **Explanation**

`compress: true` only allows negotiation. The actual response includes `Sec-WebSocket-Extensions: permessage-deflate` only when the client advertises an extension header containing `permessage-deflate`. 

### **Gotchas**

| Gotcha                         | Detail                                             |
| ------------------------------ | -------------------------------------------------- |
| Server option is not enough    | Client must advertise the extension.               |
| Empty string is valid success  | `extensions === ''` means no compression.          |
| Do not mutate extension string | Connection uses `.includes('permessage-deflate')`. |

### **Best Practices**

Log the return value from `handleUpgrade()` during integration testing to confirm browser/client behavior.

---

## **16. Recipe 14 — Combine Origin Lock and Compression With Connection Tuning**

### **Scenario**

Use handshake-level policy and connection-level performance knobs together.

### **Code**

```js
const handshakeOptions = {
  allowedOrigins: ['https://app.example.com'],
  compress: true
};

const connectionOptions = {
  heartbeatIntervalMs: 15_000,
  outgoingHighWaterMark: 2 * 1024 * 1024
};

server.on('upgrade', (req, socket, head) => {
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

  ws.on('close', (code, reason) => {
    console.log('closed:', { code, reason });
  });
});
```

### **Explanation**

`handshake.js` reads `allowedOrigins` and `compress`. It does not read heartbeat or backpressure options. Those belong to `WebSocketConnection`, whose constructor uses `options.heartbeatIntervalMs` and `options.outgoingHighWaterMark`.  

### **Gotchas**

| Gotcha                                           | Detail                                                 |
| ------------------------------------------------ | ------------------------------------------------------ |
| Do not assume all options are handshake options  | Most runtime behavior belongs to the connection layer. |
| Compression negotiation affects connection state | The returned extension string enables `isCompressed`.  |
| Heartbeat starts in connection constructor       | Not in `handleUpgrade()`.                              |

### **Best Practices**

Separate handshake policy from connection lifecycle tuning in code, even if a higher-level skin stores them in one `options` object.

---

## **17. Recipe Review Checklist**

Before deploying a server that calls `handleUpgrade()` directly, verify:

| Check                                                      | Why it matters                                               |
| ---------------------------------------------------------- | ------------------------------------------------------------ |
| `extensions === null` is the only failure check            | Prevents rejecting valid no-extension upgrades.              |
| `allowedOrigins` is an array when enabled                  | Prevents runtime `.includes()` failures.                     |
| `compress` is a boolean                                    | Prevents accidental truthy compression.                      |
| Route/path filtering happens before handshake              | `handshake.js` does not inspect paths.                       |
| Authentication happens before or immediately after upgrade | `handshake.js` does not authenticate users.                  |
| Returned `extensions` is passed unchanged                  | `WebSocketConnection` uses it for compression state.         |
| `head` is passed into `WebSocketConnection`                | Leftover frame bytes are processed there.                    |
| Failed handshake path stops immediately                    | The socket is already ended/destroyed or destroyed.          |
| TLS is handled externally when needed                      | This module does not provide TLS.                            |
| Subprotocols are not expected                              | This module does not read or write `Sec-WebSocket-Protocol`. |

---

## **18. Chapter 7 Summary**

`handleUpgrade()` is small enough to integrate directly, but production correctness depends on using it precisely: call it from a Node HTTP `upgrade` event, check only `extensions === null` for failure, pass the returned extension string and original `head` into `WebSocketConnection`, configure `allowedOrigins` explicitly for browser-facing servers, and enable `compress` only when minimal `permessage-deflate` negotiation is desired. For routing and middleware, use caller-side checks or `ExpressSkin`; for namespaces and event sockets, use `RealtimeIO`. The handshake module remains responsible only for protocol-level upgrade validation and HTTP response writing.

Reply: “Begin Chapter 8” to continue.
