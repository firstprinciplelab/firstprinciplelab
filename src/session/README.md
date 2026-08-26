# RawNode Session

RawNode Session is a zero-dependency, encrypted, concurrency-safe session platform for RawNode and primitive Node.js. It preserves the original RawNode Session API while adding production profiles, atomic stores, bounded persistence, distributed revocation, durable invalidation, first-party observability, testing utilities, and strict lifecycle guarantees.

## What changed

The enterprise upgrade keeps the existing middleware, manager, stores, direct-property access, flash data, CSRF helpers, token readers, and public exports. It strengthens the implementation underneath them:

- unchanged sessions with `resave: false` perform zero store writes and zero version increments;
- request mutations are tracked by revision and path, including deep nested changes;
- commits are promise-aware, repeatable, bounded, and replay mutations made while storage I/O is pending;
- stateful stores expose capabilities and use atomic compare-and-swap where required;
- v3 tokens bind purpose, audience, namespace, cookie identity, issued time, and expiry;
- v1/v2 tokens and legacy inline `__flash` / `__csrf` records remain readable;
- session data may safely use keys such as `get`, `set`, `id`, and `version`;
- cookie prefixing, aliases, duplicate handling, header limits, and migration are request-aware;
- session payloads are bounded before they reach a store or cookie;
- user and tenant revocation epochs provide scalable cluster-wide logout;
- Pub/Sub invalidation can be paired with Redis Streams for durable replay;
- health, diagnostics, metrics, a redacted flight recorder, CLI commands, declarations, and test harnesses are included.

## Runtime requirements

- Node.js 20 or newer
- No runtime dependencies
- RawNode Cache, Redis, and RawMongo are optional injected integrations, not package dependencies

## Quick start

```js
import {
  MemoryStore,
  SessionManager,
  createSessionMiddleware,
} from '@rawnode/session';

const store = new MemoryStore({
  maxItems: 100_000,
  maxBytes: 256 * 1024 * 1024,
});

const manager = new SessionManager({
  profile: 'enterprise',
  secret: process.env.SESSION_SECRET,
  store,
  ownsStore: true,
  cookieName: 'rawnode_sid',
  conflict: 'reject',
});

const session = createSessionMiddleware({ manager });

app.use(session);

app.get('/profile', async (req, res) => {
  req.session.put('locale', 'en');
  req.session.flash('success', 'Profile updated.');
  res.json({
    sessionId: req.session.id,
    locale: req.session.get('locale'),
  });
});

await app.start();
```

The original direct-property style remains valid:

```js
req.session.user_id = user.id;
req.session.cart = { count: 1 };
const userId = req.session.user_id;
```

### Request-local `Session` facade

The facade is backed by `AsyncLocalStorage`, so it follows the active request across `await` boundaries without placing request state on `globalThis`:

```js
import { Session } from '@rawnode/session';

app.get('/checkout', async (_req, res) => {
  Session.put('checkout.step', 2);
  await reserveInventory();
  Session.flash('success', 'Inventory reserved.');
  res.json({ step: Session.number('checkout.step') });
});
```

Outside an active request, `Session.current()` throws `SESSION_CONTEXT_UNAVAILABLE`; use `Session.current({ required: false })` for optional lookup. The provider automatically attaches and removes the application fallback during boot and teardown. Standalone integrations may use `runWithSessionContext()` explicitly.

## Profiles

| Profile | Purpose |
|---|---|
| `compat` | Original defaults, v2 token writes, permissive compatibility behavior |
| `enterprise` | v3 tokens, atomic conflict rejection, masked CSRF, revocation, strict late-mutation handling |
| `production` | Enterprise behavior plus fail-fast validation, strict payload policies, secure cookie defaults, queue rejection under overload |
| `strict` | Strongest configuration and capability enforcement |
| `stateless` | Encrypted cookie sessions with cryptographic expiry and no server-side store |
| `test` | Deterministic-friendly memory runtime with strict lifecycle behavior |

Activate a profile through configuration:

```bash
SESSION_PROFILE=production
SESSION_SECRET="a-production-secret-with-at-least-32-random-bytes"
SESSION_DRIVER=redis
SESSION_CONFLICT=reject
```

`compat` remains the default, so adopting the files does not silently change existing applications to strict mode.

## Fluent request API

### Data

```js
req.session.get('user.locale', 'en');
req.session.put('user.locale', 'fr');
req.session.putMany({ theme: 'dark', timezone: 'UTC' });
req.session.getMany(['theme', 'timezone']);
req.session.has('theme');
req.session.hasAny(['theme', 'locale']);
req.session.hasAll(['theme', 'timezone']);
req.session.pull('temporary');
req.session.forget(['theme', 'timezone']);
req.session.forgetMatching('draft:');
req.session.only(['theme']);
req.session.except(['secret']);
req.session.snapshot();
req.session.replace({ locale: 'en' });
req.session.clear();
```

### Computed and collection values

```js
await req.session.remember('preferences', loadPreferences);
await req.session.rememberFor('quote', '10m', loadQuote);
await req.session.rememberUntil('offer', new Date(Date.now() + 60_000), loadOffer);

req.session.increment('visits');
req.session.decrement('credits', 2);
req.session.push('recent', productId);
req.session.merge('preferences', { compact: true });
```

### Typed access and bags

The original typed helpers and named bags remain available. Bags are namespaced views over the same session and may be used without manually concatenating key prefixes.

```js
const enabled = req.session.boolean('notifications', true);
const page = req.session.number('page', 1);
const locale = req.session.string('locale', 'en');
const expires = req.session.date('expires_at');

const checkout = req.session.bag('checkout');
checkout.put('step', 2);
checkout.increment('attempts');
```

### Flash, old input, and errors

```js
req.session.flash('success', 'Saved.');
req.session.flashMany({ status: 'ready', notice: 'Welcome.' });
req.session.now('debug', 'visible during this request');
req.session.keep('success');
req.session.reflash();
req.session.reflashOnly(['success']);

req.session.withInput(req.body);
req.session.old('email');
req.session.withErrors(validationErrors, 'login');
req.session.errors('login');
req.session.clearErrors('login');
```

The response receives non-enumerable, collision-safe helpers when those names are not already defined:

```js
res.with('notice', 'Saved.');
res.withMany({ status: 'ready', banner: 'Welcome.' });
res.withInput(req.body);
res.withErrors(validationErrors, 'login');
res.withSuccess('Profile updated.');
```

Each helper returns the response, preserving fluent redirect or response chains.

### CSRF

```js
const token = req.session.csrfToken('checkout');
const valid = req.session.verifyCsrf(submittedToken, 'checkout');
req.session.rotateCsrf('checkout');
```

The standalone CSRF middleware supports intent-scoped tokens, masked tokens, origin checks, Fetch Metadata checks, trusted origins, configurable headers, and production-safe query-token policy.

### Lifecycle and security

```js
await req.session.commit();
await req.session.regenerate();
await req.session.invalidate({ preserve: ['locale'] });
await req.session.destroy('logout');
await req.session.destroyOtherSessions();
await req.session.revokeUserSessions(user.id);
await req.session.revokeTenantSessions(tenant.id);
req.session.expiresIn('30m');
req.session.expiresAt(new Date(Date.now() + 3_600_000));
req.session.touch();

// Login, MFA completion, privilege elevation, and similar boundaries:
req.session.put('user_id', user.id).commitRequired('login');
```

Security-sensitive stateful commits are persisted before the response `finish` boundary even when ordinary writes use `afterEnd`. A failed required commit does not issue a new session cookie.

### Concurrency and hooks

```js
await req.session.withLock(async (session) => {
  session.increment('checkout.attempts');
});

await req.session.transaction(async (session) => {
  session.put('order.status', 'reserved');
  session.increment('inventory.reservations');
});

req.session.beforeCommit(({ reason, session }) => audit({ reason, data: session.snapshot() }));
req.session.afterCommit(({ result, revision }) => metrics({ result, revision }));
req.session.onConflict(({ error }) => logger.warn(error));
req.session.onCommitError(({ error }) => logger.error(error));
req.session.onDestroy(({ result, meta }) => auditLogout({ result, reason: meta.destroyReason }));
```

## Stores

### Memory

```js
import { MemoryStore } from '@rawnode/session';

const store = new MemoryStore({
  maxItems: 100_000,
  maxBytes: 256 * 1024 * 1024,
  maxRecordBytes: 2 * 1024 * 1024,
  pruneBudgetMs: 4,
  pruneMaxPerTick: 2_000,
});
```

Memory CAS and rotation are atomic within the process. Capacity and pruning are bounded.

### RawNode Cache

```js
import { NativeStore } from '@rawnode/session';

const store = new NativeStore({
  cache: app.cache('sessions'),
  owned: false,
});
```

The adapter advertises only the guarantees exposed by the injected cache implementation.

### RawNode Redis

```js
import { RedisStore } from '@rawnode/session';

const store = new RedisStore(redis, {
  prefix: 'rawnode:sessions:',
  owned: false,
});
```

Redis compare-and-swap and rotation use a single Lua operation for version check, write, and TTL application.

### RawMongo

```js
import { MongoStore } from '@rawnode/session';

const store = new MongoStore(database, {
  collection: 'sessions',
  owned: false,
});
```

Mongo compare-and-swap uses conditional updates rather than read-check-write emulation.

### Encrypted at rest

```js
import { EncryptedStore } from '@rawnode/session';

const encrypted = new EncryptedStore(store, process.env.SESSION_STORE_SECRET, {
  owned: false,
});
```

The decorator mirrors the wrapped store capabilities. It never silently changes an atomic CAS request into an ordinary write.

## Distributed registry and revocation

```js
import {
  RedisSessionRegistry,
  RedisRevocationEpochStore,
  SessionRevocationService,
} from '@rawnode/session';

const registry = new RedisSessionRegistry(redis, {
  prefix: 'rawnode:sessions:registry:',
  owned: false,
});

const revocation = new SessionRevocationService(
  new RedisRevocationEpochStore(redis, {
    prefix: 'rawnode:sessions:epoch:',
    owned: false,
  }),
  { enabled: true, failClosed: true },
);
```

A registry provides device and session inventory. Revocation epochs provide scalable user-wide and tenant-wide invalidation without scanning every session key.

## Distributed invalidation

```js
import {
  SessionInvalidationBus,
  RedisStreamInvalidationTransport,
} from '@rawnode/session';

const durable = new RedisStreamInvalidationTransport(redis, {
  stream: 'rawnode:sessions:invalidate:stream',
  group: 'rawnode-session',
  consumer: process.env.NODE_ID,
});

const bus = new SessionInvalidationBus({
  publisher: redisPublisher,
  subscriber: redisSubscriber,
  channel: 'rawnode:sessions:invalidate',
  secret: process.env.SESSION_SECRET,
  namespace: 'shop:production',
  durable,
});

await bus.start();
```

Pub/Sub is the low-latency path. Redis Streams is the replayable path for reconnection and process restart.

## Framework provider

```js
import SessionServiceProvider from '#providers/SessionServiceProvider.js';

app.register(SessionServiceProvider);
```

The Foundation entrypoint re-exports the exact canonical provider class from the session module, preventing provider drift.

Key bindings include:

```text
session.configuration
session.store.manager
session.store
session.serializer
session.metrics
session.flightRecorder
session.registry
session.revocation
session.invalidation
session.manager
session
session.middleware
session.csrf
session.health
session.diagnostics
```

The provider also tags the session console commands and installs view CSRF helpers when those framework services are available. It resolves RawNode's canonical `cache.store.sessions`, `database`, `redis.publisher`, and `redis.subscriber` bindings and never closes application-owned infrastructure.

Additional operational bindings include:

```text
session.state
session.boot.report
session.health.service
session.health.check
session.readiness
session.liveness
session.stats
session.prometheus
session.capabilities
session.secretDiagnostics
```

Production preflight can require a durable store, distributed registry, distributed revocation, authenticated invalidation, atomic CAS, secure cookies, and v3 token writes before the application begins serving traffic. See `docs/SESSION_SERVICE_PROVIDER_UPGRADE.md` and the reviewed environment files under `docs/examples/`.

## Commands

```bash
rawnode-session doctor --production
rawnode-session keys:check --production
rawnode-session config --profile production
rawnode-session bench --iterations 10000
```

Inside the RawNode Console provider:

```text
session:doctor
session:stats
session:store:probe
session:prune
session:revoke {scope} {id}
session:keys:check
session:benchmark
```

## Observability

```js
const health = await manager.health();
const stats = manager.stats();
const diagnostics = manager.diagnostics();
const prometheus = manager.prometheus();
```

Metrics and diagnostics are bounded and redact session identifiers. The flight recorder stores compact operational events rather than session payloads.

## Testing

```js
import {
  FakeSession,
  FakeSessionClock,
  FaultInjectingStore,
  SessionRecorder,
  SessionRequestHarness,
  runSessionStoreContractSuite,
} from '@rawnode/session/testing';
```

```js
const harness = new SessionRequestHarness({
  profile: 'test',
  secret: Buffer.alloc(32, 1),
  driver: 'memory',
});

await harness.request({}, (session) => {
  session.put('user_id', 'u1');
  session.flash('success', 'Ready.');
});

await harness.close();
```

Run the shipped validation:

```bash
npm test
npm run check
npm run check:types
npm run bench
npm run validate
```

## Migrations

Fresh installations run the base session migration. Existing installations run the three additive enterprise migrations:

```text
20260727000000_upgrade_sessions_enterprise.js
20260727000100_create_session_registry_collection.js
20260727000200_create_session_revocation_epochs_collection.js
```

Each migration accepts an injected RawNode `Schema` service and does not rely on a package alias at module evaluation time.

## Compatibility

See [COMPATIBILITY.md](./COMPATIBILITY.md) and [UPGRADE.md](./UPGRADE.md). The short rule is:

1. deploy the code in `compat` profile;
2. run additive migrations;
3. verify health and the store probe;
4. enable v3 token writes;
5. move to `enterprise` or `production` only after every worker is running the compatibility reader.
