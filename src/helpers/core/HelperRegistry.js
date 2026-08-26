'use strict';

import { EventEmitter } from 'node:events';
import { HelperDefinition } from './HelperDefinition.js';
import { HelperPolicy } from './HelperPolicy.js';
import {
  HelperCollisionError,
  HelperNotFoundError,
} from '../errors/HelperError.js';
import { deepFreeze } from '../support/safe.js';

export class HelperRegistry extends EventEmitter {
  constructor(options = {}) {
    super();
    this.setMaxListeners(0);
    this.policy = options.policy instanceof HelperPolicy
      ? options.policy
      : new HelperPolicy(options);
    this.definitions = new Map();
    this.aliases = new Map();
    this.owners = new Map();
    this.tags = new Map();
    this.compiled = false;
    this.frozen = false;
    this.collisions = [];
  }

  register(input, options = {}) {
    const definition = input instanceof HelperDefinition
      ? input
      : new HelperDefinition(input);
    const namePolicy = options.collisionPolicy || this.policy.profile.collisionPolicy;
    const aliasPolicy = options.aliasCollisionPolicy || this.policy.profile.aliasCollisionPolicy;
    const existing = this.definitions.get(definition.name) || null;
    const existingAliasCanonical = this.aliases.get(definition.name) || null;
    const existingAliasOwner = existingAliasCanonical
      ? this.definitions.get(existingAliasCanonical) || null
      : null;

    if (existing) {
      this._recordCollision(definition.name, existing, definition, 'name');
      if (namePolicy === 'preserve' || namePolicy === 'ignore') return existing;
      if (namePolicy !== 'replace') {
        throw new HelperCollisionError(definition.name, {
          owner: definition.owner,
          details: { existingOwner: existing.owner },
        });
      }
    }

    if (existingAliasOwner) {
      this._recordCollision(definition.name, existingAliasOwner, definition, 'name-alias');
      if (namePolicy === 'preserve' || namePolicy === 'ignore') return existingAliasOwner;
      if (namePolicy !== 'replace') {
        throw new HelperCollisionError(definition.name, {
          owner: definition.owner,
          details: {
            existingOwner: existingAliasOwner.owner,
            existingCanonical: existingAliasCanonical,
            incomingCanonicalCollidesWithAlias: true,
          },
        });
      }
    }

    const skippedAliases = new Set();
    const replacedAliases = new Set();
    for (const alias of definition.aliases) {
      const aliasCanonical = this.aliases.get(alias) || null;
      const canonicalDefinition = this.definitions.get(alias) || null;
      const aliasOwner = canonicalDefinition
        || (aliasCanonical ? this.definitions.get(aliasCanonical) : null);
      if (!aliasOwner) continue;

      this._recordCollision(
        alias,
        aliasOwner,
        definition,
        canonicalDefinition ? 'alias-name' : 'alias',
      );

      if (aliasPolicy === 'preserve' || aliasPolicy === 'ignore') {
        skippedAliases.add(alias);
        continue;
      }
      if (aliasPolicy !== 'replace') {
        throw new HelperCollisionError(alias, {
          owner: definition.owner,
          details: {
            alias: true,
            existingOwner: aliasOwner.owner,
            existingCanonical: aliasCanonical || alias,
          },
        });
      }
      if (canonicalDefinition) {
        throw new HelperCollisionError(alias, {
          code: 'HELPER_ALIAS_CANONICAL_COLLISION',
          owner: definition.owner,
          details: {
            alias: true,
            canonicalProtected: true,
            existingOwner: canonicalDefinition.owner,
          },
        });
      }
      replacedAliases.add(alias);
    }

    const existingAliasCount = existing
      ? [...this.aliases.values()].filter((canonical) => canonical === existing.name).length
      : 0;
    const projectedAliases = Math.max(
      0,
      this.aliases.size
        - existingAliasCount
        - replacedAliases.size
        - (existingAliasCanonical ? 1 : 0),
    );
    const incomingAliases = definition.aliases.length - skippedAliases.size;
    this.policy.assertRegistration(definition, {
      helpers: this.definitions.size - (existing ? 1 : 0),
      aliases: projectedAliases,
      incomingAliases,
    });

    if (existing) this.remove(existing.name);
    if (existingAliasCanonical) this.aliases.delete(definition.name);
    for (const alias of replacedAliases) this.aliases.delete(alias);

    this.definitions.set(definition.name, definition);
    for (const alias of definition.aliases) {
      if (skippedAliases.has(alias)) continue;
      if (!this.aliases.has(alias) && !this.definitions.has(alias)) {
        this.aliases.set(alias, definition.name);
      }
    }

    let owner = this.owners.get(definition.owner);
    if (!owner) {
      owner = new Set();
      this.owners.set(definition.owner, owner);
    }
    owner.add(definition.name);

    for (const tag of definition.tags) {
      let entries = this.tags.get(tag);
      if (!entries) {
        entries = new Set();
        this.tags.set(tag, entries);
      }
      entries.add(definition.name);
    }

    this.compiled = false;
    this.emit('registered', definition);
    return definition;
  }

  registerMany(definitions = [], options = {}) {
    return (definitions || []).map((definition) => this.register(definition, options));
  }

  resolve(name, options = {}) {
    const key = String(name || '').trim();
    const canonical = this.aliases.get(key) || key;
    const definition = this.definitions.get(canonical) || null;
    if (!definition && options.required !== false) throw new HelperNotFoundError(key);
    return definition;
  }

  has(name) { return !!this.resolve(name, { required: false }); }

  canonical(name) {
    const key = String(name);
    return this.aliases.get(key) || (this.definitions.has(key) ? key : null);
  }

  aliasesFor(name) {
    const canonical = this.canonical(name);
    if (!canonical) return [];
    return [...this.aliases]
      .filter(([, target]) => target === canonical)
      .map(([alias]) => alias)
      .sort((left, right) => left.localeCompare(right));
  }

  remove(name) {
    this.policy.assertMutable();
    const definition = this.resolve(name, { required: false });
    if (!definition) return false;
    this.definitions.delete(definition.name);
    for (const [alias, canonical] of [...this.aliases]) {
      if (canonical === definition.name) this.aliases.delete(alias);
    }
    this.owners.get(definition.owner)?.delete(definition.name);
    if (this.owners.get(definition.owner)?.size === 0) this.owners.delete(definition.owner);
    for (const tag of definition.tags) {
      this.tags.get(tag)?.delete(definition.name);
      if (this.tags.get(tag)?.size === 0) this.tags.delete(tag);
    }
    this.compiled = false;
    this.emit('removed', definition);
    return true;
  }

  removeOwner(owner) {
    const names = [...(this.owners.get(String(owner)) || [])];
    for (const name of names) this.remove(name);
    return names.length;
  }

  list(options = {}) {
    let values = [...this.definitions.values()];
    if (options.owner) values = values.filter((entry) => entry.owner === options.owner);
    if (options.kind) values = values.filter((entry) => entry.kind === options.kind);
    if (options.scope) values = values.filter((entry) => entry.scope === options.scope);
    if (options.target) values = values.filter((entry) => entry.targets.includes(options.target));
    if (options.tag) values = values.filter((entry) => entry.tags.includes(options.tag));
    return values.sort((left, right) => left.name.localeCompare(right.name));
  }

  tagged(tag) {
    return [...(this.tags.get(String(tag)) || [])]
      .map((name) => this.definitions.get(name))
      .filter(Boolean);
  }

  byOwner(owner) {
    return [...(this.owners.get(String(owner)) || [])]
      .map((name) => this.definitions.get(name))
      .filter(Boolean);
  }

  freeze() {
    this.frozen = true;
    this.policy.freeze();
    return this;
  }

  markCompiled() {
    this.compiled = true;
    return this;
  }

  snapshot() {
    return deepFreeze({
      helpers: this.definitions.size,
      aliases: this.aliases.size,
      owners: this.owners.size,
      tags: this.tags.size,
      compiled: this.compiled,
      frozen: this.frozen,
      collisions: this.collisions.slice(-100),
      definitions: this.list().map((entry) => entry.toJSON()),
    });
  }

  _recordCollision(name, existing, incoming, kind) {
    const record = Object.freeze({
      name,
      kind,
      existingOwner: existing?.owner || null,
      incomingOwner: incoming?.owner || null,
      at: Date.now(),
    });
    this.collisions.push(record);
    if (this.collisions.length > 1_000) this.collisions.shift();
    this.emit('collision', record);
  }
}

export default HelperRegistry;
