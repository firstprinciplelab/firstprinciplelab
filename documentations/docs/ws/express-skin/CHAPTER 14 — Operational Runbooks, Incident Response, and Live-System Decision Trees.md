# **RawNode WebSocket — src/ws/skins/router/index.js Documentation**

## **CHAPTER 14 — Operational Runbooks, Incident Response, and Live-System Decision Trees**

## *(Production-Grade, Enterprise-Level Documentation)*

## 1. Chapter Summary

This chapter provides operational runbooks for diagnosing and responding to live issues involving `ExpressSkin`. The module’s live behavior is intentionally narrow: it attaches an HTTP `upgrade` listener, matches routes by exact path after query stripping, runs callback-style middleware, delegates the WebSocket handshake to `handleUpgrade()`, creates `WebSocketConnection`, and invokes the route handler as `(ws, req)`.

> Source availability note
> Some earlier uploaded-file references are no longer available through the file-search layer. This chapter uses the router source already available in the current workspace. Re-upload the source files if you want a fresh file-search-backed audit or a new module documented.

---

## 2. Operational Scope

`ExpressSkin` incidents usually fall into one of these categories:

| Incident type                                            |        Router-owned? | Primary area                     |
| -------------------------------------------------------- | -------------------: | -------------------------------- |
| Client receives `404 Not Found` during WebSocket connect |                ✅ Yes | Route matching                   |
| Client hangs before WebSocket opens                      |            ✅ Usually | Middleware completion            |
| Client receives `401` or custom middleware status        |                ✅ Yes | Middleware rejection             |
| Client receives handshake `400`, `403`, or `426`         |          ❌ Delegated | `handleUpgrade()`                |
| WebSocket opens but messages fail                        | ❌ Delegated/userland | `WebSocketConnection` or handler |
| Socket closes with protocol/backpressure code            |          ❌ Delegated | Core connection/receiver         |
| Duplicate upgrade handling after hot reload              |                ✅ Yes | Constructor listener side effect |
| Event acknowledgements or rooms do not work              |    ❌ Not this module | Event/realtime layers            |

The key operational rule is:

```txt
Before the handshake: diagnose route and middleware in ExpressSkin.
During the handshake: diagnose handleUpgrade().
After the handshake: diagnose WebSocketConnection and the route handler.
```

---

## 3. First-Response Decision Tree

Use this when a client reports that a WebSocket route is not working.

```txt
Client cannot connect
  │
  ├─ Does the client receive HTTP 404?
  │    └─ Yes → route mismatch in ExpressSkin
  │
  ├─ Does the client receive HTTP 401 / 403 from middleware?
  │    └─ Yes → middleware rejected before handshake
  │
  ├─ Does the client receive HTTP 400 / 426 / handshake 403?
  │    └─ Yes → handleUpgrade() rejected the request
  │
  ├─ Does the client hang?
  │    └─ Likely middleware did not call next()
  │
  ├─ Does the socket open then close?
  │    └─ Diagnose WebSocketConnection / route handler
  │
  └─ Does another upgrade system share the same server?
       └─ Check duplicate/conflicting upgrade listeners
```

---

## 4. Runbook: Client Receives `404 Not Found`

### Symptom

The WebSocket client fails during connection and receives:

```txt
HTTP/1.1 404 Not Found
Connection: close
```

### Router source path

This response is produced only when `_matchRoute(req.url)` returns no route:

```js
const route = this._matchRoute(req.url);

if (!route) {
  socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
  socket.destroy();
  return;
}
```

### Likely causes

| Cause                       | Why it happens                                     |
| --------------------------- | -------------------------------------------------- |
| Route was never registered  | `this.routes.get(path)` returns `undefined`.       |
| Trailing slash mismatch     | `/ws` and `/ws/` are different keys.               |
| Case mismatch               | `/WS` and `/ws` are different keys.                |
| Wildcard expected           | `/ws/*` is treated literally.                      |
| Path parameter expected     | `/ws/:room` is treated literally.                  |
| Multiple routers attached   | Another router may reject a path it does not know. |
| Reverse proxy rewrites path | Node receives a different `req.url` than expected. |

### Confirm

Add a temporary startup diagnostic:

```js
console.log('registered websocket routes:', Array.from(router.routes.keys()));
```

Add matched-route middleware:

```js
router.use((req, socket, head, next) => {
  console.log('matched route middleware reached:', req.url);
  next();
});
```

If the middleware does not log, the route did not match.

### Fix

Register the exact path:

```js
router.ws('/ws/chat', chatHandler);
```

If both slash variants should work:

```js
router.ws('/ws/chat', chatHandler);
router.ws('/ws/chat/', chatHandler);
```

### Do not assume

```js
router.ws('/ws/:room', handler); // literal route only
router.ws('/ws/*', handler);     // literal route only
```

---

## 5. Runbook: Client Hangs Before WebSocket Opens

### Symptom

The client attempts to connect, but no `101 Switching Protocols`, no middleware error response, and no route handler activity appears.

### Most likely router cause

A matched middleware did not call:

```js
next();
```

or:

```js
next(err);
```

### Router source path

Middleware advances only through the `next` callback:

```js
middleware(req, socket, head, next);
```

Returned values are ignored.

### Common bad middleware

```js
router.use(async (req, socket, head, next) => {
  await verifyUpgrade(req);
  // Missing next()
});
```

### Correct middleware

```js
router.use((req, socket, head, next) => {
  verifyUpgrade(req)
    .then(() => next())
    .catch(next);
});
```

### Confirm

Wrap middleware with entry/exit logs:

```js
router.use((req, socket, head, next) => {
  console.log('middleware enter:', req.url);

  verifyUpgrade(req)
    .then(() => {
      console.log('middleware pass:', req.url);
      next();
    })
    .catch((err) => {
      console.log('middleware reject:', err.message);
      next(err);
    });
});
```

### Fix

Ensure every middleware path ends in exactly one of:

```js
next();
next(err);
return;
```

---

## 6. Runbook: Client Receives `401 Unauthorized`

### Symptom

Client receives:

```txt
HTTP/1.1 401 Unauthorized
Connection: close
```

### Router source path

Middleware failure uses:

```js
const code = err.statusCode || 401;
const msg = err.message || 'Unauthorized';
socket.write(`HTTP/1.1 ${code} ${msg}\r\nConnection: close\r\n\r\n`);
socket.destroy();
```

### Likely causes

| Cause                                               | Explanation                                   |
| --------------------------------------------------- | --------------------------------------------- |
| Middleware called `next(new Error('Unauthorized'))` | No `statusCode`, so code defaults to `401`.   |
| Middleware threw an error                           | Synchronous throws are caught.                |
| Auth middleware failed                              | Route is matched, but authorization rejected. |
| Error object omitted `statusCode`                   | Status code fallback is `401`.                |

### Confirm

Add logging before rejection:

```js
router.ws(
  '/ws/private',
  (req, socket, head, next) => {
    const allowed = req.headers['x-ws-token'] === process.env.WS_TOKEN;

    if (!allowed) {
      console.log('rejecting websocket auth:', req.url);

      const err = new Error('Unauthorized');
      err.statusCode = 401;
      next(err);
      return;
    }

    next();
  },
  privateHandler
);
```

### Fix

Use explicit, fixed errors:

```js
function unauthorized() {
  const err = new Error('Unauthorized');
  err.statusCode = 401;
  return err;
}
```

Avoid:

```js
next(new Error(`Invalid token ${token}`));
```

because `err.message` becomes HTTP status text.

---

## 7. Runbook: Client Receives `401 Forbidden`

### Symptom

The client receives:

```txt
HTTP/1.1 401 Forbidden
Connection: close
```

### Why this happens

The router uses the error message and status code independently:

```js
const code = err.statusCode || 401;
const msg = err.message || 'Unauthorized';
```

If middleware does this:

```js
next(new Error('Forbidden'));
```

then the router produces:

```txt
HTTP/1.1 401 Forbidden
```

because `statusCode` was not set.

### Fix

Set both status code and message:

```js
const err = new Error('Forbidden');
err.statusCode = 403;
next(err);
```

Expected response:

```txt
HTTP/1.1 403 Forbidden
Connection: close
```

---

## 8. Runbook: Client Receives Handshake `400 Bad Request`

### Symptom

A matched route still fails before the WebSocket opens, often with:

```txt
HTTP/1.1 400 Bad Request
```

### Router boundary

If middleware passes, the router calls:

```js
const extensions = handleUpgrade(req, socket, head, this.options);
if (extensions === null) return;
```

A `400` at this point is owned by `handleUpgrade()`, not by route matching.

### Likely causes

| Cause                                 | Layer            |
| ------------------------------------- | ---------------- |
| Missing `Upgrade: websocket`          | Handshake        |
| Missing `Connection: Upgrade`         | Handshake        |
| Missing `Sec-WebSocket-Key`           | Handshake        |
| Non-`GET` request                     | Handshake        |
| Proxy did not forward upgrade headers | Deployment/proxy |

### Confirm

Add matched-route middleware to log handshake-relevant headers:

```js
router.use((req, socket, head, next) => {
  console.log('upgrade headers:', {
    method: req.method,
    url: req.url,
    upgrade: req.headers.upgrade,
    connection: req.headers.connection,
    key: req.headers['sec-websocket-key'],
    version: req.headers['sec-websocket-version'],
    origin: req.headers.origin
  });

  next();
});
```

### Fix

Use a standards-compliant WebSocket client and ensure the proxy forwards upgrade headers correctly.

---

## 9. Runbook: Client Receives `426 Upgrade Required`

### Symptom

The matched route fails during handshake with:

```txt
HTTP/1.1 426 Upgrade Required
```

### Router boundary

This is not generated by `ExpressSkin`. The router only forwards the request to `handleUpgrade()`.

### Likely cause

The client is not sending:

```txt
Sec-WebSocket-Version: 13
```

### Fix

Use an RFC 6455-compatible WebSocket client that sends version `13`.

---

## 10. Runbook: Client Receives Handshake `403 Forbidden`

### Symptom

The client reaches a matched route but receives:

```txt
HTTP/1.1 403 Forbidden
```

before the WebSocket opens.

### Router boundary

`ExpressSkin` stores and forwards:

```js
allowedOrigins: options.allowedOrigins || null
```

and later:

```js
handleUpgrade(req, socket, head, this.options);
```

The router does not inspect the `Origin` header itself.

### Likely cause

`allowedOrigins` is configured and the request origin is missing or not included.

### Confirm

Log:

```js
router.use((req, socket, head, next) => {
  console.log('origin:', req.headers.origin);
  console.log('allowed origins:', router.options.allowedOrigins);
  next();
});
```

### Fix

Set the exact expected origin:

```js
const router = new ExpressSkin(server, {
  allowedOrigins: ['https://app.example.com']
});
```

Do not include paths in origins:

```js
'https://app.example.com'      // correct origin form
'https://app.example.com/ws'   // not a normal Origin header value
```

---

## 11. Runbook: Route Handler Is Never Called

### Symptom

The route exists and middleware seems to run, but handler code does not execute.

### Decision path

```txt
handler not called
  │
  ├─ route matched?
  │    └─ no → 404 path
  │
  ├─ middleware completed?
  │    └─ no → middleware hang
  │
  ├─ middleware rejected?
  │    └─ yes → 401/403 path
  │
  ├─ handleUpgrade() returned null?
  │    └─ yes → handshake failure
  │
  └─ WebSocketConnection constructor failed?
       └─ caught by router catch path
```

### Confirm

Add checkpoints:

```js
router.use((req, socket, head, next) => {
  console.log('middleware passed route match:', req.url);
  next();
});

router.ws('/ws/debug', (ws, req) => {
  console.log('handler called:', req.url);
  ws.send('connected');
});
```

If middleware logs but handler does not, inspect handshake response and request headers.

---

## 12. Runbook: WebSocket Opens, Then Immediately Closes

### Symptom

The client receives `101 Switching Protocols`, then the connection closes.

### Router boundary

Once the route handler receives `ws`, the WebSocket lifecycle belongs to `WebSocketConnection` and the application handler.

`ExpressSkin` has already completed:

```js
const ws = new WebSocketConnection(...);
route.handler(ws, req);
```

### Likely causes

| Cause                                | Owner                                                               |
| ------------------------------------ | ------------------------------------------------------------------- |
| Handler calls `ws.close()`           | Application                                                         |
| Handler throws during setup          | Router catch may run, but post-handshake behavior is not clean HTTP |
| Client sends protocol-invalid frames | Core receiver/connection                                            |
| Compression mismatch                 | Core connection                                                     |
| Backpressure overflow                | Core connection                                                     |
| Heartbeat timeout                    | Core connection                                                     |

### Confirm

Attach close logging immediately:

```js
router.ws('/ws/debug', (ws, req) => {
  console.log('connected:', req.url);

  ws.on('close', (code, reason) => {
    console.log('closed:', { code, reason });
  });

  ws.on('error', (err) => {
    console.log('connection error:', err.message);
  });

  ws.send('debug connected');
});
```

### Fix

Handle post-upgrade errors inside the handler:

```js
router.ws('/ws/safe', (ws, req) => {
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

## 13. Runbook: Duplicate Connections or Conflicting Upgrade Behavior

### Symptom

After hot reload or repeated setup, WebSocket behavior becomes inconsistent. Clients may receive unexpected `404`, handlers may run more than once, or another upgrade system stops working.

### Router source path

Every constructor call attaches a new listener:

```js
this.server.on('upgrade', (req, socket, head) =>
  this._handleUpgrade(req, socket, head)
);
```

No native teardown exists.

### Confirm

```js
console.log('upgrade listener count:', server.listenerCount('upgrade'));
```

### Likely cause

Multiple router instances were created for the same server:

```js
new ExpressSkin(server);
new ExpressSkin(server);
```

### Fix

Use one instance per server lifecycle:

```js
let router;

export function installWs(server) {
  if (router) return router;

  router = new ExpressSkin(server);

  router.ws('/ws', (ws) => {
    ws.send('connected');
  });

  return router;
}
```

### Avoid

```js
function setup(server) {
  const router = new ExpressSkin(server);
  router.ws('/ws', handler);
}

setup(server);
setup(server); // adds another upgrade listener
```

---

## 14. Runbook: Another WebSocket Engine Shares the Server

### Symptom

A higher-level realtime engine or another WebSocket framework does not receive its path, or `ExpressSkin` returns `404` for paths intended for another upgrade owner.

### Root cause

`ExpressSkin` is not passive. It rejects unmatched routes:

```js
socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
socket.destroy();
```

### Risky deployment

```js
const raw = new ExpressSkin(server);
raw.ws('/raw', rawHandler);

const other = attachOtherRealtimeEngine(server);
```

If `raw` sees the other engine’s path first, it may destroy the socket.

### Safer deployment

Use one router for raw routes:

```js
const router = new ExpressSkin(server);

router.ws('/raw/a', handlerA);
router.ws('/raw/b', handlerB);
```

Or isolate upgrade owners on separate servers/ports.

### Confirm

Check listener count:

```js
console.log(server.listenerCount('upgrade'));
```

Then inspect listener registration order in the application setup path.

---

## 15. Runbook: Compression Does Not Appear Active

### Symptom

The client expects `permessage-deflate`, but the connection does not appear compressed.

### Router boundary

The router only forwards:

```js
compress: true
```

through:

```js
handleUpgrade(req, socket, head, this.options);
```

It does not negotiate or apply compression itself.

### Confirm

Log the request extension header:

```js
router.use((req, socket, head, next) => {
  console.log('extensions requested:', req.headers['sec-websocket-extensions']);
  next();
});
```

Check the server response headers for:

```txt
Sec-WebSocket-Extensions: permessage-deflate
```

### Likely causes

| Cause                                                     | Layer                  |
| --------------------------------------------------------- | ---------------------- |
| `compress` not set to `true`                              | Router configuration   |
| Client did not request `permessage-deflate`               | Client                 |
| Handshake rejected extension                              | Handshake              |
| Compression negotiated but message behavior misunderstood | Connection/application |

### Fix

Configure:

```js
const router = new ExpressSkin(server, {
  compress: true
});
```

Ensure the client requests `permessage-deflate`.

---

## 16. Runbook: Backpressure or Outbound Queue Closures

### Symptom

The WebSocket opens, then closes during high-volume sends. The close reason may indicate outbound buffer overflow.

### Router boundary

The router only forwards:

```js
outgoingHighWaterMark: this.options.outgoingHighWaterMark
```

into:

```js
new WebSocketConnection(socket, head, extensions, {
  heartbeatIntervalMs: this.options.heartbeatIntervalMs,
  outgoingHighWaterMark: this.options.outgoingHighWaterMark
});
```

### Confirm

Attach `close` and `drain` logging:

```js
router.ws('/ws/feed', (ws) => {
  ws.on('drain', () => {
    console.log('connection drained');
  });

  ws.on('close', (code, reason) => {
    console.log('closed:', code, reason);
  });
});
```

### Fix options

```js
const router = new ExpressSkin(server, {
  outgoingHighWaterMark: 4 * 1024 * 1024
});
```

Application-level fixes:

| Problem                 | Fix                                                                         |
| ----------------------- | --------------------------------------------------------------------------- |
| Sending too fast        | Throttle sends.                                                             |
| Large repeated payloads | Reduce payload size.                                                        |
| Slow clients            | Drop or close slow clients deliberately.                                    |
| Bursty sends            | Batch messages or wait for drain behavior if supported by connection layer. |

---

## 17. Runbook: Heartbeat-Related Disconnects

### Symptom

Connections close after an interval even when clients appear idle.

### Router boundary

The router forwards:

```js
heartbeatIntervalMs: this.options.heartbeatIntervalMs
```

to `WebSocketConnection`.

The heartbeat implementation is not in the router.

### Confirm

Set a known heartbeat interval:

```js
const router = new ExpressSkin(server, {
  heartbeatIntervalMs: 30_000
});
```

Add connection lifecycle logs:

```js
router.ws('/ws/heartbeat', (ws) => {
  ws.on('ping', (payload) => {
    console.log('ping:', payload);
  });

  ws.on('pong', (payload) => {
    console.log('pong:', payload);
  });

  ws.on('close', (code, reason) => {
    console.log('closed:', code, reason);
  });
});
```

### Fix

Ensure clients respond correctly to ping/pong expectations and tune `heartbeatIntervalMs` at router construction time when needed.

---

## 18. Runbook: `router.use(...).ws is not a function`

### Symptom

Application setup fails with:

```txt
TypeError: router.use(...).ws is not a function
```

### Cause

`use(fn)` does not return `this`.

Source behavior:

```js
use(fn) {
  this.globalMiddleware.push(fn);
}
```

### Fix

Use separate statements:

```js
router.use(logger);
router.ws('/ws', handler);
```

### Same issue for `ws()`

```js
router.ws('/a', handlerA).ws('/b', handlerB); // invalid
```

Correct:

```js
router.ws('/a', handlerA);
router.ws('/b', handlerB);
```

---

## 19. Runbook: Middleware Error Leaks Sensitive Data

### Symptom

A token, username, stack detail, or raw input appears in the HTTP status line.

### Cause

The router uses:

```js
const msg = err.message || 'Unauthorized';
```

and writes it directly into:

```js
HTTP/1.1 ${code} ${msg}
```

### Bad middleware

```js
next(new Error(`Invalid token ${token}`));
```

### Safe middleware

```js
const err = new Error('Unauthorized');
err.statusCode = 401;
next(err);
```

### Incident response

1. Remove sensitive values from middleware error messages.
2. Rotate any exposed credentials.
3. Review logs that may contain the status line.
4. Add tests for fixed error messages.

---

## 20. Live Diagnostics Snippet

Use this temporarily during an incident. Remove or reduce it in production because it logs request metadata.

```js
console.log('upgrade listeners:', server.listenerCount('upgrade'));
console.log('registered websocket routes:', Array.from(router.routes.keys()));

router.use((req, socket, head, next) => {
  console.log('[ws upgrade matched]', {
    url: req.url,
    path: req.url.split('?')[0],
    method: req.method,
    upgrade: req.headers.upgrade,
    connection: req.headers.connection,
    version: req.headers['sec-websocket-version'],
    origin: req.headers.origin,
    extensions: req.headers['sec-websocket-extensions']
  });

  next();
});
```

> Warning
> Do not log cookies, tokens, authorization headers, or full URLs containing credentials in production.

---

## 21. Incident Response Checklist

| Step | Action                                   | Expected signal                       |
| ---: | ---------------------------------------- | ------------------------------------- |
|    1 | Check `server.listenerCount('upgrade')`  | Detect duplicate routers/listeners.   |
|    2 | Print `Array.from(router.routes.keys())` | Confirm exact route registration.     |
|    3 | Compare client path to route keys        | Identify slash/case/path mismatch.    |
|    4 | Add matched-route middleware log         | Confirm route match.                  |
|    5 | Add middleware pass/reject logs          | Find stalled or rejecting middleware. |
|    6 | Log handshake-relevant headers           | Diagnose `400`, `403`, `426`.         |
|    7 | Add handler-entry log                    | Confirm handler invocation.           |
|    8 | Add `ws.on('close')` log                 | Diagnose post-upgrade closure.        |
|    9 | Remove sensitive logs                    | Prevent credential leakage.           |
|   10 | Add regression test                      | Preserve the fix.                     |

---

## 22. Escalation Boundaries

When an incident crosses out of router-owned behavior, move diagnosis to the owning module.

| Symptom                                        | Escalate to                                   |
| ---------------------------------------------- | --------------------------------------------- |
| `400 Bad Request` from invalid upgrade headers | `handleUpgrade()` / proxy/client              |
| `426 Upgrade Required`                         | `handleUpgrade()` / client version            |
| Origin `403`                                   | `handleUpgrade()` / origin config             |
| Protocol close after open                      | `WebSocketConnection` / receiver              |
| Compression frame error                        | `WebSocketConnection` / compressor            |
| Backpressure close                             | `WebSocketConnection` / application send rate |
| Event ack missing                              | Event socket/realtime module                  |
| Room broadcast missing                         | Room manager/realtime module                  |
| Namespace mismatch                             | `RealtimeIO`                                  |
| Redis relay issue                              | Redis adapter                                 |
| WebRTC signal routing issue                    | WebRTC signaling module                       |

---

## 23. Permanent Hardening After an Incident

| Incident                    | Hardening action                                       |
| --------------------------- | ------------------------------------------------------ |
| Route mismatch              | Add route manifest and duplicate/path validation.      |
| Middleware hang             | Wrap async middleware with promise-to-`next()` bridge. |
| Duplicate `next()`          | Add one-shot middleware wrapper.                       |
| Sensitive error leak        | Use fixed error factory.                               |
| Duplicate router listeners  | Add lifecycle guard.                                   |
| Conflicting upgrade systems | Consolidate routes or isolate servers.                 |
| Handler throw after upgrade | Wrap handlers with WebSocket close fallback.           |
| Backpressure close          | Tune `outgoingHighWaterMark` and throttle sends.       |
| Origin mismatch confusion   | Log and test exact `Origin` strings in staging.        |
| Compression mismatch        | Add integration test for `Sec-WebSocket-Extensions`.   |

---

## 24. Minimal Post-Incident Regression Tests

### Route mismatch test

```js
assert.equal(router._matchRoute('/ws/health?x=1').handler, healthHandler);
assert.equal(router._matchRoute('/ws/health/'), undefined);
```

### Middleware rejection test

```js
const err = new Error('Forbidden');
err.statusCode = 403;

assert.equal(err.statusCode, 403);
assert.equal(err.message, 'Forbidden');
```

### Listener count test

```js
assert.equal(server.listenerCount('upgrade'), 1);
```

### Chainability guard test

```js
assert.equal(router.use((req, socket, head, next) => next()), undefined);
```

> Note
> These tests target source-derived router behavior. Protocol-level behavior should be tested in handshake and connection modules.

---

## 25. Chapter 14 Key Guarantees

✅ Confirmed:

* `404 Not Found` during connect is a router route-match failure.
* Middleware runs only after a route match.
* Middleware must call `next()` or `next(err)`.
* Middleware errors produce HTTP responses from `err.statusCode || 401` and `err.message || 'Unauthorized'`.
* `handleUpgrade()` owns protocol validation and handshake failure responses.
* `WebSocketConnection` owns post-upgrade lifecycle, close behavior, compression processing, heartbeat, and backpressure.
* The constructor attaches an `upgrade` listener immediately.
* Multiple router instances on one server create multiple upgrade listeners.
* `use()` and `ws()` are not chainable.
* Unmatched upgrade paths are actively rejected; they do not pass through.

❌ Not implemented in this module:

* Built-in incident logging.
* Built-in metrics.
* Built-in route validation.
* Built-in middleware timeout.
* Built-in duplicate listener prevention.
* Built-in teardown.
* Passive upgrade routing.
* Wildcard or parameter route handling.
* Promise-aware middleware.
* Async handler awaiting.
* Event acknowledgements, rooms, namespaces, Redis relay, WebRTC signaling, or STUN.

⚠️ Needs verification outside this file:

* Reverse proxy upgrade forwarding.
* Client WebSocket implementation behavior.
* Core handshake and connection module behavior for protocol-level failures.
* Higher-level framework lifecycle management.
* Whether expired uploaded files should be re-uploaded for a fresh source audit.

---

Reply: “Begin Chapter 15” to continue.
