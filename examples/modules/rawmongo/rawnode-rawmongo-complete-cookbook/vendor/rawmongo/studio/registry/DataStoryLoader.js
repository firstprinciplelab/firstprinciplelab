'use strict';

import path from 'node:path';
import { importFresh, rootOf, walkFiles } from '../support/index.js';

export class DataStoryLoader {
  constructor(options = {}) { this.app = options.app || null; this.root = rootOf(this.app, options.root); this.paths = Object.freeze([...(options.paths || ['resources/data/stories'])]); this.maxStories = options.maxStories || 10_000; this.records = new Map(); this.loaded = false; }
  key(subject, story = 'default') { return `${String(subject).trim()}:${String(story || 'default').trim()}`; }
  register(subject, story, value, options = {}) { const key = this.key(subject, story); this.records.set(key, Object.freeze({ key, subject: String(subject), story: String(story || 'default'), value, source: options.source || null })); return this.records.get(key); }
  async discover(options = {}) {
    if (this.loaded && !options.refresh) return this.list();
    if (options.refresh) this.records.clear();
    for (const relative of options.paths || this.paths) {
      const directory = path.isAbsolute(relative) ? relative : path.join(this.root, relative);
      for (const file of await walkFiles(directory, { extensions: ['.js', '.mjs'], limit: this.maxStories })) {
        const module = await importFresh(file); const value = module.default ?? module.story ?? module;
        const rel = path.relative(directory, file).split(path.sep);
        const subject = module.subject || rel.slice(0, -1).join('/') || path.basename(file, path.extname(file));
        const story = module.name || path.basename(file, path.extname(file));
        this.register(subject, story, value, { source: path.relative(this.root, file).split(path.sep).join('/') });
      }
    }
    this.loaded = true; return this.list();
  }
  list(subject = null) { return Object.freeze([...this.records.values()].filter((record) => !subject || record.subject === subject).sort((a, b) => a.key.localeCompare(b.key))); }
  async get(subject, story = 'default', options = {}) { await this.discover(options); const record = this.records.get(this.key(subject, story)); if (!record) throw new Error(`Data story not found: ${subject}:${story}`); return record; }
}
export default DataStoryLoader;
