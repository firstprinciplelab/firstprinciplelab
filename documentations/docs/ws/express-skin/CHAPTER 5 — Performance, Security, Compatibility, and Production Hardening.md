# **RawNode WebSocket — src/ws/skins/router/index.js Documentation**

## **CHAPTER 5 — Performance, Security, Compatibility, and Production Hardening**

## *(Production-Grade, Enterprise-Level Documentation)*

## 1. Chapter Summary

This chapter documents production operation concerns for `ExpressSkin`: performance characteristics, middleware cost, route lookup behavior, security boundaries, compatibility assumptions, and hardening patterns. `ExpressSkin` is a thin Node/server-side routing layer. It does not parse frames, implement authentication, manage rooms, emit event packets, or perform compression itself; it matches upgrade paths, runs middleware, forwards options into `handleUpgrade()`, creates `WebSocketConnection`, and calls the route handler. 

---

## 2. Performance Model

`ExpressSkin` has a small runtime footprint per upgrade request.

```txt
Upgrade request cost
  =
  route path split
  + Map lookup
  + middleware chain execution
  + handshake delegation
  + WebSocketConnection construction
```

The router’s own work is mostly synchronous until middleware is awaited. Long-running work usually comes from user middleware, the handshake dependency, or the connection layer.

---

## 3. Route Lookup Performance

Route matching is implemented as:

```js
_matchRoute(url) {
  const path = url.split('?')[0];
  return this.routes.get(path);
}
```

### Behavior

| Operation               |              Cost profile | Notes                                                 |
| ----------------------- | ------------------------: | ----------------------------------------------------- |
| `url.split('?')[0]`     |      Linear in URL length | Only query stripping is performed.                    |
| `this.routes.get(path)` | Average O(1) `Map` lookup | Exact string key lookup.                              |
| Route params/wildcards  |            Not applicable | No matcher tree, regex engine, or path parser exists. |

### Implications

The route lookup path is fast and deterministic because it avoids pattern matching.

```txt
/ws/chat?room=lobby
  │
  ├─ split on "?"
  ▼
/ws/chat
  │
  ├─ Map.get('/ws/chat')
  ▼
route record or undefined
```

> Tip
> Keep route keys exact and simple. If your application needs dynamic routing, parse dynamic values from `req.url` in middleware or the route handler.

---

## 4. Middleware Performance

Middleware execution is linear in the number of middleware functions.

```js
const stack = [...this.globalMiddleware, ...route.middleware];
await this._runMiddleware(stack, req, socket, head);
```

### Cost profile

| Middleware source |             Execution order |                                      Cost |
| ----------------- | --------------------------: | ----------------------------------------: |
| Global middleware |                       First | One call per registered global middleware |
| Route middleware  |                      Second |       One call per route-level middleware |
| Handshake         | After all middleware passes |            Delegated to `handleUpgrade()` |

### Middleware runner

```js
middleware(req, socket, head, next);
```

The middleware runner does not await returned promises. It only continues when `next()` is called or rejects when `next(err)` is called.

### Performance risk

A slow middleware delays the WebSocket handshake while the raw socket remains open.

```txt
client socket open
  │
  ├─ route matched
  ├─ middleware running
  ├─ handshake not yet accepted
  └─ socket waits
```

> Warning
> Avoid expensive database calls, long CPU work, or blocking operations in router middleware unless your application intentionally wants to delay the upgrade.

---

## 5. Middleware Stack Allocation

For each matched upgrade request, the router creates a new stack array:

```js
const stack = [...this.globalMiddleware, ...route.middleware];
```

This is predictable and isolates the currently running request from later route/global middleware additions.

### Operational impact

| Behavior                                                    | Impact                                |
| ----------------------------------------------------------- | ------------------------------------- |
| Stack is copied per upgrade                                 | Small allocation per matched request  |
| Middleware arrays are not cloned deeply                     | Function references are reused        |
| Later middleware registration does not modify current stack | Current upgrade sees the copied stack |

> Tip
> Register middleware and routes during server startup. Avoid mutating router middleware in hot request paths.

---

## 6. Handshake Delegation Cost

The router delegates protocol validation to:

```js
const extensions = handleUpgrade(req, socket, head, this.options);
```

The router forwards the full `this.options` object, including `allowedOrigins`, `compress`, and any extra fields. The actual work of validating HTTP method, headers, WebSocket version, origin, and extension negotiation belongs to the handshake dependency.

### Router-level cost

| Concern                                       |    Router cost | Owner             |
| --------------------------------------------- | -------------: | ----------------- |
| Origin allowlist lookup                       | None in router | `handleUpgrade()` |
| `Sec-WebSocket-Accept` computation            | None in router | `handleUpgrade()` |
| Version validation                            | None in router | `handleUpgrade()` |
| Compression negotiation                       | None in router | `handleUpgrade()` |
| Failure response writing for handshake errors | None in router | `handleUpgrade()` |

---

## 7. Connection Construction Cost

When the handshake succeeds, the router constructs:

```js
const ws = new WebSocketConnection(socket, head, extensions, {
  heartbeatIntervalMs: this.options.heartbeatIntervalMs,
  outgoingHighWaterMark: this.options.outgoingHighWaterMark
});
```

### Router responsibilities

| Responsibility                   |      Implemented by router? |
| -------------------------------- | --------------------------: |
| Construct core connection        |                       ✅ Yes |
| Pass negotiated extension string |                       ✅ Yes |
| Pass heartbeat interval option   |                       ✅ Yes |
| Pass outgoing high-water option  |                       ✅ Yes |
| Register frame parser listeners  | ❌ No, connection dependency |
| Start heartbeat timer            | ❌ No, connection dependency |
| Manage outbound queue            | ❌ No, connection dependency |

### Performance implication

Every successful upgrade creates a `WebSocketConnection`. The cost and lifecycle of frame parsing, heartbeat timers, compression, close handling, and outbound backpressure are owned by the core connection module, not by the router.

---

## 8. Backpressure Behavior

`ExpressSkin` does not maintain an outbound queue. It only forwards this option:

```js
outgoingHighWaterMark: this.options.outgoingHighWaterMark
```

### What this module proves

| Backpressure topic                         | Router behavior               |
| ------------------------------------------ | ----------------------------- |
| Accepts `outgoingHighWaterMark` in options | ✅ Preserved in `this.options` |
| Passes it into `WebSocketConnection`       | ✅ Yes                         |
| Monitors queue size                        | ❌ No                          |
| Emits `drain`                              | ❌ No                          |
| Closes overloaded connections              | ❌ No                          |

> Note
> Backpressure handling belongs to `WebSocketConnection`. Route handlers should still respect the boolean return value of `ws.send()` if the core connection exposes that behavior.

---

## 9. Compression Performance

`ExpressSkin` does not compress or decompress data. It forwards:

```js
compress: options.compress || false
```

Then passes the negotiated extension string from `handleUpgrade()` into `WebSocketConnection`.

```txt
compress option
  │
  ▼
handleUpgrade()
  │
  ├─ returns '' or 'permessage-deflate'
  ▼
WebSocketConnection(socket, head, extensions, ...)
```

### What this means operationally

| Concern                                   | Router behavior |
| ----------------------------------------- | --------------- |
| Enables handshake to consider compression | ✅ Yes           |
| Negotiates `permessage-deflate`           | ❌ Delegated     |
| Compresses outgoing messages              | ❌ Delegated     |
| Decompresses incoming messages            | ❌ Delegated     |
| Chooses compression threshold             | ❌ Delegated     |
| Enforces RFC 7692 tuning                  | ❌ Not in router |

> Tip
> Use `compress: true` only when the application benefits from compression. For tiny high-frequency messages, compression may add CPU cost in the connection layer.

---

## 10. Route Count Scaling

Routes are stored in a `Map`.

```js
this.routes = new Map();
```

### Scaling behavior

|      Number of routes | Expected router behavior |
| --------------------: | ------------------------ |
|               1 route | Exact lookup             |
|      Dozens of routes | Exact lookup             |
|    Hundreds of routes | Still exact lookup       |
|   Dynamic route trees | Not supported            |
| Regex route expansion | Not supported            |

Because lookup is direct by path string, route count should not create a linear route scanning cost. However, route registration overwrites duplicate paths because `Map.set(path, record)` is used.

> Warning
> If you need path parameters such as `/ws/:room`, this router does not provide them. Register exact paths or parse query/path details in userland.

---

## 11. Listener Lifecycle and Process Lifetime

The constructor registers an `upgrade` listener immediately:

```js
this.server.on('upgrade', (req, socket, head) =>
  this._handleUpgrade(req, socket, head)
);
```

### Important lifecycle facts

| Behavior                              |            Status |
| ------------------------------------- | ----------------: |
| Listener attached during construction |       ✅ Confirmed |
| Named listener stored for removal     | ❌ Not implemented |
| `close()` method on router            | ❌ Not implemented |
| `dispose()` method on router          | ❌ Not implemented |
| Automatic server shutdown             | ❌ Not implemented |

### Production implication

The HTTP server retains the upgrade listener for the life of the server unless external code removes it by other means.

> Warning
> Do not repeatedly construct `ExpressSkin` for the same server in hot reload paths without managing listeners externally. Each instance registers a new `upgrade` listener.

---

## 12. Security Model

`ExpressSkin` provides routing and middleware hooks. It is not a complete security layer.

```txt
Security responsibilities
  │
  ├─ route allow/deny by exact path      → ExpressSkin
  ├─ user-defined authorization          → middleware
  ├─ WebSocket header/version validation → handleUpgrade()
  ├─ origin allowlist behavior           → handleUpgrade()
  ├─ frame masking and payload limits    → core receiver/connection
  └─ TLS termination                     → external server/proxy
```

---

## 13. Origin Allowlist Safety

The router stores and forwards `allowedOrigins`.

```js
this.options = {
  allowedOrigins: options.allowedOrigins || null,
  compress: options.compress || false,
  ...options
};
```

### What this module does

| Behavior                             |            Status |
| ------------------------------------ | ----------------: |
| Stores `allowedOrigins`              |       ✅ Confirmed |
| Passes `allowedOrigins` to handshake |       ✅ Confirmed |
| Reads `req.headers.origin`           | ❌ Not implemented |
| Authenticates users                  | ❌ Not implemented |
| Checks cookies or sessions           | ❌ Not implemented |

> Warning
> Origin allowlisting helps limit browser-origin connections when enforced by the handshake layer. It does not prove user identity and does not replace authentication.

---

## 14. Middleware Authorization Safety

Middleware is the correct place to reject a matched route before the handshake succeeds.

```js
router.ws('/ws/private', requireAuth, handler);
```

### Safe pattern

```js
function requireAuth(req, socket, head, next) {
  const token = req.headers['x-ws-token'];

  if (token !== process.env.WS_TOKEN) {
    const err = new Error('Unauthorized');
    err.statusCode = 401;
    next(err);
    return;
  }

  next();
}
```

### Failure response behavior

On middleware failure, the router writes:

```txt
HTTP/1.1 <err.statusCode || 401> <err.message || 'Unauthorized'>
Connection: close
```

Then it destroys the socket.

### Safety concern

`err.message` is inserted directly into the HTTP status line.

```js
const msg = err.message || 'Unauthorized';
socket.write(`HTTP/1.1 ${code} ${msg}\r\nConnection: close\r\n\r\n`);
```

> Warning
> Use fixed, non-sensitive error messages such as `Unauthorized` or `Forbidden`. Do not include tokens, usernames, stack traces, request details, or untrusted user input in `err.message`.

---

## 15. Query String Credential Risk

The router ignores the query string only for route matching:

```js
const path = url.split('?')[0];
```

The original `req.url` remains available to middleware and handlers.

### Risk

If middleware uses query parameters for credentials, those credentials may appear in:

| Location           | Risk           |
| ------------------ | -------------- |
| Browser history    | Token exposure |
| Reverse-proxy logs | Token exposure |
| Application logs   | Token exposure |
| Error traces       | Token exposure |
| Shared URLs        | Token exposure |

### Safer pattern

Prefer headers or secure cookies when your deployment model supports them.

```js
function requireHeaderToken(req, socket, head, next) {
  if (req.headers['x-ws-token'] !== process.env.WS_TOKEN) {
    const err = new Error('Unauthorized');
    err.statusCode = 401;
    next(err);
    return;
  }

  next();
}
```

---

## 16. Unmatched Route Handling

When no route matches, the router writes:

```txt
HTTP/1.1 404 Not Found
Connection: close
```

Then it destroys the socket.

```js
socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
socket.destroy();
```

### Security value

This prevents unmatched upgrade requests from reaching handshake validation or route handlers.

### Limitation

The router does not apply global middleware to unmatched routes. Logging, metrics, or rate limiting implemented through `router.use()` will not run for unmatched paths.

> Tip
> If unmatched upgrade logging is required, attach a server-level `upgrade` listener before or around the router, or ensure all relevant upgrade paths are explicitly registered.

---

## 17. Denial-of-Service Considerations

`ExpressSkin` is simple, but production deployments should still account for abuse.

| Risk                            | Router behavior                 | Hardening guidance                                     |
| ------------------------------- | ------------------------------- | ------------------------------------------------------ |
| Many unmatched upgrade requests | Writes `404`, destroys socket   | Add server/proxy-level rate limits.                    |
| Slow middleware                 | Waits for middleware completion | Keep middleware short and bounded.                     |
| Middleware never calls `next()` | Upgrade hangs                   | Add middleware discipline or external socket timeouts. |
| Many duplicate router instances | Multiple upgrade listeners      | Construct once per server.                             |
| Large WebSocket messages        | Not handled by router           | Enforced by receiver/connection, not router.           |
| Outbound slow clients           | Not handled by router           | Use connection backpressure settings.                  |
| Compression CPU overhead        | Not handled by router           | Enable compression intentionally.                      |

> Warning
> The router does not implement middleware timeouts. If middleware can stall, use server-level socket timeouts or wrap middleware with your own timeout logic.

---

## 18. Middleware Timeout Wrapper Pattern

`ExpressSkin` does not provide built-in timeout middleware, but a callback-style timeout wrapper can be implemented in userland.

```js
function withTimeout(fn, ms = 1000) {
  return (req, socket, head, next) => {
    let done = false;

    const timer = setTimeout(() => {
      if (done) return;
      done = true;

      const err = new Error('Unauthorized');
      err.statusCode = 401;
      next(err);
    }, ms);

    fn(req, socket, head, (err) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      next(err);
    });
  };
}

router.ws(
  '/ws/private',
  withTimeout((req, socket, head, next) => {
    checkRequest(req).then(() => next()).catch(next);
  }, 1000),
  (ws, req) => {
    ws.send('connected');
  }
);
```

> Note
> This wrapper is userland code. It is not built into `ExpressSkin`.

---

## 19. Runtime Compatibility

This module imports Node’s `EventEmitter` and expects a Node HTTP-style server.

```js
import { EventEmitter } from 'node:events';
```

```js
this.server.on('upgrade', (req, socket, head) => ...)
```

### Compatibility table

| Environment              | Supported by this module? | Reason                                                               |
| ------------------------ | ------------------------: | -------------------------------------------------------------------- |
| Node.js server runtime   |               ✅ Confirmed | Uses `node:events` and HTTP `upgrade` events.                        |
| Browser runtime          |                      ❌ No | Requires server-side HTTP upgrade sockets.                           |
| Node HTTP server         |                ✅ Expected | Uses `server.on('upgrade')`.                                         |
| Express app object alone |              ❌ Not enough | Express app is not the HTTP server upgrade emitter.                  |
| TLS server               |               ⚠️ External | Works only if the provided server emits compatible `upgrade` events. |
| Reverse proxy            |               ⚠️ External | Proxy must forward WebSocket upgrades correctly.                     |
| Deno/Bun                 |     ⚠️ Needs verification | This module uses Node import paths and Node-style sockets.           |
| Minimum Node.js version  |     ⚠️ Needs verification | Not declared in this module.                                         |

> Note
> The exact minimum Node.js version is not declared in this module. Verify compatibility against package metadata or the deployment environment.

---

## 20. Express Compatibility Boundary

The class name is `ExpressSkin`, but the source code does not import Express.

### What is required

```js
server.on('upgrade', callback)
```

### What is not required

```js
import express from 'express';
```

### Correct pattern with an Express app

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

### Incorrect pattern

```js
const app = express();

const router = new ExpressSkin(app); // ❌ Express app is not the HTTP server upgrade socket owner.
```

> Warning
> Pass the actual HTTP server, not only an Express application callback.

---

## 21. Reverse Proxy Compatibility

The router sees only the upgrade request delivered to the Node HTTP server.

### External requirements

A reverse proxy must preserve WebSocket upgrade semantics:

| Requirement                                      | Router dependency                        |
| ------------------------------------------------ | ---------------------------------------- |
| Upgrade request reaches Node server              | Required                                 |
| `req.url` contains expected path                 | Required for route match                 |
| Upgrade headers are forwarded                    | Required by `handleUpgrade()`            |
| Origin header forwarded if origin policy is used | Required by handshake origin checks      |
| TLS termination handled outside router           | Required if using `wss://` through proxy |

`ExpressSkin` does not inspect proxy headers or reconstruct the original public URL.

---

## 22. EventEmitter Compatibility

`ExpressSkin` extends `EventEmitter`, but this module does not emit its own events.

| Inherited method    |          Exists? |   Used by this module internally? |
| ------------------- | ---------------: | --------------------------------: |
| `.on()`             | ✅ Yes, inherited | ❌ No custom router events emitted |
| `.once()`           | ✅ Yes, inherited | ❌ No custom router events emitted |
| `.emit()`           | ✅ Yes, inherited |       ❌ Not called by this module |
| `.removeListener()` | ✅ Yes, inherited |         ❌ Not used by this module |

### Implication

Do not expect:

```js
router.on('connection', handler);
```

to fire from this module. Use route handlers registered through `router.ws(path, handler)`.

---

## 23. Production Hardening Checklist

| Area             | Recommendation                                                                            |
| ---------------- | ----------------------------------------------------------------------------------------- |
| Construction     | Create one `ExpressSkin` per HTTP server unless multiple upgrade routers are intentional. |
| Route keys       | Register exact paths and avoid relying on path params.                                    |
| Middleware       | Keep middleware bounded, callback-style, and deterministic.                               |
| Authorization    | Reject unauthorized requests before handshake with middleware.                            |
| Error messages   | Use safe fixed `err.message` values.                                                      |
| Origins          | Configure `allowedOrigins` when browser clients are expected.                             |
| Compression      | Enable `compress` only when payload characteristics justify it.                           |
| Backpressure     | Configure `outgoingHighWaterMark` if route handlers send high-volume data.                |
| Query tokens     | Avoid credentials in query strings.                                                       |
| Listener cleanup | Plan externally if hot reload or dynamic router replacement is used.                      |
| TLS              | Terminate TLS outside this module using Node TLS/HTTPS server or proxy.                   |
| Logging          | Add server-level logging if unmatched upgrade paths must be observed.                     |

---

## 24. Safe Production Template

```js
import http from 'node:http';
import { ExpressSkin } from './src/ws/skins/router/index.js';

const server = http.createServer((req, res) => {
  res.writeHead(200);
  res.end('RawNode HTTP server');
});

const router = new ExpressSkin(server, {
  allowedOrigins: ['https://app.example.com'],
  compress: true,
  heartbeatIntervalMs: 30_000,
  outgoingHighWaterMark: 4 * 1024 * 1024
});

router.use((req, socket, head, next) => {
  // Keep this short. It runs before the WebSocket handshake.
  next();
});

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
  ws.on('message', (message, isBinary) => {
    if (isBinary) {
      ws.send(message);
      return;
    }

    ws.send(`echo: ${message}`);
  });

  ws.on('close', (code, reason) => {
    console.log('closed:', code, reason);
  });
});

server.listen(3000);
```

---

## 25. Performance Best Practices

### 25.1 Register routes once during startup

```js
router.ws('/ws/chat', chatHandler);
router.ws('/ws/admin', adminAuth, adminHandler);
```

Avoid registering routes in response to requests.

---

### 25.2 Keep middleware callback-style

```js
router.use((req, socket, head, next) => {
  Promise.resolve(validate(req))
    .then(() => next())
    .catch(next);
});
```

Do not rely on returned promises being awaited.

---

### 25.3 Keep route handlers responsible for connection cleanup

```js
router.ws('/ws/ticks', (ws) => {
  const timer = setInterval(() => {
    ws.send(String(Date.now()));
  }, 1000);

  ws.on('close', () => {
    clearInterval(timer);
  });
});
```

The router does not track timers, subscriptions, or application resources created by handlers.

---

### 25.4 Use exact paths for predictable routing

```js
router.ws('/ws/chat', handler);
```

Avoid relying on:

```js
router.ws('/ws/:room', handler); // literal path only
router.ws('/ws/*', handler);     // literal path only
```

---

### 25.5 Avoid heavy synchronous work before handshake

Bad:

```js
router.use((req, socket, head, next) => {
  const result = expensiveCpuWork(req);
  next();
});
```

Better:

```js
router.use((req, socket, head, next) => {
  quickCheck(req) ? next() : next(Object.assign(new Error('Unauthorized'), {
    statusCode: 401
  }));
});
```

---

## 26. Security Best Practices

### 26.1 Use origin policy for browser clients

```js
const router = new ExpressSkin(server, {
  allowedOrigins: ['https://app.example.com']
});
```

### 26.2 Use middleware for authentication

```js
router.ws('/ws/private', requireWsToken, handler);
```

### 26.3 Use safe middleware errors

```js
const err = new Error('Forbidden');
err.statusCode = 403;
next(err);
```

### 26.4 Do not expose sensitive data in status text

Bad:

```js
next(new Error(`Invalid token ${token}`));
```

Better:

```js
const err = new Error('Unauthorized');
err.statusCode = 401;
next(err);
```

### 26.5 Prefer headers over query credentials

Bad:

```txt
/ws/private?token=secret
```

Better:

```txt
x-ws-token: secret
```

---

## 27. What This Module Does Not Protect Against

| Risk                                                   | Status                                  |
| ------------------------------------------------------ | --------------------------------------- |
| Credential theft from query strings                    | ❌ Userland/deployment responsibility    |
| TLS downgrade or missing TLS                           | ❌ External server/proxy responsibility  |
| Session fixation                                       | ❌ Not implemented                       |
| Cookie parsing/authentication                          | ❌ Not implemented                       |
| CSRF-style application actions after socket connection | ❌ Userland protocol responsibility      |
| Message schema attacks                                 | ❌ Route handler responsibility          |
| Slow clients after upgrade                             | ❌ Core connection responsibility        |
| Oversized frame payloads                               | ❌ Receiver/connection responsibility    |
| Event-packet reserved event misuse                     | ❌ Event skin responsibility, not router |
| Distributed room broadcast security                    | ❌ Redis/event modules responsibility    |

---

## 28. Chapter 5 Key Guarantees

✅ Confirmed:

* Route matching uses `url.split('?')[0]` followed by `Map.get(path)`.
* Global middleware and route middleware are copied into a per-upgrade stack.
* Middleware runs before `handleUpgrade()`.
* Middleware is callback-style and must call `next()`.
* Unmatched routes receive `HTTP/1.1 404 Not Found`.
* Middleware errors use `err.statusCode || 401` and `err.message || 'Unauthorized'`.
* The router forwards the full options object into `handleUpgrade()`.
* The router passes `heartbeatIntervalMs` and `outgoingHighWaterMark` into `WebSocketConnection`.
* The constructor immediately registers a Node HTTP `upgrade` listener.
* No router-level cleanup/dispose method is implemented.
* No custom `ExpressSkin` events are emitted by this module.

❌ Not implemented in this module:

* Built-in authentication.
* Middleware timeout enforcement.
* Express app integration.
* Route params, wildcards, or regex routing.
* TLS termination.
* WebSocket frame parsing.
* Backpressure queueing.
* Compression processing.
* Event packets, acknowledgements, rooms, namespaces, Redis relay, WebRTC signaling, or STUN.

⚠️ Needs verification outside this file:

* Package-level minimum Node.js version.
* Public entrypoint stability for this exact module path.
* Deployment-specific reverse proxy WebSocket behavior.
* External lifecycle strategy for hot reload or router teardown.

---

Reply: “Begin Chapter 6” to continue.
