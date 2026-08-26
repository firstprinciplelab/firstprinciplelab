# **RawNode WebSocket — src/ws/skins/router/index.js Documentation**

## **CHAPTER 19 — Security Threat Model, Abuse Resistance, and Safe Deployment Controls**

## *(Production-Grade, Enterprise-Level Documentation)*

## 1. Chapter Summary

This chapter documents the security model for `ExpressSkin`. The module is a pre-handshake WebSocket routing skin. It does **not** authenticate users, parse sessions, terminate TLS, enforce rate limits, validate message schemas, track active connections, or inspect WebSocket frames. It provides three security-relevant hooks: exact route matching, pre-handshake middleware, and forwarding of handshake options such as `allowedOrigins` and `compress` into the core handshake dependency.

> Source availability note
> Some previously uploaded files have expired from the file-search layer. Re-upload the source files if you want a fresh line-cited audit or want to switch to another module. This chapter continues from the local router source already used in the previous chapters.

---

## 2. Security Boundary Overview

`ExpressSkin` sits before the WebSocket handshake and before frame parsing.

```txt
Client upgrade request
  │
  ▼
ExpressSkin
  │
  ├─ exact route match
  ├─ global middleware
  ├─ route middleware
  └─ handleUpgrade(req, socket, head, options)
       │
       ▼
     WebSocketConnection
       │
       ├─ frame parsing
       ├─ message events
       ├─ heartbeat
       ├─ compression runtime
       ├─ close lifecycle
       └─ backpressure
```

Security ownership is split:

| Layer                            | Security responsibilities                                                                                                                  |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `ExpressSkin`                    | Reject unmatched routes, run pre-handshake middleware, convert middleware errors into HTTP responses, forward options to handshake.        |
| `handleUpgrade()`                | Validate HTTP Upgrade shape, WebSocket version, origin policy, and extension negotiation.                                                  |
| `WebSocketConnection` / receiver | Enforce frame-level protocol behavior after the socket is upgraded.                                                                        |
| Application code                 | Authenticate users, authorize routes, validate message payloads, avoid leaking secrets, track connections, and enforce application policy. |
| Deployment/proxy                 | TLS, rate limiting, upgrade forwarding, IP filtering, logging policy, and DDoS controls.                                                   |

---

## 3. Threat Model Summary

| Threat                              |                  Native router protection | Required additional control                        |
| ----------------------------------- | ----------------------------------------: | -------------------------------------------------- |
| Unknown WebSocket path              | ✅ Router writes `404` and destroys socket | Register exact routes intentionally.               |
| Unauthorized user on known path     |                            ❌ Not built in | Middleware authentication.                         |
| Cross-site WebSocket hijacking risk |                  ⚠️ Option forwarded only | Configure `allowedOrigins` and authenticate users. |
| Invalid WebSocket headers           |                               ❌ Delegated | `handleUpgrade()` validates.                       |
| Wrong WebSocket version             |                               ❌ Delegated | `handleUpgrade()` validates strict version `13`.   |
| Unmasked client frames              |                               ❌ Delegated | Receiver/connection enforces.                      |
| Oversized messages                  |                               ❌ Delegated | Core receiver/connection limits.                   |
| Slow or stuck middleware            |                              ❌ No timeout | Middleware timeouts and server/proxy limits.       |
| Duplicate upgrade listeners         |                                ❌ No guard | Construct router once per server.                  |
| Sensitive error leakage             |            ⚠️ Router writes `err.message` | Use fixed middleware error messages.               |
| Query-token leakage                 |                            ❌ No redaction | Avoid query credentials or redact logs.            |
| Backpressure abuse                  |                   ❌ Option forwarded only | Tune `outgoingHighWaterMark`, throttle sends.      |
| Compression CPU/memory pressure     |                               ❌ Delegated | Enable `compress` intentionally and monitor.       |
| Event-packet abuse                  |                         ❌ Not this module | Use event/realtime layer validation if applicable. |

---

## 4. Trust Boundaries

### Untrusted inputs

Treat these as untrusted:

```txt
req.url
req.headers
req.headers.origin
req.headers.connection
req.headers.upgrade
req.headers['sec-websocket-key']
req.headers['sec-websocket-version']
req.headers['sec-websocket-extensions']
query string values
cookies
custom headers
message payloads after upgrade
```

`ExpressSkin` only uses `req.url` for route matching:

```js
const path = url.split('?')[0];
return this.routes.get(path);
```

It does not validate, normalize, decode, or sanitize URL content beyond splitting on `?`.

### Trusted configuration

Treat these as trusted application configuration:

```txt
registered route paths
registered middleware functions
registered route handlers
constructor options
allowedOrigins
compress
heartbeatIntervalMs
outgoingHighWaterMark
```

Do not allow untrusted users to mutate router configuration, route registration, or middleware registration at runtime.

---

## 5. Route Exposure Controls

`ExpressSkin` accepts only exact paths registered through:

```js
router.ws(path, ...handlers);
```

### Good route exposure

```js
router.ws('/ws/health', healthHandler);
router.ws('/ws/private', requireAuth, privateHandler);
router.ws('/ws/admin', requireAdmin, adminHandler);
```

### Risky expectations

```js
router.ws('/ws/*', handler);      // literal path only
router.ws('/ws/:room', handler);  // literal path only
```

These do not create wildcard or parameterized security boundaries.

### Route security checklist

| Check                                                 | Expected      |
| ----------------------------------------------------- | ------------- |
| Every route path is exact                             | ✅ Yes         |
| Sensitive routes have middleware                      | ✅ Yes         |
| Admin routes are separate from public routes          | ✅ Recommended |
| Duplicate route paths are avoided                     | ✅ Recommended |
| Trailing slash behavior is intentional                | ✅ Required    |
| Dynamic values are parsed and validated in middleware | ✅ Required    |

---

## 6. Unmatched Route Rejection

When no route matches, the router writes:

```txt
HTTP/1.1 404 Not Found
Connection: close
```

Then destroys the socket.

### Security benefit

Unknown paths do not reach:

* global middleware
* route middleware
* handshake validation
* `WebSocketConnection`
* route handlers

### Security limitation

Because middleware does not run for unmatched paths, middleware-based logging, rate limits, or authentication metrics do not see unmatched upgrade attempts.

### Deployment control

Use reverse proxy logs, server-level logging, or perimeter rate limiting to observe unmatched traffic.

```js
server.on('upgrade', (req, socket, head) => {
  console.log('[upgrade seen]', {
    path: req.url?.split?.('?')?.[0] ?? null
  });

  // Do not write to or destroy the socket here unless this listener owns routing.
});
```

---

## 7. Authentication Controls

`ExpressSkin` does not authenticate. Use middleware.

### Header-token example

```js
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
  ws.send('authenticated');
});
```

### Middleware placement

Authentication middleware runs before:

```js
handleUpgrade(req, socket, head, this.options);
```

That means unauthorized clients can be rejected with an HTTP response before the WebSocket handshake succeeds.

### Authentication checklist

| Check                                         | Expected      |
| --------------------------------------------- | ------------- |
| Middleware exists for private routes          | ✅ Required    |
| Middleware calls `next()` on success          | ✅ Required    |
| Middleware calls `next(err)` on failure       | ✅ Required    |
| Failure message is fixed and safe             | ✅ Required    |
| Credentials are not placed in status text     | ✅ Required    |
| Query-string tokens are avoided when possible | ✅ Recommended |

---

## 8. Authorization Controls

Authentication identifies the client. Authorization decides what the client may access.

### Route-level role check

```js
function requireRole(role) {
  return (req, socket, head, next) => {
    const actualRole = req.headers['x-role'];

    if (actualRole !== role) {
      const err = new Error('Forbidden');
      err.statusCode = 403;
      next(err);
      return;
    }

    next();
  };
}

router.ws('/ws/admin', requireRole('admin'), (ws, req) => {
  ws.send('admin route connected');
});
```

### Safe rejection responses

```txt
HTTP/1.1 403 Forbidden
Connection: close
```

Avoid detailed status messages such as:

```txt
Forbidden: user alice lacks admin for /ws/admin
```

because the router writes `err.message` directly into the HTTP status line.

---

## 9. Origin Policy and CSWSH Risk

WebSocket connections from browsers can include an `Origin` header. `ExpressSkin` does not inspect it directly. It forwards `allowedOrigins` to the handshake dependency.

### Configure origin allowlist

```js
const router = new ExpressSkin(server, {
  allowedOrigins: ['https://app.example.com']
});
```

### Important distinction

| Control                   | Purpose                                                                      |
| ------------------------- | ---------------------------------------------------------------------------- |
| `allowedOrigins`          | Limits browser-origin upgrade attempts when enforced by the handshake layer. |
| Authentication middleware | Proves or verifies the user/client identity.                                 |
| Authorization middleware  | Decides access to routes or resources.                                       |

Origin allowlisting is not a replacement for authentication.

### Origin checklist

| Check                                          | Expected                      |
| ---------------------------------------------- | ----------------------------- |
| Browser clients have a known origin            | ✅ Required for allowlist      |
| `allowedOrigins` contains exact origin strings | ✅ Required                    |
| Origins do not include paths                   | ✅ Required                    |
| Missing origin behavior is tested              | ✅ Recommended                 |
| Authentication still exists                    | ✅ Required for private routes |

---

## 10. Credential Handling

### Avoid query-string secrets

This is risky:

```txt
/ws/private?token=secret
```

Reasons:

| Location           | Risk            |
| ------------------ | --------------- |
| Browser history    | Secret exposure |
| Reverse proxy logs | Secret exposure |
| Application logs   | Secret exposure |
| Shared URLs        | Secret exposure |
| Error traces       | Secret exposure |

### Prefer headers or secure cookies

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

### Redact if logging URLs

```js
function safePath(rawUrl) {
  return rawUrl.split('?')[0];
}

router.use((req, socket, head, next) => {
  console.log('[ws upgrade]', {
    path: safePath(req.url)
  });

  next();
});
```

---

## 11. Middleware Error Message Safety

The router catch path uses:

```js
const code = err.statusCode || 401;
const msg = err.message || 'Unauthorized';
socket.write(`HTTP/1.1 ${code} ${msg}\r\nConnection: close\r\n\r\n`);
```

### Safe error factory

```js
function upgradeError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

const unauthorized = () => upgradeError(401, 'Unauthorized');
const forbidden = () => upgradeError(403, 'Forbidden');
```

### Safe usage

```js
if (!allowed) {
  next(forbidden());
  return;
}
```

### Unsafe usage

```js
next(new Error(`Invalid token ${token}`));
```

### Error message checklist

| Check                           | Expected      |
| ------------------------------- | ------------- |
| Message is fixed                | ✅ Yes         |
| Message is short                | ✅ Yes         |
| Message excludes tokens         | ✅ Yes         |
| Message excludes usernames      | ✅ Recommended |
| Message excludes stack traces   | ✅ Required    |
| Message excludes raw user input | ✅ Required    |

---

## 12. Middleware Timeout and Stalling Risk

`_runMiddleware()` advances only when middleware calls `next()`.

A middleware that never calls `next()` stalls the upgrade.

### Risky middleware

```js
router.use(async (req, socket, head, next) => {
  await authorize(req);
  // Missing next()
});
```

### Safe async bridge

```js
router.use((req, socket, head, next) => {
  authorize(req)
    .then(() => next())
    .catch(next);
});
```

### Timeout wrapper

```js
function withTimeout(middleware, ms = 1000) {
  return (req, socket, head, next) => {
    let done = false;

    const timer = setTimeout(() => {
      if (done) return;
      done = true;

      const err = new Error('Unauthorized');
      err.statusCode = 401;
      next(err);
    }, ms);

    middleware(req, socket, head, (err) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      next(err);
    });
  };
}
```

### Security value

A timeout wrapper helps prevent sockets from being held open indefinitely by stalled middleware.

---

## 13. Duplicate `next()` Risk

The middleware runner does not guard against duplicate `next()` calls.

### Risky middleware

```js
router.use((req, socket, head, next) => {
  next();
  next();
});
```

### One-shot wrapper

```js
function onceMiddleware(middleware) {
  return (req, socket, head, next) => {
    let called = false;

    middleware(req, socket, head, (err) => {
      if (called) return;
      called = true;
      next(err);
    });
  };
}
```

### Use

```js
router.use(onceMiddleware((req, socket, head, next) => {
  next();
}));
```

This wrapper is userland behavior. The native router does not include duplicate-callback protection.

---

## 14. Compression Security Considerations

The router forwards `compress` to the handshake dependency:

```js
const router = new ExpressSkin(server, {
  compress: true
});
```

The router does not compress or decompress data itself.

### Risks to consider

| Risk                                 | Owner                         |
| ------------------------------------ | ----------------------------- |
| CPU overhead from compression        | Connection/compressor layer   |
| Memory pressure from compression     | Connection/compressor layer   |
| Compression side-channel concerns    | Application/deployment policy |
| Unexpected client extension behavior | Handshake/connection layer    |

### Safer deployment stance

| Scenario                                        | Recommendation                          |
| ----------------------------------------------- | --------------------------------------- |
| Small high-frequency messages                   | Consider leaving compression disabled.  |
| Large repetitive text payloads                  | Compression may be useful.              |
| Sensitive mixed secret/user-controlled payloads | Evaluate compression risk carefully.    |
| Unknown clients                                 | Test behavior before enabling globally. |

`ExpressSkin` exposes no compression tuning beyond forwarding `compress` and passing the negotiated extension string to `WebSocketConnection`.

---

## 15. Backpressure Abuse Resistance

The router forwards:

```js
outgoingHighWaterMark: this.options.outgoingHighWaterMark
```

to `WebSocketConnection`.

### Configure a cap

```js
const router = new ExpressSkin(server, {
  outgoingHighWaterMark: 4 * 1024 * 1024
});
```

### Application-level controls

| Risk                                    | Control                                       |
| --------------------------------------- | --------------------------------------------- |
| Slow clients accumulating outbound data | Respect connection backpressure behavior.     |
| Broadcast bursts                        | Batch or throttle sends.                      |
| Large messages                          | Limit application payload size.               |
| Feed routes with many updates           | Use drop/coalesce strategy for stale updates. |

### Handler pattern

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

The router does not enforce application send rate.

---

## 16. Heartbeat and Idle Connection Controls

The router forwards:

```js
heartbeatIntervalMs: this.options.heartbeatIntervalMs
```

to the connection layer.

### Configure heartbeat

```js
const router = new ExpressSkin(server, {
  heartbeatIntervalMs: 30_000
});
```

### Security value

Heartbeat behavior can help detect dead peers and clean up stale connections, but implementation belongs to `WebSocketConnection`.

### Application controls

| Concern                               | Control                                     |
| ------------------------------------- | ------------------------------------------- |
| Long-lived idle clients               | Tune heartbeat in connection options.       |
| Resource exhaustion from idle sockets | Combine heartbeat with server/proxy limits. |
| Clients that do not respond properly  | Observe close logs and client behavior.     |

---

## 17. Duplicate Listener and Hot-Reload Risk

Every `ExpressSkin` instance registers a new `upgrade` listener.

### Risk

```js
new ExpressSkin(server);
new ExpressSkin(server);
new ExpressSkin(server);
```

This can create multiple upgrade listeners. Because unmatched routes are actively rejected, one router can destroy a socket intended for another listener.

### Guard

```js
let router;

export function installWebSockets(server) {
  if (router) return router;

  router = new ExpressSkin(server);
  router.ws('/ws', handler);

  return router;
}
```

### Monitor

```js
console.log('upgrade listeners:', server.listenerCount('upgrade'));
```

### Security impact

Unexpected duplicate listeners can cause:

* wrong route ownership
* unexpected `404`
* inconsistent auth behavior
* upgrade handling races
* confusing incident response

---

## 18. Passive Routing Is Not Native

`ExpressSkin` does not pass unmatched upgrades through.

Unmatched route behavior:

```txt
HTTP/1.1 404 Not Found
Connection: close
```

Then socket destruction.

### Risky multi-engine setup

```js
const rawRouter = new ExpressSkin(server);
rawRouter.ws('/raw', rawHandler);

attachOtherRealtimeEngine(server);
```

If `rawRouter` sees the other engine’s path first, it may reject it.

### Safer options

| Need                         | Safer approach                                                         |
| ---------------------------- | ---------------------------------------------------------------------- |
| Multiple raw WebSocket paths | One `ExpressSkin` instance with multiple routes.                       |
| Raw router plus event engine | Separate servers/ports or a carefully controlled top-level dispatcher. |
| Passive matching             | Requires different abstraction or source changes.                      |

---

## 19. Message Payload Validation

`ExpressSkin` does not validate messages after the route handler receives `ws`.

### Raw JSON validation example

```js
router.ws('/ws/json', (ws) => {
  ws.on('message', (message, isBinary) => {
    if (isBinary) {
      ws.close(1003, 'Binary not supported');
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

    if (
      typeof packet !== 'object' ||
      packet === null ||
      typeof packet.type !== 'string'
    ) {
      ws.send(JSON.stringify({
        type: 'error',
        data: { code: 'BAD_PACKET' }
      }));
      return;
    }

    ws.send(JSON.stringify({
      type: 'echo',
      data: packet
    }));
  });
});
```

### Application responsibility

| Concern                   | Owner                                     |
| ------------------------- | ----------------------------------------- |
| JSON parsing              | Route handler                             |
| Schema validation         | Route handler                             |
| Authorization per message | Route handler or higher-level event layer |
| Rate limiting messages    | Route handler/deployment                  |
| Reserved event protection | Event/realtime modules, not router        |

---

## 20. Rate Limiting

`ExpressSkin` does not implement rate limiting.

### Pre-handshake rate limiting

Use middleware or deployment controls.

```js
const attempts = new Map();

function simpleIpLimit(limit, windowMs) {
  return (req, socket, head, next) => {
    const ip = req.socket?.remoteAddress || 'unknown';
    const now = Date.now();
    const bucket = attempts.get(ip) || { count: 0, resetAt: now + windowMs };

    if (now > bucket.resetAt) {
      bucket.count = 0;
      bucket.resetAt = now + windowMs;
    }

    bucket.count += 1;
    attempts.set(ip, bucket);

    if (bucket.count > limit) {
      const err = new Error('Too Many Requests');
      err.statusCode = 429;
      next(err);
      return;
    }

    next();
  };
}

router.use(simpleIpLimit(100, 60_000));
```

### Limitations

| Limitation          | Notes                                                                          |
| ------------------- | ------------------------------------------------------------------------------ |
| Only matched routes | `router.use()` does not see unmatched paths.                                   |
| In-memory only      | Does not work across multiple processes/nodes.                                 |
| IP trust            | Reverse proxies may require trusted forwarded IP handling outside this module. |

For production, prefer proxy or infrastructure rate limits when available.

---

## 21. TLS and Transport Security

`ExpressSkin` does not create TLS servers or manage certificates.

### Required external controls

| Control                    | Owner                                 |
| -------------------------- | ------------------------------------- |
| TLS certificate management | HTTPS server or reverse proxy         |
| `wss://` termination       | HTTPS server or reverse proxy         |
| HSTS                       | HTTP layer/proxy                      |
| ALPN                       | TLS server/proxy                      |
| Secure cookies             | HTTP application/proxy/browser policy |

### Router expectation

The provided server must emit compatible `upgrade` events. The router does not know whether the original client connected with `ws://` or `wss://`.

---

## 22. Reverse Proxy Security

The router sees what the proxy forwards.

### Proxy checklist

| Header/path                               | Required for                          |
| ----------------------------------------- | ------------------------------------- |
| Path preserved or intentionally rewritten | Route matching                        |
| `Upgrade: websocket`                      | Handshake validation                  |
| `Connection: Upgrade`                     | Handshake validation                  |
| `Sec-WebSocket-Key`                       | Handshake validation                  |
| `Sec-WebSocket-Version: 13`               | Handshake validation                  |
| `Origin`                                  | Origin allowlist                      |
| Client IP forwarding                      | Application rate limiting, if trusted |

### Warning

Do not trust forwarded headers such as `X-Forwarded-For` unless the proxy boundary is trusted and configured correctly.

---

## 23. Secure Production Template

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
  ws.on('message', (message, isBinary) => {
    if (isBinary) {
      ws.close(1003, 'Binary not supported');
      return;
    }

    ws.send(`echo: ${message}`);
  });

  ws.on('close', (code, reason) => {
    console.log('[ws closed]', { code, reason });
  });

  ws.send('connected');
});

server.listen(3000);
```

### Why this is safer

| Control            | Purpose                                     |
| ------------------ | ------------------------------------------- |
| Exact route        | Avoids accidental broad exposure.           |
| `allowedOrigins`   | Provides handshake origin policy input.     |
| `compress: false`  | Avoids compression cost/risk unless needed. |
| Fixed auth error   | Prevents sensitive status text.             |
| Header-based token | Avoids query-string credential exposure.    |
| Path-only logging  | Avoids query secret leakage.                |
| Message type check | Rejects unsupported binary messages.        |
| Close logging      | Supports incident response.                 |

---

## 24. Security Review Checklist

| Area               | Question                                                                |
| ------------------ | ----------------------------------------------------------------------- |
| Route exposure     | Are all WebSocket paths exact and intentional?                          |
| Auth               | Does every private route have middleware?                               |
| Authorization      | Are admin/private routes separated and checked?                         |
| Origin             | Is `allowedOrigins` configured for browser clients?                     |
| Errors             | Are middleware errors fixed and non-sensitive?                          |
| Credentials        | Are tokens absent from URLs and logs?                                   |
| Middleware         | Does every middleware call `next()` or `next(err)`?                     |
| Async middleware   | Are promises bridged to `next()`?                                       |
| Timeouts           | Are slow middleware and idle sockets bounded externally or by wrappers? |
| Compression        | Is `compress` intentionally enabled or disabled?                        |
| Backpressure       | Is `outgoingHighWaterMark` configured for high-volume routes?           |
| Listener lifecycle | Is only one router instance attached per server?                        |
| Logging            | Are full URLs, cookies, and auth headers redacted?                      |
| Message validation | Are payloads parsed and validated by handlers?                          |
| Proxy              | Are upgrade headers and origin forwarded correctly?                     |
| TLS                | Is `wss://` terminated securely outside this module?                    |

---

## 25. Security Non-Guarantees

`ExpressSkin` does **not** guarantee:

| Non-guarantee                   | Reason                                                        |
| ------------------------------- | ------------------------------------------------------------- |
| User authentication             | No auth logic exists.                                         |
| Session parsing                 | No cookie/session parser exists.                              |
| Authorization                   | Must be middleware/application logic.                         |
| CSWSH prevention by itself      | Origin policy is forwarded; authentication is still required. |
| TLS                             | Not implemented.                                              |
| Rate limiting                   | Not implemented.                                              |
| Middleware timeout              | Not implemented.                                              |
| Duplicate listener prevention   | Not implemented.                                              |
| Sensitive error redaction       | Not implemented.                                              |
| Query redaction                 | Not implemented.                                              |
| Message schema validation       | Not implemented.                                              |
| Frame-level protocol validation | Delegated to receiver/connection.                             |
| Compression safety tuning       | Not implemented in router.                                    |
| Active connection limits        | Not implemented.                                              |
| Distributed abuse controls      | Not implemented.                                              |

---

## 26. Chapter 19 Key Guarantees

✅ Confirmed:

* `ExpressSkin` rejects unmatched routes with `HTTP/1.1 404 Not Found` and socket destruction.
* Middleware runs only after a route match and before `handleUpgrade()`.
* Middleware is the correct native hook for pre-handshake authentication and authorization.
* Middleware failures use `err.statusCode || 401` and `err.message || 'Unauthorized'`.
* `err.message` is written into the HTTP status line.
* `allowedOrigins` is stored and forwarded to the handshake dependency.
* `compress` is stored and forwarded to the handshake dependency.
* `heartbeatIntervalMs` and `outgoingHighWaterMark` are forwarded to `WebSocketConnection`.
* Route handlers receive a raw `WebSocketConnection` and must validate application messages themselves.
* The router does not pass unmatched upgrades through to other handlers.
* The constructor adds an upgrade listener per instance.

❌ Not implemented in this module:

* Built-in authentication.
* Built-in authorization.
* Session or cookie parsing.
* TLS termination.
* Rate limiting.
* Middleware timeout.
* Duplicate `next()` guard.
* Credential redaction.
* Structured security logging.
* Active connection limits.
* Message schema validation.
* Compression tuning.
* Passive sub-routing.
* Duplicate listener prevention.
* Event protocol security, rooms, namespaces, Redis relay, WebRTC signaling, or STUN controls.

⚠️ Needs verification outside this file:

* Reverse proxy trust and header forwarding.
* TLS termination configuration.
* Production logging and redaction policy.
* Higher-level wrapper security behavior.
* Core handshake and connection behavior after future source changes.
* Whether re-uploaded source files differ from the current local workspace copy.

---

Reply: “Begin Chapter 20” to continue.
