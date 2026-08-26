# **RawNode WebSocket — src/ws/skins/router/index.js Documentation**

## **CHAPTER 2 — API Reference, Options, Middleware, and Failure Semantics**

## *(Production-Grade, Enterprise-Level Documentation)*

## 1. Chapter Summary

This chapter documents the complete API surface of `src/ws/skins/router/index.js`. The module exports one class, `ExpressSkin`, which extends Node’s `EventEmitter`, registers a WebSocket `upgrade` listener on a provided HTTP server, stores route handlers in a `Map`, runs callback-style middleware, delegates the RFC 6455 handshake to `handleUpgrade()`, and constructs a core `WebSocketConnection` for matched routes. 

---

## 2. Module Export Table

| Export        | Type                         | Purpose                                                   | Stable?                          |
| ------------- | ---------------------------- | --------------------------------------------------------- | -------------------------------- |
| `ExpressSkin` | `class extends EventEmitter` | Route-based WebSocket upgrade skin for Node HTTP servers. | ✅ Public export from this module |

```js
import { ExpressSkin } from './src/ws/skins/router/index.js';
```

The source file exports only `ExpressSkin`. It does not export helper functions, option constants, route records, or middleware utilities. 

---

## 3. Runtime Dependencies

`ExpressSkin` imports three dependencies:

| Dependency            | Source                     | Used for                                         | Owned by this module?              |
| --------------------- | -------------------------- | ------------------------------------------------ | ---------------------------------- |
| `EventEmitter`        | `node:events`              | Base class inheritance                           | ❌ Node built-in                    |
| `handleUpgrade`       | `../../core/handshake.js`  | HTTP Upgrade validation and 101 response writing | ❌ External RawNode core dependency |
| `WebSocketConnection` | `../../core/connection.js` | Post-upgrade connection lifecycle                | ❌ External RawNode core dependency |

```js
import { EventEmitter } from 'node:events';
import { handleUpgrade } from '../../core/handshake.js';
import { WebSocketConnection } from '../../core/connection.js';
```

> Note
> The router skin does not implement WebSocket protocol validation itself. It forwards the request, socket, head buffer, and router options into `handleUpgrade()` after middleware passes.

---

## 4. Class: `ExpressSkin`

### Signature

```js
new ExpressSkin(httpServer, options = {})
```

### Purpose

Creates a route-based WebSocket upgrade router bound to a Node HTTP server-like object.

### Constructor behavior

The constructor immediately:

1. Calls `super()`.
2. Stores the provided `httpServer` as `this.server`.
3. Builds `this.options`.
4. Creates `this.routes` as a `Map`.
5. Creates `this.globalMiddleware` as an empty array.
6. Registers an `upgrade` listener on `this.server`.

```js
this.server.on('upgrade', (req, socket, head) =>
  this._handleUpgrade(req, socket, head)
);
```

This means creating an `ExpressSkin` instance has an immediate side effect: it mutates the supplied HTTP server by adding an `upgrade` event listener. 

---

## 5. Constructor Parameters

| Parameter    | Type                         | Required? | Meaning                                        | Notes                                                         |
| ------------ | ---------------------------- | --------: | ---------------------------------------------- | ------------------------------------------------------------- |
| `httpServer` | Object with `.on(event, fn)` |     ✅ Yes | Server that emits Node-style `upgrade` events. | The code does not validate the object before calling `.on()`. |
| `options`    | `object`                     |      ❌ No | Router, handshake, and connection options.     | Defaults to `{}`.                                             |

### `httpServer`

The module expects the provided server to support:

```js
server.on('upgrade', (req, socket, head) => {});
```

This matches Node HTTP server upgrade handling. The module does not import `node:http` and does not create the server itself.

### `options`

The constructor builds `this.options` as:

```js
this.options = {
  allowedOrigins: options.allowedOrigins || null,
  compress: options.compress || false,
  ...options
};
```

The spread comes last, so explicit values in `options` override the computed fallback fields.

---

## 6. Options Reference

| Option                  | Type                                        |           Default | Meaning                                                                       | Notes                                                                     |
| ----------------------- | ------------------------------------------- | ----------------: | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `allowedOrigins`        | `Array<string>` or other truthy/falsy value |            `null` | Forwarded to `handleUpgrade()` for origin allowlist behavior.                 | Router does not inspect origin itself.                                    |
| `compress`              | `boolean` or truthy/falsy value             |           `false` | Forwarded to `handleUpgrade()` for optional `permessage-deflate` negotiation. | Router does not compress frames itself.                                   |
| `heartbeatIntervalMs`   | `number`                                    | Not set by router | Passed into `WebSocketConnection` options.                                    | Actual default belongs to `WebSocketConnection`.                          |
| `outgoingHighWaterMark` | `number`                                    | Not set by router | Passed into `WebSocketConnection` options.                                    | Actual default belongs to `WebSocketConnection`.                          |
| Any additional option   | `any`                                       | Not set by router | Preserved in `this.options`.                                                  | Forwarded to `handleUpgrade()` because the full options object is passed. |

> Note
> `allowedOrigins: options.allowedOrigins || null` means falsy values such as `undefined`, `false`, `''`, or `0` become `null` before the final spread. Because `...options` comes last, explicitly provided falsy values may still override the fallback if present in `options`.

---

## 7. Public Member Table

| Member                                     | Kind                  | Purpose                                     | Returns                     | Notes                                        |
| ------------------------------------------ | --------------------- | ------------------------------------------- | --------------------------- | -------------------------------------------- |
| `constructor(httpServer, options = {})`    | Constructor           | Attaches router to HTTP server upgrades.    | `ExpressSkin` instance      | Registers listener immediately.              |
| `use(fn)`                                  | Method                | Adds global middleware.                     | `undefined`                 | Does **not** return `this`.                  |
| `ws(path, ...handlers)`                    | Method                | Registers a WebSocket route.                | `undefined`                 | Last handler becomes route handler.          |
| `_handleUpgrade(req, socket, head)`        | Internal async method | Handles matched/unmatched upgrade requests. | `Promise<void>`             | Internal but important for behavior.         |
| `_matchRoute(url)`                         | Internal method       | Finds route by path before query string.    | Route record or `undefined` | Exact `Map.get()` lookup.                    |
| `_runMiddleware(stack, req, socket, head)` | Internal method       | Runs callback-style middleware chain.       | `Promise<void>`             | Does not await returned middleware promises. |

> Warning
> `use()` and `ws()` do not return `this` in the source code. Do not chain them unless the implementation changes.

---

## 8. Public API: `use(fn)`

### Signature

```js
use(fn)
```

### Purpose

Registers a global middleware function that runs before every matched route’s route-level middleware.

### Parameter

| Parameter | Type       | Required? | Meaning                                              |
| --------- | ---------- | --------: | ---------------------------------------------------- |
| `fn`      | `function` |     ✅ Yes | Middleware function invoked during upgrade handling. |

### Middleware shape

```js
(req, socket, head, next) => void
```

### Behavior

`use(fn)` appends the function directly to `this.globalMiddleware`:

```js
this.globalMiddleware.push(fn);
```

It performs no validation, wrapping, deduplication, priority sorting, or async normalization. 

### Return value

```js
undefined
```

The method does not return `this`.

### Side effects

| Side effect                              | Description                                                                                           |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Mutates `this.globalMiddleware`          | Appends the provided middleware to the end of the global middleware array.                            |
| Affects future upgrades                  | The middleware runs for upgrades after it is registered.                                              |
| Does not affect already-running upgrades | The stack is copied during `_handleUpgrade()` with `[...this.globalMiddleware, ...route.middleware]`. |

### Example

```js
router.use((req, socket, head, next) => {
  console.log('Incoming WebSocket upgrade:', req.url);
  next();
});
```

### Gotchas

> Warning
> Middleware must call `next()` or `next(err)`. A middleware that neither calls `next()` nor throws will leave the upgrade flow waiting indefinitely.

---

## 9. Public API: `ws(path, ...handlers)`

### Signature

```js
ws(path, ...handlers)
```

### Purpose

Registers a WebSocket route by path.

### Parameters

| Parameter     | Type             | Required? | Meaning                                                                                                     |
| ------------- | ---------------- | --------: | ----------------------------------------------------------------------------------------------------------- |
| `path`        | Usually `string` |     ✅ Yes | Exact path key stored in `this.routes`.                                                                     |
| `...handlers` | `function[]`     |     ✅ Yes | One or more functions. The last function is the connection handler; earlier functions are route middleware. |

### Handler splitting behavior

The code uses:

```js
const connectionHandler = handlers.pop();
const middleware = handlers;
```

That means:

| Call                                | Route middleware | Connection handler |
| ----------------------------------- | ---------------- | ------------------ |
| `ws('/chat', handler)`              | `[]`             | `handler`          |
| `ws('/chat', auth, handler)`        | `[auth]`         | `handler`          |
| `ws('/chat', auth, audit, handler)` | `[auth, audit]`  | `handler`          |

### Stored route record

```js
this.routes.set(path, {
  middleware,
  handler: connectionHandler
});
```

### Return value

```js
undefined
```

The method does not return `this`.

### Side effects

| Side effect                        | Description                                                                                 |
| ---------------------------------- | ------------------------------------------------------------------------------------------- |
| Mutates `this.routes`              | Adds or replaces a route record at the exact `path` key.                                    |
| Replaces duplicate paths           | Because `Map.set()` is used, registering the same path again overwrites the previous route. |
| Stores handler references directly | Middleware and handler functions are not wrapped or cloned.                                 |

### Example: basic route

```js
router.ws('/ws/chat', (ws, req) => {
  ws.on('message', (message, isBinary) => {
    if (!isBinary) ws.send(`echo: ${message}`);
  });
});
```

### Example: route middleware

```js
function requireToken(req, socket, head, next) {
  const token = new URL(req.url, 'http://localhost').searchParams.get('token');

  if (token !== process.env.WS_TOKEN) {
    const err = new Error('Unauthorized');
    err.statusCode = 401;
    next(err);
    return;
  }

  next();
}

router.ws('/ws/private', requireToken, (ws, req) => {
  ws.send('connected to private route');
});
```

### Gotchas

> Warning
> The code does not check whether `handlers` is empty. If `router.ws('/x')` is called, `connectionHandler` becomes `undefined`, and the route will fail later when `_handleUpgrade()` tries to call `route.handler(ws, req)`.

---

## 10. Route Handler API

### Shape

```js
(ws, req) => void
```

### Parameters

| Parameter | Type                      | Meaning                                                                 |
| --------- | ------------------------- | ----------------------------------------------------------------------- |
| `ws`      | `WebSocketConnection`     | Core RawNode WebSocket connection created after a successful handshake. |
| `req`     | Node HTTP upgrade request | Original request object passed by the HTTP server.                      |

### Invocation point

The route handler is called only after:

1. A route matches.
2. Global middleware passes.
3. Route middleware passes.
4. `handleUpgrade()` returns a non-`null` extension string.
5. `WebSocketConnection` is constructed.

```js
route.handler(ws, req);
```

### What the route handler receives

The router constructs the connection as:

```js
const ws = new WebSocketConnection(socket, head, extensions, {
  heartbeatIntervalMs: this.options.heartbeatIntervalMs,
  outgoingHighWaterMark: this.options.outgoingHighWaterMark
});
```

So the handler receives a core connection, not an event-protocol socket.

### Correct handler pattern

```js
router.ws('/ws/raw', (ws, req) => {
  ws.on('message', (payload, isBinary) => {
    if (isBinary) {
      ws.send(Buffer.from(payload));
      return;
    }

    ws.send(`server received: ${payload}`);
  });

  ws.on('close', (code, reason) => {
    console.log('closed', code, reason);
  });
});
```

### Incorrect event-skin assumption

```js
router.ws('/ws/raw', (ws) => {
  // Not the JSON EventSocket protocol.
  // This uses EventEmitter semantics, not event-packet sending.
  ws.emit('chat', { text: 'hello' });
});
```

Use the event skin or realtime engine for Socket.IO-style event packets.

---

## 11. Middleware API

### Shape

```js
(req, socket, head, next) => void
```

### Parameters

| Parameter | Type                      | Meaning                                                   |
| --------- | ------------------------- | --------------------------------------------------------- |
| `req`     | Node HTTP upgrade request | Original upgrade request.                                 |
| `socket`  | Node socket               | Raw TCP socket before WebSocket ownership is transferred. |
| `head`    | `Buffer`                  | Leftover upgrade bytes from Node’s `upgrade` event.       |
| `next`    | `function`                | Callback used to continue or fail the middleware chain.   |

### Continue

```js
next();
```

### Fail

```js
next(error);
```

### Throw

```js
throw error;
```

Thrown synchronous errors are caught inside `_runMiddleware()` and reject the middleware promise.

### Middleware order

The stack is built as:

```js
const stack = [...this.globalMiddleware, ...route.middleware];
```

Execution order:

```txt
global middleware 1
global middleware 2
...
route middleware 1
route middleware 2
...
handleUpgrade()
WebSocketConnection()
route.handler(ws, req)
```

### Example: global logger plus route auth

```js
router.use((req, socket, head, next) => {
  console.log('upgrade requested:', req.url);
  next();
});

router.ws(
  '/ws/admin',
  (req, socket, head, next) => {
    const allowed = req.headers['x-admin-token'] === process.env.ADMIN_TOKEN;

    if (!allowed) {
      const err = new Error('Forbidden');
      err.statusCode = 403;
      next(err);
      return;
    }

    next();
  },
  (ws, req) => {
    ws.send('admin connected');
  }
);
```

---

## 12. Middleware Execution Semantics

### Internal signature

```js
_runMiddleware(stack, req, socket, head)
```

### Return value

```js
Promise<void>
```

### Algorithm

The internal middleware runner:

1. Creates `index = 0`.
2. Defines `next(err)`.
3. Rejects if `err` is passed.
4. Resolves if all middleware functions have run.
5. Calls the next middleware as `middleware(req, socket, head, next)`.
6. Catches synchronous exceptions and rejects.

```js
const next = (err) => {
  if (err) return reject(err);
  if (index >= stack.length) return resolve();

  const middleware = stack[index++];
  try {
    middleware(req, socket, head, next);
  } catch (e) {
    reject(e);
  }
};
```

### Promise-returning middleware limitation

The runner does not inspect or await a returned Promise.

This does **not** work reliably:

```js
router.use(async (req, socket, head, next) => {
  await checkAuth(req);
  // If next() is not called, the router waits forever.
});
```

Use this instead:

```js
router.use((req, socket, head, next) => {
  checkAuth(req)
    .then(() => next())
    .catch(next);
});
```

---

## 13. Route Matching API

### Internal signature

```js
_matchRoute(url)
```

### Behavior

The router strips the query string by splitting on `?`:

```js
const path = url.split('?')[0];
return this.routes.get(path);
```

### Matching table

| Registered route | Incoming `req.url` | Matches? | Reason                      |
| ---------------- | ------------------ | -------: | --------------------------- |
| `/ws`            | `/ws`              |    ✅ Yes | Exact path.                 |
| `/ws`            | `/ws?token=abc`    |    ✅ Yes | Query string removed.       |
| `/ws`            | `/ws/`             |     ❌ No | Different path string.      |
| `/ws`            | `/WS`              |     ❌ No | Case-sensitive `Map.get()`. |
| `/ws/chat`       | `/ws/chat?room=a`  |    ✅ Yes | Query removed.              |
| `/ws/chat`       | `/ws/chat/`        |     ❌ No | Trailing slash differs.     |

### What is not implemented

| Feature                       |            Status |
| ----------------------------- | ----------------: |
| Path params like `/users/:id` | ❌ Not implemented |
| Wildcards like `/ws/*`        | ❌ Not implemented |
| Regex routes                  | ❌ Not implemented |
| Path normalization            | ❌ Not implemented |
| Case-insensitive matching     | ❌ Not implemented |
| URL decoding by router        | ❌ Not implemented |

---

## 14. Upgrade Handling API

### Internal signature

```js
async _handleUpgrade(req, socket, head)
```

### Purpose

Coordinates route lookup, middleware execution, handshake delegation, connection construction, and route handler invocation.

### High-level flow

```txt
_handleUpgrade(req, socket, head)
  │
  ├─ _matchRoute(req.url)
  │    └─ no route → write 404, destroy socket
  │
  ├─ build middleware stack
  │    └─ global first, then route-level
  │
  ├─ await _runMiddleware(...)
  │    └─ error → write failure status, destroy socket
  │
  ├─ handleUpgrade(req, socket, head, this.options)
  │    └─ null → stop; handshake layer handled failure
  │
  ├─ new WebSocketConnection(socket, head, extensions, connectionOptions)
  │
  └─ route.handler(ws, req)
```

### Return value

Because `_handleUpgrade()` is `async`, it returns:

```js
Promise<void>
```

The registered `upgrade` listener does not await or capture that promise:

```js
this.server.on('upgrade', (req, socket, head) =>
  this._handleUpgrade(req, socket, head)
);
```

> Warning
> If future code introduces asynchronous work after the current `try/catch` pattern, unhandled rejection behavior should be reviewed because the server listener does not explicitly `catch()` the returned promise.

---

## 15. Failure Response Semantics

### 15.1 Unmatched route

When `_matchRoute()` returns no route, the router writes this exact response:

```txt
HTTP/1.1 404 Not Found
Connection: close
```

Actual write string:

```js
socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
socket.destroy();
```

The handshake layer is not called for unmatched routes.

---

### 15.2 Middleware error or synchronous throw

When middleware calls `next(err)` or throws synchronously, `_handleUpgrade()` catches the error.

The response is written only if:

```js
socket.writable
```

The status code and status message are derived as:

```js
const code = err.statusCode || 401;
const msg = err.message || 'Unauthorized';
```

Response format:

```txt
HTTP/1.1 <code> <msg>
Connection: close
```

Actual write template:

```js
socket.write(`HTTP/1.1 ${code} ${msg}\r\nConnection: close\r\n\r\n`);
socket.destroy();
```

### Default middleware failure

If the error has no `statusCode` and no `message`, the intended fallback is:

```txt
HTTP/1.1 401 Unauthorized
Connection: close
```

### Example: custom middleware failure

```js
router.ws('/ws/private', (req, socket, head, next) => {
  const err = new Error('Forbidden');
  err.statusCode = 403;
  next(err);
}, (ws, req) => {
  ws.send('private');
});
```

Produces:

```txt
HTTP/1.1 403 Forbidden
Connection: close
```

> Warning
> `err.message` is inserted directly into the HTTP status line. Avoid untrusted error messages, newline characters, tokens, stack traces, or user-provided strings in middleware errors.

---

### 15.3 Handshake failure

After middleware passes, this module calls:

```js
const extensions = handleUpgrade(req, socket, head, this.options);
if (extensions === null) return;
```

If `handleUpgrade()` returns `null`, `_handleUpgrade()` returns without constructing `WebSocketConnection` and without calling the route handler.

Handshake failure responses are owned by `handleUpgrade()`, not by this router.

---

### 15.4 Handler throw after handshake

The `try/catch` in `_handleUpgrade()` includes route handler invocation:

```js
route.handler(ws, req);
```

So a synchronous route handler throw is caught by the same catch block.

However, by that point, the WebSocket handshake may already have succeeded and a `WebSocketConnection` may already exist. The router catch block still checks `socket.writable` and may attempt to write an HTTP-style failure response.

> Warning
> Production route handlers should handle post-upgrade errors by using the `WebSocketConnection` lifecycle, such as `ws.close(code, reason)`, instead of relying on the router’s HTTP failure catch path.

---

## 16. Handshake Integration

### Delegated call

```js
const extensions = handleUpgrade(req, socket, head, this.options);
```

### Forwarded values

| Value          | Source             | Destination       |
| -------------- | ------------------ | ----------------- |
| `req`          | HTTP upgrade event | `handleUpgrade()` |
| `socket`       | HTTP upgrade event | `handleUpgrade()` |
| `head`         | HTTP upgrade event | `handleUpgrade()` |
| `this.options` | Router constructor | `handleUpgrade()` |

### Router responsibilities before handshake

| Responsibility                    | Implemented by router? |
| --------------------------------- | ---------------------: |
| Route matching                    |                  ✅ Yes |
| Middleware execution              |                  ✅ Yes |
| Origin checking                   | ❌ No, option forwarded |
| WebSocket version checking        |        ❌ No, delegated |
| `Sec-WebSocket-Accept` generation |        ❌ No, delegated |
| `permessage-deflate` negotiation  |        ❌ No, delegated |
| HTTP 101 response writing         |        ❌ No, delegated |

### Return value interpretation

| `handleUpgrade()` return               | Router action                                                 |
| -------------------------------------- | ------------------------------------------------------------- |
| `null`                                 | Stop. No connection is created.                               |
| `''`                                   | Create connection with no negotiated extension string.        |
| `'permessage-deflate'` or other string | Create connection and pass string into `WebSocketConnection`. |

---

## 17. Connection Integration

### Constructed object

```js
new WebSocketConnection(socket, head, extensions, {
  heartbeatIntervalMs: this.options.heartbeatIntervalMs,
  outgoingHighWaterMark: this.options.outgoingHighWaterMark
});
```

### Explicitly forwarded connection options

| Router option           | Connection option       | Meaning                                                   |
| ----------------------- | ----------------------- | --------------------------------------------------------- |
| `heartbeatIntervalMs`   | `heartbeatIntervalMs`   | Heartbeat interval passed to core connection.             |
| `outgoingHighWaterMark` | `outgoingHighWaterMark` | Outbound queue high-water mark passed to core connection. |

### Not explicitly forwarded to `WebSocketConnection`

| Option                  | Reason                                                                                                  |
| ----------------------- | ------------------------------------------------------------------------------------------------------- |
| `allowedOrigins`        | Used by handshake, not connection construction.                                                         |
| `compress`              | Used by handshake to negotiate extensions. The resulting `extensions` string is passed to connection.   |
| Other arbitrary options | Preserved and forwarded to handshake, but not included in the connection options object by this module. |

---

## 18. Events

`ExpressSkin` extends `EventEmitter`, but this file does not call `this.emit()` anywhere.

| Event        | Payload | When it fires                | Notes                                                      |
| ------------ | ------- | ---------------------------- | ---------------------------------------------------------- |
| `connection` | N/A     | ❌ Not emitted by this module | Route handlers are called directly instead.                |
| `error`      | N/A     | ❌ Not emitted by this module | Middleware errors produce HTTP failure responses.          |
| `upgrade`    | N/A     | ❌ Not emitted by this module | The HTTP server emits `upgrade`; the router listens to it. |

> Note
> Because `ExpressSkin` extends `EventEmitter`, inherited methods such as `.on()`, `.once()`, and `.emit()` exist, but this module does not define or emit a documented custom event stream.

---

## 19. State Reference

### Instance state

| Property           | Type                   | Created in  | Purpose                             | Stable public API?                                                        |
| ------------------ | ---------------------- | ----------- | ----------------------------------- | ------------------------------------------------------------------------- |
| `server`           | Provided server object | Constructor | Holds the HTTP server reference.    | ⚠️ Publicly reachable, but not documented as stable API by code comments. |
| `options`          | Object                 | Constructor | Stores merged options.              | ⚠️ Publicly reachable, but mutation behavior is not guarded.              |
| `routes`           | `Map`                  | Constructor | Maps path keys to route records.    | ⚠️ Important internal state.                                              |
| `globalMiddleware` | `Array`                | Constructor | Stores global middleware functions. | ⚠️ Important internal state.                                              |

### Route record shape

```js
{
  middleware,
  handler: connectionHandler
}
```

| Field        | Type         | Meaning                                         |
| ------------ | ------------ | ----------------------------------------------- |
| `middleware` | `function[]` | Route-specific middleware functions.            |
| `handler`    | `function`   | Final connection handler called as `(ws, req)`. |

---

## 20. Public API Examples

### 20.1 Create a router

```js
import http from 'node:http';
import { ExpressSkin } from './src/ws/skins/router/index.js';

const server = http.createServer();

const router = new ExpressSkin(server, {
  allowedOrigins: ['https://app.example.com'],
  compress: true
});

server.listen(3000);
```

### 20.2 Register a simple route

```js
router.ws('/ws', (ws, req) => {
  ws.send('connected');

  ws.on('message', (message, isBinary) => {
    if (!isBinary) ws.send(`echo: ${message}`);
  });
});
```

### 20.3 Register global middleware

```js
router.use((req, socket, head, next) => {
  console.log('upgrade:', req.url);
  next();
});
```

### 20.4 Register route middleware

```js
function requireHeader(name, value) {
  return (req, socket, head, next) => {
    if (req.headers[name] !== value) {
      const err = new Error('Forbidden');
      err.statusCode = 403;
      next(err);
      return;
    }

    next();
  };
}

router.ws(
  '/ws/admin',
  requireHeader('x-role', 'admin'),
  (ws, req) => {
    ws.send('admin route connected');
  }
);
```

### 20.5 Parse query values inside middleware

```js
router.ws(
  '/ws/room',
  (req, socket, head, next) => {
    const url = new URL(req.url, 'http://localhost');
    req.roomName = url.searchParams.get('room') || 'lobby';
    next();
  },
  (ws, req) => {
    ws.send(`joined route room: ${req.roomName}`);
  }
);
```

The router itself strips the query string only for route matching. Middleware and handlers can still inspect `req.url`.

---

## 21. Non-Chainable Method Behavior

This is important for application setup code.

### Not chainable

```js
router
  .use(logger)
  .ws('/ws', handler); // ❌ use() returns undefined
```

### Correct

```js
router.use(logger);
router.ws('/ws', handler);
```

The same applies to `ws()`:

```js
router.ws('/a', handlerA);
router.ws('/b', handlerB);
```

---

## 22. API Boundaries

### Public API

| API                       | Status   |
| ------------------------- | -------- |
| `ExpressSkin` constructor | ✅ Public |
| `use(fn)`                 | ✅ Public |
| `ws(path, ...handlers)`   | ✅ Public |

### Important internal machinery

| API                                        | Status                                |
| ------------------------------------------ | ------------------------------------- |
| `_handleUpgrade(req, socket, head)`        | ⚠️ Internal                           |
| `_matchRoute(url)`                         | ⚠️ Internal                           |
| `_runMiddleware(stack, req, socket, head)` | ⚠️ Internal                           |
| `routes` map                               | ⚠️ Internal state, publicly reachable |
| `globalMiddleware` array                   | ⚠️ Internal state, publicly reachable |

### Not part of this module

| API or behavior                       | Status                              |
| ------------------------------------- | ----------------------------------- |
| `WebSocketConnection.send()` details  | ❌ Defined in core connection module |
| `WebSocketConnection.close()` details | ❌ Defined in core connection module |
| Handshake validation details          | ❌ Defined in core handshake module  |
| JSON event packets                    | ❌ Defined in event skin modules     |
| Rooms/namespaces                      | ❌ Defined in event/realtime modules |
| Redis relay                           | ❌ Defined in Redis adapter          |
| WebRTC signaling                      | ❌ Defined in signaling module       |

---

## 23. Code/Comment Notes

The module contains comments indicating that router options are passed into handshake and that performance knobs are passed into the connection constructor. The executable code confirms both behaviors:

```js
const extensions = handleUpgrade(req, socket, head, this.options);
```

```js
const ws = new WebSocketConnection(socket, head, extensions, {
  heartbeatIntervalMs: this.options.heartbeatIntervalMs,
  outgoingHighWaterMark: this.options.outgoingHighWaterMark
});
```

No code/comment mismatch is visible in this file.

---

## 24. Chapter 2 Key Guarantees

✅ Confirmed:

* `ExpressSkin` is the only export from this module.
* `ExpressSkin` extends `EventEmitter`.
* The constructor requires a server-like object and immediately registers an `upgrade` listener.
* `use(fn)` pushes global middleware and returns `undefined`.
* `ws(path, ...handlers)` stores all but the last handler as route middleware and the last handler as the connection handler.
* Route matching uses `req.url.split('?')[0]`.
* Unmatched routes receive `HTTP/1.1 404 Not Found`.
* Middleware runs before `handleUpgrade()`.
* Middleware error responses default to status code `401` and message `'Unauthorized'`.
* `handleUpgrade()` receives the full `this.options` object.
* `WebSocketConnection` receives only `heartbeatIntervalMs` and `outgoingHighWaterMark` as explicit options from this router module.
* The route handler is called as `(ws, req)`.

⚠️ Needs verification outside this file:

* Whether application code should treat `routes`, `options`, or `globalMiddleware` as stable mutable properties.
* Whether package-level documentation promises chainability for `use()` or `ws()`. The source code does not.
* Whether a future server wrapper removes the registered `upgrade` listener. This module does not.

---

Reply: “Begin Chapter 3” to continue.
