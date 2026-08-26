'use strict';

import { compileSchema } from './SchemaCompiler.js';
import { getAt, isPlainObject, safeClone, setMutable } from '../internal/primitives.js';
import { ConfigValidationError } from '../errors/ConfigError.js';

export class SchemaRegistry {
  constructor(options = {}) {
    this.options = { unknownKeys: options.unknownKeys || 'preserve', ...options };
    this.schemas = new Map();
    this.migrations = new Map();
    this.currentVersion = Number.isSafeInteger(options.version) ? options.version : 1;
  }

  define(namespace, schema, options = {}) {
    const key = String(namespace || '').trim();
    if (!key && !isPlainObject(schema)) throw new TypeError('schema must be an object');
    const compiled = schema && typeof schema.validate === 'function' && typeof schema.validateSync === 'function'
      ? schema
      : compileSchema(normalizeNamespaceSchema(schema, options), { unknownKeys: options.unknownKeys || this.options.unknownKeys, ...options });
    this.schemas.set(key, { namespace: key, compiled, schema: safeClone(schema), options: { ...options } });
    return this;
  }

  remove(namespace) { return this.schemas.delete(String(namespace || '').trim()); }
  has(namespace) { return this.schemas.has(String(namespace || '').trim()); }
  entries() { return Array.from(this.schemas.values()); }

  migrate(fromVersion, toVersion, migration, options = {}) {
    if (!Number.isSafeInteger(fromVersion) || !Number.isSafeInteger(toVersion) || toVersion <= fromVersion) throw new TypeError('migration versions must be increasing safe integers');
    if (typeof migration !== 'function') throw new TypeError('migration must be a function');
    this.migrations.set(fromVersion, { fromVersion, toVersion, migration, name: options.name || `${fromVersion}->${toVersion}` });
    this.currentVersion = Math.max(this.currentVersion, toVersion);
    return this;
  }

  applyMigrations(snapshot, options = {}) {
    let version = Number(options.version ?? snapshot?.schemaVersion ?? 1);
    let output = safeClone(snapshot || {});
    const applied = [];
    const seen = new Set();
    while (version < this.currentVersion) {
      if (seen.has(version)) throw new Error(`Configuration migration cycle at version ${version}`);
      seen.add(version);
      const entry = this.migrations.get(version);
      if (!entry) throw new Error(`Missing configuration migration from version ${version}`);
      const next = entry.migration(safeClone(output), { fromVersion: entry.fromVersion, toVersion: entry.toVersion, options });
      if (next && typeof next.then === 'function') throw new Error(`Migration ${entry.name} is asynchronous; use applyMigrationsAsync()`);
      output = next === undefined ? output : next;
      version = entry.toVersion;
      output.schemaVersion = version;
      applied.push(entry.name);
    }
    return { snapshot: output, version, applied };
  }

  async applyMigrationsAsync(snapshot, options = {}) {
    let version = Number(options.version ?? snapshot?.schemaVersion ?? 1);
    let output = safeClone(snapshot || {});
    const applied = [];
    const seen = new Set();
    while (version < this.currentVersion) {
      if (seen.has(version)) throw new Error(`Configuration migration cycle at version ${version}`);
      seen.add(version);
      const entry = this.migrations.get(version);
      if (!entry) throw new Error(`Missing configuration migration from version ${version}`);
      const next = await entry.migration(safeClone(output), { fromVersion: entry.fromVersion, toVersion: entry.toVersion, options });
      output = next === undefined ? output : next;
      version = entry.toVersion;
      output.schemaVersion = version;
      applied.push(entry.name);
    }
    return { snapshot: output, version, applied };
  }

  validateSync(snapshot, options = {}) {
    if (this.schemas.size === 0 && (options.migrate === false || this.migrations.size === 0)) {
      return Object.freeze({
        ok: true,
        normalized: snapshot,
        errors: Object.freeze([]),
        warnings: Object.freeze([]),
        sensitivePaths: Object.freeze([]),
        mutablePaths: Object.freeze([]),
        migrations: Object.freeze([]),
      });
    }
    const migration = options.migrate === false ? { snapshot: safeClone(snapshot), version: snapshot?.schemaVersion, applied: [] } : this.applyMigrations(snapshot, options);
    const normalized = safeClone(migration.snapshot);
    const errors = [];
    const warnings = [];
    const sensitivePaths = new Set();
    const mutablePaths = new Set();
    for (const entry of this.schemas.values()) {
      const input = entry.namespace ? getAt(normalized, entry.namespace, undefined) : normalized;
      const result = entry.compiled.validateSync(input, { ...options, ...entry.options, path: entry.namespace, rejectAsync: options.rejectAsync });
      errors.push(...result.errors);
      warnings.push(...result.warnings);
      result.sensitivePaths.forEach((path) => sensitivePaths.add(path));
      result.mutablePaths.forEach((path) => mutablePaths.add(path));
      if (entry.namespace) setMutable(normalized, entry.namespace, result.normalized);
      else if (isPlainObject(result.normalized)) {
        for (const key of Object.keys(normalized)) delete normalized[key];
        Object.assign(normalized, result.normalized);
      }
    }
    const output = Object.freeze({ ok: errors.length === 0, normalized, errors: Object.freeze(errors), warnings: Object.freeze(warnings), sensitivePaths: Object.freeze(Array.from(sensitivePaths)), mutablePaths: Object.freeze(Array.from(mutablePaths)), migrations: Object.freeze(migration.applied) });
    if (!output.ok && options.throw === true) throw new ConfigValidationError(undefined, { errors: output.errors });
    return output;
  }

  async validate(snapshot, options = {}) {
    if (this.schemas.size === 0 && (options.migrate === false || this.migrations.size === 0)) {
      return Object.freeze({
        ok: true,
        normalized: snapshot,
        errors: Object.freeze([]),
        warnings: Object.freeze([]),
        sensitivePaths: Object.freeze([]),
        mutablePaths: Object.freeze([]),
        migrations: Object.freeze([]),
      });
    }
    const migration = options.migrate === false ? { snapshot: safeClone(snapshot), version: snapshot?.schemaVersion, applied: [] } : await this.applyMigrationsAsync(snapshot, options);
    const normalized = safeClone(migration.snapshot);
    const errors = [];
    const warnings = [];
    const sensitivePaths = new Set();
    const mutablePaths = new Set();
    for (const entry of this.schemas.values()) {
      const input = entry.namespace ? getAt(normalized, entry.namespace, undefined) : normalized;
      const result = await entry.compiled.validate(input, { ...options, ...entry.options, path: entry.namespace });
      errors.push(...result.errors);
      warnings.push(...result.warnings);
      result.sensitivePaths.forEach((path) => sensitivePaths.add(path));
      result.mutablePaths.forEach((path) => mutablePaths.add(path));
      if (entry.namespace) setMutable(normalized, entry.namespace, result.normalized);
      else if (isPlainObject(result.normalized)) {
        for (const key of Object.keys(normalized)) delete normalized[key];
        Object.assign(normalized, result.normalized);
      }
    }
    const output = Object.freeze({ ok: errors.length === 0, normalized, errors: Object.freeze(errors), warnings: Object.freeze(warnings), sensitivePaths: Object.freeze(Array.from(sensitivePaths)), mutablePaths: Object.freeze(Array.from(mutablePaths)), migrations: Object.freeze(migration.applied) });
    if (!output.ok && options.throw === true) throw new ConfigValidationError(undefined, { errors: output.errors });
    return output;
  }
}

function normalizeNamespaceSchema(schema, options = {}) {
  if (schema?.type || schema?.properties || schema?.shape) return schema;
  return { type: 'object', properties: schema || {}, unknownKeys: options.unknownKeys };
}

export default SchemaRegistry;
