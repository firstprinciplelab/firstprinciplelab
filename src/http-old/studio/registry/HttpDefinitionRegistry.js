'use strict';

import path from 'node:path';
import { importFresh, resolveInside, rootOf, walkFiles } from '../support/index.js';

function definitionsFromModule(module) {
  const output = [];
  const seen = new Set();
  for (const candidate of [module?.default, ...Object.values(module || {})]) {
    if (typeof candidate !== 'function' || typeof candidate.describe !== 'function' || seen.has(candidate)) continue;
    seen.add(candidate);
    output.push(candidate);
  }
  return output;
}

export class HttpDefinitionRegistry {
  constructor(options = {}) {
    this.app = options.app || null;
    this.root = path.resolve(options.root || rootOf(this.app));
    this.paths = [...new Set((options.paths || [
      'app/Http',
      'resources/http-studio/definitions',
      'resources/http-studio/stories',
      'resources/http-studio/scenarios',
    ]).map((entry) => resolveInside(this.root, entry, 'HTTP Studio discovery path')))];
    this.maxDefinitions = Math.max(1, Number(options.maxDefinitions) || 20_000);
    this.entries = new Map();
    this.byId = new Map();
    this.revision = 0;
    this.discovered = false;
    this.frozen = false;
  }

  register(input, options = {}) {
    if (this.frozen && options.force !== true) throw new Error('HTTP Studio registry is frozen.');
    const implementation = typeof input?.describe === 'function' ? input : options.implementation || null;
    const contract = implementation ? implementation.describe() : input;
    if (!contract?.kind || !contract?.id) throw new TypeError('HTTP definition requires kind and id.');
    const key = `${contract.kind}:${contract.id}`;
    if (this.entries.has(key) && options.replace !== true) throw new Error(`HTTP definition [${key}] is already registered.`);
    if (!this.entries.has(key) && this.entries.size >= this.maxDefinitions) throw new RangeError(`HTTP definitions exceed ${this.maxDefinitions}.`);
    const previous = this.entries.get(key);
    if (previous) this._removeIndex(previous);
    const entry = Object.freeze({ ...contract, sourceFile: options.sourceFile || null, implementation });
    this.entries.set(key, entry);
    const keys = this.byId.get(contract.id) || new Set();
    keys.add(key);
    this.byId.set(contract.id, keys);
    this.revision += 1;
    return entry;
  }

  registerAll(values = [], options = {}) { return values.map((value) => this.register(value, options)); }
  unregister(kind, id) { const key = `${kind}:${id}`; const entry = this.entries.get(key); if (!entry) return false; this.entries.delete(key); this._removeIndex(entry); this.revision += 1; return true; }
  _removeIndex(entry) { const keys = this.byId.get(entry.id); keys?.delete(`${entry.kind}:${entry.id}`); if (!keys?.size) this.byId.delete(entry.id); }
  get(id, kind = null) { if (kind) return this.entries.get(`${kind}:${id}`) || null; const keys = [...(this.byId.get(String(id)) || [])]; return keys.length === 1 ? this.entries.get(keys[0]) || null : null; }
  require(id, kind = null) { const value = this.get(id, kind); if (!value) throw new Error(`HTTP definition [${kind ? `${kind}:` : ''}${id}] was not found or is ambiguous.`); return value; }
  all(kind = null) { return [...this.entries.values()].filter((entry) => !kind || entry.kind === kind).sort((a, b) => `${a.kind}:${a.id}`.localeCompare(`${b.kind}:${b.id}`)); }
  kinds() { return [...new Set(this.all().map((entry) => entry.kind))].sort(); }
  counts() { return Object.freeze(Object.fromEntries(this.kinds().map((kind) => [kind, this.all(kind).length]))); }

  async discover(options = {}) {
    const files = [];
    for (const directory of options.paths || this.paths) {
      files.push(...await walkFiles(directory, { extensions: new Set(['.js', '.mjs']), maxFiles: this.maxDefinitions * 4 }));
    }
    const issues = [];
    let loaded = 0;
    for (const file of files) {
      try {
        const module = await importFresh(file);
        for (const definition of definitionsFromModule(module)) {
          this.register(definition, { sourceFile: file, replace: options.replace === true });
          loaded += 1;
        }
      } catch (error) {
        issues.push({
          code: 'HTTP_DEFINITION_LOAD_FAILED',
          severity: 'error',
          file: path.relative(this.root, file).split(path.sep).join('/'),
          message: error?.message || String(error),
        });
      }
    }
    this.discovered = true;
    return Object.freeze({ files: files.length, loaded, definitions: this.entries.size, issues: Object.freeze(issues) });
  }

  freeze() { this.frozen = true; return this; }
  snapshot() {
    return Object.freeze({
      revision: this.revision,
      frozen: this.frozen,
      discovered: this.discovered,
      counts: this.counts(),
      definitions: Object.freeze(this.all().map(({ implementation, ...entry }) => entry)),
    });
  }
}

export default HttpDefinitionRegistry;
