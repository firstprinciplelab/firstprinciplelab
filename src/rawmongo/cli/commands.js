'use strict';

import { Migrator } from '../migration/migrator.js';
import { SchemaManager } from '../migration/schema.js';
import { MigrationGenerator } from '../generation/MigrationGenerator.js';
import { SchemaGenerator } from '../generation/SchemaGenerator.js';
import { SchemaLoader } from '../schema/SchemaLoader.js';
import { SchemaSynchronizer } from '../schema/SchemaSynchronizer.js';
import { RawMongoDoctorCommand } from './doctor.js';
import { RawMongoTypeGenerator } from '../orm/type-generator.js';
import {
  booleanOption,
  optionValue,
  relativeUnix,
  resolveProjectRoot,
  safeResolve,
} from '../generation/support.js';

function jsonLog(io, value, options = {}) {
  if (options.quiet === true || machineOutput(options) || !io || typeof io.log !== 'function') return;
  io.log(JSON.stringify(value, null, 2));
}

function machineOutput(options = {}) {
  const format = String(optionValue(options, 'format') || '').toLowerCase();
  return booleanOption(options, ['json', 'jsonl'], false) || ['json', 'jsonl'].includes(format);
}

function human(io, method, message, options = {}) {
  if (options.quiet === true || machineOutput(options)) return;
  const target = typeof io?.[method] === 'function' ? io[method].bind(io) : io?.log?.bind(io);
  target?.(message);
}

function commandMetadata(instance, metadata) {
  Object.assign(instance, {
    boot: metadata.boot,
    invocation: metadata.invocation || 'object-io',
    processMode: metadata.processMode || 'finite',
    allowTransportStart: false,
    allowTransportAutoStart: false,
    allowBackgroundStart: false,
    allowBackgroundAutoStart: false,
    requires: metadata.requires || [],
    optional: metadata.optional || ['logger'],
    destructive: metadata.destructive === true,
  });
}

/**
 * Shared zero-dependency command base. It deliberately accepts either a client,
 * an async client factory, or a RawNode application/container.
 */
export class RawMongoCommand {
  constructor(clientOrResolver = null, options = {}) {
    this.clientOrResolver = clientOrResolver;
    this.options = { ...options };
  }

  root(args = {}) {
    return resolveProjectRoot(this.clientOrResolver, { ...this.options, ...args });
  }

  async resolveClient(args = {}) {
    const source = this.clientOrResolver;
    if (typeof source === 'function') return await source(args);
    if (source?.db && source?.executeCommand) return source;

    const connectionName = optionValue(args, 'connection', 'connectionName', 'connection-name');
    if (connectionName) {
      for (const key of ['mongo', 'rawmongo', 'database']) {
        const manager = safeResolve(source, key, null);
        try {
          const state = manager?.connection?.(connectionName);
          const client = typeof state?.client === 'function' ? await state.client() : state?.client;
          if (client?.db && client?.executeCommand) return client;
          if (state?.db && state?.executeCommand) return state;
        } catch {}
      }
    }

    for (const key of [
      'mongoClient',
      'database.client',
      'rawmongo.client',
      'rawmongo',
      'mongo',
      'database',
    ]) {
      const value = safeResolve(source, key, null);
      if (value?.db && value?.executeCommand) return value;
      const client = typeof value?.client === 'function' ? await value.client() : value?.client;
      if (client?.db && client?.executeCommand) return client;
    }

    return source?.client?.db ? source.client : null;
  }

  async migrator(args = {}) {
    if (args.migrator) return args.migrator;
    if (typeof this.options.migratorFactory === 'function') {
      return await this.options.migratorFactory(await this.resolveClient(args), args, this);
    }
    const client = await this.resolveClient(args);
    if (!client) throw new Error(`${this.constructor.name}: no RawMongo client is available.`);
    return new Migrator(client, {
      ...this.options.migrator,
      ...args,
      path: optionValue(args, 'path', 'migrationsPath', 'migrations-path') || this.options.migrationsPath || this.options.migrator?.path,
      dbName: optionValue(args, 'dbName', 'db-name', 'database') || this.options.dbName || this.options.migrator?.dbName,
    });
  }

  async schema(args = {}) {
    if (args.schemaManager instanceof SchemaManager) return args.schemaManager;
    if (args.schema instanceof SchemaManager) return args.schema;
    if (typeof this.options.schemaFactory === 'function') {
      return await this.options.schemaFactory(await this.resolveClient(args), args, this);
    }
    const client = await this.resolveClient(args);
    if (!client) throw new Error(`${this.constructor.name}: no RawMongo client is available.`);
    return new SchemaManager(client, {
      ...this.options.schema,
      ...args,
      dbName: optionValue(args, 'dbName', 'db-name', 'database') || this.options.dbName || this.options.schema?.dbName,
    });
  }

  schemaLoader(args = {}) {
    if (args.schemaLoader instanceof SchemaLoader) return args.schemaLoader;
    const configured = safeResolve(this.clientOrResolver, 'rawmongo.schema.loader', null);
    if (configured instanceof SchemaLoader && !optionValue(args, 'path', 'schemasPath', 'schemas-path')) return configured;
    return new SchemaLoader(this.clientOrResolver, {
      ...this.options.schemaDefinitions,
      ...args,
      root: this.root(args),
      path: optionValue(args, 'path', 'schemasPath', 'schemas-path') || this.options.schemasPath || this.options.schemaDefinitions?.path,
    });
  }

  migrationGenerator(args = {}) {
    const configured = safeResolve(this.clientOrResolver, 'rawmongo.generation.migrations', null);
    if (configured instanceof MigrationGenerator && !optionValue(args, 'path', 'migrationsPath', 'migrations-path')) return configured;
    return new MigrationGenerator(this.clientOrResolver, {
      ...this.options.generation,
      ...args,
      root: this.root(args),
      path: optionValue(args, 'path', 'migrationsPath', 'migrations-path') || this.options.migrationsPath,
      schemasPath: optionValue(args, 'schemasPath', 'schemas-path') || this.options.schemasPath,
      schemaLoader: this.schemaLoader({ ...args, path: optionValue(args, 'schemasPath', 'schemas-path') || this.options.schemasPath }),
    });
  }

  schemaGenerator(args = {}) {
    const configured = safeResolve(this.clientOrResolver, 'rawmongo.generation.schemas', null);
    if (configured instanceof SchemaGenerator && !optionValue(args, 'path', 'schemasPath', 'schemas-path')) return configured;
    return new SchemaGenerator(this.clientOrResolver, {
      ...this.options.generation,
      ...args,
      root: this.root(args),
      path: optionValue(args, 'path', 'schemasPath', 'schemas-path') || this.options.schemasPath,
    });
  }

  typeGenerator(args = {}) {
    const configured = safeResolve(this.clientOrResolver, 'rawmongo.types.generator', null);
    if (configured instanceof RawMongoTypeGenerator && !optionValue(args, 'output', 'path')) return configured;
    return new RawMongoTypeGenerator({
      ...(this.options.types || {}),
      root: this.root(args),
      output: optionValue(args, 'output', 'path') || this.options.types?.output,
    });
  }

  async modelDefinitions(args = {}) {
    const direct = args.modelDefinitions || args.modelsInput || this.options.models;
    let values = normalizeModelDefinitions(direct);
    if (!values.length) {
      for (const key of ['rawmongo.models', 'rawmongo.model.registry', 'data.studio', 'data-studio', 'rawmongo.studio']) {
        const service = safeResolve(this.clientOrResolver, key, null);
        if (!service) continue;
        try {
          const listed = typeof service.list === 'function' ? await service.list('model') : service.values?.() || service.models?.();
          values = normalizeModelDefinitions(listed);
          if (values.length) break;
        } catch {}
      }
    }
    const requested = String(optionValue(args, 'models', 'model') || '').split(',').map((entry) => entry.trim()).filter(Boolean);
    if (requested.length) {
      const names = new Set(requested);
      values = values.filter((value) => {
        const definition = value?.definition || value;
        const name = definition?.id || definition?.modelName || definition?.name || definition?.collection || (typeof value === 'function' ? value.modelName || value.name : null);
        return names.has(String(name));
      });
    }
    return values;
  }
}

export class RawMongoMakeMigrationCommand extends RawMongoCommand {
  constructor(clientOrResolver = null, options = {}) {
    super(clientOrResolver, options);
    this.signature = 'make:migration {name} {--create=} {--table=} {--collection=} {--schema=} {--retarget-schema} {--path=} {--schemas-path=} {--filename=} {--database=} {--connection=} {--lock-timeout-ms=} {--dry-run} {--diff} {--force}';
    this.description = 'Create an immutable, self-contained RawMongo migration.';
    commandMetadata(this, { boot: 'none' });
  }

  async handle(args = {}, io = console) {
    const name = String(optionValue(args, 'name') || '').trim();
    if (!name) throw commandError('make:migration requires a migration name.', 'RAWMONGO_MIGRATION_NAME_REQUIRED');
    const result = await this.migrationGenerator(args).generate(name, args);
    human(io, result.dryRun ? 'info' : 'success', `${result.dryRun ? 'Would create' : 'Migration created'}: ${result.path}`, args);
    return result;
  }
}

export class RawMongoMakeSchemaCommand extends RawMongoCommand {
  constructor(clientOrResolver = null, options = {}) {
    super(clientOrResolver, options);
    this.signature = 'make:schema {name} {--collection=} {--path=} {--connection=} {--database=} {--empty} {--no-timestamps} {--dry-run} {--diff} {--force}';
    this.description = 'Create a MongoDB-native desired-state schema definition.';
    commandMetadata(this, { boot: 'none' });
  }

  async handle(args = {}, io = console) {
    const name = String(optionValue(args, 'name') || '').trim();
    if (!name) throw commandError('make:schema requires a schema name.', 'RAWMONGO_SCHEMA_NAME_REQUIRED');
    const result = await this.schemaGenerator(args).generate(name, args);
    human(io, result.dryRun ? 'info' : 'success', `${result.dryRun ? 'Would create' : 'Schema created'}: ${result.path}`, args);
    return result;
  }
}

export class RawMongoMigrateCommand extends RawMongoCommand {
  constructor(clientOrResolver = null, options = {}) {
    super(clientOrResolver, options);
    this.signature = 'mongo:migrate {--path=} {--database=} {--connection=} {--dry-run} {--force}';
    this.description = 'Run pending RawMongo migrations under a renewable fenced lease.';
    commandMetadata(this, { boot: 'application', requires: ['mongo'] });
  }

  async handle(args = {}, io = console) {
    const migrator = await this.migrator(args);
    const result = await migrator.run({
      ...args,
      dryRun: booleanOption(args, ['dryRun', 'dry-run', 'pretend'], false),
      pretend: booleanOption(args, ['pretend', 'dryRun', 'dry-run'], false),
      force: booleanOption(args, ['force'], false),
    });
    jsonLog(io, result, args);
    return result;
  }
}

export class RawMongoRollbackCommand extends RawMongoCommand {
  constructor(clientOrResolver = null, options = {}) {
    super(clientOrResolver, options);
    this.signature = 'mongo:rollback {--step=1} {--path=} {--database=} {--connection=} {--force}';
    this.description = 'Rollback one or more RawMongo migration batches under a fenced lease.';
    commandMetadata(this, { boot: 'application', requires: ['mongo'], destructive: true });
  }

  async handle(args = {}, io = console) {
    const migrator = await this.migrator(args);
    const step = Math.max(1, Number(optionValue(args, 'step', 'steps') || 1) || 1);
    const result = await migrator.rollback({ ...args, step, steps: step });
    jsonLog(io, result, args);
    return result;
  }
}

export class RawMongoRefreshCommand extends RawMongoCommand {
  constructor(clientOrResolver = null, options = {}) {
    super(clientOrResolver, options);
    this.signature = 'mongo:refresh {--path=} {--database=} {--connection=} {--force}';
    this.description = 'Rollback all migrations and run them again.';
    commandMetadata(this, { boot: 'application', requires: ['mongo'], destructive: true });
  }

  async handle(args = {}, io = console) {
    const migrator = await this.migrator(args);
    const result = await migrator.refresh(args);
    jsonLog(io, result, args);
    return result;
  }
}

export class RawMongoMigrationStatusCommand extends RawMongoCommand {
  constructor(clientOrResolver = null, options = {}) {
    super(clientOrResolver, options);
    this.signature = 'mongo:migrate:status {--path=} {--database=} {--connection=}';
    this.description = 'Show applied, pending, failed, and checksum-diverged migrations.';
    commandMetadata(this, { boot: 'application', requires: ['mongo'] });
  }

  async handle(args = {}, io = console) {
    const migrator = await this.migrator(args);
    const result = await migrator.status();
    jsonLog(io, result, args);
    return result;
  }
}

export class RawMongoMigrationValidateCommand extends RawMongoCommand {
  constructor(clientOrResolver = null, options = {}) {
    super(clientOrResolver, options);
    this.signature = 'mongo:migrate:validate {--path=} {--database=} {--connection=} {--strict}';
    this.description = 'Validate applied migration checksums against the current source files.';
    commandMetadata(this, { boot: 'application', requires: ['mongo'] });
  }

  async handle(args = {}, io = console) {
    const migrator = await this.migrator(args);
    const result = await migrator.validateChecksums({ ...args, throw: booleanOption(args, ['strict'], false) });
    jsonLog(io, result, args);
    return result;
  }
}

export class RawMongoSchemaListCommand extends RawMongoCommand {
  constructor(clientOrResolver = null, options = {}) {
    super(clientOrResolver, options);
    this.signature = 'mongo:schema:list {--path=} {--recursive} {--no-recursive}';
    this.description = 'List trusted application RawMongo schema definitions without connecting to MongoDB.';
    commandMetadata(this, { boot: 'none' });
  }

  async handle(args = {}, io = console) {
    const loader = this.schemaLoader(args);
    const files = await loader.list({ recursive: !booleanOption(args, ['noRecursive', 'no-recursive'], false) });
    const schemas = [];
    for (const file of files) {
      const definition = await loader.load(file);
      schemas.push({
        id: definition.id,
        collection: definition.collection,
        connection: definition.connection,
        database: definition.database,
        path: definition.relativePath,
        checksum: definition.checksum,
      });
    }
    const result = Object.freeze({ ok: true, directory: relativeUnix(loader.root, loader.directory), count: schemas.length, schemas: Object.freeze(schemas.map(Object.freeze)) });
    if (!machineOutput(args) && args.quiet !== true) {
      if (schemas.length && typeof io?.table === 'function') {
        io.table([
          ['Schema', 'Collection', 'Connection', 'Database', 'Path'],
          ...schemas.map((entry) => [
            entry.id,
            entry.collection,
            entry.connection || 'default',
            entry.database || 'default',
            entry.path,
          ]),
        ]);
      } else human(io, 'info', 'No RawMongo schema definitions found.', args);
    }
    return result;
  }
}

export class RawMongoSchemaValidateCommand extends RawMongoCommand {
  constructor(clientOrResolver = null, options = {}) {
    super(clientOrResolver, options);
    this.signature = 'mongo:schema:validate {schema?} {--path=} {--strict}';
    this.description = 'Validate schema modules, collection targets, options, and index identities without connecting to MongoDB.';
    commandMetadata(this, { boot: 'none' });
  }

  async handle(args = {}, io = console) {
    const reference = optionValue(args, 'schema') || null;
    const result = await this.schemaLoader(args).validate(reference, {
      ...args,
      throwOnError: booleanOption(args, ['strict'], false),
    });
    human(io, result.ok ? 'success' : 'error', result.ok
      ? `Validated ${result.count} RawMongo schema definition(s).`
      : `Schema validation failed with ${result.summary.errors} error(s).`, args);
    if (!result.ok) process.exitCode = 1;
    return result;
  }
}

export class RawMongoSchemaInspectCommand extends RawMongoCommand {
  constructor(clientOrResolver = null, options = {}) {
    super(clientOrResolver, options);
    this.signature = 'mongo:schema:inspect {collection?} {--schema=} {--path=} {--database=} {--connection=}';
    this.description = 'Inspect a live MongoDB collection, options, validators, and indexes.';
    commandMetadata(this, { boot: 'application', requires: ['mongo'] });
  }

  async handle(args = {}, io = console) {
    const reference = optionValue(args, 'schema');
    const definition = reference ? await this.schemaLoader(args).load(reference, args) : null;
    const collection = String(optionValue(args, 'collection') || definition?.collection || '').trim();
    if (!collection) throw commandError('mongo:schema:inspect requires {collection} or --schema=.', 'RAWMONGO_SCHEMA_COLLECTION_REQUIRED');
    const effective = withDefinitionTarget(args, definition);
    const schema = await this.schema(effective);
    const result = await schema.inspect(collection, effective);
    const output = Object.freeze({
      ok: true,
      schema: definition?.id || null,
      source: definition?.relativePath || null,
      ...result,
    });
    jsonLog(io, output, args);
    return output;
  }
}

export class RawMongoSchemaPlanCommand extends RawMongoCommand {
  constructor(clientOrResolver = null, options = {}) {
    super(clientOrResolver, options);
    this.signature = 'mongo:schema:plan {collection?} {--schema=} {--path=} {--database=} {--connection=} {--strict}';
    this.description = 'Compare a desired-state schema with MongoDB without mutating the database.';
    commandMetadata(this, { boot: 'application', requires: ['mongo'] });
  }

  async handle(args = {}, io = console) {
    const collection = String(optionValue(args, 'collection', 'name') || '').trim();
    const blueprint = args.blueprint || args.callback;

    if (blueprint) {
      if (!collection) throw commandError('mongo:schema:plan requires a collection name with programmatic args.blueprint.', 'RAWMONGO_SCHEMA_COLLECTION_REQUIRED');
      const schema = await this.schema(args);
      const result = await schema.diff(collection, blueprint, { ...args, dryRun: true, destructive: false });
      jsonLog(io, result, args);
      return result;
    }

    const reference = optionValue(args, 'schema') || collection;
    if (!reference) throw commandError('mongo:schema:plan requires {collection} or --schema=.', 'RAWMONGO_SCHEMA_REFERENCE_REQUIRED');
    const definition = await this.schemaLoader(args).load(reference, { ...args, collection: collection || undefined });
    const effective = withDefinitionTarget(args, definition);
    const targetedSchema = await this.schema(effective);
    const synchronizer = new SchemaSynchronizer(await this.resolveClient(effective), {
      ...effective,
      schemaManager: targetedSchema,
      dbName: optionValue(effective, 'dbName', 'db-name', 'database') || targetedSchema.dbName,
      logger: this.options.logger,
    });
    const result = await synchronizer.plan(definition, effective);
    if (booleanOption(args, ['strict'], false) && (!result.ok || result.destructive.length)) {
      throw commandError('Schema plan contains unsupported or destructive changes.', 'RAWMONGO_SCHEMA_PLAN_STRICT_FAILED', { result });
    }
    jsonLog(io, result, args);
    return result;
  }
}

export class RawMongoSchemaSyncCommand extends RawMongoCommand {
  constructor(clientOrResolver = null, options = {}) {
    super(clientOrResolver, options);
    this.signature = 'mongo:schema:sync {collection?} {--schema=} {--path=} {--database=} {--connection=} {--apply} {--dry-run} {--destructive} {--drop-unknown} {--rebuild-changed} {--force} {--no-lock}';
    this.description = 'Apply safe desired-state changes under a fenced lease; destructive index actions remain explicit.';
    commandMetadata(this, { boot: 'application', requires: ['mongo'] });
  }

  async handle(args = {}, io = console) {
    const collection = String(optionValue(args, 'collection', 'name') || '').trim();
    const blueprint = args.blueprint || args.callback;

    if (blueprint) {
      if (!collection) throw commandError('mongo:schema:sync requires a collection name with programmatic args.blueprint.', 'RAWMONGO_SCHEMA_COLLECTION_REQUIRED');
      const schema = await this.schema(args);
      const result = await schema.syncIndexes(collection, blueprint, {
        ...args,
        apply: booleanOption(args, ['apply'], false),
        dryRun: booleanOption(args, ['dryRun', 'dry-run', 'pretend'], false),
        destructive: booleanOption(args, ['destructive'], false),
        dropUnknown: booleanOption(args, ['dropUnknown', 'drop-unknown'], false),
        rebuildChanged: booleanOption(args, ['rebuildChanged', 'rebuild-changed'], false),
      });
      jsonLog(io, result, args);
      return result;
    }

    const reference = optionValue(args, 'schema') || collection;
    if (!reference) throw commandError('mongo:schema:sync requires {collection} or --schema=.', 'RAWMONGO_SCHEMA_REFERENCE_REQUIRED');
    const definition = await this.schemaLoader(args).load(reference, { ...args, collection: collection || undefined });
    const effective = withDefinitionTarget(args, definition);
    const targetedSchema = await this.schema(effective);
    const client = await this.resolveClient(effective);
    const synchronizer = new SchemaSynchronizer(client, {
      ...effective,
      schemaManager: targetedSchema,
      dbName: optionValue(effective, 'dbName', 'db-name', 'database') || targetedSchema.dbName,
      logger: this.options.logger,
    });
    const result = await synchronizer.sync(definition, {
      ...effective,
      apply: booleanOption(args, ['apply'], false),
      dryRun: booleanOption(args, ['dryRun', 'dry-run', 'pretend'], false),
      destructive: booleanOption(args, ['destructive'], false),
      dropUnknown: booleanOption(args, ['dropUnknown', 'drop-unknown'], false),
      rebuildChanged: booleanOption(args, ['rebuildChanged', 'rebuild-changed'], false),
      force: booleanOption(args, ['force'], false),
      lock: !booleanOption(args, ['noLock', 'no-lock'], false),
    });
    human(io, result.dryRun ? 'info' : 'success', result.dryRun
      ? `Schema plan prepared for [${result.collection}]; no changes were applied.`
      : `Schema synchronized: ${result.collection} (${result.applied.length} action(s)).`, args);
    return result;
  }
}

export class RawMongoHealthCommand extends RawMongoCommand {
  constructor(clientOrResolver = null, options = {}) {
    super(clientOrResolver, options);
    this.signature = 'mongo:health {--deep} {--timeout-ms=2000}';
    this.description = 'Inspect RawMongo liveness, readiness, deep connectivity, topology, and pool saturation.';
    commandMetadata(this, { boot: 'application', requires: [] });
  }
  async handle(args = {}, io = console) {
    const client = await this.resolveClient(args);
    if (!client) throw commandError('mongo:health requires a RawMongo client.', 'RAWMONGO_CLIENT_REQUIRED');
    const result = await client.health({
      readiness: true,
      deep: booleanOption(args, ['deep'], false),
      ping: booleanOption(args, ['deep'], false),
      timeoutMS: Math.max(1, Number(optionValue(args, 'timeoutMS', 'timeout-ms', 'timeout') || 2_000)),
      signal: args.signal,
    });
    jsonLog(io, result, args);
    if (result?.ok === false && args.setExitCode !== false) process.exitCode = 1;
    return result;
  }
}

export class RawMongoAuditVerifyCommand extends RawMongoCommand {
  constructor(clientOrResolver = null, options = {}) {
    super(clientOrResolver, options);
    this.signature = 'mongo:audit:verify {--stream=} {--limit=} {--strict}';
    this.description = 'Verify the cryptographic continuity of a configured tamper-evident RawMongo audit stream.';
    commandMetadata(this, { boot: 'application', requires: [] });
  }
  async handle(args = {}, io = console) {
    const ledger = args.ledger
      || safeResolve(this.clientOrResolver, 'rawmongo.audit.ledger', null)
      || safeResolve(this.clientOrResolver, 'mongo.audit.ledger', null);
    if (!ledger?.verify) throw commandError('mongo:audit:verify requires the rawmongo.audit.ledger service and an audit key.', 'RAWMONGO_AUDIT_LEDGER_REQUIRED');
    const rawLimit = optionValue(args, 'limit');
    const result = await ledger.verify({
      stream: optionValue(args, 'stream'),
      limit: rawLimit == null ? undefined : Math.max(1, Number(rawLimit) || 1),
      throw: booleanOption(args, ['strict'], false),
      session: args.session,
    });
    jsonLog(io, result, args);
    if (result?.ok === false && args.setExitCode !== false) process.exitCode = 1;
    return result;
  }
}

export class RawMongoOutboxStatusCommand extends RawMongoCommand {
  constructor(clientOrResolver = null, options = {}) {
    super(clientOrResolver, options);
    this.signature = 'mongo:outbox:status {--database=} {--collection=rawmongo_outbox}';
    this.description = 'Inspect bounded transactional-outbox backlog, processing leases, retries, deliveries, and dead letters.';
    commandMetadata(this, { boot: 'application', requires: [] });
  }
  async handle(args = {}, io = console) {
    const client = await this.resolveClient(args);
    if (!client) throw commandError('mongo:outbox:status requires a RawMongo client.', 'RAWMONGO_CLIENT_REQUIRED');
    const dbName = optionValue(args, 'database', 'dbName', 'db-name') || client.s?.defaultDb;
    const collectionName = optionValue(args, 'collection') || this.options.outboxCollection || 'rawmongo_outbox';
    const collection = client.db(dbName).collection(collectionName);
    const statuses = ['pending', 'retry', 'processing', 'delivered', 'dead-letter'];
    const counts = Object.fromEntries(await Promise.all(statuses.map(async (status) => [status, await collection.countDocuments({ status }, { maxTimeMS: Number(optionValue(args, 'maxTimeMS', 'max-time-ms') || 2_000) })])));
    const oldest = await collection.findOne({ status: { $in: ['pending', 'retry', 'processing'] } }, { sort: { next_attempt_at: 1, created_at: 1 }, projection: { _id: 1, event: 1, status: 1, attempts: 1, next_attempt_at: 1, lease_expires_at: 1, created_at: 1 } });
    const result = Object.freeze({ ok: true, database: dbName, collection: collectionName, counts: Object.freeze(counts), backlog: counts.pending + counts.retry + counts.processing, oldest: oldest || null });
    jsonLog(io, result, args);
    return result;
  }
}

export class RawMongoTypesCommand extends RawMongoCommand {
  constructor(clientOrResolver = null, options = {}) {
    super(clientOrResolver, options);
    this.signature = 'mongo:types {--output=types/rawmongo-models.d.ts} {--models=} {--dry-run} {--force}';
    this.description = 'Generate deterministic model-aware TypeScript declarations from compiled RawMongo definitions.';
    commandMetadata(this, { boot: 'application', requires: [] });
  }

  async handle(args = {}, io = console) {
    const models = await this.modelDefinitions(args);
    if (!models.length) throw commandError(
      'mongo:types found no model definitions. Register models with Data Studio, rawmongo.models, or pass args.modelDefinitions.',
      'RAWMONGO_TYPE_MODELS_REQUIRED',
    );
    const result = await this.typeGenerator(args).write(models, {
      ...args,
      output: optionValue(args, 'output', 'path') || this.options.types?.output,
      dryRun: booleanOption(args, ['dryRun', 'dry-run'], false),
      force: booleanOption(args, ['force'], false),
    });
    human(io, result.written ? 'success' : 'info', result.written
      ? `RawMongo model declarations written: ${relativeUnix(this.root(args), result.output)}`
      : result.dryRun
        ? `RawMongo model declarations planned: ${relativeUnix(this.root(args), result.output)}`
        : 'RawMongo model declarations are already current.', args);
    return result;
  }
}

export class RawMongoMetricsCommand extends RawMongoCommand {
  constructor(clientOrResolver = null, options = {}) {
    super(clientOrResolver, options);
    this.signature = 'mongo:metrics {--prometheus}';
    this.description = 'Inspect bounded RawMongo metrics or render Prometheus exposition text.';
    commandMetadata(this, { boot: 'application', requires: [] });
  }
  async handle(args = {}, io = console) {
    const client = await this.resolveClient(args);
    if (!client) throw commandError('mongo:metrics requires a RawMongo client.', 'RAWMONGO_CLIENT_REQUIRED');
    const prometheus = booleanOption(args, ['prometheus'], false);
    const result = prometheus ? client.exportPrometheus?.() || client.metricsCollector?.prometheus?.() : client.metrics?.() || client.metricsCollector?.snapshot?.();
    if (!machineOutput(args) && args.quiet !== true && io?.log) io.log(typeof result === 'string' ? result : JSON.stringify(result, null, 2));
    return result;
  }
}

export class RawMongoFlightCommand extends RawMongoCommand {
  constructor(clientOrResolver = null, options = {}) {
    super(clientOrResolver, options);
    this.signature = 'mongo:flight {--limit=100} {--kind=}';
    this.description = 'Inspect the bounded, redacted RawMongo operation flight recorder.';
    commandMetadata(this, { boot: 'application', requires: [] });
  }
  async handle(args = {}, io = console) {
    const client = await this.resolveClient(args);
    if (!client) throw commandError('mongo:flight requires a RawMongo client.', 'RAWMONGO_CLIENT_REQUIRED');
    const result = client.flight?.({
      limit: Number(optionValue(args, 'limit') || 100),
      kind: optionValue(args, 'kind'),
      since: Number(optionValue(args, 'since') || 0) || undefined,
    }) || client.flightRecorder?.snapshot?.({ limit: Number(optionValue(args, 'limit') || 100) });
    jsonLog(io, result, args);
    return result;
  }
}

export class RawMongoTracesCommand extends RawMongoCommand {
  constructor(clientOrResolver = null, options = {}) {
    super(clientOrResolver, options);
    this.signature = 'mongo:traces {--limit=100}';
    this.description = 'Inspect bounded RawMongo tracing state and recently completed spans.';
    commandMetadata(this, { boot: 'application', requires: [] });
  }
  async handle(args = {}, io = console) {
    const client = await this.resolveClient(args);
    if (!client) throw commandError('mongo:traces requires a RawMongo client.', 'RAWMONGO_CLIENT_REQUIRED');
    const snapshot = client.traces?.() || client.tracer?.snapshot?.() || null;
    const limit = Math.max(1, Number(optionValue(args, 'limit') || 100));
    const result = snapshot?.finished && Array.isArray(snapshot.finished)
      ? { ...snapshot, finished: snapshot.finished.slice(-limit) }
      : snapshot;
    jsonLog(io, result, args);
    return result;
  }
}

export class RawMongoResourcesCommand extends RawMongoCommand {
  constructor(clientOrResolver = null, options = {}) {
    super(clientOrResolver, options);
    this.signature = 'mongo:resources';
    this.description = 'Inspect hierarchical RawMongo byte budgets and unreleased reservations.';
    commandMetadata(this, { boot: 'application', requires: [] });
  }
  async handle(args = {}, io = console) {
    const client = await this.resolveClient(args);
    if (!client) throw commandError('mongo:resources requires a RawMongo client.', 'RAWMONGO_CLIENT_REQUIRED');
    const result = client.resourceBudgets?.snapshot?.() || client.diagnostics?.().resources || null;
    jsonLog(io, result, args);
    return result;
  }
}

export class RawMongoConnectionsCommand extends RawMongoCommand {
  constructor(clientOrResolver = null, options = {}) {
    super(clientOrResolver, options);
    this.signature = 'mongo:connections';
    this.description = 'Inspect application-scoped named RawMongo connections and factories.';
    commandMetadata(this, { boot: 'application', requires: [] });
  }
  async handle(args = {}, io = console) {
    const source = this.clientOrResolver;
    const manager = safeResolve(source, 'rawmongo.manager', null)
      || safeResolve(source, 'database.manager', null)
      || source?.manager
      || null;
    const client = await this.resolveClient(args);
    const result = Object.freeze({
      manager: manager?.snapshot?.() || null,
      current: client?.diagnostics?.() || null,
    });
    jsonLog(io, result, args);
    return result;
  }
}

export class RawMongoDescriptorsCommand extends RawMongoCommand {
  constructor(clientOrResolver = null, options = {}) {
    super(clientOrResolver, options);
    this.signature = 'mongo:descriptors';
    this.description = 'Inspect the frozen command semantics registry used for routing, retries, sessions, caching and redaction.';
    commandMetadata(this, { boot: 'application', requires: [] });
  }
  async handle(args = {}, io = console) {
    const client = await this.resolveClient(args);
    if (!client) throw commandError('mongo:descriptors requires a RawMongo client.', 'RAWMONGO_CLIENT_REQUIRED');
    const result = client.commandDescriptors?.snapshot?.() || null;
    jsonLog(io, result, args);
    return result;
  }
}

export function createRawMongoCommands(clientOrResolver = null, options = {}) {
  return [
    new RawMongoDoctorCommand(clientOrResolver, options),
    new RawMongoHealthCommand(clientOrResolver, options),
    new RawMongoAuditVerifyCommand(clientOrResolver, options),
    new RawMongoOutboxStatusCommand(clientOrResolver, options),
    new RawMongoConnectionsCommand(clientOrResolver, options),
    new RawMongoMetricsCommand(clientOrResolver, options),
    new RawMongoFlightCommand(clientOrResolver, options),
    new RawMongoTracesCommand(clientOrResolver, options),
    new RawMongoResourcesCommand(clientOrResolver, options),
    new RawMongoDescriptorsCommand(clientOrResolver, options),
    new RawMongoTypesCommand(clientOrResolver, options),
    new RawMongoMakeMigrationCommand(clientOrResolver, options),
    new RawMongoMakeSchemaCommand(clientOrResolver, options),
    new RawMongoMigrateCommand(clientOrResolver, options),
    new RawMongoRollbackCommand(clientOrResolver, options),
    new RawMongoRefreshCommand(clientOrResolver, options),
    new RawMongoMigrationStatusCommand(clientOrResolver, options),
    new RawMongoMigrationValidateCommand(clientOrResolver, options),
    new RawMongoSchemaListCommand(clientOrResolver, options),
    new RawMongoSchemaValidateCommand(clientOrResolver, options),
    new RawMongoSchemaInspectCommand(clientOrResolver, options),
    new RawMongoSchemaPlanCommand(clientOrResolver, options),
    new RawMongoSchemaSyncCommand(clientOrResolver, options),
  ];
}

/**
 * RawNode provider adapter. It only relies on common container primitives and
 * therefore does not couple RawMongo to the framework foundation package.
 */
export class RawMongoConsoleServiceProvider {
  static dependencies = ['app'];
  static priority = 30;

  constructor(app, options = {}) {
    this.app = app;
    this.options = options;
  }

  register() {
    const container = this.app?.container || this.app;
    const config = safeResolve(this.app, 'config', null);
    const schemasPath = this.options.schemasPath
      || configValue(config, 'rawmongo.schemas.path')
      || configValue(config, 'rawmongo.schema.path')
      || process.env.MONGO_SCHEMA_PATH
      || 'database/schemas';
    const generation = {
      ...(configValue(config, 'rawmongo.generation', {}) || {}),
      ...(this.options.generation || {}),
    };
    const singleton = (key, factory, command = false) => {
      if (typeof this.app?.singleton === 'function') this.app.singleton(key, factory);
      else if (typeof container?.singleton === 'function') container.singleton(key, factory);
      else if (typeof this.app?.bind === 'function') this.app.bind(key, factory);
      else throw new Error('RawMongoConsoleServiceProvider requires bind() or singleton().');
      if (command) try { container?.tag?.(key, 'console.command'); } catch {}
    };

    singleton('rawmongo.schema.loader', () => new SchemaLoader(this.app, {
      ...this.options.schemaDefinitions,
      root: resolveProjectRoot(this.app, this.options),
      path: this.options.schemaDefinitions?.path || schemasPath,
    }));
    singleton('rawmongo.generation.migrations', () => new MigrationGenerator(this.app, {
      ...generation,
      root: resolveProjectRoot(this.app, this.options),
      path: this.options.migrationsPath || this.options.migrator?.path,
      schemasPath,
      schemaLoader: safeResolve(this.app, 'rawmongo.schema.loader', null),
    }));
    singleton('rawmongo.generation.schemas', () => new SchemaGenerator(this.app, {
      ...generation,
      root: resolveProjectRoot(this.app, this.options),
      path: schemasPath,
    }));

    if (!safeResolve(this.app, 'rawmongo.types.generator', null)) {
      singleton('rawmongo.types.generator', () => new RawMongoTypeGenerator({
        ...(configValue(config, 'rawmongo.types', {}) || {}),
        ...(this.options.types || {}),
        root: resolveProjectRoot(this.app, this.options),
      }));
    }

    const definitions = [
      ['command.mongo.doctor', RawMongoDoctorCommand],
      ['command.mongo.health', RawMongoHealthCommand],
      ['command.mongo.audit.verify', RawMongoAuditVerifyCommand],
      ['command.mongo.outbox.status', RawMongoOutboxStatusCommand],
      ['command.mongo.connections', RawMongoConnectionsCommand],
      ['command.mongo.metrics', RawMongoMetricsCommand],
      ['command.mongo.flight', RawMongoFlightCommand],
      ['command.mongo.traces', RawMongoTracesCommand],
      ['command.mongo.resources', RawMongoResourcesCommand],
      ['command.mongo.descriptors', RawMongoDescriptorsCommand],
      ['command.mongo.types', RawMongoTypesCommand],
      ['command.make.migration', RawMongoMakeMigrationCommand],
      ['command.make.schema', RawMongoMakeSchemaCommand],
      ['command.mongo.migrate', RawMongoMigrateCommand],
      ['command.mongo.rollback', RawMongoRollbackCommand],
      ['command.mongo.refresh', RawMongoRefreshCommand],
      ['command.mongo.migrate.status', RawMongoMigrationStatusCommand],
      ['command.mongo.migrate.validate', RawMongoMigrationValidateCommand],
      ['command.mongo.schema.list', RawMongoSchemaListCommand],
      ['command.mongo.schema.validate', RawMongoSchemaValidateCommand],
      ['command.mongo.schema.inspect', RawMongoSchemaInspectCommand],
      ['command.mongo.schema.plan', RawMongoSchemaPlanCommand],
      ['command.mongo.schema.sync', RawMongoSchemaSyncCommand],
    ];

    for (const [key, Command] of definitions) {
      singleton(key, () => new Command(this.app, this.options), true);
    }
  }
}

function normalizeModelDefinitions(value) {
  if (value == null) return [];
  if (value instanceof Map) return normalizeModelDefinitions([...value.values()]);
  if (Array.isArray(value)) return value.flatMap((entry) => normalizeModelDefinitions(entry));
  if (typeof value === 'string') return [];
  if (typeof value === 'function') return [value];
  if (typeof value === 'object') {
    if (value.definition || value.fields || value.model || value.collection || value.id) return [value];
    return Object.values(value).flatMap((entry) => normalizeModelDefinitions(entry));
  }
  return [];
}

function configValue(config, key, fallback = undefined) {
  try {
    if (typeof config?.get === 'function') {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    }
    const segments = String(key).split('.');
    let value = config;
    for (const segment of segments) value = value?.[segment];
    return value === undefined ? fallback : value;
  } catch { return fallback; }
}

function withDefinitionTarget(args, definition) {
  if (!definition) return { ...args };
  const explicitConnection = optionValue(args, 'connection', 'connectionName', 'connection-name');
  const explicitDatabase = optionValue(args, 'dbName', 'db-name', 'database');
  return {
    ...args,
    connection: explicitConnection || definition.connection || undefined,
    dbName: explicitDatabase || definition.database || undefined,
    database: explicitDatabase || definition.database || undefined,
  };
}

function commandError(message, code, details = {}) {
  const error = new Error(message);
  error.name = 'RawMongoCommandError';
  error.code = code;
  error.details = Object.freeze({ ...details });
  return error;
}
