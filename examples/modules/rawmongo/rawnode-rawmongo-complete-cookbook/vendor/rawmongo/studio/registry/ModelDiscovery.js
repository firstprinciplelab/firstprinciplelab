'use strict';

import path from 'node:path';
import { importFresh, rootOf, walkFiles } from '../support/index.js';

export class ModelDiscovery {
  constructor(options = {}) { this.app = options.app || null; this.root = rootOf(this.app, options.root); this.paths = options.paths || ['app/Models']; this.limit = options.limit || 4096; }
  async discover() {
    const output = [];
    for (const relative of this.paths) {
      const directory = path.isAbsolute(relative) ? relative : path.join(this.root, relative);
      for (const file of await walkFiles(directory, { extensions: ['.js', '.mjs'], limit: this.limit })) {
        const module = await importFresh(file);
        for (const value of [module.default, ...Object.values(module)]) {
          if (typeof value !== 'function' || output.some((entry) => entry.model === value)) continue;
          const looksLikeModel = typeof value.query === 'function' || typeof value.find === 'function' || value.collectionName || value.schema;
          if (looksLikeModel) output.push(Object.freeze({ name: value.name, model: value, collection: value.collectionName || null, source: path.relative(this.root, file).split(path.sep).join('/') }));
        }
      }
    }
    return Object.freeze(output.sort((a, b) => String(a.name).localeCompare(String(b.name))));
  }
}
export default ModelDiscovery;
