# Upgrade Guide: 1.x to 2.x

## 1. Rotate any committed provider credentials

The historical demonstration source contained a provider secret-looking value. Treat it as exposed: revoke or rotate it and purge it from version-control history. Version 2 examples use environment variables only.

## 2. Upgrade without changing application code

Install version 2 and keep the existing CommonJS API. The default compatibility path remains `v1`.

## 3. Enable strict behavior in a non-production environment

```js
const manager = await payment.enterprise({
  profile: 'strict',
  default: 'stripe',
  providers: { stripe: { enabled: true, apiKey: process.env.STRIPE_API_KEY } },
});
```

Add idempotency keys to every charge, authorization, capture, cancellation, refund, invoice creation, customer creation, and subscription write.

## 4. Move business code to normalized results

```js
const result = await manager.execute('payments.create', 'stripe', payload, {
  idempotencyKey: order.id,
});
```

Provider-specific fields remain available in `result.raw`.

## 5. Configure durable stores

Use RawMongo for transaction, attempt, ledger, webhook-inbox, and outbox records. Use RawNode Redis for idempotency and Redis Stream jobs. Run the supplied migration.

## 6. Mount verified webhook routes

Register `PaymentServiceProvider` or call `payment.webhookController.register(router)`. The webhook route must receive the raw request body before JSON parsing.

## 7. Enable the enterprise profile

Run `payment doctor --strict --json`, verify all durable-store warnings are resolved, exercise reconciliation, and then switch to `enterprise` or `production`.
