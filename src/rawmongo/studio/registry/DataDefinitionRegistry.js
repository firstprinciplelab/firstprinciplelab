'use strict';

import path from 'node:path';
import { DataDefinitionNotFoundError, DataDefinitionError } from '../errors/DataStudioError.js';
import { importFresh, rootOf, walkFiles } from '../support/index.js';

export class DataDefinitionRegistry {
  constructor(options = {}) {
    this.app = options.app || null;
    this.root = rootOf(this.app, options.root);
    this.paths = Object.freeze([...(options.paths || ['app/Data/Definitions'])]);
    this.maxDefinitions = Number.isSafeInteger(options.maxDefinitions) ? options.maxDefinitions : 4096;
    this.duplicate = options.duplicate || 'error';
    this.byKey = new Map();
    this.byKind = new Map();
    this.aliases = new Map();
    this.sources = new Map();
    this.loaded = false;
  }

  register(input, options = {}) {
    const descriptor = describe(input);
    if (!descriptor.kind || !descriptor.id) throw new DataDefinitionError('A data definition requires kind and id.');
    const key = `${descriptor.kind}:${descriptor.id}`;
    const existing = this.byKey.get(key);
    const policy = options.duplicate || this.duplicate;
    if (existing && policy === 'error') throw new DataDefinitionError(`Duplicate data definition: ${key}`);
    if (existing && policy === 'preserve') return existing;
    if (this.byKey.size >= this.maxDefinitions && !existing) throw new DataDefinitionError(`Data definition limit exceeded: ${this.maxDefinitions}`);
    const record = Object.freeze({ key, kind: descriptor.kind, id: descriptor.id, definition: descriptor, target: input, source: options.source || descriptor.source || null });
    this.byKey.set(key, record);
    if (!this.byKind.has(record.kind)) this.byKind.set(record.kind, new Map());
    this.byKind.get(record.kind).set(record.id, record);
    this.sources.set(key, record.source);
    for (const alias of options.aliases || input?.aliases || []) this.alias(record.kind, alias, record.id);
    return record;
  }

  alias(kind, alias, id) {
    const qualified = `${kind}:${String(alias).trim()}`;
    if (!qualified.endsWith(':')) this.aliases.set(qualified, `${kind}:${id}`);
    return this;
  }

  get(id, kind = null) {
    const raw = String(id || '').trim();
    if (!raw) return null;
    if (kind) {
      const key = this.aliases.get(`${kind}:${raw}`) || `${kind}:${raw}`;
      return this.byKey.get(key) || null;
    }
    if (raw.includes(':')) return this.byKey.get(this.aliases.get(raw) || raw) || null;
    const matches = [];
    for (const map of this.byKind.values()) if (map.has(raw)) matches.push(map.get(raw));
    return matches.length === 1 ? matches[0] : null;
  }

  require(id, kind = null) {
    const record = this.get(id, kind);
    if (!record) throw new DataDefinitionNotFoundError(kind || 'definition', id);
    return record;
  }

  list(kind = null) {
    const values = kind ? [...(this.byKind.get(kind)?.values() || [])] : [...this.byKey.values()];
    return Object.freeze(values.sort((a, b) => a.key.localeCompare(b.key)));
  }

  kinds() { return Object.freeze([...this.byKind.keys()].sort()); }
  size(kind = null) { return kind ? (this.byKind.get(kind)?.size || 0) : this.byKey.size; }
  clear() { this.byKey.clear(); this.byKind.clear(); this.aliases.clear(); this.sources.clear(); this.loaded = false; return this; }

  async discover(options = {}) {
    if (this.loaded && !options.refresh) return this.list();
    if (options.refresh) this.clear();
    const roots = options.paths || this.paths;
    for (const relative of roots) {
      const directory = path.isAbsolute(relative) ? relative : path.join(this.root, relative);
      for (const file of await walkFiles(directory, { extensions: ['.js', '.mjs'], limit: this.maxDefinitions * 4 })) {
        if (path.basename(file).startsWith('_')) continue;
        const module = await importFresh(file);
        for (const candidate of candidates(module)) {
          try { this.register(candidate, { source: path.relative(this.root, file).split(path.sep).join('/') }); }
          catch (error) {
            if (options.failFast !== false) throw error;
          }
        }
      }
    }
    this.loaded = true;
    return this.list();
  }

  snapshot() {
    return Object.freeze({
      loaded: this.loaded,
      total: this.size(),
      kinds: Object.freeze(Object.fromEntries(this.kinds().map((kind) => [kind, this.size(kind)]))),
      definitions: Object.freeze(this.list().map((record) => Object.freeze({ key: record.key, source: record.source, definition: record.definition }))),
    });
  }
}

function candidates(module) {
  const output = [];
  for (const value of [module?.default, ...Object.values(module || {})]) {
    if (!value || output.includes(value)) continue;
    if (typeof value?.describe === 'function' || (typeof value === 'object' && value.kind && value.id)) output.push(value);
  }
  return output;
}
function describe(input) {
  const value = typeof input?.describe === 'function' ? input.describe() : input;
  if (!value || typeof value !== 'object') throw new DataDefinitionError('Data definition describe() must return an object.');
  return value;
}
export default DataDefinitionRegistry;
