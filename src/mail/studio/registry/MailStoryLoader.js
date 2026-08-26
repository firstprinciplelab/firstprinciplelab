'use strict';

const { pathToFileURL } = require('node:url');
const { stat } = require('node:fs/promises');
const path = require('node:path');
const { MailStoryNotFoundError } = require('../errors/MailStudioError');
const { clone, ensureInside, kebab, normalizeRelative, walk } = require('../support');

class MailStoryLoader {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.directory = path.resolve(this.root, options.directory || options.path || 'resources/mail/stories');
    ensureInside(this.root, this.directory, 'mail story directory');
    this.extensions = options.extensions || ['.js', '.mjs'];
    this.cache = new Map();
  }

  async list(mailable = null) {
    const files = await walk(this.directory, { extensions: this.extensions, ignorePrivate: true, followSymlinks: false });
    const entries = files.map((file) => this._entry(file));
    const filtered = mailable ? entries.filter((entry) => matchesMailable(entry.mailable, mailable)) : entries;
    return filtered.sort((a, b) => `${a.mailable}:${a.story}`.localeCompare(`${b.mailable}:${b.story}`));
  }

  async load(mailable, story = 'default', context = {}) {
    const entries = await this.list(mailable);
    const normalizedStory = kebab(story || 'default');
    const entry = entries.find((candidate) => kebab(candidate.story) === normalizedStory);
    if (!entry) throw new MailStoryNotFoundError(mailable, story, { details: { available: entries.map((candidate) => candidate.story) } });
    const info = await stat(entry.absolute);
    const cacheKey = `${entry.absolute}:${info.mtimeMs}`;
    let module = this.cache.get(cacheKey);
    if (!module) {
      module = await import(`${pathToFileURL(entry.absolute).href}?rawnode_mail_story_v=${Math.trunc(info.mtimeMs)}`);
      this.cache.set(cacheKey, module);
    }
    const exported = module.default ?? module.story ?? module[entry.story] ?? module;
    const resolved = typeof exported === 'function' ? await exported(context) : exported;
    if (!resolved || typeof resolved !== 'object') throw new TypeError(`Mail story [${mailable}:${story}] must return an object.`);
    const data = resolved.data && typeof resolved.data === 'object' ? resolved.data : resolved;
    return Object.freeze({
      mailable: entry.mailable,
      story: entry.story,
      source: entry.relativePath,
      data: Object.freeze(clone(data)),
      context: Object.freeze(clone(resolved.context || {})),
      metadata: Object.freeze(clone(resolved.metadata || {})),
    });
  }

  _entry(file) {
    const absolute = ensureInside(this.directory, file, 'mail story');
    const relative = path.relative(this.directory, absolute).split(path.sep).join('/');
    const parts = relative.split('/');
    const filename = parts.pop();
    const story = path.basename(filename, path.extname(filename));
    const mailable = parts.join('/') || 'default';
    return Object.freeze({
      mailable,
      story,
      absolute,
      relativePath: path.relative(this.root, absolute).split(path.sep).join('/'),
    });
  }
}

function matchesMailable(candidate, requested) {
  const left = kebab(candidate).replace(/-mail$/, '');
  const right = kebab(requested).replace(/-mail$/, '');
  return left === right || left.endsWith(`-${right}`) || right.endsWith(`-${left}`);
}

module.exports = MailStoryLoader;
module.exports.MailStoryLoader = MailStoryLoader;
