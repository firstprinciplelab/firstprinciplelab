# RawMongo Production Deployment Guide

## 1. Choose topology by guarantee

Use a replica set or sharded cluster for multi-document transactions, resumable change streams and production retryable-write semantics. A standalone deployment is suitable only for workflows that explicitly do not require those guarantees. See [Topology Matrix](TOPOLOGY_MATRIX.md).

## 2. Set profile and connection ownership

```dotenv
APP_ENV=production
MONGO_ENABLED=true
MONGO_PROFILE=production
MONGO_EAGER_CONNECT=true
MONGO_FAIL_FAST=true
MONGO_TOPOLOGY_ENGINE=sdam
MONGO_RETRY_READS=true
MONGO_RETRY_WRITES=true
```

Put URI/credentials in the secret source consumed by `config/database.js`. Keep runtime policy in `config/rawmongo.js`.

## 3. Budget connections across processes

For `N` application processes and `S` selected servers, approximate the upper connection budget as:

```text
N × S × maxPoolSize
```

Add monitor sockets, migration/worker processes and temporary deployment overlap. Do not set every process to `maxPoolSize=100` without calculating the server-wide result.

## 4. Apply additive control-plane migration

The included enterprise migration creates audit, audit-head, outbox, deployment, online-migration and backfill collections/indexes. Its rollback removes only introduced indexes and deliberately retains control-plane records.

```bash
node raw mongo:migrate --path=database/migrations
node raw mongo:migrate:status
node raw mongo:schema:validate
```

Use the exact command spelling shown by `node raw list`; command descriptors are in [Command Reference](COMMAND_REFERENCE.md).

## 5. Preflight schema and indexes

```bash
node raw mongo:schema:list
node raw mongo:schema:inspect users
node raw mongo:schema:plan --schema=users
node raw data:schema:drift
node raw data:index:coverage
```

Do not auto-apply a destructive diff. Require reason, actor/change ID, maximum affected records and approval according to the destructive-intent policy.

## 6. Health contract

- **Liveness:** process/runtime has not reached a terminal failed/closed state.
- **Readiness:** required connections can accept the configured workload without an exhausted pool or invalid topology.
- **Deep health:** active ping and detailed topology/pool diagnostics; run less frequently.
- **Startup:** required connections, schema/migrations and policy checks completed.

Expose readiness to the load balancer. Do not use a deep database command for every high-frequency liveness probe.

## 7. Graceful shutdown

1. Mark the instance unready.
2. Stop accepting new HTTP/WS/TCP/UDP work.
3. Stop outbox/backfill/change-stream consumers and await their current bounded unit.
4. Close cursors, sessions and GridFS streams.
5. Drain RawMongo pools within `MONGO_SHUTDOWN_TIMEOUT_MS`.
6. Flush audit/log/metrics pipelines.
7. Force-close only after the deployment deadline.

Shutdown methods are designed to be idempotent; all callers should await the same close operation.

## 8. Rolling deployment and schema compatibility

Use expand → backfill → verify → activate → contract. Deployment compatibility barriers should prevent a contract phase while old instances advertise an incompatible schema range. Online migration and backfill owners must renew leases and assert fencing tokens before writes/checkpoint advances.

## 9. Security

- TLS verification remains enabled; mount CA/client material read-only.
- Use purpose-separated audit and field-protection keys.
- Redact commands and URIs before logs/flight recorder.
- Freeze command, codec, cast, macro and extension registries after boot in production/strict policy.
- Keep Data Studio loopback-only and read-only unless an authenticated, authorized, audited mutation capability is explicitly granted.

## 10. Backups and recovery

Backups are incomplete until restore validation succeeds. After restore:

1. Verify database and collection counts.
2. Verify required indexes and validators.
3. Verify migration checksums and control-plane state.
4. Verify audit-chain continuity from a trusted checkpoint.
5. Inspect outbox pending/leased/dead-letter records.
6. Resume backfills only after lease/fence reconciliation.
7. Run deep health and representative application reads/writes.

## Deployment gate

Run:

```bash
node tools/validate.mjs
node --test tests/integration/*.test.mjs
node benchmarks/run.mjs
node tools/build-manifest.mjs
```

A release is not live-certified until all topology-specific integration suites required by that deployment execute rather than skip.
