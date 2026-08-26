'use strict';

import path from 'node:path';
import {
  importFresh,
  resolveInside,
  rootOf,
  walkFiles,
} from './support.js';

function findDefinition(module) {
  return [module?.default, ...Object.values(module || {})]
    .find((value) => typeof value === 'function' && typeof value.describe === 'function') || null;
}

export class SecurityDefinitionRegistry {
  constructor(options = {}) {
    this.app = options.app || null;
    this.root = path.resolve(options.root || rootOf(this.app));
    this.paths = (options.paths || ['app/Security', 'resources/security/stories'])
      .map((entry) => resolveInside(this.root, entry, 'Security definition path'));
    this.maxDefinitions = Math.max(1, Number(options.maxDefinitions) || 10_000);
    this.entries = new Map();
    this.revision = 0;
    this.discovered = false;
  }

  register(input, options = {}) {
    const contract = typeof input?.describe === 'function' ? input.describe() : input;
    if (!contract?.kind || !contract?.id) throw new TypeError('Security definition requires kind and id.');
    const key = `${contract.kind}:${contract.id}`;
    if (this.entries.has(key) && options.replace !== true) throw new Error(`Security definition [${key}] is already registered.`);
    if (!this.entries.has(key) && this.entries.size >= this.maxDefinitions) {
      throw new RangeError(`Security definitions exceed ${this.maxDefinitions}.`);
    }
    this.entries.set(key, contract);
    this.revision += 1;
    return contract;
  }

  get(id, kind = null) {
    const value = String(id || '').trim();
    if (kind) return this.entries.get(`${kind}:${value}`) || null;
    const matches = [...this.entries.values()].filter((entry) => entry.id === value);
    return matches.length === 1 ? matches[0] : null;
  }

  require(id, kind = null) {
    const value = this.get(id, kind);
    if (!value) throw new Error(`Security definition [${kind ? `${kind}:` : ''}${id}] was not found or is ambiguous.`);
    return value;
  }

  all(kind = null) {
    return [...this.entries.values()]
      .filter((entry) => !kind || entry.kind === kind)
      .sort((a, b) => `${a.kind}:${a.id}`.localeCompare(`${b.kind}:${b.id}`));
  }

  async discover() {
    const files = [];
    for (const directory of this.paths) {
      files.push(...await walkFiles(directory, { maxFiles: this.maxDefinitions * 3 }));
    }
    const issues = [];
    for (const file of files) {
      try {
        const definition = findDefinition(await importFresh(file));
        if (definition) this.register(definition);
      } catch (error) {
        issues.push({
          code: 'SECURITY_DEFINITION_LOAD_FAILED',
          severity: 'error',
          file,
          message: error.message,
        });
      }
    }
    this.discovered = true;
    return { files: files.length, definitions: this.entries.size, issues };
  }
}

class TypedRegistry {
  constructor(definitions, kind) { this.definitions = definitions; this.kind = kind; }
  register(value, options) { return this.definitions.register(value, options); }
  get(id) { return this.definitions.get(id, this.kind); }
  require(id) { return this.definitions.require(id, this.kind); }
  all() { return this.definitions.all(this.kind); }
}

export class SecurityOperationRegistry extends TypedRegistry {
  constructor(definitions) { super(definitions, 'operation'); }
}
export class SecurityPlaybookRegistry extends TypedRegistry {
  constructor(definitions) { super(definitions, 'playbook'); }
}
export class SecurityBaselineRegistry extends TypedRegistry {
  constructor(definitions) { super(definitions, 'baseline'); }
}
export class SecurityExceptionRegistry extends TypedRegistry {
  constructor(definitions) { super(definitions, 'exception'); }
  active() { return this.all().filter((entry) => !entry.expired); }
}
export class SecurityIntegrationRegistry extends TypedRegistry {
  constructor(definitions) { super(definitions, 'integration'); }
}
