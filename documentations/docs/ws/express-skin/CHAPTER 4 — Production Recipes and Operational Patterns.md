# **RawNode WebSocket — src/ws/skins/router/index.js Documentation**

## **CHAPTER 4 — Production Recipes and Operational Patterns**

## *(Production-Grade, Enterprise-Level Documentation)*

## 1. Chapter Summary

This chapter provides copy/paste-ready recipes for operating `ExpressSkin` in production-style Node HTTP server environments. Every recipe stays within what `src/ws/skins/router/index.js` proves: route registration through `ws(path, ...handlers)`, global middleware through `use(fn)`, exact path matching after query removal, middleware-before-handshake execution, `handleUpgrade()` delegation, and creation of `WebSocketConnection` with selected connection options. 

> Note
> These recipes use `WebSocketConnection` methods and events where route-handler examples need message handling. Those behaviors are implemented by the core connection dependency, not by `ExpressSkin` itself.

---

## 2. Recipe Index

|  # | Recipe                                     | Primary feature                        |
| -: | ------------------------------------------ | -------------------------------------- |
|  1 | Basic route-based WebSocket upgrade server | `new ExpressSkin(server)` + `ws()`     |
|  2 | Origin-locked WebSocket route              | `allowedOrigins` forwarding            |
|  3 | Compression-enabled route                  | `compress` forwarding                  |
|  4 | Global upgrade logging middleware          | `use(fn)`                              |
|  5 | Route-level token authorization            | route middleware                       |
|  6 | Multiple exact WebSocket routes            | `routes` map behavior                  |
|  7 | Query-aware route logic                    | query stripped only for route matching |
|  8 | Heartbeat and outbound high-water tuning   | connection option forwarding           |
|  9 | Safe middleware error responses            | `err.statusCode` + `err.message`       |
| 10 | Raw WebSocket JSON protocol over a route   | handler-level application protocol     |
| 11 | Graceful per-connection shutdown pattern   | handler-owned cleanup                  |
| 12 | Avoiding common router anti-patterns       | exact behavior guardrails              |

---

## 3. Recipe 1 — Basic Route-Based WebSocket Upgrade Server

### Scenario

You want a single WebSocket endpoint on an existing Node HTTP server.

### Code

```js
import http from 'node:http';
import { ExpressSkin } from './src/ws/skins/router/index.js';

const server = http.createServer((req, res) => {
  res.writeHead(200);
  res.end('HTTP server is running');
});

const router = new ExpressSkin(server);

router.ws('/ws', (ws, req) => {
  ws.send('connected');

  ws.on('message', (message, isBinary) => {
    if (isBinary) {
      ws.send(message);
      return;
    }

    ws.send(`echo: ${message}`);
  });
});

server.listen(3000);
```

### Explanation

`new ExpressSkin(server)` immediately registers an `upgrade` listener on the provided server. `router.ws('/ws', handler)` stores a route record in the internal `routes` map. When an upgrade request arrives for `/ws`, middleware runs, `handleUpgrade()` is called, and the route handler receives `(ws, req)` where `ws` is a core `WebSocketConnection`. 

### Gotchas

| Gotcha                                | Why it matters                             |
| ------------------------------------- | ------------------------------------------ |
| `/ws/` does not match `/ws`           | Matching is exact after query removal.     |
| `router.ws()` does not return `this`  | Do not chain `.ws()` after another method. |
| The handler receives a raw connection | It is not an event-skin socket.            |

### Best practices

Use one exact route per WebSocket endpoint. Keep the route handler focused on connection behavior, not route lookup or upgrade validation.

---

## 4. Recipe 2 — Origin-Locked WebSocket Route

### Scenario

You want browser clients to connect only from known origins.

### Code

```js
import http from 'node:http';
import { ExpressSkin } from './src/ws/skins/router/index.js';

const server = http.createServer();

const router = new ExpressSkin(server, {
  allowedOrigins: ['https://app.example.com']
});

router.ws('/ws/private', (ws, req) => {
  ws.send('origin accepted');
});

server.listen(3000);
```

### Explanation

`ExpressSkin` stores `allowedOrigins` in `this.options` and forwards the full options object into `handleUpgrade(req, socket, head, this.options)`. The router itself does not read the `Origin` header; the handshake module owns origin validation. 

### Gotchas

| Gotcha                                         | Why it matters                                                    |
| ---------------------------------------------- | ----------------------------------------------------------------- |
| Origin allowlisting is not authentication      | A valid origin does not prove user identity.                      |
| Missing route still returns router `404` first | Unmatched routes never reach `handleUpgrade()`.                   |
| Origin behavior is delegated                   | Do not debug origin failures inside `ExpressSkin` route matching. |

### Best practices

Use `allowedOrigins` for browser-origin policy and middleware for application authorization.

---

## 5. Recipe 3 — Compression-Enabled Route

### Scenario

You want the handshake layer to negotiate `permessage-deflate` when the client requests it.

### Code

```js
import http from 'node:http';
import { ExpressSkin } from './src/ws/skins/router/index.js';

const server = http.createServer();

const router = new ExpressSkin(server, {
  compress: true
});

router.ws('/ws/feed', (ws, req) => {
  ws.on('message', (message, isBinary) => {
    if (!isBinary) {
      ws.send(JSON.stringify({
        type: 'feed:echo',
        received: message
      }));
    }
  });
});

server.listen(3000);
```

### Explanation

`compress` is stored in `this.options` and forwarded into `handleUpgrade()`. If the handshake dependency negotiates an extension, the returned `extensions` value is passed into `new WebSocketConnection(socket, head, extensions, ...)`. `ExpressSkin` does not compress or decompress messages itself. 

### Gotchas

| Gotcha                                                    | Why it matters                                                                    |
| --------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `compress: true` does not force every message to compress | The router only forwards the option.                                              |
| Compression negotiation belongs to handshake              | Route handlers should not inspect request extension headers through router state. |
| Compression processing belongs to connection              | The router only passes the negotiated extension string.                           |

### Best practices

Enable compression at the router when large text payloads are common. Keep compression disabled for latency-sensitive tiny messages unless testing shows a benefit.

---

## 6. Recipe 4 — Global Upgrade Logging Middleware

### Scenario

You want to log every matched upgrade request before the WebSocket handshake runs.

### Code

```js
import http from 'node:http';
import { ExpressSkin } from './src/ws/skins/router/index.js';

const server = http.createServer();
const router = new ExpressSkin(server);

router.use((req, socket, head, next) => {
  console.log('[ws upgrade]', {
    url: req.url,
    remoteAddress: req.socket?.remoteAddress ?? null
  });

  next();
});

router.ws('/ws/logged', (ws, req) => {
  ws.send('logged route connected');
});

server.listen(3000);
```

### Explanation

`use(fn)` pushes middleware into `this.globalMiddleware`. During upgrade handling, the router builds a stack with global middleware first, followed by route middleware:

```js
const stack = [...this.globalMiddleware, ...route.middleware];
```

That stack runs before `handleUpgrade()`. 

### Gotchas

| Gotcha                                  | Why it matters                                   |
| --------------------------------------- | ------------------------------------------------ |
| Middleware only runs for matched routes | Unmatched routes return `404` before middleware. |
| Middleware must call `next()`           | Otherwise the upgrade flow remains pending.      |
| Returned promises are not awaited       | Callback-style completion is required.           |

### Best practices

Keep global middleware fast. Avoid long blocking work before the handshake because the raw socket is waiting.

---

## 7. Recipe 5 — Route-Level Token Authorization

### Scenario

You want `/ws/private` to require a token while `/ws/public` remains open.

### Code

```js
import http from 'node:http';
import { ExpressSkin } from './src/ws/skins/router/index.js';

const server = http.createServer();
const router = new ExpressSkin(server);

function requireToken(req, socket, head, next) {
  const url = new URL(req.url, 'http://localhost');
  const token = url.searchParams.get('token');

  if (token !== process.env.WS_PRIVATE_TOKEN) {
    const err = new Error('Unauthorized');
    err.statusCode = 401;
    next(err);
    return;
  }

  next();
}

router.ws('/ws/public', (ws, req) => {
  ws.send('public connected');
});

router.ws('/ws/private', requireToken, (ws, req) => {
  ws.send('private connected');
});

server.listen(3000);
```

### Explanation

`ws(path, ...handlers)` treats the last handler as the connection handler and all preceding handlers as route middleware. For `/ws/private`, `requireToken` runs before `handleUpgrade()`. If it calls `next(err)`, the router writes an HTTP failure response and destroys the socket. 

### Gotchas

| Gotcha                                              | Why it matters                                                         |
| --------------------------------------------------- | ---------------------------------------------------------------------- |
| Query tokens can leak                               | URLs may appear in logs or browser history.                            |
| `err.message` becomes status text                   | Avoid sensitive error details.                                         |
| Middleware failure happens before WebSocket upgrade | You cannot send a WebSocket close frame before the handshake succeeds. |

### Best practices

Prefer short, non-sensitive status messages such as `Unauthorized` or `Forbidden`. Use headers or cookies when your deployment model supports them safely.

---

## 8. Recipe 6 — Multiple Exact WebSocket Routes

### Scenario

You want separate raw WebSocket endpoints for different application concerns.

### Code

```js
import http from 'node:http';
import { ExpressSkin } from './src/ws/skins/router/index.js';

const server = http.createServer();
const router = new ExpressSkin(server);

router.ws('/ws/chat', (ws, req) => {
  ws.send('chat route');
});

router.ws('/ws/metrics', (ws, req) => {
  ws.send('metrics route');
});

router.ws('/ws/admin', (ws, req) => {
  ws.send('admin route');
});

server.listen(3000);
```

### Explanation

Routes are stored in `this.routes`, a `Map`. `_matchRoute(url)` strips the query string and performs `this.routes.get(path)`. This gives deterministic exact path lookup. 

### Matching behavior

| Request URL           | Registered route |     Result |
| --------------------- | ---------------- | ---------: |
| `/ws/chat`            | `/ws/chat`       |    ✅ Match |
| `/ws/chat?room=lobby` | `/ws/chat`       |    ✅ Match |
| `/ws/chat/`           | `/ws/chat`       | ❌ No match |
| `/ws/metrics`         | `/ws/metrics`    |    ✅ Match |
| `/ws/Metrics`         | `/ws/metrics`    | ❌ No match |

### Gotchas

| Gotcha                                                      | Why it matters                          |
| ----------------------------------------------------------- | --------------------------------------- |
| No wildcard support                                         | `/ws/*` is treated as a literal string. |
| No path params                                              | `/ws/:room` does not match `/ws/lobby`. |
| Re-registering the same path overwrites the previous record | `Map.set()` replaces by key.            |

### Best practices

Register explicit route keys. Parse dynamic values from the query string or implement your own normalization before registration.

---

## 9. Recipe 7 — Query-Aware Route Logic

### Scenario

You want one route, `/ws/room`, to accept a room name from the query string.

### Code

```js
import http from 'node:http';
import { ExpressSkin } from './src/ws/skins/router/index.js';

const server = http.createServer();
const router = new ExpressSkin(server);

router.ws(
  '/ws/room',
  (req, socket, head, next) => {
    const url = new URL(req.url, 'http://localhost');
    req.rawnodeRoom = url.searchParams.get('room') || 'lobby';
    next();
  },
  (ws, req) => {
    ws.send(`connected to route room: ${req.rawnodeRoom}`);

    ws.on('message', (message, isBinary) => {
      if (!isBinary) {
        ws.send(`[${req.rawnodeRoom}] ${message}`);
      }
    });
  }
);

server.listen(3000);
```

### Explanation

The router strips the query string only for route matching. The original `req.url` remains available to middleware and handlers. This allows `/ws/room?room=lobby` and `/ws/room?room=ops` to match the same route while still exposing query data to userland code. 

### Gotchas

| Gotcha                                 | Why it matters                                     |
| -------------------------------------- | -------------------------------------------------- |
| Mutating `req` is userland behavior    | The router does not define typed request metadata. |
| Query values are strings               | Validate and normalize them yourself.              |
| This is not the event-skin room system | It is only route-handler application state.        |

### Best practices

Use route middleware to parse and validate query data once, then read normalized fields in the handler.

---

## 10. Recipe 8 — Heartbeat and Outbound High-Water Tuning

### Scenario

You want every route-created connection to receive custom heartbeat and outbound buffering options.

### Code

```js
import http from 'node:http';
import { ExpressSkin } from './src/ws/skins/router/index.js';

const server = http.createServer();

const router = new ExpressSkin(server, {
  heartbeatIntervalMs: 20_000,
  outgoingHighWaterMark: 2 * 1024 * 1024
});

router.ws('/ws/tuned', (ws, req) => {
  ws.send('connection created with router-forwarded tuning options');
});

server.listen(3000);
```

### Explanation

`ExpressSkin` explicitly passes only these two options into `WebSocketConnection`:

```js
{
  heartbeatIntervalMs: this.options.heartbeatIntervalMs,
  outgoingHighWaterMark: this.options.outgoingHighWaterMark
}
```

The router does not implement heartbeat timers or outbound queues itself. 

### Gotchas

| Gotcha                                                    | Why it matters                                      |
| --------------------------------------------------------- | --------------------------------------------------- |
| Other options are not passed to connection by this module | They may still be forwarded to handshake.           |
| Defaults are not defined by router                        | Omitted values are passed as `undefined`.           |
| Tuning applies to connections created by this router      | Existing connections are not retroactively changed. |

### Best practices

Set tuning options at router construction time. Avoid mutating `router.options` later unless your application owns and audits that behavior.

---

## 11. Recipe 9 — Safe Middleware Error Responses

### Scenario

You want middleware to reject requests with controlled HTTP failure responses.

### Code

```js
function forbidden(reason = 'Forbidden') {
  const err = new Error(reason);
  err.statusCode = 403;
  return err;
}

router.ws(
  '/ws/admin',
  (req, socket, head, next) => {
    const role = req.headers['x-role'];

    if (role !== 'admin') {
      next(forbidden());
      return;
    }

    next();
  },
  (ws, req) => {
    ws.send('admin connected');
  }
);
```

### Explanation

On middleware error, the router derives the response from:

```js
const code = err.statusCode || 401;
const msg = err.message || 'Unauthorized';
```

Then it writes:

```txt
HTTP/1.1 <code> <msg>
Connection: close
```

and destroys the socket. 

### Gotchas

| Gotcha                                                 | Why it matters                                                |
| ------------------------------------------------------ | ------------------------------------------------------------- |
| `err.message` is written directly into the status line | Do not include untrusted text.                                |
| `err.statusCode` defaults to `401`                     | Missing `statusCode` may not represent your intended failure. |
| The socket is destroyed after the response             | No route handler runs.                                        |

### Best practices

Use a small set of fixed status messages:

```js
const unauthorized = Object.assign(new Error('Unauthorized'), { statusCode: 401 });
const forbidden = Object.assign(new Error('Forbidden'), { statusCode: 403 });
```

Avoid embedding tokens, usernames, stack traces, or raw input in the error message.

---

## 12. Recipe 10 — Raw WebSocket JSON Protocol Over a Route

### Scenario

You want to send and receive JSON over a raw WebSocket route without using the event skin.

### Code

```js
import http from 'node:http';
import { ExpressSkin } from './src/ws/skins/router/index.js';

const server = http.createServer();
const router = new ExpressSkin(server);

router.ws('/ws/json', (ws, req) => {
  ws.send(JSON.stringify({
    type: 'hello',
    data: { ok: true }
  }));

  ws.on('message', (message, isBinary) => {
    if (isBinary) {
      ws.close(1003, 'Binary messages are not accepted on this route');
      return;
    }

    let packet;
    try {
      packet = JSON.parse(message);
    } catch {
      ws.send(JSON.stringify({
        type: 'error',
        data: { code: 'BAD_JSON' }
      }));
      return;
    }

    ws.send(JSON.stringify({
      type: 'echo',
      data: packet
    }));
  });
});

server.listen(3000);
```

### Explanation

`ExpressSkin` does not define a JSON packet protocol. Route handlers receive the core connection, so JSON parsing, schema validation, and application-level message shapes belong to the handler. The router only gets the connection to that handler after route matching, middleware, and successful handshake. 

### Gotchas

| Gotcha                                            | Why it matters                                |
| ------------------------------------------------- | --------------------------------------------- |
| No schema validation is provided by router        | Validate payloads in your handler.            |
| No acknowledgement protocol is provided by router | Use event skin modules for acks.              |
| No reserved event protection exists here          | Raw JSON names are your app’s responsibility. |

### Best practices

Use a small envelope such as `{ type, data }` if staying on raw WebSocket routes. Use `SocketIOSkin` or `RealtimeIO` when you need event envelopes, acknowledgements, rooms, or namespaces.

---

## 13. Recipe 11 — Graceful Per-Connection Shutdown Pattern

### Scenario

You want to track route-local resources and clean them when a WebSocket closes.

### Code

```js
router.ws('/ws/ticker', (ws, req) => {
  const timer = setInterval(() => {
    ws.send(JSON.stringify({
      type: 'tick',
      data: { time: Date.now() }
    }));
  }, 1000);

  ws.on('close', (code, reason) => {
    clearInterval(timer);
    console.log('ticker closed:', code, reason);
  });

  ws.on('message', (message, isBinary) => {
    if (!isBinary && message === 'stop') {
      ws.close(1000, 'client requested stop');
    }
  });
});
```

### Explanation

`ExpressSkin` does not own per-handler timers or application resources. Once it calls `route.handler(ws, req)`, the route handler owns any resources it creates. The core connection emits close events; the router does not emit a separate `connection` or `close` event. 

### Gotchas

| Gotcha                                          | Why it matters                                               |
| ----------------------------------------------- | ------------------------------------------------------------ |
| Router has no disposer for handler resources    | Clean up in connection events.                               |
| Router does not emit `connection`               | Use the route handler as the connection entrypoint.          |
| Synchronous handler throws are caught by router | But post-upgrade errors should use WebSocket close behavior. |

### Best practices

Attach cleanup logic immediately after creating per-connection resources. Keep timers, intervals, subscriptions, and file handles scoped to the route handler and release them on close.

---

## 14. Recipe 12 — Avoiding Common Router Anti-Patterns

### Scenario

You want setup code that matches actual router behavior.

### Anti-pattern: chaining `use()` and `ws()`

```js
router
  .use(logger)
  .ws('/ws', handler);
```

### Correct

```js
router.use(logger);
router.ws('/ws', handler);
```

`use()` does not return `this`.

---

### Anti-pattern: async middleware without `next()`

```js
router.use(async (req, socket, head, next) => {
  await verifyRequest(req);
});
```

### Correct

```js
router.use((req, socket, head, next) => {
  verifyRequest(req)
    .then(() => next())
    .catch(next);
});
```

`_runMiddleware()` does not await returned promises. It only advances when `next()` is called. 

---

### Anti-pattern: path parameters

```js
router.ws('/ws/:room', handler);
```

### Correct

```js
router.ws('/ws/room', (ws, req) => {
  const url = new URL(req.url, 'http://localhost');
  const room = url.searchParams.get('room') || 'lobby';

  ws.send(`room=${room}`);
});
```

The router performs exact `Map.get(path)` lookup after `url.split('?')[0]`.

---

### Anti-pattern: assuming event-socket semantics

```js
router.ws('/ws', (ws) => {
  ws.emit('chat', { text: 'hello' });
});
```

### Correct for raw WebSocket

```js
router.ws('/ws', (ws) => {
  ws.send(JSON.stringify(['chat', { text: 'hello' }]));
});
```

The route handler receives `WebSocketConnection`, not `EventSocket`.

---

## 15. Recipe-Level Troubleshooting Notes

| Symptom                                         | Likely cause                                             | How to confirm                                           | Fix                                                                   |
| ----------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------- | --------------------------------------------------------------------- |
| Upgrade receives `404 Not Found`                | No exact route match                                     | Compare `req.url.split('?')[0]` with registered route    | Register the exact path, including trailing slash if needed.          |
| Request hangs before handshake                  | Middleware did not call `next()`                         | Add logging before and after middleware completion       | Always call `next()` or `next(err)`.                                  |
| Middleware rejection returns `401 Unauthorized` | Error had no `statusCode` or message fallback was used   | Inspect error object passed to `next(err)`               | Set `err.statusCode` and safe `err.message`.                          |
| `/ws/room?id=1` works but `/ws/room/` fails     | Exact path matching                                      | Log `req.url` and route keys                             | Normalize clients or register both paths.                             |
| Compression does not appear active              | Handshake did not negotiate extension                    | Check client request headers and server response headers | Use `compress: true` and a client that requests `permessage-deflate`. |
| Route handler not called                        | Route mismatch, middleware failure, or handshake failure | Log route match and middleware completion                | Fix route key, middleware, or handshake options.                      |
| `router.use(...).ws is not a function`          | `use()` returns `undefined`                              | Check return value of `use()`                            | Do not chain router methods.                                          |
| WebSocket event acknowledgements are missing    | Raw router skin does not implement ack protocol          | Handler receives `WebSocketConnection`                   | Use event skin/realtime engine for acks.                              |

---

## 16. Chapter 4 Key Guarantees

✅ Confirmed:

* `ExpressSkin` supports route-based WebSocket upgrade handling.
* Routes are registered with `ws(path, ...handlers)`.
* Global middleware is registered with `use(fn)`.
* Middleware runs only after a route match.
* Middleware order is global first, route-level second.
* Middleware is callback-style.
* `allowedOrigins` and `compress` are forwarded to `handleUpgrade()`.
* `heartbeatIntervalMs` and `outgoingHighWaterMark` are passed into `WebSocketConnection`.
* Query strings are ignored for route matching but remain available on `req.url`.
* Unmatched routes receive `HTTP/1.1 404 Not Found`.
* Middleware errors use `err.statusCode || 401` and `err.message || 'Unauthorized'`.

❌ Not implemented in this module:

* Path params.
* Wildcards.
* Regex routes.
* Promise-aware middleware.
* Built-in authentication.
* JSON event envelopes.
* Acknowledgements.
* Rooms.
* Namespaces.
* Redis relay.
* WebRTC signaling.
* STUN behavior.
* Built-in graceful server shutdown or listener removal.

---

Reply: “Begin Chapter 5” to continue.
