'use strict';

import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { deepFreeze, frontendError, importFresh, inside, normalizeIdentifier } from '../support/index.js';

export class FrontendStoryLoader {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.directory = path.resolve(this.root, options.directory || 'resources/frontend/stories');
    this.maxStories = Number(options.maxStories) || 10_000;
    this.cache = new Map();
  }

  async list(subject = null, options = {}) {
    const records = await this.discover(options);
    if (!subject) return records;
    const id = normalizeIdentifier(subject);
    return records.filter((record) => record.subject === id);
  }

  async discover(options = {}) {
    if (this.cache.size && options.refresh !== true) return [...this.cache.values()];
    if (!inside(this.root, this.directory)) throw frontendError('Frontend story directory escapes application root.', 'FRONTEND_STORY_PATH_ESCAPE');
    const output = new Map();
    let count = 0;
    const visit = async (directory) => {
      let entries;
      try { entries = await readdir(directory, { withFileTypes: true }); }
      catch (error) { if (error?.code === 'ENOENT') return; throw error; }
      entries.sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        if (entry.name.startsWith('.') || entry.name.startsWith('_')) continue;
        const absolute = path.join(directory, entry.name);
        if (entry.isDirectory()) await visit(absolute);
        else if (entry.isFile() && /\.(?:js|mjs|json)$/i.test(entry.name)) {
          if (++count > this.maxStories) throw frontendError(`Frontend story limit exceeded: ${this.maxStories}`, 'FRONTEND_STORY_LIMIT');
          const relative = path.relative(this.directory, absolute).replace(/\\/g, '/');
          const pieces = relative.replace(/\.(?:js|mjs|json)$/i, '').split('/');
          const subject = normalizeIdentifier(pieces.slice(0, -1).join('-') || pieces[0]);
          const name = normalizeIdentifier(pieces.at(-1));
          let value;
          if (absolute.endsWith('.json')) value = JSON.parse(await import('node:fs/promises').then(({ readFile }) => readFile(absolute, 'utf8')));
          else { const module = await importFresh(absolute); value = module.default ?? module.story ?? module; }
          const record = deepFreeze({ id: `${subject}:${name}`, subject, name, source: relative, data: normalizeStory(value) });
          if (output.has(record.id)) throw frontendError(`Duplicate frontend story: ${record.id}`, 'FRONTEND_STORY_DUPLICATE');
          output.set(record.id, record);
        }
      }
    };
    await visit(this.directory);
    this.cache = output;
    return [...output.values()].sort((a, b) => a.id.localeCompare(b.id));
  }

  async load(subject, name = 'default', options = {}) {
    await this.discover(options);
    const id = `${normalizeIdentifier(subject)}:${normalizeIdentifier(name)}`;
    const record = this.cache.get(id);
    if (!record) throw frontendError(`Frontend story not found: ${id}`, 'FRONTEND_STORY_NOT_FOUND');
    return record;
  }

  clear() { this.cache.clear(); }
}
function normalizeStory(value) {
  if (typeof value === 'function') value = value();
  if (!value || typeof value !== 'object') return { props: {}, state: {}, context: {}, viewport: null };
  return { props: { ...(value.props || value.data || {}) }, state: { ...(value.state || {}) }, context: { ...(value.context || {}) }, viewport: value.viewport || null, route: value.route || null, network: value.network || null, metadata: { ...(value.metadata || {}) } };
}
export default FrontendStoryLoader;
