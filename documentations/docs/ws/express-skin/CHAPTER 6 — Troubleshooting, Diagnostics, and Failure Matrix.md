# **RawNode WebSocket — src/ws/skins/router/index.js Documentation**

## **CHAPTER 6 — Troubleshooting, Diagnostics, and Failure Matrix**

## *(Production-Grade, Enterprise-Level Documentation)*

## 1. Chapter Summary

This chapter documents how to diagnose failures in `ExpressSkin` deployments. The router itself has a small failure surface: unmatched paths produce `HTTP/1.1 404 Not Found`, middleware errors produce an HTTP status derived from `err.statusCode || 401` and `err.message || 'Unauthorized'`, and successful middleware delegates protocol validation to `handleUpgrade()`. After a successful handshake, runtime socket behavior belongs to `WebSocketConnection`, not the router. 

---

## 2. Diagnostic Mental Model

Use this order when debugging an upgrade problem:

```txt
1. Did the HTTP server receive an upgrade event?
        │
        ▼
2. Did ExpressSkin match req.url.split('?')[0]?
        │
        ├─ no  → router writes 404 and destroys socket
        │
        ▼
3. Did every middleware call next()?
        │
        ├─ no  → request may hang
        ├─ err → router writes error status and destroys socket
        │
        ▼
4. Did handleUpgrade() accept the request?
        │
        ├─ no  → handshake module writes 400 / 426 / 403 and closes socket
        │
        ▼
5. Did WebSocketConnection start correctly?
        │
        ▼
6. Did the route handler attach message/close/error logic correctly?
```

`ExpressSkin` owns steps 2 and 3. It delegates step 4 to `handleUpgrade()` and step 5 onward to `WebSocketConnection`. 

---

## 3. Router Failure Points

| Stage                              | Owner                                   | Failure output                                                |
| ---------------------------------- | --------------------------------------- | ------------------------------------------------------------- |
| Route matching                     | `ExpressSkin`                           | `HTTP/1.1 404 Not Found`                                      |
| Global middleware                  | `ExpressSkin` + user middleware         | `HTTP/1.1 <code> <msg>`                                       |
| Route middleware                   | `ExpressSkin` + user middleware         | `HTTP/1.1 <code> <msg>`                                       |
| WebSocket protocol validation      | `handleUpgrade()`                       | `400 Bad Request`, `426 Upgrade Required`, or `403 Forbidden` |
| Frame parsing and socket lifecycle | `WebSocketConnection` / `FrameReceiver` | WebSocket close events or protocol close codes                |

---

## 4. Exact Router Responses

### 4.1 Unmatched route

The router writes this exact response when `_matchRoute(req.url)` returns no route:

```txt
HTTP/1.1 404 Not Found
Connection: close
```

Then it destroys the socket:

```js
socket.destroy();
```

This happens before middleware and before `handleUpgrade()`. 

---

### 4.2 Middleware failure

Middleware failure uses:

```js
const code = err.statusCode || 401;
const msg = err.message || 'Unauthorized';
```

The response format is:

```txt
HTTP/1.1 <code> <msg>
Connection: close
```

Then the router destroys the socket, but only inside the `if (socket.writable)` branch. 

---

### 4.3 Handshake failure

If middleware passes, the router calls:

```js
const extensions = handleUpgrade(req, socket, head, this.options);
if (extensions === null) return;
```

When `handleUpgrade()` returns `null`, the router stops and does not create a `WebSocketConnection`. The handshake module owns the failure response. 

The handshake dependency writes `400 Bad Request` for invalid upgrade shape, `426 Upgrade Required` for a non-`13` WebSocket version, and `403 Forbidden` when `allowedOrigins` is configured and the request origin is missing or not included. 

---

## 5. Troubleshooting Matrix

| Symptom                                                                  | Likely cause                                                                                | How to confirm                                                                      | Fix                                                                            |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Client receives `HTTP/1.1 404 Not Found`                                 | No exact route match after query stripping                                                  | Log `req.url` and compare `req.url.split('?')[0]` with registered route keys        | Register the exact path or normalize client URLs.                              |
| `/ws?token=abc` works but `/ws/` fails                                   | Query strings are ignored, trailing slashes are not                                         | Compare `/ws` vs `/ws/` in route registration                                       | Register both paths or standardize clients to one path.                        |
| Middleware never reaches route handler                                   | Middleware did not call `next()`                                                            | Add logging before and after each middleware                                        | Always call `next()` or `next(err)`.                                           |
| Async middleware appears to hang                                         | `_runMiddleware()` does not await returned promises                                         | Check whether middleware is `async` and missing `next()`                            | Wrap promise logic and call `.then(() => next()).catch(next)`.                 |
| Client receives `HTTP/1.1 401 Unauthorized`                              | Middleware threw or called `next(err)` without `err.statusCode`                             | Log the error object before calling `next(err)`                                     | Set `err.statusCode` explicitly for non-401 failures.                          |
| Client receives `HTTP/1.1 403 Forbidden` from router middleware          | Middleware created an error with `statusCode = 403`                                         | Inspect route/global middleware                                                     | Use fixed safe messages such as `Forbidden`.                                   |
| Sensitive data appears in HTTP status line                               | Middleware used a sensitive `err.message`                                                   | Inspect error construction                                                          | Never put tokens, usernames, stack traces, or raw input in `err.message`.      |
| Client receives `400 Bad Request`                                        | Handshake rejected method or required headers                                               | Confirm `GET`, `Upgrade: websocket`, `Connection: Upgrade`, and `Sec-WebSocket-Key` | Use a real WebSocket client or fix proxy upgrade header forwarding.            |
| Client receives `426 Upgrade Required`                                   | `Sec-WebSocket-Version` is not strict version `13`                                          | Inspect request headers                                                             | Use an RFC 6455 client that sends version `13`.                                |
| Client receives `403 Forbidden` before WebSocket opens                   | `allowedOrigins` forwarded to handshake and origin is missing or not allowlisted            | Inspect `Origin` header and router `allowedOrigins` option                          | Add the exact allowed origin or adjust origin policy.                          |
| Route handler is never called, but no router `404` appears               | Handshake returned `null`                                                                   | Add logging immediately before and after `handleUpgrade()` in a debug build         | Fix handshake headers, version, origin, or compression request.                |
| Route handler throws and client behavior is confusing                    | Synchronous handler error is caught after possible handshake success                        | Add try/catch inside the route handler                                              | Handle post-upgrade errors with `ws.close()` or route-level logic.             |
| `router.use(...).ws is not a function`                                   | `use()` returns `undefined`                                                                 | Check return value of `router.use()`                                                | Do not chain `use()` and `ws()`.                                               |
| `router.ws(...).ws is not a function`                                    | `ws()` returns `undefined`                                                                  | Check return value of `router.ws()`                                                 | Register routes in separate statements.                                        |
| Duplicate route behaves like the last registration                       | `Map.set(path, record)` overwrites existing route                                           | Inspect route registration order                                                    | Avoid duplicate paths or intentionally register final handler last.            |
| Route `/users/:id` never matches `/users/123`                            | Router does not implement path params                                                       | Log `req.url.split('?')[0]`                                                         | Use exact routes or parse dynamic values from `req.url`.                       |
| Global middleware does not log unmatched paths                           | Middleware only runs after a route match                                                    | Send request to an unregistered path and observe no middleware log                  | Add server-level upgrade logging if unmatched paths must be observed.          |
| Compression is not negotiated                                            | `compress` was false, client did not request `permessage-deflate`, or handshake rejected it | Inspect `Sec-WebSocket-Extensions` in request and response                          | Set `compress: true` and use a client that requests `permessage-deflate`.      |
| Connection closes with `1002 Protocol Error`                             | Receiver/connection protocol error after upgrade                                            | Listen for `close` on `WebSocketConnection`                                         | Check client masking, fragmentation, continuation sequence, and RSV1 behavior. |
| Connection closes with `1002 Protocol Error: Compression not negotiated` | Client sent RSV1 compressed frame without negotiated compression                            | Check negotiated extensions and frame RSV1 bit                                      | Enable `compress` and negotiate `permessage-deflate`, or fix client frames.    |
| Connection closes with `1007 Invalid Frame Payload Data`                 | Decompression failed for compressed message                                                 | Confirm compression negotiation and payload bytes                                   | Fix client compression behavior.                                               |
| Connection closes with `1009 Message Too Large`                          | Fragmented message exceeded `MAX_PAYLOAD` at connection layer                               | Check accumulated message size                                                      | Reduce message size or change core limits if supported elsewhere.              |
| Connection closes with `1013 Backpressure: outgoing buffer overflow`     | Core connection outbound queue exceeded high-water cap                                      | Listen for close reason and inspect send volume                                     | Increase `outgoingHighWaterMark` or reduce send rate.                          |
| Receiver error says `Protocol Error: Client frame not masked`            | Client sent an unmasked frame                                                               | Inspect raw frames or use a standards-compliant browser/client                      | Use a proper WebSocket client; client-to-server frames must be masked.         |
| Node process keeps extra upgrade behavior after hot reload               | Multiple `ExpressSkin` instances attached listeners to same server                          | Inspect `server.listenerCount('upgrade')`                                           | Construct one router per server or manage listener removal externally.         |
| Browser connects to wrong handler                                        | Multiple routers/listeners attached to same server                                          | Inspect server upgrade listeners and route registration order                       | Use a single routing layer or clearly partition paths.                         |

---

## 6. Debugging Route Matching

Route matching is simple:

```js
const path = url.split('?')[0];
return this.routes.get(path);
```

### Debug helper

```js
function debugRoutes(router) {
  console.log('registered websocket routes:', Array.from(router.routes.keys()));
}

router.use((req, socket, head, next) => {
  console.log('matched middleware for:', req.url);
  next();
});

debugRoutes(router);
```

> Warning
> `router.routes` is publicly reachable but is internal state. Use direct inspection for debugging, not as a stable application API.

### Route matching checklist

| Check                           | Expected    |
| ------------------------------- | ----------- |
| Registered path starts with `/` | Usually yes |
| Client URL path matches exactly | Required    |
| Trailing slash matches          | Required    |
| Case matches                    | Required    |
| Query string ignored            | Yes         |
| Path params supported           | No          |
| Wildcards supported             | No          |
| Regex supported                 | No          |

---

## 7. Debugging Middleware

### Middleware must call `next()`

Correct:

```js
router.use((req, socket, head, next) => {
  console.log('upgrade middleware reached');
  next();
});
```

Incorrect:

```js
router.use((req, socket, head, next) => {
  console.log('upgrade middleware reached');
  // Missing next(); upgrade flow stalls.
});
```

### Promise-returning middleware must bridge to `next()`

Correct:

```js
router.use((req, socket, head, next) => {
  verifyRequest(req)
    .then(() => next())
    .catch(next);
});
```

Incorrect:

```js
router.use(async (req, socket, head, next) => {
  await verifyRequest(req);
  // Returned Promise is not awaited by _runMiddleware().
  // Missing next().
});
```

`_runMiddleware()` calls middleware as `middleware(req, socket, head, next)` and advances only when `next()` is invoked. It catches synchronous throws but does not await returned promises. 

---

## 8. Debugging Middleware Failures

### Safe failure helper

```js
function httpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}
```

### Example

```js
router.ws(
  '/ws/admin',
  (req, socket, head, next) => {
    if (req.headers['x-role'] !== 'admin') {
      next(httpError(403, 'Forbidden'));
      return;
    }

    next();
  },
  (ws, req) => {
    ws.send('admin connected');
  }
);
```

### Failure output

```txt
HTTP/1.1 403 Forbidden
Connection: close
```

> Warning
> The router inserts `err.message` into the HTTP status line. Keep messages short, fixed, and non-sensitive.

---

## 9. Debugging Handshake Failures

Because the router delegates upgrade validation, debug handshake failures by inspecting the HTTP Upgrade request.

### Required handshake properties

The handshake dependency checks:

| Requirement                                     | Failure response when invalid |
| ----------------------------------------------- | ----------------------------- |
| `req.method === 'GET'`                          | `400 Bad Request`             |
| `headers.upgrade.toLowerCase() === 'websocket'` | `400 Bad Request`             |
| `headers.connection` includes `upgrade`         | `400 Bad Request`             |
| `Sec-WebSocket-Key` exists                      | `400 Bad Request`             |
| `Sec-WebSocket-Version` equals `13`             | `426 Upgrade Required`        |
| `allowedOrigins` match when configured          | `403 Forbidden`               |

These checks are performed by `handleUpgrade()`, not by `ExpressSkin`. 

### Debug middleware for handshake inputs

```js
router.use((req, socket, head, next) => {
  console.log('upgrade request headers:', {
    method: req.method,
    url: req.url,
    upgrade: req.headers.upgrade,
    connection: req.headers.connection,
    version: req.headers['sec-websocket-version'],
    origin: req.headers.origin,
    extensions: req.headers['sec-websocket-extensions']
  });

  next();
});
```

> Note
> This middleware only runs for matched routes. It will not log unmatched upgrade paths.

---

## 10. Debugging Origin Problems

`ExpressSkin` forwards `allowedOrigins` but does not read `req.headers.origin` itself.

```js
const router = new ExpressSkin(server, {
  allowedOrigins: ['https://app.example.com']
});
```

### Common mistakes

| Mistake                                                   | Result                                                             |
| --------------------------------------------------------- | ------------------------------------------------------------------ |
| Origin missing from browser/proxy path                    | Handshake may return `403 Forbidden` when allowlist is configured. |
| Allowlist uses `http://` but client sends `https://`      | No exact match.                                                    |
| Allowlist includes path like `https://app.example.com/ws` | Origin headers normally do not include paths.                      |
| Expecting origin to authenticate users                    | Origin is not identity.                                            |

### Confirm

Log:

```js
console.log(req.headers.origin);
```

Then compare it to the exact strings in `allowedOrigins`.

---

## 11. Debugging Compression Problems

`ExpressSkin` only forwards `compress` and passes the negotiated extension string to `WebSocketConnection`.

```js
const router = new ExpressSkin(server, {
  compress: true
});
```

The handshake dependency negotiates `permessage-deflate` only when `options.compress` is truthy and the request’s `Sec-WebSocket-Extensions` header includes `permessage-deflate`. 

### Checklist

| Check                       | Expected                                                                           |
| --------------------------- | ---------------------------------------------------------------------------------- |
| Router option `compress`    | `true`                                                                             |
| Client request header       | Includes `permessage-deflate`                                                      |
| Server response header      | Includes `Sec-WebSocket-Extensions: permessage-deflate` when negotiated            |
| Connection compressed state | Owned by `WebSocketConnection` through `extensions.includes('permessage-deflate')` |

### Important boundary

Do not debug compression inside route matching. The router does not inspect frame RSV1 bits, compress payloads, or decompress messages.

---

## 12. Debugging Post-Upgrade Protocol Errors

After a successful handshake, the core connection receives frames through `FrameReceiver`.

Relevant downstream behavior includes:

| Error or close                                    | Owner                 | Meaning                                        |
| ------------------------------------------------- | --------------------- | ---------------------------------------------- |
| `Protocol Error: Client frame not masked`         | `FrameReceiver`       | Client frame lacked mask bit.                  |
| `1002 Protocol Error`                             | `WebSocketConnection` | Receiver or frame sequencing protocol error.   |
| `1002 Protocol Error: Compression not negotiated` | `WebSocketConnection` | RSV1 was set without negotiated compression.   |
| `1007 Invalid Frame Payload Data`                 | `WebSocketConnection` | Decompression failed.                          |
| `1009 Message Too Large`                          | `WebSocketConnection` | Fragmented message exceeded payload limit.     |
| `1013 Backpressure: outgoing buffer overflow`     | `WebSocketConnection` | Outbound queue exceeded configured cap.        |
| `1006 Abnormal Closure`                           | `WebSocketConnection` | Cleanup occurred without prior explicit close. |

The receiver emits `Protocol Error: Client frame not masked` when a client frame is not masked, and `Payload too large` when a 64-bit length exceeds `MAX_PAYLOAD`.  The connection layer handles fragmentation, compression state, heartbeat, close codes, and backpressure. 

---

## 13. Debugging Route Handler Behavior

The route handler is invoked as:

```js
route.handler(ws, req);
```

Where `ws` is a `WebSocketConnection`.

### Correct raw connection usage

```js
router.ws('/ws/debug', (ws, req) => {
  console.log('handler called:', req.url);

  ws.on('message', (message, isBinary) => {
    console.log('message:', { message, isBinary });
  });

  ws.on('close', (code, reason) => {
    console.log('closed:', { code, reason });
  });
});
```

### Incorrect event-skin assumption

```js
router.ws('/ws/debug', (ws) => {
  ws.emit('chat', { text: 'hello' });
});
```

That calls `EventEmitter.emit()` locally. It does not send a JSON event packet.

Use `ws.send()` for raw WebSocket messages, or use the event/realtime modules for event packet semantics.

---

## 14. Debugging Backpressure From Router Options

`ExpressSkin` forwards `outgoingHighWaterMark` into the connection constructor:

```js
const router = new ExpressSkin(server, {
  outgoingHighWaterMark: 2 * 1024 * 1024
});
```

The router does not implement the queue. The connection module owns the queue and may close with `1013 Backpressure: outgoing buffer overflow` when its outbound queue exceeds the cap. 

### Confirm

Attach a close listener:

```js
router.ws('/ws/feed', (ws) => {
  ws.on('close', (code, reason) => {
    console.log('closed:', code, reason);
  });
});
```

### Fix patterns

| Situation               | Fix                                                         |
| ----------------------- | ----------------------------------------------------------- |
| Large bursts of sends   | Reduce send rate or batch messages.                         |
| Slow clients            | Drop, throttle, or close slow connections intentionally.    |
| Queue cap too low       | Increase `outgoingHighWaterMark`.                           |
| Large repeated payloads | Consider application-level compression or smaller messages. |

---

## 15. Debugging Heartbeat From Router Options

`ExpressSkin` forwards `heartbeatIntervalMs` into `WebSocketConnection`:

```js
const router = new ExpressSkin(server, {
  heartbeatIntervalMs: 30_000
});
```

The router does not create heartbeat timers. The core connection creates a timer and sends ping frames. 

### Confirm

In a route handler:

```js
router.ws('/ws/heartbeat-debug', (ws) => {
  ws.on('ping', (payload) => {
    console.log('client ping:', payload);
  });

  ws.on('pong', (payload) => {
    console.log('client pong:', payload);
  });

  ws.on('close', (code, reason) => {
    console.log('heartbeat-related close:', code, reason);
  });
});
```

> Note
> Heartbeat behavior after connection creation belongs to `WebSocketConnection`, not `ExpressSkin`.

---

## 16. Debugging Listener Duplication

Every `ExpressSkin` instance attaches a new server `upgrade` listener during construction:

```js
this.server.on('upgrade', (req, socket, head) =>
  this._handleUpgrade(req, socket, head)
);
```

No `close()`, `dispose()`, or listener-removal method exists in this module. 

### Confirm

```js
console.log(server.listenerCount('upgrade'));
```

### Common cause

Hot reload or repeated setup code:

```js
function boot() {
  const router = new ExpressSkin(server);
  router.ws('/ws', handler);
}

boot();
boot(); // registers another upgrade listener
```

### Fix

Create the router once during startup, or manage listener lifecycle externally.

---

## 17. Debug Logging Template

This template logs the router path, middleware entry, handshake-relevant headers, and connection lifecycle.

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
  const path = req.url.split('?')[0];

  console.log('[ws middleware]', {
    url: req.url,
    path,
    method: req.method,
    upgrade: req.headers.upgrade,
    connection: req.headers.connection,
    version: req.headers['sec-websocket-version'],
    origin: req.headers.origin,
    extensions: req.headers['sec-websocket-extensions']
  });

  next();
});

router.ws('/ws/debug', (ws, req) => {
  console.log('[ws connected]', req.url);

  ws.on('message', (message, isBinary) => {
    console.log('[ws message]', { isBinary, message });
  });

  ws.on('drain', () => {
    console.log('[ws drain]');
  });

  ws.on('close', (code, reason) => {
    console.log('[ws close]', { code, reason });
  });

  ws.send('debug route connected');
});

server.listen(3000);
```

> Warning
> Avoid logging credentials, tokens, cookies, or full URLs containing secrets in production.

---

## 18. Testing Failure Modes Manually

### 18.1 Unmatched path

Connect to:

```txt
/ws/missing
```

Expected router response:

```txt
HTTP/1.1 404 Not Found
Connection: close
```

### 18.2 Middleware rejection

```js
router.ws(
  '/ws/reject',
  (req, socket, head, next) => {
    const err = new Error('Forbidden');
    err.statusCode = 403;
    next(err);
  },
  (ws) => {
    ws.send('should not run');
  }
);
```

Expected response:

```txt
HTTP/1.1 403 Forbidden
Connection: close
```

### 18.3 Middleware hang

```js
router.ws(
  '/ws/hang',
  (req, socket, head, next) => {
    // Missing next()
  },
  (ws) => {
    ws.send('never reached');
  }
);
```

Expected result:

```txt
Client waits until its own timeout or external socket timeout.
```

### 18.4 Handshake rejection

Send a non-WebSocket HTTP request to a matched path. Expected response is owned by `handleUpgrade()`, usually `400 Bad Request` when the upgrade headers are missing. 

---

## 19. Router vs Adjacent Module Diagnosis

| Problem class               |           Diagnose in router? | Diagnose in adjacent module? |
| --------------------------- | ----------------------------: | ---------------------------: |
| Wrong URL path              |                         ✅ Yes |                         ❌ No |
| Middleware auth rejected    |                         ✅ Yes |                         ❌ No |
| Missing `Sec-WebSocket-Key` |                          ❌ No |          ✅ `handleUpgrade()` |
| Wrong WebSocket version     |                          ❌ No |          ✅ `handleUpgrade()` |
| Origin allowlist mismatch   | ❌ Router forwards option only |          ✅ `handleUpgrade()` |
| Unmasked client frame       |                          ❌ No |            ✅ `FrameReceiver` |
| Fragmentation sequencing    |                          ❌ No |      ✅ `WebSocketConnection` |
| RSV1 without compression    |                          ❌ No |      ✅ `WebSocketConnection` |
| Outbound queue overflow     |    ❌ Router forwards cap only |      ✅ `WebSocketConnection` |
| JSON event ack missing      |             ❌ Not this module |  ✅ Event skin/client modules |
| Room broadcast missing      |             ❌ Not this module |         ✅ Room/event modules |
| Namespace mismatch          |             ❌ Not this module |               ✅ `RealtimeIO` |

---

## 20. Common Misconfiguration Examples

### 20.1 Passing an Express app instead of the HTTP server

Incorrect:

```js
const app = express();
const router = new ExpressSkin(app);
```

Correct:

```js
const app = express();
const server = http.createServer(app);

const router = new ExpressSkin(server);
```

The router expects an object that emits Node-style `upgrade` events.

---

### 20.2 Registering a route without a handler

Incorrect:

```js
router.ws('/ws/missing-handler');
```

`handlers.pop()` returns `undefined`. The route record is still stored, but handler invocation later fails.

Correct:

```js
router.ws('/ws/ok', (ws, req) => {
  ws.send('connected');
});
```

---

### 20.3 Expecting wildcard behavior

Incorrect:

```js
router.ws('/ws/*', handler);
```

This registers the literal path `/ws/*`.

Correct:

```js
router.ws('/ws/chat', chatHandler);
router.ws('/ws/feed', feedHandler);
```

---

### 20.4 Expecting event-packet behavior

Incorrect:

```js
router.ws('/ws', (ws) => {
  ws.emit('message:new', { text: 'hello' });
});
```

Correct for raw router:

```js
router.ws('/ws', (ws) => {
  ws.send(JSON.stringify(['message:new', { text: 'hello' }]));
});
```

Or use the event/realtime layer if you need event packets and acknowledgements.

---

## 21. Production Observability Checklist

| Signal                            | Where to observe                                    |
| --------------------------------- | --------------------------------------------------- |
| `server.listenerCount('upgrade')` | Detect duplicate router instances                   |
| Registered route keys             | `Array.from(router.routes.keys())` in debug tooling |
| Middleware entry/exit             | User middleware logs                                |
| Middleware rejection status       | Error construction before `next(err)`               |
| Handshake request headers         | Matched-route middleware before `next()`            |
| Route handler entry               | First line of route handler                         |
| Connection close code/reason      | `ws.on('close', ...)`                               |
| Backpressure drain                | `ws.on('drain', ...)`                               |
| Message receive                   | `ws.on('message', ...)`                             |

> Warning
> `router.routes` and `router.globalMiddleware` are internal state even though JavaScript exposes them. Use them for diagnostics with caution.

---

## 22. Minimal “Known Good” Route

Use this to separate router issues from application protocol issues.

```js
router.ws('/ws/health', (ws, req) => {
  ws.send('ok');

  ws.on('message', (message, isBinary) => {
    if (!isBinary && message === 'ping') {
      ws.send('pong');
    }
  });

  ws.on('close', (code, reason) => {
    console.log('health socket closed:', code, reason);
  });
});
```

Expected behavior:

| Client action               | Expected result                                   |
| --------------------------- | ------------------------------------------------- |
| Connect to `/ws/health`     | Receives `ok`                                     |
| Send text `ping`            | Receives `pong`                                   |
| Connect to `/ws/health?x=1` | Same route matches                                |
| Connect to `/ws/health/`    | Router returns `404` unless separately registered |

---

## 23. Chapter 6 Key Guarantees

✅ Confirmed:

* Unmatched routes produce `HTTP/1.1 404 Not Found` and destroy the socket.
* Middleware runs only after a route matches.
* Middleware stack order is global middleware first, route middleware second.
* Middleware must call `next()` or `next(err)`.
* Synchronous middleware throws are caught.
* Returned middleware promises are not awaited.
* Middleware failures use `err.statusCode || 401` and `err.message || 'Unauthorized'`.
* `handleUpgrade()` owns `400`, `426`, and `403` handshake failures.
* `handleUpgrade()` returning `null` prevents `WebSocketConnection` creation.
* `WebSocketConnection` owns frame parsing, heartbeat, close codes, compression handling, and backpressure after upgrade.
* `ExpressSkin` does not expose a teardown method for its server upgrade listener.

❌ Not implemented in this module:

* Middleware timeouts.
* Promise-aware middleware.
* Route params.
* Wildcards.
* Regex routes.
* Event-packet acknowledgements.
* Room diagnostics.
* Namespace diagnostics.
* Redis relay diagnostics.
* WebRTC signaling diagnostics.
* Built-in debug logger.
* Built-in metrics.
* Listener cleanup/disposal.

⚠️ Needs verification outside this file:

* Deployment proxy upgrade forwarding.
* Package-level minimum Node.js version.
* Whether a higher-level wrapper manages router lifecycle.
* Whether application code intentionally uses multiple upgrade listeners on the same server.

---

Reply: “Begin Chapter 7” to continue.
