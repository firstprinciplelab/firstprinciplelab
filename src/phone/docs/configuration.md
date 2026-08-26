# Configuration

Configuration is accepted directly by `new Phone(options)` or through `config/phone.js` when `PhoneServiceProvider` is registered.

## Main sections

| Key | Purpose |
|---|---|
| `profile` | `v1`, `strict`, or `production` behavior. |
| `defaultProvider` | First provider selected for ordinary sends. |
| `fallbackProviders` | Ordered fallback list. |
| `providers` | Provider credentials and provider-specific settings. |
| `transport` | Shared HTTP agents, deadlines, body limits, TLS options. |
| `retryOptions` / `retry` | Attempt count, backoff, jitter, and ambiguous-write policy. |
| `routing` | Ordered, weighted, latency, cost, geo, or sticky routing. |
| `circuitBreaker` | Provider failure threshold and open interval. |
| `bulkhead` | Per-provider concurrency and queue bounds. |
| `rateLimit` | Admission rate, waiting limit, and memory/Redis store. |
| `idempotency` | Key requirement, TTL, capacity, and persistent store. |
| `queue` | Memory, Redis Stream, or RawMongo delivery queue. |
| `outbox` | Transactional outbox store and lease settings. |
| `policies` | Suppression, quiet hours, destination rules, tenant quotas. |
| `receipts` | Verification policy and status-store limits. |
| `inbound` | Verification, deduplication, and keyword routing. |
| `verification` | HMAC secret, code size, TTL, attempts, cooldown. |
| `metrics`, `audit`, `logging` | Observability and redaction. |
| `limits` / `security` | Recipients, bytes, segments, media, and URL policy. |

## Environment variables

The shipped `config/phone.mjs` reads environment variables only when a provider is configured. This avoids constructing half-configured providers during local development.

Important values include:

```text
PHONE_PROFILE
PHONE_PROVIDER
PHONE_FALLBACK_PROVIDERS
PHONE_RETRY_ATTEMPTS
PHONE_TIMEOUT_MS
PHONE_RATE_DRIVER
PHONE_QUEUE_ENABLED
PHONE_QUEUE_DRIVER
PHONE_IDEMPOTENCY_REQUIRED
PHONE_IDEMPOTENCY_DRIVER
PHONE_IDEMPOTENCY_PREFIX
PHONE_IDEMPOTENCY_STORE_PREFIX
PHONE_IDEMPOTENCY_TTL_MS
PHONE_IDEMPOTENCY_LEASE_MS
PHONE_IDEMPOTENCY_POLL_MS
PHONE_IDEMPOTENCY_MAX_WAIT_MS
PHONE_IDEMPOTENCY_MAX_VALUE_BYTES
PHONE_REQUIRE_WEBHOOK_VERIFICATION
PHONE_VERIFICATION_SECRET
PHONE_METRICS_PREFIX
```

Provider-specific names follow the provider prefix, for example `TWILIO_ACCOUNT_SID`, `TELNYX_API_KEY`, and `INFOBIP_BASE_URL`.

## Production baseline

```js
export default {
  profile: 'production',
  defaultProvider: 'telnyx',
  fallbackProviders: ['twilio'],
  transport: {
    timeoutMs: 15_000,
    maxSockets: 200,
    maxFreeSockets: 40,
    maxResponseBytes: 1_048_576,
    keepAlive: true,
  },
  retryOptions: {
    attempts: 3,
    delay: 500,
    maxDelayMs: 30_000,
  },
  idempotency: {
    enabled: true,
    required: true,
    driver: 'redis',
    client: rawNodeRedis,
    prefix: 'tenant:acme:',
    storePrefix: 'rawnode:phone:idempotency:',
    ttlMs: 86_400_000,
    leaseMs: 120_000,
    pollMs: 50,
    maxWaitMs: 300_000,
  },
  queue: {
    enabled: true,
    driver: 'redis-stream',
    concurrency: 16,
    leaseMs: 60_000,
  },
  policies: {
    enabled: true,
    suppression: { enabled: true },
    tenantQuota: { enabled: true },
  },
};
```


## Distributed idempotency stores

`prefix` scopes the logical idempotency key, while `storePrefix` controls the Redis key namespace. Keeping them separate allows tenant or application scoping without changing operational Redis key layout.

```js
import { RedisIdempotencyStore, RawMongoIdempotencyStore } from 'phone/reliability';

const redisStore = new RedisIdempotencyStore(rawNodeRedis, {
  prefix: 'rawnode:phone:idempotency:',
  ttlMs: 24 * 60 * 60 * 1000,
  leaseMs: 120_000,
});

const mongoStore = new RawMongoIdempotencyStore(
  database.collection('phone_idempotency'),
  { ttlMs: 24 * 60 * 60 * 1000, leaseMs: 120_000 },
);
```

A store can be injected as `idempotency.store`, or selected through `idempotency.driver` with `client` for Redis or `collection` for RawMongo. `PhoneServiceProvider` automatically supplies the framework `redis` binding when `driver: 'redis'` is configured.

## Configuration validation

Built-in providers own their required fields. Custom providers can implement `validateConfig(config)` and are not forced through a built-in schema.
