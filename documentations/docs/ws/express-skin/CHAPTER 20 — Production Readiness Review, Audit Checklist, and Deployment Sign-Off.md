# **RawNode WebSocket — src/ws/skins/router/index.js Documentation**

## **CHAPTER 20 — Production Readiness Review, Audit Checklist, and Deployment Sign-Off**

## *(Production-Grade, Enterprise-Level Documentation)*

## 1. Chapter Summary

This chapter provides a final production-readiness review framework for `ExpressSkin`. It consolidates the module’s operational contract into a sign-off checklist for engineering, security, QA, SRE, and documentation review. The router skin remains a small pre-handshake WebSocket routing layer: it attaches to a Node HTTP server’s `upgrade` event, performs exact path matching after query stripping, runs callback-style middleware, delegates protocol validation to `handleUpgrade()`, constructs `WebSocketConnection`, and calls the route handler as `(ws, req)`.

> Source availability note
> Some earlier uploaded source files have expired from the file-search layer. This chapter continues from the local router source already used throughout the prior chapters. Re-upload the files if you want a fresh file-search-backed audit or want to switch to another module.

---

## 2. Production Readiness Decision

`ExpressSkin` is production-ready for applications that need:

```txt
exact-path raw WebSocket routing
pre-handshake middleware
core WebSocketConnection access
simple Node HTTP server integration
```

It is **not** the right layer when the application needs:

```txt
Socket.IO-style event packets
acknowledgements
rooms
namespaces
Redis broadcast relay
WebRTC signaling
passive sub-routing
route params or wildcards
built-in auth
native teardown
```

Use it deliberately as a raw WebSocket route gate, not as a full realtime engine.

---

## 3. Required Production Sign-Off Areas

| Review area            | Required owner                | Pass condition                                                             |
| ---------------------- | ----------------------------- | -------------------------------------------------------------------------- |
| Route design           | Application engineer          | All WebSocket paths are exact and intentional.                             |
| Authentication         | Security/application engineer | Private routes have pre-handshake middleware.                              |
| Origin policy          | Security engineer             | Browser clients use appropriate `allowedOrigins`.                          |
| Middleware correctness | Application engineer          | Every middleware calls `next()` or `next(err)`.                            |
| Async behavior         | Application engineer          | Async middleware bridges promises to `next()`.                             |
| Error messages         | Security engineer             | Middleware errors use fixed, non-sensitive messages.                       |
| Backpressure           | Application/SRE               | High-volume routes configure or respect outbound queue limits.             |
| Heartbeat              | Application/SRE               | Heartbeat behavior is accepted or configured.                              |
| Listener lifecycle     | Platform/SRE                  | Router is constructed once per server lifecycle.                           |
| Proxy/TLS              | Platform/SRE                  | Upgrade headers, origin, and TLS termination are handled externally.       |
| Observability          | SRE                           | Matched upgrades, connections, closes, and failures are logged or counted. |
| Documentation          | Maintainer                    | Public behavior is documented without invented APIs.                       |

---

## 4. Route Design Sign-Off

### Native route model

Routes are exact `Map` keys.

```js
router.ws('/ws/chat', chatHandler);
router.ws('/ws/admin', requireAdmin, adminHandler);
```

The lookup path is computed from:

```js
req.url.split('?')[0]
```

### Sign-off checklist

| Check                                                      | Required result |
| ---------------------------------------------------------- | --------------- |
| Every route starts with a clear path prefix                | ✅ Yes           |
| No route relies on `:params`                               | ✅ Yes           |
| No route relies on `*` wildcards                           | ✅ Yes           |
| Trailing slash behavior is intentional                     | ✅ Yes           |
| Duplicate routes are avoided or intentionally overwritten  | ✅ Yes           |
| Dynamic values are parsed from query/path by userland code | ✅ Yes           |
| Sensitive route names are not exposed unintentionally      | ✅ Yes           |

### Recommended manifest

```js
const wsRoutes = [
  {
    path: '/ws/health',
    middleware: [],
    handler: healthHandler
  },
  {
    path: '/ws/private',
    middleware: [requireAuth],
    handler: privateHandler
  }
];

for (const route of wsRoutes) {
  router.ws(route.path, ...route.middleware, route.handler);
}
```

---

## 5. Authentication Sign-Off

`ExpressSkin` does not authenticate users. Authentication must happen in middleware.

### Required pattern

```js
function requireAuth(req, socket, head, next) {
  if (req.headers['x-ws-token'] !== process.env.WS_TOKEN) {
    const err = new Error('Unauthorized');
    err.statusCode = 401;
    next(err);
    return;
  }

  next();
}

router.ws('/ws/private', requireAuth, privateHandler);
```

### Sign-off checklist

| Check                                        | Required result |
| -------------------------------------------- | --------------- |
| Private routes have route middleware         | ✅ Yes           |
| Auth middleware runs before handshake        | ✅ Yes           |
| Auth middleware calls `next()` on success    | ✅ Yes           |
| Auth middleware calls `next(err)` on failure | ✅ Yes           |
| Failure status is explicit                   | ✅ Yes           |
| Failure message is fixed and safe            | ✅ Yes           |
| Tokens are not logged or placed in URLs      | ✅ Recommended   |

---

## 6. Authorization Sign-Off

Authentication answers “who is connecting.” Authorization answers “what may they access.”

### Route-level authorization

```js
function requireRole(role) {
  return (req, socket, head, next) => {
    if (req.headers['x-role'] !== role) {
      const err = new Error('Forbidden');
      err.statusCode = 403;
      next(err);
      return;
    }

    next();
  };
}

router.ws('/ws/admin', requireRole('admin'), adminHandler);
```

### Sign-off checklist

| Check                                                                                  | Required result              |
| -------------------------------------------------------------------------------------- | ---------------------------- |
| Admin routes are separate from public routes                                           | ✅ Yes                        |
| Role checks happen before handshake                                                    | ✅ Yes                        |
| Route handlers do not assume middleware always ran unless route registration proves it | ✅ Yes                        |
| Message-level authorization exists where needed                                        | ✅ Application responsibility |
| Authorization failures do not disclose sensitive details                               | ✅ Yes                        |

---

## 7. Origin Policy Sign-Off

The router forwards `allowedOrigins` into `handleUpgrade()`.

```js
const router = new ExpressSkin(server, {
  allowedOrigins: ['https://app.example.com']
});
```

### Sign-off checklist

| Check                                          | Required result |
| ---------------------------------------------- | --------------- |
| Browser clients have known origins             | ✅ Yes           |
| `allowedOrigins` contains exact origin strings | ✅ Yes           |
| Origins do not include URL paths               | ✅ Yes           |
| Missing/disallowed origin behavior is tested   | ✅ Recommended   |
| Origin policy is not treated as authentication | ✅ Required      |
| Authentication still exists for private routes | ✅ Required      |

### Correct origin format

```txt
https://app.example.com
```

### Incorrect origin format

```txt
https://app.example.com/ws
```

---

## 8. Middleware Correctness Sign-Off

The middleware runner is callback-based.

```js
middleware(req, socket, head, next);
```

It does not await returned promises.

### Correct async middleware

```js
router.use((req, socket, head, next) => {
  verifyUpgrade(req)
    .then(() => next())
    .catch(next);
});
```

### Incorrect async middleware

```js
router.use(async (req, socket, head, next) => {
  await verifyUpgrade(req);
  // Missing next()
});
```

### Sign-off checklist

| Check                                                                  | Required result |
| ---------------------------------------------------------------------- | --------------- |
| Every middleware path calls `next()` or `next(err)`                    | ✅ Yes           |
| Async middleware bridges to `next()`                                   | ✅ Yes           |
| Middleware does not call `next()` twice                                | ✅ Recommended   |
| Middleware avoids long blocking work                                   | ✅ Recommended   |
| Middleware does not write to the socket unless intentionally rejecting | ✅ Yes           |
| Middleware does not mutate protocol-critical headers casually          | ✅ Yes           |
| Middleware timeout wrapper exists for risky external checks            | ✅ Recommended   |

---

## 9. Middleware Failure Sign-Off

Middleware failures become HTTP responses before the WebSocket handshake.

The router uses:

```js
const code = err.statusCode || 401;
const msg = err.message || 'Unauthorized';
```

### Safe error helper

```js
function upgradeError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}
```

### Safe failures

```js
next(upgradeError(401, 'Unauthorized'));
next(upgradeError(403, 'Forbidden'));
next(upgradeError(429, 'Too Many Requests'));
```

### Sign-off checklist

| Check                                           | Required result |
| ----------------------------------------------- | --------------- |
| Every rejection sets `statusCode` intentionally | ✅ Yes           |
| Error messages are fixed strings                | ✅ Yes           |
| Error messages do not include tokens            | ✅ Yes           |
| Error messages do not include raw user input    | ✅ Yes           |
| Error messages do not include stack traces      | ✅ Yes           |
| Status text is appropriate for the status code  | ✅ Yes           |

---

## 10. Handler Safety Sign-Off

The handler receives:

```js
(ws, req)
```

`ws` is a core `WebSocketConnection`.

### Required handler assumptions

| Assumption                                                           | Correct? |
| -------------------------------------------------------------------- | -------: |
| `ws.send()` sends raw WebSocket data                                 |    ✅ Yes |
| `ws.on('message')` receives raw message events from connection layer |    ✅ Yes |
| `ws.emit('event', data)` sends a wire-level event packet             |     ❌ No |
| Handler return value is awaited                                      |     ❌ No |
| Handler returned Promise is caught by router                         |     ❌ No |

### Safe async handler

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

### Sign-off checklist

| Check                                                  | Required result |
| ------------------------------------------------------ | --------------- |
| Handler uses raw connection semantics                  | ✅ Yes           |
| Handler attaches `close` cleanup where needed          | ✅ Yes           |
| Handler catches async initialization failures          | ✅ Yes           |
| Handler validates application messages                 | ✅ Yes           |
| Handler does not assume event-socket acknowledgements  | ✅ Yes           |
| Handler does not create untracked long-lived resources | ✅ Recommended   |

---

## 11. Backpressure Sign-Off

The router forwards:

```js
outgoingHighWaterMark: this.options.outgoingHighWaterMark
```

to `WebSocketConnection`.

### Configuration

```js
const router = new ExpressSkin(server, {
  outgoingHighWaterMark: 4 * 1024 * 1024
});
```

### Sign-off checklist

| Check                                                       | Required result |
| ----------------------------------------------------------- | --------------- |
| High-volume routes have a send-rate strategy                | ✅ Yes           |
| Slow clients are handled intentionally                      | ✅ Yes           |
| `outgoingHighWaterMark` is accepted or configured           | ✅ Yes           |
| `drain` and `close` are observed when relevant              | ✅ Recommended   |
| Large payloads are limited or chunked by application policy | ✅ Recommended   |
| Broadcast-like loops avoid unbounded sends                  | ✅ Required      |

---

## 12. Heartbeat Sign-Off

The router forwards:

```js
heartbeatIntervalMs: this.options.heartbeatIntervalMs
```

to `WebSocketConnection`.

### Configuration

```js
const router = new ExpressSkin(server, {
  heartbeatIntervalMs: 30_000
});
```

### Sign-off checklist

| Check                                                           | Required result |
| --------------------------------------------------------------- | --------------- |
| Default heartbeat behavior is acceptable or configured          | ✅ Yes           |
| Long-lived connections are monitored                            | ✅ Recommended   |
| Clients support ping/pong behavior expected by connection layer | ✅ Required      |
| Close events are logged for heartbeat-related diagnosis         | ✅ Recommended   |

---

## 13. Compression Sign-Off

The router forwards:

```js
compress: true
```

to `handleUpgrade()`.

Compression processing is not performed by the router.

### Configuration

```js
const router = new ExpressSkin(server, {
  compress: true
});
```

### Sign-off checklist

| Check                                                              | Required result             |
| ------------------------------------------------------------------ | --------------------------- |
| Compression is intentionally enabled or disabled                   | ✅ Yes                       |
| Client support is tested                                           | ✅ Recommended               |
| Large text payload benefits justify CPU cost                       | ✅ Recommended               |
| Sensitive-data compression risks are considered                    | ✅ Required where applicable |
| Compression failures are diagnosed in connection layer, not router | ✅ Yes                       |

---

## 14. Listener Lifecycle Sign-Off

Every `ExpressSkin` instance attaches an `upgrade` listener.

```js
this.server.on('upgrade', (req, socket, head) =>
  this._handleUpgrade(req, socket, head)
);
```

No native teardown method exists.

### Sign-off checklist

| Check                                                            | Required result |
| ---------------------------------------------------------------- | --------------- |
| Router is constructed once per server lifecycle                  | ✅ Yes           |
| Hot reload does not accumulate router instances                  | ✅ Yes           |
| `server.listenerCount('upgrade')` is monitored in diagnostics    | ✅ Recommended   |
| Multiple upgrade owners are avoided or intentionally coordinated | ✅ Required      |
| Unmatched routes are understood to be terminal                   | ✅ Required      |
| No one expects passive pass-through behavior                     | ✅ Required      |

### Guard pattern

```js
let router;

export function installWebSockets(server) {
  if (router) return router;

  router = new ExpressSkin(server);
  router.ws('/ws', handler);

  return router;
}
```

---

## 15. Reverse Proxy and TLS Sign-Off

`ExpressSkin` does not terminate TLS and does not repair proxy forwarding.

### Required proxy behavior

| Requirement                                 | Why                          |
| ------------------------------------------- | ---------------------------- |
| Forward WebSocket upgrade requests          | Node must emit `upgrade`.    |
| Preserve or intentionally rewrite path      | Router uses `req.url`.       |
| Forward `Upgrade: websocket`                | Handshake validation.        |
| Forward `Connection: Upgrade`               | Handshake validation.        |
| Forward `Sec-WebSocket-Key`                 | Handshake validation.        |
| Forward `Sec-WebSocket-Version: 13`         | Handshake validation.        |
| Forward `Origin` when origin policy is used | Handshake origin validation. |
| Terminate TLS securely if using `wss://`    | External to router.          |

### Sign-off checklist

| Check                                                   | Required result |
| ------------------------------------------------------- | --------------- |
| Proxy WebSocket upgrade path is tested                  | ✅ Yes           |
| Public path maps to registered internal route           | ✅ Yes           |
| TLS is handled by HTTPS server or proxy                 | ✅ Yes           |
| Forwarded headers are trusted only from trusted proxies | ✅ Yes           |
| Origin behavior is tested through the proxy             | ✅ Recommended   |

---

## 16. Observability Sign-Off

The router has no built-in metrics. Observability must be added.

### Minimum recommended signals

| Signal                      | Where to collect                     |
| --------------------------- | ------------------------------------ |
| Registered route keys       | Startup diagnostic or route manifest |
| Matched upgrade count       | `router.use()`                       |
| Middleware rejection count  | Middleware wrapper                   |
| Successful connection count | Route handler                        |
| Active connection count     | Userland `Set`                       |
| Close code/reason           | `ws.on('close')`                     |
| Message count/size          | `ws.on('message')`                   |
| Duplicate listener count    | `server.listenerCount('upgrade')`    |
| Unmatched upgrade attempts  | Proxy/server-level logging           |

### Sign-off checklist

| Check                                                       | Required result |
| ----------------------------------------------------------- | --------------- |
| Matched route upgrades are observable                       | ✅ Yes           |
| Middleware failures are observable                          | ✅ Yes           |
| Successful connections are observable                       | ✅ Yes           |
| Closes are observable                                       | ✅ Yes           |
| Unmatched route attempts are observable somewhere if needed | ✅ Recommended   |
| Logs redact query strings and credentials                   | ✅ Required      |
| Metrics avoid full URL labels                               | ✅ Required      |

---

## 17. Testing Sign-Off

### Required tests

| Test                              | Purpose                                                 |
| --------------------------------- | ------------------------------------------------------- |
| Constructor listener registration | Ensures setup attaches upgrade listener.                |
| `use()` return value              | Protects non-chainable API behavior.                    |
| `ws()` handler split              | Protects route registration behavior.                   |
| Query stripping                   | Ensures `/ws?x=1` matches `/ws`.                        |
| Trailing slash mismatch           | Ensures `/ws/` does not match `/ws`.                    |
| Unmatched `404`                   | Protects failure response behavior.                     |
| Middleware order                  | Ensures global middleware runs before route middleware. |
| Middleware rejection              | Ensures status/message response behavior.               |
| Async middleware bridge           | Prevents hang regression.                               |
| Valid upgrade smoke test          | Confirms route handler is called after handshake.       |
| Origin allowlist test             | Confirms `allowedOrigins` reaches handshake.            |
| Compression negotiation test      | Confirms `compress` reaches handshake.                  |
| Duplicate listener test           | Detects repeated setup issues.                          |

### Sign-off checklist

| Check                                             | Required result    |
| ------------------------------------------------- | ------------------ |
| Router unit tests cover source-owned behavior     | ✅ Yes              |
| Handshake tests cover protocol validation         | ✅ Separate layer   |
| Connection tests cover frame/message lifecycle    | ✅ Separate layer   |
| Event/room tests are not assigned to router       | ✅ Correct boundary |
| CI runs ESM-compatible tests if using ESM imports | ✅ Required         |

---

## 18. Documentation Sign-Off

### Documentation must say

| Required statement                                                           | Status     |                     |   |                 |            |
| ---------------------------------------------------------------------------- | ---------- | ------------------- | - | --------------- | ---------- |
| `ExpressSkin` attaches to `server.on('upgrade')`                             | ✅ Required |                     |   |                 |            |
| Route matching is exact after query stripping                                | ✅ Required |                     |   |                 |            |
| Middleware is callback-style                                                 | ✅ Required |                     |   |                 |            |
| `use()` and `ws()` return `undefined`                                        | ✅ Required |                     |   |                 |            |
| Unmatched routes receive `404`                                               | ✅ Required |                     |   |                 |            |
| Middleware errors use `err.statusCode                                        |            | 401`and`err.message |   | 'Unauthorized'` | ✅ Required |
| Handshake validation is delegated                                            | ✅ Required |                     |   |                 |            |
| `WebSocketConnection` owns post-upgrade lifecycle                            | ✅ Required |                     |   |                 |            |
| No route params, wildcards, or regex matching exist                          | ✅ Required |                     |   |                 |            |
| No native teardown exists                                                    | ✅ Required |                     |   |                 |            |
| No event protocol, rooms, namespaces, Redis, WebRTC, or STUN behavior exists | ✅ Required |                     |   |                 |            |

### Documentation must not say

| Forbidden/invented claim              | Reason                               |
| ------------------------------------- | ------------------------------------ |
| `ExpressSkin` is Express middleware   | No Express import or middleware API. |
| `router.on('connection')` is emitted  | No `this.emit()` call.               |
| `use()` is chainable                  | No return value.                     |
| `ws()` is chainable                   | No return value.                     |
| Async middleware promises are awaited | Return value ignored.                |
| Route params are supported            | Direct `Map.get()`.                  |
| Wildcards are supported               | Direct `Map.get()`.                  |
| Router authenticates users            | No auth logic.                       |
| Router parses frames                  | Delegated to connection/receiver.    |
| Router handles rooms or namespaces    | Different modules.                   |

---

## 19. Final Pre-Launch Checklist

Use this as the final go/no-go list.

| Category      | Go-live question                                                    | Ready? |
| ------------- | ------------------------------------------------------------------- | -----: |
| Routes        | Are all WebSocket routes exact and registered once?                 |      ☐ |
| Auth          | Are private routes protected by middleware?                         |      ☐ |
| Origin        | Is `allowedOrigins` configured if browser clients need it?          |      ☐ |
| Middleware    | Does every middleware call `next()` or `next(err)`?                 |      ☐ |
| Async         | Are async checks bridged to callback middleware?                    |      ☐ |
| Errors        | Are middleware error messages fixed and non-sensitive?              |      ☐ |
| Handler       | Do handlers use raw `WebSocketConnection` semantics?                |      ☐ |
| Messages      | Are incoming messages validated by handlers?                        |      ☐ |
| Compression   | Is `compress` intentionally configured?                             |      ☐ |
| Backpressure  | Is send volume controlled or high-water mark configured?            |      ☐ |
| Heartbeat     | Is heartbeat behavior accepted or configured?                       |      ☐ |
| Proxy         | Are upgrade headers forwarded correctly?                            |      ☐ |
| TLS           | Is TLS handled outside this module if needed?                       |      ☐ |
| Lifecycle     | Is only one router instance attached per server lifecycle?          |      ☐ |
| Observability | Are matched upgrades, connections, closes, and failures observable? |      ☐ |
| Tests         | Do tests cover route, middleware, failure, and valid upgrade paths? |      ☐ |
| Docs          | Does documentation match source behavior without invented APIs?     |      ☐ |

---

## 20. Example Production-Ready Setup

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
  compress: false,
  heartbeatIntervalMs: 30_000,
  outgoingHighWaterMark: 4 * 1024 * 1024
});

function unauthorized() {
  const err = new Error('Unauthorized');
  err.statusCode = 401;
  return err;
}

function requireWsToken(req, socket, head, next) {
  if (req.headers['x-ws-token'] !== process.env.WS_TOKEN) {
    next(unauthorized());
    return;
  }

  next();
}

router.use((req, socket, head, next) => {
  console.log('[ws matched upgrade]', {
    path: req.url.split('?')[0]
  });

  next();
});

router.ws('/ws/private', requireWsToken, (ws, req) => {
  const startedAt = Date.now();

  ws.on('message', (message, isBinary) => {
    if (isBinary) {
      ws.close(1003, 'Binary not supported');
      return;
    }

    ws.send(`echo: ${message}`);
  });

  ws.on('close', (code, reason) => {
    console.log('[ws closed]', {
      path: req.url.split('?')[0],
      code,
      reason,
      durationMs: Date.now() - startedAt
    });
  });

  ws.send('connected');
});

server.listen(3000);
```

### Why this setup passes the router readiness review

| Requirement          | How it is satisfied                                |
| -------------------- | -------------------------------------------------- |
| Exact route          | `/ws/private`                                      |
| Pre-handshake auth   | `requireWsToken` route middleware                  |
| Safe error           | Fixed `Unauthorized` message                       |
| Origin policy        | `allowedOrigins` configured                        |
| Compression stance   | Explicitly disabled                                |
| Heartbeat            | Explicitly configured                              |
| Backpressure         | Explicit high-water mark                           |
| Observability        | Matched upgrade and close logs                     |
| Raw connection usage | Uses `ws.send()`, `ws.on('message')`, `ws.close()` |
| HTTP separation      | Normal HTTP health endpoint remains separate       |

---

## 21. Sign-Off Summary by Role

### Application engineer

Approve when:

```txt
routes are exact
handlers use raw WebSocketConnection correctly
middleware completes correctly
messages are validated
```

### Security engineer

Approve when:

```txt
private routes authenticate before handshake
origins are allowlisted when needed
errors do not leak secrets
credentials are not logged or passed in URLs
```

### SRE/platform engineer

Approve when:

```txt
proxy forwards upgrade headers
TLS is terminated correctly
listener count is stable
observability exists
backpressure and heartbeat are understood
```

### Maintainer/documentation owner

Approve when:

```txt
docs describe only the source-proven API
internals are marked internal
adjacent modules are not attributed to router
failure responses are exact
```

---

## 22. Chapter 20 Key Guarantees

✅ Confirmed:

* `ExpressSkin` is suitable for exact-path raw WebSocket routing on a Node HTTP-style server.
* The constructor attaches an `upgrade` listener immediately.
* Route matching strips query strings and uses exact path lookup.
* Middleware runs only after route match and before handshake.
* Middleware is callback-style.
* Middleware failures are converted into HTTP responses using `err.statusCode || 401` and `err.message || 'Unauthorized'`.
* The full options object is forwarded to `handleUpgrade()`.
* `heartbeatIntervalMs` and `outgoingHighWaterMark` are passed to `WebSocketConnection`.
* Route handlers receive `(ws, req)`.
* Post-upgrade behavior belongs to `WebSocketConnection` and application handlers.
* Production readiness depends on external auth, proxy/TLS controls, observability, tests, and lifecycle discipline.

❌ Not implemented in this module:

* Built-in authentication.
* Built-in authorization.
* Built-in metrics.
* Built-in logging.
* Built-in route validation.
* Built-in middleware timeout.
* Built-in duplicate listener prevention.
* Native teardown.
* Passive sub-routing.
* Route params, wildcards, or regex matching.
* Promise-aware middleware.
* Async handler awaiting.
* TLS termination.
* Rate limiting.
* JSON event protocol, acknowledgements, rooms, namespaces, Redis relay, WebRTC signaling, or STUN behavior.

⚠️ Needs verification outside this file:

* Deployment-specific reverse proxy behavior.
* TLS termination configuration.
* Application-specific authentication and authorization implementation.
* Core handshake and connection behavior after future source changes.
* Package-level public export path.
* Minimum Node.js version.
* Whether re-uploaded source files differ from the local workspace copy.

---

Reply: “Begin Chapter 21” to continue.
