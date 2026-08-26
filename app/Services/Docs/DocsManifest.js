'use strict';
// app/Services/Docs/DocsManifest.js

import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { DocsManifestError } from './DocsError.js';
import { sha256, stableJson, secureEqualText } from './DocsSecurity.js';

export class DocsManifest {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.config = options.config || {};
    this.catalog = options.catalog || null;
    this.file = path.resolve(this.root, this.config.manifestPath || 'storage/framework/docs/manifest.json');
    this.loaded = false;
    this.value = null;
  }

  async load(options = {}) {
    if (this.loaded && options.refresh !== true) return this.value;
    let manifest = null;
    try {
      manifest = JSON.parse(await readFile(this.file, 'utf8'));
    } catch (error) {
      if (this.config.manifestMode === 'production') {
        throw new DocsManifestError('The production documentation manifest is missing or invalid.', { cause: error, code: 'DOCS_MANIFEST_REQUIRED' });
      }
      manifest = await this.build();
    }
    this.validate(manifest);
    this.value = deepFreeze(manifest);
    this.loaded = true;
    this.catalog?.applyManifest?.(manifest.pages);
    return this.value;
  }

  async build() {
    const pages = [];
    for (const entry of this.catalog?.list?.({ includeHidden: true }) || []) {
      const absolute = path.resolve(this.root, entry.sourcePath);
      if (!within(this.root, absolute)) throw new DocsManifestError('Documentation source escapes the application root.', { code: 'DOCS_SOURCE_OUTSIDE_ROOT' });
      let source = '';
      let info = null;
      try {
        [source, info] = await Promise.all([readFile(absolute, 'utf8'), stat(absolute)]);
      } catch (error) {
        throw new DocsManifestError(`Documentation source is missing: ${entry.sourcePath}`, { cause: error, code: 'DOCS_SOURCE_MISSING', details: { page: entry.id } });
      }
      pages.push({
        id: entry.id,
        route: entry.route,
        view: entry.view,
        sourcePath: entry.sourcePath,
        contentHash: sha256(source),
        sourceBytes: Buffer.byteLength(source),
        lastModified: this.config.buildTimestamp || info.mtime.toISOString(),
      });
    }
    const payload = {
      schemaVersion: 1,
      buildId: this.config.shellBuildId,
      importMapBuildId: this.config.importMapBuildId,
      generatedAt: this.config.buildTimestamp || new Date().toISOString(),
      pages,
    };
    payload.integrity = sha256(stableJson(payload));
    return payload;
  }

  validate(manifest) {
    if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) throw new DocsManifestError('Documentation manifest must be an object.');
    if (manifest.schemaVersion !== 1) throw new DocsManifestError('Unsupported documentation manifest schema.', { code: 'DOCS_MANIFEST_SCHEMA_UNSUPPORTED' });
    if (!Array.isArray(manifest.pages) || manifest.pages.length > 10_000) throw new DocsManifestError('Documentation manifest page list is invalid.');
    const ids = new Set();
    for (const page of manifest.pages) {
      if (!page?.id || ids.has(page.id)) throw new DocsManifestError('Documentation manifest contains a duplicate or missing page id.');
      ids.add(page.id);
      if (!/^[a-f0-9]{64}$/.test(String(page.contentHash || ''))) throw new DocsManifestError(`Documentation page hash is invalid: ${page.id}`);
    }
    if (this.config.manifestIntegrity && !secureEqualText(this.config.manifestIntegrity, manifest.integrity)) {
      throw new DocsManifestError('Documentation manifest integrity verification failed.', { code: 'DOCS_MANIFEST_INTEGRITY_FAILED' });
    }
    return true;
  }

  publicSnapshot() {
    const value = this.value;
    if (!value) return null;
    return {
      schemaVersion: value.schemaVersion,
      buildId: value.buildId,
      importMapBuildId: value.importMapBuildId,
      generatedAt: value.generatedAt,
      integrity: value.integrity,
      pages: value.pages.map(({ id, route, view, contentHash, lastModified }) => ({ id, route, view, contentHash, lastModified })),
    };
  }
}

function within(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
}

export default DocsManifest;
