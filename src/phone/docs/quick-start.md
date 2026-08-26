# Quick Start

## Development-safe local configuration

The Log provider is enabled by default and performs no external request:

```js
import Phone from 'phone';

const phone = new Phone({
  profile: 'strict',
  defaultProvider: 'log',
  providers: { log: {} },
});

const result = await phone.to('+15551234567').text('Hello').send();
console.log(result.status); // accepted
```

## Real provider

```js
const phone = new Phone({
  profile: 'production',
  defaultProvider: 'twilio',
  providers: {
    twilio: {
      accountSid: process.env.TWILIO_ACCOUNT_SID,
      authToken: process.env.TWILIO_AUTH_TOKEN,
      fromNumber: process.env.TWILIO_FROM_NUMBER,
      statusCallback: process.env.TWILIO_STATUS_CALLBACK,
    },
  },
});
```

## Raw versus normalized results

```js
const raw = await phone.sendSMS({ to, message: 'Legacy-compatible' });
const detailed = await phone.sendDetailed({ to, message: 'Normalized result' });
```

Use raw results only where a caller depends on provider-specific fields. Prefer detailed results for application code.

## Fluent messages

```js
const result = await phone
  .to('+15551234567')
  .from('+15557654321')
  .text('Your report is ready.')
  .via('twilio')
  .fallback('telnyx')
  .idempotent('report:884:ready')
  .reference('report-884')
  .tenant('tenant-42')
  .user('user-91')
  .priority(10)
  .tags('report', 'transactional')
  .metadata({ reportId: 884 })
  .send();
```

## Always close long-lived resources during shutdown

```js
await phone.close();
```
