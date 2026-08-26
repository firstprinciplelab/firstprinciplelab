'use strict';

// src/view/manifest/ViewManifest.js

import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

function normalizeCompiler(raw) {
  const value = String(raw || 'ir').trim().toLowerCase();
  if (value === 'legacy') return 'legacy';
  return value.startsWith('ir') ? 'ir' : 'ir';
}

function artifactKey({ compiler = 'ir', target = 'ssr', hydrate = false } = {}) {
  return `${normalizeCompiler(compiler)}:${String(target || 'ssr')}:${hydrate ? 1 : 0}`;
}

export class ViewManifest {
  constructor(input = null, options = {}) {
    this.path = options.path || null;
    this.root = options.root ? resolve(options.root) : null;
    this.version = 'rawnode-view-manifest:v1';
    this.createdAt = null;
    this.compilerVersion = null;
    this.directivesVersion = null;
    this.views = Object.create(null);

    if (input && typeof input === 'object') this.loadObject(input);
  }

  static async fromFile(filePath) {
    const raw = await readFile(filePath, 'utf8');
    return new ViewManifest(JSON.parse(raw), { path: filePath });
  }

  loadObject(input = {}) {
    this.version = input.version || this.version;
    this.root = input.root || this.root;
    this.createdAt = input.createdAt || null;
    this.compilerVersion = input.compilerVersion || null;
    this.directivesVersion = input.directivesVersion || null;
    this.views = input.views && typeof input.views === 'object' ? input.views : Object.create(null);
    return this;
  }

  toJSON() {
    return {
      version: this.version,
      root: this.root,
      createdAt: this.createdAt,
      compilerVersion: this.compilerVersion,
      directivesVersion: this.directivesVersion,
      views: this.views,
    };
  }

  snapshot() {
    return {
      version: this.version,
      root: this.root,
      createdAt: this.createdAt,
      views: Object.keys(this.views).length,
    };
  }

  has(viewName, opts = {}) {
    return !!this.get(viewName, opts);
  }

  get(viewName, opts = {}) {
    const rec = this.views[String(viewName)] || this._findByFile(viewName);
    if (!rec) return null;

    const key = artifactKey(opts);
    const artifact = rec.artifacts?.[key] || null;
    return artifact ? { viewName: String(viewName), record: rec, artifact, key } : null;
  }

  async load(viewName, opts = {}) {
    const found = this.get(viewName, opts);
    if (!found) return null;

    const target = String(opts.target || 'ssr');
    const filePath = resolve(found.artifact.file);

    if (target === 'dom') {
      return await readFile(filePath, 'utf8');
    }

    const importUrl = pathToFileURL(filePath).href + `?rnvm=${encodeURIComponent(found.artifact.hash || found.record.hash || Date.now())}`;
    const mod = await import(importUrl);
    return mod.default || mod.render || null;
  }

  _findByFile(viewName) {
    const needle = resolve(String(viewName));
    for (const rec of Object.values(this.views)) {
      if (!rec || !rec.file) continue;
      try {
        if (resolve(rec.file) === needle) return rec;
      } catch {
        // ignore malformed manifest records
      }
    }
    return null;
  }
}

export { artifactKey };
export default ViewManifest;
