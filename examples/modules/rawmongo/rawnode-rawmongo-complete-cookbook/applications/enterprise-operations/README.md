# Complete Enterprise Operations Platform

An operational reference application for RawMongo metrics, tracing, flight recording, health, doctor reports, command descriptors, schema manifests, Data Studio contracts, query-plan analysis, migration safety, durable backfills, change streams, and local Studio policy.

## Topology requirements

The default command runs offline with `MemoryMongoClient`. Live readiness, SDAM state, authenticated TLS, change streams, retryable writes, and transactions require the matching environment URI. Change streams and transactions require a replica set or sharded topology.

## Run

```bash
node applications/enterprise-operations/src/index.js
node --test applications/enterprise-operations/tests/*.test.mjs
```

## Cleanup

The runtime closes its owned client and local Studio server. Backfill and migration state is durable when a repository is supplied; offline examples keep it in memory only.
