# Operations

## Foundation commands

`FoundationServiceProvider` registers and tags the following command services as `console.command`:

```text
container:list
container:show
container:why
container:graph
container:manifest
container:metrics
container:validate
container:compile
provider:list
provider:show
provider:graph
provider:manifest
provider:retry
scope:list
scope:leaks
app:readiness
app:doctor
```

The existing console provider can discover them through the `console.command` tag.

## Container inspection

```js
app.container.inspect();
app.container.listBindings();
app.container.why('logger');
app.container.graph();
app.container.graphDot();
app.container.manifest();
app.container.fingerprint();
```

A typical `why()` result includes canonical key, owner, scope, aliases, tags, dependencies, and reverse dependents.

## Provider inspection

```js
app.providerManager.list();
app.providerManager.graph();
app.providerManager.why('rawnode.cache');
```

## Readiness and liveness

```js
const ready = await app.readiness();
const live = await app.liveness();
```

Readiness indicates whether the process should receive traffic. Liveness indicates whether the process is functioning and should remain running.

Checks may be registered with:

```js
const registry = app.resolve('app.readiness');
registry.register('database', async () => {
  const db = app.db();
  return { ok: await db.ping() };
}, { critical: true });
```

## Metrics

Production profile enables bounded container metrics. Obtain a snapshot:

```js
const snapshot = app.container.metricsSnapshot();
```

Prometheus text:

```js
const text = app.container.prometheusMetrics();
```

Metrics include:

- Resolution total
- Creation total
- Cache-hit total
- Failure total
- Resolution-duration histogram
- Duration sum/count/max

Per-service cardinality is bounded; overflow aggregates into one record.

## Structural manifest

```js
const manifest = app.container.manifest();
console.log(manifest.fingerprintMode); // structural
console.log(manifest.fingerprint);
```

Compare this fingerprint across replicas to detect graph drift. Runtime resolution does not alter it.

## Scope monitoring

```js
app.container.activeScopes();
await app.container.waitForScopesToDrain({ timeoutMs: 30_000 });
```

`scope:leaks` identifies active scopes older than an operational threshold.

## Deferred-provider retry

A failed deferred provider remains failed until explicitly retried:

```js
await app.providerManager.retryDeferred('rawnode.optional-provider');
```

This cleanup removes provider-owned partial artifacts before a new load attempt.

## Shutdown sequence

1. Mark application stopping and readiness false.
2. Wait for active request/job/message/connection scopes.
3. Tear down providers in reverse graph order.
4. Shut down managed plugins.
5. Dispose singleton resources.
6. Close provider metrics hooks.
7. Clear facade signal handlers.
8. Mark stopped.

All teardown failures are aggregated rather than stopping cleanup at the first error.
