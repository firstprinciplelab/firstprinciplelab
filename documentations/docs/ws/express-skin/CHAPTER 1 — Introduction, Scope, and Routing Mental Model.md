# **RawNode WebSocket — src/ws/skins/router/index.js Documentation**

## **CHAPTER 1 — Introduction, Scope, and Routing Mental Model**

## *(Production-Grade, Enterprise-Level Documentation)*

## Table of Contents

1. [Module Summary](#module-summary)
2. [Source-of-Truth Scope](#source-of-truth-scope)
3. [Where This Module Fits](#where-this-module-fits)
4. [What `ExpressSkin` Does](#what-expressskin-does)
5. [What `ExpressSkin` Does Not Do](#what-expressskin-does-not-do)
6. [When to Use It](#when-to-use-it)
7. [When Not to Use It](#when-not-to-use-it)
8. [Mental Model](#mental-model)
9. [Upgrade Lifecycle](#upgrade-lifecycle)
10. [Core Integration Points](#core-integration-points)
11. [Minimal Quick Start](#minimal-quick-start)
12. [Chapter 1 Key Guarantees](#chapter-1-key-guarantees)
13. [What Comes Next](#what-comes-next)

---

## Module Summary

`src/ws/skins/router/index.js` exports `ExpressSkin`, a Node/server-side WebSocket routing skin for RawNode WebSocket. It attaches directly to a Node HTTP server’s `upgrade` event, matches incoming upgrade requests by URL path, runs global and route-level middleware, delegates RFC 6455 upgrade validation to `handleUpgrade()`, and creates a `WebSocketConnection` for the matched route handler. Its purpose is to provide Express-like route registration for WebSocket upgrades without implementing HTTP routing, request parsing, authentication, event envelopes, rooms, namespaces, Redis relay, or browser client behavior itself. 

---

## Source-of-Truth Scope

This documentation chapter covers only:

```txt
src/ws/skins/router/index.js
```

Primary export:

```js
export class ExpressSkin extends EventEmitter
```

The module imports:

```js
import { EventEmitter } from 'node:events';
import { handleUpgrade } from '../../core/handshake.js';
import { WebSocketConnection } from '../../core/connection.js';
```

Those imports prove that `ExpressSkin` is a routing/upgrade skin layered above the core handshake and connection modules. The imported modules are integration dependencies, not APIs implemented by this file. 

> Note
> This module is named `ExpressSkin`, but the code does not import Express and does not require an Express app. It requires an object compatible with Node’s HTTP server `upgrade` event API.

---

## Where This Module Fits

`ExpressSkin` sits between a Node HTTP server and RawNode WebSocket’s low-level connection layer.

```txt
Node HTTP Server
      │
      │ server.on('upgrade', ...)
      ▼
ExpressSkin
      │
      ├─ matches req.url path
      ├─ runs global middleware
      ├─ runs route middleware
      ├─ calls handleUpgrade(req, socket, head, options)
      ▼
WebSocketConnection
      │
      ├─ frame parsing
      ├─ message emission
      ├─ ping/pong heartbeat
      ├─ close/terminate cleanup
      └─ send/backpressure behavior
```

`ExpressSkin` does not parse WebSocket frames directly. It creates a `WebSocketConnection`, and that connection owns the socket lifecycle after the upgrade succeeds.

---

## What `ExpressSkin` Does

`ExpressSkin` provides these behaviors:

| Capability                                               | Implemented in this module? | Evidence                                                              |
| -------------------------------------------------------- | --------------------------: | --------------------------------------------------------------------- |
| Registers an HTTP server `upgrade` listener              |                 ✅ Confirmed | Constructor calls `this.server.on('upgrade', ...)`                    |
| Stores route handlers by path                            |                 ✅ Confirmed | `this.routes = new Map()` and `this.routes.set(path, ...)`            |
| Supports global middleware                               |                 ✅ Confirmed | `this.globalMiddleware = []` and `use(fn)`                            |
| Supports route-level middleware                          |                 ✅ Confirmed | `ws(path, ...handlers)` treats all but the last handler as middleware |
| Matches route by `req.url.split('?')[0]`                 |                 ✅ Confirmed | `_matchRoute(url)`                                                    |
| Sends `404 Not Found` for unmatched upgrade routes       |                 ✅ Confirmed | Writes `HTTP/1.1 404 Not Found`                                       |
| Runs middleware before handshake                         |                 ✅ Confirmed | `_runMiddleware()` is awaited before `handleUpgrade()`                |
| Delegates upgrade validation to `handleUpgrade()`        |                 ✅ Confirmed | Calls `handleUpgrade(req, socket, head, this.options)`                |
| Creates `WebSocketConnection` after successful handshake |                 ✅ Confirmed | `new WebSocketConnection(socket, head, extensions, ...)`              |
| Passes heartbeat/backpressure knobs into connection      |                 ✅ Confirmed | Passes `heartbeatIntervalMs` and `outgoingHighWaterMark`              |
| Calls route handler with `(ws, req)`                     |                 ✅ Confirmed | `route.handler(ws, req)`                                              |

---

## What `ExpressSkin` Does Not Do

`ExpressSkin` intentionally remains a thin router skin.

| Feature                             |            Status in this module | Notes                                                                |
| ----------------------------------- | -------------------------------: | -------------------------------------------------------------------- |
| HTTP authentication                 | ❌ Not implemented in this module | Use middleware.                                                      |
| Cookie/session parsing              | ❌ Not implemented in this module | Middleware may inspect `req`.                                        |
| Express app integration             | ❌ Not implemented in this module | No Express import or Express router dependency exists.               |
| WebSocket frame parsing             | ❌ Not implemented in this module | Delegated to `WebSocketConnection` and `FrameReceiver`.              |
| Message schema validation           | ❌ Not implemented in this module | Route handlers receive a core connection, not validated app packets. |
| JSON event envelopes                | ❌ Not implemented in this module | Use event skin modules for that layer.                               |
| Rooms or broadcasts                 | ❌ Not implemented in this module | Use events/room modules.                                             |
| Namespaces                          | ❌ Not implemented in this module | Use `RealtimeIO`.                                                    |
| Redis Pub/Sub relay                 | ❌ Not implemented in this module | Use Redis adapter.                                                   |
| WebRTC signaling                    | ❌ Not implemented in this module | Use signaling module/plugin.                                         |
| TLS termination                     | ❌ Not implemented in this module | Provide TLS externally through the HTTP/TLS server.                  |
| Automatic route wildcards or params | ❌ Not implemented in this module | Matching is exact by path string.                                    |

---

## When to Use It

Use `ExpressSkin` when you want path-based WebSocket upgrade handling with middleware before the RFC 6455 handshake.

Good fits:

```txt
/ws/chat       → chat WebSocket handler
/ws/metrics    → metrics stream handler
/ws/admin      → route-specific authorization middleware
```

Use it when your application already has a Node HTTP server and you want to register WebSocket routes in a compact style:

```js
router.use(authMiddleware);
router.ws('/ws/chat', chatHandler);
router.ws('/ws/admin', adminOnly, adminHandler);
```

This module is especially appropriate when you want direct access to the core `WebSocketConnection` API instead of Socket.IO-style event packets.

---

## When Not to Use It

Do not use `ExpressSkin` when you need higher-level realtime features such as rooms, acknowledgements, namespaces, reserved events, WebRTC signaling, or Redis-backed broadcast.

For those layers, use the adjacent modules that implement those capabilities:

| Need                                    | Better module                   |
| --------------------------------------- | ------------------------------- |
| JSON event packets and acks             | `skins/events/socket.js`        |
| Rooms                                   | `skins/events/room-manager.js`  |
| Namespaces and middleware authorization | `engine/RealtimeIO.js`          |
| Socket.IO-style compatibility facade    | `skins/events/index.js`         |
| Redis-backed room broadcast relay       | `skins/events/redis-adapter.js` |
| WebRTC signaling                        | `signaling/webrtc.js`           |
| Minimal STUN helper                     | `ice/stun.js`                   |

> Warning
> `ExpressSkin` route handlers receive a core `WebSocketConnection`, not an `EventSocket`. Calling `ws.emit('chat', ...)` on that object would use Node `EventEmitter` semantics, not the event-packet wire protocol.

---

## Mental Model

Think of `ExpressSkin` as a three-stage gate:

```txt
1. Route Gate
   req.url path must exactly match a registered ws(path, ...handlers)

2. Middleware Gate
   global middleware runs first
   route middleware runs second
   each middleware must call next()

3. WebSocket Gate
   handleUpgrade() validates the HTTP Upgrade request
   WebSocketConnection takes over the socket
```

If any gate fails, the raw socket is closed or destroyed.

---

## Upgrade Lifecycle

### 1. Construction

```js
const router = new ExpressSkin(httpServer, options);
```

Construction performs these state changes:

| State                         | Value                                   |   |        |
| ----------------------------- | --------------------------------------- | - | ------ |
| `this.server`                 | The provided HTTP server                |   |        |
| `this.options.allowedOrigins` | `options.allowedOrigins                 |   | null`  |
| `this.options.compress`       | `options.compress                       |   | false` |
| `this.options`                | Merged with all original `options`      |   |        |
| `this.routes`                 | New `Map()`                             |   |        |
| `this.globalMiddleware`       | Empty array                             |   |        |
| HTTP server listener          | Registers `upgrade` handler immediately |   |        |

The constructor does not return a disposer and does not expose a method for removing the registered `upgrade` listener.

---

### 2. Route Registration

```js
router.ws('/ws/chat', handler);
router.ws('/ws/admin', authMiddleware, handler);
```

The last argument is always treated as the connection handler. All preceding arguments are stored as route middleware.

```txt
ws(path, ...handlers)
              │
              ├─ handlers.pop() → connectionHandler
              └─ remaining handlers → route middleware
```

> Warning
> The code does not validate that `path` is a string or that the final handler is a function. Passing invalid values may fail later during routing or handler invocation.

---

### 3. Incoming Upgrade

For every HTTP `upgrade` event, the constructor-registered listener calls:

```js
this._handleUpgrade(req, socket, head)
```

The route is resolved with:

```js
const path = url.split('?')[0];
return this.routes.get(path);
```

Query strings are ignored for route matching.

Examples:

| Incoming `req.url`    | Matched route key |
| --------------------- | ----------------- |
| `/ws/chat`            | `/ws/chat`        |
| `/ws/chat?room=lobby` | `/ws/chat`        |
| `/ws/chat/`           | `/ws/chat/`       |
| `/WS/chat`            | `/WS/chat`        |

Matching is exact and case-sensitive because it is a direct `Map.get(path)` lookup.

---

### 4. Unmatched Route

When no route is found, the module writes this exact response:

```txt
HTTP/1.1 404 Not Found
Connection: close
```

Then it destroys the socket:

```js
socket.destroy();
```

No handshake validation runs for unmatched routes.

---

### 5. Middleware Execution

Middleware stack order is deterministic:

```js
const stack = [...this.globalMiddleware, ...route.middleware];
```

That means global middleware always runs before route-level middleware.

Middleware shape:

```js
(req, socket, head, next) => void
```

A middleware continues the chain by calling:

```js
next();
```

A middleware fails the chain by calling:

```js
next(err);
```

A middleware may also throw synchronously. `_runMiddleware()` catches synchronous exceptions and rejects the middleware promise.

> Warning
> `_runMiddleware()` only supports callback-style middleware. It does not await a returned Promise from middleware functions. Async middleware must call `next()` or `next(err)` explicitly.

---

### 6. Middleware Failure

If middleware rejects or throws, `_handleUpgrade()` writes an HTTP failure response only when `socket.writable` is truthy.

Default behavior:

```js
const code = err.statusCode || 401;
const msg = err.message || 'Unauthorized';
socket.write(`HTTP/1.1 ${code} ${msg}\r\nConnection: close\r\n\r\n`);
socket.destroy();
```

Default failure response:

```txt
HTTP/1.1 401 Unauthorized
Connection: close
```

The status text is taken directly from `err.message`.

> Warning
> Because `err.message` is written into the HTTP status line, middleware authors should avoid putting sensitive details or untrusted newline characters in error messages.

---

### 7. Handshake Delegation

After middleware passes, `ExpressSkin` delegates the RFC 6455 handshake to:

```js
const extensions = handleUpgrade(req, socket, head, this.options);
```

If `handleUpgrade()` returns `null`, routing stops and no `WebSocketConnection` is created.

The router passes the full `this.options` object into the handshake layer. That means these options are relevant to the delegated handshake because this module forwards them:

| Option           |       Forwarded to handshake? |
| ---------------- | ----------------------------: |
| `allowedOrigins` |                         ✅ Yes |
| `compress`       |                         ✅ Yes |
| Any extra option | ✅ Yes, through `this.options` |

The actual validation rules for method, headers, WebSocket version, origin allowlist, and compression negotiation are implemented by `handleUpgrade()`, not by this router module.

---

### 8. Connection Creation

When `handleUpgrade()` succeeds, `ExpressSkin` constructs:

```js
const ws = new WebSocketConnection(socket, head, extensions, {
  heartbeatIntervalMs: this.options.heartbeatIntervalMs,
  outgoingHighWaterMark: this.options.outgoingHighWaterMark
});
```

Only two router options are explicitly forwarded into `WebSocketConnection`:

| Router option           | Forwarded connection option |
| ----------------------- | --------------------------- |
| `heartbeatIntervalMs`   | `heartbeatIntervalMs`       |
| `outgoingHighWaterMark` | `outgoingHighWaterMark`     |

Other router options remain available to the handshake layer but are not explicitly passed into the connection constructor by this file.

---

### 9. Handler Invocation

Finally, the route handler is called as:

```js
route.handler(ws, req);
```

Handler shape:

```js
(ws, req) => void
```

Where:

| Parameter | Meaning                                                       |
| --------- | ------------------------------------------------------------- |
| `ws`      | A `WebSocketConnection` created by the core connection module |
| `req`     | The original Node HTTP upgrade request                        |

`ExpressSkin` does not wrap the handler call in its own post-upgrade error lifecycle beyond the surrounding `try/catch`. If a handler throws synchronously inside `_handleUpgrade()`, the catch block may attempt to write an HTTP error response if the socket is still writable. After the WebSocket handshake has already succeeded, writing an HTTP error response is not a valid WebSocket close sequence; production handlers should manage errors through `ws.close()` or their own application logic.

---

## Core Integration Points

### `handleUpgrade()`

`ExpressSkin` depends on `handleUpgrade()` for WebSocket protocol validation and response writing.

The router does not independently validate:

| WebSocket requirement            | Validated by router? |
| -------------------------------- | -------------------: |
| `GET` method                     |                 ❌ No |
| `Upgrade: websocket`             |                 ❌ No |
| `Connection: Upgrade`            |                 ❌ No |
| `Sec-WebSocket-Key`              |                 ❌ No |
| `Sec-WebSocket-Version: 13`      |                 ❌ No |
| Origin allowlist                 | ❌ No, forwarded only |
| `permessage-deflate` negotiation | ❌ No, forwarded only |

Those behaviors belong to `../../core/handshake.js`.

---

### `WebSocketConnection`

`ExpressSkin` creates a `WebSocketConnection` only after the handshake succeeds.

The router does not implement:

| Connection behavior                   | Owner                                         |
| ------------------------------------- | --------------------------------------------- |
| TCP data ingestion                    | `WebSocketConnection`                         |
| Frame parsing                         | `FrameReceiver` through `WebSocketConnection` |
| Message emission                      | `WebSocketConnection`                         |
| Ping/pong heartbeat                   | `WebSocketConnection`                         |
| Compression/decompression of messages | `WebSocketConnection` + compressor helpers    |
| Backpressure and outbound queueing    | `WebSocketConnection`                         |
| Close frame writing                   | `WebSocketConnection`                         |
| Socket cleanup                        | `WebSocketConnection`                         |

---

## Minimal Quick Start

```js
import http from 'node:http';
import { ExpressSkin } from './src/ws/skins/router/index.js';

const server = http.createServer((req, res) => {
  res.writeHead(200);
  res.end('HTTP endpoint is alive');
});

const wsRouter = new ExpressSkin(server, {
  allowedOrigins: ['https://example.com'],
  compress: true,
  heartbeatIntervalMs: 30_000,
  outgoingHighWaterMark: 4 * 1024 * 1024
});

wsRouter.use((req, socket, head, next) => {
  // Example: basic path-independent middleware.
  // Add your own auth/origin/session logic here if needed.
  next();
});

wsRouter.ws('/ws/chat', (ws, req) => {
  ws.on('message', (message, isBinary) => {
    if (!isBinary) {
      ws.send(`echo: ${message}`);
    }
  });

  ws.on('close', (code, reason) => {
    console.log('WebSocket closed:', code, reason);
  });
});

server.listen(3000);
```

### What this example proves

| Behavior                                                    | Source                                           |
| ----------------------------------------------------------- | ------------------------------------------------ |
| `ExpressSkin` attaches to the HTTP server’s `upgrade` event | Constructor                                      |
| `/ws/chat` is registered as a route                         | `ws(path, ...handlers)`                          |
| Middleware runs before the handshake                        | `_handleUpgrade()`                               |
| `allowedOrigins` and `compress` are forwarded to handshake  | `handleUpgrade(req, socket, head, this.options)` |
| The handler receives a core `WebSocketConnection`           | `route.handler(ws, req)`                         |

---

## Chapter 1 Key Guarantees

✅ Confirmed from the module:

* `ExpressSkin` extends `EventEmitter`.
* It registers an `upgrade` listener immediately during construction.
* It stores routes in a `Map`.
* `use(fn)` appends global middleware.
* `ws(path, ...handlers)` stores route middleware and a final connection handler.
* Route matching strips the query string with `url.split('?')[0]`.
* Unmatched routes receive `HTTP/1.1 404 Not Found`.
* Middleware failure defaults to `401 Unauthorized`.
* `handleUpgrade()` receives the router options object.
* `WebSocketConnection` receives `heartbeatIntervalMs` and `outgoingHighWaterMark`.
* Route handlers are invoked as `(ws, req)`.

⚠️ Needs verification outside this file:

* Minimum Node.js version.
* Whether package-level exports expose this module through a public entrypoint.
* Whether external application code treats `ExpressSkin` as stable API.
* Whether the broader package offers a cleanup/dispose pattern elsewhere.

❌ Not implemented in this module:

* Express framework integration.
* Promise-returning middleware support.
* Route params, wildcards, regex routes, or path normalization.
* Built-in authentication.
* JSON event protocol.
* Rooms, namespaces, Redis relay, or WebRTC signaling.
* TLS termination.
* Automatic listener removal from the HTTP server.

---

## What Comes Next

Chapter 2 documents the constructor, route registration API, middleware API, options, return values, side effects, and exact failure responses in full API-reference form.

Reply: “Begin Chapter 2” to continue.
