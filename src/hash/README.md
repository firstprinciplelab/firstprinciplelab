# RawNode Hash

RawNode Hash is the zero-dependency cryptography and password-hashing runtime for RawNode. It keeps every historical RawNode hash surface working while providing one policy-driven enterprise engine for password records, content digests, HMAC, pepper rotation, bounded KDF execution, observability, framework integration, and operational tooling.

## Design guarantees

- **Compatibility first:** focused PHC records, functional-core records, app-v1 PHC records, legacy colon-delimited PBKDF2, legacy colon-delimited scrypt, and AuthCrypto scrypt records remain verifiable.
- **One state owner:** policy, pepper keys, scheduler, workers, hooks, plugins, metrics, and lifecycle belong to one canonical `HashManager`.
- **Zero dependencies:** only Node.js primitives are used.
- **Non-blocking main thread:** native asynchronous crypto is the default; bounded reusable workers are available for CPU isolation.
- **Resource bounded:** stored costs are validated before execution; queues, queued bytes, tenant concurrency, deadlines, streams, parser input, and metric series are capped.
- **Secret safe:** caller-owned buffers are never wiped; internal copies are zeroed where practical; audit and diagnostics recursively redact sensitive material.
- **Operationally complete:** doctor, self-test, capabilities, policy, inspect, calibrate, benchmark, and migration-plan commands are included.

## Historical API remains valid

```js
import hash from 'rawnode-hash';

const focused = hash();
const record = await focused.passwordHash('correct horse battery staple');
const result = await focused.passwordVerify('correct horse battery staple', record);

hash.setPepper(process.env.HASH_PEPPER);
const digest = hash.sum({ b: 2, a: 1 });
const signature = hash.hmac.sign('key', 'payload');
```

The callable facade, focused `Hash` class, functional `core` API, and legacy `LegacyHash` class are permanent compatibility adapters.

## Enterprise API

```js
import { HashManager } from 'rawnode-hash';

const hash = new HashManager({
  profile: 'balanced',
  keys: [
    { id: '2026-07', secret: process.env.HASH_KEY_2026_07, primary: true },
    { id: '2026-06', secret: process.env.HASH_KEY_2026_06 },
  ],
  execution: {
    mode: 'worker',
    scheduler: {
      concurrency: 8,
      maxQueue: 2048,
      maxQueuedBytes: 64 * 1024 * 1024,
      maxActivePerTenant: 2,
      queueTimeoutMs: 30_000,
      operationTimeoutMs: 120_000,
    },
    worker: { size: 4, maxPending: 2048 },
  },
});

try {
  const record = await hash.make('correct horse battery staple', {
    tenantId: 'acme',
    requestId: 'req-123',
  });

  const verification = await hash.verify('correct horse battery staple', record);
  if (verification.ok && verification.needsRehash) {
    const upgraded = await hash.verifyAndUpgrade('correct horse battery staple', record);
    console.log(upgraded.upgradedHash);
  }
} finally {
  await hash.dispose({ drain: true, timeoutMs: 30_000 });
}
```

## Fluent API

Builders and scopes are immutable. They never mutate singleton policy.

```js
const tenant = hash
  .forTenant('acme')
  .profile('balanced')
  .priority('high')
  .deadline(15_000);

const record = await tenant.make('password');
const ok = await tenant.check('password', record);

const digest = hash
  .digest({ b: 2, a: 1 })
  .using('sha256')
  .canonical('canonical-v2')
  .as('hex')
  .run();

const mac = hash
  .mac(process.env.WEBHOOK_KEY, { event: 'invoice.paid', id: 42 })
  .using('sha256')
  .context('webhook:billing:v1')
  .as('base64url')
  .sign();
```

## Password profiles

| Profile | Purpose | Default algorithm | Compatibility behavior |
|---|---|---:|---|
| `focused-v1` | Existing focused `Hash` users | scrypt | Preserves focused NFKC and pepper preprocessing |
| `core-v1` | Existing functional-core users | scrypt | Preserves prefix-null pepper composition |
| `app-v1` | Existing app `Hash` users | scrypt | Preserves append-pepper behavior |
| `balanced` | New production applications | scrypt | Versioned metadata and HMAC-SHA-512 pepper preprocessing |
| `hardened` | Higher-value accounts | scrypt | Higher work factor |
| `fips` | FIPS-oriented deployments | PBKDF2-SHA-256 | Can require Node FIPS mode |
| `argon2id` | Native Argon2id-capable Node runtimes | Argon2id | Capability detected; never silently falls back |
| `testing` | Fast deterministic tests | scrypt | Rejected when `production: true` |

The module never changes an existing application's default algorithm merely because the Node runtime changes.

## Pepper rotation

```js
hash.rotatePepper(
  { id: '2026-08', secret: process.env.HASH_KEY_2026_08 },
  { keep: 3 },
);

const result = await hash.verify(password, oldRecord);
// result.ok === true
// result.needsRehash === true
// result.reasons includes "pepper_rotation"
```

For KMS, HSM, Vault, or tenant-specific secret providers, supply an asynchronous resolver:

```js
const hash = new HashManager({
  profile: 'balanced',
  pepperResolver: {
    async resolve({ tenantId, keyId, purpose }) {
      return secretProvider.resolve({ tenantId, keyId, purpose });
    },
  },
});
```

Resolver results may return one key for creation or a bounded list of candidate keys for verification.

## Universal verification and migration

```js
const result = await hash.verify(password, storedHash, { universal: true });
```

Universal verification recognizes every released RawNode password format. Upgrade only after a valid password:

```js
const result = await hash.verifyAndUpgrade(password, storedHash, {
  universal: true,
  profile: 'balanced',
});

if (result.ok && result.upgradedHash) {
  await users.updatePasswordHash(user.id, result.upgradedHash);
}
```

## Content digests and streams

```js
const checksum = hash.sum(buffer, { algorithm: 'sha512', encoding: 'hex' });
const fileChecksum = await hash.sumFile('/data/archive.bin', {
  algorithm: 'sha256',
  maxBytes: 10 * 1024 * 1024 * 1024,
  timeoutMs: 120_000,
  signal,
});
```

Stream operations use async-iterator and Node stream backpressure while enforcing byte, deadline, and abort limits.

## HMAC and signed envelopes

```js
const signature = hash.hmacSign(key, payload, {
  algorithm: 'sha256',
  encoding: 'base64url',
  canonical: 'canonical-v2',
  context: 'cache-entry:v1',
});

const valid = hash.hmacVerify(key, payload, signature, {
  algorithm: 'sha256',
  encoding: 'base64url',
  canonical: 'canonical-v2',
  context: 'cache-entry:v1',
});

const envelope = hash.signEnvelope(payload, key, {
  keyId: 'webhook-2026-07',
  context: 'webhook:v1',
  expiresAt: Math.floor(Date.now() / 1000) + 300,
});
```

## Hooks and plugins

```js
const off = hash.onHook('afterVerify', async (result, context) => {
  metrics.observe('login_hash_ms', result.durationMs, { tenant: context.tenantId });
}, { priority: 20, timeoutMs: 1000 });

hash.use({
  name: 'company-hash-observer',
  version: '1.0.0',
  register(runtime) {
    return runtime.onHook('onRehash', ({ reasons }) => audit.info({ reasons }));
  },
});
```

Hooks receive safe operation metadata, not raw passwords or key material.

## Observability

```js
const health = hash.health();
const doctor = await hash.doctor();
const metrics = hash.enterpriseStats();
const prometheusText = hash.prometheus();
```

Metric labels are allowlisted and cardinality bounded. Health and doctor output include policy, capabilities, FIPS state, key IDs, scheduler saturation, worker state, and known-answer self-tests—never secret bytes.

## RawNode service provider

```js
import { HashServiceProvider } from 'rawnode-hash/integrations';
```

The provider binds:

- `hash.manager` and `hash`
- `hash.password`, `hash.digest`, `hash.hmac`
- `hash.metrics`, `hash.health`, `hash.keyring`
- `auth.hasher`
- all `hash:*` console commands tagged as `console.command`

It accepts both `config/hash.js` and legacy `hashing` configuration keys. With no hash configuration, it selects `focused-v1` to preserve existing applications; configured new applications select `balanced` by default.

## Auth integration

```js
const hasher = app.resolve('auth.hasher');
const record = await hasher.make(password);
const valid = await hasher.check(password, record);
const result = await hasher.verifyAndUpgrade(password, record);
```

The adapter exposes the narrow `make`, `hash`, `check`, `verify`, `verifyDetailed`, `needsRehash`, and `verifyAndUpgrade` contract.

## CLI

```text
rawnode-hash hash:doctor --json
rawnode-hash hash:self-test --json
rawnode-hash hash:capabilities --json
rawnode-hash hash:policy --profile balanced --json
rawnode-hash hash:inspect '<record>' --json
rawnode-hash hash:calibrate --algorithm scrypt --target 250 --json
rawnode-hash hash:bench --iterations 10000 --json
rawnode-hash hash:migrate-plan --file password-records.json --json
```

Migration-plan input can be a JSON array, an array of `{ "hash": "..." }` objects, or one record per line. Output contains only format metadata and aggregate counts.

## Validation

```bash
npm run check
npm test
npm run ci:zero-deps
npm run doctor
npm run bench:core
```

See [COMPATIBILITY.md](./COMPATIBILITY.md), [UPGRADE.md](./UPGRADE.md), [SECURITY.md](./SECURITY.md), and [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md).
