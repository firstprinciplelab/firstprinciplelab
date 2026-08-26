'use strict';

import path from 'node:path';
import EditorDefinition from '../contracts/EditorDefinition.js';
import { importFresh, normalizeRelative, resolveInside, walkFiles } from '../support/index.js';
import { EditorDefinitionConflictError, EditorDefinitionNotFoundError, EditorStudioValidationError } from '../errors/EditorStudioError.js';

export class EditorDefinitionRegistry {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.directory = resolveInside(this.root, options.directory || 'app/Editors/Definitions');
    this.strict = options.strict !== false;
    this.entries = new Map();
    this.aliases = new Map();
    this.discovered = false;
    this.revision = 0;
  }

  register(input, metadata = {}) {
    const DefinitionClass = normalizeClass(input);
    const instance = new DefinitionClass(metadata.data || {}, metadata.context || {});
    if (!(instance instanceof EditorDefinition) && typeof instance.describe !== 'function') throw new EditorStudioValidationError(`Editor definition [${DefinitionClass.name || 'anonymous'}] does not implement the EditorDefinition contract.`);
    const described = instance.describe();
    const id = String(described.id);
    if (this.entries.has(id) && metadata.replace !== true) throw new EditorDefinitionConflictError(`Editor definition [${id}] is already registered.`);
    const entry = Object.freeze({ id, className: DefinitionClass.name, DefinitionClass, source: metadata.source || null, relativePath: metadata.relativePath || null, aliases: Object.freeze(Array.from(new Set((metadata.aliases || DefinitionClass.aliases || []).map(String)))), metadata: Object.freeze({ ...(metadata.metadata || {}) }) });
    this.entries.set(id, entry);
    this.aliases.set(DefinitionClass.name, id);
    for (const alias of entry.aliases) this.aliases.set(alias, id);
    this.revision += 1;
    return entry;
  }

  async discover(options = {}) {
    if (this.discovered && options.refresh !== true) return this.list();
    if (options.refresh === true) { this.entries.clear(); this.aliases.clear(); this.revision += 1; }
    const files = await walkFiles(this.directory, { extensions: ['.js', '.mjs'] });
    const failures = [];
    for (const file of files) {
      try {
        const module = await importFresh(file, { cache: options.cache === true });
        const exports = candidateExports(module);
        if (!exports.length) {
          if (this.strict) throw new EditorStudioValidationError(`Editor definition module [${file}] does not export an EditorDefinition class.`);
          continue;
        }
        for (const DefinitionClass of exports) this.register(DefinitionClass, { source: file, relativePath: path.relative(this.root, file).split(path.sep).join('/'), replace: options.replace === true });
      } catch (error) {
        failures.push({ file: path.relative(this.root, file).split(path.sep).join('/'), error });
        if (this.strict && options.failFast !== false) throw error;
      }
    }
    this.discovered = true;
    return Object.freeze({ entries: this.list(), failures: Object.freeze(failures.map((item) => ({ file: item.file, error: { name: item.error?.name, code: item.error?.code, message: item.error?.message } }))) });
  }

  resolve(name) {
    const key = String(name || '').trim();
    const id = this.entries.has(key) ? key : this.aliases.get(key);
    const entry = id ? this.entries.get(id) : null;
    if (!entry) throw new EditorDefinitionNotFoundError(key);
    return entry;
  }

  has(name) { try { this.resolve(name); return true; } catch { return false; } }
  instantiate(name, data = {}, context = {}) { const entry = this.resolve(name); return new entry.DefinitionClass(data, context); }
  get(name) { return this.resolve(name); }
  list() { return Object.freeze(Array.from(this.entries.values()).sort((a, b) => a.id.localeCompare(b.id)).map((entry) => Object.freeze({ id: entry.id, className: entry.className, source: entry.source, relativePath: entry.relativePath, aliases: entry.aliases, metadata: entry.metadata }))); }
  classes() { return Array.from(this.entries.values()).sort((a, b) => a.id.localeCompare(b.id)).map((entry) => entry.DefinitionClass); }
  snapshot() { return Object.freeze({ directory: path.relative(this.root, this.directory).split(path.sep).join('/'), discovered: this.discovered, revision: this.revision, count: this.entries.size, entries: this.list() }); }
}

function normalizeClass(input) {
  if (typeof input === 'function') return input;
  if (input && typeof input === 'object' && typeof input.constructor === 'function' && input.constructor !== Object) return input.constructor;
  throw new EditorStudioValidationError('Editor definition registration requires a class.');
}
function candidateExports(module) {
  const values = [];
  if (typeof module?.default === 'function') values.push(module.default);
  for (const value of Object.values(module || {})) if (typeof value === 'function' && value !== module.default && (value.prototype instanceof EditorDefinition || /Editor$/.test(value.name))) values.push(value);
  return Array.from(new Set(values));
}
export default EditorDefinitionRegistry;
