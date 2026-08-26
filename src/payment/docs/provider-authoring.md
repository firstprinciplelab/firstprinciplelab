# Provider Authoring

A provider extends `PaymentProvider` or implements the same contract.

```js
import { PaymentProvider } from 'payment';

export class AcmeProvider extends PaymentProvider {
  static providerName = 'acme';
  static providerVersion = '1';
  static capabilities = ['payments.create', 'payments.retrieve', 'webhooks.verify'];

  constructor(config, options = {}) {
    super({ name: 'acme', capabilities: AcmeProvider.capabilities });
    this.config = config;
    this.transport = options.transport;
  }

  async processPayment(data, execution) {
    const response = await this.transport.request({
      provider: this.name,
      operation: 'payments.create',
      hostname: 'api.acme.example',
      path: '/v1/payments',
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.config.apiKey}`,
        'content-type': 'application/json',
        ...(execution.idempotencyKey ? { 'idempotency-key': execution.idempotencyKey } : {}),
      },
      body: JSON.stringify(data),
      signal: execution.signal,
      timeoutMs: execution.timeoutMs,
    });
    return { raw: response.json, response };
  }

  normalize(raw, operation, response) {
    return {
      id: raw.id,
      status: raw.status,
      amount: raw.amount,
      currency: raw.currency,
      providerRequestId: response?.providerRequestId,
    };
  }
}
```

## Rules

1. Declare only capabilities that are fully implemented.
2. Never open sockets directly when the shared transport can perform the request.
3. Serialize provider-specific field names inside the provider.
4. Pass idempotency keys to the provider for write operations.
5. Preserve provider request IDs.
6. Classify rate limits, timeouts, declines, and server errors with typed errors.
7. Do not log authorization headers or raw sensitive payloads.
8. Verify webhooks over raw bytes with constant-time comparison.
9. Implement `health()` without creating a financial effect.
10. Add provider contract tests using the same operation suite as built-in providers.
