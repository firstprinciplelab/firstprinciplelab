# RawNode HTTP Server

RawNode HTTP is a zero-runtime-dependency, ESM-first HTTP/1.1 application server built directly on Node.js primitives. It keeps the callable, Connect-style API of the original module while adding a managed production lifecycle, compiled radix-trie routing, bounded request processing, hardened file delivery, structured errors, request context, security middleware, observability, and fluent Laravel-inspired route metadata.

```js
import rawnodeHttp from 'rawnode-http-server';

const app = rawnodeHttp({ profile: 'enterprise' });

app.use(rawnodeHttp.json({ limit: '1mb' }));

app.group({ prefix: '/api', name: 'api.' }, () => {
  app.get('/users/:id', async (req, res) => {
    res.json({ id: req.params.id, requestId: req.id });
  })
    .whereUuid('id')
    .name('users.show')
    .timeout('2s');
});

const server = await app.start({ port: 3000, host: '127.0.0.1' });
console.log(server.health());
```

## Design guarantees

- **Zero runtime dependencies.** The runtime imports only Node.js built-ins and RawNode source.
- **Compatibility first.** Existing `rawnodeHttp()`, `app.use()`, `app.get()`, `Router()`, body parser, static, compression, MIME, request, and response APIs remain available.
- **Registration-order routing.** Middleware and routes are matched through separate prefix and route tries, then dispatched by original registration order.
- **Bounded untrusted input.** Request targets, headers, bodies, decompression, forms, multipart parts, files, route diagnostics, metrics labels, and caches have explicit limits.
- **Backpressure-aware I/O.** Files, uploads, response streams, NDJSON, SSE, and compression use Node streams and cancellation.
- **Opt-in sophistication.** Compatibility and ultra profiles avoid enterprise instrumentation; safe, strict, and enterprise profiles enable progressively stronger behavior.

## Profiles

| Profile | Intended use | Important defaults |
|---|---|---|
| `compat` / `v1` | Existing applications | Historical 404 and routing behavior, minimal instrumentation |
| `safe` | New general applications | Request IDs, secure headers, metrics, automatic OPTIONS and 405 |
| `strict` | APIs requiring deterministic contracts | Strict route names, route freezing, strict version matching, tighter limits |
| `enterprise` | Managed production services | Strict routing, frozen compiled routes, context, metrics, event-loop monitoring |
| `ultra` | Carefully controlled benchmark/hot paths | Frozen routes with optional layers disabled |

Explicit settings always win over profile defaults:

```js
const app = rawnodeHttp({
  profile: 'enterprise',
  settings: { 'freeze routes': false },
  server: {
    timeouts: { handlerTimeout: 5_000 },
    limits: { maxActiveRequests: 5_000 },
  },
});
```

## Fluent routing

```js
app.group({
  prefix: '/v1',
  name: 'v1.',
  middleware: ['auth'],
  domain: '{tenant}.example.com',
  version: '2026-07',
}, () => {
  app.get('/orders/:order', [OrderController, 'show'])
    .name('orders.show')
    .whereUuid('order')
    .middleware('can:view-order')
    .tag('orders', 'read')
    .meta({ audit: true });
});

app.url('v1.orders.show', { order: '...' });
app.printRoutes();
app.explain('GET', '/v1/orders/...');
app.manifest();
```

Resource helpers are additive:

```js
app.resource('/posts', PostController);
app.apiResource('/comments', CommentController);
```

`next('route')`, `next('router')`, four-argument error middleware, `HEAD → GET`, `ALL`, wildcard parameters, nested router URL restoration, and route parameter callbacks are preserved.

## Body processing

```js
app.use(rawnodeHttp.json({
  limit: '1mb',
  compressedLimit: '512kb',
  worker: { enabled: true, thresholdBytes: 128 * 1024 },
}));
app.use(rawnodeHttp.urlencoded({ limit: '256kb', parameterLimit: 1_000 }));
app.use(rawnodeHttp.ndjson({ maxRecords: 10_000 }));
app.use(rawnodeHttp.multipart({
  uploadDir: 'storage/uploads',
  maxFileBytes: 20 * 1024 * 1024,
  maxFiles: 10,
  maxFields: 100,
}));
```

The body layer supports identity, gzip, deflate, and Brotli request bodies; declared and streamed limits; timeouts; abort signals; raw verification; worker-thread JSON parsing; NDJSON callbacks; and streaming multipart files with partial-file cleanup.

## Files and compression

`static()`, `res.sendFile()`, `res.sendFileAsync()`, and `res.download()` share the hardened `FileResponder`:

```js
app.use('/assets', rawnodeHttp.static('public', {
  etag: true,
  lastModified: true,
  ranges: true,
  precompressed: true,
  dotfiles: 'deny',
  followSymlinks: false,
  cacheControl: 'public, max-age=3600',
}));
```

It provides root containment, optional realpath enforcement, symlink policy, conditional requests, preconditions, single byte ranges, HEAD, immutable caching, precompressed Brotli/gzip assets, metadata caching, and abort-aware streaming.

Compression implements quality-weighted `Accept-Encoding` negotiation, identity rejection, bounded threshold probing, MIME filtering, `no-transform`, SSE/range/no-body exclusions, ETag weakening, backpressure, and application metrics.

## Security

First-party middleware includes:

```js
import {
  secureHeaders,
  cors,
  trustedProxy,
  hostPolicy,
  requestLimits,
  rateLimit,
} from 'rawnode-http-server/security';

app.use(trustedProxy({ trust: ['loopback', '10.0.0.0/8'] }));
app.use(hostPolicy({ allow: ['api.example.com', '*.internal.example.com'] }));
app.use(requestLimits({ maxRequestTargetBytes: 8 * 1024, maxHeaders: 100 }));
app.use(cors({ origins: ['https://app.example.com'], credentials: true }));
app.use(rateLimit({ windowMs: 60_000, limit: 300 }));
```

See [SECURITY.md](SECURITY.md) for deployment requirements and trust boundaries.

## Managed lifecycle

`app.listen()` still returns a native Node server. The returned object gains additive methods and getters:

```js
const server = app.listen({ port: 3000, host: '0.0.0.0' });
await server.whenListening();

server.health();
server.diagnostics();
server.activeRequests;
server.activeConnections;
await server.gracefulClose({ timeoutMs: 30_000 });
```

Application lifecycle hooks and plugins support `register`, `boot`, `ready`, `drain`, and `close`. Signal handling is explicitly opt-in:

```js
app.manageSignals({
  signals: ['SIGTERM', 'SIGINT'],
  timeoutMs: 30_000,
  setExitCode: true,
});
```

## Observability

Enterprise requests share one context containing request ID, trace metadata, route metadata, `AbortSignal`, cleanup functions, and timing information. `AsyncLocalStorage` is enabled only when selected by the profile.

```js
app.addHook('onRequest', (req) => logger.info({ requestId: req.id }));
app.use(rawnodeHttp.accessLog({ logger, slowMs: 250 }));

app.metrics();
app.metrics('prometheus');
app.diagnostics();
app.health();
app.eventLoop();
```

Metrics include requests, active work, connections, statuses, bounded route labels, errors, aborts, timeouts, bytes, duration, TTFB, route matching, body parsing, compression savings, and event-loop delay.

## Existing-server and fetch adapters

```js
import http from 'node:http';
import { createNodeHandler, createFetchHandler } from 'rawnode-http-server/adapters';

const nodeServer = http.createServer(createNodeHandler(app));
const fetch = createFetchHandler(app, {
  maxBodyBytes: 8 * 1024 * 1024,
  maxResponseBytes: 8 * 1024 * 1024,
});
const response = await fetch(new Request('https://example.test/health'));
```

Node embedding, Fetch/serverless dispatch, and the HTTP/2 bridge enter the same RawNode request lifecycle as the managed server: request IDs and context, cancellation, response hooks, metrics, diagnostics, and structured error accounting remain consistent across transports. Compatibility and ultra profiles omit that work until an application enables a lifecycle-dependent feature; the request path then switches back to the full lifecycle automatically.

The Fetch bridge bounds both request and response buffering and is intended for serverless/edge-style invocation. Native long-lived streaming workloads should use the managed HTTP server. Custom transports can call `attachAdapterLifecycle(app, req, res, options)` to reuse request context, completion hooks, cancellation, and metrics.

## Isolated HTTP/2 adapter

HTTP/2 remains outside the HTTP/1 hot path and reuses the application contract through a bounded bridge:

```js
const server = app.createHttp2Server({
  maxBodyBytes: 8 * 1024 * 1024,
  maxActiveStreams: 1_000,
});

server.listen(3443, '127.0.0.1');
await server.ready();
```

Secure HTTP/2 supports `allowHTTP1`, graceful GOAWAY draining, active stream/session tracking, health and diagnostics, bounded request and response bridges, and streamed response backpressure.

## Package entry points

- `rawnode-http-server`
- `rawnode-http-server/app`
- `rawnode-http-server/router`
- `rawnode-http-server/http`
- `rawnode-http-server/body`
- `rawnode-http-server/files`
- `rawnode-http-server/security`
- `rawnode-http-server/observability`
- `rawnode-http-server/context`
- `rawnode-http-server/hooks`
- `rawnode-http-server/compression`
- `rawnode-http-server/adapters`
- `rawnode-http-server/server`
- `rawnode-http-server/http2`
- `rawnode-http-server/signals`
- `rawnode-http-server/config`

Every documented entry point has first-party TypeScript declarations.

## Validation

```bash
npm test
npm run check
npm run check:types
npm run check:types:tsc  # optional full compiler validation
npm run doctor
npm run bench:native -- --scenario hello --duration 2000
```

The validation suite uses `node:test`, raw TCP sockets, native HTTP clients, temporary files, and worker threads. It covers compatibility, route ordering, continuation correctness, malformed HTTP, deadlines, overload, graceful drain, upgrades, body limits, decompression, multipart cleanup, file traversal, ranges, compression negotiation, security middleware, observability, adapters, and lifecycle behavior.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Routing](docs/ROUTING.md)
- [Production operations](docs/OPERATIONS.md)
- [Observability](docs/OBSERVABILITY.md)
- [Benchmarking](docs/BENCHMARKING.md)
- [Release validation](docs/VALIDATION.md)
- [Compatibility](COMPATIBILITY.md)
- [Upgrade guide](UPGRADE.md)
- [Security](SECURITY.md)
