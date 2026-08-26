# Production Operations

## Recommended profile

Use `enterprise` for long-running services and `strict` when route mutation after boot must be rejected. Explicit deployment settings should still be supplied for traffic-specific limits.

## Startup

1. Construct the app and register providers/plugins.
2. Register middleware and routes.
3. Call `app.ready()` to validate and freeze routes before accepting traffic, or use `app.start()`.
4. Expose liveness and readiness separately.

`app.health()` reports application and server state. A process is ready only after the listener is active, the application is ready, and draining has not begun.

## Shutdown

A deployment signal handler should:

1. call `server.beginDrain()`;
2. stop advertising readiness;
3. let existing HTTP requests finish;
4. abort remaining contexts at the deadline;
5. close upgraded sockets according to policy;
6. run plugin drain and close hooks;
7. exit after `app.close()` resolves.

Do not call `process.exit()` before the close Promise settles unless the process itself is irrecoverable.

## Reverse proxies

Forwarded headers are ignored unless a trusted-proxy policy accepts the immediate peer. Configure exact CIDRs or recognized presets. Do not enable trust-all behind an internet-facing listener.

## Timeouts

- Header timeout protects against slow headers.
- Request timeout bounds the native request lifetime.
- Handler timeout aborts the application context.
- Body parsers have independent body timeouts and byte limits.
- Route timeouts provide endpoint-specific deadlines.
- Graceful shutdown has a final force-close deadline.

Set upstream proxy timeouts slightly above the application handler deadline so RawNode can return the structured timeout response first.

## Capacity

`maxActiveRequests` rejects excess requests with 503 and Retry-After. Rejected requests still receive request IDs and enter metrics and diagnostics. `maxConnections` and `maxRequestsPerSocket` provide additional native-server controls.

## Health endpoints

Keep liveness minimal. Readiness may include required service providers, but avoid expensive checks on every probe. Use cached provider health where possible.

```js
app.get('/health/live', (_req, res) => res.json({ live: app.health().live }));
app.get('/health/ready', (_req, res) => {
  const health = app.health();
  res.status(health.ready ? 200 : 503).json(health);
});
```

## Metrics cardinality

Name production routes. Unnamed requests fall back to normalized route patterns or `unmatched`. Never add raw URL, user ID, tenant ID, token, or error message as metric labels.

## Cluster/process managers

Each worker owns its own listener state, request contexts, local metrics, and in-memory rate-limit store. Use existing RawNode Redis primitives where a policy must be shared across workers. The HTTP module itself does not depend on a process manager.

## TLS

Use `listenTls()` or `createServer({ https })`. A live HTTPS server supports `reloadTls()` through Node's secure-context API. Keep certificate rotation outside request handlers.
