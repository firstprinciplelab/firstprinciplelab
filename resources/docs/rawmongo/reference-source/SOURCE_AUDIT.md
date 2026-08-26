# Source Audit and Canonical Runtime Map

This report records how the cookbook selected the active RawMongo surface. The selection is based on the newest uploaded RawMongo and RawBSON bundles, current public entrypoints, current Foundation integration, current tests, current command registration, and runtime import checks. It does not select a file merely because its filename looks newer.

## Canonical decisions

| Concern | Canonical source | Decision |
|---|---|---|
| Framework provider | `source-audit/integrations/foundation/providers/MongoServiceProvider.js` → `RawMongoServiceProvider` | Canonical RawNode application provider. It owns connection definitions, request context, health, middleware, commands and application helpers. |
| Compatibility provider name | Foundation `MongoServiceProvider extends RawMongoServiceProvider` | Compatibility alias for existing applications. |
| Standalone embedding provider | `vendor/rawmongo/integrations/RawMongoServiceProvider.js` | Separate provider for embedding the standalone module; it is not a replacement for the richer Foundation provider. |
| Operation executor | `vendor/rawmongo/operations/executor.js` | Canonical implementation. |
| Deprecated executor path | `vendor/rawmongo/operation/operation_executor.js` | Deprecated re-export only. |
| Operation context | `core/operation-context.js` via `createOperationContext()` | Canonical factory. `operation/context.js` is a compatibility constructor wrapper. |
| Configuration | `config/database.js`, `config/rawmongo.js`, `config/bson.js` | Credentials/connection identity, RawMongo policy, and BSON policy remain separated. |
| Schema runtime | `Schema` and `SchemaManager` exported from the current migration/public surface | Canonical desired-state and runtime schema management. |
| Migrator | Current `migration/migrator.js` exported through public migration/root surfaces | Canonical migration runtime. |
| RawBSON runtime | Uploaded `raw-bson` enterprise source reflected through verified adapters | Canonical BSON implementation used by this package. |
| Data Studio | `vendor/rawmongo/studio/index.js` | Canonical Data Studio entrypoint. |

## Surface classification

| Classification | Surface | Use |
|---|---|---|
| Preferred public API | `#rawmongo` and verified `#rawmongo/*` public subpaths | Ordinary application imports and documented entrypoints. |
| Low-level driver API | `MongoClient`, `Db`, `Collection`, `Admin`, cursor, topology, pool and wire types | Direct control, protocol work, topology diagnosis, or framework infrastructure. |
| ORM API | `Model`, `Mongo`, `QueryBuilder`, relations, repositories, factories, tenancy | Model-oriented application code. |
| Enterprise persistence API | `UnitOfWork`, `DomainEvent`, `AuditTrail`, `RawMongoAuditLedger`, `OutboxDispatcher` | Aggregate persistence and post-commit workflows. |
| Framework alias | Foundation bindings and `app.mongo()` / `app.db()` | Bootstrapped RawNode applications only. |
| Testing API | `#rawmongo/testing` memory and scripted implementations | Tests, fixtures, fault injection—not production storage. |
| Data Studio API | `#rawmongo/studio` contracts, analyzers, generators, manager and server | Design-time, validation, preview and guarded operations. |
| Compatibility wrapper | Foundation `MongoServiceProvider`; `operation/context.js`, `operation/deadline.js` | Supported compatibility surface, not the preferred import path. |
| Deprecated path | `operation/operation_executor.js` | Migration only; it re-exports `operations/executor.js`. |
| Internal implementation | Files outside root/public entrypoints and Studio entrypoint | Do not import directly from application code unless maintaining RawMongo itself. |
| Inactive copy | Older duplicate source or overlay snapshots not selected by current imports/tests | Do not use. |

## Verified package-local import map

The uploaded framework-level `package.json` that would establish the live application’s exact `#rawmongo` and `#bson` mappings was not present as an independent current attachment. This cookbook therefore does **not** claim its aliases are the unseen application mappings. Its root `package.json` defines a self-contained, verified import map pointing at the vendored latest sources. All 100 examples were imported and executed through that map.

Preferred cookbook imports:

```js
import { MongoClient } from '#rawmongo';
import { Collection } from '#rawmongo/driver';
import { Model, QueryBuilder } from '#rawmongo/orm';
import { UnitOfWork, RawMongoAuditChain } from '#rawmongo/enterprise';
import { MemoryMongoClient } from '#rawmongo/testing';
import { installDataStudio } from '#rawmongo/studio';
import BSON, { EJSON } from '#bson';
```

## Provider and helper resolution

The Foundation provider binds 52 fixed service keys before optional per-export namespaced bindings. The standalone provider binds 29 fixed keys. See [Service Bindings](SERVICE_BINDINGS.md) for the exact lists.

The current Foundation `Application` exposes:

```js
app.mongo();       // resolve('mongo')
app.db(name);      // manager.db(name), or the manager when no db() method exists
```

These are framework aliases. Standalone code should use an explicitly owned `MongoClient` and close it in `finally`.

## Evidence retained in this package

- `source-audit/rawmongo-export-surface.json`: current importable RawMongo entrypoints and exports.
- `source-audit/rawmongo-api-reflection.json`: reflected constructors, static members and prototype methods.
- `source-audit/bson-export-surface.json`: current RawBSON surfaces, including failed package targets.
- `source-audit/bson-api-reflection.json`: reflected BSON runtime classes.
- `source-audit/rawmongo-commands.json`: 23 RawMongo console commands.
- `source-audit/data-studio-commands.json`: 88 Data Studio commands.
- `source-audit/all-example-run.json`: execution report for 100 examples.
- `source-audit/integrations/`: exact extracted framework modules used to verify integration claims.

## Known source gaps

The gaps below are documented instead of silently repaired or replaced with generic APIs:

1. The latest uploaded framework-level `package.json`/import map is absent, so unseen application aliases cannot be asserted.
2. The RawBSON package manifest references ESM/CJS targets such as `index.mjs`, `index.cjs`, and several `.mjs` subpath files that are absent from the uploaded bundle. The source implementations are present and reflected; the cookbook adapters expose only verified symbols.
3. `studio/DataStudioManager.js` imports `config/data-studio.js`, which is absent from the uploaded RawMongo tree. The cookbook supplies an explicitly labeled **application-owned extension** at `config/data-studio.js`.
4. `RetryBudget.exhausted` calls `deadline.expired()` while the current `Deadline` exposes `expired` as a getter. Examples avoid that inconsistent path and the issue is recorded in [Known Source Gaps](KNOWN_SOURCE_GAPS.md).
5. `DataSnapshotManager.compare()` calls `readFile()` without importing it. The first-write path works; existing-snapshot comparison is marked as a source defect rather than presented as validated.
6. The current Data Studio model generator emits string schema types, while the ORM validator’s established model examples use constructors such as `String`, `Number`, and `Date`. Generated model output should be reviewed before runtime use.

## Audit conclusion

The selected runtime is internally coherent enough to support the full offline tutorial, testing APIs, ORM, enterprise persistence, schema tooling, command reflection, Data Studio analysis, and three complete applications. Live-driver guarantees remain topology-gated and are not claimed without a configured MongoDB deployment.
