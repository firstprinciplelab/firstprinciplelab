'use strict';

import { SchemaManager } from '../migration/schema.js';
import { Migrator } from '../migration/migrator.js';
import { canonicalComparable } from '../generation/javascript.js';
import { generationError, stableClone } from '../generation/support.js';

const COLL_MOD_KEYS = Object.freeze([
  'validator',
  'validationLevel',
  'validationAction',
  'changeStreamPreAndPostImages',
  'expireAfterSeconds',
]);
const IMMUTABLE_COLLECTION_KEYS = Object.freeze([
  'capped',
  'size',
  'max',
  'timeseries',
  'clusteredIndex',
  'collation',
]);

export class SchemaSynchronizer {
  constructor(target = null, options = {}) {
    this.target = target;
    this.options = { ...options };
    this.manager = options.schemaManager instanceof SchemaManager
      ? options.schemaManager
      : new SchemaManager(target, options);
    this.logger = options.logger || this.manager.logger || null;
    this.lockCollection = options.lockCollection || 'schema_sync_locks';
  }

  async plan(definition, options = {}) {
    if (!definition || typeof definition.blueprint !== 'function') {
      throw schemaSyncError('SchemaSynchronizer.plan() requires a RawMongoSchemaDefinition.', 'RAWMONGO_SCHEMA_DEFINITION_REQUIRED');
    }
    const manager = options.schemaManager instanceof SchemaManager ? options.schemaManager : this.manager;
    const blueprint = await definition.blueprint(manager, { mode: 'plan', options });
    const collection = definition.collection;
    const inspection = await manager.inspect(collection, {
      ...options,
      dbName: options.dbName || definition.database || manager.dbName,
    }).catch((error) => {
      if (isNamespaceMissing(error)) return { exists: false, options: {}, indexes: [] };
      throw error;
    });
    const exists = inspection.exists !== false;
    const desiredOptions = { ...(blueprint.collectionOptions || {}) };
    const currentOptions = { ...(inspection.options || {}) };
    const collectionPlan = compareCollectionOptions(currentOptions, desiredOptions, exists);
    const indexes = exists
      ? await manager.diff(collection, blueprint, options)
      : emptyIndexPlan(collection, blueprint);

    const indexUnsupported = [...(indexes.unsupported || [])];
    const indexUnsafe = [...(indexes.unsafe || [])];
    const destructive = [
      ...indexes.rebuildRequired.map((entry) => ({ type: 'rebuild-index', index: entry.existing.name, reason: entry.reason })),
      ...indexes.dropCandidate.map((entry) => ({ type: 'drop-index', index: entry.name, reason: 'index is absent from desired schema' })),
      ...collectionPlan.immutable.map((entry) => ({ type: 'recreate-collection', option: entry.key, reason: entry.reason })),
    ];

 
        const plan = {
      ok: collectionPlan.unsupported.length === 0 && indexUnsupported.length === 0,
      schema: definition.id,
      source: definition.relativePath,
      sourceChecksum: definition.checksum,
      collection,
      connection: options.connection || definition.connection || null,
      database: options.dbName || options.database || definition.database || manager.dbName,
      exists,
      createCollection: exists ? null : Object.freeze({
        name: collection,
        options: Object.freeze(stableClone(desiredOptions)),
      }),
      collectionOptions: collectionPlan,
      indexes,
      destructive: Object.freeze(destructive.map(Object.freeze)),
      safe: destructive.length === 0
        && collectionPlan.unsupported.length === 0
        && indexUnsupported.length === 0
        && indexUnsafe.length === 0,
      summary: Object.freeze({
        createCollection: exists ? 0 : 1,
        collMod: collectionPlan.apply.length,
        createIndexes: indexes.create.length,
        unchangedIndexes: indexes.unchanged.length,
        rebuildIndexes: indexes.rebuildRequired.length,
        dropCandidates: indexes.dropCandidate.length,
        immutableCollectionChanges: collectionPlan.immutable.length,
        unsupported: collectionPlan.unsupported.length + indexUnsupported.length,
        unsafeIndexes: indexUnsafe.length,
      }),
    };

    // The blueprint and schema definition are execution state, not command
    // output. Blueprint.manager may retain SchemaManager -> MongoClient ->
    // ServerSessionPool -> MongoClient, which is intentionally circular.
    //
    // Keep these values available to sync() and programmatic callers while
    // excluding them from JSON, structured command output, and object spreads.
    Object.defineProperties(plan, {
      blueprint: {
        value: blueprint,
        enumerable: false,
        configurable: false,
        writable: false,
      },
      definition: {
        value: definition,
        enumerable: false,
        configurable: false,
        writable: false,
      },
      toJSON: {
        value() {
          return sanitizePlanResult(plan);
        },
        enumerable: false,
        configurable: false,
        writable: false,
      },
    });

    return Object.freeze(plan);
  }

  async sync(definition, options = {}) {
    const manager = options.schemaManager instanceof SchemaManager ? options.schemaManager : this.manager;
    const plan = await this.plan(definition, { ...options, schemaManager: manager });
    const profile = String(options.profile || manager.profile || 'compat').toLowerCase();
    const productionSafe = profile !== 'compat';
    const dryRun = options.dryRun === true
      || options.pretend === true
      || (productionSafe && options.apply !== true);
    if (dryRun) return sanitizePlanResult(plan, { dryRun: true, applied: [] });

    if (plan.collectionOptions.unsupported.length || plan.indexes.unsupported?.length) {
      throw schemaSyncError('Schema contains unsupported collection or index changes.', 'RAWMONGO_SCHEMA_UNSUPPORTED_CHANGE', {
        collectionOptions: plan.collectionOptions.unsupported,
        indexes: plan.indexes.unsupported || [],
      });
    }
    if (plan.collectionOptions.immutable.length) {
      throw schemaSyncError(
        'Schema requires immutable collection-option changes. Generate a reviewed migration instead of recreating data automatically.',
        'RAWMONGO_SCHEMA_RECREATE_REQUIRED',
        { immutable: plan.collectionOptions.immutable },
      );
    }

    const destructive = options.destructive === true;
    if ((options.dropUnknown === true || options.rebuildChanged === true) && !destructive) {
      throw schemaSyncError('--drop-unknown and --rebuild-changed require --destructive.', 'RAWMONGO_SCHEMA_DESTRUCTIVE_FLAG_REQUIRED');
    }
    if (productionSafe && destructive && options.force !== true) {
      throw schemaSyncError('Destructive schema synchronization in enterprise/production profiles requires --force.', 'RAWMONGO_SCHEMA_FORCE_REQUIRED');
    }

    const execute = async (lease = null) => {
      const applied = [];
      lease?.assert?.();

      if (!plan.exists) {
        const created = await manager.ensureCollection(plan.collection, {
          ...options,
          ...plan.blueprint.collectionOptions,
        });
        applied.push({ action: created ? 'create-collection' : 'collection-exists', collection: plan.collection });
        const createdIndexes = await plan.blueprint.build({
          ...options,
          manager,
          dryRun: false,
          failFast: true,
        });
        for (const specification of createdIndexes) applied.push({ action: 'create-index', index: specification.options.name });
      } else {
        const collMod = Object.fromEntries(plan.collectionOptions.apply.map((entry) => [entry.key, entry.desired]));
        if (Object.keys(collMod).length) {
          await manager.collMod(plan.collection, collMod, options);
          applied.push({ action: 'collMod', changes: stableClone(collMod) });
        }
        const indexResult = await manager.syncIndexes(plan.collection, plan.blueprint, {
          ...options,
          apply: true,
          dryRun: false,
          rebuildChanged: destructive && options.rebuildChanged === true,
          dropChanged: destructive && options.rebuildChanged === true,
          dropUnknown: destructive && options.dropUnknown === true,
          failFast: true,
        });
        applied.push(...(indexResult.applied || []));
      }

      lease?.assert?.();
      return sanitizePlanResult(plan, {
        dryRun: false,
        applied,
        lock: lease?.snapshot?.() || null,
      });
    };

    if (options.lock === false) return await execute(null);
    return await this.withLock(plan.collection, execute, { ...options, schemaManager: manager });
  }

  async withLock(collection, callback, options = {}) {
    const manager = options.schemaManager instanceof SchemaManager ? options.schemaManager : this.manager;
    const migrator = new Migrator(this.target || manager.target, {
      dbName: options.dbName || options.database || manager.dbName,
      lockCollection: options.lockCollection || this.lockCollection,
      lockName: options.lockName || `schema:${options.connection || 'default'}:${collection}`,
      logger: this.logger,
    });
    try {
      await migrator.lockRepo().createIndex({ name: 1 }, { unique: true, name: 'schema_sync_lock_name' });
    } catch (error) {
      if (!isCompatibleIndexConflict(error)) throw error;
    }
    const lease = await migrator.acquireLock({
      ...options,
      lockTtlMS: options.lockTtlMS || options.lockTtlMs || 60_000,
      lockHeartbeatMS: options.lockHeartbeatMS || options.lockHeartbeatMs || 20_000,
      lockWaitMS: options.lockWaitMS || options.lockWaitMs || 0,
    });
    try { return await callback(lease); }
    finally { await lease.release(); }
  }
}

function compareCollectionOptions(current, desired, exists) {
  const apply = [];
  const unchanged = [];
  const immutable = [];
  const unsupported = [];
  if (!exists) {
    return Object.freeze({
      current: Object.freeze(stableClone(current)),
      desired: Object.freeze(stableClone(desired)),
      apply: Object.freeze([]),
      unchanged: Object.freeze([]),
      immutable: Object.freeze([]),
      unsupported: Object.freeze([]),
    });
  }

  for (const [key, desiredValue] of Object.entries(desired || {})) {
    const currentValue = current?.[key];
    if (canonicalComparable(currentValue) === canonicalComparable(desiredValue)) {
      unchanged.push({ key, current: stableClone(currentValue), desired: stableClone(desiredValue) });
      continue;
    }
    if (COLL_MOD_KEYS.includes(key)) {
      apply.push({ key, current: stableClone(currentValue), desired: stableClone(desiredValue), action: 'collMod' });
      continue;
    }
    if (IMMUTABLE_COLLECTION_KEYS.includes(key)) {
      immutable.push({ key, current: stableClone(currentValue), desired: stableClone(desiredValue), reason: 'MongoDB requires collection recreation or a specialized migration.' });
      continue;
    }
    unsupported.push({ key, current: stableClone(currentValue), desired: stableClone(desiredValue), reason: 'RawMongo schema synchronization does not automatically apply this option.' });
  }

  return Object.freeze({
    current: Object.freeze(stableClone(current)),
    desired: Object.freeze(stableClone(desired)),
    apply: Object.freeze(apply.map(Object.freeze)),
    unchanged: Object.freeze(unchanged.map(Object.freeze)),
    immutable: Object.freeze(immutable.map(Object.freeze)),
    unsupported: Object.freeze(unsupported.map(Object.freeze)),
  });
}

function emptyIndexPlan(collection, blueprint) {
  const create = blueprint.export();
  return Object.freeze({
    collection,
    create: Object.freeze(create),
    unchanged: Object.freeze([]),
    rebuildRequired: Object.freeze([]),
    changed: Object.freeze([]),
    dropCandidate: Object.freeze([]),
    drop: Object.freeze([]),
    unsafe: Object.freeze([]),
    unsupported: Object.freeze([]),
  });
}

function sanitizePlanResult(plan, additions = {}) {
  return Object.freeze({
    ok: plan.ok,
    schema: plan.schema,
    source: plan.source,
    sourceChecksum: plan.sourceChecksum,
    collection: plan.collection,
    connection: plan.connection,
    database: plan.database,
    exists: plan.exists,
    createCollection: plan.createCollection,
    collectionOptions: plan.collectionOptions,
    indexes: plan.indexes,
    destructive: plan.destructive,
    safe: plan.safe,
    summary: plan.summary,
    ...additions,
  });
}

function isCompatibleIndexConflict(error) {
  const code = Number(error?.mongoCode ?? error?.code);
  return [68, 85, 86].includes(code)
    || /IndexAlreadyExists|IndexOptionsConflict|IndexKeySpecsConflict/i.test(String(error?.message || error || ''));
}

function isNamespaceMissing(error) {
  return Number(error?.mongoCode ?? error?.code) === 26
    || /ns not found|namespace not found|NamespaceNotFound/i.test(String(error?.message || error || ''));
}
function schemaSyncError(message, code, details = {}) {
  const error = generationError(message, code, details);
  error.name = 'RawMongoSchemaSyncError';
  return error;
}

export default SchemaSynchronizer;
