'use strict';

import path from 'node:path';
import { EnvironmentStudioNotFoundError, EnvironmentStudioValidationError } from '../errors/EnvironmentStudioError.js';
import { importFresh, rootOf, walkFiles, within } from '../support/index.js';

export class EnvironmentDefinitionRegistry {
  constructor(options = {}) {
    this.app = options.app || null;
    this.root = rootOf(this.app, options.root);
    this.paths = Object.freeze([...(options.paths || ['app/Environment/Definitions'])]);
    this.maxDefinitions = Math.max(1, Number(options.maxDefinitions) || 4096);
    this.definitions = new Map();
    this.aliases = new Map();
    this.loaded = false;
  }

  register(input, options = {}) {
    const described = typeof input?.describe === 'function' ? input.describe() : input;
    if (!described?.id) throw new EnvironmentStudioValidationError('Environment definition must expose describe() or an id.');
    const id = String(described.id).trim().toLowerCase();
    if (this.definitions.has(id) && options.replace !== true) throw new EnvironmentStudioValidationError(`Duplicate environment definition [${id}].`);
    if (this.definitions.size >= this.maxDefinitions && !this.definitions.has(id)) throw new EnvironmentStudioValidationError(`Environment definition limit (${this.maxDefinitions}) exceeded.`);
    const record = Object.freeze({ ...described, id, source: options.source || described.source || null, Definition: typeof input === 'function' ? input : options.Definition || null });
    this.definitions.set(id, record);
    for (const alias of [described.owner, described.prefix].filter(Boolean)) this.aliases.set(String(alias).toLowerCase(), id);
    return record;
  }

  get(identity, fallback = null) {
    const key = String(identity || '').trim().toLowerCase();
    return this.definitions.get(key) || this.definitions.get(this.aliases.get(key)) || fallback;
  }

  require(identity) {
    const value = this.get(identity);
    if (!value) throw new EnvironmentStudioNotFoundError('Environment module', identity);
    return value;
  }

  list() {
    return [...this.definitions.values()].sort((a, b) => a.id.localeCompare(b.id));
  }

  variables() {
    const rows = [];
    for (const module of this.list()) for (const variable of Object.values(module.variables || {})) rows.push(Object.freeze({ module: module.id, owner: module.owner, fragment: module.fragment, ...variable }));
    return rows.sort((a, b) => a.key.localeCompare(b.key) || a.module.localeCompare(b.module));
  }

  owners() {
    return this.list().map((item) => Object.freeze({ id: item.id, owner: item.owner, prefix: item.prefix, fragment: item.fragment, variables: Object.keys(item.variables || {}).length }));
  }

  conflicts() {
    const owners = new Map();
    const conflicts = [];
    for (const variable of this.variables()) {
      const previous = owners.get(variable.key);
      if (previous && previous.module !== variable.module) conflicts.push(Object.freeze({ key: variable.key, modules: Object.freeze([previous.module, variable.module].sort()) }));
      else owners.set(variable.key, variable);
    }
    const prefixes = this.list().filter((x) => x.prefix);
    for (let i = 0; i < prefixes.length; i += 1) for (let j = i + 1; j < prefixes.length; j += 1) {
      const left = prefixes[i]; const right = prefixes[j];
      if (left.prefix === right.prefix) conflicts.push(Object.freeze({ prefix: left.prefix, modules: Object.freeze([left.id, right.id].sort()) }));
    }
    return conflicts;
  }

  async discover(options = {}) {
    if (this.loaded && options.force !== true) return this.list();
    const files = await walkFiles(this.root, options.paths || this.paths, { maxFiles: this.maxDefinitions, extensions: ['.js', '.mjs'] });
    for (const relative of files) {
      const module = await importFresh(within(this.root, relative));
      const candidates = [module.default, ...Object.values(module)].filter((value, index, all) => value && all.indexOf(value) === index && typeof value?.describe === 'function');
      for (const candidate of candidates) this.register(candidate, { source: relative, replace: options.replace === true });
    }
    this.loaded = true;
    return this.list();
  }

  snapshot() {
    return Object.freeze({ loaded: this.loaded, root: this.root, paths: this.paths, definitions: Object.freeze(this.list()), conflicts: Object.freeze(this.conflicts()) });
  }
}

export default EnvironmentDefinitionRegistry;
