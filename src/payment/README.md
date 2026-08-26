# RawNode Payment

RawNode Payment is a zero-external-dependency payment orchestration module for RawNode and modern Node.js. It preserves the original CommonJS API while adding an ESM enterprise runtime with fluent builders, safe retries, durable idempotency, provider capabilities, verified webhooks, transaction and attempt stores, a tamper-evident ledger, outbox events, Redis Stream jobs, observability, reconciliation, type declarations, CLI tooling, and framework service-provider integration.

## Compatibility first

Existing code continues to work:

```js
const Payment = require('payment');

const payment = new Payment({
  stripe: { apiKey: process.env.STRIPE_API_KEY },
});

const charge = await payment.processPayment('stripe', {
  amount: 4999,
  currency: 'usd',
  source: 'provider_token',
});
```

The following historical methods are preserved:

- `getProvider()` and `getProviderInstance()`
- `processPayment()`
- `createInvoice()`
- `billCustomer()`
- `asyncProcessPayment()`
- `asyncCreateInvoice()`
- `asyncBillCustomer()`
- `getCachedCustomer()`

Historical methods return provider-native responses by default. The modern API returns a normalized `PaymentResult` and exposes the original response as `result.raw`.

## Modern ESM API

```js
import Payment, { Money } from 'payment';

const payment = new Payment({
  profile: 'enterprise',
  default: 'stripe',
  providers: {
    stripe: {
      enabled: true,
      apiKey: process.env.STRIPE_API_KEY,
      webhookSecrets: [process.env.STRIPE_WEBHOOK_SECRET],
    },
  },
  stores: {
    payment: 'rawmongo',
    ledger: 'rawmongo',
    idempotency: 'redis',
    webhooks: 'rawmongo',
    outbox: 'rawmongo',
  },
  queue: {
    driver: 'redis-stream',
    worker: true,
  },
}, {
  database: app.resolve('rawmongo'),
  redis: app.resolve('redis'),
  logger: app.resolve('logger'),
  events: app.resolve('events'),
});

const result = await payment
  .using('stripe')
  .forTenant('tenant_123')
  .asActor('user_456')
  .withIdempotencyKey('order_789')
  .withCustomer('cus_123')
  .withMetadata({ orderId: 'order_789' })
  .charge(Money.usd(4999))
  .paymentMethod('pm_provider_token')
  .capture();

console.log(result.success, result.status, result.providerRequestId);
```

Never send raw card numbers or security codes through this module. Use provider-hosted collection or tokenization and pass only provider tokens/payment-method IDs.

## Safety profiles

| Profile | Purpose |
|---|---|
| `v1` | Preserves historical return values and permissive behavior. |
| `strict` | Adds validation, capability enforcement, bounded resources, typed failures, and payment-safe retries. |
| `enterprise` | Requires write idempotency and durable state, and fails closed on persistence gaps. |
| `production` | Enterprise guarantees plus frozen results and isolated lifecycle-listener failures. |

## Financial safety model

A write operation follows one canonical pipeline:

```text
context → validation → idempotency reservation → bulkhead → circuit breaker
→ safe retry policy → provider adapter → attempt record → transaction record
→ hash-chained ledger → outbox/lifecycle events → audit + metrics
```

Write retries require an idempotency key. Ambiguous network failures are never blindly retried. Reusing an idempotency key with different request data is rejected.

## Webhooks

The service provider mounts the default route at:

```text
POST /webhooks/payment/:provider
```

The controller preserves the raw body, verifies the provider signature and timestamp, reserves the provider event ID in the inbox, acknowledges quickly, and processes the event asynchronously when a queue is configured. Duplicate and stale events do not repeat business effects.

```js
payment.webhooks.on('charge.succeeded', async (event) => {
  // Update application state idempotently.
});
```

## RawNode service provider

```js
import { PaymentServiceProvider } from 'payment/service-provider';

export default [
  PaymentServiceProvider,
];
```

Bindings include:

```text
payment
payment.manager
payment.providers
payment.transport
payment.store
payment.attempts
payment.ledger
payment.idempotency
payment.webhooks
payment.webhook.controller
payment.queue
payment.events
payment.outbox
payment.outbox.dispatcher
payment.metrics
payment.audit
payment.health
payment.reports
payment.reconciliation
payment.exchange
```

## CLI

```bash
payment doctor --strict --json
payment health --json
payment providers --json
payment metrics --prometheus
payment report --provider stripe
payment attempts <operation-id>
payment ledger:verify --tenant tenant_123
payment outbox:flush 100
payment webhooks:failed --provider stripe
payment webhooks:replay stripe evt_123 --sync
payment reconcile stripe --tenant tenant_123
payment bench 10000 --json
```

## Testing

```bash
npm test
npm run check
npm run ci:zero-deps
npm run bench:core
```

The test suite covers the legacy API, CommonJS/ESM exports, fluent operations, idempotency races and conflicts, payment-safe retries, attempt auditing, bounded queues, Redis Stream jobs, webhook signatures and deduplication, ledger integrity, encryption, redaction, validation, service-provider bindings, and type consumers.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Provider contract](docs/PROVIDER-CONTRACT.md)
- [Webhook deployment](docs/WEBHOOKS.md)
- [Operations and incident response](docs/OPERATIONS.md)
- [Compatibility contract](COMPATIBILITY.md)
- [Upgrade guide](UPGRADE.md)
- [Security policy](SECURITY.md)
