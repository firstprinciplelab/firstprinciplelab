'use strict';

import path from 'node:path';
import { Blueprint } from '../migration/schema.js';
import { GenerationCoordinator } from './GenerationCoordinator.js';
import { renderBlueprintStatements } from './renderers.js';
import {
  assertCollectionName,
  booleanOption,
  collectionNameFromModel,
  normalizePathSegment,
  optionValue,
  snakeCase,
} from './support.js';

export class SchemaGenerator {
  constructor(source = null, options = {}) {
    this.source = source;
    this.options = { ...options };
    this.coordinator = options.coordinator || new GenerationCoordinator(source, {
      ...options,
      allowedRoots: options.allowedRoots || ['database'],
    });
    this.directory = normalizePathSegment(options.path || options.directory || options.schemasPath || process.env.MONGO_SCHEMA_PATH || 'database/schemas');
  }

  async prepare(name, options = {}) {
    const input = normalizeSchemaName(name);
    const collection = assertCollectionName(
      optionValue(options, 'collection') || options.definition?.collection || collectionNameFromModel(input.base),
    );
    const directory = normalizePathSegment(optionValue(options, 'path', 'directory', 'schemasPath', 'schemas-path') || this.directory);
    // Desired-state files are named after the MongoDB collection so the
    // terminal contract is intuitive: make:schema User -> schemas/users.js.
    const relativePath = path.posix.join(directory, ...input.directories, `${snakeCase(collection)}.js`);
    const blueprint = await resolveBlueprint(collection, options);
    const content = renderSchemaSource({
      id: options.id || snakeCase([...input.directories, input.base].join('_')),
      name: options.name || snakeCase(input.base),
      collection,
      connection: optionValue(options, 'connection') ?? null,
      database: optionValue(options, 'database', 'dbName', 'db-name') ?? null,
      blueprint,
    });
    return Object.freeze({
      type: 'schema',
      id: options.id || snakeCase([...input.directories, input.base].join('_')),
      name: snakeCase(input.base),
      collection,
      relativePath,
      content,
      blueprint,
    });
  }

  async generate(name, options = {}) {
    const artifact = await this.prepare(name, options);
    const plan = this.coordinator.createPlan('make:schema', {
      generator: 'rawmongo.schema',
      schema: artifact.id,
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
      schema: artifact.id,
      collection: artifact.collection,
      path: artifact.relativePath,
      execution,
    });
  }

  static defaultBlueprint(collection, options = {}) {
    const blueprint = new Blueprint(collection);
    if (options.timestamps !== false) {
      blueprint.index({ created_at: -1 }, { name: `${collection}_created_at` });
      blueprint.index({ updated_at: -1 }, { name: `${collection}_updated_at` });
    }
    return blueprint;
  }
}

function normalizeSchemaName(value) {
  const normalized = normalizePathSegment(String(value || '').replace(/\.m?js$/i, ''));
  const segments = normalized.split('/').filter(Boolean);
  const base = segments.pop();
  if (!base) {
    const error = new Error('Schema name is required.');
    error.code = 'RAWMONGO_SCHEMA_NAME_REQUIRED';
    throw error;
  }
  return {
    base,
    directories: segments.map((segment) => snakeCase(segment)),
  };
}

async function resolveBlueprint(collection, options) {
  if (options.blueprint instanceof Blueprint) return options.blueprint;
  if (options.definition?.blueprint) return await options.definition.blueprint(null, { generation: true });
  if (typeof options.define === 'function') {
    const blueprint = new Blueprint(collection);
    await options.define(blueprint);
    return blueprint;
  }
  return SchemaGenerator.defaultBlueprint(collection, {
    ...options,
    timestamps: options.timestamps !== false
      && !booleanOption(options, ['empty'], false)
      && !booleanOption(options, ['noTimestamps', 'no-timestamps'], false),
  });
}

export function renderSchemaSource(input) {
  const statements = renderBlueprintStatements(input.blueprint, { variable: 'blueprint', indent: '  ' });
  return `'use strict';

/**
 * RawMongo desired-state schema for the ${input.collection} collection.
 *
 * This file is trusted application code. It is used by mongo:schema:validate,
 * mongo:schema:plan, and mongo:schema:sync. Historical migrations must remain
 * self-contained and should not import this mutable desired-state file.
 */
export const id = ${JSON.stringify(input.id)};
export const name = ${JSON.stringify(input.name)};
export const collection = ${JSON.stringify(input.collection)};
export const connection = ${input.connection == null ? 'null' : JSON.stringify(String(input.connection))};
export const database = ${input.database == null ? 'null' : JSON.stringify(String(input.database))};

export function define(blueprint) {
${statements || `  // Define MongoDB-native indexes, validators, and collection options here.\n  // blueprint.index({ field: 1 }, { name: '${input.collection}_field' });`}
  return blueprint;
}

export default Object.freeze({
  id,
  name,
  collection,
  connection,
  database,
  define,
});
`;
}

export default SchemaGenerator;
