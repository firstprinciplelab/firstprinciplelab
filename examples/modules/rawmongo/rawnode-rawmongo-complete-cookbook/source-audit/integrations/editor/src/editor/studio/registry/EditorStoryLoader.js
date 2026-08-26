'use strict';

import path from 'node:path';
import { importFresh, kebab, resolveInside, walkFiles } from '../support/index.js';
import { EditorDefinitionNotFoundError, EditorStudioValidationError } from '../errors/EditorStudioError.js';

export class EditorStoryLoader {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.directory = resolveInside(this.root, options.directory || 'resources/editor/stories');
    this.cache = new Map();
  }

  directoryFor(definition) { return path.join(this.directory, kebab(String(definition).replace(/Editor$/, ''))); }

  async list(definition = null) {
    const root = definition ? this.directoryFor(definition) : this.directory;
    const files = await walkFiles(root, { extensions: ['.js', '.mjs', '.json'] });
    return Object.freeze(files.map((file) => {
      const relative = path.relative(this.directory, file).split(path.sep).join('/');
      const parts = relative.split('/');
      const fileName = parts.pop();
      return Object.freeze({ definition: parts.join('/'), name: fileName.replace(/\.(?:m?js|json)$/i, ''), path: relative });
    }));
  }

  async load(definition, story = 'default', options = {}) {
    const key = `${kebab(String(definition).replace(/Editor$/, ''))}:${story}`;
    if (this.cache.has(key) && options.refresh !== true) return this.cache.get(key);
    const directory = this.directoryFor(definition);
    let file = null;
    for (const extension of ['.js', '.mjs', '.json']) {
      const candidate = path.join(directory, `${String(story)}${extension}`);
      try { await import('node:fs/promises').then(({ access }) => access(candidate)); file = candidate; break; } catch {}
    }
    if (!file) throw new EditorDefinitionNotFoundError(`${definition}:${story}`, { details: { kind: 'story' } });
    let value;
    if (file.endsWith('.json')) value = JSON.parse(await import('node:fs/promises').then(({ readFile }) => readFile(file, 'utf8')));
    else {
      const module = await importFresh(file, { cache: options.cache === true });
      value = module.default ?? module.story ?? module;
    }
    if (typeof value === 'function') value = await value(options.context || {});
    if (!value || typeof value !== 'object') throw new EditorStudioValidationError(`Editor story [${definition}:${story}] must resolve to an object.`);
    const normalized = Object.freeze({ name: String(story), definition: String(definition), document: value.document || value.data?.document || value.data || {}, variables: Object.freeze({ ...(value.variables || value.context?.variables || {}) }), context: Object.freeze({ ...(value.context || {}) }), metadata: Object.freeze({ ...(value.metadata || {}) }), source: path.relative(this.root, file).split(path.sep).join('/') });
    this.cache.set(key, normalized);
    return normalized;
  }

  clear() { const size = this.cache.size; this.cache.clear(); return size; }
}
export default EditorStoryLoader;
