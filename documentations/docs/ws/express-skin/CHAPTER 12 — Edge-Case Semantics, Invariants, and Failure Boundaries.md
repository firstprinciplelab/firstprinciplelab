# **RawNode WebSocket — src/ws/skins/router/index.js Documentation**

## **CHAPTER 12 — Edge-Case Semantics, Invariants, and Failure Boundaries**

## *(Production-Grade, Enterprise-Level Documentation)*

## 1. Chapter Summary

This chapter documents edge cases that matter when operating or extending `ExpressSkin`. The module is small, but its exact ordering creates important behavior: route matching happens before the `try/catch`, middleware runs before `handleUpgrade()`, middleware and handler return values are ignored, route lookup is exact, `this.options` remains mutable, and the constructor attaches an anonymous `upgrade` listener immediately. These details determine how unusual inputs, duplicate `next()` calls, socket mutations, route table changes, and post-upgrade handler errors behave.

---

## 2. Core Invariants

These invariants are source-derived and should be treated as the baseline behavior of the router skin.

| Invariant                                          | Confirmed behavior                                                         |
| -------------------------------------------------- | -------------------------------------------------------------------------- |
| Construction attaches immediately                  | `server.on('upgrade', ...)` is called in the constructor.                  |
| Route lookup happens first                         | `_matchRoute(req.url)` runs before middleware and before the `try/catch`.  |
| Unmatched routes are terminal                      | The router writes `404 Not Found`, destroys the socket, and returns.       |
| Middleware runs before handshake                   | `_runMiddleware()` is awaited before `handleUpgrade()`.                    |
| Global middleware runs before route middleware     | Stack is `[...globalMiddleware, ...route.middleware]`.                     |
| Middleware is callback-driven                      | Only `next()` or `next(err)` advances the chain.                           |
| Handshake is delegated                             | `handleUpgrade(req, socket, head, this.options)` owns protocol validation. |
| Connection is created only after handshake success | `WebSocketConnection` is constructed only when `extensions !== null`.      |
| Handler return value is ignored                    | `route.handler(ws, req)` is called without awaiting or using its result.   |
| No native teardown exists                          | The module exposes no `close()` or `dispose()`.                            |

---

## 3. Upgrade Ordering Invariant

The router’s upgrade flow is ordered exactly like this:

```txt
_handleUpgrade(req, socket, head)
  │
  ├─ _matchRoute(req.url)
  │
  ├─ unmatched route?
  │    └─ write 404, destroy socket, return
  │
  ├─ build middleware stack
  │
  ├─ try
  │    ├─ await _runMiddleware(...)
  │    ├─ handleUpgrade(...)
  │    ├─ new WebSocketConnection(...)
  │    └─ route.handler(ws, req)
  │
  └─ catch
       └─ if socket.writable, write HTTP failure and destroy
```

The location of the `try/catch` matters. Route matching and unmatched-route writes happen before the `try/catch`.

---

## 4. Route Matching Happens Before Error Catching

### Source behavior

```js
const route = this._matchRoute(req.url);

if (!route) {
  socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
  socket.destroy();
  return;
}
```

Only after this does the `try/catch` begin.

### Consequences

| Edge case                                          | Behavior                                                                                      |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `req.url` is missing                               | `_matchRoute(req.url)` attempts `url.split('?')` and can throw before the router catch block. |
| `req.url` is not a string-like value               | Same risk: `.split()` may not exist.                                                          |
| `socket.write()` throws during unmatched `404`     | The write is outside the router catch block.                                                  |
| `socket.destroy()` throws during unmatched cleanup | Also outside the router catch block.                                                          |

### Operational assumption

The module assumes a normal Node HTTP upgrade request where:

```js
typeof req.url === 'string'
```

and the socket is writable enough for the router to write the unmatched-route response.

> Warning
> Do not call `_handleUpgrade()` manually with incomplete fake request objects unless the test intentionally covers this internal edge case.

---

## 5. Unmatched Route Edge Cases

### Confirmed unmatched response

```txt
HTTP/1.1 404 Not Found
Connection: close
```

### Important details

| Detail                                            | Behavior |
| ------------------------------------------------- | -------- |
| `socket.writable` checked before unmatched `404`? | ❌ No     |
| Middleware runs for unmatched routes?             | ❌ No     |
| Handshake runs for unmatched routes?              | ❌ No     |
| Router emits an error event?                      | ❌ No     |
| Socket is destroyed after write?                  | ✅ Yes    |

### Implication

A malformed or already-closed socket on an unmatched route can behave differently than middleware failure, because middleware failure checks `socket.writable` inside the catch block while unmatched route failure does not.

---

## 6. Middleware Stack Snapshot Semantics

For a matched route, the router creates a new middleware stack array:

```js
const stack = [...this.globalMiddleware, ...route.middleware];
```

### Snapshot behavior

| Mutation timing                               |                                            Affects current upgrade? |
| --------------------------------------------- | ------------------------------------------------------------------: |
| Global middleware added before stack creation |                                                               ✅ Yes |
| Route middleware added before stack creation  |                                                               ✅ Yes |
| Global middleware added after stack creation  |                                                                ❌ No |
| Route middleware changed after stack creation | ❌ No, unless the copied function objects themselves mutate behavior |
| Route record replaced after lookup            |                        ❌ Not for the already-looked-up route object |

### Example

```js
router.use(globalA);

router.ws('/ws', routeA, handlerA);

// During an upgrade, stack becomes:
[
  globalA,
  routeA
]
```

If another middleware is registered after that stack is copied, the active request continues with the copied stack.

> Note
> The stack array is copied, but middleware functions are still the same function references.

---

## 7. Route Table Mutation During Active Upgrades

Routes are stored in a `Map`.

```js
this.routes.set(path, {
  middleware,
  handler: connectionHandler
});
```

### Behavior

| Scenario                              | Result                                                  |
| ------------------------------------- | ------------------------------------------------------- |
| Route replaced before `_matchRoute()` | New route record is used.                               |
| Route replaced after `_matchRoute()`  | Current upgrade keeps the already-read route record.    |
| Route deleted before `_matchRoute()`  | Request is unmatched and receives `404`.                |
| Route deleted after `_matchRoute()`   | Current upgrade may still continue with the old record. |

### Operational guidance

Register routes during startup. Avoid mutating `router.routes` or re-registering routes during active traffic unless the application deliberately accepts race-like behavior across concurrent upgrades.

---

## 8. Option Mutation Semantics

`this.options` is a normal mutable object.

```js
this.options = {
  allowedOrigins: options.allowedOrigins || null,
  compress: options.compress || false,
  ...options
};
```

It is read during each upgrade:

```js
handleUpgrade(req, socket, head, this.options);
```

and then selected fields are read for connection creation:

```js
{
  heartbeatIntervalMs: this.options.heartbeatIntervalMs,
  outgoingHighWaterMark: this.options.outgoingHighWaterMark
}
```

### Behavior

| Mutation timing                                                  | Effect                                            |
| ---------------------------------------------------------------- | ------------------------------------------------- |
| Mutate `router.options` before an upgrade                        | Later upgrade sees changed options.               |
| Mutate `router.options` before `handleUpgrade()` is called       | That request sees changed handshake options.      |
| Mutate `router.options` after `WebSocketConnection` construction | Existing connection is not re-created by router.  |
| Mutate `router.options.allowedOrigins` array in place            | Later handshakes see the mutated array reference. |

### Safer pattern

Treat router options as startup configuration:

```js
const router = new ExpressSkin(server, {
  allowedOrigins: ['https://app.example.com'],
  compress: true,
  heartbeatIntervalMs: 30_000,
  outgoingHighWaterMark: 4 * 1024 * 1024
});
```

Avoid runtime mutation unless it is intentional and tested.

---

## 9. Middleware Return Values Are Ignored

Middleware is invoked like this:

```js
middleware(req, socket, head, next);
```

The returned value is not captured.

### Consequences

| Middleware style                                       | Router behavior                |
| ------------------------------------------------------ | ------------------------------ |
| Returns `undefined` and calls `next()`                 | ✅ Works                        |
| Returns a Promise and calls `next()` later             | ✅ Works if `next()` is called  |
| Returns a resolved Promise but never calls `next()`    | ❌ Chain stalls                 |
| Returns a rejected Promise but never calls `next(err)` | ❌ Router does not catch it     |
| Throws synchronously                                   | ✅ Caught by `_runMiddleware()` |

### Correct async bridge

```js
router.use((req, socket, head, next) => {
  verifyUpgrade(req)
    .then(() => next())
    .catch(next);
});
```

### Incorrect

```js
router.use(async (req, socket, head, next) => {
  await verifyUpgrade(req);
  // Missing next()
});
```

---

## 10. Duplicate `next()` Calls

`_runMiddleware()` does not guard against calling `next()` more than once.

### Source behavior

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

### Edge cases

| Middleware behavior                       | Possible result                                                                                                          |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Calls `next()` twice synchronously        | Later middleware may be skipped, duplicated, or the chain may resolve earlier than expected depending on stack position. |
| Calls `next()` and later `next(err)`      | The Promise may already be resolved; late rejection may be ignored by Promise settlement.                                |
| Calls `next(err)` twice                   | First rejection wins; later calls are ignored by Promise settlement.                                                     |
| Calls `next()` after socket was destroyed | Router may continue into handshake unless the middleware rejected instead.                                               |

### Safe wrapper pattern

```js
function onceMiddleware(fn) {
  return (req, socket, head, next) => {
    let called = false;

    fn(req, socket, head, (err) => {
      if (called) return;
      called = true;
      next(err);
    });
  };
}
```

> Note
> This guard is userland behavior. `ExpressSkin` does not include duplicate-`next()` protection.

---

## 11. Middleware Can Mutate `req`, `socket`, and `head`

Middleware receives the original objects:

```js
(req, socket, head, next)
```

The same objects are then passed into `handleUpgrade()` after middleware succeeds.

### Mutation effects

| Middleware mutation                             | Effect                                                                                                                                        |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `req.url = '/other'`                            | Does **not** affect route matching, because matching already happened. It can affect later handshake/handler behavior if they read `req.url`. |
| `req.headers.origin = ...`                      | Can affect handshake origin validation.                                                                                                       |
| `req.headers['sec-websocket-extensions'] = ...` | Can affect compression negotiation.                                                                                                           |
| `socket.destroy()` then `next()`                | Router may still attempt handshake on a destroyed socket.                                                                                     |
| `socket.write()` before `next()`                | Can corrupt the HTTP/WebSocket upgrade response.                                                                                              |
| Mutating `head` buffer contents                 | Can affect downstream connection handling because the same `head` reference is passed along.                                                  |

### Safe guidance

Middleware should inspect and annotate. Avoid mutating protocol-critical fields unless the application deliberately owns that behavior.

Good:

```js
router.use((req, socket, head, next) => {
  req.rawnodeContext = {
    requestId: crypto.randomUUID()
  };

  next();
});
```

Risky:

```js
router.use((req, socket, head, next) => {
  req.headers.origin = 'https://rewritten.example.com';
  next();
});
```

---

## 12. Socket State Edge Cases

### Middleware failure catch

On caught error, the router does:

```js
if (socket.writable) {
  const code = err.statusCode || 401;
  const msg = err.message || 'Unauthorized';
  socket.write(`HTTP/1.1 ${code} ${msg}\r\nConnection: close\r\n\r\n`);
  socket.destroy();
}
```

### Behavior table

| Socket state during caught error         | Router behavior                          |
| ---------------------------------------- | ---------------------------------------- |
| `socket.writable === true`               | Writes HTTP failure and destroys socket. |
| `socket.writable === false`              | Does nothing in catch block.             |
| `socket.write()` throws in catch block   | Not separately caught inside catch.      |
| `socket.destroy()` throws in catch block | Not separately caught inside catch.      |

### Difference from unmatched route

Unmatched route response does **not** check `socket.writable` first.

---

## 13. `handleUpgrade()` Throw vs Return `null`

The normal handshake failure boundary is:

```js
const extensions = handleUpgrade(req, socket, head, this.options);
if (extensions === null) return;
```

### Two different cases

| Handshake behavior                     | Router response                                                                                                                     |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `handleUpgrade()` returns `null`       | Router stops. Handshake dependency owns the failure response.                                                                       |
| `handleUpgrade()` throws synchronously | Router catch block handles it like middleware failure and may write `401 Unauthorized` unless the error has `statusCode`/`message`. |

### Operational implication

Handshake failures should normally be represented by `handleUpgrade()` returning `null` after writing its own response. A thrown handshake error enters the router’s generic HTTP failure path.

---

## 14. `WebSocketConnection` Constructor Throw

Connection construction is inside the `try` block:

```js
const ws = new WebSocketConnection(socket, head, extensions, {
  heartbeatIntervalMs: this.options.heartbeatIntervalMs,
  outgoingHighWaterMark: this.options.outgoingHighWaterMark
});
```

If the constructor throws synchronously, the router catch block runs.

### Edge behavior

| Stage                                                        | Status                                        |
| ------------------------------------------------------------ | --------------------------------------------- |
| Handshake may already have written `101 Switching Protocols` | ✅ Possible                                    |
| Router catch may attempt HTTP failure response               | ✅ If `socket.writable`                        |
| WebSocket close frame is not guaranteed                      | Depends on whether connection was constructed |
| Route handler is not called                                  | ✅ If constructor throws                       |

> Warning
> After the handshake succeeds, HTTP-style failure writes are no longer a clean WebSocket close sequence. Constructor failures should be rare and handled carefully in core connection code.

---

## 15. Route Handler Return Values and Async Errors

The route handler is invoked but not awaited:

```js
route.handler(ws, req);
```

### Behavior

| Handler behavior                      |                     Router catches it? |
| ------------------------------------- | -------------------------------------: |
| Synchronous throw during handler call | ✅ Yes, inside `_handleUpgrade()` catch |
| Returns `undefined`                   |                               ✅ Normal |
| Returns a value                       |                                Ignored |
| Returns a Promise that resolves       |                                Ignored |
| Returns a Promise that rejects        |                 ❌ Not caught by router |
| Emits error later from `ws`           |           ❌ Not caught by router catch |

### Safe async handler pattern

```js
router.ws('/ws/async', (ws, req) => {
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

### Avoid

```js
router.ws('/ws/async', async (ws, req) => {
  await initializeConnection(ws, req);
  ws.send('ready');
});
```

The returned Promise is not awaited by `ExpressSkin`.

---

## 16. Synchronous Handler Throw After Handshake

Because handler invocation is inside the `try`, synchronous handler errors are caught.

However, the handler is called after:

```txt
handleUpgrade()
new WebSocketConnection()
```

At that point, the socket may already be upgraded.

### Risk

The catch block writes an HTTP-style response:

```txt
HTTP/1.1 <code> <msg>
Connection: close
```

That response format is appropriate before a WebSocket handshake, but not after a successful `101 Switching Protocols`.

### Safer wrapper

```js
function safeHandler(handler) {
  return (ws, req) => {
    try {
      handler(ws, req);
    } catch {
      ws.close(1011, 'Internal Error');
    }
  };
}

router.ws('/ws/safe', safeHandler((ws, req) => {
  ws.send('connected');
}));
```

---

## 17. Anonymous Upgrade Listener Edge Case

The constructor registers an anonymous listener:

```js
this.server.on('upgrade', (req, socket, head) =>
  this._handleUpgrade(req, socket, head)
);
```

### Consequences

| Concern                                 | Behavior                              |
| --------------------------------------- | ------------------------------------- |
| Remove listener through instance method | ❌ No method exists                    |
| Reference listener from `router`        | ❌ Not stored                          |
| Repeated construction                   | Adds repeated listeners               |
| Hot reload                              | Can accumulate listeners              |
| Listener count diagnostics              | Use `server.listenerCount('upgrade')` |

### Safe guard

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

## 18. Multiple Upgrade Listener Edge Cases

Node servers can have multiple `upgrade` listeners. `ExpressSkin` does not coordinate with other listeners.

### Risk scenario

```js
const routerA = new ExpressSkin(server);
routerA.ws('/ws/a', handlerA);

const routerB = new ExpressSkin(server);
routerB.ws('/ws/b', handlerB);
```

If `routerA` receives `/ws/b` first, it has no matching route and may write `404 Not Found` and destroy the socket.

### Safer pattern

```js
const router = new ExpressSkin(server);

router.ws('/ws/a', handlerA);
router.ws('/ws/b', handlerB);
```

### Invariant

`ExpressSkin` is an upgrade owner, not a passive pass-through router.

---

## 19. Exact Path Edge Cases

Route matching is:

```js
const path = url.split('?')[0];
return this.routes.get(path);
```

### Edge table

| Registered route | Incoming URL |               Result |
| ---------------- | ------------ | -------------------: |
| `/ws`            | `/ws`        |              ✅ Match |
| `/ws`            | `/ws?x=1`    |              ✅ Match |
| `/ws`            | `/ws/`       |           ❌ No match |
| `/ws/`           | `/ws/`       |              ✅ Match |
| `/ws`            | `/WS`        |           ❌ No match |
| `/ws/*`          | `/ws/chat`   |           ❌ No match |
| `/ws/:room`      | `/ws/lobby`  |           ❌ No match |
| `/ws%2Fchat`     | `/ws/chat`   | ❌ No router decoding |

### Route key type

The source does not require `path` to be a string during registration. It stores whatever key is provided to `Map.set()`. Since `_matchRoute()` looks up a string path from `req.url.split('?')[0]`, non-string route keys generally will not match normal request paths.

---

## 20. Middleware Failure Message Edge Cases

The catch block derives:

```js
const code = err.statusCode || 401;
const msg = err.message || 'Unauthorized';
```

### Edge table

| Error object                                | Response status         |
| ------------------------------------------- | ----------------------- |
| `new Error('Forbidden')`                    | `401 Forbidden`         |
| `{ statusCode: 403, message: 'Forbidden' }` | `403 Forbidden`         |
| `{ statusCode: 0, message: 'Bad' }`         | `401 Bad`               |
| `{ statusCode: 500, message: '' }`          | `500 Unauthorized`      |
| `new Error('Token abc invalid')`            | `401 Token abc invalid` |

### Safe factory

```js
function upgradeError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}
```

Use fixed messages:

```js
next(upgradeError(401, 'Unauthorized'));
next(upgradeError(403, 'Forbidden'));
```

> Warning
> `new Error('Forbidden')` without `err.statusCode = 403` produces `401 Forbidden`, because the status code fallback is `401`.

---

## 21. `head` Buffer Boundary

The router receives `head` from the Node `upgrade` event and passes it along:

```js
this._handleUpgrade(req, socket, head)
```

Then:

```js
await this._runMiddleware(stack, req, socket, head);
const extensions = handleUpgrade(req, socket, head, this.options);
const ws = new WebSocketConnection(socket, head, extensions, ...);
```

### Router behavior

| `head` concern              | Router behavior |
| --------------------------- | --------------- |
| Validates `head` type       | ❌ No            |
| Reads bytes from `head`     | ❌ No            |
| Copies `head`               | ❌ No            |
| Passes `head` to middleware | ✅ Yes           |
| Passes `head` to handshake  | ✅ Yes           |
| Passes `head` to connection | ✅ Yes           |

### Guidance

Middleware should not consume or mutate `head` unless it intentionally controls upgrade-buffer behavior. The router does not protect downstream modules from `head` mutation.

---

## 22. Internal Method Coupling Risks

The following methods are callable at runtime but should be treated as internal:

```js
router._handleUpgrade(req, socket, head);
router._matchRoute(url);
router._runMiddleware(stack, req, socket, head);
```

### Coupling risks

| Internal method    | Risk                                                                |
| ------------------ | ------------------------------------------------------------------- |
| `_handleUpgrade()` | Requires correctly shaped Node upgrade objects and socket behavior. |
| `_matchRoute()`    | Assumes `url.split('?')` exists.                                    |
| `_runMiddleware()` | Exposes callback-only semantics and no duplicate-`next()` guard.    |

### Safe usage

Use internal methods for tests and diagnostics only when necessary. Prefer public setup:

```js
router.use(middleware);
router.ws('/ws', handler);
```

---

## 23. Edge-Case Testing Checklist

| Edge case                                      | Suggested test                                                  |
| ---------------------------------------------- | --------------------------------------------------------------- |
| Missing route                                  | Verify exact `404 Not Found` response.                          |
| Trailing slash mismatch                        | `/ws/` should not match `/ws`.                                  |
| Query stripping                                | `/ws?x=1` should match `/ws`.                                   |
| Middleware without `next()`                    | Verify request does not progress.                               |
| Middleware `next(err)`                         | Verify response status and message.                             |
| Middleware synchronous throw                   | Verify catch path writes failure response.                      |
| Async middleware rejection without `next(err)` | Verify router does not catch returned Promise.                  |
| Duplicate `next()`                             | Verify your wrapper prevents repeated advancement.              |
| Handler synchronous throw                      | Verify safe handler wrapper closes with WebSocket close logic.  |
| Multiple routers on one server                 | Verify listener count and path conflict behavior.               |
| Runtime option mutation                        | Verify later upgrades observe changed options only if intended. |
| Route replacement                              | Verify new upgrades use new route handler.                      |

---

## 24. Edge-Case Hardening Checklist

| Risk                                | Hardening pattern                                                  |
| ----------------------------------- | ------------------------------------------------------------------ |
| Invalid route registration          | Wrap `ws()` with `safeWs()`.                                       |
| Invalid middleware registration     | Wrap `use()` with `safeUse()`.                                     |
| Async middleware stalls             | Use promise-to-`next()` bridge.                                    |
| Duplicate `next()`                  | Wrap middleware with one-shot guard.                               |
| Sensitive error messages            | Use fixed error factory.                                           |
| Handler synchronous throws          | Wrap handlers with `safeHandler()`.                                |
| Repeated router construction        | Use lifecycle guard.                                               |
| Route table mutation during traffic | Register routes during startup only.                               |
| Option mutation during traffic      | Treat options as immutable startup config.                         |
| Multiple upgrade listeners          | Use one router per server or separate servers.                     |
| Unmatched route observability       | Add safe server-level logging that does not write/destroy sockets. |

---

## 25. Source-Derived Non-Guarantees

The module does **not** guarantee:

| Non-guarantee                          | Reason                                                |
| -------------------------------------- | ----------------------------------------------------- |
| `req.url` validation                   | `_matchRoute()` assumes `.split()` exists.            |
| Socket write safety on unmatched route | No `socket.writable` check before unmatched `404`.    |
| Middleware timeout                     | No timer or deadline exists.                          |
| Duplicate `next()` protection          | `next` has no `called` guard.                         |
| Promise-aware middleware               | Return values are ignored.                            |
| Handler Promise handling               | `route.handler()` return value is ignored.            |
| Stable direct mutation of `routes`     | It is internal state.                                 |
| Stable direct mutation of `options`    | It is publicly reachable but not validated or frozen. |
| Listener teardown                      | No teardown API is implemented.                       |
| Passive routing                        | Unmatched routes are actively rejected.               |

---

## 26. Chapter 12 Key Guarantees

✅ Confirmed:

* Route matching happens before the router’s `try/catch`.
* `_matchRoute()` assumes `req.url` supports `.split('?')`.
* Unmatched route response writes `HTTP/1.1 404 Not Found` without first checking `socket.writable`.
* Middleware stack is copied per matched upgrade.
* Middleware functions are callback-driven and return values are ignored.
* Duplicate `next()` calls are not guarded.
* Middleware can mutate `req`, `socket`, and `head`; the router does not prevent it.
* `handleUpgrade()` returning `null` stops the router without connection creation.
* `handleUpgrade()` throwing synchronously enters the router catch path.
* `WebSocketConnection` construction is inside the router `try/catch`.
* Route handler synchronous throws are caught, but handler return values and rejected Promises are ignored.
* `this.options` is mutable and read during each upgrade.
* The anonymous upgrade listener cannot be removed through a native router method.
* Multiple router instances on one server create multiple upgrade listeners.

❌ Not implemented in this module:

* Input validation for `req`, `socket`, `head`, route paths, middleware, or handlers.
* Socket writability check before unmatched-route `404`.
* Middleware timeout.
* Duplicate-`next()` protection.
* Promise-aware middleware.
* Async handler awaiting.
* Frozen or immutable options.
* Route table mutation guard.
* Passive routing.
* Native teardown.
* Listener conflict coordination.

⚠️ Needs verification outside this file:

* Whether higher-level wrappers validate route registration.
* Whether deployment code prevents duplicate router construction.
* Whether package-level tests cover malformed internal calls.
* Whether core connection behavior handles post-handshake constructor or handler edge cases differently in surrounding integrations.

---

Reply: “Begin Chapter 13” to continue.
