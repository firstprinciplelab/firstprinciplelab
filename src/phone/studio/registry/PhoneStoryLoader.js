'use strict';

import path from 'node:path';
import { PhoneStoryNotFoundError } from '../errors/PhoneStudioError.js';
import { clone, ensureInside, importFile, kebab, normalizeRelative, walk } from '../support/index.js';

export class PhoneStoryLoader {
  constructor(options = {}) { this.root = path.resolve(options.root || process.cwd()); this.directory = ensureInside(this.root, path.resolve(this.root, options.directory || 'resources/phone/stories'), 'phone stories path'); this.cache = new Map(); }
  async load(definition, story = 'default', options = {}) {
    const key = `${kebab(String(definition).replace(/Message$/, ''))}:${kebab(story || 'default')}`;
    if (this.cache.has(key) && options.refresh !== true) return clone(this.cache.get(key), { circular: 'throw' });
    const [definitionSlug, storySlug] = key.split(':');
    const candidates = [path.join(this.directory, definitionSlug, `${storySlug}.js`), path.join(this.directory, definitionSlug, `${storySlug}.mjs`)];
    for (const file of candidates) {
      try {
        const imported = await importFile(file); const value = imported.default || imported.story || imported;
        const storyValue = typeof value === 'function' ? await value(options) : value;
        const normalized = Object.freeze({ definition: definitionSlug, story: storySlug, data: clone(storyValue?.data ?? storyValue ?? {}, { circular: 'throw' }), context: clone({ ...(storyValue?.context || {}), ...(storyValue?.consent !== undefined ? { consent: storyValue.consent } : {}) }, { circular: 'throw' }), expected: clone(storyValue?.expected || {}, { circular: 'throw' }), consent: clone(storyValue?.consent ?? storyValue?.context?.consent ?? null, { circular: 'throw' }), source: normalizeRelative(path.relative(this.root, file)) });
        this.cache.set(key, normalized); return clone(normalized, { circular: 'throw' });
      } catch (error) { if (error.code !== 'ERR_MODULE_NOT_FOUND' && error.code !== 'ENOENT') throw error; }
    }
    throw new PhoneStoryNotFoundError(definitionSlug, storySlug);
  }
  async list(definition = null) {
    const files = await walk(this.directory, { extensions: ['.js', '.mjs'] });
    const wanted = definition ? kebab(String(definition).replace(/Message$/, '')) : null;
    return files.map((file) => { const relative = normalizeRelative(path.relative(this.directory, file)); const parts = relative.split('/'); const story = path.basename(parts.pop(), path.extname(file)); const definitionSlug = parts.join('/'); return { definition: definitionSlug, story, source: normalizeRelative(path.relative(this.root, file)) }; }).filter((entry) => !wanted || entry.definition === wanted).sort((a, b) => `${a.definition}:${a.story}`.localeCompare(`${b.definition}:${b.story}`));
  }
  clear() { this.cache.clear(); }
}
export default PhoneStoryLoader;
