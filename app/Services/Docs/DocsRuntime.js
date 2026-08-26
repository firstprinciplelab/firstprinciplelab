'use strict';

import path from 'node:path';
import docsConfig from '../../../config/docs.js';
import { DocsCatalog } from './DocsCatalog.js';
import { DocsManifest } from './DocsManifest.js';
import { DocsNavigation } from './DocsNavigation.js';
import { DocsSearchIndex } from './DocsSearchIndex.js';
import { DocsVersionManager } from './DocsVersionManager.js';
import { DocsMetrics } from './DocsMetrics.js';

const RUNTIMES = new Map();

export class DocsRuntime {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.config = options.config || docsConfig;
    this.catalog = new DocsCatalog(this.config);
    this.manifest = new DocsManifest({ root: this.root, config: this.config, catalog: this.catalog });
    this.navigation = new DocsNavigation(this.catalog, this.config);
    this.search = new DocsSearchIndex(this.catalog, this.config.search || {});
    this.versions = new DocsVersionManager(this.config);
    this.metrics = new DocsMetrics({ prefix: 'rawnode_docs' });
    this.readyPromise = null;
  }

  async ready() {
    if (!this.readyPromise) {
      this.readyPromise = this.manifest.load().then(() => {
        this.search.rebuild();
        return this;
      }).catch((error) => {
        this.readyPromise = null;
        this.metrics.error(error);
        throw error;
      });
    }
    return await this.readyPromise;
  }

  health() {
    return {
      ok: this.manifest.loaded && this.catalog.list().length > 0,
      pages: this.catalog.list().length,
      manifestLoaded: this.manifest.loaded,
      buildId: this.config.shellBuildId,
      layout: this.config.layout,
      target: this.config.target,
      layoutTarget: this.config.layoutTarget,
      metrics: this.metrics.snapshot(),
    };
  }
}

export function getDocsRuntime(options = {}) {
  const root = path.resolve(options.root || process.cwd());
  if (!RUNTIMES.has(root)) RUNTIMES.set(root, new DocsRuntime({ ...options, root }));
  return RUNTIMES.get(root);
}

export function clearDocsRuntime(root = process.cwd()) {
  return RUNTIMES.delete(path.resolve(root));
}

export default DocsRuntime;
