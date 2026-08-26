# Migration to RawNode Identity Platform

## Safety model

The upgrade is an overlay, not a destructive rewrite. Every replaced file is backed up by the installer, every new database structure is additive, and rollback removes only files created by the overlay or restores exact previous bytes.

## Before installation

1. Commit or archive the current application state.
2. Run the current auth test suite and record login, logout, remember-me, token, JWT, MFA, and authorization behavior.
3. Confirm `#auth` resolves to `src/auth/index.js`.
4. Confirm Session middleware executes before global auth-context middleware.
5. Ensure production deployments have durable RawMongo and, for strict distributed semantics, RawNode Redis.
6. Provide independent key material or a secure master key from which purpose-separated keys can be derived.

## Install

From the extracted enterprise package:

```bash
node install.mjs --target /absolute/path/to/application
node install.mjs --target /absolute/path/to/application --apply
node verify.mjs --target /absolute/path/to/application
```

The first command is a dry run. `--apply` writes files atomically and records a backup manifest under:

```text
.rawnode/backups/rawnode-identity-platform/<timestamp>/
```

## Files installed

```text
config/auth.js
src/auth/**
src/foundation/providers/AuthServiceProvider.js
```

No unrelated file is deleted. Existing files at those paths are copied into the backup before replacement.

## Database rollout

Run the additive migrations after deploying code that can read both legacy and new records. The migrations add or upgrade:

- `auth_tokens` token-family and constraint indexes;
- `auth_remember_tokens` rotation/replay fields;
- one-time credential storage;
- devices and trusted devices;
- MFA factors and recovery state;
- passkey credentials and challenges;
- federation identities/state;
- impersonation grants and audit fields.

Rollback intentionally avoids deleting identity evidence. It removes only overlay-created indexes where safe; records remain available for recovery and audit.

## Profile rollout

Use a staged profile transition:

```text
compat → enterprise → production → strict
```

### Compatibility phase

- Preserve current credential selection and fallback behavior.
- Enable the new result/principal pipeline in observation mode.
- Compare old and new outcomes in diagnostics.
- Keep existing persistence formats active.

### Enterprise phase

- Enable account eligibility.
- Enable bounded local atomic stores.
- Enable durable session/device inventory.
- Enable purpose-separated key diagnostics.
- Enable audit, metrics, tracing, and doctor checks.

### Production phase

- Reject conflicting credentials.
- Disable query-string credentials.
- Require strong key material and rotation metadata.
- Require persistent MFA and session state.
- Disable unsafe JWT payload fallback unless explicitly needed.
- Treat critical dependency failures as readiness failures.

### Strict phase

- Require distributed atomic stores.
- Require trusted tenant resolution.
- Require durable, tamper-evident audit.
- Reject unknown configuration and unsafe compatibility fallbacks.

## Application compatibility

No controller changes are required for existing APIs:

```js
await auth.attempt(context, credentials);
await auth.user(context);
await auth.check(context);
await auth.logout(context);
```

New code may adopt structured results incrementally:

```js
const result = await auth.authenticateCredentials(context, credentials);
if (result.authenticated) use(result.principal);
```

## Rollback

```bash
node rollback.mjs --target /absolute/path/to/application
node rollback.mjs --target /absolute/path/to/application --apply
```

A specific backup may be selected:

```bash
node rollback.mjs \
  --target /absolute/path/to/application \
  --backup /absolute/path/to/application/.rawnode/backups/rawnode-identity-platform/<timestamp>

node rollback.mjs \
  --target /absolute/path/to/application \
  --backup /absolute/path/to/application/.rawnode/backups/rawnode-identity-platform/<timestamp> \
  --apply
```

Rollback verifies backup metadata, restores replaced files atomically, removes only files that did not exist before installation, and leaves all unrelated files untouched.
