# **RawNode WebSocket — src/ws/skins/router/index.js Documentation**

## **CHAPTER 10 — Deployment Integration, Upgrade Ownership, and Composition Patterns**

## *(Production-Grade, Enterprise-Level Documentation)*

## 1. Chapter Summary

This chapter explains how to integrate `ExpressSkin` into real Node server deployments without confusing ownership boundaries. The module attaches directly to a provided HTTP server’s `upgrade` event, matches upgrade paths with `req.url.split('?')[0]`, runs callback-style middleware, delegates accepted upgrades to `handleUpgrade()`, creates `WebSocketConnection`, and calls the route handler as `(ws, req)`. Because construction immediately registers an upgrade listener and unmatched routes are actively rejected with `HTTP/1.1 404 Not Found`, deployment topology matters. 

---

## 2. Deployment Mental Model

`ExpressSkin` is not an Express middleware and not a passive route collection. It is an upgrade listener owner.

```txt
Application creates HTTP server
        │
        ▼
new ExpressSkin(server, options)
        │
        ├─ registers server.on('upgrade', ...)
        ├─ owns route lookup for that listener
        ├─ rejects unmatched upgrade paths with 404
        └─ creates WebSocketConnection on successful handshake
```

The most important production rule:

> Warning
> An `ExpressSkin` instance does not ignore unmatched upgrades. It writes `HTTP/1.1 404 Not Found` and destroys the socket. If multiple upgrade handlers are attached to the same server, an unmatched route in one handler can interfere with another handler’s intended path.

---

## 3. Recommended Ownership Pattern: One Router Per HTTP Server

### Recommended

```js
import http from 'node:http';
import { ExpressSkin } from './src/ws/skins/router/index.js';

const server = http.createServer((req, res) => {
  res.writeHead(200);
  res.end('HTTP OK');
});

const router = new ExpressSkin(server, {
  allowedOrigins: ['https://app.example.com'],
  compress: true
});

router.ws('/ws/chat', (ws, req) => {
  ws.send('chat connected');
});

router.ws('/ws/feed', (ws, req) => {
  ws.send('feed connected');
});

server.listen(3000);
```

### Why this is safest

| Reason                            | Explanation                                              |
| --------------------------------- | -------------------------------------------------------- |
| Single upgrade listener owner     | Reduces listener ordering ambiguity.                     |
| Exact route table is centralized  | All raw WebSocket paths are visible in one `routes` map. |
| Unmatched behavior is predictable | Any unmatched upgrade path receives router `404`.        |
| Middleware order is clear         | Global middleware always runs before route middleware.   |

---

## 4. Integration with an Express Application

The class name is `ExpressSkin`, but the source code does not import Express. It needs the HTTP server, not the Express app callback.

### Correct

```js
import http from 'node:http';
import express from 'express';
import { ExpressSkin } from './src/ws/skins/router/index.js';

const app = express();

app.get('/', (req, res) => {
  res.send('HTTP route');
});

const server = http.createServer(app);

const router = new ExpressSkin(server);

router.ws('/ws', (ws, req) => {
  ws.send('connected');
});

server.listen(3000);
```

### Incorrect

```js
const app = express();

const router = new ExpressSkin(app); // ❌ Not proven safe by this module.
```

`ExpressSkin` calls:

```js
this.server.on('upgrade', (req, socket, head) =>
  this._handleUpgrade(req, socket, head)
);
```

So the object must behave like a Node HTTP server upgrade emitter. 

---

## 5. Integration with Plain Node HTTP Routes

`ExpressSkin` does not affect normal HTTP request handling. It only registers an `upgrade` event listener.

```js
import http from 'node:http';
import { ExpressSkin } from './src/ws/skins/router/index.js';

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200);
    res.end('ok');
    return;
  }

  res.writeHead(404);
  res.end('not found');
});

const router = new ExpressSkin(server);

router.ws('/ws/health', (ws) => {
  ws.send('websocket ok');
});

server.listen(3000);
```

| Request type                                     | Owner                                |
| ------------------------------------------------ | ------------------------------------ |
| `GET /health` without WebSocket upgrade          | HTTP request handler                 |
| `GET /ws/health` with WebSocket upgrade headers  | `ExpressSkin` upgrade listener       |
| `GET /ws/missing` with WebSocket upgrade headers | `ExpressSkin` writes `404 Not Found` |

---

## 6. Multiple Raw WebSocket Paths

Because route matching is exact, register every accepted path explicitly.

```js
router.ws('/ws/chat', chatHandler);
router.ws('/ws/notifications', notificationsHandler);
router.ws('/ws/metrics', metricsHandler);
```

Matching is performed by:

```js
const path = url.split('?')[0];
return this.routes.get(path);
```

This means `/ws/chat?room=lobby` matches `/ws/chat`, but `/ws/chat/` does not. 

### Deployment table

| Client URL        | Registered route |         Result |
| ----------------- | ---------------- | -------------: |
| `/ws/chat`        | `/ws/chat`       |        ✅ Match |
| `/ws/chat?room=a` | `/ws/chat`       |        ✅ Match |
| `/ws/chat/`       | `/ws/chat`       | ❌ Router `404` |
| `/ws/metrics`     | `/ws/metrics`    |        ✅ Match |
| `/ws/Metrics`     | `/ws/metrics`    | ❌ Router `404` |

---

## 7. Avoiding Upgrade Listener Conflicts

### Risky pattern

```js
const routerA = new ExpressSkin(server);
routerA.ws('/ws/a', handlerA);

const routerB = new ExpressSkin(server);
routerB.ws('/ws/b', handlerB);
```

Each constructor registers an `upgrade` listener. If an upgrade arrives for `/ws/b`, `routerA` may see no route and destroy the socket before `routerB` can handle it.

### Safer pattern

```js
const router = new ExpressSkin(server);

router.ws('/ws/a', handlerA);
router.ws('/ws/b', handlerB);
```

### Diagnostic

```js
console.log('upgrade listeners:', server.listenerCount('upgrade'));
```

If this number grows after hot reloads or repeated initialization, the server has accumulated upgrade listeners.

---

## 8. Coexisting with Higher-Level Realtime Layers

`ExpressSkin` is the raw route skin. Adjacent modules such as `RealtimeIO` and `SocketIOSkin` also attach upgrade listeners when used in standalone mode. The router file does not coordinate with them.

### Source-proven behavior

| Module                      | Upgrade behavior                                                            |
| --------------------------- | --------------------------------------------------------------------------- |
| `ExpressSkin`               | Constructor attaches `server.on('upgrade', ...)`.                           |
| `RealtimeIO.attach(server)` | Attaches `server.on('upgrade', ...)` and applies path filtering internally. |
| `SocketIOSkin`              | Delegates standalone attachment to `RealtimeIO.attach(httpServer)`.         |

`ExpressSkin` does not perform path filtering beyond exact route matching and does not pass unmatched requests through. It writes `404` and destroys the socket. 

### Practical guidance

Do not attach `ExpressSkin` and another standalone upgrade engine to the same HTTP server unless you have verified listener ordering and path ownership. Prefer one upgrade-routing layer per server.

---

## 9. Shared HTTP Server with External Dispatch

Because `ExpressSkin` automatically attaches to the server, it is not designed as a passive sub-router. If you need a single manual top-level upgrade dispatcher, this module does not expose a public `handleUpgrade()` method.

### Internal-only possibility

`_handleUpgrade(req, socket, head)` exists, but it is an underscore method and should be treated as internal.

```js
// Internal behavior only; not stable public API.
await router._handleUpgrade(req, socket, head);
```

> Warning
> Calling `_handleUpgrade()` manually is a white-box integration. The source exposes the method at runtime, but the underscore name indicates internal machinery. Prefer normal construction unless your application intentionally accepts internal coupling.

---

## 10. Hot Reload and Reinitialization

The constructor registers an anonymous listener:

```js
this.server.on('upgrade', (req, socket, head) =>
  this._handleUpgrade(req, socket, head)
);
```

The listener is not stored on the instance, and no `close()` or `dispose()` method is implemented. 

### Hot reload risk

```js
function setupWebSockets(server) {
  const router = new ExpressSkin(server);
  router.ws('/ws', handler);
}

setupWebSockets(server);
setupWebSockets(server); // Adds another upgrade listener.
```

### Guarded setup pattern

```js
let router = null;

export function setupWebSockets(server) {
  if (router) return router;

  router = new ExpressSkin(server);

  router.ws('/ws', (ws, req) => {
    ws.send('connected');
  });

  return router;
}
```

### Diagnostic

```js
console.log(server.listenerCount('upgrade'));
```

Best practice: construct the router once per HTTP server lifecycle.

---

## 11. Middleware Placement in Deployment

Middleware runs only after a route matches. It does not run for unmatched upgrade paths.

```txt
upgrade event
  │
  ▼
route match
  │
  ├─ no route → 404 + destroy
  │
  ▼
global middleware
  │
  ▼
route middleware
```

### Implication

Use `router.use()` for matched route policies:

```js
router.use((req, socket, head, next) => {
  console.log('matched websocket route:', req.url);
  next();
});
```

Do not rely on `router.use()` for all upgrade traffic logging, because unmatched paths bypass middleware.

### Server-level unmatched logging

```js
server.on('upgrade', (req) => {
  console.log('server saw upgrade:', req.url);
});
```

> Warning
> Adding a separate `upgrade` listener can introduce ordering conflicts if it writes to or destroys the socket. Logging-only listeners are safer, but one upgrade owner is still easier to reason about.

---

## 12. Reverse Proxy Deployment Boundary

`ExpressSkin` receives only the `req.url`, headers, socket, and head buffer delivered by the Node HTTP server. It does not inspect proxy headers or reconstruct public URLs.

### Proxy requirements

| Requirement                                   | Why it matters                                         |
| --------------------------------------------- | ------------------------------------------------------ |
| Forward WebSocket upgrade requests            | Otherwise Node never emits the expected upgrade event. |
| Preserve the path                             | Router matching uses `req.url.split('?')[0]`.          |
| Forward `Upgrade` and `Connection` headers    | `handleUpgrade()` validates them.                      |
| Forward `Sec-WebSocket-Key`                   | Required by handshake validation.                      |
| Forward `Sec-WebSocket-Version: 13`           | Required by strict handshake validation.               |
| Preserve `Origin` when using `allowedOrigins` | Handshake origin allowlist depends on it.              |

`ExpressSkin` itself does not validate WebSocket headers; it delegates to `handleUpgrade()`. That dependency requires `GET`, `Upgrade: websocket`, `Connection: Upgrade`, `Sec-WebSocket-Key`, and version `13`. 

---

## 13. TLS and `wss://` Boundary

`ExpressSkin` does not implement TLS. It attaches to whatever server object is passed to it.

```js
const router = new ExpressSkin(server);
```

If the server emits Node-style `upgrade` events and provides compatible sockets, the router can receive them. TLS termination belongs to the surrounding HTTPS server or reverse proxy.

| Concern                                         |                   Implemented by router? |
| ----------------------------------------------- | ---------------------------------------: |
| TLS certificates                                |                                     ❌ No |
| ALPN                                            |                                     ❌ No |
| HTTPS server creation                           |                                     ❌ No |
| Reverse proxy TLS termination                   |                               ❌ External |
| WebSocket upgrade routing after TLS termination | ✅ If the provided server emits `upgrade` |

---

## 14. Authentication Composition

`ExpressSkin` does not implement authentication. Middleware is the pre-handshake authorization layer for matched routes.

### Header-based route authorization

```js
function requireWsToken(req, socket, head, next) {
  const token = req.headers['x-ws-token'];

  if (token !== process.env.WS_TOKEN) {
    const err = new Error('Unauthorized');
    err.statusCode = 401;
    next(err);
    return;
  }

  next();
}

router.ws('/ws/private', requireWsToken, (ws, req) => {
  ws.send('authenticated');
});
```

### Why middleware is the right layer

Middleware runs before:

```js
handleUpgrade(req, socket, head, this.options);
```

So unauthorized clients can be rejected with an HTTP response before WebSocket ownership is transferred. 

---

## 15. Passing Request Context to Handlers

The route handler receives the original `req`.

```js
router.ws(
  '/ws/context',
  (req, socket, head, next) => {
    req.userContext = {
      role: req.headers['x-role'] || 'guest'
    };
    next();
  },
  (ws, req) => {
    ws.send(`role=${req.userContext.role}`);
  }
);
```

### Boundary

The router does not define a typed request context object. Mutating `req` is userland behavior.

| Context source           | Router behavior                                              |
| ------------------------ | ------------------------------------------------------------ |
| `req.headers`            | Passed through unchanged.                                    |
| `req.url`                | Used for route match; still available to middleware/handler. |
| Custom `req.userContext` | Userland mutation only.                                      |
| `socket`                 | Available to middleware before handshake.                    |
| `ws`                     | Available only after successful handshake.                   |

---

## 16. Compression Deployment Boundary

At deployment time, compression has three layers:

```txt
Router option
  │
  ▼
handleUpgrade() negotiation
  │
  ▼
WebSocketConnection compression behavior
```

### Router configuration

```js
const router = new ExpressSkin(server, {
  compress: true
});
```

The router forwards the full options object to `handleUpgrade()`. The handshake accepts `permessage-deflate` only when `options.compress` is truthy and the request extension header includes `permessage-deflate`. 

### Connection creation

```js
new WebSocketConnection(socket, head, extensions, {
  heartbeatIntervalMs: this.options.heartbeatIntervalMs,
  outgoingHighWaterMark: this.options.outgoingHighWaterMark
});
```

The negotiated `extensions` string is passed to the connection. The router does not compress frames itself. 

---

## 17. Backpressure and Heartbeat Deployment Boundary

`ExpressSkin` forwards two performance knobs into `WebSocketConnection`:

```js
{
  heartbeatIntervalMs: this.options.heartbeatIntervalMs,
  outgoingHighWaterMark: this.options.outgoingHighWaterMark
}
```

The core connection defines defaults for heartbeat interval and outbound queue cap when these values are omitted. It also owns ping/pong heartbeat, drain behavior, queue processing, close codes, and cleanup. 

### Deployment pattern

```js
const router = new ExpressSkin(server, {
  heartbeatIntervalMs: 30_000,
  outgoingHighWaterMark: 4 * 1024 * 1024
});
```

### Router boundary

| Behavior                 | Router | Connection |
| ------------------------ | -----: | ---------: |
| Accepts options          |      ✅ |        N/A |
| Forwards options         |      ✅ |        N/A |
| Starts heartbeat timer   |      ❌ |          ✅ |
| Sends ping frames        |      ❌ |          ✅ |
| Queues outbound messages |      ❌ |          ✅ |
| Emits `drain`            |      ❌ |          ✅ |

---

## 18. Path Design for Production

Because the router has exact matching and no wildcard support, production route design should be explicit.

### Good

```js
router.ws('/ws/chat', chatHandler);
router.ws('/ws/feed', feedHandler);
router.ws('/ws/admin', adminAuth, adminHandler);
```

### Risky

```js
router.ws('/ws/:namespace', handler); // literal path, not a parameter
router.ws('/ws/*', handler);          // literal path, not a wildcard
```

### Query-based dynamic selection

```js
router.ws(
  '/ws/room',
  (req, socket, head, next) => {
    const url = new URL(req.url, 'http://localhost');
    req.room = url.searchParams.get('room') || 'lobby';
    next();
  },
  (ws, req) => {
    ws.send(`room=${req.room}`);
  }
);
```

The route key remains `/ws/room`; the query string is application data.

---

## 19. Deployment Checklist

| Area              | Check                                                                               |
| ----------------- | ----------------------------------------------------------------------------------- |
| HTTP server       | Pass the real Node HTTP/HTTPS server-like object, not only an Express app callback. |
| Router lifecycle  | Construct `ExpressSkin` once per server.                                            |
| Upgrade ownership | Avoid competing upgrade listeners that write/destroy sockets.                       |
| Routes            | Register exact paths.                                                               |
| Trailing slashes  | Decide whether `/ws` and `/ws/` are both valid; register both if needed.            |
| Middleware        | Ensure every middleware calls `next()` or `next(err)`.                              |
| Async middleware  | Bridge promises to `next()`.                                                        |
| Auth              | Use middleware before handshake.                                                    |
| Origin policy     | Use `allowedOrigins` when browser clients are expected.                             |
| Compression       | Set `compress: true` only when desired and supported by clients.                    |
| Heartbeat         | Pass `heartbeatIntervalMs` when you need non-default timing.                        |
| Backpressure      | Pass `outgoingHighWaterMark` for high-volume routes.                                |
| Observability     | Log inside matched middleware and connection `close` handlers.                      |
| Hot reload        | Check `server.listenerCount('upgrade')`.                                            |
| Teardown          | Plan externally; router has no `dispose()` method.                                  |

---

## 20. Deployment Anti-Patterns

### 20.1 Multiple routers on the same server without partition control

```js
new ExpressSkin(server).ws('/ws/a', handlerA);
new ExpressSkin(server).ws('/ws/b', handlerB);
```

Each instance can reject paths it does not know.

---

### 20.2 Expecting unmatched upgrades to pass through

```js
router.use((req, socket, head, next) => {
  // This does not run for unmatched routes.
  next();
});
```

Unmatched upgrades are rejected before middleware.

---

### 20.3 Registering route params

```js
router.ws('/ws/:room', handler);
```

This is a literal string route, not a parameter pattern.

---

### 20.4 Relying on returned promises from middleware

```js
router.use(async (req, socket, head, next) => {
  await authorize(req);
});
```

The middleware runner does not await returned promises. It waits for `next()`.

---

### 20.5 Treating `ExpressSkin` as an event-protocol socket layer

```js
router.ws('/ws', (ws) => {
  ws.emit('chat', { text: 'hello' }); // Local EventEmitter behavior, not wire emit.
});
```

Use `ws.send()` for raw WebSocket messages, or use the event/realtime modules for JSON event packets.

---

## 21. Minimal Production Composition Example

```js
import http from 'node:http';
import { ExpressSkin } from './src/ws/skins/router/index.js';

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200);
    res.end('ok');
    return;
  }

  res.writeHead(404);
  res.end('not found');
});

const router = new ExpressSkin(server, {
  allowedOrigins: ['https://app.example.com'],
  compress: true,
  heartbeatIntervalMs: 30_000,
  outgoingHighWaterMark: 4 * 1024 * 1024
});

router.use((req, socket, head, next) => {
  console.log('[matched websocket upgrade]', req.url);
  next();
});

function requireToken(req, socket, head, next) {
  if (req.headers['x-ws-token'] !== process.env.WS_TOKEN) {
    const err = new Error('Unauthorized');
    err.statusCode = 401;
    next(err);
    return;
  }

  next();
}

router.ws('/ws/private', requireToken, (ws, req) => {
  ws.send('private route connected');

  ws.on('message', (message, isBinary) => {
    if (isBinary) {
      ws.send(message);
      return;
    }

    ws.send(`echo: ${message}`);
  });

  ws.on('close', (code, reason) => {
    console.log('[ws closed]', code, reason);
  });
});

server.listen(3000);
```

### Why this composition is source-aligned

| Behavior                            | Source-aligned reason                                            |
| ----------------------------------- | ---------------------------------------------------------------- |
| HTTP and WebSocket share one server | Router listens only to `upgrade`; HTTP handler remains separate. |
| Exact path route                    | `ws('/ws/private', ...)` stores route in `Map`.                  |
| Middleware authorization            | Runs before `handleUpgrade()`.                                   |
| Origin/compression forwarding       | Full `this.options` is passed to handshake.                      |
| Heartbeat/high-water forwarding     | Explicitly passed into `WebSocketConnection`.                    |
| Raw message handling                | Handler receives core `WebSocketConnection`.                     |

---

## 22. Chapter 10 Key Guarantees

✅ Confirmed:

* `ExpressSkin` attaches an HTTP server `upgrade` listener during construction.
* The module does not import Express.
* The router matches exact paths after query stripping.
* Unmatched paths receive `HTTP/1.1 404 Not Found` and the socket is destroyed.
* Middleware runs only for matched routes.
* Middleware runs before `handleUpgrade()`.
* The full router options object is forwarded to `handleUpgrade()`.
* `heartbeatIntervalMs` and `outgoingHighWaterMark` are explicitly passed to `WebSocketConnection`.
* The route handler receives `(ws, req)`.
* The router has no built-in `close()`, `dispose()`, or listener teardown method.
* Multiple instances on one server mean multiple upgrade listeners.

❌ Not implemented in this module:

* Express middleware integration.
* Passive sub-router mode.
* Path parameters.
* Wildcard matching.
* Regex matching.
* Middleware promise awaiting.
* Built-in authentication.
* TLS termination.
* Reverse proxy handling.
* Custom router events.
* Automatic hot-reload cleanup.
* Coordination with other upgrade listeners.

⚠️ Needs verification outside this file:

* Deployment proxy configuration.
* HTTPS/TLS server compatibility details.
* Package-level public entrypoint guarantees.
* Whether higher-level framework code wraps router lifecycle.
* Minimum Node.js version from package metadata.

---

Reply: “Begin Chapter 11” to continue.
