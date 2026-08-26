# RawNode Redis

RawNode Redis is a zero-external-dependency Redis client and distributed-systems toolkit built directly on Node.js primitives. It preserves the module's existing high-throughput RESP encoder/parser, publishing, scripting, Streams, Cluster, Sentinel, and worker-pool capabilities while adding the lifecycle, security, topology, observability, and developer-experience controls expected in production systems.

## Design goals

- **Correct under failure:** offline admission and wire-reply ordering are separate; timeouts leave bounded tombstones; ambiguous writes are classified instead of retried blindly.
- **Non-blocking:** network I/O uses `node:net`/`node:tls`, JSON offload uses worker threads, and runtime hot paths contain no synchronous filesystem operations.
- **Topology-neutral:** standalone, Cluster, and Sentinel clients expose the same high-level command, transaction, scripting, Streams, namespace, codec, metrics, and diagnostic APIs.
- **Secure by construction:** ACL authentication, TLS, protocol negotiation, database selection, client identity, dangerous-command policy, and centralized redaction are first-class.
- **Fast by construction:** scatter/gather RESP encoding, bounded chunk-aware parsing, O(1) queues, atomic pipeline writes, and the dedicated reply-disabled publisher remain intact.
- **Zero dependencies:** runtime, diagnostics, testing utilities, and benchmarks use Node.js built-ins only.

## Requirements

- Node.js 20 or newer
- Redis 6+ for the broadest baseline support
- Redis 7+ for Redis Functions, sharded Pub/Sub, and the newest Cluster capabilities

The core RESP2 client works with older Redis versions where the individual commands used by the application are supported.

## Install and import

```js
import createClient from 'rawnode-redis';

const redis = createClient({
  profile: 'enterprise',
  url: process.env.REDIS_URL,
  autoConnect: false,
});

await redis.connectAsync();
await redis.set('health', 'ok', { px: 30_000, nx: true });
console.log(String(await redis.get('health')));
await redis.close();
```

RawNode Redis intentionally has no `dependencies`, `optionalDependencies`, or `peerDependencies`.

## Compatibility and enterprise profiles

The default **compat** profile preserves established behavior:

```js
const redis = createClient({ profile: 'compat' });
```

The **enterprise** profile enables stricter command policy, connection-affine roles, bounded timeout safety, richer observability, and graceful shutdown defaults:

```js
const redis = createClient({
  profile: 'enterprise',
  host: '127.0.0.1',
  port: 6379,
});
```

Existing APIs remain available. Enterprise behavior is additive or profile-gated so applications can migrate deliberately.

## URLs, ACLs, TLS, RESP3, and client bootstrap

```js
const redis = createClient({
  url: 'rediss://service-user:secret@redis.internal:6380/2',
  protocol: 3,
  name: 'billing-api',
  security: {
    requireTlsForPassword: true,
  },
  tls: {
    rejectUnauthorized: true,
    servername: 'redis.internal',
    ca: process.env.REDIS_CA,
  },
});
```

The connection reaches `ready` only after its bootstrap sequence succeeds:

```text
TCP/TLS connect
  → HELLO 3 + AUTH + SETNAME, or AUTH + SETNAME in RESP2
  → SELECT
  → CLIENT SETINFO
  → READONLY where required
  → CLIENT TRACKING where enabled
  → ready
```

IPv4, bracketed IPv6, Redis URLs, `rediss://`, and Unix-domain socket paths are supported for standalone clients.

## Fluent commands and pipelines

Generated command methods are installed once on the prototype, avoiding a per-call proxy:

```js
await redis.hset('user:42', {
  name: 'Ada',
  role: 'architect',
});

await redis.set('lease', 'owner', {
  px: 10_000,
  nx: true,
});

const results = await redis
  .pipeline()
  .set('a', '1')
  .get('a')
  .incr('counter')
  .exec();
```

Pipelines are admitted atomically. Either every command receives a wire-reply ticket, or the complete batch is rejected before it can disturb reply ordering.

## Connection-affine transactions

`WATCH`, `MULTI`, queued commands, and `EXEC` execute on one leased physical connection:

```js
const result = await redis.withTransaction(
  { watch: ['account:{42}'], retries: 3 },
  async ({ tx }) => {
    tx.set('account:{42}', 'ready');
    tx.get('account:{42}');
  },
);
```

Manual form:

```js
const tx = redis.multi();
await tx.watchNow('order:{7}');
tx.set('order:{7}', 'paid').get('order:{7}');
const replies = await tx.exec();
```

Blocking commands are routed through a dedicated blocking lane under the enterprise profile, protecting ordinary request traffic from connection-scoped blocking behavior.

## Namespaces and codecs

```js
import { codecs } from 'rawnode-redis';

const tenant = redis.namespace('tenant:42', {
  hashTag: 'tenant:42',
  tenant: '42',
  maxKeyBytes: 512,
});

const documents = tenant.withCodec(codecs.json());

await documents.set('profile', {
  id: 42n,
  createdAt: new Date(),
  avatar: Buffer.from('binary'),
  roles: new Set(['admin']),
});

const profile = await documents.get('profile');
```

Built-in codecs include strings, Buffers, numbers, and tagged JSON. Tagged JSON preserves BigInt, Buffer, Date, Map, and Set values.

## Client-side tracking cache

RESP3 invalidation pushes are demultiplexed from ordinary replies and can drive a bounded local cache:

```js
const redis = createClient({
  profile: 'enterprise',
  protocol: 3,
  tracking: {
    enabled: true,
    mode: 'optin',
    cache: {
      maxEntries: 10_000,
      maxBytes: 64 * 1024 * 1024,
      ttlMs: 30_000,
    },
  },
});

const cache = redis.trackingCache();
const value = await cache.getRedis('catalog:42');
```

Concurrent misses for the same key are coalesced into one loader operation.

## Pub/Sub and sharded Pub/Sub

Subscriptions are reference-counted per caller. Unsubscribing one handle does not remove other handlers on the same channel.

```js
const subscription = redis.subscribeJSON('orders', async (order) => {
  await processOrder(order);
});

await subscription.ready();
subscription.pause();
subscription.resume();
await subscription.unsubscribe();
```

Sharded Pub/Sub is available through `ssubscribe`, `sunsubscribe`, and `spublish` on supported Redis versions.

Handler concurrency, backlog size, timeout, overflow strategy, JSON worker parsing, and per-channel ordering are bounded and configurable.

## Dedicated high-throughput publisher

```js
const redis = createClient({
  publisher: {
    enabled: true,
    useForPublish: true,
    replyOff: true,
    writeOnly: true,
    name: 'event-publisher',
  },
});

redis.publishFast('events', Buffer.from('payload'));
```

The publisher completes TLS/authentication/database/client-name bootstrap before issuing `CLIENT REPLY OFF`. Use ordinary `publish()` when the Redis subscriber-count reply is required.

## Cluster

```js
import { createCluster } from 'rawnode-redis/cluster';

const redis = createCluster([
  'redis-1.internal:6379',
  'redis-2.internal:6379',
], {
  profile: 'enterprise',
  readPolicy: 'prefer-replica',
  requireFullCoverage: true,
  mapEndpoint(endpoint) {
    return mapAnnouncedAddress(endpoint);
  },
});

await redis.connect();
```

Cluster support includes:

- `CLUSTER SHARDS` with `CLUSTER SLOTS` fallback
- immutable topology generations and atomic swaps
- all 16,384 slots with CRC16/XMODEM hash tags
- bounded `MOVED`, `ASK`, `TRYAGAIN`, `CLUSTERDOWN`, `LOADING`, and `READONLY` handling
- connection-affine `ASKING + command`
- master/replica read policies
- node-grouped pipelines that preserve input order
- explicit cross-slot helpers such as `mgetAcrossSlots()` and `delAcrossSlots()`
- topology-aware scripting and Redis Function deployment state

Unknown commands can be rejected in strict Cluster mode unless the caller supplies `routeBy`.

## Sentinel

```js
import { createSentinel } from 'rawnode-redis/sentinel';

const redis = createSentinel(
  ['sentinel-1.internal:26379', 'sentinel-2.internal:26379'],
  'primary',
  {
    profile: 'enterprise',
    sentinel: {
      username: 'sentinel-user',
      password: process.env.SENTINEL_PASSWORD,
      subscribeSwitchMaster: true,
      pollIntervalMs: 15_000,
    },
  },
);

await redis.connectAsync();
```

Candidates are quorum-resolved and verified with `ROLE`. A master-generation change invalidates transaction/blocking pools, publisher/subscriber endpoints, script/function deployment state, and in-flight work that cannot be proven safe across generations.

## Scripts and Redis Functions

```js
redis.scripts.define('increment_if_exists', `
  if redis.call('EXISTS', KEYS[1]) == 1 then
    return redis.call('INCR', KEYS[1])
  end
  return 0
`, { keys: 1 });

const value = await redis.scripts.call('increment_if_exists', ['counter']);
```

Script SHA state is recovered automatically after `NOSCRIPT` and invalidated on reconnect/topology generation changes.

```js
redis.functions.register('rawnode_core_v1', functionLibrarySource, {
  version: '1.0.0',
  functions: ['rate_limit'],
});

await redis.functions.deploy({ concurrency: 4 });
const result = await redis.functions.call('rate_limit', ['bucket'], ['10']);
```

Function manifests include deterministic checksums, versions, source size, metadata, and loaded scopes.

## Streams, delayed work, and dead letters

The existing Streams manager remains available, with an enterprise layer for durable operational patterns:

```js
const queue = redis.enterpriseStreams.delayed('jobs');
await queue.schedule({ type: 'invoice', id: 42 }, Date.now() + 5_000);
await queue.promote();

const deadLetters = redis.enterpriseStreams.deadLetters('jobs');
await deadLetters.replay({ limit: 100, resetAttempts: true });
```

Consumer processing supports controlled concurrency, maximum in-flight work, pending reclamation, retry backoff, dead-letter streams, pause/resume/drain/stop lifecycle, and detailed health metrics.

## Distributed primitives

```js
await using lease = await redis.lock('invoice:42').acquire({
  ttlMs: 10_000,
  waitMs: 3_000,
  autoRenew: true,
});

console.log(lease.fence);
```

The fencing token protects downstream systems from stale lock holders. Rate limiting and idempotent execution helpers are also exposed through `redis.primitives`.

## Observability and health

```js
await redis.runWithContext(
  { requestId: 'req-42', tenantId: 'tenant-7' },
  () => redis.get('profile:42'),
);

console.log(redis.health());
console.log(redis.pressure());
console.log(redis.diagnostics().recent(20));
console.log(redis.prometheus());
```

Metrics use bounded series cardinality. Full key names and values are not used as labels. The health result preserves the legacy top-level status fields and adds structured liveness, readiness, dependency, and pressure probes under `health().probes`.

## Doctor

```bash
rawnode-redis doctor --url "$REDIS_URL"
rawnode-redis doctor --url "$REDIS_URL" --json
rawnode-redis doctor --url "$REDIS_URL" --write-probe
```

The doctor checks configuration, redaction, DNS, secure transport policy, connection/bootstrap, `PING`, server information, role, topology, runtime pressure, ACL needs, and an optional ephemeral `SET/GET/DEL` probe.

## Testing utilities

```js
import { FakeRedisServer, FaultInjector } from 'rawnode-redis/testing';

const server = new FakeRedisServer();
await server.listen();
const faults = new FaultInjector(server).delay('GET', 100);
```

The fake server is intended for deterministic client contract and fault-injection tests, not as a Redis implementation.

## Validation commands

```bash
npm run check
npm test
npm run check:types
npm run bench -- --quick
npm run doctor -- --url redis://127.0.0.1:6379
```

See [ARCHITECTURE.md](./ARCHITECTURE.md), [SECURITY.md](./SECURITY.md), [MIGRATION.md](./MIGRATION.md), [COMPATIBILITY.md](./COMPATIBILITY.md), and [VALIDATION.md](./VALIDATION.md).
