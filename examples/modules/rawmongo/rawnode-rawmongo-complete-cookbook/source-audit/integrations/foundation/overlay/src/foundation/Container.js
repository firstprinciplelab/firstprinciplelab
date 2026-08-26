'use strict';
// src/foundation/Container.js

import ServiceContainer, { MissingServiceError } from './ServiceContainer.js';

/**
 * V1-compatible Container facade backed by the enterprise ServiceContainer.
 *
 * Existing semantics are preserved:
 * - bind/singleton/scoped/instance return undefined
 * - static dependencies and static inject remain supported
 * - constructor parameter-name inference remains the final fallback
 * - bindings, instances, aliases, and scopedInstances remain inspectable
 */
export class Container extends ServiceContainer {
  constructor(options = {}) {
    super(options.use || ((key) => key), options.logger || console, {
      ...options,
      profile: options.profile || 'v1',
      strictRequestScope: options.strictRequestScope ?? false,
    });

    this.bindings = new Map();
    this.instances = new Map();
    this.scopedInstances = this._scopeALS;
  }

  bind(abstract, concrete = null, shared = false) {
    if (!concrete) concrete = abstract;
    this.bindings.set(abstract, { concrete, shared: !!shared });
    super.bind(abstract, concrete, shared ? 'singleton' : 'transient');

    const entry = this.services.get(abstract);
    if (entry?.kind === 'class') entry.deps = this.getDependencies(entry.ctor);
    return undefined;
  }

  singleton(abstract, concrete = null) {
    this.bind(abstract, concrete, true);
    return undefined;
  }

  scoped(abstract, concrete = null) {
    if (!concrete) concrete = abstract;
    this.bindings.set(abstract, { concrete, shared: false, scoped: true });
    super.bind(abstract, concrete, 'request');

    const entry = this.services.get(abstract);
    if (entry?.kind === 'class') entry.deps = this.getDependencies(entry.ctor);
    return undefined;
  }

  instance(abstract, instance) {
    this.instances.set(abstract, instance);
    super.instance(abstract, instance);
    return undefined;
  }

  resolve(abstract) {
    const canonical = this.aliases.get(abstract) || abstract;

    if (this.instances.has(canonical)) {
      const value = this.instances.get(canonical);
      const entry = this.services.get(canonical);
      if (!entry || entry.instance !== value) super.instance(canonical, value);
      return value;
    }

    const value = super.resolve(abstract);
    const binding = this.bindings.get(canonical);
    if (binding?.shared) this.instances.set(canonical, value);
    return value;
  }

  build(concrete) {
    if (typeof concrete === 'function' && !concrete.prototype) {
      return concrete(this);
    }

    if (typeof concrete === 'function' && concrete.prototype) {
      const dependencies = this.getDependencies(concrete);
      const instances = dependencies.map((dependency) => this.resolve(dependency));
      return new concrete(...instances);
    }

    return concrete;
  }

  getDependencies(concrete) {
    if (concrete.dependencies) return concrete.dependencies;
    if (concrete.inject) return concrete.inject;

    const source = Function.prototype.toString.call(concrete);
    const match = source.match(/constructor\s*\(([^)]*)\)/)
      || source.match(/function\s*[^(]*\(([^)]*)\)/)
      || source.match(/\(([^)]*)\)\s*=>/);

    if (!match) return [];
    return match[1]
      .split(',')
      .map((argument) => argument.trim())
      .filter(Boolean);
  }

  runScoped(callback) {
    return this.runInRequestScope(callback);
  }

  has(key) {
    const canonical = this.aliases.get(key) || key;
    return this.bindings.has(canonical)
      || this.instances.has(canonical)
      || super.has(canonical);
  }

  _getAutowireDefinition(serviceKey) {
    let definition = this._autowireCache.get(serviceKey);
    if (definition) return definition;

    let moduleValue;
    if (typeof serviceKey === 'function' || (typeof serviceKey === 'object' && serviceKey !== null)) {
      moduleValue = serviceKey;
    } else {
      try {
        moduleValue = this.use(serviceKey);
      } catch (error) {
        throw new MissingServiceError(serviceKey, error);
      }
    }

    if (typeof moduleValue === 'function') {
      definition = {
        kind: 'class',
        value: moduleValue,
        deps: this.getDependencies(moduleValue),
      };
    } else if (moduleValue && typeof moduleValue === 'object') {
      definition = { kind: 'object', value: moduleValue, deps: null };
    } else {
      throw new MissingServiceError(serviceKey);
    }

    this._autowireCache.set(serviceKey, definition);
    return definition;
  }
}

export default Container;
