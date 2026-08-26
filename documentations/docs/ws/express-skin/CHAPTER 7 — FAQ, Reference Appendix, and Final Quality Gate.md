# **RawNode WebSocket — src/ws/skins/router/index.js Documentation**

## **CHAPTER 7 — FAQ, Reference Appendix, and Final Quality Gate**

## *(Production-Grade, Enterprise-Level Documentation)*

## 1. Chapter Summary

This chapter closes the `ExpressSkin` documentation set with a direct FAQ, reference appendix, source-derived behavior index, and final quality gate. `ExpressSkin` remains a Node/server-side routing skin: it registers an HTTP server `upgrade` listener, matches `req.url` by exact path after query stripping, runs callback-style middleware, delegates WebSocket handshake validation to `handleUpgrade()`, constructs `WebSocketConnection`, and calls the registered route handler as `(ws, req)`. 

---

## 2. FAQ

### 2.1 Is `ExpressSkin` actually tied to Express?

No. The class name is `ExpressSkin`, but the module does not import Express. It expects an object with a Node-style `server.on('upgrade', handler)` API. Passing an Express app object alone is not enough unless that object emits compatible HTTP upgrade events.

Correct pattern:

```js
import http from 'node:http';
import express from 'express';
import { ExpressSkin } from './src/ws/skins/router/index.js';

const app = express();
const server = http.createServer(app);

const router = new ExpressSkin(server);

router.ws('/ws', (ws, req) => {
  ws.send('connected');
});

server.listen(3000);
```

---

### 2.2 What does the route handler receive?

The route handler receives:

```js
(ws, req)
```

Where `ws` is a core `WebSocketConnection` and `req` is the original HTTP upgrade request.

The router constructs the connection like this:

```js
const ws = new WebSocketConnection(socket, head, extensions, {
  heartbeatIntervalMs: this.options.heartbeatIntervalMs,
  outgoingHighWaterMark: this.options.outgoingHighWaterMark
});
```

Then it calls:

```js
route.handler(ws, req);
```

This is not an `EventSocket`, not a Socket.IO socket, and not a browser client object. 

---

### 2.3 Does `ExpressSkin` support route parameters like `/users/:id`?

No. `_matchRoute(url)` strips the query string and performs exact `Map.get(path)` lookup:

```js
const path = url.split('?')[0];
return this.routes.get(path);
```

So `/users/:id` is treated as the literal path `/users/:id`.

Use query parsing or exact route registration instead:

```js
router.ws('/users', (ws, req) => {
  const url = new URL(req.url, 'http://localhost');
  const id = url.searchParams.get('id');

  ws.send(`user id: ${id}`);
});
```

---

### 2.4 Does `ExpressSkin` support wildcard routes?

No. A route such as this:

```js
router.ws('/ws/*', handler);
```

registers the literal path `/ws/*`. It does not match `/ws/chat`, `/ws/feed`, or `/ws/admin`.

Register each exact route:

```js
router.ws('/ws/chat', chatHandler);
router.ws('/ws/feed', feedHandler);
router.ws('/ws/admin', adminHandler);
```

---

### 2.5 Are query strings used for route matching?

No. Query strings are ignored for route matching because the router uses:

```js
url.split('?')[0]
```

That means both of these match the same route:

```txt
/ws/chat
/ws/chat?room=lobby
```

But the original `req.url` remains available to middleware and route handlers.

---

### 2.6 Are trailing slashes normalized?

No. The router does not normalize trailing slashes.

| Registered route | Incoming URL | Matches? |
| ---------------- | ------------ | -------: |
| `/ws`            | `/ws`        |    ✅ Yes |
| `/ws`            | `/ws?x=1`    |    ✅ Yes |
| `/ws`            | `/ws/`       |     ❌ No |
| `/ws/`           | `/ws/`       |    ✅ Yes |

Register both paths if your clients may use both:

```js
router.ws('/ws', handler);
router.ws('/ws/', handler);
```

---

### 2.7 Do `use()` and `ws()` return `this`?

No. The source code does not return anything from either method.

These are not chainable:

```js
router.use(logger).ws('/ws', handler); // ❌
router.ws('/a', handlerA).ws('/b', handlerB); // ❌
```

Use separate statements:

```js
router.use(logger);
router.ws('/ws', handler);
```

---

### 2.8 Does middleware support `async` functions?

Only if the async function still calls `next()` or `next(err)`.

`_runMiddleware()` calls middleware like this:

```js
middleware(req, socket, head, next);
```

It catches synchronous throws, but it does not await a returned Promise. 

Incorrect:

```js
router.use(async (req, socket, head, next) => {
  await verify(req);
  // Missing next()
});
```

Correct:

```js
router.use((req, socket, head, next) => {
  verify(req)
    .then(() => next())
    .catch(next);
});
```

---

### 2.9 What happens when middleware rejects a request?

Middleware can reject by calling:

```js
next(err);
```

Or by throwing synchronously.

The router then writes:

```txt
HTTP/1.1 <err.statusCode || 401> <err.message || 'Unauthorized'>
Connection: close
```

Then it destroys the socket when `socket.writable` is truthy. 

Example:

```js
const err = new Error('Forbidden');
err.statusCode = 403;
next(err);
```

Response:

```txt
HTTP/1.1 403 Forbidden
Connection: close
```

> Warning
> `err.message` is written directly into the HTTP status line. Use fixed, non-sensitive messages.

---

### 2.10 What response is sent for an unmatched route?

The router writes this exact HTTP response:

```txt
HTTP/1.1 404 Not Found
Connection: close
```

Then it destroys the socket.

This happens before middleware and before `handleUpgrade()`.

---

### 2.11 Does global middleware run for unmatched routes?

No. `_handleUpgrade()` checks the route first:

```js
const route = this._matchRoute(req.url);

if (!route) {
  socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
  socket.destroy();
  return;
}
```

Only matched routes get the middleware stack.

---

### 2.12 Does `ExpressSkin` perform the WebSocket handshake itself?

No. The router delegates the handshake to:

```js
handleUpgrade(req, socket, head, this.options);
```

That dependency owns WebSocket request validation, `101 Switching Protocols`, strict version checks, origin allowlist enforcement, and extension negotiation. The router only decides whether the request reaches that layer.

---

### 2.13 What options does `ExpressSkin` pass to the handshake?

The full `this.options` object is passed into `handleUpgrade()`:

```js
const extensions = handleUpgrade(req, socket, head, this.options);
```

This includes:

| Option                        | Router behavior         |
| ----------------------------- | ----------------------- |
| `allowedOrigins`              | Stored and forwarded    |
| `compress`                    | Stored and forwarded    |
| Extra caller-provided options | Preserved and forwarded |

The router does not interpret arbitrary extra options.

---

### 2.14 What options does `ExpressSkin` pass to `WebSocketConnection`?

Only these explicit fields are passed as the connection options object:

```js
{
  heartbeatIntervalMs: this.options.heartbeatIntervalMs,
  outgoingHighWaterMark: this.options.outgoingHighWaterMark
}
```

`allowedOrigins` is not passed to the connection constructor. `compress` is not passed directly either; the negotiated extension string returned by `handleUpgrade()` is passed as the third constructor argument.

---

### 2.15 Does `ExpressSkin` emit a `connection` event?

No custom `connection` event is emitted by this module. Although `ExpressSkin` extends `EventEmitter`, the source file does not call `this.emit()` anywhere.

Use route handlers:

```js
router.ws('/ws', (ws, req) => {
  // connection entrypoint
});
```

---

### 2.16 Does `ExpressSkin` provide a `close()` or `dispose()` method?

No. The module does not expose `close()`, `dispose()`, or an upgrade-listener removal method.

The constructor registers:

```js
this.server.on('upgrade', (req, socket, head) =>
  this._handleUpgrade(req, socket, head)
);
```

The listener is not stored as a named property for later removal. Plan lifecycle management externally if your application uses hot reload or dynamic server reconfiguration.

---

### 2.17 Can one HTTP server have multiple `ExpressSkin` instances?

The code allows it because each instance calls `server.on('upgrade', ...)`. However, each instance registers another upgrade listener. Multiple listeners on the same server can produce confusing behavior if they compete for the same socket.

Check listener count in diagnostics:

```js
console.log(server.listenerCount('upgrade'));
```

Best practice: create one router per HTTP server unless multiple upgrade listeners are intentional and carefully partitioned.

---

### 2.18 Is authentication built in?

No. The router does not implement authentication, session parsing, cookie validation, token validation, or user lookup.

Use middleware:

```js
router.ws(
  '/ws/private',
  (req, socket, head, next) => {
    if (req.headers['x-ws-token'] !== process.env.WS_TOKEN) {
      const err = new Error('Unauthorized');
      err.statusCode = 401;
      next(err);
      return;
    }

    next();
  },
  (ws, req) => {
    ws.send('authenticated');
  }
);
```

---

### 2.19 Does `ExpressSkin` support rooms, namespaces, acks, or Redis broadcast?

No. `ExpressSkin` is a raw routing skin. It does not implement JSON event packets, acknowledgements, rooms, namespaces, Redis Pub/Sub relay, WebRTC signaling, or STUN behavior.

Use adjacent layers for those features:

| Feature                | Adjacent module                 |
| ---------------------- | ------------------------------- |
| JSON event packets     | `skins/events/socket.js`        |
| Rooms                  | `skins/events/room-manager.js`  |
| Namespaces             | `engine/RealtimeIO.js`          |
| Socket.IO-style facade | `skins/events/index.js`         |
| Redis broadcast relay  | `skins/events/redis-adapter.js` |
| WebRTC signaling       | `signaling/webrtc.js`           |
| STUN helper            | `ice/stun.js`                   |

---

### 2.20 Does `ExpressSkin` validate WebSocket frames?

No. It never reads or parses WebSocket frames. After the handshake succeeds, the core `WebSocketConnection` and its receiver dependency own frame parsing, masking validation, fragmentation, message emission, close behavior, compression handling, heartbeat, and backpressure.

---

## 3. Reference Appendix — Export Surface

### Export table

| Export        | Type                         | Purpose                                | Stable?                          |
| ------------- | ---------------------------- | -------------------------------------- | -------------------------------- |
| `ExpressSkin` | `class extends EventEmitter` | Node/server-side WebSocket route skin. | ✅ Public export from this module |

### Import statement

```js
import { ExpressSkin } from './src/ws/skins/router/index.js';
```

### Module imports

```js
import { EventEmitter } from 'node:events';
import { handleUpgrade } from '../../core/handshake.js';
import { WebSocketConnection } from '../../core/connection.js';
```

| Import                | Role                                                              |
| --------------------- | ----------------------------------------------------------------- |
| `EventEmitter`        | Base class.                                                       |
| `handleUpgrade`       | Delegated WebSocket HTTP Upgrade validation and response writing. |
| `WebSocketConnection` | Core connection created after successful handshake.               |

---

## 4. Reference Appendix — Constructor

### Signature

```js
new ExpressSkin(httpServer, options = {})
```

### Parameters

| Parameter    | Type                             | Required? | Meaning                                                            |
| ------------ | -------------------------------- | --------: | ------------------------------------------------------------------ |
| `httpServer` | Object with `.on('upgrade', fn)` |     ✅ Yes | Node HTTP-server-like upgrade emitter.                             |
| `options`    | `object`                         |      ❌ No | Router options preserved for handshake and connection integration. |

### Constructor side effects

| Side effect                     | Confirmed behavior                                        |
| ------------------------------- | --------------------------------------------------------- |
| Stores server                   | `this.server = httpServer`                                |
| Builds merged options           | `this.options = { allowedOrigins, compress, ...options }` |
| Creates route map               | `this.routes = new Map()`                                 |
| Creates global middleware array | `this.globalMiddleware = []`                              |
| Registers upgrade listener      | `this.server.on('upgrade', ...)`                          |

### Constructor example

```js
const router = new ExpressSkin(server, {
  allowedOrigins: ['https://app.example.com'],
  compress: true,
  heartbeatIntervalMs: 30_000,
  outgoingHighWaterMark: 4 * 1024 * 1024
});
```

---

## 5. Reference Appendix — Options

| Option                  | Type            | Default in router | Forwarded to                  | Meaning                                                      |
| ----------------------- | --------------- | ----------------: | ----------------------------- | ------------------------------------------------------------ |
| `allowedOrigins`        | Caller-provided |   `null` fallback | `handleUpgrade()`             | Origin allowlist input for handshake dependency.             |
| `compress`              | Caller-provided |  `false` fallback | `handleUpgrade()`             | Compression negotiation input for handshake dependency.      |
| `heartbeatIntervalMs`   | Caller-provided |       `undefined` | `WebSocketConnection` options | Core connection heartbeat interval input.                    |
| `outgoingHighWaterMark` | Caller-provided |       `undefined` | `WebSocketConnection` options | Core connection outbound queue cap input.                    |
| Extra options           | `any`           |               N/A | `handleUpgrade()`             | Preserved in `this.options`; router does not interpret them. |

### Option merge

```js
this.options = {
  allowedOrigins: options.allowedOrigins || null,
  compress: options.compress || false,
  ...options
};
```

> Note
> Because `...options` appears last, caller-supplied fields are preserved in the final options object.

---

## 6. Reference Appendix — Public Methods

### Member table

| Member                  | Kind          | Purpose                          | Returns     | Notes                               |
| ----------------------- | ------------- | -------------------------------- | ----------- | ----------------------------------- |
| `use(fn)`               | Public method | Adds global middleware.          | `undefined` | Not chainable.                      |
| `ws(path, ...handlers)` | Public method | Registers exact WebSocket route. | `undefined` | Last handler is connection handler. |

---

### `use(fn)`

#### Signature

```js
use(fn)
```

#### Middleware shape

```js
(req, socket, head, next) => void
```

#### Behavior

```js
this.globalMiddleware.push(fn);
```

#### Example

```js
router.use((req, socket, head, next) => {
  console.log('matched upgrade:', req.url);
  next();
});
```

---

### `ws(path, ...handlers)`

#### Signature

```js
ws(path, ...handlers)
```

#### Handler split

```js
const connectionHandler = handlers.pop();
const middleware = handlers;
```

#### Stored shape

```js
{
  middleware,
  handler: connectionHandler
}
```

#### Example

```js
router.ws(
  '/ws/admin',
  requireAdmin,
  (ws, req) => {
    ws.send('admin connected');
  }
);
```

---

## 7. Reference Appendix — Internal Methods

| Method                                     | Status      | Purpose                                                                                |
| ------------------------------------------ | ----------- | -------------------------------------------------------------------------------------- |
| `_handleUpgrade(req, socket, head)`        | ⚠️ Internal | Coordinates route match, middleware, handshake, connection creation, and handler call. |
| `_matchRoute(url)`                         | ⚠️ Internal | Strips query string and performs exact route lookup.                                   |
| `_runMiddleware(stack, req, socket, head)` | ⚠️ Internal | Runs callback-style middleware chain.                                                  |

These methods are part of the module’s executable behavior, but their underscore names mark them as internal/non-stable for application code.

---

## 8. Reference Appendix — Exact HTTP Responses

### Unmatched route

```txt
HTTP/1.1 404 Not Found
Connection: close
```

Written by router, then `socket.destroy()`.

### Middleware failure

```txt
HTTP/1.1 <err.statusCode || 401> <err.message || 'Unauthorized'>
Connection: close
```

Written by router when `socket.writable` is truthy, then `socket.destroy()`.

### Handshake failure

Owned by `handleUpgrade()`, not by the router. The router stops when:

```js
if (extensions === null) return;
```

---

## 9. Reference Appendix — Route Matching Rules

| Feature                      | Supported? | Behavior                          |
| ---------------------------- | ---------: | --------------------------------- |
| Exact path matching          |      ✅ Yes | `Map.get(path)`                   |
| Query stripping              |      ✅ Yes | `url.split('?')[0]`               |
| Case-sensitive matching      |      ✅ Yes | Native string key lookup          |
| Trailing slash normalization |       ❌ No | `/ws` and `/ws/` differ           |
| Path params                  |       ❌ No | `:id` is literal                  |
| Wildcards                    |       ❌ No | `*` is literal                    |
| Regex routes                 |       ❌ No | No regex matcher                  |
| URL decoding by router       |       ❌ No | No decoding logic in this module  |
| Route middleware             |      ✅ Yes | All handlers before final handler |
| Global middleware            |      ✅ Yes | Runs before route middleware      |

---

## 10. Reference Appendix — Middleware Semantics

### Middleware stack construction

```js
const stack = [...this.globalMiddleware, ...route.middleware];
```

### Execution order

```txt
global middleware 1
global middleware 2
route middleware 1
route middleware 2
handleUpgrade()
new WebSocketConnection()
route.handler(ws, req)
```

### Middleware continuation

```js
next();
```

### Middleware rejection

```js
next(err);
```

### Synchronous throw

```js
throw new Error('Forbidden');
```

### Promise limitation

Returned promises are not awaited. Middleware must bridge async work to `next()`.

---

## 11. Reference Appendix — State Fields

| Field              | Type            | Created in  | Purpose                             | Public stability                                                    |
| ------------------ | --------------- | ----------- | ----------------------------------- | ------------------------------------------------------------------- |
| `server`           | Provided object | Constructor | Holds HTTP server reference.        | ⚠️ Publicly reachable, not explicitly documented as stable by code. |
| `options`          | Object          | Constructor | Stores merged options.              | ⚠️ Publicly reachable internal state.                               |
| `routes`           | `Map`           | Constructor | Maps route path to route record.    | ⚠️ Debuggable but internal.                                         |
| `globalMiddleware` | `Array`         | Constructor | Stores global middleware functions. | ⚠️ Debuggable but internal.                                         |

### Route record shape

```js
{
  middleware,
  handler: connectionHandler
}
```

---

## 12. Reference Appendix — Event Behavior

`ExpressSkin` extends `EventEmitter`, but the module does not call `this.emit()`.

| Event        | Payload | When it fires                | Notes                                                  |
| ------------ | ------- | ---------------------------- | ------------------------------------------------------ |
| `connection` | N/A     | ❌ Not emitted by this module | Use route handlers.                                    |
| `error`      | N/A     | ❌ Not emitted by this module | Middleware failures become HTTP responses.             |
| `upgrade`    | N/A     | ❌ Not emitted by this module | The HTTP server emits `upgrade`; router listens to it. |

Inherited `EventEmitter` APIs exist, but no module-defined event stream is implemented.

---

## 13. Reference Appendix — Integration Boundaries

### Router owns

```txt
- upgrade listener registration
- route map
- global middleware array
- route middleware storage
- exact path match
- unmatched route 404
- middleware failure HTTP response
- handshake delegation
- connection construction
- route handler invocation
```

### Handshake dependency owns

```txt
- WebSocket HTTP Upgrade validation
- method/header/version checks
- origin allowlist behavior
- Sec-WebSocket-Accept generation
- permessage-deflate negotiation
- HTTP 101 response
- handshake failure responses
```

### Connection dependency owns

```txt
- frame receiver integration
- message emission
- ping/pong heartbeat
- close frame handling
- abnormal closure behavior
- compression/decompression
- fragmentation reassembly
- outbound queueing
- drain/backpressure behavior
- socket cleanup
```

---

## 14. Reference Appendix — Stable vs Internal API

### Stable public API from this file

| API                                    | Status               |
| -------------------------------------- | -------------------- |
| `ExpressSkin`                          | ✅ Public export      |
| `new ExpressSkin(httpServer, options)` | ✅ Public constructor |
| `router.use(fn)`                       | ✅ Public method      |
| `router.ws(path, ...handlers)`         | ✅ Public method      |

### Important internal machinery

| API                                        | Status            |
| ------------------------------------------ | ----------------- |
| `_handleUpgrade(req, socket, head)`        | ⚠️ Internal       |
| `_matchRoute(url)`                         | ⚠️ Internal       |
| `_runMiddleware(stack, req, socket, head)` | ⚠️ Internal       |
| `routes`                                   | ⚠️ Internal state |
| `globalMiddleware`                         | ⚠️ Internal state |
| `options`                                  | ⚠️ Internal state |

### Not implemented in this module

| Capability                           | Status |
| ------------------------------------ | -----: |
| Express framework router integration |   ❌ No |
| Built-in authentication              |   ❌ No |
| Cookie/session parsing               |   ❌ No |
| Route params                         |   ❌ No |
| Wildcards                            |   ❌ No |
| Regex routes                         |   ❌ No |
| Promise-aware middleware             |   ❌ No |
| Custom router events                 |   ❌ No |
| Listener teardown method             |   ❌ No |
| JSON event protocol                  |   ❌ No |
| Acknowledgements                     |   ❌ No |
| Rooms                                |   ❌ No |
| Namespaces                           |   ❌ No |
| Redis relay                          |   ❌ No |
| WebRTC signaling                     |   ❌ No |
| STUN                                 |   ❌ No |
| TLS termination                      |   ❌ No |

---

## 15. Code/Comment Mismatch Review

No code/comment mismatch is visible in `src/ws/skins/router/index.js`.

The comments state:

```js
// IMPORTANT: pass router options into handshake (origins + compression negotiation)
```

The executable code confirms:

```js
const extensions = handleUpgrade(req, socket, head, this.options);
```

The comments also state:

```js
// Optional: pass perf knobs into connection (does not break old ctor usage)
```

The executable code confirms:

```js
const ws = new WebSocketConnection(socket, head, extensions, {
  heartbeatIntervalMs: this.options.heartbeatIntervalMs,
  outgoingHighWaterMark: this.options.outgoingHighWaterMark
});
```

---

## 16. Source-Derived Behavior Index

| Behavior                                | Confirmed source mechanism                         |   |                 |
| --------------------------------------- | -------------------------------------------------- | - | --------------- |
| Immediate upgrade listener registration | Constructor calls `this.server.on('upgrade', ...)` |   |                 |
| Route storage                           | `this.routes = new Map()`                          |   |                 |
| Global middleware storage               | `this.globalMiddleware = []`                       |   |                 |
| Global middleware registration          | `this.globalMiddleware.push(fn)`                   |   |                 |
| Route handler extraction                | `handlers.pop()`                                   |   |                 |
| Route middleware extraction             | Remaining `handlers` array                         |   |                 |
| Exact path match                        | `this.routes.get(path)`                            |   |                 |
| Query string stripping                  | `url.split('?')[0]`                                |   |                 |
| Unmatched route response                | Writes `HTTP/1.1 404 Not Found`                    |   |                 |
| Middleware stack order                  | `[...this.globalMiddleware, ...route.middleware]`  |   |                 |
| Middleware continuation                 | `next()`                                           |   |                 |
| Middleware rejection                    | `next(err)` rejects promise                        |   |                 |
| Synchronous middleware throw            | Caught and rejected                                |   |                 |
| Handshake delegation                    | `handleUpgrade(req, socket, head, this.options)`   |   |                 |
| Handshake failure branch                | `if (extensions === null) return`                  |   |                 |
| Connection creation                     | `new WebSocketConnection(...)`                     |   |                 |
| Forwarded connection options            | `heartbeatIntervalMs`, `outgoingHighWaterMark`     |   |                 |
| Handler call                            | `route.handler(ws, req)`                           |   |                 |
| Middleware failure response code        | `err.statusCode                                    |   | 401`            |
| Middleware failure response message     | `err.message                                       |   | 'Unauthorized'` |
| Listener teardown                       | ❌ Not implemented                                  |   |                 |

---

## 17. Final Quality Gate

### Required coverage check

| Requirement                       | Covered in documentation set? | Location                        |
| --------------------------------- | ----------------------------: | ------------------------------- |
| Title and one-paragraph summary   |                         ✅ Yes | Chapter 1                       |
| When to use vs not use            |                         ✅ Yes | Chapter 1                       |
| Mental model and ASCII lifecycle  |                         ✅ Yes | Chapters 1 and 3                |
| Quick start                       |                         ✅ Yes | Chapter 1                       |
| Exhaustive API reference          |                         ✅ Yes | Chapters 2 and 7                |
| Configuration/options deep dive   |                         ✅ Yes | Chapter 3                       |
| At least 8 relevant recipes       |                         ✅ Yes | Chapter 4 includes 12 recipes   |
| Performance guidance              |                         ✅ Yes | Chapter 5                       |
| Troubleshooting matrix            |                         ✅ Yes | Chapter 6                       |
| Security and safety notes         |                         ✅ Yes | Chapter 5                       |
| Compatibility/runtime assumptions |                         ✅ Yes | Chapter 5                       |
| FAQ with at least 8 questions     |                         ✅ Yes | Chapter 7 includes 20 questions |
| Reference appendix                |                         ✅ Yes | Chapter 7                       |
| Public export table               |                         ✅ Yes | Chapters 2 and 7                |
| Class member table                |                         ✅ Yes | Chapter 2                       |
| Events table                      |                         ✅ Yes | Chapters 2 and 7                |
| Options table                     |                         ✅ Yes | Chapters 2, 3, and 7            |
| Cleanup/resource lifecycle        |                         ✅ Yes | Chapters 3, 5, and 6            |
| Failure responses                 |                         ✅ Yes | Chapters 2, 3, 6, and 7         |

---

## 18. Final Operational Summary

`ExpressSkin` is best understood as a pre-handshake WebSocket route gate:

```txt
HTTP server upgrade event
  │
  ▼
Exact path route match
  │
  ├─ no route → 404 + destroy
  ▼
Global middleware
  │
  ▼
Route middleware
  │
  ├─ error → HTTP failure + destroy
  ▼
handleUpgrade()
  │
  ├─ null → stop
  ▼
WebSocketConnection
  │
  ▼
route.handler(ws, req)
```

It is intentionally small. It provides route registration and middleware before the WebSocket handshake, then hands all WebSocket protocol behavior to core RawNode WebSocket dependencies.

Use it when you want direct raw WebSocket connections by path. Use the event/realtime layers when you need higher-level event packets, acknowledgements, rooms, namespaces, Redis relay, or WebRTC signaling.

---

Reply: “Begin Chapter 8” to continue.
