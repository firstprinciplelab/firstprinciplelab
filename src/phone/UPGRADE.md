# Upgrading to 1.1

## 1. Rotate any credentials that appeared in old examples

The earlier source bundle contained credential-shaped demonstration values. They are not included in this release. Rotate any value that was ever active and load replacements from RawNode Config/Dotenv or your secret provider.

## 2. Install the new code without changing call sites

Existing CommonJS code can remain unchanged:

```js
const Phone = require('phone');
const phone = new Phone(existingOptions);
```

Run the compatibility profile first:

```js
const phone = new Phone({
  ...existingOptions,
  profile: 'v1',
});
```

## 3. Run the built-in diagnostics

```bash
rawnode-phone doctor --json
rawnode-phone providers --json
npm test
```

Resolve missing credentials, unsupported capability fallbacks, or unsafe production defaults before enabling strict profiles.

## 4. Move to `strict`

```js
const phone = new Phone({
  ...existingOptions,
  profile: 'strict',
});
```

At this stage:

- Use E.164 recipients such as `+15551234567`.
- Add webhook credentials and exact public webhook URLs.
- Add idempotency keys to important transactional sends.
- Confirm all fallback providers support the requested features.

## 5. Add durable stores

For multi-process or clustered deployments, replace memory stores:

- Redis rate-limit store.
- Redis or RawMongo idempotency store.
- Redis Stream or RawMongo queue.
- RawMongo outbox.
- Persistent receipt, suppression, inbound, and verification repositories.

Apply the migrations in `database/migrations`.

## 6. Move to `production`

```js
const phone = new Phone({
  ...existingOptions,
  profile: 'production',
  queue: { enabled: true, driver: 'redis-stream', client: redis },
  verification: { secret: process.env.PHONE_VERIFICATION_SECRET },
});
```

Future scheduling in production must use a durable queue. Webhook verification and log redaction should remain enabled.

## 7. Adopt the detailed or fluent API gradually

Keep `sendSMS()` where callers depend on provider-specific response shapes. Use `sendDetailed()` or the fluent builder for new code:

```js
const result = await phone
  .to(user.phone)
  .text('Your order shipped.')
  .idempotent(`order:${order.id}:shipped`)
  .tenant(order.tenantId)
  .send();
```

## 8. Update imports when convenient

The correct provider spelling is now available:

```js
import { BandwidthProvider } from 'phone/providers';
```

The historical `BandwithProvider` alias remains supported.
