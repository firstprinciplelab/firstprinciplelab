# Compatibility Contract

Version 1.1 is an additive release. Existing applications can upgrade without rewriting their phone calls.

## Preserved entry points

| Existing usage | Status |
|---|---|
| `const Phone = require('phone')` | Preserved |
| `const Phone = require('./src')` in the reconstructed module | Preserved through the CommonJS facade |
| `new Phone(options)` | Preserved |
| `phone.sendSMS(params)` | Preserved; still returns raw provider data |
| `phone.sendRegistrationSMS()` | Preserved |
| `phone.sendVerificationSMS()` | Preserved |
| `phone.sendPasswordResetSMS()` | Preserved |
| `phone.sendNotificationSMS()` | Preserved |
| `phone.sendInvoiceSMS()` | Preserved |
| `registerDeliveryReceiptHandler()` | Preserved |
| `processDeliveryReceipt()` | Preserved |
| `retryOptions.attempts` and `retryOptions.delay` | Preserved |
| `scheduleTime`, `isUnicode`, `mediaUrls`, `provider` | Preserved |
| `alertCallback`, `metricsUpdateCallback` | Preserved |
| `BandwithProvider` | Preserved as an alias |

## Raw and detailed results

`sendSMS()` intentionally keeps the original contract:

```js
const providerResponse = await phone.sendSMS({ to, message });
```

The enhanced API is additive:

```js
const result = await phone.sendDetailed({ to, message });
```

`MessageResult` contains the normalized provider, provider message ID, delivery status, encoding, segments, timing metadata, attempt history, and the original raw response.

## Profiles

### `v1`

The default compatibility profile preserves permissive validation and legacy retry behavior as closely as safely possible.

### `strict`

Enables E.164 validation, capability-aware routing, classified retries, verified webhooks, policies, and log redaction while still allowing in-process scheduling.

### `production`

Adds isolated hooks and requires durable scheduling whenever a future delivery time is used. It is the recommended profile for production applications.

## Deliberate safety corrections

The following fixes change faulty edge behavior, not supported functionality:

- A callback failure after provider acceptance no longer triggers fallback delivery.
- Critical alerts are emitted after the entire delivery policy fails, not after an intermediate provider fails.
- Permanent provider errors are not retried in strict or production mode.
- Ambiguous writes are not blindly retried in strict or production mode.
- Total fallback failure is recorded in metrics and includes structured attempt history.
- Custom providers are validated by their own contracts rather than a built-in schema.

## Package formats

The package exposes both formats:

```js
const Phone = require('phone');
```

```js
import Phone from 'phone';
```

Public subpaths are available for `providers`, `testing`, `config`, `integrations`, `queue`, and `errors`.
