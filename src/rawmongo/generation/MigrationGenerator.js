'use strict';

import path from 'node:path';
import { Blueprint } from '../migration/schema.js';
import { SchemaLoader } from '../schema/SchemaLoader.js';
import { GenerationCoordinator } from './GenerationCoordinator.js';
import { MigrationNameAllocator, migrationClassName } from './MigrationName.js';
import { renderBlueprintStatements, renderSchemaResolver } from './renderers.js';
import {
  assertCollectionName,
  booleanOption,
  generationError,
  normalizePathSegment,
  optionValue,
  snakeCase,
} from './support.js';

export class MigrationGenerator {
  constructor(source = null, options = {}) {
    this.source = source;
    this.options = { ...options };
    this.coordinator = options.coordinator || new GenerationCoordinator(source, {
      ...options,
      allowedRoots: options.allowedRoots || ['database'],
    });
    this.directory = normalizePathSegment(options.path || options.directory || options.migrationsPath || process.env.MONGO_MIGRATIONS_PATH || 'database/migrations');
    this.schemaLoader = options.schemaLoader || new SchemaLoader(source, {
      ...options,
      path: options.schemasPath || options.schemaPath || process.env.MONGO_SCHEMA_PATH || 'database/schemas',
    });
  }

  async prepare(name, options = {}) {
    const slug = normalizeMigrationName(name);
    const schemaReference = optionValue(options, 'schema', 'fromSchema', 'from-schema');
    let definition = options.definition || null;
    if (!definition && schemaReference) definition = await this.schemaLoader.load(schemaReference, options);

    const inferred = inferMigrationTarget(slug);
    const explicitCreate = migrationTargetOption(optionValue(options, 'create'), '--create');
    const explicitTable = migrationTargetOption(optionValue(options, 'table'), '--table');
    const explicitCollection = migrationTargetOption(optionValue(options, 'collection'), '--collection');
    if (explicitCreate && (explicitTable || (explicitCollection && explicitCollection !== explicitCreate))) {
      throw generationError('make:migration cannot combine --create with a different --table/--collection target.', 'RAWMONGO_MIGRATION_TARGET_CONFLICT');
    }
    if (explicitTable && explicitCollection && explicitCollection !== explicitTable) {
      throw generationError('make:migration cannot combine --table with a different --collection target.', 'RAWMONGO_MIGRATION_TARGET_CONFLICT');
    }

    let mode = explicitCreate ? 'create' : explicitTable ? 'table' : inferred.mode;
    let collection = explicitCreate || explicitTable || explicitCollection || inferred.collection || definition?.collection || null;
    if (definition && !mode) mode = 'create';
    else if (!mode && collection) mode = inferred.mode === 'create' ? 'create' : 'table';
    if (definition && !collection) collection = definition.collection;
    if (collection) collection = assertCollectionName(collection);
    if (
      definition?.collection
      && collection
      && definition.collection !== collection
      && !booleanOption(options, ['retargetSchema', 'retarget-schema'], false)
    ) {
      throw generationError(
        `Schema [${definition.id}] targets [${definition.collection}], not [${collection}]. Pass --retarget-schema only after reviewing the generated migration.`,
        'RAWMONGO_MIGRATION_SCHEMA_TARGET_MISMATCH',
        { schema: definition.id, schemaCollection: definition.collection, collection },
      );
    }

    let blueprint = options.blueprint instanceof Blueprint ? options.blueprint : null;
    if (!blueprint && definition?.blueprint) blueprint = await definition.blueprint(null, { generation: true });
    if (!blueprint && typeof options.define === 'function' && collection) {
      blueprint = new Blueprint(collection);
      await options.define(blueprint);
    }

    const directory = normalizePathSegment(optionValue(options, 'path', 'directory', 'migrationsPath', 'migrations-path') || this.directory);
    const absoluteDirectory = this.coordinator.path(directory);
    const allocator = new MigrationNameAllocator({
      directory: absoluteDirectory,
      timeoutMs: optionValue(options, 'lockTimeoutMs', 'lock-timeout-ms') || this.options.lockTimeoutMs,
      staleMs: optionValue(options, 'lockStaleMs', 'lock-stale-ms') || this.options.lockStaleMs,
      clock: options.clock || this.options.clock,
    });
    const allocation = await allocator.allocate(slug, {
      filename: optionValue(options, 'filename'),
      signal: options.signal,
      dryRun: booleanOption(options, ['dryRun', 'dry-run', 'pretend'], false),
      pretend: booleanOption(options, ['pretend'], false),
    });

    try {
      const className = migrationClassName(slug);
      const content = renderMigrationSource({
        slug,
        className,
        mode,
        collection,
        blueprint,
        schema: definition,
      });
      return Object.freeze({
        type: 'migration',
        name: slug,
        className,
        mode: mode || 'blank',
        collection,
        filename: allocation.filename,
        timestamp: allocation.timestamp,
        relativePath: path.posix.join(directory, allocation.filename),
        content,
        blueprint,
        schema: definition || null,
        lease: allocation.lease,
      });
    } catch (error) {
      await allocation.lease.release().catch(() => {});
      throw error;
    }
  }

  async generate(name, options = {}) {
    const artifact = await this.prepare(name, options);
    try {
      const plan = this.coordinator.createPlan('make:migration', {
        generator: 'rawmongo.migration',
        migration: artifact.name,
        mode: artifact.mode,
        collection: artifact.collection,
      });
      this.coordinator.write(plan, artifact.relativePath, artifact.content, {
        force: booleanOption(options, ['force'], false),
        mode: 0o644,
        fsync: options.fsync,
      });
      const execution = await this.coordinator.execute(plan, {
        dryRun: booleanOption(options, ['dryRun', 'dry-run', 'pretend'], false),
        diff: booleanOption(options, ['diff'], true),
        includeContent: booleanOption(options, ['includeContent', 'include-content'], false),
      });
      return Object.freeze({
        ok: execution.ok !== false,
        dryRun: execution.dryRun === true,
        migration: artifact.name,
        className: artifact.className,
        mode: artifact.mode,
        collection: artifact.collection,
        schema: artifact.schema?.id || null,
        schemaChecksum: artifact.schema?.checksum || null,
        filename: artifact.filename,
        path: artifact.relativePath,
        execution,
      });
    } finally {
      await artifact.lease.release().catch(() => {});
    }
  }
}

export function inferMigrationTarget(name) {
  const slug = snakeCase(name, 'migration');
  let match = slug.match(/^create_(.+)_(?:collection|table)$/);
  if (match) return { mode: 'create', collection: match[1] };
  match = slug.match(/^(?:alter|change|update|upgrade|modify)_(.+)_(?:collection|table)$/);
  if (match) return { mode: 'table', collection: match[1] };
  match = slug.match(/^(?:add|remove|drop|rename|change|update)_.+_(?:to|from|on|in)_(.+)$/);
  if (match) return { mode: 'table', collection: match[1] };
  return { mode: null, collection: null };
}

export function renderMigrationSource(input) {
  const schemaPath = commentText(input.schema?.relativePath || '');
  const schemaChecksum = commentText(input.schema?.checksum || '');
  const header = `'use strict';

/**
 * RawMongo migration: ${commentText(input.slug)}
 * Generated as an immutable, self-contained migration.
 *${input.schema ? `
 * Desired-state source at generation time: ${schemaPath}
 * Source checksum: ${schemaChecksum}` : ''}
 */`;
  const resolver = renderSchemaResolver();
  const collection = input.collection ? JSON.stringify(input.collection) : null;
  const statements = input.blueprint
    ? renderBlueprintStatements(input.blueprint, { variable: 'collection', indent: '      ' })
    : '';

  let up;
  let down;
  if (input.mode === 'create' && collection) {
    up = `    await Schema.create(${collection}, (collection) => {
${statements || `      // Define MongoDB-native indexes and validators here.\n      // collection.index({ created_at: -1 }, { name: '${input.collection}_created_at' });`}
    }, { failFast: true });`;
    down = `    await Schema.dropIfExists(${collection});`;
  } else if (input.mode === 'table' && collection) {
    up = `    await Schema.table(${collection}, (collection) => {
${statements || `      // Add or change indexes for the existing collection here.\n      // collection.index({ field: 1 }, { name: '${input.collection}_field' });`}
    }, { failFast: true });`;
    down = `    // Keep rollback non-destructive until each inverse operation is reviewed.\n    // await Schema.dropIndexIfExists(${collection}, '${input.collection}_field');`;
  } else {
    up = `    // Implement the forward migration.\n    // await Schema.ensureCollection('collection_name');\n    void Schema;`;
    down = `    // Implement a reviewed, data-safe inverse migration.\n    void Schema;`;
  }

  return `${header}

export default class ${input.className} {
  constructor(Schema = null) {
    this.Schema = Schema;
  }

  async up(context = {}) {
    const Schema = resolveSchema(context, this);
${up}
  }

  async down(context = {}) {
    const Schema = resolveSchema(context, this);
${down}
  }
}

${resolver}
`;
}

function migrationTargetOption(value, name) {
  if (value === undefined || value === null || value === '') return null;
  if (value === true || value === false || typeof value === 'object' || typeof value === 'function' || typeof value === 'symbol') {
    throw generationError(`${name} requires a MongoDB collection name.`, 'RAWMONGO_MIGRATION_TARGET_INVALID', { option: name });
  }
  return String(value).trim();
}

function normalizeMigrationName(value) {
  const slug = snakeCase(String(value || '').replace(/^\d{14,17}_/, '').replace(/\.m?js$/i, ''), '');
  if (!slug) throw generationError('Migration name is required.', 'RAWMONGO_MIGRATION_NAME_REQUIRED');
  if (slug.startsWith('_') || slug.startsWith('.')) throw generationError('Migration names cannot begin with private-file prefixes.', 'RAWMONGO_MIGRATION_NAME_INVALID');
  if (Buffer.byteLength(slug) > 180) {
    throw generationError('Migration name exceeds 180 bytes after normalization.', 'RAWMONGO_MIGRATION_NAME_INVALID');
  }
  return slug;
}

function commentText(value) {
  return String(value || '').replace(/[\r\n]+/g, ' ').replace(/\*\//g, '* /').trim();
}

export default MigrationGenerator;
