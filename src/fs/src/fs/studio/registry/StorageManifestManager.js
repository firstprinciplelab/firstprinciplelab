'use strict';

import path from 'node:path';
import { readFile } from 'node:fs/promises';
import {
  atomicWrite,
  ensureInside,
  fileExists,
  normalizeRelative,
  readJsonFile,
  sha256,
  stableStringify,
  walk,
} from '../support/index.js';
import { StorageIntegrityError, StorageStudioConfigurationError } from '../errors/StorageStudioError.js';

export class StorageManifestManager {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.path = normalizeRelative(options.path || 'storage/framework/storage/manifest.json');
    this.registry = options.registry || null;
    this.collections = options.collections || null;
    this.storyLoader = options.storyLoader || null;
    this.viewsPath = normalizeRelative(options.viewsPath || 'resources/views/storage');
    this.maxEntries = Math.max(1, Number(options.maxEntries || 50_000));
  }

  absolutePath() { return ensureInside(this.root, path.join(this.root, this.path), 'storage manifest'); }

  async build(options = {}) {
    await this.registry?.discover?.({ refresh: options.refresh === true });
    await this.collections?.discover?.({ refresh: options.refresh === true });
    const assets = this.registry?.list?.() || [];
    const collections = this.collections?.list?.() || [];
    const stories = options.includeStories === false ? [] : (await this.storyLoader?.list?.() || []);
    const files = new Map();
    for (const item of [...assets, ...collections, ...stories]) {
      if (item.relativePath && item.checksum) files.set(item.relativePath, { path: item.relativePath, sha256: item.checksum, bytes: item.bytes ?? null, kind: item.story ? 'story' : item.assets ? 'collection' : 'asset' });
      else if (item.relativePath) await addFile(files, this.root, item.relativePath, item.story ? 'story' : 'source');
    }
    const viewRoot = ensureInside(this.root, path.join(this.root, this.viewsPath), 'storage views');
    for (const file of await walk(viewRoot, { extensions: ['.rnv', '.md'] })) {
      await addFile(files, this.root, path.relative(this.root, file).split(path.sep).join('/'), file.endsWith('.md') ? 'markdown' : 'view');
      if (files.size > this.maxEntries) throw new StorageStudioConfigurationError(`Storage manifest exceeds ${this.maxEntries} entries.`);
    }
    const fileEntries = [...files.values()].sort((a, b) => a.path.localeCompare(b.path));
    const manifest = {
      schemaVersion: 1,
      module: 'rawnode-storage-studio',
      generatedAt: new Date().toISOString(),
      root: '.',
      counts: { assets: assets.length, collections: collections.length, stories: stories.length, files: fileEntries.length },
      assets,
      collections,
      stories,
      files: fileEntries,
    };
    manifest.integrity = { algorithm: 'sha256', digest: sha256(stableStringify({ ...manifest, generatedAt: undefined, integrity: undefined })) };
    const target = this.absolutePath();
    if (options.write !== false) await atomicWrite(target, `${JSON.stringify(manifest, null, 2)}\n`, { root: this.root, mode: 0o644 });
    return Object.freeze(manifest);
  }

  async load(options = {}) {
    const target = this.absolutePath();
    const manifest = await readJsonFile(target, null);
    if (!manifest && options.required === true) throw new StorageIntegrityError(`Storage manifest is required but missing: ${this.path}`, { code: 'STORAGE_MANIFEST_MISSING' });
    return manifest;
  }

  async verify(options = {}) {
    const manifest = await this.load({ required: options.required === true });
    if (!manifest) return { ok: true, exists: false, missing: [], changed: [], checked: 0 };
    const missing = [];
    const changed = [];
    for (const entry of manifest.files || []) {
      const absolute = ensureInside(this.root, path.join(this.root, normalizeRelative(entry.path)), 'manifest source');
      if (!await fileExists(absolute)) { missing.push(entry.path); continue; }
      const bytes = await readFile(absolute);
      const actual = sha256(bytes);
      if (actual !== entry.sha256) changed.push({ path: entry.path, expected: entry.sha256, actual });
    }
    const digest = sha256(stableStringify({ ...manifest, generatedAt: undefined, integrity: undefined }));
    const digestValid = !manifest.integrity?.digest || manifest.integrity.digest === digest;
    return { ok: digestValid && missing.length === 0 && changed.length === 0, exists: true, digestValid, expectedDigest: manifest.integrity?.digest || null, actualDigest: digest, missing, changed, checked: (manifest.files || []).length };
  }
}

async function addFile(map, root, relativePath, kind) {
  const normalized = normalizeRelative(relativePath);
  const absolute = ensureInside(root, path.join(root, normalized), 'manifest file');
  if (!await fileExists(absolute)) return;
  const bytes = await readFile(absolute);
  map.set(normalized, { path: normalized, sha256: sha256(bytes), bytes: bytes.length, kind });
}

export default StorageManifestManager;
