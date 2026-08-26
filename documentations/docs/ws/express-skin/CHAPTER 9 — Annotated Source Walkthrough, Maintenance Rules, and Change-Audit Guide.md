# **RawNode WebSocket — src/ws/skins/router/index.js Documentation**

## **CHAPTER 9 — Annotated Source Walkthrough, Maintenance Rules, and Change-Audit Guide**

## *(Production-Grade, Enterprise-Level Documentation)*

## 1. Chapter Summary

This chapter provides a maintainer-focused walkthrough of `src/ws/skins/router/index.js`. It explains how each source block contributes to the router skin’s behavior, what changes would affect public documentation, and how to audit future edits without accidentally inventing unsupported features. The module remains a small Node/server-side routing skin around three facts: it listens for HTTP `upgrade`, routes by exact path, and delegates successful upgrades to `handleUpgrade()` plus `WebSocketConnection`. 

---

## 2. Source Map

The module has one export and three imports:

```js
import { EventEmitter } from 'node:events';
import { handleUpgrade } from '../../core/handshake.js';
import { WebSocketConnection } from '../../core/connection.js';

export class ExpressSkin extends EventEmitter { ... }
```

| Source element        | Role                                                                                      |
| --------------------- | ----------------------------------------------------------------------------------------- |
| `EventEmitter`        | Gives `ExpressSkin` inherited emitter methods, although this file emits no custom events. |
| `handleUpgrade`       | Performs RFC 6455 HTTP Upgrade validation and response writing after middleware passes.   |
| `WebSocketConnection` | Owns the upgraded socket lifecycle after a successful handshake.                          |
| `ExpressSkin`         | The only public export from this module.                                                  |

> Note
> Importing `EventEmitter` does not imply that the router emits `connection`, `error`, or `close` events. The source file does not call `this.emit()`.

---

## 3. Constructor Walkthrough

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

  this.server.on('upgrade', (req, socket, head) => this._handleUpgrade(req, socket, head));
}
```

### Behavior map

| Line group                       | Behavior                                | Documentation impact               |
| -------------------------------- | --------------------------------------- | ---------------------------------- |
| `super()`                        | Initializes `EventEmitter`.             | Class extends `EventEmitter`.      |
| `this.server = httpServer`       | Stores caller-provided server object.   | Server is externally owned.        |
| `this.options = ...`             | Creates merged option object.           | Options are stored and forwarded.  |
| `this.routes = new Map()`        | Creates exact path route table.         | No route params or wildcards.      |
| `this.globalMiddleware = []`     | Creates ordered global middleware list. | Middleware order is deterministic. |
| `this.server.on('upgrade', ...)` | Registers upgrade listener immediately. | Constructor has side effects.      |

### Maintainer rule

Changing the constructor affects the highest-risk documentation sections because it controls lifecycle, options, route state, middleware state, and server listener registration.

---

## 4. Option Merge Audit

The exact merge expression is:

```js
this.options = {
  allowedOrigins: options.allowedOrigins || null,
  compress: options.compress || false,
  ...options
};
```

### Confirmed behavior

| Input                            | Result                                               |
| -------------------------------- | ---------------------------------------------------- |
| `options.allowedOrigins` omitted | `allowedOrigins` fallback starts as `null`.          |
| `options.compress` omitted       | `compress` fallback starts as `false`.               |
| Extra options present            | Preserved by `...options`.                           |
| `heartbeatIntervalMs` present    | Preserved and later passed to `WebSocketConnection`. |
| `outgoingHighWaterMark` present  | Preserved and later passed to `WebSocketConnection`. |

### Important subtlety

Because `...options` comes last, a caller-provided property can override earlier fallback values.

```js
const router = new ExpressSkin(server, {
  allowedOrigins: [],
  compress: false
});
```

The final `router.options` still contains the caller’s fields from `...options`.

> Warning
> Do not document type validation here. The router does not validate `allowedOrigins`, `compress`, `heartbeatIntervalMs`, `outgoingHighWaterMark`, or extra options.

---

## 5. Upgrade Listener Audit

The listener is registered as an inline arrow function:

```js
this.server.on('upgrade', (req, socket, head) => this._handleUpgrade(req, socket, head));
```

### Confirmed behavior

| Behavior                                           |            Status |
| -------------------------------------------------- | ----------------: |
| Listener is added during construction              |       ✅ Confirmed |
| Listener receives `(req, socket, head)`            |       ✅ Confirmed |
| Listener calls `_handleUpgrade(req, socket, head)` |       ✅ Confirmed |
| Listener reference is stored for removal           | ❌ Not implemented |
| Router exposes `close()` or `dispose()`            | ❌ Not implemented |
| Listener return value is used                      |        ❌ Not used |

### Maintenance implication

If a future version stores the listener:

```js
this._upgradeListener = (req, socket, head) => this._handleUpgrade(req, socket, head);
this.server.on('upgrade', this._upgradeListener);
```

Then documentation should be updated only if a removal method is also implemented. A stored private listener alone is not a public cleanup API.

---

## 6. `use(fn)` Walkthrough

### Source behavior

```js
use(fn) {
  this.globalMiddleware.push(fn);
}
```

### Confirmed behavior

| Aspect               | Behavior                           |
| -------------------- | ---------------------------------- |
| Parameter validation | None                               |
| Storage              | Appends to `this.globalMiddleware` |
| Order                | Registration order                 |
| Return value         | `undefined`                        |
| Chainability         | Not supported by source            |
| Middleware shape     | Enforced only by later invocation  |

### Maintainer rule

If `use(fn)` is changed to return `this`, documentation must be updated because all previous chapters state it is not chainable.

Possible future source change:

```js
use(fn) {
  this.globalMiddleware.push(fn);
  return this;
}
```

Documentation impact:

| Section to update | Why                                                           |
| ----------------- | ------------------------------------------------------------- |
| API reference     | Return value changes.                                         |
| Recipes           | Chained setup becomes valid.                                  |
| FAQ               | Current “not chainable” answer becomes wrong.                 |
| Troubleshooting   | `router.use(...).ws is not a function` would no longer apply. |

---

## 7. `ws(path, ...handlers)` Walkthrough

### Source behavior

```js
ws(path, ...handlers) {
  const connectionHandler = handlers.pop();
  const middleware = handlers;

  this.routes.set(path, {
    middleware,
    handler: connectionHandler
  });
}
```

### Confirmed behavior

| Aspect                  | Behavior                        |
| ----------------------- | ------------------------------- |
| Route key               | Exact `path` argument           |
| Handler split           | Final handler is popped         |
| Route middleware        | Remaining handlers              |
| Storage                 | `this.routes.set(path, record)` |
| Duplicate path behavior | Replaces previous record        |
| Return value            | `undefined`                     |
| Validation              | None                            |

### Route record shape

```js
{
  middleware,
  handler: connectionHandler
}
```

### Maintainer warning

The router does not validate:

```js
router.ws('/ws');
router.ws('/ws', null);
router.ws('/ws', 'not-a-function');
```

Those calls are not rejected during registration. Any failure happens later when middleware or handler invocation occurs.

> Warning
> Do not document route registration as safe or validated unless the source adds explicit checks.

---

## 8. `_handleUpgrade()` Walkthrough

`_handleUpgrade()` is the behavioral center of the module.

```js
async _handleUpgrade(req, socket, head) {
  const route = this._matchRoute(req.url);

  if (!route) {
    socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }

  const stack = [...this.globalMiddleware, ...route.middleware];

  try {
    await this._runMiddleware(stack, req, socket, head);

    const extensions = handleUpgrade(req, socket, head, this.options);
    if (extensions === null) return;

    const ws = new WebSocketConnection(socket, head, extensions, {
      heartbeatIntervalMs: this.options.heartbeatIntervalMs,
      outgoingHighWaterMark: this.options.outgoingHighWaterMark
    });

    route.handler(ws, req);
  } catch (err) {
    if (socket.writable) {
      const code = err.statusCode || 401;
      const msg = err.message || 'Unauthorized';
      socket.write(`HTTP/1.1 ${code} ${msg}\r\nConnection: close\r\n\r\n`);
      socket.destroy();
    }
  }
}
```

### Execution stages

| Stage                     | Source line group                    | Owner                                     |
| ------------------------- | ------------------------------------ | ----------------------------------------- |
| Match route               | `this._matchRoute(req.url)`          | Router                                    |
| Reject unmatched          | `404 Not Found` + `socket.destroy()` | Router                                    |
| Build middleware stack    | Spread global then route middleware  | Router                                    |
| Run middleware            | `await this._runMiddleware(...)`     | Router + user middleware                  |
| Run handshake             | `handleUpgrade(...)`                 | Handshake dependency                      |
| Stop on handshake failure | `if (extensions === null) return`    | Router boundary                           |
| Create connection         | `new WebSocketConnection(...)`       | Router creates, connection owns lifecycle |
| Invoke handler            | `route.handler(ws, req)`             | Application handler                       |
| Catch errors              | HTTP status from `err`               | Router                                    |

---

## 9. Route-Match Failure Audit

Unmatched route response is exact:

```txt
HTTP/1.1 404 Not Found
Connection: close
```

Source:

```js
socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
socket.destroy();
return;
```

### Confirmed behavior

| Behavior             |              Status |
| -------------------- | ------------------: |
| Writes HTTP response |         ✅ Confirmed |
| Status code          |               `404` |
| Status text          |         `Not Found` |
| Connection header    | `Connection: close` |
| Destroys socket      |         ✅ Confirmed |
| Runs middleware      |                ❌ No |
| Runs handshake       |                ❌ No |
| Emits router event   |                ❌ No |

### Maintenance rule

If this response changes, update every troubleshooting table and failure-semantics section.

---

## 10. Middleware Stack Audit

The stack is built with:

```js
const stack = [...this.globalMiddleware, ...route.middleware];
```

### Confirmed order

```txt
global middleware
global middleware
...
route middleware
route middleware
...
```

### Why this matters

Middleware order controls security and authorization behavior. If a future version changes the stack order, update:

| Documentation section | Current claim                                                                  |
| --------------------- | ------------------------------------------------------------------------------ |
| API reference         | Global middleware runs before route middleware.                                |
| Recipes               | Global logging/auth examples assume global-first order.                        |
| Security chapter      | Auth guidance assumes matched routes pass through middleware before handshake. |
| Troubleshooting       | Middleware ordering diagnostics assume global-first order.                     |
| Testing chapter       | Ordering tests expect global-first route-second execution.                     |

---

## 11. Handshake Boundary Audit

The handshake call is:

```js
const extensions = handleUpgrade(req, socket, head, this.options);
if (extensions === null) return;
```

### Confirmed router behavior

| Behavior                                        | Router does it? |
| ----------------------------------------------- | --------------: |
| Calls `handleUpgrade()` after middleware passes |           ✅ Yes |
| Passes `req`                                    |           ✅ Yes |
| Passes `socket`                                 |           ✅ Yes |
| Passes `head`                                   |           ✅ Yes |
| Passes full `this.options`                      |           ✅ Yes |
| Interprets `null` as failure                    |           ✅ Yes |
| Creates connection on non-`null` return         |           ✅ Yes |
| Validates WebSocket headers itself              |            ❌ No |

### Dependency behavior

`handleUpgrade()` validates the HTTP Upgrade shape, strict WebSocket version `13`, optional `allowedOrigins`, and optional `permessage-deflate` negotiation. It returns a negotiated extension string or `null` on failure. 

> Note
> The router’s only handshake decision is whether to call the handshake dependency and whether to stop when it returns `null`.

---

## 12. Connection Construction Audit

The connection is constructed as:

```js
const ws = new WebSocketConnection(socket, head, extensions, {
  heartbeatIntervalMs: this.options.heartbeatIntervalMs,
  outgoingHighWaterMark: this.options.outgoingHighWaterMark
});
```

### Explicit connection inputs

| Constructor argument            | Source                               |
| ------------------------------- | ------------------------------------ |
| `socket`                        | HTTP upgrade socket                  |
| `head`                          | HTTP upgrade leftover bytes          |
| `extensions`                    | Return value from `handleUpgrade()`  |
| `options.heartbeatIntervalMs`   | `this.options.heartbeatIntervalMs`   |
| `options.outgoingHighWaterMark` | `this.options.outgoingHighWaterMark` |

### Not explicitly passed

| Option           | Router behavior                                                                   |
| ---------------- | --------------------------------------------------------------------------------- |
| `allowedOrigins` | Only forwarded to handshake.                                                      |
| `compress`       | Only forwarded to handshake; negotiated extension string is passed to connection. |
| Extra options    | Forwarded to handshake, not explicitly passed to connection.                      |

`WebSocketConnection` owns frame parsing, heartbeat, close lifecycle, compression state from negotiated extensions, outbound queueing, and backpressure behavior. 

---

## 13. Handler Invocation Audit

The route handler is invoked as:

```js
route.handler(ws, req);
```

### Confirmed handler shape

```js
(ws, req) => void
```

| Parameter | Meaning                        |
| --------- | ------------------------------ |
| `ws`      | Core `WebSocketConnection`.    |
| `req`     | Original HTTP upgrade request. |

### Maintenance rule

If future source changes handler invocation to include more arguments:

```js
route.handler(ws, req, routeParams);
```

then update:

| Affected area              | Why                                    |
| -------------------------- | -------------------------------------- |
| API reference              | Handler signature changes.             |
| Recipes                    | Examples can use new argument.         |
| “Not implemented” sections | Route params might become supported.   |
| FAQ                        | Current “no params” answer may change. |

Until source changes, do not document additional handler arguments.

---

## 14. Error Catch Audit

The catch block is:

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

### Confirmed behavior

| Error source                                               |            Caught? | Notes                                     |
| ---------------------------------------------------------- | -----------------: | ----------------------------------------- |
| Middleware calls `next(err)`                               |              ✅ Yes | `_runMiddleware()` rejects.               |
| Middleware throws synchronously                            |              ✅ Yes | `_runMiddleware()` rejects.               |
| `handleUpgrade()` throws synchronously                     |              ✅ Yes | Inside `try`.                             |
| `WebSocketConnection` constructor throws synchronously     |              ✅ Yes | Inside `try`.                             |
| Route handler throws synchronously                         |              ✅ Yes | Inside `try`.                             |
| Async errors inside route handler after return             |               ❌ No | Handler must manage its own async errors. |
| Errors emitted by `WebSocketConnection` after construction | ❌ Not router catch | Connection/EventEmitter lifecycle.        |

### Response derivation

| Error property   | Used for                                     |
| ---------------- | -------------------------------------------- |
| `err.statusCode` | HTTP status code, fallback `401`.            |
| `err.message`    | HTTP status text, fallback `'Unauthorized'`. |

> Warning
> `err.message` is inserted directly into the HTTP status line. Middleware should use short fixed messages.

---

## 15. `_matchRoute(url)` Walkthrough

### Source behavior

```js
_matchRoute(url) {
  const path = url.split('?')[0];
  return this.routes.get(path);
}
```

### Confirmed behavior

| Input URL         | Path used for lookup |
| ----------------- | -------------------- |
| `/ws`             | `/ws`                |
| `/ws?x=1`         | `/ws`                |
| `/ws/`            | `/ws/`               |
| `/WS`             | `/WS`                |
| `/ws/chat?room=a` | `/ws/chat`           |

### Not implemented

| Feature                   | Why                                         |
| ------------------------- | ------------------------------------------- |
| Route params              | No parser; direct string key lookup.        |
| Wildcards                 | `*` has no special handling.                |
| Regex                     | `Map.get()` only.                           |
| Path normalization        | No normalization call.                      |
| Case-insensitive matching | Native string lookup is case-sensitive.     |
| URL decoding              | No `decodeURIComponent()` or `URL` parsing. |

### Maintainer rule

Any change to `_matchRoute()` has broad documentation impact. For example, replacing it with `new URL()` parsing may change invalid URL behavior and path normalization behavior.

---

## 16. `_runMiddleware()` Walkthrough

### Source behavior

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

### Confirmed behavior

| Aspect                           | Behavior                                 |
| -------------------------------- | ---------------------------------------- |
| Return type                      | `Promise<void>`                          |
| Completion mechanism             | Callback-style `next()`                  |
| Error mechanism                  | `next(err)` or synchronous throw         |
| Middleware arguments             | `(req, socket, head, next)`              |
| Async function support           | Only if it calls `next()` or `next(err)` |
| Returned Promise from middleware | Not awaited                              |
| Empty stack                      | Resolves immediately                     |

### Important limitation

This middleware stalls:

```js
router.use(async (req, socket, head, next) => {
  await verify(req);
});
```

This middleware completes:

```js
router.use((req, socket, head, next) => {
  verify(req).then(() => next()).catch(next);
});
```

---

## 17. Public API Stability Checklist

When maintaining this module, treat these as the stable source-derived surface unless the package-level entrypoint says otherwise.

| API                                | Current behavior           | Stable documentation claim             |
| ---------------------------------- | -------------------------- | -------------------------------------- |
| `ExpressSkin`                      | Exported class             | Public export from this file.          |
| `new ExpressSkin(server, options)` | Registers upgrade listener | Constructor has immediate side effect. |
| `use(fn)`                          | Appends global middleware  | Public method, not chainable.          |
| `ws(path, ...handlers)`            | Registers route            | Public method, not chainable.          |

### Internal but behavior-critical

| Internal member    | Why it matters                                   |
| ------------------ | ------------------------------------------------ |
| `_handleUpgrade()` | Defines failure and delegation behavior.         |
| `_matchRoute()`    | Defines exact path semantics.                    |
| `_runMiddleware()` | Defines callback-style middleware semantics.     |
| `routes`           | Stores route map.                                |
| `globalMiddleware` | Stores middleware stack.                         |
| `options`          | Forwarded to handshake and partly to connection. |

> Warning
> Publicly reachable JavaScript properties are not automatically stable APIs. This documentation treats `routes`, `globalMiddleware`, and `_` methods as important internals, not public extension points.

---

## 18. Documentation Update Triggers

Use this table when reviewing a source diff.

| Source change                                       | Documentation sections to update                |
| --------------------------------------------------- | ----------------------------------------------- |
| Constructor no longer attaches listener immediately | Lifecycle, quick start, compatibility, testing. |
| Constructor stores listener for removal             | Lifecycle and cleanup sections.                 |
| New `close()` or `dispose()` method                 | API reference, cleanup, FAQ, testing.           |
| `use()` returns `this`                              | API reference, recipes, FAQ, troubleshooting.   |
| `ws()` returns `this`                               | API reference, recipes, FAQ, troubleshooting.   |
| `ws()` validates handler types                      | API reference and troubleshooting.              |
| Route matching supports params                      | Mental model, API reference, recipes, FAQ.      |
| Route matching supports wildcard/regex              | Mental model, route tables, troubleshooting.    |
| Middleware runner awaits promises                   | Middleware docs, recipes, testing.              |
| Middleware shape changes                            | API reference, recipes, troubleshooting.        |
| Unmatched response changes                          | Failure semantics and troubleshooting.          |
| Error response format changes                       | Security and middleware failure docs.           |
| Additional connection options are forwarded         | Options deep dive and connection integration.   |
| Router emits custom events                          | Events table and API reference.                 |
| Handler receives extra arguments                    | Handler API and recipes.                        |

---

## 19. Pull Request Review Checklist

Before accepting changes to this module, verify:

| Check               | Question                                                         |
| ------------------- | ---------------------------------------------------------------- |
| Export surface      | Is `ExpressSkin` still the only export?                          |
| Listener lifecycle  | Does construction still mutate the server?                       |
| Route matching      | Is matching still exact after query stripping?                   |
| Middleware order    | Are global middleware still before route middleware?             |
| Middleware style    | Is middleware still callback-based?                              |
| Error handling      | Are `statusCode` and `message` still used the same way?          |
| Handshake boundary  | Is the full options object still passed to `handleUpgrade()`?    |
| Connection boundary | Are connection options still only heartbeat and high-water mark? |
| Handler shape       | Is the route handler still called as `(ws, req)`?                |
| Cleanup             | Was a new teardown API added or still absent?                    |
| Events              | Does the router emit custom events now?                          |
| Tests               | Do unit and integration tests reflect source behavior?           |

---

## 20. Safe Refactor Patterns

### 20.1 Safe: formatting only

Changing spacing does not affect behavior:

```js
export class ExpressSkin extends EventEmitter {
```

Current source has extra spacing:

```js
export class ExpressSkin  extends EventEmitter{
```

This formatting difference has no runtime effect.

---

### 20.2 Safe with docs update: chainable methods

Changing:

```js
use(fn) {
  this.globalMiddleware.push(fn);
}
```

To:

```js
use(fn) {
  this.globalMiddleware.push(fn);
  return this;
}
```

is a small implementation change but a public API change. Update the documentation.

---

### 20.3 Risky: making middleware promise-aware

Changing `_runMiddleware()` to await middleware return values would improve async ergonomics but change failure and hang behavior.

Current callback-style behavior:

```js
middleware(req, socket, head, next);
```

Potential promise-aware behavior:

```js
const result = middleware(req, socket, head, next);
if (result && typeof result.then === 'function') await result;
```

If implemented, update:

* middleware API
* recipes
* troubleshooting
* tests
* compatibility notes

---

### 20.4 Risky: adding route params

Adding route params would fundamentally change route matching.

Current behavior:

```js
this.routes.get(path);
```

A param matcher would need to define:

| New concern              | Required documentation            |
| ------------------------ | --------------------------------- |
| Param syntax             | Example: `:id`, `{id}`, or other. |
| Matching priority        | Exact routes vs param routes.     |
| Handler shape            | Where params are exposed.         |
| URL decoding             | Whether params are decoded.       |
| Duplicate route behavior | How conflicts are handled.        |

Do not document params until source implements them.

---

## 21. Code/Comment Consistency Audit

The module contains two comments that affect integration expectations.

### Comment 1

```js
// IMPORTANT: pass router options into handshake (origins + compression negotiation)
```

Confirmed by code:

```js
const extensions = handleUpgrade(req, socket, head, this.options);
```

### Comment 2

```js
// Optional: pass perf knobs into connection (does not break old ctor usage)
```

Confirmed by code:

```js
const ws = new WebSocketConnection(socket, head, extensions, {
  heartbeatIntervalMs: this.options.heartbeatIntervalMs,
  outgoingHighWaterMark: this.options.outgoingHighWaterMark
});
```

### Current finding

No code/comment mismatch is visible in this module.

---

## 22. Source-Level Security Audit

| Security-relevant behavior                 | Source proof                                    | Risk boundary                              |
| ------------------------------------------ | ----------------------------------------------- | ------------------------------------------ |
| Unmatched routes are closed                | `404` write + `socket.destroy()`                | No middleware logging for unmatched paths. |
| Middleware can reject before handshake     | `_runMiddleware()` before `handleUpgrade()`     | Middleware must be correct and bounded.    |
| Middleware status text uses `err.message`  | Catch block template literal                    | Avoid sensitive or untrusted messages.     |
| Origin allowlist is forwarded              | Full `this.options` passed to `handleUpgrade()` | Origin validation is delegated.            |
| Compression is forwarded                   | Full `this.options` passed to `handleUpgrade()` | Compression processing is delegated.       |
| Socket is destroyed after middleware error | Catch block calls `socket.destroy()`            | Only inside `socket.writable` branch.      |
| No built-in authentication                 | No auth/session code                            | Use middleware.                            |

---

## 23. Source-Level Performance Audit

| Performance area     | Source behavior                                                             |
| -------------------- | --------------------------------------------------------------------------- |
| Route lookup         | `Map.get()` after query split.                                              |
| Middleware stack     | New array created per matched upgrade.                                      |
| Middleware execution | One function call per middleware.                                           |
| Handshake            | Delegated after middleware.                                                 |
| Connection creation  | One `WebSocketConnection` per successful upgrade.                           |
| Backpressure         | Not implemented by router; option forwarded.                                |
| Compression          | Not implemented by router; option forwarded.                                |
| Cleanup              | Router destroys rejected sockets; upgraded lifecycle belongs to connection. |

### Maintainer note

Route matching is intentionally simple and fast. Adding path patterns, wildcard matching, or middleware for unmatched paths would increase behavior surface and should be documented as a feature, not treated as a transparent refactor.

---

## 24. Source-Level Compatibility Audit

| Compatibility point     | Current source                                 |
| ----------------------- | ---------------------------------------------- |
| Node/server-only        | Uses `node:events` and server `upgrade` event. |
| Express dependency      | None.                                          |
| HTTP server requirement | Must support `.on('upgrade', fn)`.             |
| Browser support         | Not applicable.                                |
| TLS support             | External to this module.                       |
| Reverse proxy behavior  | External to this module.                       |
| Minimum Node.js version | Not declared in this module.                   |

> Note
> The exact minimum Node.js version is not declared in this module. Verify compatibility against package metadata or the deployment environment.

---

## 25. Maintenance Regression Tests to Keep

Keep these tests aligned with source behavior:

| Test                                                          | Why                                |
| ------------------------------------------------------------- | ---------------------------------- |
| Constructor adds one `upgrade` listener                       | Protects lifecycle behavior.       |
| `use()` returns `undefined`                                   | Protects non-chainable API docs.   |
| `ws()` returns `undefined`                                    | Protects non-chainable API docs.   |
| Duplicate `ws()` path replaces route                          | Protects `Map.set()` behavior.     |
| `_matchRoute('/x?q=1')` matches `/x`                          | Protects query-stripping behavior. |
| `_matchRoute('/x/')` does not match `/x`                      | Protects exact matching.           |
| Unmatched route writes exact `404`                            | Protects failure docs.             |
| Global middleware runs before route middleware                | Protects auth/logging order.       |
| Middleware `next(err)` writes status from error               | Protects failure docs.             |
| Async middleware without `next()` does not complete           | Protects callback-only docs.       |
| Invalid handshake after route match returns handshake failure | Protects dependency boundary.      |
| Valid upgrade reaches handler                                 | Protects full integration path.    |

---

## 26. “Do Not Document Unless Source Changes” List

Avoid adding these claims unless future code proves them:

| Claim                                 | Current status            |
| ------------------------------------- | ------------------------- |
| `router.close()` exists               | ❌ Not implemented         |
| `router.dispose()` exists             | ❌ Not implemented         |
| `router.on('connection')` fires       | ❌ Not emitted             |
| `use()` is chainable                  | ❌ Not implemented         |
| `ws()` is chainable                   | ❌ Not implemented         |
| Async middleware promises are awaited | ❌ Not implemented         |
| Route params are supported            | ❌ Not implemented         |
| Wildcards are supported               | ❌ Not implemented         |
| Regex route matching is supported     | ❌ Not implemented         |
| Built-in auth exists                  | ❌ Not implemented         |
| Express app object is sufficient      | ❌ Not proven              |
| Router parses frames                  | ❌ Delegated to connection |
| Router sends JSON event packets       | ❌ Not implemented         |
| Router manages rooms                  | ❌ Not implemented         |
| Router supports namespaces            | ❌ Not implemented         |
| Router relays Redis broadcasts        | ❌ Not implemented         |
| Router performs WebRTC signaling      | ❌ Not implemented         |

---

## 27. Maintainer Summary

`ExpressSkin` is intentionally small. Its complete implementation can be understood as:

```txt
constructor
  └─ attach HTTP upgrade listener

use(fn)
  └─ append global middleware

ws(path, ...handlers)
  └─ store route middleware and final handler

_handleUpgrade(req, socket, head)
  ├─ exact route match
  ├─ 404 unmatched sockets
  ├─ run middleware
  ├─ delegate handshake
  ├─ create WebSocketConnection
  └─ call route handler

_matchRoute(url)
  └─ strip query string, Map.get(path)

_runMiddleware(...)
  └─ callback-style next() chain
```

Any future change that makes the router more than this—params, wildcard routing, promise-aware middleware, custom events, teardown, built-in auth, or richer handler arguments—must be treated as a public behavior change and reflected throughout the documentation.

---

## 28. Chapter 9 Key Guarantees

✅ Confirmed:

* The source imports `EventEmitter`, `handleUpgrade`, and `WebSocketConnection`.
* `ExpressSkin` is the only export from this module.
* The constructor attaches an anonymous `upgrade` listener immediately.
* `options` is merged with `allowedOrigins`, `compress`, and caller-provided fields.
* `routes` is a `Map`.
* `globalMiddleware` is an array.
* `use(fn)` appends middleware and returns `undefined`.
* `ws(path, ...handlers)` pops the final handler and stores remaining route middleware.
* `_handleUpgrade()` owns route failure, middleware execution, handshake delegation, connection construction, and handler invocation.
* `_matchRoute()` uses `url.split('?')[0]`.
* `_runMiddleware()` is callback-style and does not await returned promises.
* Middleware failure responses use `err.statusCode || 401` and `err.message || 'Unauthorized'`.
* No teardown method, custom router event, route params, wildcard matching, or built-in authentication exists in this file.

⚠️ Needs verification outside this file:

* Package-level stability promises.
* Minimum Node.js version.
* Whether higher-level wrappers manage router lifecycle.
* Whether downstream code intentionally mutates `routes`, `options`, or `globalMiddleware`.

---

Reply: “Begin Chapter 10” to continue.
