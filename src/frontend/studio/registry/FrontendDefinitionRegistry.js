'use strict';

import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { FrontendApplicationDefinition } from '../contracts/FrontendApplicationDefinition.js';
import { deepFreeze, frontendError, importFresh, inside, normalizeIdentifier } from '../support/index.js';

export class FrontendDefinitionRegistry {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.directories = (options.directories || ['app/Frontend/Applications', 'app/Frontend/Definitions'])
      .map((value) => path.resolve(this.root, value));
    this.strict = options.strict !== false;
    this.maxDefinitions = Number(options.maxDefinitions) || 4096;
    this.records = new Map();
    this.loaded = false;
    this.revision = 0;
  }

  async discover(options = {}) {
    if (this.loaded && options.refresh !== true) return this.list();
    const records = new Map();
    for (const directory of this.directories) {
      if (!inside(this.root, directory)) throw frontendError('Frontend definition directory escapes the application root.', 'FRONTEND_DEFINITION_PATH_ESCAPE');
      for (const file of await discoverFiles(directory, this.maxDefinitions)) {
        const module = await importFresh(file);
        const values = exportedValues(module);
        for (const value of values) {
          const record = normalizeDefinition(value, file, this.root);
          if (!record) continue;
          if (records.has(record.id)) throw frontendError(`Duplicate frontend application definition: ${record.id}`, 'FRONTEND_DEFINITION_DUPLICATE', { existing: records.get(record.id).source, incoming: record.source });
          records.set(record.id, record);
        }
      }
    }
    this.records = records;
    this.loaded = true;
    this.revision++;
    return this.list();
  }

  register(definition, options = {}) {
    const normalized = definition instanceof FrontendApplicationDefinition ? definition : new FrontendApplicationDefinition(definition);
    if (this.records.has(normalized.id) && options.replace !== true) throw frontendError(`Frontend application definition already registered: ${normalized.id}`, 'FRONTEND_DEFINITION_DUPLICATE');
    const record = deepFreeze({ ...normalized.toJSON(), source: options.source || 'runtime', definition: normalized });
    this.records.set(normalized.id, record);
    this.revision++;
    return record;
  }

  get(name) { return this.records.get(normalizeIdentifier(name)) || null; }
  require(name) { const record = this.get(name); if (!record) throw frontendError(`Frontend application definition not found: ${name}`, 'FRONTEND_DEFINITION_NOT_FOUND'); return record; }
  list() { return [...this.records.values()].sort((a, b) => a.id.localeCompare(b.id)); }
  clear() { this.records.clear(); this.loaded = false; this.revision++; }
  snapshot() { return deepFreeze({ loaded: this.loaded, revision: this.revision, count: this.records.size, definitions: this.list().map(({ definition: _definition, ...item }) => item) }); }
}

async function discoverFiles(directory, limit) {
  const output = [];
  const visit = async (current) => {
    let entries;
    try { entries = await readdir(current, { withFileTypes: true }); }
    catch (error) { if (error?.code === 'ENOENT') return; throw error; }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name.startsWith('_')) continue;
      const absolute = path.join(current, entry.name);
      if (entry.isDirectory()) await visit(absolute);
      else if (entry.isFile() && /\.(?:js|mjs)$/i.test(entry.name)) {
        output.push(absolute);
        if (output.length > limit) throw frontendError(`Frontend definition limit exceeded: ${limit}`, 'FRONTEND_DEFINITION_LIMIT');
      }
    }
  };
  await visit(directory);
  return output;
}
function exportedValues(module) {
  const values = [];
  if (module.default != null) values.push(module.default);
  for (const [name, value] of Object.entries(module)) if (name !== 'default' && /Definition$|Application$|Frontend$/.test(name)) values.push(value);
  return [...new Set(values)];
}
function normalizeDefinition(value, file, root) {
  let candidate = value;
  if (typeof candidate === 'function') {
    try { candidate = /^class\s/.test(Function.prototype.toString.call(candidate)) ? new candidate() : candidate(); }
    catch (error) { throw frontendError(`Could not instantiate frontend definition from ${file}: ${error.message}`, 'FRONTEND_DEFINITION_LOAD_FAILED', { file }, error); }
  }
  if (!candidate || typeof candidate !== 'object') return null;
  const definition = candidate instanceof FrontendApplicationDefinition ? candidate : new FrontendApplicationDefinition(candidate);
  const source = path.relative(root, file).replace(/\\/g, '/');
  return deepFreeze({ ...definition.toJSON(), source, definition });
}
export default FrontendDefinitionRegistry;
