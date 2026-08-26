'use strict';

import path from 'node:path';
import { readFile, stat } from 'node:fs/promises';
import StoredAssetDefinition from '../contracts/StoredAssetDefinition.js';
import {
  ensureInside,
  importFile,
  kebab,
  normalizeRelative,
  sha256,
  walk,
} from '../support/index.js';
import {
  StorageDefinitionNotFoundError,
  StorageStudioConfigurationError,
} from '../errors/StorageStudioError.js';

export class StorageAssetRegistry {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.directory = normalizeRelative(options.directory || 'app/Storage/Assets');
    this.strict = options.strict !== false;
    this.entries = new Map();
    this.aliases = new Map();
    this.discovered = false;
    this.revision = 0;
  }

  async discover(options = {}) {
    if (this.discovered && options.refresh !== true) return this.list();
    const base = ensureInside(this.root, path.join(this.root, this.directory), 'storage asset directory');
    const files = await walk(base, { extensions: ['.js', '.mjs'] });
    const next = new Map();
    const aliases = new Map();
    const diagnostics = [];

    for (const file of files.sort()) {
      const basename = path.basename(file);
      if (basename.startsWith('_') || basename.startsWith('.')) continue;
      try {
        const source = await readFile(file);
        const module = await importFile(file);
        const exported = module.default ?? module.asset ?? module.definition ?? module;
        const entry = await normalizeEntry(exported, {
          file,
          root: this.root,
          directory: base,
          checksum: sha256(source),
          bytes: source.length,
        });
        if (next.has(entry.name)) throw new StorageStudioConfigurationError(`Duplicate storage asset definition [${entry.name}].`, { code: 'STORAGE_DEFINITION_DUPLICATE' });
        next.set(entry.name, entry);
        for (const alias of entry.aliases) {
          if (aliases.has(alias) && aliases.get(alias) !== entry.name) throw new StorageStudioConfigurationError(`Duplicate storage asset alias [${alias}].`, { code: 'STORAGE_DEFINITION_ALIAS_DUPLICATE' });
          aliases.set(alias, entry.name);
        }
      } catch (error) {
        diagnostics.push({ file: path.relative(this.root, file).split(path.sep).join('/'), error: error?.message || String(error), code: error?.code || null });
        if (this.strict) throw error;
      }
    }

    this.entries = next;
    this.aliases = aliases;
    this.discovered = true;
    this.revision += 1;
    this.diagnostics = Object.freeze(diagnostics);
    return this.list();
  }

  register(name, definition, options = {}) {
    const canonical = String(name || '').trim();
    if (!canonical) throw new StorageStudioConfigurationError('Storage asset registration requires a name.');
    const entry = {
      name: canonical,
      id: kebab(canonical),
      aliases: Object.freeze(new Set([canonical, kebab(canonical), ...(options.aliases || [])])),
      source: options.source || 'runtime',
      relativePath: options.relativePath || null,
      checksum: options.checksum || null,
      bytes: options.bytes || null,
      exported: definition,
      instantiate: (data = {}, context = {}) => instantiateDefinition(definition, data, context),
    };
    if (this.entries.has(canonical) && options.replace !== true) throw new StorageStudioConfigurationError(`Storage asset definition [${canonical}] is already registered.`);
    this.entries.set(canonical, Object.freeze(entry));
    for (const alias of entry.aliases) this.aliases.set(String(alias).toLowerCase(), canonical);
    this.revision += 1;
    return this;
  }

  resolveName(name) {
    const raw = String(name || '').trim();
    if (this.entries.has(raw)) return raw;
    return this.aliases.get(raw.toLowerCase()) || this.aliases.get(kebab(raw)) || null;
  }

  get(name) {
    const canonical = this.resolveName(name);
    if (!canonical) throw new StorageDefinitionNotFoundError(name, { details: { available: this.names().slice(0, 100) } });
    return this.entries.get(canonical);
  }

  instantiate(name, data = {}, context = {}) { return this.get(name).instantiate(data, context); }
  has(name) { return !!this.resolveName(name); }
  names() { return [...this.entries.keys()].sort((a, b) => a.localeCompare(b)); }
  list() {
    return this.names().map((name) => {
      const entry = this.entries.get(name);
      return Object.freeze({ name: entry.name, id: entry.id, source: entry.source, relativePath: entry.relativePath, checksum: entry.checksum, bytes: entry.bytes, aliases: [...entry.aliases] });
    });
  }
  snapshot() { return Object.freeze({ discovered: this.discovered, revision: this.revision, count: this.entries.size, diagnostics: this.diagnostics || [], entries: this.list() }); }
}

async function normalizeEntry(exported, meta) {
  let constructor = exported;
  if (exported && typeof exported === 'object' && typeof exported.default === 'function') constructor = exported.default;
  const className = typeof constructor === 'function' ? constructor.name : (exported?.name || path.basename(meta.file, path.extname(meta.file)));
  const canonical = String(constructor?.storageName || constructor?.definitionName || className || '').trim();
  if (!canonical) throw new StorageStudioConfigurationError(`Unable to identify storage asset definition from ${meta.file}.`);
  const id = kebab(canonical);
  const relativePath = path.relative(meta.root, meta.file).split(path.sep).join('/');
  const aliases = new Set([canonical, canonical.toLowerCase(), id, kebab(canonical), path.basename(meta.file, path.extname(meta.file))]);
  for (const alias of constructor?.aliases || exported?.aliases || []) aliases.add(String(alias));
  return Object.freeze({
    name: canonical,
    id,
    source: 'file',
    relativePath,
    checksum: meta.checksum,
    bytes: meta.bytes,
    mtimeMs: (await stat(meta.file)).mtimeMs,
    aliases: Object.freeze([...aliases]),
    exported,
    instantiate: (data = {}, context = {}) => instantiateDefinition(exported, data, context),
  });
}

function instantiateDefinition(exported, data, context) {
  const target = exported?.default ?? exported;
  if (typeof target === 'function') {
    try {
      const instance = new target(data, { context });
      if (instance instanceof StoredAssetDefinition || typeof instance.describe === 'function') return instance;
      return instance;
    } catch (error) {
      if (/is not a constructor/i.test(error?.message || '')) return target(data, { context });
      throw error;
    }
  }
  if (target && typeof target === 'object') {
    if (typeof target.create === 'function') return target.create(data, { context });
    return Object.freeze({ ...target, data: Object.freeze({ ...(target.data || {}), ...(data || {}) }) });
  }
  throw new StorageStudioConfigurationError('Storage asset definition must export a class, factory, or object.');
}

export default StorageAssetRegistry;
