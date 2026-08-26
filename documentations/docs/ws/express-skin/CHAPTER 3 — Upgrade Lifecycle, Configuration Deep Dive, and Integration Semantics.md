# **RawNode WebSocket — src/ws/skins/router/index.js Documentation**

## **CHAPTER 3 — Upgrade Lifecycle, Configuration Deep Dive, and Integration Semantics**

## *(Production-Grade, Enterprise-Level Documentation)*

## 1. Chapter Summary

This chapter documents how `ExpressSkin` behaves over the lifetime of an HTTP Upgrade request: construction, route lookup, middleware execution, handshake delegation, `WebSocketConnection` creation, handler invocation, and failure cleanup. It also explains every option this module stores or forwards, with clear boundaries between router behavior, handshake behavior, and core connection behavior. 

---

## 2. Lifecycle Overview

`ExpressSkin` is not a passive route table. Constructing it immediately attaches an `upgrade` listener to the provided HTTP server.

```txt
new ExpressSkin(server, options)
  │
  ├─ store server
  ├─ merge options
  ├─ create routes Map
  ├─ create global middleware array
  └─ server.on('upgrade', listener)
```

After construction, every HTTP Upgrade event received by that server is routed through:

```js
this._handleUpgrade(req, socket, head)
```

The router then decides whether the socket is rejected, passed into middleware, upgraded, or handed to the route handler.

---

## 3. Full Upgrade Flow

```txt
Node HTTP server emits "upgrade"
        │
        ▼
ExpressSkin._handleUpgrade(req, socket, head)
        │
        ├─ 1. Match route by req.url path
        │      │
        │      └─ no route
        │           ├─ write HTTP/1.1 404 Not Found
        │           └─ socket.destroy()
        │
        ├─ 2. Build middleware stack
        │      └─ [...globalMiddleware, ...route.middleware]
        │
        ├─ 3. Run middleware
        │      │
        │      ├─ next()      → continue
        │      ├─ next(err)   → reject
        │      └─ throw error → reject
        │
        ├─ 4. On middleware success
        │      └─ handleUpgrade(req, socket, head, this.options)
        │
        ├─ 5. On handshake success
        │      └─ new WebSocketConnection(socket, head, extensions, ...)
        │
        └─ 6. Call route.handler(ws, req)
```

---

## 4. Construction Lifecycle

### Constructor

```js
new ExpressSkin(httpServer, options = {})
```

### Internal state created

| State                   | Created value         | Purpose                                         |
| ----------------------- | --------------------- | ----------------------------------------------- |
| `this.server`           | `httpServer`          | Holds the provided server reference.            |
| `this.options`          | Merged options object | Used by handshake and connection creation.      |
| `this.routes`           | `new Map()`           | Stores route records by exact path key.         |
| `this.globalMiddleware` | `[]`                  | Stores global middleware in registration order. |

### Immediate side effect

```js
this.server.on('upgrade', (req, socket, head) =>
  this._handleUpgrade(req, socket, head)
);
```

> Warning
> The constructor does not expose a teardown method and does not keep a named listener reference. Removing the upgrade listener later requires external tracking or code changes.

---

## 5. Options Lifecycle

The constructor computes options like this:

```js
this.options = {
  allowedOrigins: options.allowedOrigins || null,
  compress: options.compress || false,
  ...options
};
```

This creates a single router-owned `options` object.

### Important merge behavior

Because `...options` is last, the final object can contain any caller-supplied field, including falsy overrides.

| Input                   | Resulting behavior                                     |
| ----------------------- | ------------------------------------------------------ |
| No `allowedOrigins`     | Fallback field starts as `null`.                       |
| No `compress`           | Fallback field starts as `false`.                      |
| Extra fields            | Preserved in `this.options`.                           |
| `heartbeatIntervalMs`   | Preserved and later passed into `WebSocketConnection`. |
| `outgoingHighWaterMark` | Preserved and later passed into `WebSocketConnection`. |

> Note
> The router does not validate option types. Type expectations are imposed by the downstream modules that consume each option.

---

## 6. Configuration Deep Dive

### Options consumed by this module directly

`ExpressSkin` directly reads these options:

| Option                  | Used by router code? | Where                                                  |
| ----------------------- | -------------------: | ------------------------------------------------------ |
| `heartbeatIntervalMs`   |                ✅ Yes | Passed into `WebSocketConnection` constructor options. |
| `outgoingHighWaterMark` |                ✅ Yes | Passed into `WebSocketConnection` constructor options. |

### Options forwarded to handshake

The router forwards the full `this.options` object into `handleUpgrade()`:

```js
handleUpgrade(req, socket, head, this.options);
```

That means options like `allowedOrigins`, `compress`, and any extra fields are visible to the handshake layer.

| Option           | Router behavior      | Actual meaning                                      |
| ---------------- | -------------------- | --------------------------------------------------- |
| `allowedOrigins` | Stored and forwarded | Handshake dependency decides origin behavior.       |
| `compress`       | Stored and forwarded | Handshake dependency decides extension negotiation. |
| Extra options    | Stored and forwarded | This module does not interpret them.                |

### Options forwarded to connection

The router passes only this object into `WebSocketConnection`:

```js
{
  heartbeatIntervalMs: this.options.heartbeatIntervalMs,
  outgoingHighWaterMark: this.options.outgoingHighWaterMark
}
```

| Option                  |                            Passed to connection? | Router default |
| ----------------------- | -----------------------------------------------: | -------------: |
| `heartbeatIntervalMs`   |                                            ✅ Yes |    `undefined` |
| `outgoingHighWaterMark` |                                            ✅ Yes |    `undefined` |
| `allowedOrigins`        |                                             ❌ No |            N/A |
| `compress`              | ❌ No, only negotiated extension string is passed |            N/A |
| Other arbitrary options |                                             ❌ No |            N/A |

> Note
> If `heartbeatIntervalMs` or `outgoingHighWaterMark` is omitted, this module passes `undefined`; the core connection module decides its own defaults.

---

## 7. `allowedOrigins` Integration

### Router-level behavior

`ExpressSkin` does not inspect `req.headers.origin`.

It only stores and forwards:

```js
allowedOrigins: options.allowedOrigins || null
```

Then:

```js
handleUpgrade(req, socket, head, this.options)
```

### Correct usage

```js
const router = new ExpressSkin(server, {
  allowedOrigins: ['https://app.example.com']
});
```

### What this proves

| Behavior                                  |               Implemented by router? |
| ----------------------------------------- | -----------------------------------: |
| Stores allowlist option                   |                                ✅ Yes |
| Forwards allowlist option                 |                                ✅ Yes |
| Reads `Origin` header                     |                                 ❌ No |
| Sends `403 Forbidden` for origin mismatch | ❌ No, handshake dependency owns this |
| Implements cookie/session auth            |                                 ❌ No |

> Warning
> `allowedOrigins` is not authentication. It is a handshake-layer policy input. Application authorization still belongs in middleware or the route handler.

---

## 8. `compress` Integration

### Router-level behavior

`ExpressSkin` stores and forwards:

```js
compress: options.compress || false
```

The router does not inspect `Sec-WebSocket-Extensions`.

### Correct usage

```js
const router = new ExpressSkin(server, {
  compress: true
});
```

### What happens after forwarding

`handleUpgrade()` returns an extension string or `null`:

```js
const extensions = handleUpgrade(req, socket, head, this.options);
if (extensions === null) return;
```

That `extensions` value is passed into:

```js
new WebSocketConnection(socket, head, extensions, ...)
```

### What this module proves

| Behavior                            |              Implemented by router? |
| ----------------------------------- | ----------------------------------: |
| Enables handshake to see `compress` |                               ✅ Yes |
| Negotiates `permessage-deflate`     |                     ❌ No, delegated |
| Compresses outbound messages        |         ❌ No, connection dependency |
| Decompresses inbound RSV1 messages  |         ❌ No, connection dependency |
| Exposes compression tuning          | ❌ No explicit tuning in this module |

---

## 9. `heartbeatIntervalMs` Integration

### Router-level behavior

`ExpressSkin` passes `heartbeatIntervalMs` into the connection constructor:

```js
new WebSocketConnection(socket, head, extensions, {
  heartbeatIntervalMs: this.options.heartbeatIntervalMs,
  outgoingHighWaterMark: this.options.outgoingHighWaterMark
});
```

### Example

```js
const router = new ExpressSkin(server, {
  heartbeatIntervalMs: 15_000
});
```

### What this module proves

| Behavior                           |                    Implemented by router? |
| ---------------------------------- | ----------------------------------------: |
| Accepts the option                 | ✅ Yes, by preserving it in `this.options` |
| Passes it to `WebSocketConnection` |                                     ✅ Yes |
| Creates heartbeat timer            |               ❌ No, connection dependency |
| Sends ping frames                  |               ❌ No, connection dependency |
| Terminates dead sockets            |               ❌ No, connection dependency |

> Note
> This module does not define the default heartbeat interval. If the option is omitted, the core connection decides the default.

---

## 10. `outgoingHighWaterMark` Integration

### Router-level behavior

`ExpressSkin` passes `outgoingHighWaterMark` into the connection constructor.

### Example

```js
const router = new ExpressSkin(server, {
  outgoingHighWaterMark: 8 * 1024 * 1024
});
```

### What this module proves

| Behavior                           |                    Implemented by router? |
| ---------------------------------- | ----------------------------------------: |
| Accepts the option                 | ✅ Yes, by preserving it in `this.options` |
| Passes it to `WebSocketConnection` |                                     ✅ Yes |
| Maintains outbound queue           |               ❌ No, connection dependency |
| Emits `drain`                      |               ❌ No, connection dependency |
| Closes on queue overflow           |               ❌ No, connection dependency |

---

## 11. Route Registration Lifecycle

Routes are registered with:

```js
router.ws(path, ...handlers);
```

Internally:

```js
const connectionHandler = handlers.pop();
const middleware = handlers;

this.routes.set(path, {
  middleware,
  handler: connectionHandler
});
```

### Route state mutation

| Operation                    | State mutation                      |
| ---------------------------- | ----------------------------------- |
| First registration           | Adds route record to `this.routes`. |
| Same path registered again   | Replaces existing route record.     |
| Middleware handlers supplied | Stored in route record as an array. |
| Final handler supplied       | Stored as `handler`.                |

### Example

```js
router.ws(
  '/ws/chat',
  requireSession,
  requireRoomAccess,
  (ws, req) => {
    ws.send('connected');
  }
);
```

Stored shape:

```js
{
  middleware: [requireSession, requireRoomAccess],
  handler: connectionHandler
}
```

> Warning
> The router does not validate that the last handler exists. A route registered without a final handler can fail during upgrade.

---

## 12. Route Matching Lifecycle

Route matching is exact and query-stripping.

```js
_matchRoute(url) {
  const path = url.split('?')[0];
  return this.routes.get(path);
}
```

### Matching behavior

| `req.url`         | Registered route |     Result |
| ----------------- | ---------------- | ---------: |
| `/ws`             | `/ws`            |    ✅ Match |
| `/ws?token=abc`   | `/ws`            |    ✅ Match |
| `/ws/`            | `/ws`            | ❌ No match |
| `/ws/chat`        | `/ws/chat`       |    ✅ Match |
| `/ws/chat?room=a` | `/ws/chat`       |    ✅ Match |
| `/WS/chat`        | `/ws/chat`       | ❌ No match |

### Not normalized

The router does not normalize:

* trailing slashes
* repeated slashes
* URL encoding
* case
* path parameters
* wildcard segments
* route groups

> Tip
> Register exact paths and normalize client URLs at the application boundary if your app treats `/ws` and `/ws/` as equivalent.

---

## 13. Middleware Lifecycle

The middleware stack is built only after a route match:

```js
const stack = [...this.globalMiddleware, ...route.middleware];
```

This creates a new array for that upgrade request.

### Execution order

```txt
1. global middleware, in registration order
2. route middleware, in route registration order
3. handleUpgrade()
4. route handler
```

### Middleware function shape

```js
(req, socket, head, next) => void
```

### Continue

```js
next();
```

### Reject

```js
next(err);
```

### Synchronous throw

```js
throw new Error('Forbidden');
```

Synchronous throws are caught by `_runMiddleware()` and rejected.

---

## 14. Middleware Flow Diagram

```txt
_runMiddleware(stack, req, socket, head)
  │
  ├─ index = 0
  │
  ├─ next()
  │    │
  │    ├─ err provided
  │    │    └─ reject(err)
  │    │
  │    ├─ index >= stack.length
  │    │    └─ resolve()
  │    │
  │    └─ call stack[index++](req, socket, head, next)
  │
  └─ synchronous throw
       └─ reject(error)
```

### Callback-only design

`_runMiddleware()` does not await returned middleware promises.

This middleware will stall unless it calls `next()`:

```js
router.use(async (req, socket, head, next) => {
  await verify(req);
  // Missing next()
});
```

Correct pattern:

```js
router.use((req, socket, head, next) => {
  verify(req).then(() => next()).catch(next);
});
```

---

## 15. Failure Lifecycle

### 15.1 Unmatched route

Unmatched routes bypass middleware and handshake.

```js
socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
socket.destroy();
```

Response:

```txt
HTTP/1.1 404 Not Found
Connection: close
```

### 15.2 Middleware failure

Middleware failure enters `_handleUpgrade()`’s `catch` block.

```js
if (socket.writable) {
  const code = err.statusCode || 401;
  const msg = err.message || 'Unauthorized';
  socket.write(`HTTP/1.1 ${code} ${msg}\r\nConnection: close\r\n\r\n`);
  socket.destroy();
}
```

Default response:

```txt
HTTP/1.1 401 Unauthorized
Connection: close
```

Custom response:

```js
const err = new Error('Forbidden');
err.statusCode = 403;
next(err);
```

Produces:

```txt
HTTP/1.1 403 Forbidden
Connection: close
```

### 15.3 Handshake failure

When the handshake returns `null`:

```js
if (extensions === null) return;
```

The router does not write a second response and does not destroy the socket in this branch. Handshake failure handling is delegated.

### 15.4 Handler failure

Because `route.handler(ws, req)` is inside the same `try`, a synchronous handler error is caught. However, by then the HTTP `101 Switching Protocols` response may already have been written by the handshake.

> Warning
> After handshake success, prefer handling route errors with WebSocket close logic, not HTTP failure responses.

---

## 16. Resource Ownership

`ExpressSkin` owns routing state and the server upgrade listener.

It does not own the long-term WebSocket lifecycle once the `WebSocketConnection` has been created.

| Resource                        | Created by                | Long-term owner                     |
| ------------------------------- | ------------------------- | ----------------------------------- |
| HTTP server                     | Caller                    | Caller                              |
| Upgrade listener                | `ExpressSkin` constructor | `ExpressSkin`/HTTP server           |
| Route map                       | `ExpressSkin`             | `ExpressSkin`                       |
| Middleware arrays               | `ExpressSkin`             | `ExpressSkin`                       |
| Raw TCP socket before handshake | Node HTTP server          | Router until handed off             |
| Handshake response              | `handleUpgrade()`         | Handshake dependency                |
| `WebSocketConnection`           | `ExpressSkin`             | Connection object and route handler |
| Heartbeat timer                 | `WebSocketConnection`     | Connection dependency               |
| Frame receiver                  | `WebSocketConnection`     | Connection dependency               |

---

## 17. Integration Boundary: Router vs Handshake vs Connection

### Router responsibilities

```txt
- register upgrade listener
- match path
- run middleware
- call handleUpgrade()
- create WebSocketConnection
- invoke route handler
```

### Handshake responsibilities

```txt
- validate HTTP Upgrade request
- validate WebSocket version
- check origin when configured
- negotiate extensions when configured
- write HTTP 101 success or failure response
```

### Connection responsibilities

```txt
- read TCP data
- parse frames
- emit messages
- send frames
- handle ping/pong
- handle close
- enforce connection-level backpressure
- manage cleanup
```

> Note
> This separation is important: the router is not a protocol implementation. It is a pre-handshake routing layer plus connection factory.

---

## 18. Node Runtime Assumptions

The module imports:

```js
import { EventEmitter } from 'node:events';
```

It also expects a server compatible with:

```js
server.on('upgrade', (req, socket, head) => {});
```

And it passes the raw socket to Node/server-side RawNode WebSocket core modules.

| Runtime assumption              | Status                                      |
| ------------------------------- | ------------------------------------------- |
| Node.js environment             | ✅ Confirmed                                 |
| Node HTTP-style `upgrade` event | ✅ Confirmed                                 |
| Browser runtime                 | ❌ Not supported by this module              |
| Express framework dependency    | ❌ Not imported                              |
| TLS termination                 | ❌ Not implemented                           |
| Minimum Node.js version         | ⚠️ Needs verification from package metadata |

---

## 19. Safe Configuration Patterns

### 19.1 Origin-locked route router

```js
const router = new ExpressSkin(server, {
  allowedOrigins: ['https://app.example.com']
});
```

Use when browser clients should only connect from known origins.

### 19.2 Compression-enabled router

```js
const router = new ExpressSkin(server, {
  compress: true
});
```

Use when you want the handshake layer to negotiate compression when the client requests it.

### 19.3 Tuned heartbeat and backpressure

```js
const router = new ExpressSkin(server, {
  heartbeatIntervalMs: 30_000,
  outgoingHighWaterMark: 4 * 1024 * 1024
});
```

Use when you want the router to forward these connection knobs into every route-created `WebSocketConnection`.

### 19.4 Route-level authorization

```js
router.ws(
  '/ws/private',
  (req, socket, head, next) => {
    const token = new URL(req.url, 'http://localhost').searchParams.get('token');

    if (token !== process.env.WS_TOKEN) {
      const err = new Error('Unauthorized');
      err.statusCode = 401;
      next(err);
      return;
    }

    next();
  },
  (ws, req) => {
    ws.send('private websocket connected');
  }
);
```

> Warning
> Query-string credentials may appear in logs, browser history, reverse-proxy logs, and server telemetry. Prefer headers or cookies when your surrounding infrastructure supports them safely.

---

## 20. Configuration Anti-Patterns

### 20.1 Expecting Express route syntax

```js
router.ws('/users/:id', handler);
```

This registers the literal path `/users/:id`. It does not match `/users/123`.

Correct:

```js
router.ws('/users', handler);
```

Then parse details from `req.url` or use separate exact routes.

---

### 20.2 Expecting middleware promises to be awaited

```js
router.use(async (req, socket, head, next) => {
  await auth(req);
});
```

This does not call `next()` and can stall the upgrade.

Correct:

```js
router.use((req, socket, head, next) => {
  auth(req).then(() => next()).catch(next);
});
```

---

### 20.3 Expecting `use()` or `ws()` chaining

```js
router.use(logger).ws('/ws', handler);
```

This fails because `use()` returns `undefined`.

Correct:

```js
router.use(logger);
router.ws('/ws', handler);
```

---

### 20.4 Expecting route handlers to receive event sockets

```js
router.ws('/ws', (socket) => {
  socket.emit('chat', { text: 'hello' });
});
```

The route handler receives `WebSocketConnection`, not the JSON event `EventSocket`.

Correct for raw WebSocket:

```js
router.ws('/ws', (ws) => {
  ws.send(JSON.stringify({ type: 'chat', text: 'hello' }));
});
```

Use the event skin or realtime engine for event-packet semantics.

---

## 21. Recommended Production Setup Pattern

```js
import http from 'node:http';
import { ExpressSkin } from './src/ws/skins/router/index.js';

const server = http.createServer((req, res) => {
  res.writeHead(200);
  res.end('HTTP server running');
});

const router = new ExpressSkin(server, {
  allowedOrigins: ['https://app.example.com'],
  compress: true,
  heartbeatIntervalMs: 30_000,
  outgoingHighWaterMark: 4 * 1024 * 1024
});

router.use((req, socket, head, next) => {
  // Keep middleware short and deterministic.
  // Do not perform long blocking work here.
  next();
});

router.ws('/ws/echo', (ws, req) => {
  ws.on('message', (message, isBinary) => {
    if (isBinary) {
      ws.send(message);
      return;
    }

    ws.send(`echo: ${message}`);
  });

  ws.on('close', (code, reason) => {
    console.log('closed:', code, reason);
  });
});

server.listen(3000);
```

This pattern keeps:

| Concern                             | Location                 |
| ----------------------------------- | ------------------------ |
| HTTP serving                        | Node HTTP server         |
| Upgrade path routing                | `ExpressSkin`            |
| Origin/compression handshake policy | Forwarded router options |
| Authentication/authorization        | Middleware               |
| Frame/message behavior              | `WebSocketConnection`    |
| Application protocol                | Route handler            |

---

## 22. Chapter 3 Key Guarantees

✅ Confirmed:

* Construction immediately registers an HTTP server `upgrade` listener.
* `this.options` preserves caller options and explicitly initializes `allowedOrigins` and `compress`.
* Route matching strips query strings with `url.split('?')[0]`.
* Route matching is exact through `Map.get(path)`.
* Unmatched routes receive `HTTP/1.1 404 Not Found`.
* Middleware order is global first, route-level second.
* Middleware is callback-style and must call `next()`.
* Middleware errors default to `401 Unauthorized`.
* `handleUpgrade()` receives the full router options object.
* `WebSocketConnection` receives `heartbeatIntervalMs` and `outgoingHighWaterMark`.
* The route handler receives `(ws, req)`.

❌ Not implemented in this module:

* Express framework routing.
* Path params, wildcards, regex, or route normalization.
* Promise-aware middleware execution.
* Authentication or sessions.
* WebSocket frame parsing.
* JSON event protocol.
* Rooms, namespaces, Redis, WebRTC, or STUN behavior.
* A built-in `close()`, `dispose()`, or upgrade-listener removal method.

⚠️ Needs verification outside this file:

* Package-level stability guarantees.
* Minimum Node.js version.
* Whether application entrypoints expose this exact module path or only re-export it.
* Whether any server wrapper provides disposal for attached router skins.

---

Reply: “Begin Chapter 4” to continue.
