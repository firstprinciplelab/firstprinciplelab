'use strict';

import path from 'node:path';
import PhoneMessageDefinition from '../contracts/PhoneMessageDefinition.js';
import { PhoneDefinitionInvalidError, PhoneDefinitionNotFoundError } from '../errors/PhoneStudioError.js';
import { ensureInside, importFile, kebab, normalizeRelative, walk } from '../support/index.js';

export class PhoneMessageRegistry {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.directory = ensureInside(this.root, path.resolve(this.root, options.directory || 'app/Phone/Messages'), 'phone message definitions path');
    this.strict = options.strict !== false;
    this.entries = new Map();
    this.aliases = new Map();
    this.discovered = false;
    this._discovering = null;
  }

  async discover(options = {}) {
    if (this.discovered && options.refresh !== true) return this.list();
    if (this._discovering) return this._discovering;
    this._discovering = (async () => {
      const files = await walk(this.directory, { extensions: ['.js', '.mjs'] });
      const next = new Map();
      const aliases = new Map();
      for (const file of files) {
        const base = path.basename(file);
        if (base.startsWith('_') || base.startsWith('.')) continue;
        const relative = normalizeRelative(path.relative(this.directory, file));
        if (isSupportArtifact(relative)) continue;
        const imported = await importFile(file);
        const exported = imported.default || firstDefinitionExport(imported);
        if (typeof exported !== 'function') {
          if (this.strict) throw new PhoneDefinitionInvalidError(`Phone definition [${relative}] must export a class.`);
          continue;
        }
        const prototype = exported.prototype;
        if (!(prototype instanceof PhoneMessageDefinition) && typeof prototype?.content !== 'function' && typeof prototype?.envelope !== 'function') {
          if (this.strict) throw new PhoneDefinitionInvalidError(`Phone definition [${relative}] does not expose content() or envelope().`);
          continue;
        }
        const name = String(exported.messageName || exported.name || path.basename(file, path.extname(file))).trim();
        const key = canonical(name);
        if (!key) throw new PhoneDefinitionInvalidError(`Phone definition [${relative}] has no usable name.`);
        if (next.has(key)) throw new PhoneDefinitionInvalidError(`Duplicate phone message definition [${name}].`);
        const entry = Object.freeze({ name, key, slug: kebab(name.replace(/Message$/, '')), file, relativePath: normalizeRelative(path.relative(this.root, file)), Definition: exported });
        next.set(key, entry);
        for (const alias of new Set([name, key, entry.slug, name.replace(/Message$/, ''), relative.replace(/\.(?:m?js)$/i, ''), relative])) aliases.set(canonical(alias), key);
      }
      this.entries = next; this.aliases = aliases; this.discovered = true;
      return this.list();
    })().finally(() => { this._discovering = null; });
    return this._discovering;
  }

  register(name, Definition, options = {}) {
    if (typeof Definition !== 'function') throw new PhoneDefinitionInvalidError('Phone definition must be a class.');
    const key = canonical(name || Definition.messageName || Definition.name);
    if (!key) throw new PhoneDefinitionInvalidError('Phone definition name is required.');
    if (this.entries.has(key) && options.replace !== true) throw new PhoneDefinitionInvalidError(`Phone definition [${name}] is already registered.`);
    const entry = Object.freeze({ name: name || Definition.name, key, slug: kebab(String(name || Definition.name).replace(/Message$/, '')), file: options.file || null, relativePath: options.relativePath || null, Definition });
    this.entries.set(key, entry); this.aliases.set(key, key); this.aliases.set(canonical(entry.slug), key); return entry;
  }

  resolve(name) {
    const lookup = canonical(name);
    const key = this.aliases.get(lookup) || lookup;
    const entry = this.entries.get(key);
    if (!entry) throw new PhoneDefinitionNotFoundError(name);
    return entry;
  }
  has(name) { try { this.resolve(name); return true; } catch { return false; } }
  async instantiate(name, data = {}, context = {}) { const { Definition } = this.resolve(name); return new Definition(data, context); }
  list() { return Array.from(this.entries.values()).map(({ Definition, ...entry }) => ({ ...entry, className: Definition.name })).sort((a, b) => a.name.localeCompare(b.name)); }
  clear() { this.entries.clear(); this.aliases.clear(); this.discovered = false; }
}
function canonical(value) { return String(value || '').trim().replace(/\\/g, '/').replace(/\.(?:m?js)$/i, '').replace(/[^A-Za-z0-9]+/g, '').toLowerCase(); }
function firstDefinitionExport(module) { return Object.values(module).find((value) => typeof value === 'function' && (value.prototype instanceof PhoneMessageDefinition || typeof value.prototype?.content === 'function' || typeof value.prototype?.envelope === 'function')); }
function isSupportArtifact(relative) {
  const first = String(relative || '').split('/')[0].toLowerCase();
  return new Set(['receipts', 'policies', 'concerns', 'listeners', 'support']).has(first);
}
export default PhoneMessageRegistry;
