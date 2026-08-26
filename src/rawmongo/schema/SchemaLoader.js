'use strict';

import path from 'node:path';
import { createHash } from 'node:crypto';
import { lstat, readFile, readdir, realpath, stat } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { Blueprint, normalizeIndexSpec } from '../migration/schema.js';
import {
  assertCollectionName,
  generationError,
  inside,
  normalizePathSegment,
  relativeUnix,
  resolveProjectRoot,
  snakeCase,
  stableClone,
} from '../generation/support.js';

const SUPPORTED_EXTENSIONS = new Set(['.js', '.mjs']);

export class RawMongoSchemaDefinition {
  constructor(input = {}) {
    this.id = String(input.id || input.name || input.collection || '').trim();
    this.name = String(input.name || this.id || input.collection || '').trim();
    this.collection = assertCollectionName(input.collection || this.name);
    this.connection = input.connection == null ? null : String(input.connection);
    this.database = input.database == null ? null : String(input.database);
    this.path = input.path ? path.resolve(input.path) : null;
    this.relativePath = input.relativePath || null;
    this.checksum = input.checksum || null;
    this.bytes = Number(input.bytes || 0);
    this.define = typeof input.define === 'function' ? input.define : null;
    this.indexes = Object.freeze([...(input.indexes || [])]);
    this.collectionOptions = Object.freeze({ ...(input.collectionOptions || {}) });
    this.metadata = Object.freeze({ ...(input.metadata || {}) });
    this.source = input.source || null;
    Object.freeze(this);
  }

  async blueprint(manager = null, context = {}) {
    const blueprint = new Blueprint(this.collection, manager);
    applyCollectionOptions(blueprint, this.collectionOptions);
    for (const specification of this.indexes) {
      const normalized = normalizeIndexSpec(specification);
      blueprint.index(normalized.key, normalized.options);
    }
    if (this.define) {
      const result = await this.define(blueprint, Object.freeze({
        definition: this,
        collection: this.collection,
        connection: this.connection,
        database: this.database,
        ...context,
      }));
      if (result instanceof Blueprint && result !== blueprint) return validateBlueprint(result, this);
      if (result && result !== blueprint && typeof result === 'object') {
        if (Array.isArray(result.indexes)) {
          for (const specification of result.indexes) {
            const normalized = normalizeIndexSpec(specification);
            blueprint.index(normalized.key, normalized.options);
          }
        }
        if (result.collectionOptions || result.options) {
          applyCollectionOptions(blueprint, result.collectionOptions || result.options);
        }
      }
    }
    return validateBlueprint(blueprint, this);
  }

  toJSON() {
    return {
      id: this.id,
      name: this.name,
      collection: this.collection,
      connection: this.connection,
      database: this.database,
      path: this.path,
      relativePath: this.relativePath,
      checksum: this.checksum,
      bytes: this.bytes,
      indexes: this.indexes.map(stableClone),
      collectionOptions: stableClone(this.collectionOptions),
      metadata: stableClone(this.metadata),
    };
  }
}

export class SchemaLoader {
  constructor(source = null, options = {}) {
    this.source = source;
    this.root = resolveProjectRoot(source, options);
    this.directory = this.resolveDirectory(options.path || options.directory || options.schemasPath || process.env.MONGO_SCHEMA_PATH || 'database/schemas');
    this.recursive = options.recursive !== false;
    this.followSymlinks = options.followSymlinks === true;
    this.allowOutsideDirectory = options.allowOutsideDirectory === true;
    this.maxFiles = Math.max(1, Number(options.maxFiles) || 5_000);
    this.maxDepth = Math.max(0, Number(options.maxDepth) || 32);
    this.maxFileBytes = Math.max(1_024, Number(options.maxFileBytes) || 2 * 1024 * 1024);
  }

  resolveDirectory(value) {
    const raw = String(value || 'database/schemas').trim();
    const absolute = path.isAbsolute(raw) ? path.resolve(raw) : path.resolve(this.root, normalizePathSegment(raw));
    if (!inside(this.root, absolute)) {
      throw generationError(`Schema directory escapes the project root: ${absolute}`, 'RAWMONGO_SCHEMA_PATH_INVALID');
    }
    return absolute;
  }

  async list(options = {}) {
    const files = [];
    await walkSchemas(this.directory, {
      recursive: options.recursive ?? this.recursive,
      followSymlinks: options.followSymlinks ?? this.followSymlinks,
      maxFiles: options.maxFiles || this.maxFiles,
      maxDepth: options.maxDepth ?? this.maxDepth,
      root: this.root,
      directoryRoot: this.directory,
      visited: new Set(),
    }, files, 0);
    return Object.freeze(files.sort((left, right) => left.localeCompare(right)));
  }

  async resolve(reference, options = {}) {
    const input = String(reference || '').normalize('NFKC').trim();
    if (!input) throw schemaError('A schema name or path is required.', 'RAWMONGO_SCHEMA_REFERENCE_REQUIRED');
    if (input.includes('\0')) throw schemaError('Schema reference contains a null byte.', 'RAWMONGO_SCHEMA_REFERENCE_INVALID');

    const allowOutsideDirectory = options.allowOutsideDirectory ?? this.allowOutsideDirectory;
    const directoryRelative = relativeUnix(this.root, this.directory);
    const candidates = [];
    const add = (candidate) => {
      const absolute = path.resolve(candidate);
      if (!inside(this.root, absolute)) return;
      if (!allowOutsideDirectory && !inside(this.directory, absolute)) return;
      if (!candidates.includes(absolute)) candidates.push(absolute);
    };

    if (path.isAbsolute(input)) {
      add(input);
    } else {
      const normalized = normalizePathSegment(input);
      const projectRelative = normalized === directoryRelative || normalized.startsWith(`${directoryRelative}/`);
      const base = projectRelative ? path.join(this.root, normalized) : path.join(this.directory, normalized);
      add(base);
      if (!SUPPORTED_EXTENSIONS.has(path.extname(normalized))) {
        add(`${base}.js`);
        add(`${base}.mjs`);
        add(path.join(base, 'index.js'));
      }
    }

    for (const candidate of candidates) {
      const info = await stat(candidate).catch(() => null);
      if (!info?.isFile()) continue;
      if (!SUPPORTED_EXTENSIONS.has(path.extname(candidate))) continue;
      if (path.basename(candidate).startsWith('.') || path.basename(candidate).startsWith('_')) continue;
      await assertSchemaPath(this.root, this.directory, candidate, {
        followSymlinks: options.followSymlinks ?? this.followSymlinks,
        allowOutsideDirectory,
      });
      return candidate;
    }
    throw schemaError(`RawMongo schema [${input}] was not found in ${relativeUnix(this.root, this.directory)}.`, 'RAWMONGO_SCHEMA_NOT_FOUND', {
      reference: input,
      searched: candidates.map((candidate) => relativeUnix(this.root, candidate)),
    });
  }

  async load(reference, options = {}) {
    const file = await this.resolve(reference, options);
    const info = await stat(file);
    if (info.size > (options.maxFileBytes || this.maxFileBytes)) {
      throw schemaError(`Schema file exceeds ${options.maxFileBytes || this.maxFileBytes} bytes: ${relativeUnix(this.root, file)}`, 'RAWMONGO_SCHEMA_FILE_TOO_LARGE');
    }
    const bytes = await readFile(file);
    const checksum = createHash('sha256').update(bytes).digest('hex');
    let module;
    try {
      module = await import(`${pathToFileURL(file).href}?rawmongo-schema=${info.mtimeMs}-${info.size}-${checksum.slice(0, 12)}`);
    } catch (cause) {
      throw schemaError(`Failed to import RawMongo schema [${relativeUnix(this.root, file)}]: ${cause?.message || cause}`, 'RAWMONGO_SCHEMA_IMPORT_FAILED', {
        path: file,
      }, cause);
    }
    return normalizeModule(module, {
      file,
      root: this.root,
      checksum,
      bytes: info.size,
      collection: options.collection,
      name: options.name,
    });
  }

  async loadAll(options = {}) {
    const definitions = [];
    for (const file of await this.list(options)) definitions.push(await this.load(file, options));
    return Object.freeze(definitions);
  }

  async validate(reference = null, options = {}) {
    const diagnostics = [];
    let files = [];
    try {
      files = reference ? [await this.resolve(reference, options)] : [...await this.list(options)];
    } catch (error) {
      diagnostics.push(diagnostic('error', error?.code || 'RAWMONGO_SCHEMA_DISCOVERY_FAILED', error?.message || String(error), null, {
        reference: reference || null,
      }));
    }

    const definitions = [];
    for (const file of files) {
      try { definitions.push(await this.load(file, options)); }
      catch (error) {
        diagnostics.push(diagnostic('error', error?.code || 'RAWMONGO_SCHEMA_IMPORT_FAILED', error?.message || String(error), {
          id: null,
          collection: null,
          relativePath: relativeUnix(this.root, file),
        }));
      }
    }

    const collections = new Map();
    const identifiers = new Map();
    const invalidDefinitions = new Set();
    const output = [];
    for (const definition of definitions) {
      try {
        const blueprint = await definition.blueprint(null, { validation: true });
        const indexNames = new Set();
        for (const raw of blueprint.indexes) {
          const specification = normalizeIndexSpec(raw);
          const name = specification.options.name;
          if (indexNames.has(name)) {
            diagnostics.push(diagnostic('error', 'RAWMONGO_SCHEMA_DUPLICATE_INDEX', `Duplicate index name [${name}] in schema [${definition.id}].`, definition, { index: name }));
          }
          indexNames.add(name);
        }

        const sameId = identifiers.get(definition.id);
        if (sameId) {
          invalidDefinitions.add(sameId.relativePath);
          invalidDefinitions.add(definition.relativePath);
          diagnostics.push(diagnostic('error', 'RAWMONGO_SCHEMA_DUPLICATE_ID', `Schemas [${sameId.relativePath}] and [${definition.relativePath}] both declare id [${definition.id}].`, definition, {
            previous: sameId.relativePath,
          }));
        } else identifiers.set(definition.id, definition);

        const existing = collections.get(definition.collection);
        if (existing) {
          invalidDefinitions.add(existing.relativePath);
          invalidDefinitions.add(definition.relativePath);
          diagnostics.push(diagnostic('error', 'RAWMONGO_SCHEMA_DUPLICATE_COLLECTION', `Schemas [${existing.id}] and [${definition.id}] both target [${definition.collection}].`, definition, {
            previous: existing.relativePath,
          }));
        } else collections.set(definition.collection, definition);

        output.push({
          ...definition.toJSON(),
          indexCount: blueprint.indexes.length,
          indexNames: [...indexNames],
          collectionOptions: stableClone(blueprint.collectionOptions),
        });
      } catch (error) {
        diagnostics.push(diagnostic('error', error?.code || 'RAWMONGO_SCHEMA_INVALID', error?.message || String(error), definition));
      }
    }

    const warnings = diagnostics.filter((entry) => entry.level === 'warning');
    const errors = diagnostics.filter((entry) => entry.level === 'error');
    const valid = output.filter((entry) => !invalidDefinitions.has(entry.relativePath)).length;
    const result = Object.freeze({
      ok: errors.length === 0,
      directory: relativeUnix(this.root, this.directory),
      count: files.length,
      loaded: definitions.length,
      valid,
      invalid: Math.max(0, files.length - valid),
      definitions: Object.freeze(output.map(Object.freeze)),
      diagnostics: Object.freeze(diagnostics.map(Object.freeze)),
      summary: Object.freeze({ errors: errors.length, warnings: warnings.length }),
    });
    if (!result.ok && options.throwOnError === true) {
      throw schemaError(`RawMongo schema validation failed with ${errors.length} error(s).`, 'RAWMONGO_SCHEMA_VALIDATION_FAILED', { result });
    }
    return result;
  }

}

function normalizeModule(module, context) {
  const fallbackName = snakeCase(path.basename(context.file, path.extname(context.file)));
  const defaultValue = module.default;
  const object = defaultValue && typeof defaultValue === 'object' ? defaultValue : {};
  const define = firstFunction(
    typeof defaultValue === 'function' ? defaultValue : null,
    module.define,
    module.blueprint,
    module.configure,
    object.define,
    object.blueprint,
    object.configure,
    object.build,
  );
  const collection = context.collection
    || module.collection
    || object.collection
    || object.collectionName
    || fallbackName;
  const name = context.name || module.name || object.name || fallbackName;
  const indexes = module.indexes || object.indexes || [];
  const collectionOptions = module.collectionOptions || object.collectionOptions || object.options || {};
  if (indexes != null && !Array.isArray(indexes)) {
    throw schemaError(`Schema [${fallbackName}] indexes export must be an array.`, 'RAWMONGO_SCHEMA_INDEXES_INVALID');
  }
  if (!isPlainObject(collectionOptions)) {
    throw schemaError(`Schema [${fallbackName}] collectionOptions export must be a plain object.`, 'RAWMONGO_SCHEMA_OPTIONS_INVALID');
  }
  if (!define && indexes.length === 0 && Object.keys(collectionOptions).length === 0) {
    throw schemaError(`Schema [${fallbackName}] must export define(), a non-empty indexes array, or collectionOptions.`, 'RAWMONGO_SCHEMA_EXPORT_INVALID');
  }

  const id = normalizeSchemaIdentifier(module.id || object.id || name, 'id');
  const normalizedName = normalizeSchemaIdentifier(name, 'name');
  return new RawMongoSchemaDefinition({
    id,
    name: normalizedName,
    collection,
    connection: module.connection ?? object.connection ?? null,
    database: module.database ?? module.dbName ?? object.database ?? object.dbName ?? null,
    path: context.file,
    relativePath: relativeUnix(context.root, context.file),
    checksum: context.checksum,
    bytes: context.bytes,
    define,
    indexes: indexes || [],
    collectionOptions: collectionOptions || {},
    metadata: module.metadata || object.metadata || {},
    source: module,
  });
}

function validateBlueprint(blueprint, definition) {
  if (!(blueprint instanceof Blueprint)) {
    throw schemaError(`Schema [${definition.id}] did not produce a RawMongo Blueprint.`, 'RAWMONGO_SCHEMA_BLUEPRINT_INVALID');
  }
  if (blueprint.collectionName !== definition.collection) {
    throw schemaError(`Schema [${definition.id}] returned a Blueprint for [${blueprint.collectionName}], expected [${definition.collection}].`, 'RAWMONGO_SCHEMA_COLLECTION_MISMATCH');
  }
  const names = new Set();
  for (const raw of blueprint.indexes) {
    const specification = normalizeIndexSpec(raw);
    const name = specification.options.name;
    if (names.has(name)) {
      throw schemaError(`Schema [${definition.id}] defines duplicate index name [${name}].`, 'RAWMONGO_SCHEMA_DUPLICATE_INDEX', { index: name });
    }
    names.add(name);
  }
  return blueprint;
}

function applyCollectionOptions(blueprint, options = {}) {
  if (!options || typeof options !== 'object') return blueprint;
  const copy = { ...options };
  if (copy.validator !== undefined) {
    blueprint.validator(copy.validator, copy.validationLevel, copy.validationAction);
    delete copy.validator;
    delete copy.validationLevel;
    delete copy.validationAction;
  }
  if (copy.timeseries !== undefined) { blueprint.timeSeries(copy.timeseries); delete copy.timeseries; }
  if (copy.capped === true) {
    blueprint.capped(copy.size, copy.max);
    delete copy.capped; delete copy.size; delete copy.max;
  }
  if (copy.clusteredIndex !== undefined) {
    const { key, ...rest } = copy.clusteredIndex || {};
    blueprint.clusteredIndex(key, rest);
    delete copy.clusteredIndex;
  }
  if (copy.collation !== undefined) { blueprint.collation(copy.collation); delete copy.collation; }
  if (copy.changeStreamPreAndPostImages !== undefined) {
    blueprint.changeStreamPreAndPostImages(copy.changeStreamPreAndPostImages?.enabled ?? copy.changeStreamPreAndPostImages);
    delete copy.changeStreamPreAndPostImages;
  }
  if (copy.expireAfterSeconds !== undefined) { blueprint.expireAfterSeconds(copy.expireAfterSeconds); delete copy.expireAfterSeconds; }
  Object.assign(blueprint.collectionOptions, copy);
  return blueprint;
}

async function walkSchemas(directory, options, output, depth) {
  if (depth > options.maxDepth) {
    throw schemaError(`Schema discovery exceeds maximum depth ${options.maxDepth}.`, 'RAWMONGO_SCHEMA_DEPTH_LIMIT');
  }
  if (output.length >= options.maxFiles) return;
  let canonical;
  try { canonical = await realpath(directory); }
  catch (error) { if (error?.code === 'ENOENT') return; throw error; }
  if (options.visited.has(canonical)) return;
  options.visited.add(canonical);
  let entries;
  try { entries = await readdir(directory, { withFileTypes: true }); }
  catch (error) { if (error?.code === 'ENOENT') return; throw error; }
  entries.sort((left, right) => left.name.localeCompare(right.name));
  for (const entry of entries) {
    if (output.length >= options.maxFiles) {
      throw schemaError(`Schema discovery exceeds ${options.maxFiles} files.`, 'RAWMONGO_SCHEMA_FILE_LIMIT');
    }
    if (entry.name.startsWith('.') || entry.name.startsWith('_') || entry.name === 'node_modules') continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) {
      if (!options.followSymlinks) continue;
      const resolved = await realpath(absolute);
      if (!inside(options.root, resolved) || !inside(options.directoryRoot, resolved)) throw schemaError(`Schema symlink escapes the configured schema directory: ${absolute}`, 'RAWMONGO_SCHEMA_SYMLINK_ESCAPE');
      const info = await stat(resolved);
      if (info.isDirectory() && options.recursive) await walkSchemas(resolved, options, output, depth + 1);
      else if (info.isFile() && SUPPORTED_EXTENSIONS.has(path.extname(resolved))) output.push(resolved);
      continue;
    }
    if (entry.isDirectory() && options.recursive) await walkSchemas(absolute, options, output, depth + 1);
    else if (entry.isFile() && SUPPORTED_EXTENSIONS.has(path.extname(entry.name))) output.push(absolute);
  }
}

async function assertSchemaPath(root, directory, file, options = {}) {
  if (!inside(root, file)) throw schemaError(`Schema path escapes project root: ${file}`, 'RAWMONGO_SCHEMA_PATH_INVALID');
  if (!options.allowOutsideDirectory && !inside(directory, file)) {
    throw schemaError(`Schema path escapes the configured schema directory: ${file}`, 'RAWMONGO_SCHEMA_PATH_INVALID');
  }
  if (options.followSymlinks) {
    const resolved = await realpath(file);
    if (!inside(root, resolved) || (!options.allowOutsideDirectory && !inside(directory, resolved))) {
      throw schemaError(`Schema symlink resolves outside the permitted directory: ${file}`, 'RAWMONGO_SCHEMA_SYMLINK_ESCAPE');
    }
    return;
  }
  let cursor = path.resolve(file);
  while (inside(root, cursor)) {
    const info = await lstat(cursor).catch(() => null);
    if (info?.isSymbolicLink()) {
      const resolved = await realpath(cursor);
      if (!inside(root, resolved) || (!options.allowOutsideDirectory && !inside(directory, resolved))) throw schemaError(`Schema path traverses a symlink outside the permitted directory: ${cursor}`, 'RAWMONGO_SCHEMA_SYMLINK_ESCAPE');
    }
    if (cursor === path.resolve(root)) break;
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    cursor = parent;
  }
}

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function normalizeSchemaIdentifier(value, label) {
  const normalized = String(value || '').normalize('NFKC').trim();
  if (!normalized || normalized.includes('\0') || Buffer.byteLength(normalized) > 180) {
    throw schemaError(`Schema ${label} is invalid or exceeds 180 bytes.`, 'RAWMONGO_SCHEMA_IDENTIFIER_INVALID', { label });
  }
  return normalized;
}

function firstFunction(...values) { return values.find((value) => typeof value === 'function') || null; }
function diagnostic(level, code, message, definition, details = {}) {
  return {
    level,
    code,
    message,
    schema: definition?.id || null,
    collection: definition?.collection || null,
    path: definition?.relativePath || null,
    details,
  };
}
function schemaError(message, code = 'RAWMONGO_SCHEMA_ERROR', details = {}, cause = undefined) {
  const error = generationError(message, code, details);
  error.name = 'RawMongoSchemaError';
  if (cause !== undefined) error.cause = cause;
  return error;
}

export { applyCollectionOptions };
export default SchemaLoader;
