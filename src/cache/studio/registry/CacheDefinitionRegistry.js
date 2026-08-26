'use strict';

import { readFile } from 'node:fs/promises';
import { CacheDefinitionConflictError, CacheDefinitionNotFoundError } from '../errors/CacheStudioError.js';
import {
  digest,
  importFresh,
  rootOf,
  stableValue,
  walkFiles,
} from '../support/index.js';

const KINDS = new Set([
  'cache', 'store', 'key', 'warmer', 'observer', 'policy', 'integration', 'story',
]);

function exportCandidates(module) {
  const candidates = [];
  if (module?.default != null) candidates.push(module.default);
  for (const [name, value] of Object.entries(module || {})) {
    if (name !== 'default') candidates.push(value);
  }
  return [...new Set(candidates)];
}

function describeTarget(target) {
  if (typeof target?.describe === 'function') return target.describe();
  if (target && typeof target === 'object' && target.kind && target.id) {
    return Object.freeze({ ...target, key: target.key || `${target.kind}:${target.id}` });
  }
  return null;
}

function publicContract(contract) {
  const value = { ...contract };
  if (value.variables?.toJSON) value.variables = value.variables.toJSON();
  return stableValue(value);
}

export class CacheDefinitionRegistry {
  constructor(options = {}) {
    this.app = options.app || null;
    this.root = rootOf(this.app, options.root);
    this.paths = options.paths || [];
    this.maxDefinitions = Math.max(1, Number(options.maxDefinitions) || 4096);
    this.records = new Map();
    this.aliases = new Map();
    this.discovered = false;
  }

  clear() {
    this.records.clear();
    this.aliases.clear();
    this.discovered = false;
  }

  register(target, metadata = {}) {
    const contract = describeTarget(target);
    if (!contract || !KINDS.has(contract.kind)) return null;
    if (this.records.size >= this.maxDefinitions) {
      throw new RangeError(`Cache Studio exceeded ${this.maxDefinitions} definitions.`);
    }
    const key = String(contract.key || `${contract.kind}:${contract.id}`);
    if (this.records.has(key)) throw new CacheDefinitionConflictError(key);
    const record = Object.freeze({
      key,
      kind: String(contract.kind),
      id: String(contract.id),
      target,
      contract,
      definition: contract,
      source: metadata.source || contract.source || null,
      sourceSha256: metadata.sourceSha256 || null,
      exportName: metadata.exportName || target?.name || null,
      fingerprint: digest(publicContract(contract)),
    });
    this.records.set(key, record);
    for (const alias of [record.id, record.exportName, `${record.kind}:${record.id}`]) {
      if (!alias) continue;
      const normalized = String(alias).toLowerCase();
      if (!this.aliases.has(normalized)) this.aliases.set(normalized, []);
      this.aliases.get(normalized).push(key);
    }
    return record;
  }

  async discover(options = {}) {
    if (this.discovered && !options.refresh) return this.list();
    this.clear();
    const files = await walkFiles(this.paths, {
      root: this.root,
      maxFiles: this.maxDefinitions * 4,
    });
    for (const file of files) {
      const source = await readFile(file.path);
      const module = await importFresh(file.path, options.refresh === true);
      for (const candidate of exportCandidates(module)) {
        try {
          this.register(candidate, {
            source: file.relative,
            sourceSha256: digest(source),
            exportName: candidate?.name || null,
          });
        } catch (error) {
          error.details = { ...(error.details || {}), source: file.relative };
          throw error;
        }
      }
    }
    this.discovered = true;
    return this.list();
  }

  list(kind = null) {
    return Object.freeze(
      [...this.records.values()]
        .filter((record) => !kind || record.kind === kind)
        .sort((a, b) => a.key.localeCompare(b.key)),
    );
  }

  find(name, kind = null) {
    if (!name) return null;
    const exact = this.records.get(String(name));
    if (exact && (!kind || exact.kind === kind)) return exact;
    const aliases = this.aliases.get(String(name).toLowerCase()) || [];
    const matches = aliases
      .map((key) => this.records.get(key))
      .filter((record) => record && (!kind || record.kind === kind));
    return matches.length === 1 ? matches[0] : null;
  }

  require(name, kind = null) {
    const record = this.find(name, kind);
    if (!record) throw new CacheDefinitionNotFoundError(name, { details: { kind } });
    return record;
  }

  snapshot() {
    return Object.freeze({
      discovered: this.discovered,
      count: this.records.size,
      kinds: Object.freeze(Object.fromEntries(
        [...KINDS].map((kind) => [kind, this.list(kind).length]),
      )),
      definitions: Object.freeze(this.list().map((record) => ({
        key: record.key,
        kind: record.kind,
        id: record.id,
        source: record.source,
        sourceSha256: record.sourceSha256,
        fingerprint: record.fingerprint,
      }))),
    });
  }
}
export default CacheDefinitionRegistry;
