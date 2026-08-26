# RawMongo Enterprise Configuration

`config/rawmongo.js` is the canonical framework configuration. It reads environment variables, validates JSON values, removes undefined entries, and deep-freezes the resulting policy. Connection credentials remain in `config/database.js` or a secret provider.

## Profiles

| Profile | Intent |
|---|---|
| `compat` | Preserve the uploaded baseline defaults and global conveniences. |
| `enterprise` | Enable segmented transport, tracing, compiled contracts, bounded control-plane services, and scoped connections while remaining developer friendly. |
| `production` | Harden retries, wire validation, redaction, health, migration barriers, and bounded defaults. |
| `strict` | Require explicit command/destructive intent and fail on policy violations. |

## Important production variables

```dotenv
MONGO_PROFILE=production
MONGO_ENABLED=true
MONGO_CONNECTION=mongodb
MONGO_EAGER_CONNECT=true
MONGO_FAIL_FAST=true

MONGO_MAX_POOL_SIZE=100
MONGO_MAX_CONNECTING=2
MONGO_WAIT_QUEUE_TIMEOUT_MS=10000
MONGO_MAX_IDLE_TIME_MS=60000

MONGO_SERVER_SELECTION_TIMEOUT_MS=30000
MONGO_CONNECT_TIMEOUT_MS=10000
MONGO_HANDSHAKE_TIMEOUT_MS=10000
MONGO_AUTH_TIMEOUT_MS=15000

MONGO_RETRY_READS=true
MONGO_RETRY_WRITES=true
MONGO_RETRY_ATTEMPTS=1

MONGO_SEGMENTED_WIRE=true
MONGO_SEGMENTED_THRESHOLD_BYTES=65536
MONGO_VERIFY_CHECKSUM=true
MONGO_STRICT_WIRE_FLAGS=true

MONGO_CLIENT_MEMORY_LIMIT_BYTES=1073741824
MONGO_POOL_MEMORY_LIMIT_BYTES=268435456
MONGO_MAX_IN_FLIGHT_PER_CONNECTION=1024

MONGO_POST_COMMIT_POLICY=propagate
MONGO_TRANSACTION_POST_COMMIT_POLICY=propagate
MONGO_CACHE_FAILURE_POLICY=propagate
MONGO_OBSERVER_FAILURE_POLICY=isolate
MONGO_DESTRUCTIVE_INTENT_POLICY=audit
MONGO_GLOBAL_MODEL_BINDING=false

MONGO_TRACING_ENABLED=true
MONGO_FLIGHT_RECORDER_ENABLED=true
MONGO_METRICS_MAX_SERIES=20000
MONGO_METRICS_CARDINALITY_POLICY=coalesce
```

## Memory and transport

`MONGO_CLIENT_MEMORY_LIMIT_BYTES` bounds the total client hierarchy. `MONGO_POOL_MEMORY_LIMIT_BYTES` bounds each pool/server child. Per-connection frame and outbound reservations consume those budgets. Set these values from a realistic process RSS budget rather than MongoDB's maximum message size alone.

`MONGO_INBOUND_HIGH_WATER_MARK` is flow-control policy, not a maximum valid response size. Complete admitted frames may exceed it while still remaining subject to the client/pool byte budgets.

## Post-commit policies

- `propagate`: throw a structured post-commit error carrying `committed: true`.
- `collect`: return/record callback failures without changing the authoritative database outcome.
- `isolate`: emit/record the failure and continue.
- `outbox`: use durable transactional follow-up work where configured.

Database operations are never retried after acknowledgement regardless of post-commit policy.

## Destructive intent

`MONGO_DESTRUCTIVE_INTENT_POLICY` accepts:

- `allow`: compatibility behavior;
- `audit`: permit broad operations but emit evidence;
- `require`: broad update/delete operations require an unexpired `DestructiveIntent` scoped to operation and namespace.

```js
import { DestructiveIntent } from './index.js';

const intent = new DestructiveIntent({
  reason: 'GDPR retention cleanup change CHG-421',
  actor: 'deployment:2026-08-04',
  operation: 'deleteMany',
  namespace: 'application.events',
  ttlMS: 60_000,
});

await events.deleteMany({}, { intent });
```

## Audit

Tamper-evident audit requires a purpose-specific key. Do not reuse session/JWT/application material.

```dotenv
MONGO_AUDIT_ENABLED=true
MONGO_AUDIT_REQUIRED=true
MONGO_AUDIT_SECRET=<at-least-32-random-bytes>
MONGO_AUDIT_KEY_ID=rawmongo-audit-2026-08
MONGO_AUDIT_STREAM=application
MONGO_AUDIT_REQUIRE_TRANSACTION=true
```

Provider registration fails when audit is declared required without a valid dedicated key.

## Field protection

```dotenv
MONGO_FIELD_PROTECTION_ENABLED=true
MONGO_FIELD_PROTECTION_PRIMARY_KEY_ID=field-2026-08
MONGO_FIELD_PROTECTION_SECRET=<at-least-32-random-bytes>
MONGO_FIELD_PROTECTION_PURPOSE=rawmongo-field-protection
```

For rotation, configure `MONGO_FIELD_PROTECTION_KEYS` as JSON with old and primary keys. Keep encryption and blind-index purposes distinct.

## Outbox

```dotenv
MONGO_OUTBOX_ENABLED=true
MONGO_OUTBOX_COLLECTION=rawmongo_outbox
MONGO_OUTBOX_LEASE_MS=30000
MONGO_OUTBOX_RENEW_MS=10000
MONGO_OUTBOX_MAX_ATTEMPTS=10
MONGO_OUTBOX_MAX_CONCURRENCY=8
MONGO_OUTBOX_MAX_PAYLOAD_BYTES=1048576
```

## Online migrations

```dotenv
MONGO_ONLINE_MIGRATIONS=true
MONGO_DEPLOYMENT_BARRIER=true
MONGO_DEPLOYMENT_COLLECTION=_rawmongo_deployments
MONGO_ONLINE_MIGRATION_COLLECTION=_rawmongo_online_migrations
MONGO_BACKFILL_COLLECTION=_rawmongo_backfills
MONGO_BACKFILL_BATCH_SIZE=500
MONGO_BACKFILL_LEASE_MS=30000
```

Run the additive control-plane migration before enabling required audit, outbox workers, or deployment barriers.

## Type generation

```dotenv
MONGO_TYPES_OUTPUT=types/rawmongo-models.d.ts
MONGO_TYPES_ENFORCE_ROOT=true
MONGO_TYPES_MAX_DEFINITIONS=5000
MONGO_TYPES_MAX_OUTPUT_BYTES=16777216
```

Generate with:

```text
node raw mongo:types
node raw mongo:types --dry-run
```
