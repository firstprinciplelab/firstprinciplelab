'use strict';

import { PipelineDepthError, PipelineResolutionError } from '../errors/SupportError.js';
import { isClass, isMissingResolutionError, safeResolveAsync } from '../safe.js';
import { normalizePipelineDescriptor } from './PipelineDescriptor.js';

export class PipelineResolver {
  constructor(options = {}) {
    this.app = options.app || null;
    this.container = options.container || this.app?.container || this.app || null;
    this.aliases = new Map();
    this.protocolAliases = new Map();
    this.maxMiddleware = Math.max(1, Number(options.maxMiddleware ?? options.maxDepth) || 128);
    this.errorFactory = typeof options.errorFactory === 'function' ? options.errorFactory : null;
    this.frozen = false;
    for (const [name, value] of Object.entries(options.aliases || {})) this.alias(name, value);
    for (const [protocol, aliases] of Object.entries(options.protocolAliases || {})) {
      for (const [name, value] of Object.entries(aliases || {})) this.alias(name, value, protocol);
    }
  }

  alias(name, value, protocol = '*') {
    if (this.frozen) throw this._error('resolution', 'Pipeline resolver is frozen.', { code: 'SUPPORT_PIPELINE_RESOLVER_FROZEN' });
    const map = protocol === '*' ? this.aliases : this._protocolMap(protocol);
    map.set(String(name), value);
    return this;
  }
  unalias(name, protocol = '*') { if (this.frozen) return false; return (protocol === '*' ? this.aliases : this.protocolAliases.get(String(protocol)))?.delete(String(name)) || false; }
  freeze() { this.frozen = true; return this; }

  prepare(list, options = {}) {
    const values = Array.isArray(list) ? list : list == null ? [] : [list];
    if (values.length > this.maxMiddleware) {
      if (this.errorFactory) throw this.errorFactory('depth', `Pipeline stack exceeds ${this.maxMiddleware} entries.`, { maxDepth: this.maxMiddleware, protocol: options.protocol });
      throw new PipelineDepthError(this.maxMiddleware, { details: { protocol: options.protocol } });
    }
    return values.map((entry) => normalizePipelineDescriptor(entry, options));
  }

  async resolve(descriptor, context = {}) {
    descriptor = normalizePipelineDescriptor(descriptor, { protocol: descriptor?.protocol || context.protocol });
    if (!descriptor.enabled(context)) return { skipped: true, target: null, parameters: descriptor.parameters, descriptor };
    let target = descriptor.target;
    if (typeof target === 'string') target = await this._resolveString(target, descriptor.protocol || context.protocol, context.container || this.container, context);
    if (typeof target === 'function' && isClass(target)) {
      const resolved = await this._resolveContainer(context.container || this.container, target, context);
      target = resolved ?? new target(this.app || context.app || null);
    }
    if (!target && descriptor.required !== false) {
      throw this._error('resolution', `Unable to resolve middleware '${descriptor.display}'.`, { descriptor, protocol: descriptor.protocol || context.protocol });
    }
    return { target, parameters: descriptor.parameters, descriptor, skipped: !target };
  }

  async _resolveString(name, protocol, container, context, visited = new Set()) {
    const key = String(name);
    if (visited.has(key)) {
      throw this._error('resolution', `Middleware alias cycle detected at '${key}'.`, {
        code: 'SUPPORT_PIPELINE_ALIAS_CYCLE',
        name: key,
        protocol,
        aliases: [...visited, key],
      });
    }
    visited.add(key);

    const protocolMap = this.protocolAliases.get(String(protocol));
    const hasProtocolAlias = protocolMap?.has(key) === true;
    const hasGlobalAlias = this.aliases.has(key);
    if (hasProtocolAlias || hasGlobalAlias) {
      const value = hasProtocolAlias ? protocolMap.get(key) : this.aliases.get(key);
      if (typeof value !== 'string') return value;
      return await this._resolveString(value, protocol, container, context, visited);
    }

    const candidates = protocol
      ? [`middleware.${protocol}.${key}`, `middleware.${key}`, key]
      : [`middleware.${key}`, key];
    let lastError = null;
    for (const candidate of candidates) {
      try {
        const value = await this._resolveContainer(container, candidate, context);
        if (value != null) return value;
      } catch (error) {
        lastError = error;
        if (!isMissingResolutionError(error)) throw error;
      }
    }
    throw this._error('resolution', `Middleware '${key}' is not registered${protocol ? ` for protocol '${protocol}'` : ''}.`, { cause: lastError, name: key, protocol });
  }

  async _resolveContainer(container, key, context) {
    if (!container) return null;
    return await safeResolveAsync(container, key, null, { metadata: { pipeline: context?.name || null } });
  }

  _protocolMap(protocol) {
    const name = String(protocol);
    let map = this.protocolAliases.get(name);
    if (!map) { map = new Map(); this.protocolAliases.set(name, map); }
    return map;
  }

  _error(kind, message, details = {}) {
    if (this.errorFactory) return this.errorFactory(kind, message, details);
    const { cause, code, ...metadata } = details;
    return new PipelineResolutionError(message, { cause, code: code || 'SUPPORT_PIPELINE_RESOLUTION_FAILED', details: metadata });
  }

  snapshot() {
    return Object.freeze({
      frozen: this.frozen,
      maxMiddleware: this.maxMiddleware,
      aliases: Object.freeze(Object.fromEntries(this.aliases)),
      protocolAliases: Object.freeze(Object.fromEntries(Array.from(this.protocolAliases, ([protocol, aliases]) => [protocol, Object.fromEntries(aliases)]))),
    });
  }
}

export default PipelineResolver;
