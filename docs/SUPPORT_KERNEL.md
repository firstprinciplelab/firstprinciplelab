# RawNode Support Kernel Enterprise

RawNode Support is the cross-cutting kernel shared by Foundation, Routes, HTTP,
WebSocket, TCP, UDP, Auth, Access, Hash, JWT, Cache, Events, RawMongo, View,
Live, SDSPA, Editor, Console, and application modules.

## Architectural ownership

- `src/support/Facade.js` is the canonical facade runtime.
- `src/support/pipeline/*` is the canonical protocol-neutral pipeline engine.
- `src/routes/core/MiddlewareResolver.js` and `MiddlewarePipeline.js` are
  route-specific error adapters over the Support engine.
- `src/support/Hash.js` and `Jwt.js` preserve their historic public contracts,
  but advanced operations delegate to `hash.manager` and `jwt.runtime`.
- Protocol-specific rendering remains owned by protocol/application exception
  handlers; Support only classifies, annotates, and propagates failures.

## Compatibility profiles

| Profile | Behavior |
|---|---|
| `compat` | Preserves historic facade, pipeline, legacy Hash/JWT, and middleware compiler behavior. |
| `enterprise` | Adds deadlines, terminable middleware, contextual fakes, diagnostics, and delegated exception handling. |
| `production` | Disables global facade fallback, freezes registries, rejects the JWT fallback secret, and fails closed when no exception boundary exists. |
| `strict` | Enforces explicit contracts and propagates ambiguous or deprecated behavior. |
| `test` | Isolated facade contexts, deterministic cleanup, strict errors, and short deadlines. |

Configure through `config/support.js` or environment variables:

```dotenv
SUPPORT_PROFILE=enterprise
SUPPORT_PIPELINE_TIMEOUT_MS=30000
SUPPORT_PIPELINE_MAX_DEPTH=128
SUPPORT_FACADE_MAX=1024
SUPPORT_METRICS=true
SUPPORT_METRICS_PREFIX=rawnode_support
```

## Existing APIs remain valid

```js
import {
  Route,
  Auth,
  Hash,
  Jwt,
  Pipeline,
  MiddlewareCompiler,
} from '#support';

Route.get('/health', handler);
const user = await Auth.user();

const passwordHash = await Hash.make('secret');
const valid = await Hash.check('secret', passwordHash);

const token = Jwt.sign({ sub: 'user-1' });
const payload = Jwt.verify(token);

const result = await new Pipeline(app.container)
  .send(request)
  .through(middleware)
  .then(controller);
```

## Context-isolated facade execution

```js
import { Facade, Auth } from '#support';

await Promise.all([
  Facade.runWithApplication(tenantAApp, async () => Auth.user()),
  Facade.runWithApplication(tenantBApp, async () => Auth.user()),
]);
```

Request/test-local fakes do not leak into parallel execution:

```js
await Facade.runWithApplication(app, async () => {
  const spy = Auth.spy();
  await Auth.user();
  console.log(spy.callCount('user')); // 1
  Auth.restore();
});
```

## Canonical pipeline

```js
const result = await app.pipeline(payload)
  .named('orders.create')
  .through([
    'tenant',
    'auth:api',
    { use: ValidateOrder, timeoutMs: 2_000 },
    AuditOrder,
  ])
  .withSignal(request.signal)
  .timeout(10_000)
  .then((order) => orderService.create(order));
```

Supported middleware forms:

- string aliases and `name:param1,param2`
- protocol-specific aliases
- classes resolved through the service container
- prebuilt objects exposing `handle()` or a custom `via()` method
- closures
- descriptors with conditions, deadlines, protocols, tags, and metadata

The executor provides:

- double-`next()` detection
- downstream-error ownership preservation
- `AbortSignal` cancellation
- per-middleware and whole-pipeline deadlines
- terminable middleware
- before/after/error/finally hooks
- low-cardinality metrics and bounded flight recording

## Legacy Hash bridge

`Hash.make()` continues generating the original `salt:hash` format by default.
`Hash.check()` accepts those records and can also delegate canonical PHC records
to RawNode Hash.

```js
const result = await Hash.checkAndUpgrade(password, storedHash, {
  persist: async (upgradedHash) => {
    await users.updateOne({ _id: userId }, { $set: { password_hash: upgradedHash } });
  },
});
```

No stored password is silently rewritten; persistence is application-owned.

## Legacy JWT bridge

`Jwt.sign()` and `Jwt.verify()` remain synchronous HS256 methods. They now add
bounded parsing, constant-time signature comparison, safe malformed-token
handling, optional claim validation, and production fallback-secret rejection.

Advanced work delegates to the canonical runtime:

```js
const token = await Jwt.signAsync(
  { sub: 'user-1' },
  { alg: 'RS256', expiresIn: '15m' },
);

const verified = await Jwt.verifyAsync(token, {
  algorithms: ['RS256'],
  issuer: 'rawnode.example',
  audience: 'api',
});
```

## Application services

`SupportServiceProvider` registers:

- `support` / `support.manager`
- `support.config`
- `support.context`
- `support.facades`
- `support.pipeline`
- `support.pipeline.resolver`
- `support.pipeline.executor`
- `support.pipelines`
- `support.metrics`
- `support.recorder`
- `support.hooks`
- `support.health`
- `support.middleware.compiler`

Application helpers are additive:

```js
app.support();
app.pipeline(payload);
app.supportHealth();
app.supportMetrics();
app.supportPrometheus();
```

## Console control plane

```bash
node raw support:doctor
node raw support:doctor --resolve-facades --metrics
node raw support:facades
node raw support:facades Auth
node raw support:pipelines
node raw support:pipelines orders.create
node raw support:compatibility
node raw support:legacy
node raw support:metrics
node raw support:metrics --prometheus
node raw support:bench --iterations=50000 --depth=10
```

## Validation

```bash
node --test tests/support/*.test.js
node tools/check-support-source.mjs
node tools/check-support-compatibility.mjs
node tools/check-support-types.mjs
node tools/support-benchmark.mjs --iterations 50000 --depth 10
```

The installer creates a timestamped backup under:

```text
.rawnode/backups/support-kernel-enterprise/<timestamp>/
```

Use `rollback.mjs` to restore the previous state.

## Kernel hardening guarantees

The enterprise overlay additionally enforces the following invariants:

- application-local Hash and JWT configuration, runtimes, counters, and teardown
- restoration of the previous compatibility application when multiple apps share a process
- explicit facade context requirements in production, strict, and test profiles
- alias-cycle detection for chained middleware aliases
- immutable pipeline plans with validated destinations and executors
- duplicate-`next()` rejection and downstream-error attribution
- independently tracked execution contexts even when callers reuse an identifier
- upstream `AbortSignal` propagation through timeout helpers
- prototype-pollution rejection for `dataSet()` and `Fluent` mutation paths
- wildcard one-shot hook cleanup from the correct owning registry
- safe facade proxy descriptors across V8, Linux, macOS, and Windows
- transactional writes, SHA-256 verification, conflict detection, and rollback

## Production facade boundary

The production and strict profiles intentionally disable the process-global facade
fallback. Framework entrypoints must execute application work inside the canonical
application or Support context:

```js
await app.support().runWithApplication(async () => {
  const user = await Auth.user();
  await Route.dispatch(request, response);
});
```

Foundation already establishes that context for normal application boot and
request execution. The explicit API is primarily useful for workers, tests,
serverless invocations, embedded applications, and custom protocol runtimes.
