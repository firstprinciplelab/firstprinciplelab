'use strict';

import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { ensureInside, importFile, kebab, normalizeRelative, sha256, walk } from '../support/index.js';
import { StorageStudioConfigurationError } from '../errors/StorageStudioError.js';

export class StorageStoryLoader {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.directory = normalizeRelative(options.directory || 'resources/storage/stories');
    this.cache = new Map();
  }

  async list(definition = null) {
    const base = ensureInside(this.root, path.join(this.root, this.directory), 'storage stories directory');
    const files = await walk(base, { extensions: ['.js', '.mjs', '.json'] });
    const output = [];
    const requested = definition ? kebab(String(definition)) : null;
    for (const file of files.sort()) {
      const relative = path.relative(base, file).split(path.sep).join('/');
      const parts = relative.split('/');
      const definitionId = parts.shift();
      const story = parts.join('/').replace(/\.(?:m?js|json)$/i, '');
      if (!definitionId || !story || (requested && requested !== definitionId)) continue;
      output.push({ definition: definitionId, story, relativePath: path.relative(this.root, file).split(path.sep).join('/') });
    }
    return output;
  }

  async load(definition, story = 'default', options = {}) {
    const definitionId = kebab(String(definition || ''));
    const storyId = kebab(story || 'default');
    if (!definitionId || !storyId) throw new StorageStudioConfigurationError('Storage story requires a definition and story name.');
    const base = ensureInside(this.root, path.join(this.root, this.directory, definitionId), 'storage story directory');
    const candidates = ['.js', '.mjs', '.json'].map((extension) => ensureInside(base, path.join(base, `${storyId}${extension}`), 'storage story'));
    let file = null;
    for (const candidate of candidates) {
      try { await readFile(candidate); file = candidate; break; } catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    if (!file) throw new StorageStudioConfigurationError(`Storage story [${definitionId}/${storyId}] was not found.`, { code: 'STORAGE_STORY_NOT_FOUND' });
    const bytes = await readFile(file);
    const cacheKey = `${file}:${sha256(bytes)}`;
    if (this.cache.has(cacheKey) && options.refresh !== true) return this.cache.get(cacheKey);
    let exported;
    if (file.endsWith('.json')) exported = JSON.parse(bytes.toString('utf8'));
    else { const module = await importFile(file); exported = module.default ?? module.story ?? module; }
    const value = typeof exported === 'function' ? await exported(options.context || {}) : exported;
    if (!value || typeof value !== 'object') throw new StorageStudioConfigurationError(`Storage story [${definitionId}/${storyId}] must export an object or factory.`);
    const result = Object.freeze({
      definition: definitionId,
      story: storyId,
      relativePath: path.relative(this.root, file).split(path.sep).join('/'),
      checksum: sha256(bytes),
      data: Object.freeze({ ...(value.data || {}) }),
      expected: Object.freeze({ ...(value.expected || {}) }),
      source: value.source || null,
      filename: value.filename || value.data?.filename || null,
      contentType: value.contentType || value.data?.contentType || null,
      content: value.content ?? value.source ?? null,
      options: Object.freeze({ ...(value.options || {}) }),
    });
    this.cache.set(cacheKey, result);
    return result;
  }
}

export default StorageStoryLoader;
