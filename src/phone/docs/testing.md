# Testing

## Phone fake

```js
import { PhoneFake } from 'phone/testing';

const phone = new PhoneFake();

await phone
  .to('+15551234567')
  .text('Welcome')
  .tenant('tenant-a')
  .send();

phone.assertSent({
  to: '+15551234567',
  message: 'Welcome',
  tenantId: 'tenant-a',
});
```

## Provider fault injection

`FakeProvider` can simulate:

- Successful acceptance.
- Permanent errors.
- Transient errors.
- Rate limits.
- Timeouts.
- Ambiguous writes.
- Per-attempt response sequences.
- Delivery receipts and inbound payloads.

## Test layers

```text
tests/contract      Existing public behavior and package exports
tests/unit          Messages, policies, retries, receipts, verification
tests/integration   HTTP transport, provider requests, queues, service provider
tests/e2e           Full delivery and ESM flows
tests/smoke         CLI boot and output
tests/types         Declaration consumer checks
```

## Package gates

```bash
npm run check
npm test
npm run check:types
npm run ci:zero-deps
npm run prepack
```

The test suite uses only Node.js built-ins and local/memory doubles. Provider HTTP behavior is exercised against a local HTTP server; no live provider credentials are required.
