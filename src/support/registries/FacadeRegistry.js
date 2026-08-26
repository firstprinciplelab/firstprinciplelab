'use strict';

import { FacadeContractError, FacadeFrozenError } from '../errors/SupportError.js';
import { uniqueStrings } from '../safe.js';

export class FacadeRegistry {
  constructor(options = {}) {
    this.maxFacades = Math.max(1, Number(options.maxFacades) || 1_024);
    this.duplicatePolicy = options.duplicatePolicy || 'replace-same';
    this.values = new Map();
    this.targets = new WeakMap();
    this.frozen = false;
  }

  register(name, input = {}, options = {}) {
    if (this.frozen) throw new FacadeFrozenError();
    const normalizedName = String(name || input.name || input.facadeName || '').trim();
    if (!normalizedName) throw new FacadeContractError('Facade registration requires a stable name.');
    const accessors = uniqueStrings(input.accessors?.length ? input.accessors : input.accessor ?? input.getAccessor?.());
    if (!accessors.length) throw new FacadeContractError(`Facade '${normalizedName}' requires at least one accessor.`);
    const descriptor = Object.freeze({
      name: normalizedName,
      accessors: Object.freeze(accessors),
      owner: input.owner || 'support',
      cache: input.cache || 'none',
      requiredMethods: Object.freeze(uniqueStrings(input.requiredMethods)),
      aliases: Object.freeze(uniqueStrings(input.aliases).filter((alias) => alias !== normalizedName)),
      deprecated: input.deprecated === true,
      metadata: Object.freeze({ ...(input.metadata || {}) }),
      target: input.target || null,
    });
    const existing = this.values.get(normalizedName);
    const replace = options.replace === true || this.duplicatePolicy === 'replace' || (this.duplicatePolicy === 'replace-same' && existing && sameDescriptor(existing, descriptor));
    if (existing && !replace) throw new FacadeContractError(`Facade '${normalizedName}' is already registered.`, { code: 'SUPPORT_FACADE_DUPLICATE' });
    if (!existing && this.all().length >= this.maxFacades) throw new FacadeContractError(`Facade registry exceeds ${this.maxFacades} entries.`, { code: 'SUPPORT_FACADE_LIMIT' });

    for (const key of [normalizedName, ...descriptor.aliases]) {
      const collision = this.values.get(key);
      if (collision && collision !== existing && options.replaceAliases !== true) {
        throw new FacadeContractError(`Facade name or alias '${key}' is already owned by '${collision.name}'.`, {
          code: 'SUPPORT_FACADE_ALIAS_COLLISION',
          details: { facade: normalizedName, alias: key, owner: collision.name },
        });
      }
    }

    if (existing) {
      for (const [key, value] of this.values) if (value === existing) this.values.delete(key);
      if (existing.target && (typeof existing.target === 'function' || typeof existing.target === 'object')) this.targets.delete(existing.target);
    }
    if (options.replaceAliases === true) {
      for (const key of [normalizedName, ...descriptor.aliases]) {
        const collision = this.values.get(key);
        if (!collision) continue;
        for (const [candidate, value] of this.values) if (value === collision) this.values.delete(candidate);
        if (collision.target && (typeof collision.target === 'function' || typeof collision.target === 'object')) this.targets.delete(collision.target);
      }
    }

    this.values.set(normalizedName, descriptor);
    if (descriptor.target && (typeof descriptor.target === 'function' || typeof descriptor.target === 'object')) this.targets.set(descriptor.target, descriptor);
    for (const alias of descriptor.aliases) this.values.set(alias, descriptor);
    return descriptor;
  }


  get(nameOrTarget) {
    if ((typeof nameOrTarget === 'function' || typeof nameOrTarget === 'object') && nameOrTarget) return this.targets.get(nameOrTarget) || null;
    return this.values.get(String(nameOrTarget)) || null;
  }
  has(name) { return this.values.has(String(name)); }
  all() { return Array.from(new Set(this.values.values())).sort((a, b) => a.name.localeCompare(b.name)); }
  freeze() { this.frozen = true; return this; }
  unfreeze() { this.frozen = false; return this; }
  snapshot() { return Object.freeze({ frozen: this.frozen, count: this.all().length, facades: Object.freeze(this.all().map((entry) => ({ ...entry, target: entry.target?.name || null }))) }); }
}

function sameDescriptor(left, right) {
  return left.name === right.name && left.accessors.join('|') === right.accessors.join('|') && left.owner === right.owner;
}

export const defaultFacadeRegistry = new FacadeRegistry();
export default FacadeRegistry;
