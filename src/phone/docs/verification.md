# Verification

The verification subsystem sends a one-time challenge without storing the plaintext code.

```js
const challenge = await phone.verification().create({
  to: user.phone,
  purpose: 'login',
  tenantId: user.tenantId,
  idempotencyKey: `login:${session.id}`,
});
```

Validate a submitted code:

```js
const result = await phone.verification().verify({
  id: challenge.id,
  code: request.body.code,
});
```

## Security properties

- Cryptographically generated numeric codes.
- HMAC-SHA-256 storage tied to challenge ID, recipient, and purpose.
- Constant-time comparison.
- One-time consumption.
- Expiration.
- Attempt limit.
- Resend cooldown configuration.
- Tenant and metadata binding.
- No code in metrics, audit records, or ordinary logs.

## Production secret

Set a dedicated secret:

```text
PHONE_VERIFICATION_SECRET=<high-entropy-secret>
```

The production profile can require this value and refuses to use the development fallback.

## Persistence

The memory store is intentionally bounded and process-local. A production repository should provide `set`, `get`, `delete`, `snapshot`, and `close` and persist the code hash, not the plaintext code.
