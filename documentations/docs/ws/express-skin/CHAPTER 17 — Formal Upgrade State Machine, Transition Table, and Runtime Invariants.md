# **RawNode WebSocket — src/ws/skins/router/index.js Documentation**

## **CHAPTER 17 — Formal Upgrade State Machine, Transition Table, and Runtime Invariants**

## *(Production-Grade, Enterprise-Level Documentation)*

## 1. Chapter Summary

This chapter describes `ExpressSkin` as a formal, source-derived state machine. The module does not define a runtime enum, state object, or state-machine class. The states in this chapter are documentation labels for the actual execution order in `src/ws/skins/router/index.js`: construction, upgrade listener entry, route lookup, unmatched rejection, middleware execution, handshake delegation, connection construction, route handler invocation, and error handling.

> Source availability note
> Some previously uploaded files are no longer available through the file-search layer. The router source is still present in the local workspace for this continuation. Re-upload the source files to perform a fresh file-search-backed audit.

---

## 2. Important Scope Note

The state names below are **not exported symbols**.

They are documentation labels only.

```txt
CONSTRUCTED
UPGRADE_RECEIVED
ROUTE_MATCHED
MIDDLEWARE_RUNNING
HANDSHAKE_DELEGATED
CONNECTION_CONSTRUCTED
HANDLER_INVOKED
```

The source file does not expose:

```js
ExpressSkin.State
router.state
router.lifecycle
router.phase
```

Do not reference these labels in application code. They exist to make the router lifecycle easier to reason about.

---

## 3. Source-Derived State Machine Overview

```txt
CONSTRUCTOR
  │
  ▼
LISTENER_ATTACHED
  │
  ▼
UPGRADE_RECEIVED
  │
  ▼
ROUTE_LOOKUP
  │
  ├─ no route
  │    ▼
  │  UNMATCHED_REJECTED
  │    └─ write HTTP 404, destroy socket, return
  │
  └─ route found
       ▼
     MIDDLEWARE_STACK_CREATED
       ▼
     MIDDLEWARE_RUNNING
       │
       ├─ next(err) / throw
       │    ▼
       │  CAUGHT_PRE_HANDSHAKE_FAILURE
       │    └─ write HTTP status, destroy socket
       │
       └─ all middleware passed
            ▼
          HANDSHAKE_DELEGATED
            │
            ├─ handleUpgrade() returns null
            │    ▼
            │  HANDSHAKE_REJECTED_BY_DEPENDENCY
            │    └─ return
            │
            └─ handleUpgrade() returns extension string
                 ▼
               CONNECTION_CONSTRUCTED
                 ▼
               HANDLER_INVOKED
                 ▼
               ROUTER_DONE
```

The router’s lifecycle is short. After it calls the route handler, long-running socket behavior belongs to the `WebSocketConnection` instance and the application handler.

---

## 4. State Definitions

| State label                        | Source-derived meaning                                                   | Native runtime property? |
| ---------------------------------- | ------------------------------------------------------------------------ | -----------------------: |
| `CONSTRUCTOR`                      | `new ExpressSkin(httpServer, options)` is executing.                     |                     ❌ No |
| `LISTENER_ATTACHED`                | The constructor has registered `server.on('upgrade', ...)`.              |                     ❌ No |
| `UPGRADE_RECEIVED`                 | Node invoked the registered upgrade listener with `(req, socket, head)`. |                     ❌ No |
| `ROUTE_LOOKUP`                     | `_handleUpgrade()` calls `_matchRoute(req.url)`.                         |                     ❌ No |
| `UNMATCHED_REJECTED`               | No route matched; router writes `404` and destroys socket.               |                     ❌ No |
| `MIDDLEWARE_STACK_CREATED`         | Stack is built as global middleware followed by route middleware.        |                     ❌ No |
| `MIDDLEWARE_RUNNING`               | `_runMiddleware()` is executing callback-style middleware.               |                     ❌ No |
| `CAUGHT_PRE_HANDSHAKE_FAILURE`     | Middleware or synchronous logic threw/rejected before handshake success. |                     ❌ No |
| `HANDSHAKE_DELEGATED`              | Router calls `handleUpgrade(req, socket, head, this.options)`.           |                     ❌ No |
| `HANDSHAKE_REJECTED_BY_DEPENDENCY` | `handleUpgrade()` returned `null`; router returns.                       |                     ❌ No |
| `CONNECTION_CONSTRUCTED`           | Router constructed `new WebSocketConnection(...)`.                       |                     ❌ No |
| `HANDLER_INVOKED`                  | Router called `route.handler(ws, req)`.                                  |                     ❌ No |
| `ROUTER_DONE`                      | `_handleUpgrade()` has no remaining router work for this upgrade.        |                     ❌ No |

---

## 5. Construction State

### Source behavior

```js
constructor(httpServer, options = {}) {
  super();
  this.server = httpServer;
  this.options = {
    allowedOrigins: options.allowedOrigins || null,
    compress: options.compress || false,
    ...options
  };

  this.routes = new Map();
  this.globalMiddleware = [];

  this.server.on('upgrade', (req, socket, head) =>
    this._handleUpgrade(req, socket, head)
  );
}
```

### Construction invariants

| Invariant                 | Confirmed behavior                      |
| ------------------------- | --------------------------------------- |
| Base class initialization | `super()` is called.                    |
| Server reference          | Stored as `this.server`.                |
| Options object            | Stored as `this.options`.               |
| Route storage             | `this.routes = new Map()`.              |
| Global middleware storage | `this.globalMiddleware = []`.           |
| Listener registration     | Happens immediately in the constructor. |
| Listener teardown         | Not implemented.                        |

### Construction side effect

Creating an instance mutates the provided server:

```txt
server.listenerCount('upgrade')
  increases by 1 for each ExpressSkin instance
```

This is a core lifecycle fact. The router is not passive after construction.

---

## 6. Upgrade Entry State

When the server receives an HTTP upgrade event, the constructor-installed listener calls:

```js
this._handleUpgrade(req, socket, head)
```

### Inputs

| Input    | Source                  | Router usage                                                     |
| -------- | ----------------------- | ---------------------------------------------------------------- |
| `req`    | Node HTTP upgrade event | Route lookup uses `req.url`; middleware and handler receive it.  |
| `socket` | Node HTTP upgrade event | Used for HTTP failure writes and passed to handshake/connection. |
| `head`   | Node HTTP upgrade event | Passed to middleware, handshake, and connection.                 |

### Important invariant

The router assumes `req.url` supports:

```js
req.url.split('?')
```

There is no validation before `_matchRoute(req.url)`.

---

## 7. Route Lookup State

### Source behavior

```js
const route = this._matchRoute(req.url);
```

Then:

```js
_matchRoute(url) {
  const path = url.split('?')[0];
  return this.routes.get(path);
}
```

### Route lookup rules

| Rule             | Behavior                     |
| ---------------- | ---------------------------- |
| Query string     | Removed before route lookup. |
| Route key        | Exact path string.           |
| Lookup structure | `Map`.                       |
| Trailing slash   | Significant.                 |
| Case             | Significant.                 |
| Wildcards        | Not implemented.             |
| Params           | Not implemented.             |
| Regex            | Not implemented.             |

### Route lookup examples

| Registered route | Incoming `req.url` | Lookup path |     Result |
| ---------------- | ------------------ | ----------- | ---------: |
| `/ws`            | `/ws`              | `/ws`       |    ✅ Match |
| `/ws`            | `/ws?x=1`          | `/ws`       |    ✅ Match |
| `/ws`            | `/ws/`             | `/ws/`      | ❌ No match |
| `/ws/`           | `/ws/`             | `/ws/`      |    ✅ Match |
| `/ws/:id`        | `/ws/123`          | `/ws/123`   | ❌ No match |
| `/ws/*`          | `/ws/chat`         | `/ws/chat`  | ❌ No match |

---

## 8. Unmatched Route Terminal State

### Source behavior

```js
if (!route) {
  socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
  socket.destroy();
  return;
}
```

### Terminal output

```txt
HTTP/1.1 404 Not Found
Connection: close
```

### Important details

| Detail                           | Behavior |
| -------------------------------- | -------- |
| Middleware runs?                 | ❌ No     |
| Handshake runs?                  | ❌ No     |
| `WebSocketConnection` created?   | ❌ No     |
| Route handler called?            | ❌ No     |
| Socket destroyed?                | ✅ Yes    |
| `socket.writable` checked first? | ❌ No     |
| Custom event emitted?            | ❌ No     |

### Operational meaning

A `404 Not Found` during WebSocket connection is a router-level route-matching failure, not a WebSocket frame or message failure.

---

## 9. Middleware Stack Creation State

When a route matches, the router creates a stack:

```js
const stack = [...this.globalMiddleware, ...route.middleware];
```

### Stack order

```txt
global middleware 1
global middleware 2
...
route middleware 1
route middleware 2
...
```

### Snapshot semantics

The stack array is copied for this upgrade request.

| Mutation after stack creation                  | Affects active upgrade? |
| ---------------------------------------------- | ----------------------: |
| Add global middleware                          |                    ❌ No |
| Replace route with `router.ws()`               |                    ❌ No |
| Mutate function behavior through closure       |              ✅ Possibly |
| Mutate `req` inside already-running middleware |                   ✅ Yes |

### Important invariant

Middleware runs only after a route has matched. Global middleware is not a server-level catch-all for every upgrade path.

---

## 10. Middleware Running State

### Source behavior

```js
await this._runMiddleware(stack, req, socket, head);
```

Internal runner:

```js
_runMiddleware(stack, req, socket, head) {
  return new Promise((resolve, reject) => {
    let index = 0;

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

    next();
  });
}
```

### Middleware transition table

| Middleware action                              | Router transition                             |
| ---------------------------------------------- | --------------------------------------------- |
| Calls `next()`                                 | Continue to next middleware.                  |
| Calls `next(err)`                              | Reject middleware chain and enter catch path. |
| Throws synchronously                           | Reject middleware chain and enter catch path. |
| Returns a value                                | Ignored.                                      |
| Returns a resolved Promise without `next()`    | Chain stalls.                                 |
| Returns a rejected Promise without `next(err)` | Not handled by router.                        |
| Never calls `next()`                           | Chain stalls.                                 |

### Correct async middleware

```js
router.use((req, socket, head, next) => {
  authorize(req)
    .then(() => next())
    .catch(next);
});
```

### Incorrect async middleware

```js
router.use(async (req, socket, head, next) => {
  await authorize(req);
  // Missing next()
});
```

---

## 11. Middleware Failure State

Middleware failure enters the `_handleUpgrade()` catch block.

### Source behavior

```js
catch (err) {
  if (socket.writable) {
    const code = err.statusCode || 401;
    const msg = err.message || 'Unauthorized';
    socket.write(`HTTP/1.1 ${code} ${msg}\r\nConnection: close\r\n\r\n`);
    socket.destroy();
  }
}
```

### Failure output format

```txt
HTTP/1.1 <err.statusCode || 401> <err.message || 'Unauthorized'>
Connection: close
```

### Examples

| Middleware error                                                | Response                    |
| --------------------------------------------------------------- | --------------------------- |
| `new Error('Unauthorized')`                                     | `HTTP/1.1 401 Unauthorized` |
| `Object.assign(new Error('Forbidden'), { statusCode: 403 })`    | `HTTP/1.1 403 Forbidden`    |
| `Object.assign(new Error('Server Error'), { statusCode: 500 })` | `HTTP/1.1 500 Server Error` |
| `new Error('Forbidden')`                                        | `HTTP/1.1 401 Forbidden`    |

> Warning
> The router writes `err.message` into the HTTP status line. Middleware should use fixed, non-sensitive messages.

---

## 12. Handshake Delegation State

After middleware succeeds, the router delegates to the handshake dependency.

### Source behavior

```js
const extensions = handleUpgrade(req, socket, head, this.options);
if (extensions === null) return;
```

### Router-owned behavior

| Behavior                           | Router does it? |
| ---------------------------------- | --------------: |
| Calls handshake after middleware   |           ✅ Yes |
| Passes full `this.options`         |           ✅ Yes |
| Checks for `null`                  |           ✅ Yes |
| Parses extension string            |            ❌ No |
| Validates HTTP upgrade headers     |            ❌ No |
| Writes `101 Switching Protocols`   |            ❌ No |
| Writes handshake failure responses |            ❌ No |

### Handshake result transitions

| `handleUpgrade()` result | Router transition                                               |
| ------------------------ | --------------------------------------------------------------- |
| `null`                   | Stop. No connection created.                                    |
| `''`                     | Create connection without negotiated extension.                 |
| `'permessage-deflate'`   | Create connection with negotiated compression extension string. |
| Throws synchronously     | Enter router catch path.                                        |

---

## 13. Handshake Rejected State

If `handleUpgrade()` returns `null`, the router returns immediately:

```js
if (extensions === null) return;
```

### What happens next

| Action                                 | Happens? |
| -------------------------------------- | -------: |
| Router writes additional HTTP response |     ❌ No |
| Router destroys socket in this branch  |     ❌ No |
| `WebSocketConnection` constructed      |     ❌ No |
| Handler invoked                        |     ❌ No |
| Middleware rerun                       |     ❌ No |

The handshake dependency is responsible for its own failure response and socket handling.

---

## 14. Connection Construction State

When the handshake returns a non-`null` extension string, the router constructs the connection:

```js
const ws = new WebSocketConnection(socket, head, extensions, {
  heartbeatIntervalMs: this.options.heartbeatIntervalMs,
  outgoingHighWaterMark: this.options.outgoingHighWaterMark
});
```

### Connection constructor inputs

| Input                   | Source                               |
| ----------------------- | ------------------------------------ |
| `socket`                | Original upgrade socket              |
| `head`                  | Original upgrade head buffer         |
| `extensions`            | Return value from `handleUpgrade()`  |
| `heartbeatIntervalMs`   | `this.options.heartbeatIntervalMs`   |
| `outgoingHighWaterMark` | `this.options.outgoingHighWaterMark` |

### Router boundary

The router does not manage:

* frame parsing
* received messages
* ping/pong heartbeat
* close frames
* compression runtime behavior
* outbound backpressure
* socket cleanup after upgrade

Those are connection-layer concerns.

---

## 15. Handler Invocation State

After constructing `WebSocketConnection`, the router calls:

```js
route.handler(ws, req);
```

### Handler contract

```js
(ws, req) => void
```

| Parameter | Meaning                        |
| --------- | ------------------------------ |
| `ws`      | Core `WebSocketConnection`.    |
| `req`     | Original HTTP upgrade request. |

### Handler return behavior

| Handler behavior       | Router behavior               |
| ---------------------- | ----------------------------- |
| Returns `undefined`    | Normal.                       |
| Returns a value        | Ignored.                      |
| Returns a Promise      | Not awaited.                  |
| Throws synchronously   | Caught by router catch block. |
| Rejects asynchronously | Not caught by router.         |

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

## 16. Router Done State

Once the handler is invoked, router-level ownership is effectively complete for that upgrade.

```txt
route.handler(ws, req)
  │
  ▼
ExpressSkin has no more scheduled native work for this socket
```

The router does not track active connections.

### Not tracked by router

| Runtime item                | Tracked by router? |
| --------------------------- | -----------------: |
| Active connections          |               ❌ No |
| Per-route connection count  |               ❌ No |
| Timers created by handlers  |               ❌ No |
| Connection close events     |               ❌ No |
| Backpressure state          |               ❌ No |
| Message counts              |               ❌ No |
| Handler errors after return |               ❌ No |

Use connection event listeners or userland registries for those concerns.

---

## 17. Full Transition Table

| Current state              | Trigger                       | Next state                         | Output                                           |
| -------------------------- | ----------------------------- | ---------------------------------- | ------------------------------------------------ |
| `CONSTRUCTOR`              | `new ExpressSkin(...)`        | `LISTENER_ATTACHED`                | `server.on('upgrade', ...)` registered           |
| `LISTENER_ATTACHED`        | Server emits `upgrade`        | `UPGRADE_RECEIVED`                 | `_handleUpgrade(req, socket, head)` called       |
| `UPGRADE_RECEIVED`         | `_matchRoute(req.url)` begins | `ROUTE_LOOKUP`                     | Path is computed with `split('?')[0]`            |
| `ROUTE_LOOKUP`             | No route found                | `UNMATCHED_REJECTED`               | `404 Not Found`, socket destroyed                |
| `ROUTE_LOOKUP`             | Route found                   | `MIDDLEWARE_STACK_CREATED`         | Stack copied                                     |
| `MIDDLEWARE_STACK_CREATED` | `_runMiddleware()` starts     | `MIDDLEWARE_RUNNING`               | First middleware invoked or empty stack resolves |
| `MIDDLEWARE_RUNNING`       | `next()` until stack complete | `HANDSHAKE_DELEGATED`              | `handleUpgrade()` called                         |
| `MIDDLEWARE_RUNNING`       | `next(err)`                   | `CAUGHT_PRE_HANDSHAKE_FAILURE`     | HTTP status from error                           |
| `MIDDLEWARE_RUNNING`       | Synchronous throw             | `CAUGHT_PRE_HANDSHAKE_FAILURE`     | HTTP status from error                           |
| `MIDDLEWARE_RUNNING`       | Missing `next()`              | Stalled                            | No router transition                             |
| `HANDSHAKE_DELEGATED`      | `extensions === null`         | `HANDSHAKE_REJECTED_BY_DEPENDENCY` | Router returns                                   |
| `HANDSHAKE_DELEGATED`      | Non-`null` extension string   | `CONNECTION_CONSTRUCTED`           | `new WebSocketConnection(...)`                   |
| `HANDSHAKE_DELEGATED`      | Synchronous throw             | `CAUGHT_PRE_HANDSHAKE_FAILURE`     | HTTP status from error                           |
| `CONNECTION_CONSTRUCTED`   | Handler call                  | `HANDLER_INVOKED`                  | `route.handler(ws, req)`                         |
| `CONNECTION_CONSTRUCTED`   | Constructor throws            | Catch path                         | HTTP-style response if writable                  |
| `HANDLER_INVOKED`          | Handler returns normally      | `ROUTER_DONE`                      | No further router action                         |
| `HANDLER_INVOKED`          | Handler throws synchronously  | Catch path                         | HTTP-style response if writable                  |
| `HANDLER_INVOKED`          | Handler returns Promise       | `ROUTER_DONE`                      | Promise ignored                                  |

---

## 18. Successful Upgrade Sequence

```txt
Client
  │
  │ HTTP Upgrade /ws
  ▼
Node HTTP server
  │
  │ emits upgrade(req, socket, head)
  ▼
ExpressSkin listener
  │
  ▼
_handleUpgrade()
  │
  ├─ _matchRoute('/ws') → route
  ├─ stack = [...globalMiddleware, ...route.middleware]
  ├─ await _runMiddleware(...)
  ├─ handleUpgrade(req, socket, head, options) → extensions
  ├─ new WebSocketConnection(socket, head, extensions, connectionOptions)
  └─ route.handler(ws, req)
```

### Acceptance criteria

| Step                         | Expected |
| ---------------------------- | -------- |
| Route exists                 | ✅ Yes    |
| Middleware completes         | ✅ Yes    |
| Handshake returns non-`null` | ✅ Yes    |
| Connection constructed       | ✅ Yes    |
| Handler called               | ✅ Yes    |

---

## 19. Unmatched Route Sequence

```txt
Client
  │
  │ HTTP Upgrade /missing
  ▼
ExpressSkin._handleUpgrade()
  │
  ├─ _matchRoute('/missing') → undefined
  ├─ socket.write('HTTP/1.1 404 Not Found...')
  ├─ socket.destroy()
  └─ return
```

### Acceptance criteria

| Step                   | Expected |
| ---------------------- | -------- |
| Middleware runs        | ❌ No     |
| Handshake runs         | ❌ No     |
| Connection constructed | ❌ No     |
| Handler called         | ❌ No     |
| Socket destroyed       | ✅ Yes    |

---

## 20. Middleware Rejection Sequence

```txt
Matched route
  │
  ▼
Middleware stack
  │
  ├─ middleware calls next(err)
  ▼
_runMiddleware rejects
  │
  ▼
_handleUpgrade catch
  │
  ├─ code = err.statusCode || 401
  ├─ msg = err.message || 'Unauthorized'
  ├─ socket.write('HTTP/1.1 <code> <msg>...')
  └─ socket.destroy()
```

### Acceptance criteria

| Step                           | Expected |
| ------------------------------ | -------- |
| Route matched                  | ✅ Yes    |
| Middleware started             | ✅ Yes    |
| Handshake called               | ❌ No     |
| Connection constructed         | ❌ No     |
| Handler called                 | ❌ No     |
| Socket destroyed when writable | ✅ Yes    |

---

## 21. Middleware Hang Sequence

```txt
Matched route
  │
  ▼
Middleware stack
  │
  └─ middleware neither calls next() nor next(err)
       │
       ▼
     _runMiddleware Promise remains unresolved
       │
       ▼
     handleUpgrade() is never called
```

### Result

The router itself has no timeout.

### Fix pattern

```js
router.use((req, socket, head, next) => {
  authorize(req)
    .then(() => next())
    .catch(next);
});
```

or wrap middleware with a timeout in userland.

---

## 22. Handler Async Rejection Sequence

```txt
Successful handshake
  │
  ▼
WebSocketConnection constructed
  │
  ▼
route.handler(ws, req)
  │
  └─ returns Promise
       │
       ▼
     Router ignores return value
       │
       ▼
     Promise rejects later
       │
       ▼
     Router catch block does not catch it
```

### Safe pattern

```js
router.ws('/ws/async-safe', (ws, req) => {
  Promise.resolve()
    .then(() => initializeConnection(ws, req))
    .catch(() => ws.close(1011, 'Internal Error'));
});
```

---

## 23. Runtime Invariant Register

| ID        | Invariant                                                                     |   |                  |
| --------- | ----------------------------------------------------------------------------- | - | ---------------- |
| `INV-001` | Construction attaches one `upgrade` listener per instance.                    |   |                  |
| `INV-002` | Routes are stored in a `Map`.                                                 |   |                  |
| `INV-003` | Global middleware is stored in an array.                                      |   |                  |
| `INV-004` | `use(fn)` appends global middleware and returns `undefined`.                  |   |                  |
| `INV-005` | `ws(path, ...handlers)` stores all but final handler as route middleware.     |   |                  |
| `INV-006` | The final `ws()` handler is stored as `handler`.                              |   |                  |
| `INV-007` | Duplicate route keys replace previous route records.                          |   |                  |
| `INV-008` | Route lookup strips query strings.                                            |   |                  |
| `INV-009` | Route lookup is exact.                                                        |   |                  |
| `INV-010` | Unmatched routes receive `HTTP/1.1 404 Not Found`.                            |   |                  |
| `INV-011` | Unmatched routes are destroyed before middleware.                             |   |                  |
| `INV-012` | Middleware stack order is global first, route second.                         |   |                  |
| `INV-013` | Middleware must call `next()` or `next(err)`.                                 |   |                  |
| `INV-014` | Returned middleware promises are not awaited.                                 |   |                  |
| `INV-015` | Middleware/caught errors use `err.statusCode                                  |   | 401`.            |
| `INV-016` | Middleware/caught errors use `err.message                                     |   | 'Unauthorized'`. |
| `INV-017` | Full `this.options` is passed to `handleUpgrade()`.                           |   |                  |
| `INV-018` | `extensions === null` stops router processing.                                |   |                  |
| `INV-019` | Non-`null` `extensions` leads to `WebSocketConnection` construction.          |   |                  |
| `INV-020` | Connection options include `heartbeatIntervalMs` and `outgoingHighWaterMark`. |   |                  |
| `INV-021` | Handler is invoked as `(ws, req)`.                                            |   |                  |
| `INV-022` | Handler return value is ignored.                                              |   |                  |
| `INV-023` | No custom router events are emitted.                                          |   |                  |
| `INV-024` | No native teardown method exists.                                             |   |                  |

---

## 24. Invariant-Based Test Examples

### Test route lookup

```js
router.ws('/ws/health', healthHandler);

assert.equal(router._matchRoute('/ws/health').handler, healthHandler);
assert.equal(router._matchRoute('/ws/health?x=1').handler, healthHandler);
assert.equal(router._matchRoute('/ws/health/'), undefined);
```

### Test middleware ordering

```js
const order = [];

router.use((req, socket, head, next) => {
  order.push('global');
  next();
});

router.ws(
  '/ws/order',
  (req, socket, head, next) => {
    order.push('route');
    const err = new Error('Forbidden');
    err.statusCode = 403;
    next(err);
  },
  () => {}
);
```

Expected order:

```txt
global
route
```

### Test non-chainability

```js
assert.equal(router.use((req, socket, head, next) => next()), undefined);
assert.equal(router.ws('/ws/test', () => {}), undefined);
```

---

## 25. State Machine Non-Guarantees

The current module does **not** guarantee:

| Non-guarantee                        | Reason                             |
| ------------------------------------ | ---------------------------------- |
| Public state inspection              | No `router.state` exists.          |
| Active connection tracking           | No registry exists.                |
| Middleware timeout                   | No timer exists.                   |
| Duplicate `next()` protection        | No guard exists.                   |
| Async middleware awaiting            | Return values are ignored.         |
| Async handler awaiting               | Handler return values are ignored. |
| Passive unmatched-route pass-through | Unmatched routes are rejected.     |
| Route param extraction               | Matching is exact.                 |
| Wildcard expansion                   | Matching is exact.                 |
| Native shutdown                      | No teardown API exists.            |

---

## 26. State Machine Review Checklist

Use this checklist when reviewing a source change.

| Question                                                      | Current expected answer |
| ------------------------------------------------------------- | ----------------------- |
| Is construction still side-effectful?                         | ✅ Yes                   |
| Is route lookup still first in `_handleUpgrade()`?            | ✅ Yes                   |
| Are unmatched routes still terminal?                          | ✅ Yes                   |
| Does middleware still run before handshake?                   | ✅ Yes                   |
| Is middleware still callback-style?                           | ✅ Yes                   |
| Are middleware return values still ignored?                   | ✅ Yes                   |
| Does `handleUpgrade()` still receive full options?            | ✅ Yes                   |
| Does `extensions === null` still stop processing?             | ✅ Yes                   |
| Is connection still constructed only after handshake success? | ✅ Yes                   |
| Is handler still called as `(ws, req)`?                       | ✅ Yes                   |
| Are handler return values still ignored?                      | ✅ Yes                   |
| Is teardown still absent?                                     | ✅ Yes                   |

A changed answer means the documentation and conformance tests should be updated.

---

## 27. Chapter 17 Key Guarantees

✅ Confirmed:

* The state machine in this chapter is documentation-only; the source exports no state enum.
* Construction initializes server/options/routes/middleware and attaches an upgrade listener.
* Route lookup happens before middleware and before handshake.
* Unmatched routes are terminal and receive `HTTP/1.1 404 Not Found`.
* Middleware stack order is global middleware first, route middleware second.
* Middleware execution is callback-driven through `next()`.
* Middleware return values and returned promises are ignored.
* Middleware errors and synchronous throws enter the router catch path.
* Middleware/caught failure responses use `err.statusCode || 401` and `err.message || 'Unauthorized'`.
* Handshake is delegated to `handleUpgrade()` after middleware completes.
* `handleUpgrade()` returning `null` stops router processing.
* Non-`null` handshake results lead to `WebSocketConnection` construction.
* Route handlers receive `(ws, req)`.
* Handler return values and returned promises are ignored.
* After handler invocation, ongoing socket lifecycle belongs to `WebSocketConnection` and application code.

❌ Not implemented in this module:

* Runtime state enum.
* Active connection registry.
* Middleware timeout.
* Duplicate-`next()` guard.
* Promise-aware middleware.
* Async handler awaiting.
* Route params or wildcards.
* Passive routing.
* Custom router events.
* Native teardown.

⚠️ Needs verification outside this file:

* Whether higher-level wrappers add lifecycle state.
* Whether external framework code tracks active connections.
* Whether future source revisions change middleware or handler async behavior.
* Whether re-uploaded source files differ from the local workspace copy.

---

Reply: “Begin Chapter 18” to continue.
