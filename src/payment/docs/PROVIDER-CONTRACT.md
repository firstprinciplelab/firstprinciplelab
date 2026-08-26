# Provider Contract

Providers extend `PaymentProvider` or expose compatible `execute`, `normalize`, `health`, and `close` methods.

A provider declares exact capabilities such as:

```text
payments.create
payments.authorize
payments.capture
payments.cancel
payments.retrieve
refunds.create
customers.create
invoices.create
subscriptions.create
subscriptions.cancel
disputes.update
webhooks.verify
```

Unsupported operations fail before a provider side effect. Provider adapters serialize domain requests, call the shared transport, and normalize responses. They must not own global retry, idempotency, ledger, queue, or audit policy.

Provider errors should identify retryability, ambiguity, HTTP/provider status, provider code, decline code, request ID, and sanitized details. Never include credentials or unredacted request bodies.

Health checks must be inexpensive and non-destructive. `close()` releases provider-owned sockets or timers.
