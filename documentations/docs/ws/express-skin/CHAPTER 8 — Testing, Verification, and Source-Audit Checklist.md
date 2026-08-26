# **RawNode WebSocket — src/ws/skins/router/index.js Documentation**

## **CHAPTER 8 — Testing, Verification, and Source-Audit Checklist**

## *(Production-Grade, Enterprise-Level Documentation)*

## 1. Chapter Summary

This chapter documents how to test `ExpressSkin` safely and deterministically. The module’s verifiable behaviors are concentrated around constructor side effects, exact route matching, global and route middleware ordering, middleware failure responses, handshake delegation, and creation of `WebSocketConnection` after a successful upgrade. The router source proves that construction attaches a Node-style `upgrade` listener, `use(fn)` appends global middleware, `ws(path, ...handlers)` stores route middleware plus a final handler, `_matchRoute()` strips query strings, unmatched routes receive `HTTP/1.1 404 Not Found`, and middleware errors use `err.statusCode || 401` plus `err.message || 'Unauthorized'`. 

---

## 2. What Should Be Tested at the Router Layer

`ExpressSkin` should be tested as a pre-handshake routing layer.

| Test area                                    | Belongs in router tests? | Reason                                                    |
| -------------------------------------------- | -----------------------: | --------------------------------------------------------- |
| Constructor attaches an `upgrade` listener   |                    ✅ Yes | The constructor performs this side effect directly.       |
| `use(fn)` stores global middleware           |                    ✅ Yes | Implemented directly by `this.globalMiddleware.push(fn)`. |
| `ws(path, ...handlers)` stores route records |                    ✅ Yes | Implemented directly by `this.routes.set(path, ...)`.     |
| Exact path matching                          |                    ✅ Yes | `_matchRoute(url)` is implemented here.                   |
| Query string stripping                       |                    ✅ Yes | `_matchRoute()` uses `url.split('?')[0]`.                 |
| Unmatched route `404` response               |                    ✅ Yes | Written directly by `_handleUpgrade()`.                   |
| Middleware ordering                          |                    ✅ Yes | Stack is built as global first, route middleware second.  |
| Middleware failure HTTP response             |                    ✅ Yes | Catch block writes the response directly.                 |
| WebSocket header validation                  |                     ❌ No | Delegated to `handleUpgrade()`.                           |
| `Sec-WebSocket-Accept` generation            |                     ❌ No | Implemented by `handleUpgrade()`.                         |
| Frame parsing                                |                     ❌ No | Owned by `FrameReceiver` and `WebSocketConnection`.       |
| Heartbeat, drain, close codes                |                     ❌ No | Owned by `WebSocketConnection`.                           |
| JSON event packets                           |                     ❌ No | Not implemented by this module.                           |
| Rooms/namespaces/Redis/WebRTC/STUN           |                     ❌ No | Adjacent modules only.                                    |

> Note
> Router tests should prove that the request reaches the right layer. They should not duplicate protocol tests for handshake, receiver, or connection modules.

---

## 3. Test Boundary Diagram

```txt
Test ExpressSkin directly
  │
  ├─ constructor state
  ├─ listener registration
  ├─ route table mutation
  ├─ middleware stack behavior
  ├─ 404 response path
  ├─ middleware failure response path
  └─ handshake delegation boundary

Do not test here
  │
  ├─ RFC 6455 accept-key hashing
  ├─ frame masking and unmasking
  ├─ fragmentation
  ├─ ping/pong heartbeat
  ├─ compression/decompression
  ├─ JSON event envelopes
  └─ room/namespace/Redis/WebRTC behavior
```

---

## 4. Recommended Test Types

| Test type                     | Purpose                                                                                        |          Uses real socket? | Stability                        |
| ----------------------------- | ---------------------------------------------------------------------------------------------- | -------------------------: | -------------------------------- |
| White-box unit test           | Verify route map, middleware arrays, internal `_matchRoute()` and `_runMiddleware()` behavior. |                       ❌ No | High, but uses internal methods. |
| Router failure-path test      | Verify unmatched route and middleware error HTTP responses.                                    |                       ❌ No | High.                            |
| Handshake boundary test       | Verify matched route reaches `handleUpgrade()` and rejects bad handshakes.                     | Fake socket or real socket | Medium.                          |
| End-to-end upgrade smoke test | Verify real HTTP upgrade reaches route handler.                                                |                      ✅ Yes | High, but more setup.            |
| Source-audit checklist        | Verify documentation remains aligned with source code.                                         |                       ❌ No | High.                            |

> Warning
> Methods beginning with `_` are internal. White-box tests that call `_matchRoute()`, `_runMiddleware()`, or `_handleUpgrade()` are implementation tests, not public API tests.

---

## 5. Minimal Test Harness Utilities

The router can be tested without external dependencies by using Node’s built-in `EventEmitter`.

```js
import { EventEmitter } from 'node:events';

class FakeServer extends EventEmitter {}

class FakeSocket extends EventEmitter {
  constructor() {
    super();
    this.writable = true;
    this.readable = true;
    this.destroyed = false;
    this.output = '';
  }

  write(chunk) {
    this.output += Buffer.isBuffer(chunk) ? chunk.toString('latin1') : String(chunk);
    return true;
  }

  end(chunk = '') {
    if (chunk) this.write(chunk);
    this.writable = false;
    return this;
  }

  destroy() {
    this.destroyed = true;
    this.writable = false;
    this.readable = false;
  }
}
```

This fake socket is enough to test router-level HTTP failure writes such as `404 Not Found` and middleware rejection responses.

> Tip
> Do not use this fake socket for long-running successful `WebSocketConnection` tests unless you also manage timers and cleanup. Use a real HTTP server and real TCP socket for successful upgrade smoke tests.

---

## 6. Test: Constructor Registers an Upgrade Listener

### Scenario

Creating `ExpressSkin` should attach an `upgrade` listener to the provided server-like object.

### Test

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { ExpressSkin } from './src/ws/skins/router/index.js';

test('ExpressSkin constructor registers one upgrade listener', () => {
  const server = new FakeServer();

  assert.equal(server.listenerCount('upgrade'), 0);

  const router = new ExpressSkin(server);

  assert.equal(server.listenerCount('upgrade'), 1);
  assert.equal(router.server, server);
  assert.ok(router.routes instanceof Map);
  assert.deepEqual(router.globalMiddleware, []);
});
```

### What this verifies

| Behavior                      | Expected                       |
| ----------------------------- | ------------------------------ |
| Server listener count changes | `0 → 1`                        |
| Router stores server          | `router.server === server`     |
| Route map exists              | `router.routes instanceof Map` |
| Middleware list starts empty  | `[]`                           |

### Gotcha

The listener function is anonymous and not stored as a named property. This module does not expose a teardown method.

---

## 7. Test: Constructor Option Merge

### Scenario

The router initializes `allowedOrigins` and `compress`, then spreads caller options into the final object.

### Test

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { ExpressSkin } from './src/ws/skins/router/index.js';

test('ExpressSkin stores default and forwarded options', () => {
  const router = new ExpressSkin(new FakeServer(), {
    allowedOrigins: ['https://app.example.com'],
    compress: true,
    heartbeatIntervalMs: 10_000,
    outgoingHighWaterMark: 1024
  });

  assert.deepEqual(router.options.allowedOrigins, ['https://app.example.com']);
  assert.equal(router.options.compress, true);
  assert.equal(router.options.heartbeatIntervalMs, 10_000);
  assert.equal(router.options.outgoingHighWaterMark, 1024);
});
```

### What this verifies

| Option                  | Expected                      |
| ----------------------- | ----------------------------- |
| `allowedOrigins`        | Preserved                     |
| `compress`              | Preserved                     |
| `heartbeatIntervalMs`   | Preserved                     |
| `outgoingHighWaterMark` | Preserved                     |
| Extra options           | Preserved in `router.options` |

---

## 8. Test: `use(fn)` Stores Global Middleware and Is Not Chainable

### Scenario

`use(fn)` should append middleware and return `undefined`.

### Test

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { ExpressSkin } from './src/ws/skins/router/index.js';

test('use(fn) appends global middleware and returns undefined', () => {
  const router = new ExpressSkin(new FakeServer());

  const fn = (req, socket, head, next) => next();
  const result = router.use(fn);

  assert.equal(result, undefined);
  assert.equal(router.globalMiddleware.length, 1);
  assert.equal(router.globalMiddleware[0], fn);
});
```

### Why this matters

`use()` does not return `this`, so fluent setup like this is invalid:

```js
router.use(logger).ws('/ws', handler);
```

Use separate statements instead.

---

## 9. Test: `ws(path, ...handlers)` Splits Middleware and Handler

### Scenario

The final function passed to `ws()` becomes the connection handler. Earlier functions become route middleware.

### Test

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { ExpressSkin } from './src/ws/skins/router/index.js';

test('ws(path, ...handlers) stores route middleware and final handler', () => {
  const router = new ExpressSkin(new FakeServer());

  const auth = () => {};
  const audit = () => {};
  const handler = () => {};

  const result = router.ws('/ws/admin', auth, audit, handler);

  assert.equal(result, undefined);

  const route = router.routes.get('/ws/admin');

  assert.deepEqual(route.middleware, [auth, audit]);
  assert.equal(route.handler, handler);
});
```

### What this verifies

| Call shape                | Stored middleware | Stored handler |
| ------------------------- | ----------------- | -------------- |
| `ws('/x', handler)`       | `[]`              | `handler`      |
| `ws('/x', a, handler)`    | `[a]`             | `handler`      |
| `ws('/x', a, b, handler)` | `[a, b]`          | `handler`      |

---

## 10. Test: Duplicate Route Registration Replaces Previous Route

### Scenario

Routes are stored in a `Map`, so registering the same path twice replaces the previous record.

### Test

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { ExpressSkin } from './src/ws/skins/router/index.js';

test('ws(path, handler) replaces duplicate route path', () => {
  const router = new ExpressSkin(new FakeServer());

  const first = () => {};
  const second = () => {};

  router.ws('/ws', first);
  router.ws('/ws', second);

  assert.equal(router.routes.size, 1);
  assert.equal(router.routes.get('/ws').handler, second);
});
```

### Gotcha

This replacement behavior is not an explicit duplicate-route warning system. It is the natural behavior of `Map.set(path, value)`.

---

## 11. Test: Route Matching Strips Query Strings

### Scenario

`_matchRoute(url)` removes the query string before looking up the route.

### Test

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { ExpressSkin } from './src/ws/skins/router/index.js';

test('_matchRoute(url) ignores query string', () => {
  const router = new ExpressSkin(new FakeServer());

  const handler = () => {};
  router.ws('/ws/chat', handler);

  assert.equal(router._matchRoute('/ws/chat').handler, handler);
  assert.equal(router._matchRoute('/ws/chat?room=lobby').handler, handler);
});
```

### Negative cases

```js
test('_matchRoute(url) is exact and does not normalize paths', () => {
  const router = new ExpressSkin(new FakeServer());

  router.ws('/ws/chat', () => {});

  assert.equal(router._matchRoute('/ws/chat/'), undefined);
  assert.equal(router._matchRoute('/WS/chat'), undefined);
  assert.equal(router._matchRoute('/ws/*'), undefined);
});
```

---

## 12. Test: Unmatched Route Writes `404 Not Found`

### Scenario

If no route matches, the router writes a fixed HTTP response and destroys the socket.

### Test

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { ExpressSkin } from './src/ws/skins/router/index.js';

test('_handleUpgrade writes 404 and destroys socket for unmatched route', async () => {
  const router = new ExpressSkin(new FakeServer());
  const socket = new FakeSocket();

  await router._handleUpgrade(
    { url: '/missing' },
    socket,
    Buffer.alloc(0)
  );

  assert.equal(
    socket.output,
    'HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n'
  );

  assert.equal(socket.destroyed, true);
});
```

### What this verifies

| Behavior         | Expected        |
| ---------------- | --------------- |
| Middleware runs  | ❌ No            |
| Handshake runs   | ❌ No            |
| Response status  | `404 Not Found` |
| Socket destroyed | ✅ Yes           |

---

## 13. Test: Global Middleware Does Not Run for Unmatched Routes

### Scenario

The route is matched before the middleware stack is built.

### Test

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { ExpressSkin } from './src/ws/skins/router/index.js';

test('global middleware is skipped when route is unmatched', async () => {
  const router = new ExpressSkin(new FakeServer());
  const socket = new FakeSocket();

  let called = false;

  router.use((req, socket, head, next) => {
    called = true;
    next();
  });

  await router._handleUpgrade(
    { url: '/missing' },
    socket,
    Buffer.alloc(0)
  );

  assert.equal(called, false);
  assert.match(socket.output, /^HTTP\/1\.1 404 Not Found/);
});
```

### Why this matters

Server-level unmatched-upgrade logging cannot be implemented with `router.use()`. Router middleware runs only after a route match.

---

## 14. Test: Middleware Ordering

### Scenario

Middleware stack order is:

```txt
global middleware
route middleware
```

The simplest deterministic way to verify ordering is to call `_runMiddleware()` directly.

### Test

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { ExpressSkin } from './src/ws/skins/router/index.js';

test('_runMiddleware executes callback-style middleware in order', async () => {
  const router = new ExpressSkin(new FakeServer());
  const order = [];

  const stack = [
    (req, socket, head, next) => {
      order.push('global:1');
      next();
    },
    (req, socket, head, next) => {
      order.push('global:2');
      next();
    },
    (req, socket, head, next) => {
      order.push('route:1');
      next();
    }
  ];

  await router._runMiddleware(
    stack,
    { url: '/ws' },
    new FakeSocket(),
    Buffer.alloc(0)
  );

  assert.deepEqual(order, ['global:1', 'global:2', 'route:1']);
});
```

### Integration variant

```js
test('_handleUpgrade builds global-first route-second middleware stack', async () => {
  const router = new ExpressSkin(new FakeServer());
  const socket = new FakeSocket();
  const order = [];

  router.use((req, socket, head, next) => {
    order.push('global');
    next();
  });

  router.ws(
    '/ws',
    (req, socket, head, next) => {
      order.push('route');
      const err = new Error('Forbidden');
      err.statusCode = 403;
      next(err);
    },
    () => {}
  );

  await router._handleUpgrade(
    { url: '/ws' },
    socket,
    Buffer.alloc(0)
  );

  assert.deepEqual(order, ['global', 'route']);
  assert.match(socket.output, /^HTTP\/1\.1 403 Forbidden/);
});
```

This avoids performing a successful handshake while still proving stack construction order.

---

## 15. Test: Middleware Error Response Defaults to `401 Unauthorized`

### Scenario

If middleware fails with a generic error and no `statusCode`, the router uses `401`.

### Test

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { ExpressSkin } from './src/ws/skins/router/index.js';

test('middleware error defaults to 401 and uses error message', async () => {
  const router = new ExpressSkin(new FakeServer());
  const socket = new FakeSocket();

  router.ws(
    '/ws/private',
    (req, socket, head, next) => {
      next(new Error('Unauthorized'));
    },
    () => {}
  );

  await router._handleUpgrade(
    { url: '/ws/private' },
    socket,
    Buffer.alloc(0)
  );

  assert.equal(
    socket.output,
    'HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n'
  );

  assert.equal(socket.destroyed, true);
});
```

### Exact source-derived behavior

```js
const code = err.statusCode || 401;
const msg = err.message || 'Unauthorized';
```

The status message comes from `err.message` when present.

---

## 16. Test: Middleware Can Produce Custom HTTP Failure Status

### Scenario

Middleware can attach `statusCode` to the error object.

### Test

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { ExpressSkin } from './src/ws/skins/router/index.js';

test('middleware error uses err.statusCode and err.message', async () => {
  const router = new ExpressSkin(new FakeServer());
  const socket = new FakeSocket();

  router.ws(
    '/ws/admin',
    (req, socket, head, next) => {
      const err = new Error('Forbidden');
      err.statusCode = 403;
      next(err);
    },
    () => {}
  );

  await router._handleUpgrade(
    { url: '/ws/admin' },
    socket,
    Buffer.alloc(0)
  );

  assert.equal(
    socket.output,
    'HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'
  );

  assert.equal(socket.destroyed, true);
});
```

### Security check

Add a test that guards against accidental sensitive status text in your own middleware:

```js
test('auth middleware uses fixed safe error messages', () => {
  const err = new Error('Unauthorized');
  err.statusCode = 401;

  assert.equal(err.message, 'Unauthorized');
  assert.equal(err.message.includes('token'), false);
});
```

> Warning
> The router writes `err.message` into the HTTP status line. Keep middleware error messages fixed and non-sensitive.

---

## 17. Test: Synchronous Middleware Throw Is Caught

### Scenario

`_runMiddleware()` wraps each middleware call in `try/catch`.

### Test

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { ExpressSkin } from './src/ws/skins/router/index.js';

test('synchronous middleware throw becomes HTTP failure', async () => {
  const router = new ExpressSkin(new FakeServer());
  const socket = new FakeSocket();

  router.ws(
    '/ws/throws',
    () => {
      const err = new Error('Forbidden');
      err.statusCode = 403;
      throw err;
    },
    () => {}
  );

  await router._handleUpgrade(
    { url: '/ws/throws' },
    socket,
    Buffer.alloc(0)
  );

  assert.equal(
    socket.output,
    'HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'
  );

  assert.equal(socket.destroyed, true);
});
```

---

## 18. Test: Promise-Returning Middleware Must Still Call `next()`

### Scenario

`_runMiddleware()` does not await middleware return values. It advances only through the `next` callback.

A test for this should avoid hanging the test process. Use a timeout race.

### Test

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { ExpressSkin } from './src/ws/skins/router/index.js';

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test('async middleware without next() does not resolve middleware chain', async () => {
  const router = new ExpressSkin(new FakeServer());

  const middlewarePromise = router._runMiddleware(
    [
      async () => {
        await delay(1);
        // No next()
      }
    ],
    { url: '/ws' },
    new FakeSocket(),
    Buffer.alloc(0)
  );

  const result = await Promise.race([
    middlewarePromise.then(() => 'resolved'),
    delay(20).then(() => 'timed-out')
  ]);

  assert.equal(result, 'timed-out');
});
```

### Correct async middleware pattern

```js
router.use((req, socket, head, next) => {
  verifyRequest(req)
    .then(() => next())
    .catch(next);
});
```

---

## 19. Test: Bad Handshake Reaches `handleUpgrade()` After Middleware Passes

### Scenario

After route matching and middleware success, the router calls `handleUpgrade()`. If the request is not a valid WebSocket upgrade, the handshake dependency writes the failure response and returns `null`.

The handshake code rejects invalid upgrade shape with `400 Bad Request`, rejects non-version-`13` clients with `426 Upgrade Required`, and rejects missing/not-allowlisted origins when `allowedOrigins` is configured. 

### Test

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { ExpressSkin } from './src/ws/skins/router/index.js';

test('matched route with invalid handshake is rejected by handshake layer', async () => {
  const router = new ExpressSkin(new FakeServer());
  const socket = new FakeSocket();

  let handlerCalled = false;

  router.ws('/ws', (ws, req) => {
    handlerCalled = true;
  });

  await router._handleUpgrade(
    {
      method: 'GET',
      url: '/ws',
      headers: {}
    },
    socket,
    Buffer.alloc(0)
  );

  assert.match(socket.output, /^HTTP\/1\.1 400 Bad Request/);
  assert.equal(handlerCalled, false);
  assert.equal(socket.destroyed, true);
});
```

### What this verifies

| Behavior                      | Expected                          |
| ----------------------------- | --------------------------------- |
| Route matched                 | ✅ Yes                             |
| Middleware stack completed    | ✅ Empty stack resolves            |
| Handshake called              | ✅ Inferred from `400 Bad Request` |
| Route handler called          | ❌ No                              |
| `WebSocketConnection` created | ❌ No                              |

---

## 20. End-to-End Smoke Test: Real HTTP Upgrade

### Scenario

Use Node’s `http` and `net` modules to perform a real HTTP Upgrade request without external packages.

This test verifies that a valid WebSocket Upgrade reaches the route handler.

### Test

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { once } from 'node:events';
import { ExpressSkin } from './src/ws/skins/router/index.js';

test('valid websocket upgrade reaches ExpressSkin route handler', async () => {
  const server = http.createServer();
  const router = new ExpressSkin(server, {
    heartbeatIntervalMs: 60_000
  });

  let handlerCalled = false;

  router.ws('/ws/smoke', (ws, req) => {
    handlerCalled = true;
    ws.close(1000, 'test done');
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  const { port } = server.address();

  const client = net.createConnection({ host: '127.0.0.1', port });
  await once(client, 'connect');

  client.write([
    'GET /ws/smoke HTTP/1.1',
    'Host: 127.0.0.1',
    'Upgrade: websocket',
    'Connection: Upgrade',
    'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
    'Sec-WebSocket-Version: 13',
    '',
    ''
  ].join('\r\n'));

  const [chunk] = await once(client, 'data');
  const text = chunk.toString('latin1');

  assert.match(text, /^HTTP\/1\.1 101 Switching Protocols/);

  client.destroy();
  server.close();

  assert.equal(handlerCalled, true);
});
```

### What this verifies

| Behavior                            | Expected |
| ----------------------------------- | -------- |
| Node server emits `upgrade`         | ✅ Yes    |
| Router matches `/ws/smoke`          | ✅ Yes    |
| `handleUpgrade()` accepts request   | ✅ Yes    |
| Route handler runs                  | ✅ Yes    |
| Connection can be closed by handler | ✅ Yes    |

> Note
> The test checks only router-to-handshake-to-handler integration. It does not validate application messages or frame parsing.

---

## 21. End-to-End Smoke Test: Origin Allowlist Failure

### Scenario

A route can match and middleware can pass, but the handshake can still reject based on origin policy.

### Test

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { once } from 'node:events';
import { ExpressSkin } from './src/ws/skins/router/index.js';

test('allowedOrigins is forwarded and handshake rejects disallowed origin', async () => {
  const server = http.createServer();

  new ExpressSkin(server, {
    allowedOrigins: ['https://app.example.com']
  }).ws('/ws/origin', () => {
    throw new Error('handler should not run');
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  const { port } = server.address();

  const client = net.createConnection({ host: '127.0.0.1', port });
  await once(client, 'connect');

  client.write([
    'GET /ws/origin HTTP/1.1',
    'Host: 127.0.0.1',
    'Upgrade: websocket',
    'Connection: Upgrade',
    'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
    'Sec-WebSocket-Version: 13',
    'Origin: https://evil.example',
    '',
    ''
  ].join('\r\n'));

  const [chunk] = await once(client, 'data');
  const text = chunk.toString('latin1');

  assert.match(text, /^HTTP\/1\.1 403 Forbidden/);

  client.destroy();
  server.close();
});
```

### What this verifies

The router forwards `allowedOrigins` into `handleUpgrade()`. The origin comparison itself belongs to the handshake dependency.

---

## 22. End-to-End Smoke Test: Compression Negotiation Boundary

### Scenario

`ExpressSkin` forwards `compress: true` to `handleUpgrade()`. When the client requests `permessage-deflate`, the handshake dependency may include `Sec-WebSocket-Extensions: permessage-deflate` in the response.

### Test

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { once } from 'node:events';
import { ExpressSkin } from './src/ws/skins/router/index.js';

test('compress option is forwarded to handshake for permessage-deflate', async () => {
  const server = http.createServer();

  new ExpressSkin(server, {
    compress: true,
    heartbeatIntervalMs: 60_000
  }).ws('/ws/compress', (ws) => {
    ws.close(1000, 'test done');
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  const { port } = server.address();

  const client = net.createConnection({ host: '127.0.0.1', port });
  await once(client, 'connect');

  client.write([
    'GET /ws/compress HTTP/1.1',
    'Host: 127.0.0.1',
    'Upgrade: websocket',
    'Connection: Upgrade',
    'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
    'Sec-WebSocket-Version: 13',
    'Sec-WebSocket-Extensions: permessage-deflate',
    '',
    ''
  ].join('\r\n'));

  const [chunk] = await once(client, 'data');
  const text = chunk.toString('latin1');

  assert.match(text, /^HTTP\/1\.1 101 Switching Protocols/);
  assert.match(text, /Sec-WebSocket-Extensions: permessage-deflate/);

  client.destroy();
  server.close();
});
```

### Boundary

This test verifies negotiation at the handshake boundary. Compression and decompression of frames are connection-layer responsibilities. `WebSocketConnection` derives compression state from `extensions.includes('permessage-deflate')`. 

---

## 23. Test: Server Listener Duplication During Repeated Construction

### Scenario

Every `ExpressSkin` instance attaches a new `upgrade` listener to the same server.

### Test

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { ExpressSkin } from './src/ws/skins/router/index.js';

test('multiple ExpressSkin instances attach multiple upgrade listeners', () => {
  const server = new FakeServer();

  new ExpressSkin(server);
  new ExpressSkin(server);
  new ExpressSkin(server);

  assert.equal(server.listenerCount('upgrade'), 3);
});
```

### Why this matters

This is useful in hot-reload tests or framework integration tests. The module does not provide `dispose()` or listener removal.

---

## 24. Test: Handler Missing Should Fail During Invocation

### Scenario

The source does not validate that `ws(path, ...handlers)` receives a final handler. If a route is registered without one, `route.handler` is `undefined`.

### Source-derived risk

```js
const connectionHandler = handlers.pop();
```

If `handlers` is empty, `connectionHandler` becomes `undefined`.

### Testing strategy

Do not trigger a successful real handshake just to test this. Prefer a source-audit assertion:

```js
test('ws(path) stores undefined handler when no handlers are provided', () => {
  const router = new ExpressSkin(new FakeServer());

  router.ws('/ws/missing-handler');

  assert.equal(router.routes.get('/ws/missing-handler').handler, undefined);
});
```

### Production guard

Add application-side validation around route registration:

```js
function safeWs(router, path, ...handlers) {
  if (handlers.length === 0 || typeof handlers.at(-1) !== 'function') {
    throw new TypeError('safeWs(): final route handler must be a function');
  }

  router.ws(path, ...handlers);
}
```

> Note
> `safeWs()` is userland code. It is not implemented by `ExpressSkin`.

---

## 25. Source-Audit Checklist

Use this checklist when reviewing changes to `src/ws/skins/router/index.js`.

| Audit item                     | Expected source behavior                                     |   |                 |
| ------------------------------ | ------------------------------------------------------------ | - | --------------- |
| Export name                    | `export class ExpressSkin extends EventEmitter`              |   |                 |
| Constructor signature          | `constructor(httpServer, options = {})`                      |   |                 |
| Server side effect             | Calls `this.server.on('upgrade', ...)`                       |   |                 |
| Options fallback               | `allowedOrigins: options.allowedOrigins                      |   | null`           |
| Compression fallback           | `compress: options.compress                                  |   | false`          |
| Caller option preservation     | `...options` appears in `this.options`                       |   |                 |
| Route store                    | `this.routes = new Map()`                                    |   |                 |
| Global middleware store        | `this.globalMiddleware = []`                                 |   |                 |
| Global middleware registration | `this.globalMiddleware.push(fn)`                             |   |                 |
| Route registration             | `this.routes.set(path, { middleware, handler })`             |   |                 |
| Handler selection              | `handlers.pop()`                                             |   |                 |
| Route matching                 | `url.split('?')[0]`                                          |   |                 |
| Unmatched response             | `HTTP/1.1 404 Not Found`                                     |   |                 |
| Unmatched cleanup              | `socket.destroy()`                                           |   |                 |
| Middleware stack               | `[...this.globalMiddleware, ...route.middleware]`            |   |                 |
| Middleware continuation        | `next()`                                                     |   |                 |
| Middleware failure             | `next(err)` rejects                                          |   |                 |
| Synchronous middleware throw   | Caught and rejected                                          |   |                 |
| Promise-returning middleware   | Not awaited                                                  |   |                 |
| Handshake call                 | `handleUpgrade(req, socket, head, this.options)`             |   |                 |
| Handshake failure branch       | `if (extensions === null) return`                            |   |                 |
| Connection constructor         | `new WebSocketConnection(socket, head, extensions, options)` |   |                 |
| Forwarded connection options   | `heartbeatIntervalMs`, `outgoingHighWaterMark`               |   |                 |
| Handler call                   | `route.handler(ws, req)`                                     |   |                 |
| Middleware failure status      | `err.statusCode                                              |   | 401`            |
| Middleware failure message     | `err.message                                                 |   | 'Unauthorized'` |
| Method chainability            | `use()` and `ws()` return `undefined`                        |   |                 |
| Teardown method                | ❌ Not implemented                                            |   |                 |
| Custom emitted events          | ❌ Not implemented                                            |   |                 |

---

## 26. Documentation Regression Checklist

When this module changes, verify that the documentation still matches these questions:

| Question                                                           | Must remain accurate? |
| ------------------------------------------------------------------ | --------------------: |
| Does the constructor still attach immediately?                     |                 ✅ Yes |
| Does `use()` still return `undefined`?                             |                 ✅ Yes |
| Does `ws()` still return `undefined`?                              |                 ✅ Yes |
| Is route matching still exact?                                     |                 ✅ Yes |
| Are query strings still stripped?                                  |                 ✅ Yes |
| Does unmatched route still write `404`?                            |                 ✅ Yes |
| Does middleware still run before handshake?                        |                 ✅ Yes |
| Does middleware still require `next()`?                            |                 ✅ Yes |
| Are returned middleware promises still ignored?                    |                 ✅ Yes |
| Does the router still forward full options into `handleUpgrade()`? |                 ✅ Yes |
| Does the router still pass only two explicit connection options?   |                 ✅ Yes |
| Does the router still avoid custom `connection` events?            |                 ✅ Yes |
| Does the module still lack teardown?                               |                 ✅ Yes |

If any answer changes, update the relevant chapters.

---

## 27. Test Coverage Matrix

| Behavior                          |               Unit test | Integration test |       Source audit |
| --------------------------------- | ----------------------: | ---------------: | -----------------: |
| Constructor listener registration |                       ✅ |                ❌ |                  ✅ |
| Option merge                      |                       ✅ |                ❌ |                  ✅ |
| `use(fn)` mutation                |                       ✅ |                ❌ |                  ✅ |
| `ws(path, ...handlers)` mutation  |                       ✅ |                ❌ |                  ✅ |
| Duplicate path replacement        |                       ✅ |                ❌ |                  ✅ |
| `_matchRoute()` query stripping   |                       ✅ |                ❌ |                  ✅ |
| Unmatched `404` response          |                       ✅ |       ✅ Optional |                  ✅ |
| Middleware ordering               |                       ✅ |       ✅ Optional |                  ✅ |
| Middleware failure response       |                       ✅ |       ✅ Optional |                  ✅ |
| Bad handshake rejection           |              ✅ Boundary |                ✅ |                  ✅ |
| Valid upgrade to handler          | ❌ Hard with fake socket |                ✅ |                  ✅ |
| Origin forwarding                 |         ❌ Boundary only |                ✅ |                  ✅ |
| Compression forwarding            |         ❌ Boundary only |                ✅ |                  ✅ |
| Connection heartbeat behavior     |            ❌ Not router |     ❌ Not router |    ✅ Boundary only |
| Frame parsing                     |            ❌ Not router |     ❌ Not router | ❌ Different module |
| Event packets/rooms               |            ❌ Not router |     ❌ Not router | ❌ Different module |

---

## 28. What Not to Mock as Router Behavior

Avoid tests that make these claims about `ExpressSkin` itself:

| Incorrect test claim                            | Correct boundary                            |
| ----------------------------------------------- | ------------------------------------------- |
| “Router validates `Sec-WebSocket-Version`.”     | `handleUpgrade()` validates version.        |
| “Router generates `Sec-WebSocket-Accept`.”      | `handleUpgrade()` generates it.             |
| “Router parses frames.”                         | `FrameReceiver` parses frames.              |
| “Router emits `message`.”                       | `WebSocketConnection` emits messages.       |
| “Router handles pings.”                         | `WebSocketConnection` handles ping/pong.    |
| “Router manages rooms.”                         | Event/room modules manage rooms.            |
| “Router supports route params.”                 | It does not.                                |
| “Router awaits async middleware return values.” | It does not. Middleware must call `next()`. |
| “Router provides `close()`/`dispose()`.”        | It does not.                                |

---

## 29. Recommended CI Test Layout

A practical test layout for this module:

```txt
test/
  ws-router.constructor.test.js
  ws-router.routes.test.js
  ws-router.middleware.test.js
  ws-router.failures.test.js
  ws-router.integration-upgrade.test.js
```

### Suggested grouping

| File                                    | Tests                                                        |
| --------------------------------------- | ------------------------------------------------------------ |
| `ws-router.constructor.test.js`         | Constructor state, listener count, option merge              |
| `ws-router.routes.test.js`              | `ws()`, duplicate paths, `_matchRoute()`                     |
| `ws-router.middleware.test.js`          | `use()`, `_runMiddleware()`, callback semantics              |
| `ws-router.failures.test.js`            | `404`, middleware `401`, middleware `403`, synchronous throw |
| `ws-router.integration-upgrade.test.js` | Valid upgrade, origin failure, compression negotiation       |

---

## 30. Minimal Smoke Test Application

This is a small manual server for verifying behavior outside a test runner.

```js
import http from 'node:http';
import { ExpressSkin } from './src/ws/skins/router/index.js';

const server = http.createServer((req, res) => {
  res.writeHead(200);
  res.end('HTTP OK');
});

const router = new ExpressSkin(server, {
  allowedOrigins: ['https://app.example.com'],
  compress: true,
  heartbeatIntervalMs: 30_000,
  outgoingHighWaterMark: 4 * 1024 * 1024
});

router.use((req, socket, head, next) => {
  console.log('[matched upgrade]', req.url);
  next();
});

router.ws('/ws/health', (ws, req) => {
  console.log('[connected]', req.url);

  ws.send('ok');

  ws.on('message', (message, isBinary) => {
    if (!isBinary && message === 'ping') {
      ws.send('pong');
    }
  });

  ws.on('close', (code, reason) => {
    console.log('[closed]', code, reason);
  });
});

server.listen(3000, () => {
  console.log('listening on http://127.0.0.1:3000');
});
```

Expected manual checks:

| Request                               | Expected                                                     |
| ------------------------------------- | ------------------------------------------------------------ |
| WebSocket `/ws/health`                | Upgrade succeeds.                                            |
| WebSocket `/ws/health?x=1`            | Same route matches.                                          |
| WebSocket `/ws/health/`               | Router returns `404` unless separately registered.           |
| Bad WebSocket headers on `/ws/health` | Handshake returns failure.                                   |
| Disallowed browser origin             | Handshake returns `403` when `allowedOrigins` is configured. |

---

## 31. Chapter 8 Key Guarantees

✅ Confirmed:

* Constructor listener registration is directly testable.
* Route and middleware storage are directly testable.
* `use()` and `ws()` return `undefined`.
* Duplicate route registration replaces the prior route record.
* `_matchRoute()` strips query strings and uses exact path lookup.
* Unmatched routes write `HTTP/1.1 404 Not Found` and destroy the socket.
* Middleware runs only after route matching.
* Middleware order is global first, route-level second.
* Middleware must call `next()`; returned promises are not awaited.
* Middleware errors use `err.statusCode || 401` and `err.message || 'Unauthorized'`.
* Handshake validation should be tested as a dependency boundary.
* Successful upgrade behavior is best tested with a real HTTP server and TCP socket.
* Heartbeat, close, frame parsing, compression processing, and backpressure belong to `WebSocketConnection`, not router tests.

❌ Not implemented in this module:

* Built-in test helpers.
* Built-in route validation.
* Built-in middleware timeout.
* Built-in listener teardown.
* Mockable dependency injection for `handleUpgrade()` or `WebSocketConnection`.
* Custom router event emissions.
* Route params or wildcards.
* Promise-aware middleware.

⚠️ Needs verification outside this file:

* Package-level test runner choice.
* Minimum Node.js version for the test environment.
* Whether project build tooling supports ESM test imports directly.
* Whether higher-level framework code wraps or replaces `ExpressSkin` lifecycle management.

---

Reply: “Begin Chapter 9” to continue.
