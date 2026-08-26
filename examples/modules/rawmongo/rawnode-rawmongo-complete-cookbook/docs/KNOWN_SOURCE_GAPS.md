# Known Source Gaps and Safe Workarounds

This file records issues in the latest uploaded source. The cookbook does not silently edit the vendored runtime to hide them.

## 1. Framework import-map source absent

**Impact:** the real application’s current `#rawmongo` and `#bson` targets cannot be asserted from an unseen framework `package.json`.

**Cookbook action:** define a package-local import map and validate every example through it. Before copying examples into the application, reconcile aliases with the application’s actual package/import map.

## 2. RawBSON package targets absent

The RawBSON manifest declares ESM/CJS and declaration targets that are not present in the uploaded bundle, including root `index.mjs`/`index.cjs`, the `types/` tree, and multiple `.mjs` subpaths.

**Cookbook action:** application-owned adapters import the verified current CommonJS source modules and re-export only reflected names. This preserves the source behavior without claiming the missing package artifact is healthy.

## 3. Data Studio configuration import absent

`DataStudioManager` expects `config/data-studio.js`, which is absent from the RawMongo tree.

**Cookbook action:** `config/data-studio.js` is a clearly labeled application extension matching the paths consumed by the manager.

## 4. `RetryBudget.exhausted` getter mismatch

The current implementation uses:

```js
this.deadline?.expired?.() === true
```

while `Deadline` exposes `get expired()`.

**Safe use:** call `budget.assertAvailable()` or inspect the deadline directly; do not rely on `budget.exhausted` with a current `Deadline` until the source is corrected.

## 5. Data snapshot comparison import

`DataSnapshotManager.compare()` calls `readFile()` but does not import it. Snapshot creation works; comparison against an existing file can throw `ReferenceError`.

**Safe use:** snapshot creation is demonstrated. Existing-snapshot comparison is not marked validated in this release.

## 6. Generated model schema type form

The Data Studio model template emits values such as `type: 'string'`; the current ORM validator’s established runtime model schemas use constructors such as `type: String`.

**Safe use:** review generated model files and convert runtime model types to the constructor form used by current working models. Data Studio contract definitions may continue using their own string vocabulary where that contract expects it.

## 7. QueryBuilder immutable mode nuance

Calling `.immutable()` returns a builder configuration but ordinary fluent calls should not be assumed to produce a persistent functional chain. Use `.fork()` for independent branches, as demonstrated by example 057.

## 8. Memory transaction adapter nuance

`UnitOfWork` expects the production client convenience `withTransaction()`. `MemoryMongoClient` exposes session behavior suitable for tests but the commerce application adds a small test-only adapter that delegates to `withSession(session => session.withTransaction(...))`. This adapter is explicitly test infrastructure, not a production requirement.

## 9. Retained Foundation provider-index syntax defect

The extracted Foundation integration evidence includes `source-audit/integrations/foundation/providers/index.js`, whose uploaded source declares `UnifiedServerServiceProvider` more than once. The canonical `RawMongoServiceProvider.js` itself was inspected directly and is used for the service-provider documentation, but the aggregate provider index is retained unchanged as evidence and excluded from the cookbook's active-module syntax gate. This package does not silently repair that unrelated source copy.
