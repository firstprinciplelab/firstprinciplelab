# Providers

## Built-in providers

| Provider | SMS | MMS | Unicode | Receipts | Inbound | Provider idempotency |
|---|---:|---:|---:|---:|---:|---:|
| Twilio | Yes | Yes | Yes | Yes | Yes | No explicit header in this adapter |
| Vonage | Yes | No | Yes | Yes | Yes | No |
| Bandwidth | Yes | Yes | Yes | Yes | Yes | No |
| Plivo | Yes | Yes | Yes | Yes | Yes | No |
| Infobip | Yes | No | Yes | Yes | Yes | No |
| Telnyx | Yes | Yes | Yes | Yes | Yes | Yes |
| MessageBird | Yes | No | Yes | Yes | Yes | No |
| Log | Yes | Yes | Yes | Yes | Yes | Yes |
| Null | Yes | Yes | Yes | Yes | Yes | Yes |

Capability-aware routing rejects a fallback that cannot preserve the message requirements. An MMS is not silently degraded into plain text.

## Registry

```js
import { ProviderRegistry, FakeProvider } from 'phone';

const registry = new ProviderRegistry();
registry.register(new FakeProvider({ name: 'internal-gateway' }));
```

The registry accepts classes, factories, and instances. Provider names are normalized and aliases can be registered.

## Custom provider contract

```js
export class InternalProvider {
  name = 'internal';

  capabilities() {
    return new Set(['sms', 'unicode', 'idempotency']);
  }

  validateConfig(config) {
    if (!config.endpoint) throw new Error('endpoint is required');
  }

  async send(message, context) {
    return {
      provider: this.name,
      providerMessageId: 'internal-123',
      status: 'accepted',
      raw: { accepted: true },
    };
  }

  async verifyWebhook(request) {
    return true;
  }

  async parseWebhook(request) {
    return request.body;
  }
}
```

Legacy providers exposing only `sendSMS(to, message, options)` are wrapped automatically.

## Provider-specific options

```js
await phone
  .to(to)
  .text('Hello')
  .options('twilio', { applicationSid: process.env.TWILIO_APPLICATION_SID })
  .send();
```

Provider-specific options are isolated under their provider key and do not leak into another fallback provider.
