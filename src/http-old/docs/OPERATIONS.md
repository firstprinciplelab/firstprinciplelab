# Production Operations

## Startup

Use `await app.start(...)` when plugins or route compilation have asynchronous readiness work. `app.listen(...)` remains compatible and returns the native Node server immediately; `server.whenListening()` resolves once the socket is bound.

Expose separate liveness and readiness endpoints. Liveness should report whether the process can run; readiness should become false as soon as draining begins. `app.health()`, `server.health()`, and `server.diagnostics()` provide bounded snapshots suitable for those endpoints.

## Shutdown

Install signal handling only at the executable boundary:

```js
app.manageSignals({
  signals: ['SIGTERM', 'SIGINT'],
  timeoutMs: 30_000,
  setExitCode: true,
});
```

Graceful close stops admission, closes idle keep-alive connections, waits for accepted requests, aborts request contexts at the deadline, closes registered upgrade sockets, runs drain/close hooks, and is idempotent. Downstream RawNode modules should observe `req.signal` so database, cache, Redis, mail, and external I/O can stop promptly.

## Reverse proxies

Do not trust forwarded headers by default. Install `trustedProxy()` with exact addresses, CIDRs, presets, or hop counts that match the deployment topology. Configure an explicit Host allowlist, cap request-target and header sizes, and ensure the outer proxy uses compatible timeouts and body limits.

## Capacity

Set connection and active-request limits from measured service behavior. Capacity rejection uses a bounded 503 response with `Retry-After`. Keep handler deadlines longer than expected normal work but shorter than upstream and deployment termination deadlines.

## Observability

Use normalized route names or patterns as metric labels; never label with arbitrary URLs, user IDs, tenant IDs, or request IDs. Redact authorization, cookies, tokens, secrets, and request bodies in logs. The built-in diagnostics history and dynamic metric labels are bounded, but application-provided loggers and plugins must enforce their own limits.

## Workers and clusters

Each worker owns its server lifecycle, route manifest, metrics, worker-thread pools, and in-memory rate-limit state. Use RawNode Redis for shared rate limiting, coordination, sessions, and pub/sub when cross-worker consistency is required. The HTTP runtime does not install cluster or process signal behavior implicitly.
