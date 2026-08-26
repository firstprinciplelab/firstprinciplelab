'use strict';

import path from 'node:path';
import { importFresh, exists, walk, rootOf, deepFreeze, kebab } from '../support/index.js';
import { SdspaStudioNotFoundError, SdspaStudioValidationError } from '../errors/SdspaStudioError.js';
import { SdspaApplicationDefinition } from '../contracts/SdspaApplicationDefinition.js';
import { SdspaPageDefinition } from '../contracts/SdspaPageDefinition.js';
import { SdspaLayoutDefinition } from '../contracts/SdspaLayoutDefinition.js';
import { SdspaRegionDefinition } from '../contracts/SdspaRegionDefinition.js';
import { SdspaModuleDefinition } from '../contracts/SdspaModuleDefinition.js';
import { SdspaFormDefinition } from '../contracts/SdspaFormDefinition.js';
import { SdspaIntegrationDefinition } from '../contracts/SdspaIntegrationDefinition.js';
import { SdspaAssetDefinition } from '../contracts/SdspaAssetDefinition.js';

const TYPES = Object.freeze({
  application: SdspaApplicationDefinition,
  page: SdspaPageDefinition,
  layout: SdspaLayoutDefinition,
  region: SdspaRegionDefinition,
  module: SdspaModuleDefinition,
  form: SdspaFormDefinition,
  integration: SdspaIntegrationDefinition,
  asset: SdspaAssetDefinition,
});

const DEFAULT_DIRECTORIES = Object.freeze({
  application: 'app/Sdspa/Applications',
  page: 'app/Sdspa/Pages',
  layout: 'app/Sdspa/Layouts',
  region: 'app/Sdspa/Regions',
  module: 'app/Sdspa/Modules',
  form: 'app/Sdspa/Forms',
  integration: 'app/Sdspa/Integrations',
  asset: 'app/Sdspa/Assets',
});

export class SdspaDefinitionRegistry {
  constructor(options = {}) {
    this.root = rootOf(options.app, options.root || process.cwd());
    this.directories = { ...DEFAULT_DIRECTORIES, ...(options.directories || {}) };
    this.maxDefinitions = Math.max(1, Number(options.maxDefinitions || 20_000));
    this.records = new Map();
    this.aliases = new Map();
    this.discovered = false;
    this.revision = 0;
    this.issues = [];
  }

  async discover(options = {}) {
    if (this.discovered && options.refresh !== true) return this.list();
    this.records.clear(); this.aliases.clear(); this.issues = [];
    let count = 0;
    for (const [kind, relative] of Object.entries(this.directories)) {
      const directory = path.resolve(this.root, relative);
      if (!(await exists(directory))) continue;
      for (const file of await walk(directory, { extensions: ['.js', '.mjs'], maxFiles: this.maxDefinitions })) {
        if (++count > this.maxDefinitions) throw new SdspaStudioValidationError(`SDSPA definition limit of ${this.maxDefinitions} exceeded.`);
        try {
          const module = await importFresh(file, options.refresh === true);
          for (const [exportName, candidate] of Object.entries(module)) {
            if (exportName === 'default' || exportName === '__esModule') continue;
            this._registerCandidate(candidate, { kind, file, exportName });
          }
          if (module.default) this._registerCandidate(module.default, { kind, file, exportName: 'default' });
        } catch (error) {
          this.issues.push({ level: 'error', code: 'SDSPA_DEFINITION_IMPORT_FAILED', file: path.relative(this.root, file), message: error.message });
        }
      }
    }
    this.discovered = true; this.revision++;
    return this.list();
  }

  register(value, options = {}) {
    const kind = String(options.kind || value?.kind || value?.constructor?.kind || 'page').toLowerCase();
    const Contract = TYPES[kind];
    if (!Contract) throw new TypeError(`Unknown SDSPA definition kind [${kind}].`);
    const definition = Contract.from(value);
    const key = `${kind}:${definition.id.toLowerCase()}`;
    const existing = this.records.get(key);
    if (existing && existing.definition.fingerprint !== definition.fingerprint && options.replace !== true) {
      throw new SdspaStudioValidationError(`Conflicting SDSPA ${kind} definition [${definition.id}].`, [{ code: 'SDSPA_DEFINITION_CONFLICT', id: definition.id, kind }]);
    }
    const record = deepFreeze({
      id: definition.id,
      name: definition.name,
      kind,
      version: definition.version,
      file: options.file ? path.relative(this.root, options.file).replaceAll('\\', '/') : null,
      exportName: options.exportName || 'default',
      fingerprint: definition.fingerprint,
      definition,
    });
    this.records.set(key, record);
    for (const alias of [definition.id, definition.name, kebab(definition.name), options.exportName].filter(Boolean)) this.aliases.set(`${kind}:${String(alias).toLowerCase()}`, key);
    this.revision++;
    return record;
  }

  _registerCandidate(candidate, options) {
    if (!candidate || (!['function', 'object'].includes(typeof candidate))) return null;
    try { return this.register(candidate, options); }
    catch (error) {
      this.issues.push({ level: 'error', code: error.code || 'SDSPA_DEFINITION_INVALID', file: path.relative(this.root, options.file), exportName: options.exportName, message: error.message });
      return null;
    }
  }

  has(name, kind = null) { return this._keys(name, kind).length > 0; }
  get(name, kind = null) { const keys = this._keys(name, kind); return keys.length === 1 ? this.records.get(keys[0])?.definition || null : null; }
  require(name, kind = null) {
    const keys = this._keys(name, kind);
    if (!keys.length) throw new SdspaStudioNotFoundError(kind || 'SDSPA definition', name);
    if (keys.length > 1) throw new SdspaStudioValidationError(`Ambiguous SDSPA definition [${name}]. Specify a definition kind.`, keys.map((key) => ({ code: 'SDSPA_DEFINITION_AMBIGUOUS', key })));
    return this.records.get(keys[0]);
  }
  list(kind = null) { return [...this.records.values()].filter((record) => !kind || record.kind === kind).sort((a, b) => `${a.kind}:${a.id}`.localeCompare(`${b.kind}:${b.id}`)); }
  snapshot() { return deepFreeze({ discovered: this.discovered, revision: this.revision, count: this.records.size, byKind: Object.fromEntries(Object.keys(TYPES).map((kind) => [kind, this.list(kind).length])), issues: [...this.issues] }); }
  _keys(name, kind = null) {
    const normalized = String(name || '').toLowerCase();
    if (!normalized) return [];
    const kinds = kind ? [String(kind).toLowerCase()] : Object.keys(TYPES);
    const found = new Set();
    for (const candidateKind of kinds) {
      const direct = `${candidateKind}:${normalized}`;
      if (this.records.has(direct)) found.add(direct);
      const alias = this.aliases.get(direct);
      if (alias) found.add(alias);
    }
    return [...found].sort();
  }
}

export { DEFAULT_DIRECTORIES as SDSPA_STUDIO_DEFINITION_DIRECTORIES };
export default SdspaDefinitionRegistry;
