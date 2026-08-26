---
id: "rawmongo-schema-evolution-manifest-signing-and-diffing"
title: "Manifest Signing and Diffing"
description: "Evolve Manifest Signing and Diffing through compatibility-preserving, production-safe RawMongo procedures."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "schema"
group: "schema-evolution"
pageType: "migration"
layer: "schema"
stability: "public"
contentStatus: published
topology: ["replica-set", "sharded"]
capabilities: []
imports: ["#rawmongo", "#rawmongo/migrations"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Manifest Signing and Diffing

Evolve Manifest Signing and Diffing through compatibility-preserving, production-safe RawMongo procedures.

> **Book:** Schema & Migrations  
> **Section:** Production Schema Evolution  
> **Layer:** schema evolution and migrations  
> **Page type:** `migration`  
> **Stability:** `public`

## What it is

Schema and migration tooling treats database evolution as desired state plus controlled execution. Plans, checksums, leases, fencing, manifests, deployment barriers, online phases, and durable backfills prevent unsafe concurrent or partially applied changes.

Within that architecture, **Manifest Signing and Diffing** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page during a compatibility-preserving rollout. Plan, preview, verify ownership, execute, and validate before contract removal.

Use this page when the application or operator needs to make a deliberate decision about manifest signing and diffing. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `replica-set`, `sharded`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { SchemaManifest, DeploymentCompatibilityBarrier, OnlineMigrationCoordinator, OnlineMigrationPhase, DurableBackfillJob } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `migration/schema-manifest.js` and is included to show the current contract shape without inventing an API.

````js
unsignedPayload() {
    return { schemaVersion: this.schemaVersion, application: this.application, buildId: this.buildId, database: this.database, collections: this.collections, metadata: this.metadata };
  }
  calculateDigest() { return createHash('sha256').update(canonicalize(this.unsignedPayload())).digest('hex'); }
  sign(secret, options = {}) {
    const key = Buffer.isBuffer(secret) ? secret : Buffer.from(String(secret || ''));
    if (key.length < 16) throw new RawMongoMigrationError('Schema manifest signing key must be at least 16 bytes.', { code: 'RAWMONGO_SCHEMA_MANIFEST_KEY_WEAK' });
    const signature = createHmac('sha256', key).update(this.digest).digest('base64url');
    return new SchemaManifest({ ...this.toJSON(), signature: { algorithm: 'hmac-sha256', keyId: options.keyId || 'rawmongo-schema-v1', value: signature } });
  }
  verify(secret) {
    if (!this.signature?.value) return false;
    const key = Buffer.isBuffer(secret) ? secret : Buffer.from(String(secret || ''));
    const expected = createHmac('sha256', key).update(this.digest).digest();
    let actual;
    try { actual = Buffer.from(this.signature.value, 'base64url'); } catch { return false; }
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }
  diff(otherInput) { return this.compare(otherInput); }

  compare(otherInput) {
    const other = otherInput instanceof SchemaManifest ? otherInput : new SchemaManifest(otherInput);
    const current = new Map(this.collections.map((item) => [item.name, item]));
    const target = new Map(other.collections.map((item) => [item.name, item]));
    const changes = [];
    for (const [name, desired] of target) {
      const actual = current.get(name);
      if (!actual) { changes.push(Object.freeze({ type: 'createCollection', collection: name, safety: 'safe' })); continue; }
      if (canonicalize(actual.options) !== canonicalize(desired.options)) changes.push(Object.freeze({ type: 'changeCollectionOptions', collection: name, safety: 'review', before: actual.options, after: desired.options }));
      const actualIndexes = new Map(actual.indexes.map((index) => [index.options.name || canonicalize(index.key), index]));
      const desiredIndexes = new Map(desired.indexes.map((index) => [index.options.name || canonicalize(index.key), index]));
      for (const [id, index] of desiredIndexes) {
        if (!actualIndexes.has(id)) changes.push(Object.freeze({ type: 'createIndex', collection: name, index, safety: 'online' }));
        else if (canonicalize(actualIndexes.get(id)) !== canonicalize(index)) changes.push(Object.freeze({ type: 'rebuildIndex', collection: name, index, safety: 'index-rebuild' }));
      }
      for (const [id, index] of actualIndexes) if (!desiredIndexes.has(id)) changes.push(Object.freeze({ type: 'dropIndex', collection: name, index, safety: 'destructive' }));
    }
    for (const name of current.keys()) if (!target.has(name)) changes.push(Object.freeze({ type: 'dropCollection', collection: name, safety: 'destructive' }));
    return Object.freeze({ ok: changes.length === 0, from: this.digest, to: other.digest, changes: Object.freeze(changes) });
  }
  toJSON() { return { schemaVersion: this.schemaVersion, application: this.application, buildId: this.buildId, database: this.database, generatedAt: this.generatedAt, collections: this.collections, metadata: this.metadata, digestAlgorithm: this.digestAlgorithm, digest: this.digest, signature: this.signature }; }
  static from(input, options = {}) { return input instanceof this ? input : new this(input, options); }
  static compile(input, options = {}) { return this.from(input, options); }
}
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `SchemaManifest`, `DeploymentCompatibilityBarrier`, `OnlineMigrationCoordinator`, `OnlineMigrationPhase`, `DurableBackfillJob`.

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
- Relevant source-read environment keys: `RAWNODE_BUILD_ID`.

## Source-derived operational names

- **Errors:** `RAWMONGO_BACKFILL_CHECKPOINT_STALLED`, `RAWMONGO_BACKFILL_FAILED`, `RAWMONGO_BACKFILL_FENCE_STALE`, `RAWMONGO_BACKFILL_PAUSED`, `RAWMONGO_BACKFILL_VERIFICATION_FAILED`, `RAWMONGO_DEPLOYMENT_BARRIER_BLOCKED`, `RAWMONGO_DEPLOYMENT_BARRIER_INSUFFICIENT_INSTANCES`, `RAWMONGO_ONLINE_MIGRATION_FAILED`, `RAWMONGO_ONLINE_MIGRATION_FENCE_STALE`, `RAWMONGO_ONLINE_MIGRATION_NOT_FOUND`, `RAWMONGO_ONLINE_MIGRATION_PAUSED`, `RAWMONGO_ONLINE_MIGRATION_ROLLBACK_UNAVAILABLE`, `RAWMONGO_SCHEMA_MANIFEST_KEY_WEAK`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:migration/schema-manifest.js` | `SchemaManifest` | `141a97a85584` |
| `rawmongo:migration/deployment-barrier.js` | `DeploymentCompatibilityBarrier` | `65ff03513be5` |
| `rawmongo:migration/online-migration.js` | `OnlineMigrationCoordinator`, `OnlineMigrationPhase` | `75a345029e21` |
| `rawmongo:migration/backfill-job.js` | `DurableBackfillJob` | `ce4eaaafc3d5` |

## Related pages

- [SchemaManifest](/docs/1.x/rawmongo/schema/evolution/schema-manifest)
- [DeploymentCompatibilityBarrier](/docs/1.x/rawmongo/schema/evolution/deployment-compatibility-barrier)
