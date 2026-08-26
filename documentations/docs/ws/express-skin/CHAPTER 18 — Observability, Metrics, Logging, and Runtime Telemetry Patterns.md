# **RawNode WebSocket — src/ws/skins/router/index.js Documentation**

## **CHAPTER 18 — Observability, Metrics, Logging, and Runtime Telemetry Patterns**

## *(Production-Grade, Enterprise-Level Documentation)*

## 1. Chapter Summary

This chapter documents observability patterns for `ExpressSkin`. The module itself does **not** include a logger, metrics registry, tracing system, active connection counter, request ID generator, or built-in debug mode. Observability must be added in userland by using the source-proven hooks that exist: global middleware through `use(fn)`, route middleware through `ws(path, ...handlers)`, route handlers receiving `(ws, req)`, and connection events emitted by the downstream `WebSocketConnection`.

> Source availability note
> Some earlier uploaded files have expired from the file-search layer. This chapter continues from the router source available in the local workspace. Re-upload the source files if you want a fresh line-cited audit or want to switch to another module.

---

## 2. Native Observability Surface

`ExpressSkin` exposes no dedicated telemetry API.

| Observability need              |                             Native router support | Userland pattern                                       |
| ------------------------------- | ------------------------------------------------: | ------------------------------------------------------ |
| Log matched upgrade attempts    |                              ✅ Through middleware | `router.use((req, socket, head, next) => ...)`         |
| Log unmatched upgrades          |                   ❌ Not through router middleware | Server-level `upgrade` listener or external proxy logs |
| Count matched upgrades          |                              ✅ Through middleware | Increment counter in `router.use()`                    |
| Count middleware rejections     |                     ✅ Through middleware wrappers | Wrap auth/middleware errors before `next(err)`         |
| Count successful connections    |                           ✅ Through route handler | Increment when `(ws, req)` handler runs                |
| Count closes                    |                        ✅ Through `ws.on('close')` | Attach listener in handler                             |
| Count messages                  |                      ✅ Through `ws.on('message')` | Attach listener in handler                             |
| Count backpressure drain events | ✅ Through `ws.on('drain')` if connection emits it | Attach listener in handler                             |
| Track active connections        |                              ❌ No native registry | Maintain a userland `Set`                              |
| Emit custom router events       |                                 ❌ Not implemented | Wrap handlers/middleware                               |
| Built-in debug logger           |                                 ❌ Not implemented | Add explicit logging                                   |

---

## 3. Observability Lifecycle Map

Telemetry can be attached at several points:

```txt
HTTP server upgrade event
  │
  ├─ server-level logging
  │    └─ can see matched and unmatched upgrade attempts
  │
  ▼
ExpressSkin route match
  │
  ├─ no route
  │    └─ router writes 404 before middleware
  │
  ▼
router.use() global middleware
  │
  ├─ matched routes only
  │
  └─ pre-handshake
  │
  ▼
route middleware
  │
  ├─ matched route only
  │
  └─ pre-handshake
  │
  ▼
handleUpgrade()
  │
  └─ handshake dependency owns 101 / 400 / 403 / 426 responses
  │
  ▼
route.handler(ws, req)
  │
  ├─ connection opened
  ├─ attach message/close/error/drain listeners
  └─ userland active connection tracking
```

The most important observability boundary:

> Warning
> `router.use()` does not run for unmatched upgrade paths. If you need telemetry for every upgrade attempt, add logging outside `ExpressSkin` at the HTTP server or reverse proxy layer.

---

## 4. Minimal Matched-Route Logging

### Goal

Log every upgrade that matches a registered WebSocket route.

### Code

```js
router.use((req, socket, head, next) => {
  console.log('[ws matched upgrade]', {
    url: req.url,
    path: req.url.split('?')[0],
    method: req.method,
    remoteAddress: req.socket?.remoteAddress ?? null
  });

  next();
});
```

### What this logs

| Field           | Meaning                                                          |
| --------------- | ---------------------------------------------------------------- |
| `url`           | Original `req.url`, including query string.                      |
| `path`          | Same path matching rule used by router: `req.url.split('?')[0]`. |
| `method`        | HTTP method passed to the upgrade request.                       |
| `remoteAddress` | Node socket remote address when available.                       |

### Limitation

This middleware logs only after a route match. If a client connects to an unregistered path and receives router `404`, this middleware does not run.

---

## 5. Safer Logging Without Sensitive Query Values

Because `req.url` may contain query tokens, do not log it blindly in production.

### Safer path-only logging

```js
router.use((req, socket, head, next) => {
  const path = req.url.split('?')[0];

  console.log('[ws matched upgrade]', {
    path,
    method: req.method,
    remoteAddress: req.socket?.remoteAddress ?? null
  });

  next();
});
```

### If query logging is necessary

Redact known sensitive keys:

```js
function redactUrl(rawUrl) {
  const url = new URL(rawUrl, 'http://localhost');

  for (const key of ['token', 'access_token', 'auth', 'password']) {
    if (url.searchParams.has(key)) {
      url.searchParams.set(key, '[redacted]');
    }
  }

  return `${url.pathname}${url.search}`;
}

router.use((req, socket, head, next) => {
  console.log('[ws matched upgrade]', {
    url: redactUrl(req.url)
  });

  next();
});
```

> Warning
> The router itself does not redact logs. Any redaction must be implemented by application code.

---

## 6. Server-Level Upgrade Logging for Unmatched Paths

### Goal

Observe unmatched upgrade attempts that never reach router middleware.

### Pattern

```js
server.on('upgrade', (req, socket, head) => {
  console.log('[server upgrade seen]', {
    path: req.url?.split?.('?')?.[0] ?? null,
    method: req.method
  });

  // Do not write to or destroy the socket here unless this listener owns routing.
});
```

### Caution

Because `ExpressSkin` also registers a server `upgrade` listener during construction, adding another listener can create ordering and ownership confusion.

| Listener behavior                |                              Safe? |
| -------------------------------- | ---------------------------------: |
| Logging only                     |                      Usually safer |
| Writing HTTP response            |                              Risky |
| Destroying socket                |                              Risky |
| Calling another WebSocket engine | Risky unless carefully coordinated |

Best practice: use one upgrade owner per server. Use additional listeners only when they are intentionally non-mutating.

---

## 7. Basic Counter Metrics

### Goal

Track matched upgrades, opened connections, closed connections, and messages.

### Userland metrics object

```js
const wsMetrics = {
  matchedUpgrades: 0,
  openedConnections: 0,
  closedConnections: 0,
  textMessages: 0,
  binaryMessages: 0,
  middlewareRejections: 0
};
```

### Matched upgrade counter

```js
router.use((req, socket, head, next) => {
  wsMetrics.matchedUpgrades += 1;
  next();
});
```

### Connection and message counters

```js
router.ws('/ws/metrics', (ws, req) => {
  wsMetrics.openedConnections += 1;

  ws.on('message', (message, isBinary) => {
    if (isBinary) {
      wsMetrics.binaryMessages += 1;
    } else {
      wsMetrics.textMessages += 1;
    }
  });

  ws.on('close', () => {
    wsMetrics.closedConnections += 1;
  });

  ws.send('metrics route connected');
});
```

### Boundary

These metrics are not emitted by `ExpressSkin`. They are application-owned counters attached through router middleware and connection event listeners.

---

## 8. Active Connection Registry

### Goal

Track currently open WebSocket connections created by a route.

### Code

```js
const activeConnections = new Set();

router.ws('/ws/tracked', (ws, req) => {
  activeConnections.add(ws);

  ws.on('close', () => {
    activeConnections.delete(ws);
  });

  ws.on('error', () => {
    // Connection error handling belongs to the connection layer.
    // Deletion should still happen on close/cleanup paths.
  });

  ws.send('tracked connection opened');
});
```

### Expose a count

```js
function getActiveConnectionCount() {
  return activeConnections.size;
}
```

### Important boundary

`ExpressSkin` does not track active connections. If a handler does not add the connection to a registry, the router will not expose one later.

---

## 9. Per-Route Metrics Wrapper

### Goal

Add consistent metrics to multiple routes without changing `ExpressSkin`.

### Wrapper

```js
function withRouteMetrics(routeName, handler) {
  return (ws, req) => {
    metrics.routes[routeName] ??= {
      opened: 0,
      closed: 0,
      textMessages: 0,
      binaryMessages: 0
    };

    const routeMetrics = metrics.routes[routeName];

    routeMetrics.opened += 1;

    ws.on('message', (message, isBinary) => {
      if (isBinary) {
        routeMetrics.binaryMessages += 1;
      } else {
        routeMetrics.textMessages += 1;
      }
    });

    ws.on('close', () => {
      routeMetrics.closed += 1;
    });

    handler(ws, req);
  };
}
```

### Usage

```js
const metrics = {
  routes: {}
};

router.ws('/ws/chat', withRouteMetrics('chat', (ws, req) => {
  ws.send('chat connected');
}));

router.ws('/ws/feed', withRouteMetrics('feed', (ws, req) => {
  ws.send('feed connected');
}));
```

### What this proves

The router calls the final route handler as `(ws, req)`, so a wrapper can intercept the connection before delegating to application logic.

---

## 10. Middleware Rejection Metrics

### Goal

Count middleware failures by route or reason.

### Error factory with metrics

```js
function rejectUpgrade(statusCode, message, reason) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.rawnodeReason = reason;
  return err;
}
```

### Middleware wrapper

```js
function withMiddlewareMetrics(name, middleware) {
  return (req, socket, head, next) => {
    middleware(req, socket, head, (err) => {
      if (err) {
        metrics.middlewareRejections ??= {};
        metrics.middlewareRejections[name] ??= 0;
        metrics.middlewareRejections[name] += 1;
      }

      next(err);
    });
  };
}
```

### Usage

```js
router.ws(
  '/ws/private',
  withMiddlewareMetrics('private-auth', (req, socket, head, next) => {
    if (req.headers['x-ws-token'] !== process.env.WS_TOKEN) {
      next(rejectUpgrade(401, 'Unauthorized', 'missing_or_invalid_token'));
      return;
    }

    next();
  }),
  (ws, req) => {
    ws.send('private connected');
  }
);
```

### Security note

The router writes `err.message` into the HTTP status line. Keep `message` safe, short, and non-sensitive. Use separate internal fields such as `err.rawnodeReason` only for internal metrics and avoid serializing them into the HTTP response.

---

## 11. Handshake-Relevant Header Logging

### Goal

Diagnose handshake failures without modifying `handleUpgrade()`.

### Matched-route middleware

```js
router.use((req, socket, head, next) => {
  console.log('[ws handshake inputs]', {
    method: req.method,
    path: req.url.split('?')[0],
    upgrade: req.headers.upgrade,
    connection: req.headers.connection,
    version: req.headers['sec-websocket-version'],
    origin: req.headers.origin,
    extensions: req.headers['sec-websocket-extensions']
  });

  next();
});
```

### Use when diagnosing

| Symptom                    | Header to inspect                                    |
| -------------------------- | ---------------------------------------------------- |
| `400 Bad Request`          | `Upgrade`, `Connection`, `Sec-WebSocket-Key`, method |
| `426 Upgrade Required`     | `Sec-WebSocket-Version`                              |
| Handshake `403 Forbidden`  | `Origin` vs `allowedOrigins`                         |
| Compression not negotiated | `Sec-WebSocket-Extensions` and `compress` option     |

### Limitation

This logs only matched routes. It will not run if route lookup fails with router `404`.

---

## 12. Connection Lifecycle Logging

### Goal

Log post-upgrade lifecycle events from the downstream `WebSocketConnection`.

### Pattern

```js
router.ws('/ws/lifecycle', (ws, req) => {
  const path = req.url.split('?')[0];

  console.log('[ws connected]', { path });

  ws.on('message', (message, isBinary) => {
    console.log('[ws message]', {
      path,
      isBinary,
      size: Buffer.isBuffer(message)
        ? message.length
        : Buffer.byteLength(String(message))
    });
  });

  ws.on('drain', () => {
    console.log('[ws drain]', { path });
  });

  ws.on('close', (code, reason) => {
    console.log('[ws close]', {
      path,
      code,
      reason
    });
  });

  ws.on('error', (err) => {
    console.log('[ws error]', {
      path,
      message: err.message
    });
  });

  ws.send('lifecycle logging enabled');
});
```

### Boundary

`ExpressSkin` does not emit these connection events. They come from the `WebSocketConnection` object passed to the route handler.

---

## 13. Request ID Correlation

### Goal

Attach a request ID during middleware and reuse it in the handler and connection logs.

### Middleware

```js
import crypto from 'node:crypto';

router.use((req, socket, head, next) => {
  req.rawnodeRequestId = crypto.randomUUID();
  next();
});
```

### Handler

```js
router.ws('/ws/correlated', (ws, req) => {
  const requestId = req.rawnodeRequestId;

  console.log('[ws connected]', { requestId });

  ws.on('message', (message, isBinary) => {
    console.log('[ws message]', {
      requestId,
      isBinary
    });
  });

  ws.on('close', (code, reason) => {
    console.log('[ws close]', {
      requestId,
      code,
      reason
    });
  });
});
```

### Boundary

`req.rawnodeRequestId` is userland metadata. The router passes the same `req` object to middleware and the handler, but it does not create this field.

---

## 14. Structured Log Schema

A production log schema should separate router-stage events from connection-stage events.

### Router-stage event fields

| Field            | Meaning                                                 |
| ---------------- | ------------------------------------------------------- |
| `event`          | Example: `ws.upgrade.matched`, `ws.middleware.rejected` |
| `requestId`      | Userland correlation ID                                 |
| `path`           | Query-stripped route path                               |
| `method`         | HTTP method                                             |
| `origin`         | Request origin when safe to log                         |
| `remoteAddress`  | Socket remote address if available                      |
| `routeMatched`   | Boolean                                                 |
| `middlewareName` | Middleware name if applicable                           |
| `statusCode`     | Rejection status code if applicable                     |

### Connection-stage event fields

| Field         | Meaning                                                            |
| ------------- | ------------------------------------------------------------------ |
| `event`       | Example: `ws.connection.open`, `ws.connection.close`, `ws.message` |
| `requestId`   | Same userland correlation ID                                       |
| `path`        | Route path                                                         |
| `messageSize` | Payload size                                                       |
| `isBinary`    | Whether received message is binary                                 |
| `closeCode`   | Close code                                                         |
| `closeReason` | Close reason                                                       |
| `durationMs`  | Connection lifetime                                                |

### Example

```js
function log(event, fields = {}) {
  console.log(JSON.stringify({
    event,
    time: new Date().toISOString(),
    ...fields
  }));
}
```

---

## 15. Duration Metrics

### Goal

Measure connection lifetime.

### Code

```js
router.ws('/ws/duration', (ws, req) => {
  const startedAt = Date.now();

  ws.on('close', (code, reason) => {
    const durationMs = Date.now() - startedAt;

    metrics.connectionDurations ??= [];
    metrics.connectionDurations.push(durationMs);

    console.log('[ws duration]', {
      path: req.url.split('?')[0],
      durationMs,
      code,
      reason
    });
  });

  ws.send('duration tracking enabled');
});
```

### Boundary

The router does not store start times. The route handler owns duration tracking.

---

## 16. Alerting Signals

Use source-derived router behavior to define alerts.

| Signal                                    | Likely owner                     | Suggested alert meaning                                        |
| ----------------------------------------- | -------------------------------- | -------------------------------------------------------------- |
| Spike in unmatched upgrade `404`          | Router route matching            | Clients using wrong path, proxy rewrite issue, scanner traffic |
| Spike in middleware `401`                 | Middleware/auth                  | Invalid credentials, auth outage, attack traffic               |
| Spike in handshake `400`                  | Handshake/proxy/client           | Bad clients or proxy not forwarding upgrade headers            |
| Spike in handshake `426`                  | Handshake/client                 | Non-RFC-6455 client or version issue                           |
| Spike in handshake `403`                  | Handshake/origin                 | Origin allowlist mismatch                                      |
| Spike in immediate close after open       | Connection/handler               | Handler error, client issue, protocol problem                  |
| Spike in `1013` close                     | Connection/backpressure          | Slow clients or excessive send rate                            |
| Rising active connections without closes  | Application/connection lifecycle | Missing cleanup, long-lived clients, monitoring needed         |
| Growing `server.listenerCount('upgrade')` | Deployment/lifecycle             | Duplicate router construction                                  |

---

## 17. Runtime Health Endpoint Pattern

`ExpressSkin` does not create HTTP endpoints. Use the surrounding HTTP server for health.

### Example

```js
const metrics = {
  matchedUpgrades: 0,
  openedConnections: 0,
  closedConnections: 0
};

const activeConnections = new Set();

const server = http.createServer((req, res) => {
  if (req.url === '/health/ws-router') {
    const body = JSON.stringify({
      upgradeListeners: server.listenerCount('upgrade'),
      activeConnections: activeConnections.size,
      matchedUpgrades: metrics.matchedUpgrades,
      openedConnections: metrics.openedConnections,
      closedConnections: metrics.closedConnections,
      routes: Array.from(router.routes.keys())
    });

    res.writeHead(200, {
      'Content-Type': 'application/json'
    });

    res.end(body);
    return;
  }

  res.writeHead(404);
  res.end('not found');
});
```

### Boundary

`router.routes` is internal state. Reading it for diagnostics is practical, but application behavior should prefer public route registration methods.

---

## 18. Tracking Active Connections with Route Labels

### Code

```js
const activeByRoute = new Map();

function trackRoute(routeName, handler) {
  return (ws, req) => {
    activeByRoute.set(routeName, (activeByRoute.get(routeName) || 0) + 1);

    ws.on('close', () => {
      activeByRoute.set(routeName, Math.max(
        0,
        (activeByRoute.get(routeName) || 1) - 1
      ));
    });

    handler(ws, req);
  };
}

router.ws('/ws/chat', trackRoute('chat', (ws) => {
  ws.send('chat connected');
}));

router.ws('/ws/feed', trackRoute('feed', (ws) => {
  ws.send('feed connected');
}));
```

### Diagnostic output

```js
console.log(Object.fromEntries(activeByRoute.entries()));
```

### Limitation

This tracks only route handlers that use the wrapper. The router does not enforce universal tracking.

---

## 19. Observing Middleware Latency

### Goal

Measure how long middleware takes before the handshake begins.

Because the router does not expose a handshake-start hook, middleware latency can be approximated by wrapping middleware.

### Wrapper

```js
function timedMiddleware(name, middleware) {
  return (req, socket, head, next) => {
    const startedAt = Date.now();

    middleware(req, socket, head, (err) => {
      const durationMs = Date.now() - startedAt;

      console.log('[ws middleware timing]', {
        name,
        path: req.url.split('?')[0],
        durationMs,
        rejected: Boolean(err)
      });

      next(err);
    });
  };
}
```

### Usage

```js
router.ws(
  '/ws/private',
  timedMiddleware('auth', (req, socket, head, next) => {
    authorize(req)
      .then(() => next())
      .catch(next);
  }),
  (ws, req) => {
    ws.send('private connected');
  }
);
```

### Boundary

This measures user middleware duration. It does not measure handshake duration unless additional instrumentation is added around the handshake dependency in a modified build.

---

## 20. Detecting Middleware Hangs

`ExpressSkin` does not include timeout detection. A wrapper can emit a warning before rejecting or before the client times out.

### Warning-only wrapper

```js
function warnIfSlowMiddleware(name, middleware, warnAfterMs = 500) {
  return (req, socket, head, next) => {
    let completed = false;

    const timer = setTimeout(() => {
      if (!completed) {
        console.warn('[ws middleware slow]', {
          name,
          path: req.url.split('?')[0],
          warnAfterMs
        });
      }
    }, warnAfterMs);

    middleware(req, socket, head, (err) => {
      completed = true;
      clearTimeout(timer);
      next(err);
    });
  };
}
```

### Rejection wrapper

```js
function timeoutMiddleware(name, middleware, timeoutMs = 1000) {
  return (req, socket, head, next) => {
    let completed = false;

    const timer = setTimeout(() => {
      if (completed) return;
      completed = true;

      const err = new Error('Unauthorized');
      err.statusCode = 401;

      console.warn('[ws middleware timeout]', {
        name,
        path: req.url.split('?')[0],
        timeoutMs
      });

      next(err);
    }, timeoutMs);

    middleware(req, socket, head, (err) => {
      if (completed) return;
      completed = true;
      clearTimeout(timer);
      next(err);
    });
  };
}
```

### Boundary

Timeout behavior is not native to `ExpressSkin`. These wrappers are userland safety tools.

---

## 21. Observability for Multiple Router Instances

Every `ExpressSkin` instance adds an upgrade listener. Monitor this value:

```js
const upgradeListeners = server.listenerCount('upgrade');
```

### Expected

| Deployment shape                                  | Expected listener count |
| ------------------------------------------------- | ----------------------: |
| One `ExpressSkin` and no other upgrade owners     |                     `1` |
| One router plus one logging-only upgrade listener |                     `2` |
| Multiple routers or repeated setup                | `>1`, inspect carefully |

### Alert example

```js
if (server.listenerCount('upgrade') > 1) {
  console.warn('[ws upgrade listener count]', {
    count: server.listenerCount('upgrade')
  });
}
```

### Warning

A high listener count is not always wrong, but it is important because `ExpressSkin` rejects unmatched routes instead of passing them through.

---

## 22. Route Manifest Observability

A route manifest can provide stable route labels and metrics labels.

### Manifest

```js
const routes = [
  {
    label: 'health',
    path: '/ws/health',
    middleware: [],
    handler(ws) {
      ws.send('ok');
    }
  },
  {
    label: 'private',
    path: '/ws/private',
    middleware: [requireAuth],
    handler(ws) {
      ws.send('private');
    }
  }
];
```

### Registration with labels

```js
for (const route of routes) {
  router.ws(
    route.path,
    ...route.middleware,
    withRouteMetrics(route.label, route.handler)
  );
}
```

### Benefits

| Benefit               | Explanation                                   |
| --------------------- | --------------------------------------------- |
| Stable metric labels  | Use `label`, not raw path with query strings. |
| Easier route auditing | All exact paths are visible in one manifest.  |
| Duplicate detection   | Validate manifest before registration.        |
| Safer dashboards      | Avoid high-cardinality query strings.         |

---

## 23. Avoiding High-Cardinality Metrics

Because `req.url` can include user-controlled query strings, avoid using full URLs as metric labels.

### Avoid

```js
metrics.count(`ws.upgrade.${req.url}`);
```

### Prefer

```js
metrics.count(`ws.upgrade.${req.url.split('?')[0]}`);
```

Or use route manifest labels:

```js
metrics.count(`ws.upgrade.${routeLabel}`);
```

### Reason

High-cardinality labels can overload metrics storage and expose sensitive query data.

---

## 24. Observability Anti-Patterns

| Anti-pattern                               | Why it is risky                    | Safer alternative                     |
| ------------------------------------------ | ---------------------------------- | ------------------------------------- |
| Logging full `req.url` with tokens         | Credential leakage                 | Log path only or redact query keys    |
| Using `router.use()` to count all upgrades | Unmatched routes bypass middleware | Add safe server/proxy-level logging   |
| Mutating socket in a logging listener      | Can break upgrade ownership        | Logging-only server listener          |
| Using full URL as metric label             | High cardinality, sensitive values | Use route path or manifest label      |
| Relying on `router.on('connection')`       | Router emits no custom event       | Wrap route handlers                   |
| Reading `router.routes` as business logic  | Internal state coupling            | Use public `ws()` plus route manifest |
| Logging `Authorization` or cookies         | Sensitive data exposure            | Redact or omit                        |
| Logging every message body                 | Privacy and storage risk           | Log sizes/types/counts                |

---

## 25. Production Observability Checklist

| Area                   | Check                                                      |
| ---------------------- | ---------------------------------------------------------- |
| Matched upgrades       | Count/log inside `router.use()`.                           |
| Unmatched upgrades     | Observe at server/proxy layer.                             |
| Middleware rejection   | Wrap auth/middleware and count `next(err)`.                |
| Handshake failures     | Log handshake-relevant headers safely on matched routes.   |
| Successful connections | Count in route handler.                                    |
| Active connections     | Maintain userland `Set` or per-route counters.             |
| Close codes            | Attach `ws.on('close')`.                                   |
| Message volume         | Count in `ws.on('message')`; avoid logging message bodies. |
| Backpressure           | Observe `drain` and close reason if connection emits them. |
| Listener duplication   | Monitor `server.listenerCount('upgrade')`.                 |
| Sensitive data         | Redact query strings, headers, cookies, and tokens.        |
| Route labels           | Prefer manifest labels over raw URLs.                      |

---

## 26. Chapter 18 Key Guarantees

✅ Confirmed:

* `ExpressSkin` has no built-in logger, metrics registry, tracing system, or debug mode.
* Matched-route observability can be added through `router.use()`.
* Route-level observability can be added through route middleware and handler wrappers.
* Connection-level observability can be added through listeners on the `WebSocketConnection` received by the route handler.
* Unmatched routes do not run global middleware.
* Unmatched route observability must be handled outside router middleware if required.
* The router does not emit a native `connection` event.
* The router does not track active connections.
* The router does not expose route labels or request IDs.
* `server.listenerCount('upgrade')` is useful for detecting duplicate router/listener installation.

❌ Not implemented in this module:

* Built-in metrics.
* Built-in structured logging.
* Built-in request IDs.
* Built-in active connection registry.
* Built-in unmatched route telemetry.
* Built-in tracing hooks.
* Built-in route labels.
* Built-in latency histograms.
* Built-in middleware timeout detection.
* Built-in sensitive-data redaction.
* Custom router telemetry events.

⚠️ Needs verification outside this file:

* Which logging/metrics backend the application uses.
* Whether deployment proxy logs unmatched upgrade attempts.
* Whether higher-level wrappers add telemetry hooks.
* Whether re-uploaded source files differ from the local workspace copy.
* Whether connection event names or close behavior change in future core connection revisions.

---

Reply: “Begin Chapter 19” to continue.
