# **RawNode WebSocket — src/ws/skins/router/index.js Documentation**

## **CHAPTER 15 — Conformance Specification, Acceptance Criteria, and Golden Path Assertions**

## *(Production-Grade, Enterprise-Level Documentation)*

## 1. Chapter Summary

This chapter defines a source-derived conformance specification for `ExpressSkin`. It is intended for maintainers, test authors, reviewers, and integrators who need to verify that an implementation, wrapper, refactor, or future release still behaves like the current `src/ws/skins/router/index.js` module.

> Source availability note
> Some earlier uploads have expired from the file-search layer. This chapter is based on the router source already available in the workspace. Re-upload the files if you want a fresh file-search-backed audit or want to switch to a different module.

---

## 2. Conformance Scope

This conformance chapter applies only to:

```txt
src/ws/skins/router/index.js
```

It covers:

```js
export class ExpressSkin extends EventEmitter
```

It does **not** define conformance requirements for:

| Adjacent module            | Reason                                                                       |
| -------------------------- | ---------------------------------------------------------------------------- |
| `../../core/handshake.js`  | `ExpressSkin` delegates handshake behavior to it.                            |
| `../../core/connection.js` | `ExpressSkin` creates `WebSocketConnection`, but does not own its internals. |
| `../../core/receiver.js`   | Frame parsing is not implemented by this router.                             |
| Event socket modules       | JSON event protocol is not implemented here.                                 |
| Room manager               | Rooms are not implemented here.                                              |
| `RealtimeIO`               | Namespaces and engine behavior are not implemented here.                     |
| Redis adapter              | Distributed broadcast is not implemented here.                               |
| WebRTC signaling           | Signaling is not implemented here.                                           |

---

## 3. Conformance Vocabulary

| Term         | Meaning in this chapter                                                                |
| ------------ | -------------------------------------------------------------------------------------- |
| **MUST**     | Required by the current source behavior. Changing it changes router compatibility.     |
| **MUST NOT** | Behavior absent from the current source and must not be documented as native behavior. |
| **SHOULD**   | Operationally recommended, but not enforced by the source.                             |
| **MAY**      | Userland or wrapper behavior that can be added outside the native module.              |

> Note
> This chapter describes the current source behavior. It is not a promise that future versions cannot change; it identifies which changes require documentation and compatibility review.

---

## 4. Export Conformance

### R-EXPORT-001 — The module MUST export `ExpressSkin`

The module exports:

```js
export class ExpressSkin extends EventEmitter
```

### R-EXPORT-002 — `ExpressSkin` MUST extend `EventEmitter`

The class inherits from Node’s `EventEmitter`.

Conformance implication:

```js
router instanceof EventEmitter
```

should be true in a normal Node runtime.

### R-EXPORT-003 — The module MUST NOT claim custom emitted events

Although `ExpressSkin` extends `EventEmitter`, the source does not call:

```js
this.emit(...)
```

Therefore, native custom router events such as `connection`, `error`, `close`, `route`, or `upgrade` are not part of this module’s event contract.

---

## 5. Constructor Conformance

### R-CTOR-001 — Constructor signature

The constructor MUST accept:

```js
constructor(httpServer, options = {})
```

### R-CTOR-002 — Constructor MUST call `super()`

Because the class extends `EventEmitter`, construction calls:

```js
super();
```

### R-CTOR-003 — Constructor MUST store the server

The provided server is stored as:

```js
this.server = httpServer;
```

### R-CTOR-004 — Constructor MUST create a merged options object

Current behavior:

```js
this.options = {
  allowedOrigins: options.allowedOrigins || null,
  compress: options.compress || false,
  ...options
};
```

Conformance requirements:

| Requirement                      | Expected behavior                           |   |                       |
| -------------------------------- | ------------------------------------------- | - | --------------------- |
| `allowedOrigins` fallback exists | Uses `options.allowedOrigins                |   | null` before spread.  |
| `compress` fallback exists       | Uses `options.compress                      |   | false` before spread. |
| Caller options are preserved     | `...options` appears after fallback fields. |   |                       |
| Unknown option fields survive    | Extra fields remain in `this.options`.      |   |                       |

### R-CTOR-005 — Constructor MUST initialize routes as `Map`

Current behavior:

```js
this.routes = new Map();
```

### R-CTOR-006 — Constructor MUST initialize global middleware as an array

Current behavior:

```js
this.globalMiddleware = [];
```

### R-CTOR-007 — Constructor MUST attach an HTTP `upgrade` listener immediately

Current behavior:

```js
this.server.on('upgrade', (req, socket, head) =>
  this._handleUpgrade(req, socket, head)
);
```

### R-CTOR-008 — Constructor MUST NOT expose native teardown

The current module does not define:

```js
close()
dispose()
destroy()
detach()
removeUpgradeListener()
```

Any wrapper may add lifecycle management, but native `ExpressSkin` does not.

---

## 6. `use(fn)` Conformance

### R-USE-001 — `use(fn)` MUST append global middleware

Current behavior:

```js
use(fn) {
  this.globalMiddleware.push(fn);
}
```

### R-USE-002 — `use(fn)` MUST preserve registration order

Because it uses `.push(fn)`, middleware order is first-in, first-run.

### R-USE-003 — `use(fn)` MUST return `undefined`

There is no explicit `return`.

Therefore, native chaining is not supported:

```js
router.use(fn).ws('/ws', handler); // invalid native usage
```

### R-USE-004 — `use(fn)` MUST NOT validate middleware type

The source does not check:

```js
typeof fn === 'function'
```

Invalid values may be pushed and fail later during upgrade handling.

---

## 7. `ws(path, ...handlers)` Conformance

### R-WS-001 — `ws()` MUST accept a path and variadic handlers

Current signature:

```js
ws(path, ...handlers)
```

### R-WS-002 — `ws()` MUST pop the final handler as the connection handler

Current behavior:

```js
const connectionHandler = handlers.pop();
```

### R-WS-003 — `ws()` MUST store preceding handlers as route middleware

Current behavior:

```js
const middleware = handlers;
```

### R-WS-004 — `ws()` MUST store route records in `this.routes`

Current behavior:

```js
this.routes.set(path, {
  middleware,
  handler: connectionHandler
});
```

### R-WS-005 — Duplicate route keys MUST replace previous records

Because `Map.set(path, value)` is used, registering the same path again overwrites the previous route record.

### R-WS-006 — `ws()` MUST return `undefined`

There is no explicit `return`.

### R-WS-007 — `ws()` MUST NOT validate paths or handlers

The current source does not check:

```js
typeof path === 'string'
handlers.length > 0
typeof handlers.at(-1) === 'function'
```

Any validation is userland or wrapper behavior.

---

## 8. Route Matching Conformance

### R-MATCH-001 — `_matchRoute(url)` MUST strip query strings

Current behavior:

```js
const path = url.split('?')[0];
```

### R-MATCH-002 — `_matchRoute(url)` MUST perform exact `Map` lookup

Current behavior:

```js
return this.routes.get(path);
```

### R-MATCH-003 — Matching MUST be exact and case-sensitive

Because lookup uses direct string keys, these are different:

```txt
/ws
/ws/
/WS
```

### R-MATCH-004 — Query strings MUST NOT affect route selection

Required behavior:

| Registered route | Incoming URL               | Expected |
| ---------------- | -------------------------- | -------: |
| `/ws`            | `/ws`                      |  ✅ Match |
| `/ws`            | `/ws?x=1`                  |  ✅ Match |
| `/ws`            | `/ws?room=lobby&token=abc` |  ✅ Match |

### R-MATCH-005 — Trailing slashes MUST remain significant

Required behavior:

| Registered route | Incoming URL |   Expected |
| ---------------- | ------------ | ---------: |
| `/ws`            | `/ws/`       | ❌ No match |
| `/ws/`           | `/ws/`       |    ✅ Match |

### R-MATCH-006 — Native matching MUST NOT support params, wildcards, or regex

These are literal route keys in the current source:

```js
router.ws('/ws/:room', handler);
router.ws('/ws/*', handler);
router.ws(/^\/ws\//, handler);
```

No parameter extraction, wildcard expansion, or regex matching exists.

---

## 9. Upgrade Handling Conformance

### R-UPGRADE-001 — `_handleUpgrade()` MUST match route before middleware

Current flow:

```js
const route = this._matchRoute(req.url);
```

If no route is found, middleware is not run.

### R-UPGRADE-002 — Unmatched route MUST write exact `404` response

Current response string:

```txt
HTTP/1.1 404 Not Found
Connection: close
```

Exact write:

```js
socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
```

### R-UPGRADE-003 — Unmatched route MUST destroy the socket

Current behavior:

```js
socket.destroy();
return;
```

### R-UPGRADE-004 — Middleware stack MUST be global first, route second

Current behavior:

```js
const stack = [...this.globalMiddleware, ...route.middleware];
```

Required order:

```txt
global middleware 1
global middleware 2
route middleware 1
route middleware 2
```

### R-UPGRADE-005 — Middleware MUST run before handshake

Current behavior:

```js
await this._runMiddleware(stack, req, socket, head);

const extensions = handleUpgrade(req, socket, head, this.options);
```

### R-UPGRADE-006 — `handleUpgrade()` MUST receive the full options object

Current behavior:

```js
handleUpgrade(req, socket, head, this.options);
```

### R-UPGRADE-007 — `null` handshake result MUST stop processing

Current behavior:

```js
if (extensions === null) return;
```

When this branch runs:

| Action                          | Expected |
| ------------------------------- | -------: |
| Construct `WebSocketConnection` |     ❌ No |
| Call route handler              |     ❌ No |
| Write router fallback response  |     ❌ No |

The handshake dependency owns its failure response.

### R-UPGRADE-008 — Successful handshake MUST create `WebSocketConnection`

Current behavior:

```js
const ws = new WebSocketConnection(socket, head, extensions, {
  heartbeatIntervalMs: this.options.heartbeatIntervalMs,
  outgoingHighWaterMark: this.options.outgoingHighWaterMark
});
```

### R-UPGRADE-009 — Route handler MUST be called as `(ws, req)`

Current behavior:

```js
route.handler(ws, req);
```

No additional arguments are passed.

---

## 10. Middleware Runner Conformance

### R-MW-001 — `_runMiddleware()` MUST return a `Promise`

Current behavior:

```js
return new Promise((resolve, reject) => {
  ...
});
```

### R-MW-002 — Middleware MUST receive `(req, socket, head, next)`

Current call:

```js
middleware(req, socket, head, next);
```

### R-MW-003 — `next()` MUST advance the chain

Current behavior:

```js
if (index >= stack.length) return resolve();

const middleware = stack[index++];
middleware(req, socket, head, next);
```

### R-MW-004 — `next(err)` MUST reject the middleware promise

Current behavior:

```js
if (err) return reject(err);
```

### R-MW-005 — Synchronous middleware throws MUST reject the middleware promise

Current behavior:

```js
try {
  middleware(req, socket, head, next);
} catch (e) {
  reject(e);
}
```

### R-MW-006 — Returned middleware promises MUST NOT be awaited

The source does not capture the return value of:

```js
middleware(req, socket, head, next);
```

Therefore, this native middleware is incomplete:

```js
router.use(async (req, socket, head, next) => {
  await authorize(req);
});
```

Correct bridge:

```js
router.use((req, socket, head, next) => {
  authorize(req).then(() => next()).catch(next);
});
```

### R-MW-007 — Duplicate `next()` calls MUST NOT be considered guarded

The source does not include a one-shot guard such as:

```js
let called = false;
```

Any duplicate-callback protection is userland behavior.

---

## 11. Failure Response Conformance

### R-FAIL-001 — Middleware/caught error response MUST use `err.statusCode || 401`

Current behavior:

```js
const code = err.statusCode || 401;
```

### R-FAIL-002 — Middleware/caught error response MUST use `err.message || 'Unauthorized'`

Current behavior:

```js
const msg = err.message || 'Unauthorized';
```

### R-FAIL-003 — Middleware/caught error response MUST use HTTP status-line format

Current behavior:

```js
socket.write(`HTTP/1.1 ${code} ${msg}\r\nConnection: close\r\n\r\n`);
```

### R-FAIL-004 — Middleware/caught error response MUST destroy socket when writable

Current behavior:

```js
if (socket.writable) {
  ...
  socket.destroy();
}
```

### R-FAIL-005 — Middleware failure MUST NOT create a WebSocket connection

If `_runMiddleware()` rejects, the code proceeds to the `catch` block and never reaches:

```js
new WebSocketConnection(...)
```

### Failure examples

| Error passed to `next(err)`                                     | Expected status line        |
| --------------------------------------------------------------- | --------------------------- |
| `new Error('Unauthorized')`                                     | `HTTP/1.1 401 Unauthorized` |
| `Object.assign(new Error('Forbidden'), { statusCode: 403 })`    | `HTTP/1.1 403 Forbidden`    |
| `Object.assign(new Error('Server Error'), { statusCode: 500 })` | `HTTP/1.1 500 Server Error` |
| `new Error('Forbidden')`                                        | `HTTP/1.1 401 Forbidden`    |

> Warning
> The message is written directly into the HTTP status line. Middleware should use fixed, non-sensitive messages.

---

## 12. Option Forwarding Conformance

### R-OPT-001 — `allowedOrigins` MUST be stored and forwarded to handshake

The router stores it in `this.options` and forwards the full object to:

```js
handleUpgrade(req, socket, head, this.options);
```

### R-OPT-002 — `compress` MUST be stored and forwarded to handshake

Same forwarding path:

```js
handleUpgrade(req, socket, head, this.options);
```

### R-OPT-003 — `heartbeatIntervalMs` MUST be passed to connection options

Current behavior:

```js
heartbeatIntervalMs: this.options.heartbeatIntervalMs
```

### R-OPT-004 — `outgoingHighWaterMark` MUST be passed to connection options

Current behavior:

```js
outgoingHighWaterMark: this.options.outgoingHighWaterMark
```

### R-OPT-005 — Extra options MUST be preserved but not explicitly passed to connection

Because `...options` is included, extra fields remain in `this.options`.

But the connection options object includes only:

```js
{
  heartbeatIntervalMs,
  outgoingHighWaterMark
}
```

### R-OPT-006 — Options MUST NOT be treated as frozen

The current module does not call:

```js
Object.freeze(this.options)
```

or clone options per request.

---

## 13. Handler Conformance

### R-HANDLER-001 — Handler MUST receive core `WebSocketConnection`

The router constructs:

```js
new WebSocketConnection(...)
```

and passes that object as the first argument.

### R-HANDLER-002 — Handler MUST receive original `req`

Current behavior:

```js
route.handler(ws, req);
```

### R-HANDLER-003 — Handler return value MUST be ignored

The source does not capture or await the return value.

### R-HANDLER-004 — Handler promises MUST NOT be awaited

This is not natively safe:

```js
router.ws('/ws', async (ws, req) => {
  await initialize(ws);
});
```

because returned promise rejection is not caught by the router.

### R-HANDLER-005 — Handler MUST NOT be documented as an event-socket handler

The first argument is a core `WebSocketConnection`, not an event-protocol socket.

---

## 14. Event Conformance

### R-EVENT-001 — `ExpressSkin` MAY inherit EventEmitter methods

Because it extends `EventEmitter`, methods such as these exist:

```js
router.on(...)
router.once(...)
router.emit(...)
```

### R-EVENT-002 — Native router MUST NOT emit custom events

The source file does not emit:

```js
this.emit('connection', ...)
this.emit('error', ...)
this.emit('upgrade', ...)
```

### R-EVENT-003 — Consumers SHOULD use route handlers for connection entry

Correct:

```js
router.ws('/ws', (ws, req) => {
  ws.send('connected');
});
```

Unsupported native expectation:

```js
router.on('connection', (ws) => {
  // Not emitted by this module.
});
```

---

## 15. Lifecycle Conformance

### R-LIFE-001 — Creating an instance MUST attach one upgrade listener

Each instance calls:

```js
server.on('upgrade', ...)
```

### R-LIFE-002 — Creating multiple instances MUST create multiple listeners

The source does not prevent repeated construction.

Diagnostic:

```js
server.listenerCount('upgrade')
```

### R-LIFE-003 — The router MUST NOT remove its listener automatically

No listener removal logic exists in this module.

### R-LIFE-004 — The router MUST NOT expose a built-in shutdown API

No native method exists for:

```js
router.close()
router.dispose()
router.detach()
```

### R-LIFE-005 — Userland SHOULD prevent accidental duplicate construction

Recommended guard:

```js
let router;

export function installRouter(server) {
  if (router) return router;

  router = new ExpressSkin(server);
  router.ws('/ws', handler);

  return router;
}
```

---

## 16. Non-Implementation Conformance

The following features MUST NOT be represented as native `ExpressSkin` behavior unless the source changes.

| Feature                        |     Native status |
| ------------------------------ | ----------------: |
| Express middleware integration | ❌ Not implemented |
| Passive sub-router behavior    | ❌ Not implemented |
| Route params                   | ❌ Not implemented |
| Wildcards                      | ❌ Not implemented |
| Regex matching                 | ❌ Not implemented |
| Route normalization            | ❌ Not implemented |
| Middleware type validation     | ❌ Not implemented |
| Promise-aware middleware       | ❌ Not implemented |
| Middleware timeout             | ❌ Not implemented |
| Duplicate `next()` guard       | ❌ Not implemented |
| Handler promise awaiting       | ❌ Not implemented |
| Built-in authentication        | ❌ Not implemented |
| Cookie/session parsing         | ❌ Not implemented |
| Built-in metrics               | ❌ Not implemented |
| Custom router events           | ❌ Not implemented |
| Listener teardown              | ❌ Not implemented |
| JSON event packets             | ❌ Not implemented |
| Acknowledgements               | ❌ Not implemented |
| Rooms                          | ❌ Not implemented |
| Namespaces                     | ❌ Not implemented |
| Redis relay                    | ❌ Not implemented |
| WebRTC signaling               | ❌ Not implemented |
| STUN behavior                  | ❌ Not implemented |

---

## 17. Golden Path Acceptance Criteria

A conforming deployment of `ExpressSkin` should satisfy this end-to-end path:

```txt
1. Create HTTP server.
2. Construct ExpressSkin with server and options.
3. Register exact route with router.ws().
4. Client sends valid WebSocket upgrade request to that exact path.
5. Router matches route.
6. Router runs global middleware.
7. Router runs route middleware.
8. Middleware calls next().
9. Router calls handleUpgrade().
10. handleUpgrade() returns non-null extensions string.
11. Router creates WebSocketConnection.
12. Router calls route.handler(ws, req).
```

### Golden path example

```js
import http from 'node:http';
import { ExpressSkin } from './src/ws/skins/router/index.js';

const server = http.createServer();

const router = new ExpressSkin(server, {
  allowedOrigins: ['https://app.example.com'],
  compress: true,
  heartbeatIntervalMs: 30_000,
  outgoingHighWaterMark: 4 * 1024 * 1024
});

router.use((req, socket, head, next) => {
  next();
});

router.ws('/ws/health', (ws, req) => {
  ws.send('ok');
});

server.listen(3000);
```

---

## 18. Golden Failure Acceptance Criteria

### Unmatched route

Input:

```txt
GET /ws/missing
```

Expected router behavior:

```txt
HTTP/1.1 404 Not Found
Connection: close
```

Then socket destruction.

---

### Middleware rejection

Middleware:

```js
const err = new Error('Forbidden');
err.statusCode = 403;
next(err);
```

Expected router behavior:

```txt
HTTP/1.1 403 Forbidden
Connection: close
```

Then socket destruction.

---

### Handshake rejection

If `handleUpgrade()` returns:

```js
null
```

Expected router behavior:

```txt
No WebSocketConnection is created.
No route handler is called.
Router writes no additional fallback response in this branch.
```

---

## 19. Conformance Test Checklist

| Requirement ID | Suggested assertion                                                     |
| -------------- | ----------------------------------------------------------------------- |
| R-CTOR-007     | `server.listenerCount('upgrade')` increments by one after construction. |
| R-USE-003      | `router.use(fn) === undefined`.                                         |
| R-WS-006       | `router.ws('/x', handler) === undefined`.                               |
| R-MATCH-001    | `/x?y=1` matches route `/x`.                                            |
| R-MATCH-005    | `/x/` does not match route `/x`.                                        |
| R-UPGRADE-002  | Unmatched route writes exact `404 Not Found`.                           |
| R-UPGRADE-004  | Middleware order is global first, route second.                         |
| R-MW-006       | Async middleware without `next()` does not complete.                    |
| R-FAIL-001     | Error without `statusCode` defaults to `401`.                           |
| R-FAIL-002     | Empty error message falls back to `Unauthorized`.                       |
| R-OPT-006      | `router.options` remains mutable.                                       |
| R-HANDLER-003  | Handler return value is ignored.                                        |
| R-EVENT-002    | No native `connection` event is emitted.                                |
| R-LIFE-002     | Multiple router instances add multiple upgrade listeners.               |

---

## 20. Reviewer Checklist for Pull Requests

Before approving a change to `src/ws/skins/router/index.js`, review these questions:

| Area             | Review question                                                      |
| ---------------- | -------------------------------------------------------------------- |
| Export           | Is `ExpressSkin` still exported?                                     |
| Constructor      | Does it still attach immediately?                                    |
| Options          | Are `allowedOrigins`, `compress`, and extra options still preserved? |
| Routes           | Is route storage still a `Map`?                                      |
| Middleware       | Is global middleware still an array?                                 |
| `use()`          | Does it still append middleware?                                     |
| `ws()`           | Does it still pop the final handler?                                 |
| Matching         | Does it still strip query strings?                                   |
| 404              | Is unmatched route response still exact?                             |
| Middleware order | Is the stack still global-first?                                     |
| Handshake        | Is the full options object still passed?                             |
| Connection       | Are heartbeat/high-water options still forwarded?                    |
| Handler          | Is the handler still called as `(ws, req)`?                          |
| Errors           | Are middleware errors still converted with status/message fallback?  |
| Events           | Does the router still emit no custom events?                         |
| Lifecycle        | Is teardown still absent, or was a new method added?                 |

Any changed answer should trigger documentation updates.

---

## 21. Consumer Acceptance Checklist

Before shipping an application that uses `ExpressSkin`, verify:

| Check                                                  | Expected                               |
| ------------------------------------------------------ | -------------------------------------- |
| One router instance per server lifecycle               | ✅ Recommended                          |
| Exact WebSocket routes registered                      | ✅ Required                             |
| No accidental trailing slash mismatch                  | ✅ Required                             |
| Middleware calls `next()` or `next(err)`               | ✅ Required                             |
| Async middleware bridges to `next()`                   | ✅ Required                             |
| Middleware error messages are non-sensitive            | ✅ Required                             |
| Origin policy configured when needed                   | ✅ Recommended                          |
| Compression intentionally configured                   | ✅ Recommended                          |
| Heartbeat/high-water options intentionally configured  | ✅ Recommended                          |
| Route handlers use raw `WebSocketConnection` semantics | ✅ Required                             |
| Event/room/namespace expectations use adjacent modules | ✅ Required                             |
| Hot reload does not duplicate listeners                | ✅ Required for dev/prod reload systems |

---

## 22. Conformance Summary Table

| Category                       | Native behavior                    |   |               |   |                          |
| ------------------------------ | ---------------------------------- | - | ------------- | - | ------------------------ |
| Export                         | `ExpressSkin` class                |   |               |   |                          |
| Base class                     | `EventEmitter`                     |   |               |   |                          |
| Server integration             | Immediate `upgrade` listener       |   |               |   |                          |
| Route store                    | `Map`                              |   |               |   |                          |
| Route matching                 | Exact path after query stripping   |   |               |   |                          |
| Global middleware              | Array, registration order          |   |               |   |                          |
| Route middleware               | All handlers before final handler  |   |               |   |                          |
| Middleware style               | Callback-style `next()`            |   |               |   |                          |
| Handshake                      | Delegated to `handleUpgrade()`     |   |               |   |                          |
| Connection                     | Created with `WebSocketConnection` |   |               |   |                          |
| Handler shape                  | `(ws, req)`                        |   |               |   |                          |
| Unmatched route                | `404 Not Found` + destroy          |   |               |   |                          |
| Middleware error               | `<statusCode                       |   | 401> <message |   | Unauthorized>` + destroy |
| Chainability                   | Not native                         |   |               |   |                          |
| Teardown                       | Not native                         |   |               |   |                          |
| Params/wildcards               | Not native                         |   |               |   |                          |
| Events                         | No custom native events            |   |               |   |                          |
| Higher-level realtime features | Not native                         |   |               |   |                          |

---

## 23. Chapter 15 Key Guarantees

✅ Confirmed:

* `ExpressSkin` is exported and extends `EventEmitter`.
* The constructor stores the server, merges options, creates route/middleware state, and attaches an `upgrade` listener.
* `use(fn)` appends global middleware and returns `undefined`.
* `ws(path, ...handlers)` pops the final handler, stores preceding route middleware, and returns `undefined`.
* Route matching strips query strings and performs exact `Map` lookup.
* Unmatched routes write `HTTP/1.1 404 Not Found`, destroy the socket, and return.
* Middleware stack order is global first, route-level second.
* Middleware uses callback-style `next()` and does not await returned promises.
* Middleware/caught errors use `err.statusCode || 401` and `err.message || 'Unauthorized'`.
* The full router options object is passed to `handleUpgrade()`.
* `heartbeatIntervalMs` and `outgoingHighWaterMark` are explicitly passed into `WebSocketConnection`.
* The route handler is called as `(ws, req)`.
* No native teardown, chainability, custom router events, route params, wildcards, promise-aware middleware, or event-protocol behavior exists.

❌ Not implemented in this module:

* Built-in authentication.
* Input validation for paths, handlers, middleware, request objects, sockets, or options.
* Passive routing.
* Middleware timeout.
* Duplicate `next()` guard.
* Async handler awaiting.
* Listener cleanup.
* JSON event packets, acknowledgements, rooms, namespaces, Redis relay, WebRTC signaling, or STUN behavior.

⚠️ Needs verification outside this file:

* Package-level public export path.
* Minimum Node.js version.
* Higher-level wrapper behavior.
* Deployment proxy behavior.
* Whether expired uploaded files should be re-uploaded for a fresh audit.

---

Reply: “Begin Chapter 16” to continue.
