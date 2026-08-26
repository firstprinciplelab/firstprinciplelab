'use strict';

const { pathToFileURL } = require('node:url');
const { readFile, stat } = require('node:fs/promises');
const path = require('node:path');
const Mailable = require('../contracts/Mailable');
const { MailableNotFoundError, MailStudioConfigurationError } = require('../errors/MailStudioError');
const { ensureInside, kebab, normalizeRelative, pascal, sha256, walk } = require('../support');

class MailableRegistry {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.directory = path.resolve(this.root, options.directory || options.path || 'app/Mail');
    ensureInside(this.root, this.directory, 'mailable directory');
    this.strict = options.strict !== false;
    this.extensions = options.extensions || ['.js', '.mjs'];
    this.entries = new Map();
    this.aliases = new Map();
    this.files = new Map();
    this.discovered = false;
    this.version = 0;
  }

  register(name, MailableClass, options = {}) {
    if (!isMailableClass(MailableClass)) throw new TypeError(`Mailable [${name}] must be a class exposing envelope() or content().`);
    const canonical = String(name || MailableClass.mailName || MailableClass.name).trim();
    if (!canonical) throw new TypeError('Mailable registration requires a name.');
    const existing = this.entries.get(canonical);
    if (existing && existing.MailableClass !== MailableClass && options.replace !== true) {
      throw new MailStudioConfigurationError(`Mailable [${canonical}] is already registered.`, { details: { canonical } });
    }
    const entry = Object.freeze({
      name: canonical,
      id: MailableClass.id || kebab(canonical.replace(/Mail$/, '')),
      category: MailableClass.category || 'transactional',
      queued: MailableClass.queued === true,
      MailableClass,
      source: options.source || null,
      relativePath: options.relativePath || null,
      exportName: options.exportName || 'default',
      checksum: options.checksum || null,
      modifiedAt: options.modifiedAt || null,
    });
    this.entries.set(canonical, entry);
    const aliases = new Set([
      canonical,
      canonical.toLowerCase(),
      entry.id,
      kebab(canonical),
      pascal(canonical),
      canonical.replace(/Mail$/, ''),
      kebab(canonical.replace(/Mail$/, '')),
      ...(options.aliases || []),
    ].filter(Boolean).map(String));
    for (const alias of aliases) this._alias(alias, canonical, options.replace === true);
    this.version += 1;
    return entry;
  }

  async discover(options = {}) {
    if (this.discovered && options.refresh !== true) return this.list();
    const files = await walk(this.directory, { extensions: this.extensions, ignorePrivate: true, followSymlinks: false });
    if (options.refresh === true) {
      this.entries.clear(); this.aliases.clear(); this.files.clear(); this.version += 1;
    }
    const failures = [];
    for (const file of files) {
      try { await this._loadFile(file, options); }
      catch (error) {
        failures.push({ file, error });
        if (this.strict || options.failFast === true) throw error;
      }
    }
    this.discovered = true;
    return { entries: this.list(), failures };
  }

  async _loadFile(file, options = {}) {
    const absolute = ensureInside(this.directory, file, 'mailable source');
    const info = await stat(absolute);
    const previous = this.files.get(absolute);
    if (previous && previous.mtimeMs === info.mtimeMs && options.refresh !== true) return previous.entries;
    const url = `${pathToFileURL(absolute).href}?rawnode_mail_v=${Math.trunc(info.mtimeMs)}`;
    const module = await import(url);
    const loaded = [];
    const candidates = new Map();
    if (module.default) candidates.set('default', module.default);
    for (const [name, value] of Object.entries(module)) if (name !== 'default') candidates.set(name, value);
    for (const [exportName, value] of candidates) {
      if (!isMailableClass(value)) continue;
      const relativePath = path.relative(this.root, absolute).split(path.sep).join('/');
      const name = value.mailName || value.name || exportName;
      const entry = this.register(name, value, {
        source: absolute,
        relativePath,
        exportName,
        modifiedAt: new Date(info.mtimeMs).toISOString(),
        checksum: sha256(await readFile(absolute)),
        replace: options.replace === true,
        aliases: [path.basename(absolute, path.extname(absolute)), relativePath.replace(/\.(?:m?js)$/i, '')],
      });
      loaded.push(entry);
    }
    if (!loaded.length && this.strict) {
      throw new MailStudioConfigurationError(`Mail file [${absolute}] does not export a mailable class.`);
    }
    this.files.set(absolute, { mtimeMs: info.mtimeMs, entries: loaded });
    return loaded;
  }

  has(name) { return !!this._canonical(name); }

  get(name) {
    const canonical = this._canonical(name);
    if (!canonical) throw new MailableNotFoundError(name, { details: { available: this.names() } });
    return this.entries.get(canonical);
  }

  async instantiate(name, data = {}, context = {}) {
    if (!this.discovered) await this.discover();
    const entry = this.get(name);
    const Klass = entry.MailableClass;
    let instance;
    if (typeof Klass.fromData === 'function') instance = await Klass.fromData(data, context);
    else instance = new Klass(data, context);
    if (!instance || typeof instance !== 'object') throw new TypeError(`Mailable factory [${entry.name}] did not return an object.`);
    return instance;
  }

  names() { return Array.from(this.entries.keys()).sort((a, b) => a.localeCompare(b)); }

  list() {
    return Array.from(this.entries.values()).map((entry) => Object.freeze({
      name: entry.name,
      id: entry.id,
      category: entry.category,
      queued: entry.queued,
      source: entry.relativePath,
      exportName: entry.exportName,
      checksum: entry.checksum,
      modifiedAt: entry.modifiedAt,
    })).sort((a, b) => a.name.localeCompare(b.name));
  }

  snapshot() {
    return Object.freeze({
      discovered: this.discovered,
      version: this.version,
      count: this.entries.size,
      aliases: this.aliases.size,
      files: this.files.size,
      directory: path.relative(this.root, this.directory).split(path.sep).join('/'),
    });
  }

  manifest() {
    return Object.freeze({
      schemaVersion: 1,
      root: this.root,
      directory: path.relative(this.root, this.directory).split(path.sep).join('/'),
      generatedAt: new Date().toISOString(),
      version: this.version,
      count: this.entries.size,
      entries: Object.freeze(this.list()),
    });
  }

  clear() { this.entries.clear(); this.aliases.clear(); this.files.clear(); this.discovered = false; this.version += 1; }

  _canonical(name) {
    const key = String(name || '').trim();
    if (!key) return null;
    if (this.entries.has(key)) return key;
    return this.aliases.get(key) || this.aliases.get(key.toLowerCase()) || null;
  }

  _alias(alias, canonical, replace) {
    const key = String(alias || '').trim();
    if (!key) return;
    for (const candidate of new Set([key, key.toLowerCase()])) {
      const existing = this.aliases.get(candidate);
      if (existing && existing !== canonical && !replace && this.strict) {
        throw new MailStudioConfigurationError(`Mailable alias [${candidate}] conflicts between [${existing}] and [${canonical}].`);
      }
      if (!existing || replace) this.aliases.set(candidate, canonical);
    }
  }
}

function isMailableClass(value) {
  if (typeof value !== 'function') return false;
  if (value === Mailable || value.prototype instanceof Mailable) return true;
  const proto = value.prototype || {};
  return typeof proto.envelope === 'function' || typeof proto.content === 'function' || value.isMailable === true;
}

module.exports = MailableRegistry;
module.exports.MailableRegistry = MailableRegistry;
module.exports.isMailableClass = isMailableClass;
