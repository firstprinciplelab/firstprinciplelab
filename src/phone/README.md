# RawNode Phone

RawNode Phone is a zero-dependency, compatibility-first SMS/MMS delivery engine for RawNode and modern Node.js. It keeps the original `Phone` constructor, `sendSMS()` return value, provider classes, helper methods, callbacks, and CommonJS loading behavior while adding a native ESM enterprise core.

## What changed in 1.1

The module now includes:

- A registry-driven provider layer for Twilio, Vonage, Bandwidth, Plivo, Infobip, Telnyx, MessageBird, Log, Null, and custom providers.
- One bounded keep-alive HTTP transport with deadlines, abort signals, body limits, connection reuse, and structured errors.
- Compatibility profiles: `v1`, `strict`, and `production`.
- Fluent messages, immutable normalization, E.164 validation, GSM-7/UCS-2 detection, and segment limits.
- Retry classification, jittered backoff, circuit breakers, provider bulkheads, rate limiting, memory/Redis/RawMongo idempotency, ordered/weighted/latency/cost/geo/sticky routing, and ambiguous-delivery protection.
- Durable memory, Redis Stream, and RawMongo queues with scheduling, leases, stale-job recovery, retry scheduling, and dead-letter handling.
- Transactional outbox support.
- Verified and deduplicated delivery receipts with monotonic state transitions.
- Verified inbound messages with keyword routing and deduplication.
- Hashed, one-time verification challenges.
- Suppressions, quiet hours, destination policies, and tenant quotas.
- Structured metrics, Prometheus output, audit records, redaction, health checks, CLI commands, fakes, and strict declarations.

No external runtime package is required.

## Installation

```bash
npm install phone
```

## Existing applications remain valid

```js
const Phone = require('phone');

const phone = new Phone({
  defaultProvider: 'twilio',
  fallbackProviders: ['vonage'],
  retryOptions: { attempts: 3, delay: 500 },
  providers: {
    twilio: {
      accountSid: process.env.TWILIO_ACCOUNT_SID,
      authToken: process.env.TWILIO_AUTH_TOKEN,
      fromNumber: process.env.TWILIO_FROM_NUMBER,
    },
    vonage: {
      apiKey: process.env.VONAGE_API_KEY,
      apiSecret: process.env.VONAGE_API_SECRET,
      fromNumber: process.env.VONAGE_FROM_NUMBER,
    },
  },
});

// The original method still returns the provider's raw response.
const raw = await phone.sendSMS({
  to: '+15551234567',
  message: 'Hello from RawNode.',
});
```

The original convenience methods are unchanged:

```js
await phone.sendRegistrationSMS('+15551234567', '482103');
await phone.sendVerificationSMS('+15551234567', '482103');
await phone.sendPasswordResetSMS('+15551234567', 'R8Y4K2');
await phone.sendNotificationSMS('+15551234567', 'Your order shipped.');
await phone.sendInvoiceSMS('+15551234567', 'Invoice RN-1042 is ready.');
```

## Native ESM and fluent delivery

```js
import Phone from 'phone';

const phone = new Phone({
  profile: 'production',
  defaultProvider: 'telnyx',
  fallbackProviders: ['twilio'],
  providers: {
    telnyx: {
      apiKey: process.env.TELNYX_API_KEY,
      fromNumber: process.env.TELNYX_FROM_NUMBER,
      publicKey: process.env.TELNYX_PUBLIC_KEY,
    },
    twilio: {
      accountSid: process.env.TWILIO_ACCOUNT_SID,
      authToken: process.env.TWILIO_AUTH_TOKEN,
      fromNumber: process.env.TWILIO_FROM_NUMBER,
    },
  },
});

const result = await phone
  .to('+15551234567')
  .text('Your deployment completed successfully.')
  .idempotent('deployment:8472:completed')
  .tenant('acme')
  .tags('deployment', 'transactional')
  .send();

console.log(result.provider, result.providerMessageId, result.status);
```

`send()` and `sendDetailed()` return a normalized `MessageResult`. `sendSMS()` deliberately keeps returning the raw provider result.


## Distributed idempotency

```js
import Phone from 'phone';
import { RedisIdempotencyStore } from 'phone/reliability';

const idempotencyStore = new RedisIdempotencyStore(rawNodeRedis, {
  prefix: 'rawnode:phone:idempotency:',
  ttlMs: 24 * 60 * 60 * 1000,
  leaseMs: 120_000,
});

const phone = new Phone({
  profile: 'production',
  idempotency: {
    enabled: true,
    required: true,
    store: idempotencyStore,
    prefix: 'tenant:acme:',
  },
  // providers and durable queue...
});
```

Independent workers reserve the same logical key only once. The winning worker stores the normalized accepted result; followers return that result without sending another carrier request. RawMongo is supported through `RawMongoIdempotencyStore` and the supplied `phone_idempotency` migration.

## Scheduling and queue workers

```js
import Phone, { RedisStreamQueueStore } from 'phone';

const queueStore = new RedisStreamQueueStore(rawNodeRedis, {
  stream: 'rawnode:phone:{delivery}:ready',
  scheduleKey: 'rawnode:phone:{delivery}:scheduled',
  payloadKey: 'rawnode:phone:{delivery}:payloads',
  deadStream: 'rawnode:phone:{delivery}:dead',
  group: 'rawnode-phone',
});

const phone = new Phone({
  profile: 'production',
  queue: {
    enabled: true,
    driver: 'redis-stream',
    store: queueStore,
    concurrency: 16,
    leaseMs: 60_000,
  },
  // providers...
});

await phone
  .to('+15551234567')
  .text('Scheduled message')
  .later('10m')
  .queue();

const worker = phone.createWorker({ concurrency: 16 });
await worker.start();
```

The Redis keys above use the same hash tag so atomic delayed-job promotion also works in Redis Cluster.

## Verification

```js
const challenge = await phone.verification().create({
  to: '+15551234567',
  purpose: 'login',
  idempotencyKey: 'login:session-192',
});

const verified = await phone.verification().verify({
  id: challenge.id,
  code: submittedCode,
});
```

Only an HMAC hash of the code is stored. Challenges expire, enforce attempt limits, and can be consumed once.

## RawNode framework integration

Register `PhoneServiceProvider` in the framework providers list. It binds:

```text
phone
phone.manager
phone.queue
phone.receipts
phone.inbound
phone.outbox
phone.verification
phone.metrics
phone.health
```

Then use either the application helper or facade:

```js
const result = await app.phone().to('+15551234567').text('Hello').send();
```

The provider also tags phone console commands for RawNode Console discovery.

## Operations

```bash
rawnode-phone doctor --json
rawnode-phone providers --json
rawnode-phone send +15551234567 "Operational test" --provider=log
rawnode-phone metrics --prometheus
```

Programmatic observability:

```js
const health = await phone.health({ probe: false });
const metrics = phone.metricsSnapshot();
const prometheus = phone.prometheus();
```

## Testing

```js
import { PhoneFake } from 'phone/testing';

const phone = new PhoneFake();
await phone.to('+15551234567').text('Welcome').send();

phone.assertSent({
  to: '+15551234567',
  message: 'Welcome',
});
```

Run all package gates:

```bash
npm run check
npm test
npm run check:types
npm run ci:zero-deps
npm run bench
```

## Documentation

- [Quick start](docs/quick-start.md)
- [Configuration](docs/configuration.md)
- [Providers](docs/providers.md)
- [Reliability](docs/reliability.md)
- [Queues and outbox](docs/queues-outbox.md)
- [Webhooks and inbound messages](docs/webhooks-inbound.md)
- [Verification](docs/verification.md)
- [Security](docs/security.md)
- [Testing](docs/testing.md)
- [Operations](docs/operations.md)
- [Architecture](docs/architecture.md)
- [Compatibility contract](COMPATIBILITY.md)
- [Upgrade guide](UPGRADE.md)

## Delivery semantics

No telecommunication API can make every network failure exactly-once. RawNode Phone therefore distinguishes permanent, transient, rate-limited, and ambiguous outcomes. By default, strict and production profiles do not retry or fall back after an ambiguous write unless the provider supports idempotency or the caller explicitly opts into at-least-once delivery. This prevents a connection failure after provider acceptance from silently producing duplicate messages.

## License

MIT
