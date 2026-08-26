# **RawNode WebSocket — src/ws/skins/router/index.js Documentation**

## **CHAPTER 11 — Safe Extension Patterns, Wrappers, and Anti-Corruption Boundaries**

## *(Production-Grade, Enterprise-Level Documentation)*

## 1. Chapter Summary

This chapter documents how to extend around `ExpressSkin` safely without misrepresenting what the module itself implements. `ExpressSkin` exposes a small public surface: the constructor, `use(fn)`, and `ws(path, ...handlers)`. Everything else—route validation, chainability, typed request context, middleware timeouts, teardown, wildcard matching, metrics, and richer error handling—must be implemented in userland wrappers or adjacent modules unless the source code changes.

The safe extension rule is:

```txt
Wrap ExpressSkin behavior.
Do not claim ExpressSkin natively implements wrapper behavior.
```

---

## 2. Extension Boundary Map

| Concern                   | Built into `ExpressSkin`? | Safe extension approach                                  |
| ------------------------- | ------------------------: | -------------------------------------------------------- |
| Route registration        |                     ✅ Yes | Use `router.ws(path, ...handlers)`.                      |
| Global middleware         |                     ✅ Yes | Use `router.use(fn)`.                                    |
| Route middleware          |                     ✅ Yes | Pass middleware before final handler.                    |
| Route validation          |                      ❌ No | Wrap `ws()` in a userland validator.                     |
| Chainable API             |                      ❌ No | Wrap methods and return the wrapper.                     |
| Async middleware awaiting |                      ❌ No | Bridge promises to `next()`.                             |
| Middleware timeout        |                      ❌ No | Wrap middleware with timeout logic.                      |
| Typed request context     |                      ❌ No | Mutate `req` deliberately or wrap context in middleware. |
| Built-in auth             |                      ❌ No | Implement middleware.                                    |
| Built-in metrics          |                      ❌ No | Implement middleware and connection listeners.           |
| Listener teardown         |                      ❌ No | Manage server lifecycle externally.                      |
| Wildcards/params          |                      ❌ No | Use exact routes or write a separate dispatcher.         |
| JSON event protocol       |                      ❌ No | Use event/realtime modules instead.                      |

---

## 3. Public API Extension Rule

The public router API is:

```js
new ExpressSkin(httpServer, options);
router.use(fn);
router.ws(path, ...handlers);
```

These methods do not validate inputs and do not return `this`.

A safe extension can wrap them:

```js
function createRouter(server, options) {
  const router = new ExpressSkin(server, options);

  return {
    router,

    use(fn) {
      router.use(fn);
      return this;
    },

    ws(path, ...handlers) {
      router.ws(path, ...handlers);
      return this;
    }
  };
}
```

> Note
> The chainability in this example belongs to the wrapper object, not to `ExpressSkin`.

---

## 4. Safe Route Registration Wrapper

### Problem

The source accepts any `path` and any handler list. It does not verify that:

* `path` is a string.
* `path` starts with `/`.
* at least one handler exists.
* every middleware is a function.
* the final route handler is a function.

### Userland wrapper

```js
function safeWs(router, path, ...handlers) {
  if (typeof path !== 'string' || !path.startsWith('/')) {
    throw new TypeError('safeWs(): path must be a string starting with "/"');
  }

  if (handlers.length === 0) {
    throw new TypeError('safeWs(): at least one route handler is required');
  }

  for (const handler of handlers) {
    if (typeof handler !== 'function') {
      throw new TypeError('safeWs(): all middleware and handlers must be functions');
    }
  }

  router.ws(path, ...handlers);
}
```

### Usage

```js
safeWs(router, '/ws/chat', (ws, req) => {
  ws.send('connected');
});
```

### What this changes

| Behavior                  | Native `ExpressSkin` | Wrapper |
| ------------------------- | -------------------: | ------: |
| Validates path type       |                 ❌ No |   ✅ Yes |
| Validates handler list    |                 ❌ No |   ✅ Yes |
| Changes router internals  |                 ❌ No |    ❌ No |
| Adds public router method |                 ❌ No |    ❌ No |

---

## 5. Safe Middleware Registration Wrapper

### Problem

`use(fn)` accepts any value and pushes it into `globalMiddleware`. If the value is not callable, the error occurs later during upgrade handling.

### Userland wrapper

```js
function safeUse(router, fn) {
  if (typeof fn !== 'function') {
    throw new TypeError('safeUse(): middleware must be a function');
  }

  router.use(fn);
}
```

### Usage

```js
safeUse(router, (req, socket, head, next) => {
  console.log('matched upgrade:', req.url);
  next();
});
```

### Why this is safe

The wrapper only validates before calling the native method. It does not mutate `routes`, `globalMiddleware`, or `_handleUpgrade()` directly.

---

## 6. Chainable Wrapper Pattern

### Problem

Native methods are not chainable:

```js
router.use(logger).ws('/ws', handler); // ❌ native use() returns undefined
```

### Userland chainable builder

```js
function createWsRouter(server, options = {}) {
  const router = new ExpressSkin(server, options);

  const api = {
    raw: router,

    use(fn) {
      if (typeof fn !== 'function') {
        throw new TypeError('use(): middleware must be a function');
      }

      router.use(fn);
      return api;
    },

    ws(path, ...handlers) {
      safeWs(router, path, ...handlers);
      return api;
    }
  };

  return api;
}
```

### Usage

```js
const ws = createWsRouter(server, {
  allowedOrigins: ['https://app.example.com'],
  compress: true
});

ws
  .use((req, socket, head, next) => {
    console.log('upgrade:', req.url);
    next();
  })
  .ws('/ws/chat', (conn, req) => {
    conn.send('chat connected');
  })
  .ws('/ws/feed', (conn, req) => {
    conn.send('feed connected');
  });
```

> Warning
> This wrapper creates a chainable API. The underlying `ExpressSkin` still does not return `this` from `use()` or `ws()`.

---

## 7. Async Middleware Bridge

### Problem

`_runMiddleware()` does not await returned promises. Middleware advances only when `next()` is called.

This can stall:

```js
router.use(async (req, socket, head, next) => {
  await authorize(req);
});
```

### Userland bridge

```js
function asyncMiddleware(fn) {
  return (req, socket, head, next) => {
    Promise.resolve()
      .then(() => fn(req, socket, head))
      .then(() => next())
      .catch(next);
  };
}
```

### Usage

```js
router.use(asyncMiddleware(async (req) => {
  await authorizeUpgrade(req);
}));

router.ws('/ws/private', (ws, req) => {
  ws.send('authorized');
});
```

### Contract

The wrapped async function receives:

```js
(req, socket, head)
```

The wrapper owns calling:

```js
next();
next(err);
```

---

## 8. Middleware Timeout Wrapper

### Problem

A middleware that never calls `next()` leaves the upgrade flow pending. `ExpressSkin` does not implement middleware timeouts.

### Userland timeout wrapper

```js
function withMiddlewareTimeout(fn, ms = 1000) {
  return (req, socket, head, next) => {
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;

      const err = new Error('Unauthorized');
      err.statusCode = 401;
      next(err);
    }, ms);

    fn(req, socket, head, (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      next(err);
    });
  };
}
```

### Usage

```js
router.ws(
  '/ws/private',
  withMiddlewareTimeout((req, socket, head, next) => {
    authorizeUpgrade(req)
      .then(() => next())
      .catch(next);
  }, 1500),
  (ws, req) => {
    ws.send('connected');
  }
);
```

### Safety notes

| Risk                                    | Mitigation                       |
| --------------------------------------- | -------------------------------- |
| Middleware never calls `next()`         | Timeout calls `next(err)`.       |
| Middleware calls `next()` after timeout | Wrapper ignores late completion. |
| Sensitive timeout message               | Uses fixed `Unauthorized`.       |
| Built-in router behavior changed?       | No. Wrapper is userland only.    |

---

## 9. Fixed Error Factory

### Problem

Middleware error messages are written into the HTTP status line. Sensitive or untrusted text should not be placed in `err.message`.

### Userland error factory

```js
function upgradeError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

const unauthorized = () => upgradeError(401, 'Unauthorized');
const forbidden = () => upgradeError(403, 'Forbidden');
```

### Usage

```js
router.ws(
  '/ws/admin',
  (req, socket, head, next) => {
    if (req.headers['x-role'] !== 'admin') {
      next(forbidden());
      return;
    }

    next();
  },
  (ws, req) => {
    ws.send('admin connected');
  }
);
```

### Result

```txt
HTTP/1.1 403 Forbidden
Connection: close
```

### Avoid

```js
next(new Error(`Invalid token: ${token}`)); // ❌ sensitive status text
```

---

## 10. Request Context Wrapper

### Problem

The route handler receives `(ws, req)`. The router does not define a typed context object.

### Userland context middleware

```js
function attachContext(createContext) {
  return (req, socket, head, next) => {
    try {
      req.rawnodeContext = createContext(req);
      next();
    } catch (err) {
      next(err);
    }
  };
}
```

### Usage

```js
router.ws(
  '/ws/context',
  attachContext((req) => ({
    requestId: crypto.randomUUID(),
    role: req.headers['x-role'] || 'guest'
  })),
  (ws, req) => {
    ws.send(JSON.stringify({
      type: 'context',
      data: req.rawnodeContext
    }));
  }
);
```

### Boundary

| Context behavior           | Implemented by |
| -------------------------- | -------------- |
| `req` passed to middleware | `ExpressSkin`  |
| `req` passed to handler    | `ExpressSkin`  |
| `req.rawnodeContext`       | Userland       |
| Context validation         | Userland       |
| Context cleanup            | Userland       |

---

## 11. Metrics Middleware Pattern

### Goal

Track matched upgrade attempts, middleware rejections, and connection closes without modifying router internals.

### Userland metrics object

```js
const metrics = {
  matchedUpgrades: 0,
  rejectedUpgrades: 0,
  openedConnections: 0,
  closedConnections: 0
};
```

### Middleware

```js
router.use((req, socket, head, next) => {
  metrics.matchedUpgrades += 1;
  next();
});
```

### Route wrapper

```js
function withConnectionMetrics(handler) {
  return (ws, req) => {
    metrics.openedConnections += 1;

    ws.on('close', () => {
      metrics.closedConnections += 1;
    });

    handler(ws, req);
  };
}
```

### Usage

```js
router.ws('/ws/metrics', withConnectionMetrics((ws, req) => {
  ws.send('metrics route connected');
}));
```

### Limitation

Global middleware does not run for unmatched routes. Therefore, this pattern does not count upgrade attempts rejected by the router’s unmatched-route `404` path.

---

## 12. Auth Composition Pattern

### Goal

Separate authentication policy from route handler logic.

### Auth middleware factory

```js
function requireHeader(name, expectedValue) {
  return (req, socket, head, next) => {
    if (req.headers[name] !== expectedValue) {
      const err = new Error('Unauthorized');
      err.statusCode = 401;
      next(err);
      return;
    }

    next();
  };
}
```

### Usage

```js
router.ws(
  '/ws/private',
  requireHeader('x-ws-token', process.env.WS_TOKEN),
  (ws, req) => {
    ws.send('private connected');
  }
);
```

### Why this matches the router lifecycle

Middleware runs before:

```js
handleUpgrade(req, socket, head, this.options);
```

So unauthorized clients are rejected before the WebSocket handshake succeeds.

---

## 13. Route Grouping Pattern

### Problem

`ExpressSkin` does not implement route groups or nested routers.

### Userland grouping helper

```js
function createRouteGroup(router, prefix, ...groupMiddleware) {
  if (typeof prefix !== 'string' || !prefix.startsWith('/')) {
    throw new TypeError('createRouteGroup(): prefix must start with "/"');
  }

  return {
    ws(path, ...handlers) {
      if (typeof path !== 'string' || !path.startsWith('/')) {
        throw new TypeError('group.ws(): path must start with "/"');
      }

      router.ws(`${prefix}${path}`, ...groupMiddleware, ...handlers);
      return this;
    }
  };
}
```

### Usage

```js
const admin = createRouteGroup(
  router,
  '/ws/admin',
  (req, socket, head, next) => {
    if (req.headers['x-role'] !== 'admin') {
      const err = new Error('Forbidden');
      err.statusCode = 403;
      next(err);
      return;
    }

    next();
  }
);

admin
  .ws('/logs', (ws) => {
    ws.send('admin logs');
  })
  .ws('/stats', (ws) => {
    ws.send('admin stats');
  });
```

### Registered native routes

```txt
/ws/admin/logs
/ws/admin/stats
```

> Note
> This pattern does not add wildcard, parameter, or nested-router support to `ExpressSkin`. It only generates exact route strings.

---

## 14. Exact Route Normalization Wrapper

### Problem

The native router does not normalize trailing slashes. `/ws` and `/ws/` are different.

### Userland registration helper

```js
function wsWithOptionalTrailingSlash(router, path, ...handlers) {
  const normalized = path.endsWith('/') && path !== '/'
    ? path.slice(0, -1)
    : path;

  router.ws(normalized, ...handlers);

  if (normalized !== '/') {
    router.ws(`${normalized}/`, ...handlers);
  }
}
```

### Usage

```js
wsWithOptionalTrailingSlash(router, '/ws/health', (ws) => {
  ws.send('ok');
});
```

### Registered routes

```txt
/ws/health
/ws/health/
```

### Boundary

This helper registers two exact routes. It does not change `_matchRoute()` and does not add router-level normalization.

---

## 15. Query Parsing Middleware

### Problem

The native router strips query strings for route matching but does not parse query parameters.

### Userland middleware

```js
function parseUpgradeQuery(req, socket, head, next) {
  try {
    const url = new URL(req.url, 'http://localhost');
    req.query = Object.fromEntries(url.searchParams.entries());
    next();
  } catch (err) {
    err.statusCode = 400;
    next(err);
  }
}
```

### Usage

```js
router.ws(
  '/ws/room',
  parseUpgradeQuery,
  (ws, req) => {
    const room = req.query.room || 'lobby';
    ws.send(`room=${room}`);
  }
);
```

### Boundary

| Feature                    | Native router |          Middleware |
| -------------------------- | ------------: | ------------------: |
| Query ignored for matching |         ✅ Yes |                 N/A |
| Query parsed into object   |          ❌ No |               ✅ Yes |
| Query validation           |          ❌ No |            Userland |
| Query credential safety    |          ❌ No | Userland/deployment |

---

## 16. Safe Handler Wrapper

### Problem

A synchronous throw inside a handler is caught by `_handleUpgrade()`’s catch block, but by then the WebSocket handshake may already have succeeded. Production handlers should handle post-upgrade errors through WebSocket lifecycle logic.

### Userland wrapper

```js
function safeHandler(handler) {
  return (ws, req) => {
    try {
      handler(ws, req);
    } catch (err) {
      try {
        ws.close(1011, 'Internal Error');
      } catch {
        // Ignore close failures during defensive cleanup.
      }
    }
  };
}
```

### Usage

```js
router.ws('/ws/safe', safeHandler((ws, req) => {
  ws.send('connected');

  throw new Error('example handler setup failure');
}));
```

### Boundary

This wrapper does not change `ExpressSkin` error handling. It prevents synchronous setup errors from relying on the router’s HTTP-style catch path after the handshake.

---

## 17. Centralized Route Manifest Pattern

### Goal

Keep all exact WebSocket routes auditable.

### Manifest

```js
const routes = [
  {
    path: '/ws/health',
    middleware: [],
    handler(ws) {
      ws.send('ok');
    }
  },
  {
    path: '/ws/admin',
    middleware: [requireAdmin],
    handler(ws) {
      ws.send('admin');
    }
  }
];
```

### Registration

```js
for (const route of routes) {
  safeWs(router, route.path, ...route.middleware, route.handler);
}
```

### Benefits

| Benefit                              | Explanation                                 |
| ------------------------------------ | ------------------------------------------- |
| Exact routes are visible             | Matches native `Map` route model.           |
| Duplicate paths are easier to detect | Validate the manifest before registration.  |
| Middleware is explicit               | Each route lists its middleware.            |
| Documentation stays source-aligned   | No invented wildcard or parameter behavior. |

### Duplicate detection

```js
function assertNoDuplicateRoutes(routes) {
  const seen = new Set();

  for (const route of routes) {
    if (seen.has(route.path)) {
      throw new Error(`Duplicate WebSocket route: ${route.path}`);
    }

    seen.add(route.path);
  }
}
```

---

## 18. Manual Lifecycle Guard

### Problem

`ExpressSkin` does not expose `close()` or `dispose()` and does not store the upgrade listener for removal.

### Safe application-level guard

```js
let wsRouter = null;

export function installWebSocketRoutes(server) {
  if (wsRouter) {
    return wsRouter;
  }

  wsRouter = new ExpressSkin(server, {
    allowedOrigins: ['https://app.example.com']
  });

  wsRouter.ws('/ws', (ws) => {
    ws.send('connected');
  });

  return wsRouter;
}
```

### Diagnostic

```js
console.log('upgrade listeners:', server.listenerCount('upgrade'));
```

### Boundary

This prevents accidental duplicate construction in your application. It does not add teardown to `ExpressSkin`.

---

## 19. Why Passive Sub-Routing Is Not Safe by Default

A passive sub-router would need to ignore unmatched routes and allow another owner to handle them.

`ExpressSkin` does not do that. On unmatched routes it writes:

```txt
HTTP/1.1 404 Not Found
Connection: close
```

Then destroys the socket.

Therefore this pattern is risky:

```js
const rawRouter = new ExpressSkin(server);
rawRouter.ws('/raw', rawHandler);

const otherEngine = createOtherUpgradeEngine(server);
```

If `rawRouter` receives an upgrade for the other engine’s path first, it can reject and destroy the socket.

### Safer options

| Requirement                         | Safer approach                                                                          |
| ----------------------------------- | --------------------------------------------------------------------------------------- |
| Multiple raw WebSocket paths        | Use one `ExpressSkin` with multiple `ws()` routes.                                      |
| Raw router plus higher-level engine | Use separate HTTP servers or carefully designed top-level dispatch outside this module. |
| Passive routing                     | Requires source changes or a different abstraction.                                     |
| Shared path ownership               | Avoid it; route ownership should be explicit.                                           |

---

## 20. Anti-Corruption Layer for Higher-Level Protocols

### Problem

The route handler receives a core `WebSocketConnection`, not an event socket. Calling `ws.emit('event', data)` invokes local `EventEmitter` semantics, not a wire-level event packet.

### Userland send helper

```js
function sendJson(ws, type, data) {
  ws.send(JSON.stringify({ type, data }));
}
```

### Usage

```js
router.ws('/ws/json', (ws) => {
  sendJson(ws, 'hello', { ok: true });

  ws.on('message', (message, isBinary) => {
    if (isBinary) {
      ws.close(1003, 'Binary not supported');
      return;
    }

    let packet;
    try {
      packet = JSON.parse(message);
    } catch {
      sendJson(ws, 'error', { code: 'BAD_JSON' });
      return;
    }

    sendJson(ws, 'echo', packet);
  });
});
```

### Boundary

| Feature            | This helper | Event/realtime modules |
| ------------------ | ----------: | ---------------------: |
| JSON serialization |       ✅ Yes |                  ✅ Yes |
| Reserved events    |        ❌ No |        Use event layer |
| Acknowledgements   |        ❌ No |        Use event layer |
| Rooms              |        ❌ No |   Use room/event layer |
| Namespaces         |        ❌ No |    Use realtime engine |
| Redis relay        |        ❌ No |      Use Redis adapter |

---

## 21. Extension Patterns to Avoid

### 21.1 Mutating `router.routes` directly

Avoid:

```js
router.routes.set('/ws', {
  middleware: [],
  handler: handler
});
```

Prefer:

```js
router.ws('/ws', handler);
```

`routes` is internal state even though it is publicly reachable.

---

### 21.2 Calling `_handleUpgrade()` as a public API

Avoid:

```js
server.on('upgrade', (req, socket, head) => {
  router._handleUpgrade(req, socket, head);
});
```

The constructor already attaches an upgrade listener. Manual invocation risks duplicate handling and relies on an internal method.

---

### 21.3 Depending on `_runMiddleware()` from application code

Avoid:

```js
await router._runMiddleware(stack, req, socket, head);
```

Use normal middleware registration instead:

```js
router.use(middleware);
router.ws('/ws', routeMiddleware, handler);
```

---

### 21.4 Storing secrets in middleware error messages

Avoid:

```js
next(new Error(`Token ${token} is invalid`));
```

Prefer:

```js
const err = new Error('Unauthorized');
err.statusCode = 401;
next(err);
```

---

### 21.5 Using wildcard-looking route names

Avoid:

```js
router.ws('/ws/*', handler);
router.ws('/ws/:room', handler);
```

These are literal paths in this module.

---

## 22. Extension Decision Matrix

| Desired feature         | Recommended approach                  | Reason                                 |
| ----------------------- | ------------------------------------- | -------------------------------------- |
| Chainable setup         | Wrapper object                        | Native methods return `undefined`.     |
| Handler validation      | `safeWs()` wrapper                    | Native `ws()` does not validate.       |
| Async middleware        | Promise-to-`next()` wrapper           | Native runner does not await promises. |
| Middleware timeout      | Wrapper around middleware             | Native runner has no timeout.          |
| Route groups            | Prefix helper registering exact paths | Native router stores exact routes.     |
| Optional trailing slash | Register both exact paths             | Native matcher does not normalize.     |
| Typed request context   | Middleware attaches context to `req`  | Handler receives original `req`.       |
| Metrics                 | Middleware + connection listeners     | Router emits no custom events.         |
| Auth                    | Middleware                            | Middleware runs before handshake.      |
| Event packets           | Event/realtime modules                | Router is raw WebSocket only.          |
| Rooms/namespaces        | Event/realtime modules                | Not implemented in router.             |
| Teardown                | External lifecycle guard              | Native router has no disposer.         |

---

## 23. Example: Hardened Router Factory

This factory combines safe route validation, chainability, async middleware bridging, and a fixed lifecycle guard.

```js
export function createHardenedRawWsRouter(server, options = {}) {
  const router = new ExpressSkin(server, options);

  function use(fn) {
    if (typeof fn !== 'function') {
      throw new TypeError('use(): middleware must be a function');
    }

    router.use(fn);
    return api;
  }

  function ws(path, ...handlers) {
    safeWs(router, path, ...handlers);
    return api;
  }

  function asyncUse(fn) {
    return use(asyncMiddleware(fn));
  }

  const api = {
    raw: router,
    use,
    asyncUse,
    ws
  };

  return api;
}
```

### Usage

```js
const rawWs = createHardenedRawWsRouter(server, {
  allowedOrigins: ['https://app.example.com'],
  compress: true,
  heartbeatIntervalMs: 30_000,
  outgoingHighWaterMark: 4 * 1024 * 1024
});

rawWs
  .asyncUse(async (req) => {
    await verifyUpgradeRequest(req);
  })
  .ws('/ws/health', (ws) => {
    ws.send('ok');
  })
  .ws('/ws/feed', (ws) => {
    ws.send('feed connected');
  });
```

### Important boundary

The factory is userland. It does not alter `ExpressSkin` and does not add native router support for chainability, async middleware, teardown, route params, wildcard matching, or custom events.

---

## 24. Example: Production Route Manifest with Guards

```js
const routeManifest = [
  {
    path: '/ws/health',
    middleware: [],
    handler(ws) {
      ws.send('ok');
    }
  },
  {
    path: '/ws/private',
    middleware: [requireHeader('x-ws-token', process.env.WS_TOKEN)],
    handler(ws) {
      ws.send('private connected');
    }
  }
];

assertNoDuplicateRoutes(routeManifest);

for (const route of routeManifest) {
  safeWs(router, route.path, ...route.middleware, safeHandler(route.handler));
}
```

### Why this fits the module

| Manifest feature     | Router behavior                                       |
| -------------------- | ----------------------------------------------------- |
| Exact paths          | Native route map uses exact keys.                     |
| Middleware arrays    | Native `ws()` supports route middleware.              |
| Final handler        | Native `ws()` pops final handler.                     |
| Duplicate prevention | Added before native registration.                     |
| Safe handler wrapper | Added around handler; router still calls `(ws, req)`. |

---

## 25. Extension Testing Checklist

| Wrapper feature                                 | Suggested test                                                         |
| ----------------------------------------------- | ---------------------------------------------------------------------- |
| `safeWs()` rejects missing handler              | Call `safeWs(router, '/x')` and expect `TypeError`.                    |
| `safeWs()` rejects non-function middleware      | Call with string or object handler and expect `TypeError`.             |
| Chainable wrapper returns wrapper               | Assert `api.use(fn) === api`.                                          |
| Async bridge calls `next()`                     | Use async function and verify handler path reaches handshake boundary. |
| Timeout wrapper rejects stalled middleware      | Race request against timeout and assert `401 Unauthorized`.            |
| Error factory uses fixed messages               | Assert messages do not include tokens or request data.                 |
| Route group registers exact paths               | Inspect `router.routes.keys()` in tests.                               |
| Optional slash helper registers two paths       | Verify both route keys exist.                                          |
| Lifecycle guard prevents duplicate construction | Assert `server.listenerCount('upgrade')` remains stable.               |

> Note
> These tests validate wrapper behavior, not native `ExpressSkin` behavior.

---

## 26. Chapter 11 Key Guarantees

✅ Confirmed:

* `ExpressSkin` exposes a small native API: constructor, `use(fn)`, and `ws(path, ...handlers)`.
* `use(fn)` and `ws(path, ...handlers)` are not chainable in the native source.
* Route registration does not validate paths or handler types.
* Middleware execution is callback-style and depends on `next()`.
* Middleware errors are converted into HTTP responses before handshake.
* Route handlers receive a core `WebSocketConnection` and the original `req`.
* The router does not emit custom events.
* The router does not expose native teardown.
* The router does not implement wildcard, parameter, or regex routing.
* Userland wrappers can add validation, chainability, async bridging, timeouts, context, metrics, and route manifests without changing router internals.

❌ Not implemented in this module:

* Native safe route registration.
* Native safe middleware registration.
* Native chainable builder API.
* Native async middleware support.
* Native middleware timeouts.
* Native typed request context.
* Native metrics hooks.
* Native route groups.
* Native optional trailing slash handling.
* Native passive sub-router mode.
* Native JSON event protocol.
* Native lifecycle disposal.

⚠️ Needs verification outside this file:

* Whether package-level exports provide a preferred factory.
* Whether a higher-level framework wraps `ExpressSkin`.
* Whether application code intentionally relies on direct `routes` or `_handleUpgrade()` access.
* Whether future source changes add validation, chainability, or teardown.

---

Reply: “Begin Chapter 12” to continue.
