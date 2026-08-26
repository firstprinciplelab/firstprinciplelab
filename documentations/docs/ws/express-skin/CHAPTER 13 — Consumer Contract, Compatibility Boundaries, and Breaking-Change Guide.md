# **RawNode WebSocket — src/ws/skins/router/index.js Documentation**

## **CHAPTER 13 — Consumer Contract, Compatibility Boundaries, and Breaking-Change Guide**

## *(Production-Grade, Enterprise-Level Documentation)*

## 1. Chapter Summary

This chapter defines the consumer-facing contract of `src/ws/skins/router/index.js`: what application developers may rely on, what should be treated as internal machinery, what adjacent modules own, and which source changes would be breaking for applications using this router skin. `ExpressSkin` is a raw WebSocket route layer for Node-style HTTP upgrade servers. Its stable native surface is intentionally small: construction, global middleware registration through `use(fn)`, and exact WebSocket route registration through `ws(path, ...handlers)`.

---

## 2. Consumer Contract Overview

The native router contract is:

```js
const router = new ExpressSkin(httpServer, options);

router.use(middleware);

router.ws('/ws/path', routeMiddleware, connectionHandler);
```

The router guarantees only what the source implements:

```txt
HTTP server upgrade
  │
  ▼
exact path match
  │
  ├─ no route → HTTP 404 + socket.destroy()
  ▼
global middleware
  │
  ▼
route middleware
  │
  ▼
handleUpgrade()
  │
  ▼
new WebSocketConnection()
  │
  ▼
route.handler(ws, req)
```

Everything beyond that—authentication, validation wrappers, route params, wildcard matching, async middleware ergonomics, lifecycle disposal, JSON event protocols, rooms, namespaces, Redis relay, and WebRTC signaling—is outside the native router contract.

---

## 3. Stable Native API Contract

| API                                         | Contract                                                                                                                 | Returns                | Stability           |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------- | ------------------- |
| `new ExpressSkin(httpServer, options = {})` | Creates a router and immediately attaches an HTTP `upgrade` listener to `httpServer`.                                    | `ExpressSkin` instance | ✅ Public native API |
| `router.use(fn)`                            | Appends `fn` to the global middleware list.                                                                              | `undefined`            | ✅ Public native API |
| `router.ws(path, ...handlers)`              | Registers an exact WebSocket route. The last handler is the connection handler; preceding handlers are route middleware. | `undefined`            | ✅ Public native API |

### Native import

```js
import { ExpressSkin } from './src/ws/skins/router/index.js';
```

### Required server shape

The constructor expects the supplied server to support:

```js
server.on('upgrade', (req, socket, head) => {});
```

The source does not validate the server before calling `.on()`.

---

## 4. Constructor Contract

### Signature

```js
new ExpressSkin(httpServer, options = {})
```

### Confirmed state initialization

```js
this.server = httpServer;

this.options = {
  allowedOrigins: options.allowedOrigins || null,
  compress: options.compress || false,
  ...options
};

this.routes = new Map();
this.globalMiddleware = [];
```

### Confirmed side effect

```js
this.server.on('upgrade', (req, socket, head) =>
  this._handleUpgrade(req, socket, head)
);
```

### Consumer-facing guarantees

| Guarantee                                 | Meaning                                                |
| ----------------------------------------- | ------------------------------------------------------ |
| The server is mutated during construction | A new `upgrade` listener is attached immediately.      |
| Routes start empty                        | No default WebSocket routes are registered.            |
| Global middleware starts empty            | No default middleware is installed.                    |
| Options are preserved                     | Extra caller-provided fields remain in `this.options`. |
| No teardown API is created                | There is no native `close()` or `dispose()` method.    |

---

## 5. `use(fn)` Contract

### Signature

```js
router.use(fn)
```

### Confirmed behavior

```js
this.globalMiddleware.push(fn);
```

### Consumer-facing guarantees

| Guarantee                    | Meaning                               |
| ---------------------------- | ------------------------------------- |
| Middleware is appended       | Registration order is preserved.      |
| Middleware is global         | It applies to all matched routes.     |
| Middleware is pre-handshake  | It runs before `handleUpgrade()`.     |
| Middleware is callback-style | It must call `next()` or `next(err)`. |
| Method is not chainable      | It returns `undefined`.               |

### Non-guarantees

| Not guaranteed                      | Reason                                                 |
| ----------------------------------- | ------------------------------------------------------ |
| `fn` is validated as a function     | No validation exists.                                  |
| Returned promises are awaited       | `_runMiddleware()` ignores middleware return values.   |
| Middleware timeout exists           | No timer or deadline exists.                           |
| Middleware runs on unmatched routes | Route lookup happens before middleware stack creation. |

---

## 6. `ws(path, ...handlers)` Contract

### Signature

```js
router.ws(path, ...handlers)
```

### Confirmed behavior

```js
const connectionHandler = handlers.pop();
const middleware = handlers;

this.routes.set(path, {
  middleware,
  handler: connectionHandler
});
```

### Consumer-facing guarantees

| Guarantee                                                | Meaning                                       |
| -------------------------------------------------------- | --------------------------------------------- |
| Route key is exact                                       | The provided `path` is used as the `Map` key. |
| Final handler is the connection handler                  | `handlers.pop()` selects the final handler.   |
| Earlier handlers are route middleware                    | Remaining handlers run before handshake.      |
| Duplicate path registration replaces the previous record | `Map.set()` overwrites the route key.         |
| Method is not chainable                                  | It returns `undefined`.                       |

### Non-guarantees

| Not guaranteed             | Reason                                |
| -------------------------- | ------------------------------------- |
| `path` is validated        | No type or format check exists.       |
| Final handler exists       | Empty handler lists are not rejected. |
| Handlers are functions     | No validation exists.                 |
| Route params are supported | Matching uses direct `Map.get(path)`. |
| Wildcards are supported    | No wildcard matcher exists.           |
| Regex routes are supported | No regex matcher exists.              |

---

## 7. Route Matching Contract

### Confirmed implementation

```js
const path = url.split('?')[0];
return this.routes.get(path);
```

### Matching rules

| Rule                              | Contract                                                            |
| --------------------------------- | ------------------------------------------------------------------- |
| Query string ignored for matching | `/ws?x=1` matches `/ws`.                                            |
| Path is exact                     | `/ws/` does not match `/ws`.                                        |
| Case-sensitive                    | `/WS` does not match `/ws`.                                         |
| No decoding                       | Encoded and decoded path variants are not normalized by the router. |
| No params                         | `/ws/:room` is literal.                                             |
| No wildcards                      | `/ws/*` is literal.                                                 |

### Practical table

| Registered path | Incoming URL    |     Result |
| --------------- | --------------- | ---------: |
| `/ws`           | `/ws`           |    ✅ Match |
| `/ws`           | `/ws?token=abc` |    ✅ Match |
| `/ws`           | `/ws/`          | ❌ No match |
| `/ws/`          | `/ws/`          |    ✅ Match |
| `/ws/:room`     | `/ws/lobby`     | ❌ No match |
| `/ws/*`         | `/ws/chat`      | ❌ No match |

---

## 8. Middleware Contract

### Middleware shape

```js
(req, socket, head, next) => void
```

### Execution order

```txt
global middleware, in registration order
route middleware, in route registration order
handleUpgrade()
WebSocketConnection()
route handler
```

### Confirmed stack construction

```js
const stack = [...this.globalMiddleware, ...route.middleware];
```

### Completion contract

| Middleware action   | Router behavior                                                   |
| ------------------- | ----------------------------------------------------------------- |
| `next()`            | Advances to the next middleware.                                  |
| `next(err)`         | Rejects middleware chain and enters router catch path.            |
| Synchronous `throw` | Caught and enters router catch path.                              |
| Return value        | Ignored.                                                          |
| Returned Promise    | Ignored unless the middleware also calls `next()` or `next(err)`. |

### Correct async middleware bridge

```js
router.use((req, socket, head, next) => {
  verifyUpgrade(req)
    .then(() => next())
    .catch(next);
});
```

### Incorrect native usage

```js
router.use(async (req, socket, head, next) => {
  await verifyUpgrade(req);
  // Missing next(); the router does not await this Promise.
});
```

---

## 9. Failure Contract

### Unmatched route

If no route matches, the router writes:

```txt
HTTP/1.1 404 Not Found
Connection: close
```

Then it calls:

```js
socket.destroy();
```

This failure path happens before middleware and before handshake delegation.

---

### Middleware or caught synchronous error

Inside the router catch path:

```js
const code = err.statusCode || 401;
const msg = err.message || 'Unauthorized';
socket.write(`HTTP/1.1 ${code} ${msg}\r\nConnection: close\r\n\r\n`);
socket.destroy();
```

### Middleware failure response table

| Error object                                                    | Response                    |
| --------------------------------------------------------------- | --------------------------- |
| `new Error('Unauthorized')`                                     | `HTTP/1.1 401 Unauthorized` |
| `Object.assign(new Error('Forbidden'), { statusCode: 403 })`    | `HTTP/1.1 403 Forbidden`    |
| `Object.assign(new Error('Server Error'), { statusCode: 500 })` | `HTTP/1.1 500 Server Error` |
| `new Error('Forbidden')` without `statusCode`                   | `HTTP/1.1 401 Forbidden`    |

> Warning
> `err.message` is used as HTTP status text. Keep middleware error messages fixed, short, and non-sensitive.

---

### Handshake failure

If the handshake dependency returns `null`:

```js
if (extensions === null) return;
```

The router stops. It does not create a `WebSocketConnection` and does not call the route handler.

Handshake failure responses belong to `handleUpgrade()`, not this router.

---

## 10. Handler Contract

### Handler shape

```js
(ws, req) => void
```

### Confirmed invocation

```js
route.handler(ws, req);
```

### Handler parameters

| Parameter | Meaning                                                        |
| --------- | -------------------------------------------------------------- |
| `ws`      | Core `WebSocketConnection` created after successful handshake. |
| `req`     | Original HTTP upgrade request.                                 |

### Handler return value

The return value is ignored.

| Handler behavior       | Router behavior              |
| ---------------------- | ---------------------------- |
| Returns `undefined`    | Normal.                      |
| Returns a value        | Ignored.                     |
| Returns a Promise      | Not awaited.                 |
| Synchronously throws   | Caught by router catch path. |
| Rejects asynchronously | Not caught by router.        |

### Safe async handler pattern

```js
router.ws('/ws/init', (ws, req) => {
  Promise.resolve()
    .then(async () => {
      await initializeConnection(ws, req);
      ws.send('ready');
    })
    .catch(() => {
      ws.close(1011, 'Internal Error');
    });
});
```

---

## 11. Options Contract

### Constructor merge

```js
this.options = {
  allowedOrigins: options.allowedOrigins || null,
  compress: options.compress || false,
  ...options
};
```

### Option forwarding

| Option                  | Native router behavior                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------- |
| `allowedOrigins`        | Stored and forwarded to `handleUpgrade()`.                                                        |
| `compress`              | Stored and forwarded to `handleUpgrade()`.                                                        |
| `heartbeatIntervalMs`   | Passed into `WebSocketConnection` options.                                                        |
| `outgoingHighWaterMark` | Passed into `WebSocketConnection` options.                                                        |
| Extra options           | Preserved and forwarded to `handleUpgrade()`, but not explicitly passed to `WebSocketConnection`. |

### Connection options object

```js
{
  heartbeatIntervalMs: this.options.heartbeatIntervalMs,
  outgoingHighWaterMark: this.options.outgoingHighWaterMark
}
```

### Non-guarantees

| Not guaranteed                          | Reason                                           |
| --------------------------------------- | ------------------------------------------------ |
| Options are frozen                      | `this.options` is a mutable object.              |
| Option types are validated              | No validation exists.                            |
| All options reach `WebSocketConnection` | Only two explicit fields are passed.             |
| Runtime option changes are coordinated  | The router reads the object during each upgrade. |

---

## 12. Internal State Contract

These properties are publicly reachable in JavaScript but should be treated as internal unless the package explicitly documents them elsewhere.

| Property           | Type                   | Purpose                      | Stable API?                    |
| ------------------ | ---------------------- | ---------------------------- | ------------------------------ |
| `server`           | Provided server object | Holds HTTP server reference. | ⚠️ Internal/publicly reachable |
| `options`          | Object                 | Stores merged options.       | ⚠️ Internal/publicly reachable |
| `routes`           | `Map`                  | Stores route records.        | ⚠️ Internal/publicly reachable |
| `globalMiddleware` | Array                  | Stores global middleware.    | ⚠️ Internal/publicly reachable |

### Do not depend on direct mutation

Avoid:

```js
router.routes.set('/ws', {
  middleware: [],
  handler: handler
});
```

Prefer:

```js
router.ws('/ws', handler);
```

Avoid:

```js
router.globalMiddleware.push(middleware);
```

Prefer:

```js
router.use(middleware);
```

---

## 13. Internal Method Contract

The following methods define important behavior but are internal by naming convention:

| Method                                     | Purpose                                                                  | Public consumer usage                         |
| ------------------------------------------ | ------------------------------------------------------------------------ | --------------------------------------------- |
| `_handleUpgrade(req, socket, head)`        | Coordinates route match, middleware, handshake, connection, and handler. | ⚠️ Avoid except tests/white-box integrations. |
| `_matchRoute(url)`                         | Strips query string and performs exact route lookup.                     | ⚠️ Avoid except diagnostics/tests.            |
| `_runMiddleware(stack, req, socket, head)` | Runs callback-style middleware chain.                                    | ⚠️ Avoid except diagnostics/tests.            |

### Public setup should use

```js
router.use(middleware);
router.ws('/ws', handler);
```

not:

```js
await router._handleUpgrade(req, socket, head);
await router._runMiddleware(stack, req, socket, head);
```

---

## 14. Adjacent Dependency Boundaries

### Router owns

```txt
- HTTP upgrade listener registration
- exact route matching
- unmatched route 404
- global middleware storage
- route middleware storage
- middleware execution
- middleware failure HTTP response
- handshake delegation
- connection construction
- route handler invocation
```

### `handleUpgrade()` owns

```txt
- WebSocket HTTP Upgrade validation
- method/header/version checks
- origin allowlist enforcement when configured
- Sec-WebSocket-Accept response
- permessage-deflate negotiation when configured
- HTTP 101 success response
- handshake failure responses
```

### `WebSocketConnection` owns

```txt
- frame parsing integration
- message events
- ping/pong heartbeat
- close frame lifecycle
- cleanup after socket errors
- compression/decompression behavior
- fragmentation handling
- backpressure and drain behavior
- outbound queue limits
```

### Event/realtime modules own

```txt
- JSON event packets
- acknowledgements
- reserved events
- pause/resume buffering
- rooms
- namespaces
- Redis relay
- WebRTC signaling
```

---

## 15. Compatibility Contract by Consumer Type

### Plain Node HTTP server consumer

Supported by the router’s native design.

```js
const server = http.createServer();
const router = new ExpressSkin(server);

router.ws('/ws', (ws) => {
  ws.send('connected');
});
```

### Express application consumer

Supported when the router receives the actual HTTP server, not just the Express app callback.

```js
const app = express();
const server = http.createServer(app);

const router = new ExpressSkin(server);
```

### Browser consumer

Not supported. This module is server-side and depends on Node-style upgrade events.

### Passive sub-router consumer

Not supported natively. The router rejects unmatched upgrade paths instead of passing them through.

### Higher-level event-protocol consumer

Use the event/realtime modules instead. `ExpressSkin` route handlers receive a raw `WebSocketConnection`.

---

## 16. Breaking Change Guide

The following source changes would be breaking or behavior-changing for existing consumers.

| Source change                                               | Breaking impact                                                                        |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Constructor no longer attaches `upgrade` listener           | Existing setup would stop handling upgrades automatically.                             |
| Constructor validates `httpServer` and rejects some objects | Existing test fakes or custom server-like objects may fail.                            |
| `use()` returns `this`                                      | Additive for most consumers, but documentation and tests expecting `undefined` change. |
| `ws()` returns `this`                                       | Additive for most consumers, but documentation and tests expecting `undefined` change. |
| `ws()` validates handlers                                   | Invalid existing registrations fail earlier.                                           |
| `_matchRoute()` normalizes trailing slashes                 | `/ws/` behavior changes.                                                               |
| `_matchRoute()` adds params/wildcards                       | Route priority and matching semantics change.                                          |
| Middleware runner awaits Promises                           | Async middleware behavior changes.                                                     |
| Duplicate `next()` protection is added                      | Some accidental duplicate-callback behavior changes.                                   |
| Unmatched routes no longer destroy socket                   | Upgrade ownership semantics change.                                                    |
| Middleware failure status derivation changes                | Failure response compatibility changes.                                                |
| Handler return values are awaited                           | Async handler behavior changes.                                                        |
| Router emits `connection` events                            | New event contract exists and must be documented.                                      |
| Teardown method is added                                    | Lifecycle contract expands.                                                            |
| More options are passed to `WebSocketConnection`            | Configuration contract expands.                                                        |

---

## 17. Non-Breaking Additions

These changes would usually be additive, but still require documentation updates.

| Potential addition                            | Why mostly additive                                             |
| --------------------------------------------- | --------------------------------------------------------------- |
| `router.close()` or `router.dispose()`        | Adds lifecycle control without removing current setup.          |
| Input validation wrappers exported separately | Native `ExpressSkin` behavior can remain unchanged.             |
| Named upgrade listener stored internally      | Internal unless exposed through teardown.                       |
| Metrics hooks as optional events              | Additive if existing behavior remains unchanged.                |
| `use()` and `ws()` returning `this`           | Usually additive, but tests asserting `undefined` would change. |
| Additional options forwarded to connection    | Additive if existing options remain supported.                  |
| Optional debug logger option                  | Additive if disabled by default.                                |

> Note
> “Mostly additive” does not mean “documentation-free.” Any observable behavior change should be documented.

---

## 18. Migration Guidance: From Raw Router to Hardened Wrapper

### Current raw usage

```js
const router = new ExpressSkin(server);

router.use(authMiddleware);
router.ws('/ws/private', handler);
```

### Hardened wrapper usage

```js
const raw = new ExpressSkin(server);

safeUse(raw, authMiddleware);
safeWs(raw, '/ws/private', safeHandler(handler));
```

### Benefits

| Benefit                    |     Native router |              Wrapper |
| -------------------------- | ----------------: | -------------------: |
| Path validation            |              ❌ No |                ✅ Yes |
| Handler validation         |              ❌ No |                ✅ Yes |
| Synchronous handler safety | Router catch path | WebSocket close path |
| Async middleware bridge    |              ❌ No |                ✅ Yes |
| Duplicate route detection  |              ❌ No |           ✅ Optional |
| Lifecycle guard            |              ❌ No |           ✅ Optional |

### Boundary

The wrapper improves application safety. It does not change what `ExpressSkin` natively implements.

---

## 19. Migration Guidance: From Raw Router to Event/Realtimes Layers

Use `ExpressSkin` when you want raw WebSocket messages.

Use higher-level modules when you need event semantics.

| Need                         | Stay on `ExpressSkin`? |        Use adjacent layer? |
| ---------------------------- | ---------------------: | -------------------------: |
| Raw text/binary messages     |                  ✅ Yes |                   Optional |
| Path-based WebSocket routing |                  ✅ Yes |                   Optional |
| JSON event envelopes         |                   ❌ No |    ✅ Event socket/realtime |
| Acknowledgements             |                   ❌ No |    ✅ Event socket/realtime |
| Rooms                        |                   ❌ No | ✅ Room manager/event layer |
| Namespaces                   |                   ❌ No |          ✅ Realtime engine |
| Redis broadcast relay        |                   ❌ No |            ✅ Redis adapter |
| WebRTC signaling             |                   ❌ No |  ✅ WebRTC signaling module |

### Raw router example

```js
router.ws('/ws/raw', (ws) => {
  ws.send(JSON.stringify({ type: 'hello' }));
});
```

### Event-layer expectation

Do not assume this works on raw `WebSocketConnection`:

```js
ws.emit('chat', { text: 'hello' });
```

That is local `EventEmitter` behavior, not a wire-level event send.

---

## 20. Compatibility Checklist for Application Developers

Before using `ExpressSkin`, verify:

| Question                                                             | Required answer                |
| -------------------------------------------------------------------- | ------------------------------ |
| Do you have a Node HTTP-style server object?                         | ✅ Yes                          |
| Are you passing the actual server, not only an Express app?          | ✅ Yes                          |
| Are all WebSocket routes exact paths?                                | ✅ Yes                          |
| Do all middleware functions call `next()` or `next(err)`?            | ✅ Yes                          |
| Are async middleware functions bridged to `next()`?                  | ✅ Yes                          |
| Are middleware error messages safe?                                  | ✅ Yes                          |
| Are route handlers prepared for raw `WebSocketConnection` semantics? | ✅ Yes                          |
| Are route params/wildcards unnecessary or handled elsewhere?         | ✅ Yes                          |
| Is one router instance attached per server lifecycle?                | Recommended                    |
| Is teardown handled externally if needed?                            | Required if hot reload is used |

---

## 21. Compatibility Checklist for Maintainers

Before changing the module, verify:

| Question                                                     | Why it matters                          |
| ------------------------------------------------------------ | --------------------------------------- |
| Does the constructor still attach immediately?               | Affects all setup examples.             |
| Does unmatched route behavior still write `404` and destroy? | Affects upgrade ownership.              |
| Does middleware still run before handshake?                  | Affects auth and security.              |
| Is middleware still callback-style?                          | Affects async behavior and recipes.     |
| Does `handleUpgrade()` still receive full options?           | Affects origin/compression behavior.    |
| Are only two connection options still passed explicitly?     | Affects performance configuration.      |
| Does the handler still receive `(ws, req)`?                  | Affects route API.                      |
| Are `use()` and `ws()` still non-chainable?                  | Affects setup code and troubleshooting. |
| Does the router still avoid custom events?                   | Affects event documentation.            |
| Is there still no teardown API?                              | Affects lifecycle guidance.             |

---

## 22. Compatibility Matrix

| Feature                     | Native `ExpressSkin` |                                      Wrapper possible |   Adjacent module required |
| --------------------------- | -------------------: | ----------------------------------------------------: | -------------------------: |
| Exact path routes           |                    ✅ |                                                     ✅ |                          ❌ |
| Query-stripped matching     |                    ✅ |                                                     ✅ |                          ❌ |
| Global middleware           |                    ✅ |                                                     ✅ |                          ❌ |
| Route middleware            |                    ✅ |                                                     ✅ |                          ❌ |
| Callback-style auth         |                    ✅ |                                                     ✅ |                          ❌ |
| Async middleware ergonomics |                    ❌ |                                                     ✅ |                          ❌ |
| Middleware timeout          |                    ❌ |                                                     ✅ |                          ❌ |
| Route validation            |                    ❌ |                                                     ✅ |                          ❌ |
| Chainable builder           |                    ❌ |                                                     ✅ |                          ❌ |
| Route params                |                    ❌ | ⚠️ Only by custom dispatch, not native route matching |                          ❌ |
| Wildcards                   |                    ❌ | ⚠️ Only by custom dispatch, not native route matching |                          ❌ |
| JSON event protocol         |                    ❌ |                         ⚠️ Basic custom JSON possible |  ✅ For full event protocol |
| Acknowledgements            |                    ❌ |                           ⚠️ Custom protocol possible |                          ✅ |
| Rooms                       |                    ❌ |                                                     ❌ |                          ✅ |
| Namespaces                  |                    ❌ |                                                     ❌ |                          ✅ |
| Redis broadcast             |                    ❌ |                                                     ❌ |                          ✅ |
| WebRTC signaling            |                    ❌ |                                                     ❌ |                          ✅ |
| Native teardown             |                    ❌ |                      ⚠️ External lifecycle guard only | Depends on adjacent module |

---

## 23. Source-Derived Contract Summary

```txt
ExpressSkin
  │
  ├─ public constructor
  │    ├─ stores server
  │    ├─ merges options
  │    ├─ creates routes Map
  │    ├─ creates global middleware array
  │    └─ attaches server upgrade listener
  │
  ├─ public use(fn)
  │    └─ appends global middleware
  │
  ├─ public ws(path, ...handlers)
  │    ├─ pops final connection handler
  │    ├─ stores preceding route middleware
  │    └─ sets exact route record
  │
  ├─ internal _handleUpgrade()
  │    ├─ exact route match
  │    ├─ 404 for unmatched route
  │    ├─ middleware stack execution
  │    ├─ handshake delegation
  │    ├─ connection construction
  │    └─ route handler invocation
  │
  ├─ internal _matchRoute()
  │    └─ url.split('?')[0] + Map.get(path)
  │
  └─ internal _runMiddleware()
       └─ callback-style next() chain
```

---

## 24. Do-Not-Assume List

Do not assume any of the following unless the source changes:

| Assumption                            | Current status |
| ------------------------------------- | -------------- |
| `ExpressSkin` is Express middleware   | ❌ False        |
| The constructor is side-effect-free   | ❌ False        |
| Unmatched upgrades pass through       | ❌ False        |
| `use()` is chainable                  | ❌ False        |
| `ws()` is chainable                   | ❌ False        |
| Middleware promises are awaited       | ❌ False        |
| Route params are supported            | ❌ False        |
| Wildcards are supported               | ❌ False        |
| Handler promises are awaited          | ❌ False        |
| Router emits `connection`             | ❌ False        |
| Router has `close()` or `dispose()`   | ❌ False        |
| Router authenticates clients          | ❌ False        |
| Router parses frames                  | ❌ False        |
| Router implements rooms or namespaces | ❌ False        |
| Router sends Socket.IO-style events   | ❌ False        |

---

## 25. Chapter 13 Key Guarantees

✅ Confirmed:

* The stable native public surface is `ExpressSkin`, `use(fn)`, and `ws(path, ...handlers)`.
* Construction immediately attaches an HTTP `upgrade` listener.
* `use(fn)` appends global middleware and returns `undefined`.
* `ws(path, ...handlers)` registers an exact route and returns `undefined`.
* Route matching strips query strings and performs exact `Map` lookup.
* Unmatched routes receive `HTTP/1.1 404 Not Found` and socket destruction.
* Middleware runs global-first, route-second, before the handshake.
* Middleware is callback-style and must call `next()` or `next(err)`.
* Middleware failure responses derive from `err.statusCode || 401` and `err.message || 'Unauthorized'`.
* `handleUpgrade()` receives the full options object.
* `WebSocketConnection` receives the negotiated extensions plus `heartbeatIntervalMs` and `outgoingHighWaterMark`.
* Route handlers receive `(ws, req)` and their return values are ignored.
* `routes`, `options`, `globalMiddleware`, and underscore methods are important internals, not stable consumer APIs.

❌ Not implemented in this module:

* Express framework middleware behavior.
* Passive sub-router mode.
* Route params, wildcards, or regex matching.
* Promise-aware middleware.
* Async handler awaiting.
* Built-in authentication.
* Native lifecycle disposal.
* Custom router events.
* JSON event packets, acknowledgements, rooms, namespaces, Redis relay, WebRTC signaling, or STUN behavior.

⚠️ Needs verification outside this file:

* Package-level public entrypoint stability.
* Minimum Node.js version.
* Whether higher-level package exports wrap `ExpressSkin`.
* Whether project-level semantic versioning defines additional compatibility guarantees.
* Whether application code intentionally depends on internal state mutation.

---

Reply: “Begin Chapter 14” to continue.
