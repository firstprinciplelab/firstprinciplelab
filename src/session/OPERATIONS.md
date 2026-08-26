# Production Operations

## Recommended deployment profiles

### Single process

```text
SESSION_PROFILE=enterprise
SESSION_DRIVER=memory or native
SESSION_REGISTRY_DRIVER=memory
SESSION_REVOCATION_DRIVER=memory
```

### Multi-worker / PM2 / cluster

```text
SESSION_PROFILE=production
SESSION_DRIVER=redis or mongo
SESSION_CONFLICT=reject
SESSION_REGISTRY_DRIVER=redis or mongo
SESSION_REVOCATION_DRIVER=redis or mongo
SESSION_INVALIDATION=true
SESSION_NODE_ID=<unique worker instance id>
```

Process IDs alone are not sufficient as durable node identity. Include a boot UUID, host, container, or orchestrator instance identity.

## Startup sequence

1. Validate and freeze configuration.
2. Resolve the store and inspect capabilities.
3. Resolve registry and revocation services.
4. Start Pub/Sub and durable invalidation consumers.
5. Run eager health checks when enabled.
6. Register middleware only after required infrastructure is ready.
7. Begin accepting traffic.

A strict deployment should fail startup rather than silently fall back from Redis or Mongo to process memory.

## Shutdown sequence

1. Stop accepting new HTTP requests.
2. Mark the session manager as draining.
3. Stop invalidation consumers from taking new durable messages.
4. Drain admitted session commits within `SESSION_DRAIN_TIMEOUT`.
5. Flush metrics and diagnostics.
6. Close only resources marked as owned.
7. Terminate the process after the framework shutdown deadline.

## Backpressure

The commit queue bounds:

```text
maxInFlight
maxQueued
maxQueuedBytes
overflow
```

Policies:

- `reject`: reject new work explicitly;
- `drop-touch`: discard nonessential rolling touches before essential writes;
- `drop-oldest`: compatibility option for bounded noncritical queues.

Authentication, regeneration, privilege change, and explicit commit paths should be classified as essential.

## Header and durability boundaries

Do not allocate a new stateful session, regenerate an ID, or mutate a stateless session after headers have been sent. Strict profiles reject these operations because the browser cookie can no longer be changed safely.

For login, MFA completion, password reset, impersonation, role elevation, and logout, call `commitRequired(reason)` before ending the response. The coordinator persists stateful changes before `finish`, and it suppresses cookie issuance if durability fails.

```js
req.session.put('user_id', user.id).commitRequired('login');
res.redirect('/dashboard');
```

When manually calling `writeHead()`, `flushHeaders()`, or `write()`, explicitly `await req.session.commit()` first whenever the operation needs a new cookie or security-sensitive durability.

## Timeouts

Configure independent deadlines for loading and committing. A retry is safe only when the store can prove the previous operation was not written. An unknown outcome must be surfaced as ambiguous, not blindly retried.

## Touch reduction

`SESSION_TOUCH_INTERVAL` limits store TTL amplification. A seven-day idle TTL does not require a Redis expiry update on every static asset or polling request.

Cookie rolling and store TTL rolling are separate concerns. Enable only the behavior the application needs.

## Health endpoints

Expose manager health through the application’s authenticated or internal health service:

```js
const report = await app.resolve('session.health').check();
```

Recommended readiness failures:

- required store unavailable;
- atomic CAS missing for the active conflict policy;
- required invalidation transport not started;
- revocation store unavailable in fail-closed mode;
- commit queue permanently saturated;
- key policy invalid.

Liveness should remain distinct from readiness so a temporarily unavailable dependency does not force a crash loop unless that is the selected policy.

## Metrics

Prometheus-style output is available from `manager.prometheus()`.

Monitor at least:

```text
loads, hits, misses
saves, touches, destroys
conflicts and merge retries
commit queue depth and rejected admissions
load and commit latency
cookie bytes and rejected cookies
serialization bytes and rejections
invalid tokens by reason
revocation checks and failures
invalidation published, received, rejected, and lag
store health and circuit state
```

Never use raw session IDs, user IDs, tenant IDs, URLs with unbounded values, or arbitrary error messages as metric labels.

## Store probes

`session:store:probe` performs a reversible write, read, CAS, touch, and destroy cycle with a unique probe key. Run it during deployment verification, not continuously at high frequency.

## Pruning

Memory store and registry pruning are time- and item-budgeted. Run `session:prune` from the scheduler when automatic pruning is disabled. Redis and Mongo use native TTL mechanisms where configured.

Mongo TTL deletion is asynchronous and may occur after the exact expiry timestamp. Application reads still enforce expiry before returning data.

## Redis guidance

- use dedicated Pub/Sub subscriber connections;
- use Lua for atomic session CAS and rotation;
- scope keys and channels by application and environment;
- bound stream length and dead-letter retention;
- monitor pending consumer-group entries;
- do not close an application-shared Redis client from the session provider.

## Mongo guidance

- use the supplied TTL and compound indexes;
- route session writes to a writable primary;
- use majority acknowledgement according to the application durability policy;
- monitor TTL monitor lag and collection growth;
- keep legacy metadata indexes until old records have naturally expired or been migrated.

## Incident actions

### Suspected key exposure

1. Add a new primary key.
2. Retain the exposed key temporarily only if availability requires legacy reads.
3. Increment user or tenant revocation epochs for affected scopes.
4. Force reauthentication where scope cannot be determined.
5. Remove the exposed key after the maximum overlap window.

### Store outage

- preserve explicit delivery-state errors;
- avoid blind retries after ambiguous writes;
- reject security-sensitive operations if durability cannot be guaranteed;
- allow configured read-only or fail-open behavior only for low-risk anonymous workflows.

### Invalidation outage

Revocation epochs remain authoritative. Restore Pub/Sub for latency and replay the durable stream to repair process-local caches.
