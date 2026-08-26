'use strict';

import path from 'node:path';
import { exists, importFresh, kebab, rootOf, walk, deepFreeze } from '../support/index.js';
import { SdspaStoryDefinition } from '../contracts/SdspaStoryDefinition.js';
import { SdspaStudioNotFoundError } from '../errors/SdspaStudioError.js';

export class SdspaStoryLoader {
  constructor(options = {}) {
    this.root = rootOf(options.app, options.root || process.cwd());
    this.directory = String(options.directory || 'resources/sdspa/stories');
    this.maxStories = Math.max(1, Number(options.maxStories || 20_000));
    this.records = new Map(); this.discovered = false; this.issues = [];
  }
  key(subject, name = 'default') { return `${kebab(subject)}:${kebab(name || 'default')}`; }
  async discover(options = {}) {
    if (this.discovered && options.refresh !== true) return this.list();
    this.records.clear(); this.issues = [];
    const directory = path.resolve(this.root, this.directory);
    if (await exists(directory)) {
      for (const file of await walk(directory, { extensions: ['.js', '.mjs'], maxFiles: this.maxStories })) {
        try {
          const module = await importFresh(file, options.refresh === true);
          const value = module.default || module.story || module;
          const relative = path.relative(directory, file).replaceAll('\\', '/').replace(/\.(?:m?js)$/i, '');
          const parts = relative.split('/');
          const story = SdspaStoryDefinition.from({ subject: parts.at(-2) || parts[0], name: parts.at(-1) || 'default', ...(value || {}) });
          this.records.set(this.key(story.subject, story.name), deepFreeze({ file: path.relative(this.root, file).replaceAll('\\', '/'), story }));
        } catch (error) { this.issues.push({ level: 'error', code: 'SDSPA_STORY_IMPORT_FAILED', file: path.relative(this.root, file), message: error.message }); }
      }
    }
    this.discovered = true; return this.list();
  }
  async get(subject, name = 'default') { await this.discover(); const record = this.records.get(this.key(subject, name)); if (!record) throw new SdspaStudioNotFoundError('SDSPA story', `${subject}/${name}`); return record.story; }
  async list(subject = null) { const values = [...this.records.values()].map((record) => ({ file: record.file, ...record.story.toJSON() })); return values.filter((record) => !subject || kebab(record.subject) === kebab(subject)).sort((a, b) => `${a.subject}:${a.name}`.localeCompare(`${b.subject}:${b.name}`)); }
  snapshot() { return deepFreeze({ discovered: this.discovered, count: this.records.size, issues: [...this.issues] }); }
}
export default SdspaStoryLoader;
