'use strict';

import { Migrator } from '../migration/migrator.js';
import { SchemaManager } from '../migration/schema.js';

function safeResolve(target, key) {
  try { return target?.resolve?.(key) ?? null; } catch { return null; }
}

function jsonLog(io, value, options = {}) {
  if (options.quiet === true || !io || typeof io.log !== 'function') return;
  io.log(JSON.stringify(value, null, 2));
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

  async resolveClient() {
    const source = this.clientOrResolver;
    if (typeof source === 'function') return await source();
    if (source?.db && source?.executeCommand) return source;

    for (const key of [
      'mongoClient',
      'database.client',
      'rawmongo.client',
      'rawmongo',
      'mongo',
      'database',
    ]) {
      const value = safeResolve(source, key);
      if (value?.db && value?.executeCommand) return value;
      if (value?.client?.db && value?.client?.executeCommand) return value.client;
    }

    return source?.client?.db ? source.client : null;
  }

  async migrator(args = {}) {
    if (args.migrator) return args.migrator;
    if (typeof this.options.migratorFactory === 'function') {
      return await this.options.migratorFactory(await this.resolveClient(), args, this);
    }
    const client = await this.resolveClient();
    if (!client) throw new Error(`${this.constructor.name}: no RawMongo client is available.`);
    return new Migrator(client, {
      ...this.options.migrator,
      ...args,
      path: args.path || args.migrationsPath || this.options.migrationsPath || this.options.migrator?.path,
      dbName: args.dbName || this.options.dbName || this.options.migrator?.dbName,
    });
  }

  async schema(args = {}) {
    if (args.schema) return args.schema;
    if (typeof this.options.schemaFactory === 'function') {
      return await this.options.schemaFactory(await this.resolveClient(), args, this);
    }
    const client = await this.resolveClient();
    if (!client) throw new Error(`${this.constructor.name}: no RawMongo client is available.`);
    return new SchemaManager(client, {
      ...this.options.schema,
      ...args,
      dbName: args.dbName || this.options.dbName || this.options.schema?.dbName,
    });
  }
}

export class RawMongoMigrateCommand extends RawMongoCommand {
  constructor(clientOrResolver = null, options = {}) {
    super(clientOrResolver, options);
    this.signature = 'mongo:migrate';
    this.description = 'Run pending RawMongo migrations under a renewable fenced lease.';
  }

  async handle(args = {}, io = console) {
    const migrator = await this.migrator(args);
    const result = await migrator.run({
      ...args,
      pretend: args.pretend === true || args.dryRun === true,
      force: args.force === true,
    });
    jsonLog(io, result, args);
    return result;
  }
}

export class RawMongoRollbackCommand extends RawMongoCommand {
  constructor(clientOrResolver = null, options = {}) {
    super(clientOrResolver, options);
    this.signature = 'mongo:rollback {--step=1}';
    this.description = 'Rollback one or more RawMongo migration batches under a fenced lease.';
  }

  async handle(args = {}, io = console) {
    const migrator = await this.migrator(args);
    const step = Math.max(1, Number(args.step || args.steps || 1) || 1);
    const result = await migrator.rollback({ ...args, step, steps: step });
    jsonLog(io, result, args);
    return result;
  }
}

export class RawMongoRefreshCommand extends RawMongoCommand {
  constructor(clientOrResolver = null, options = {}) {
    super(clientOrResolver, options);
    this.signature = 'mongo:refresh';
    this.description = 'Rollback all migrations and run them again.';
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
    this.signature = 'mongo:migrate:status';
    this.description = 'Show applied, pending, failed, and checksum-diverged migrations.';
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
    this.signature = 'mongo:migrate:validate';
    this.description = 'Validate applied migration checksums against the current source files.';
  }

  async handle(args = {}, io = console) {
    const migrator = await this.migrator(args);
    const result = await migrator.validateChecksums({ ...args, throwOnMismatch: args.strict === true });
    jsonLog(io, result, args);
    return result;
  }
}

export class RawMongoSchemaPlanCommand extends RawMongoCommand {
  constructor(clientOrResolver = null, options = {}) {
    super(clientOrResolver, options);
    this.signature = 'mongo:schema:plan {collection}';
    this.description = 'Produce a non-destructive RawMongo collection/index synchronization plan.';
  }

  async handle(args = {}, io = console) {
    const collection = String(args.collection || args.name || '').trim();
    if (!collection) throw new Error('mongo:schema:plan requires a collection name.');
    const blueprint = args.blueprint || args.callback;
    if (!blueprint) throw new Error('mongo:schema:plan requires a Blueprint or callback in args.blueprint.');

    const schema = await this.schema(args);
    const result = await schema.diff(collection, blueprint, {
      ...args,
      dryRun: true,
      destructive: false,
    });
    jsonLog(io, result, args);
    return result;
  }
}

export class RawMongoSchemaSyncCommand extends RawMongoCommand {
  constructor(clientOrResolver = null, options = {}) {
    super(clientOrResolver, options);
    this.signature = 'mongo:schema:sync {collection}';
    this.description = 'Apply an explicit RawMongo collection/index plan; destructive actions remain opt-in.';
  }

  async handle(args = {}, io = console) {
    const collection = String(args.collection || args.name || '').trim();
    if (!collection) throw new Error('mongo:schema:sync requires a collection name.');
    const blueprint = args.blueprint || args.callback;
    if (!blueprint) throw new Error('mongo:schema:sync requires a Blueprint or callback in args.blueprint.');

    const schema = await this.schema(args);
    const result = await schema.syncIndexes(collection, blueprint, {
      ...args,
      dryRun: args.dryRun === true || args.pretend === true,
      destructive: args.destructive === true,
    });
    jsonLog(io, result, args);
    return result;
  }
}

export function createRawMongoCommands(clientOrResolver = null, options = {}) {
  return [
    new RawMongoMigrateCommand(clientOrResolver, options),
    new RawMongoRollbackCommand(clientOrResolver, options),
    new RawMongoRefreshCommand(clientOrResolver, options),
    new RawMongoMigrationStatusCommand(clientOrResolver, options),
    new RawMongoMigrationValidateCommand(clientOrResolver, options),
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
    const bind = (key, factory) => {
      if (typeof this.app?.singleton === 'function') this.app.singleton(key, factory);
      else if (typeof container?.singleton === 'function') container.singleton(key, factory);
      else if (typeof this.app?.bind === 'function') this.app.bind(key, factory);
      else throw new Error('RawMongoConsoleServiceProvider requires bind() or singleton().');
      try { container?.tag?.(key, 'console.command'); } catch {}
    };

    const definitions = [
      ['command.mongo.migrate', RawMongoMigrateCommand],
      ['command.mongo.rollback', RawMongoRollbackCommand],
      ['command.mongo.refresh', RawMongoRefreshCommand],
      ['command.mongo.migrate.status', RawMongoMigrationStatusCommand],
      ['command.mongo.migrate.validate', RawMongoMigrationValidateCommand],
      ['command.mongo.schema.plan', RawMongoSchemaPlanCommand],
      ['command.mongo.schema.sync', RawMongoSchemaSyncCommand],
    ];

    for (const [key, Command] of definitions) {
      bind(key, () => new Command(this.app, this.options));
    }
  }
}
