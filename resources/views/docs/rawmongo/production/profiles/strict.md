---
id: "rawmongo-production-profiles-strict"
title: "`strict`"
description: "Operate `strict` with bounded behavior, explicit guarantees, diagnostics, and recovery guidance."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "production"
group: "production-profiles"
pageType: "operation"
layer: "operations"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# `strict`

Operate `strict` with bounded behavior, explicit guarantees, diagnostics, and recovery guidance.

> **Book:** Production & Operations  
> **Section:** Profiles  
> **Layer:** production operations  
> **Page type:** `operation`  
> **Stability:** `public`

## What it is

Production operation requires explicit topology, consistency, capacity, security, observability, deployment, recovery, and shutdown decisions. Profiles strengthen defaults but never create server capabilities that the connected topology does not provide.

Within that architecture, **`strict`** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Treat this page as a runbook: establish preconditions, perform bounded actions, verify the outcome, and retain a rollback or recovery path.

Use this page when the application or operator needs to make a deliberate decision about `strict`. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { RAWMONGO_PROFILES, normalizeRawMongoOptions, rawMongoProfile, AbstractCursor, Admin, AggregationCursor } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `config/profiles.js` and is included to show the current contract shape without inventing an API.

````js
merged.inboundLowWaterMark = Math.min(merged.inboundHighWaterMark, merged.inboundLowWaterMark);
  merged.poolMemoryLimitBytes = Math.min(merged.clientMemoryLimitBytes, Math.max(1, merged.poolMemoryLimitBytes));
  merged.maxSequenceDocuments = Math.min(merged.maxSequenceDocuments, merged.maxWriteBatchSize);
  merged.profile = profile;
  merged.strict = profile === 'strict' || merged.strict === true;
  for (const key of [
    'retryReads','retryWrites','redactCommands','verifyChecksum','requireChecksum','strictFlags',
    'segmentedWire','tracingEnabled','flightRecorderEnabled',
  ]) merged[key] = key === 'redactCommands' ? merged[key] !== false : merged[key] === true;
  for (const key of ['postCommitPolicy','transactionPostCommitPolicy','postRollbackPolicy','cacheFailurePolicy','codecFailurePolicy','observerFailurePolicy']) {
    if (!['isolate','collect','propagate'].includes(String(merged[key]))) merged[key] = preset[key];
  }
  if (!['allow','warn','audit','require'].includes(String(merged.destructiveIntentPolicy))) merged.destructiveIntentPolicy = preset.destructiveIntentPolicy;
  if (!['drop','coalesce','error'].includes(String(merged.metricsCardinalityPolicy))) merged.metricsCardinalityPolicy = preset.metricsCardinalityPolicy;
  return merged;
}

export function rawMongoProfile(name = 'compat') {
  const profile = RAWMONGO_PROFILES[String(name).toLowerCase()] || RAWMONGO_PROFILES.compat;
  return { ...profile };
}
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `RAWMONGO_PROFILES`, `normalizeRawMongoOptions`, `rawMongoProfile`, `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque`, `ChangeStream`, `ClientSession`, `Collection`, `CommandDescriptor`, `CommandDescriptorRegistry`, `Connection`, `ConnectionPool`.

RawMongo carries operation context, deadlines, topology selection, resource admission, and observability through the lower layers. Higher layers add model, transaction, schema, or Studio semantics without discarding the underlying MongoDB result and failure model.

## Correctness guarantees

- Schema and operational changes must be planned, bounded, observable, and verifiable before compatibility is removed.
- Leases and fencing protect ownership; stale workers must not advance durable state.

## Failure and delivery semantics

Reads, metadata operations, and local compilation can still fail because of cancellation, deadlines, selection, checkout, network, server, decode, validation, configuration, or policy errors. Preserve the RawMongo error code, phase, topology evidence, and cause when translating errors at an application boundary.

## Production considerations

- Set explicit deadlines and propagate `AbortSignal` where the public API accepts it.
- Bound pool, queue, in-flight request, message, cursor, cache, registry, and diagnostic capacities.
- Redact credentials, URIs, commands, protected fields, and tenant-sensitive values before logs or diagnostics leave the process.
- Keep discovery, manifest compilation, source scanning, and file I/O out of request hot paths.
- Close owned clients, sessions, cursors, streams, workers, Studio servers, and change streams during graceful teardown.
- Relevant source-read environment keys: `APP_ENV`, `APP_NAME`, `DB_CONNECTION`, `MONGO_APP_NAME`, `MONGO_AUDIT_COLLECTION`, `MONGO_AUDIT_DATABASE`, `MONGO_AUDIT_ENABLED`, `MONGO_AUDIT_INCLUDE_VALUES`, `MONGO_AUDIT_KEY_ID`, `MONGO_AUDIT_MINIMUM_KEY_BYTES`, `MONGO_AUDIT_REDACT_FIELDS`, `MONGO_AUDIT_REQUIRED`, `MONGO_AUDIT_REQUIRE_TRANSACTION`, `MONGO_AUDIT_SECRET`, `MONGO_AUDIT_STATE_COLLECTION`, `MONGO_AUDIT_STREAM`, `MONGO_AUTH_TIMEOUT_MS`, `MONGO_BACKFILL_BATCH_SIZE`, `MONGO_BACKFILL_COLLECTION`, `MONGO_BACKFILL_HEARTBEAT_MS`, `MONGO_BACKFILL_LEASE_MS`, `MONGO_BIND_NAMESPACED_EXPORTS`, `MONGO_BOOT_CONCURRENCY`, `MONGO_BOOT_SUMMARY` and 183 more.

## Source-derived operational names

- **Errors:** `RAWMONGO_CONFIGURATION_ERROR`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:config/profiles.js` | `RAWMONGO_PROFILES`, `normalizeRawMongoOptions`, `rawMongoProfile` | `eace06fe5cf8` |
| `rawmongo:config/rawmongo.js` | No public symbol inferred; see source excerpt. | `73aeac62188a` |
| `rawmongo:public/config.js` | `RAWMONGO_PROFILES`, `normalizeRawMongoOptions`, `rawMongoProfile` | `8d4e9d8332e0` |
| `rawmongo:index.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque` | `a005761f9c9d` |

## Related pages

- [`production`](/docs/1.x/rawmongo/production/profiles/production)
- [Profile Comparison](/docs/1.x/rawmongo/production/profiles/profile-comparison)
