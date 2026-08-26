'use strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { digest, importFresh, rootOf, walkFiles } from '../support/index.js';

export class CacheStoryLoader {
  constructor(options = {}) {
    this.app = options.app || null;
    this.root = rootOf(this.app, options.root);
    this.paths = options.paths || ['resources/cache/stories'];
    this.maxStories = Math.max(1, Number(options.maxStories) || 10_000);
    this.records = new Map();
    this.discovered = false;
  }

  async discover(options = {}) {
    if (this.discovered && !options.refresh) return this.list();
    this.records.clear();
    const files = await walkFiles(this.paths, { root: this.root, maxFiles: this.maxStories });
    for (const file of files) {
      const module = await importFresh(file.path, options.refresh === true);
      const exported = module.default ?? module.story ?? module;
      const relative = file.relative.split('/');
      const story = path.basename(file.path, path.extname(file.path));
      const subject = exported.subject || relative.at(-2) || 'cache';
      const value = exported.value ?? exported;
      const key = `${subject}:${exported.story || story}`;
      this.records.set(key, Object.freeze({
        key,
        subject,
        story: exported.story || story,
        value,
        faults: exported.faults || {},
        metadata: exported.metadata || {},
        source: file.relative,
        sourceSha256: digest(await readFile(file.path)),
      }));
    }
    this.discovered = true;
    return this.list();
  }

  list(subject = null) {
    return Object.freeze([...this.records.values()]
      .filter((record) => !subject || record.subject === subject)
      .sort((a, b) => a.key.localeCompare(b.key)));
  }

  async get(subject, story = 'default') {
    await this.discover();
    return this.records.get(`${subject}:${story}`) || null;
  }
}
export default CacheStoryLoader;
