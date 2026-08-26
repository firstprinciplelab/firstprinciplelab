# RawNode Mail Enterprise Upgrade

This branch turns `rawnode-mail` into a safer production subsystem while preserving the existing CommonJS facade and adding ESM-compatible entrypoints.

## What changed

### Enterprise core

New modules live under `src/submodules/enterprise`:

- `redaction.js` — central secret redaction and safe object cloning.
- `config_validator.js` — `mail:doctor` safety checks for hardcoded secrets, missing webhook keys, unsafe production queue config, and inline DKIM material.
- `suppression_store.js` — memory, async FS JSONL, Redis-like, and rawmongo-like suppression stores.
- `deliverability_manager.js` — message classification, suppression checks, RFC 8058 one-click unsubscribe headers, Feedback-ID headers, and optional DNS SPF/DMARC checks.
- `webhook_pipeline.js` — provider signature verification, replay dedupe, event normalization, durable event persistence, status updates, and automatic bounce/complaint/unsubscribe suppression.
- `tenant_context.js` — tenant-aware fluent mail context.
- `ops.js` — health, metrics, doctor, queue, and suppression route registration.
- `mail_service_provider.js` — RawNode DI integration for `mailer`, `mail`, `mail.suppression`, `mail.deliverability`, `mail.webhooks`, and `mail.ops`.

### Production hardening

- Removed hardcoded secrets from mail config examples and final config.
- Replaced synchronous production filesystem paths in event logs, durable outbox, queue journal, DKIM stream spooling, audit logs, analytics logs, and key generation scripts.
- Upgraded the queue FS journal to an append-only checksummed async journal with cached encryption key derivation and compaction support.
- Added async suppression persistence and webhook replay safety.
- Added ESM wrappers: `index.mjs` and `src/index.mjs`.
- Package exports now support `require('rawnode-mail')` and `import mail from 'rawnode-mail'`.
- The root package now exports enterprise facilities such as `MailServiceProvider`, `DeliverabilityManager`, `FSSuppressionStore`, `WebhookPipeline`, and `MailOps`.

### CLI

The CLI now includes:

```bash
rawnode-mail mail:doctor
rawnode-mail mail:dkim:make --domain=example.com --selector=rn1
rawnode-mail mail:suppression:add user@example.com --reason=complaint
rawnode-mail mail:suppression:list
rawnode-mail mail:queue:stats
```

### Tests

Run:

```bash
npm test
```

Validated in this workspace:

```text
23 tests passed
0 tests failed
```

## Example RawNode provider usage

```js
import { MailServiceProvider } from 'rawnode-mail';

export default {
  providers: [
    MailServiceProvider,
  ],
};
```

Then use:

```js
await app.mail().tenant('acme').send({
  to: 'customer@example.com',
  subject: 'Welcome',
  kind: 'transactional',
  text: 'Welcome to RawNode.'
});
```

Marketing mail gets compliance headers automatically when unsubscribe config is present:

```js
await app.mail().send({
  to: 'subscriber@example.com',
  from: 'news@example.com',
  subject: 'Weekly update',
  kind: 'marketing',
  text: 'Hello!',
  unsubscribe: {
    url: 'https://example.com/unsubscribe/u_123',
    mailto: 'unsubscribe@example.com',
    oneClick: true
  }
});
```

## Notes

This upgrade intentionally keeps legacy compatibility. Older demo/test modules remain in the tree, but the production path now routes through the advanced queue/provider/mailer stack plus the enterprise layer.
