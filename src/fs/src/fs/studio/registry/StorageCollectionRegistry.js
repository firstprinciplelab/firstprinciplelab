'use strict';

import path from 'node:path';
import { readFile } from 'node:fs/promises';
import StorageCollectionDefinition from '../contracts/StorageCollectionDefinition.js';
import { ensureInside, importFile, kebab, normalizeRelative, sha256, walk } from '../support/index.js';
import { StorageCollectionNotFoundError, StorageStudioConfigurationError } from '../errors/StorageStudioError.js';

export class StorageCollectionRegistry {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.directory = normalizeRelative(options.directory || 'app/Storage/Collections');
    this.strict = options.strict !== false;
    this.entries = new Map();
    this.discovered = false;
  }

  async discover(options = {}) {
    if (this.discovered && options.refresh !== true) return this.list();
    const base = ensureInside(this.root, path.join(this.root, this.directory), 'storage collection directory');
    const files = await walk(base, { extensions: ['.js', '.mjs'] });
    const next = new Map();
    for (const file of files.sort()) {
      if (path.basename(file).startsWith('_')) continue;
      try {
        const bytes = await readFile(file);
        const module = await importFile(file);
        const exported = module.default ?? module.collection ?? module;
        const value = typeof exported === 'function' ? new exported() : exported;
        const definition = StorageCollectionDefinition.create(typeof value?.describe === 'function' ? value.describe() : value);
        if (next.has(definition.name)) throw new StorageStudioConfigurationError(`Duplicate storage collection [${definition.name}].`);
        next.set(definition.name, Object.freeze({ definition, relativePath: path.relative(this.root, file).split(path.sep).join('/'), checksum: sha256(bytes), bytes: bytes.length }));
      } catch (error) { if (this.strict) throw error; }
    }
    this.entries = next;
    this.discovered = true;
    return this.list();
  }

  get(name) {
    const key = kebab(name);
    const entry = this.entries.get(key) || [...this.entries.values()].find((item) => item.definition.name === name);
    if (!entry) throw new StorageCollectionNotFoundError(name);
    return entry;
  }
  list() { return [...this.entries.values()].map((entry) => ({ ...entry.definition.toJSON(), relativePath: entry.relativePath, checksum: entry.checksum, bytes: entry.bytes })).sort((a, b) => a.name.localeCompare(b.name)); }
  snapshot() { return { discovered: this.discovered, count: this.entries.size, entries: this.list() }; }
}

export default StorageCollectionRegistry;
