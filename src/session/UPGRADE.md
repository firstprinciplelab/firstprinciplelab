# Upgrade Guide

## 1. Back up the current files

Preserve the current session source, configuration, provider, and migrations before applying the overlay.

```text
config/session.js
src/session/**
src/foundation/providers/SessionServiceProvider.js
database/migrations/*session*
```

## 2. Apply the overlay

Copy these paths from the upgrade package into the matching RawNode application paths:

```text
config/session.js
database/migrations/*.js
src/session/**
src/foundation/providers/SessionServiceProvider.js
```

Do not replace the application’s root `package.json` with the standalone package metadata. The included `package.json` belongs to the downloadable `@rawnode/session` distribution.

## 3. Keep compatibility mode first

```bash
SESSION_PROFILE=compat
SESSION_TOKEN_VERSION=2
```

This lets every worker read and write the original token format while the new code is deployed. Existing v1/v2 readers are also active when v3 writes are enabled later.

## 4. Run additive migrations

For an existing application, run:

```text
20260727000000_upgrade_sessions_enterprise.js
20260727000100_create_session_registry_collection.js
20260727000200_create_session_revocation_epochs_collection.js
```

The upgrade migration retains legacy metadata indexes while adding indexes for normalized v3 fields. No existing session collection is dropped.

## 5. Validate configuration and storage

```bash
node raw session:doctor
node raw session:keys:check
node raw session:store:probe
```

Or with the standalone CLI:

```bash
rawnode-session doctor
rawnode-session keys:check
```

Before production, confirm:

- the key ring passes the production policy;
- the selected store advertises atomic CAS when `SESSION_CONFLICT=reject` or `merge`;
- secure-cookie detection is correct behind the deployed proxy topology;
- Redis or Mongo clients are injected with the intended ownership flag;
- the registry and revocation drivers are shared in multi-worker deployments;
- invalidation namespace and secret match across every worker.

## 6. Enable v3 token writes

After every worker is running the compatibility reader:

```bash
SESSION_TOKEN_VERSION=3
SESSION_TOKEN_AUDIENCE=rawnode
SESSION_NAMESPACE=my-app:production
```

Old tokens remain readable. A token read with a retired key or old format is reissued through the active writer when the response can still set a cookie.

## 7. Move to enterprise conflict guarantees

```bash
SESSION_PROFILE=enterprise
SESSION_CONFLICT=reject
```

For workflows where independent changes should merge, use:

```bash
SESSION_CONFLICT=merge
SESSION_MERGE_RETRIES=2
```

Merge uses the mutation journal and retries only a bounded number of times. It is not a substitute for application-level invariants; sensitive updates can use `session.withLock()` or `session.transaction()`.

## 8. Configure a shared registry and revocation store

A process-local registry is useful for development but incomplete for cluster-wide device inventory. In production, select Redis or Mongo:

```bash
SESSION_REGISTRY_DRIVER=redis
SESSION_REVOCATION_DRIVER=redis
SESSION_REVOCATION=true
```

## 9. Enable invalidation

```bash
SESSION_INVALIDATION=true
SESSION_INVALIDATION_NAMESPACE=my-app:production
SESSION_INVALIDATION_CHANNEL=rawnode:sessions:invalidate
SESSION_NODE_ID=worker-1
```

For durable replay:

```bash
SESSION_INVALIDATION_DURABLE=true
SESSION_INVALIDATION_STREAM=rawnode:sessions:invalidate:stream
SESSION_INVALIDATION_GROUP=rawnode-session
```

Use dedicated Redis subscriber connections. A subscribed Redis connection cannot safely serve ordinary commands in Redis protocol semantics.

## 10. Move to production profile

```bash
SESSION_PROFILE=production
SESSION_SERIALIZER_MODE=reject
SESSION_STRICT_COOKIE_SIZE=true
SESSION_CSRF_ALLOW_QUERY=false
SESSION_CSRF_VALIDATE_ORIGIN=true
SESSION_CSRF_VALIDATE_FETCH_METADATA=true
SESSION_COMMIT_OVERFLOW=reject
SESSION_LATE_MUTATION=reject
```

Production mode fails at boot when an explicitly requested guarantee is unavailable.

## Key rotation

Provide the active key first and retain previous keys for reads:

```js
export default {
  profile: 'production',
  keys: [
    { id: '2026-08-primary', secret: process.env.SESSION_KEY_2026_08, primary: true },
    { id: '2026-07-retired', secret: process.env.SESSION_KEY_2026_07 },
  ],
};
```

Do not remove the old key until the longest token/session lifetime plus clock-skew and deployment overlap has elapsed.

## Cookie-name or prefix migration

```bash
SESSION_COOKIE=rawnode_sid
SESSION_COOKIE_ALIASES=sid,__Host-sid
SESSION_COOKIE_PREFIX=auto
```

The resolver reads aliases and emits the canonical request-aware identity. Retired aliases are cleared when possible.

## Rollback

The code can be rolled back while v2 writes remain active. Once v3-only features such as cryptographic token expiry, sidecar record fields, or v3-only key metadata are relied on, roll back only to a release that still includes the v3 compatibility reader.

The additive indexes and registry collections can remain during a code rollback. Do not run destructive `down()` migrations during an emergency rollback unless the data is known to be unused.
