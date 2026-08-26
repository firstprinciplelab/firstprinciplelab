'use strict';

import { MiddlewareResolutionError } from './errors/RouteError.js';

export class MiddlewareResolver {
  constructor(options = {}) {
    this.app = options.app || null;
    this.container = options.container || this.app?.container || this.app || null;
    this.aliases = new Map();
    this.protocolAliases = new Map();
    this.maxMiddleware = Math.max(1, Number(options.maxMiddleware) || 128);
    for (const [name, value] of Object.entries(options.aliases || {})) this.alias(name, value);
    for (const [protocol, aliases] of Object.entries(options.protocolAliases || {})) {
      for (const [name, value] of Object.entries(aliases || {})) this.alias(name, value, protocol);
    }
  }

  alias(name, value, protocol = '*') {
    const map = protocol === '*' ? this.aliases : this._protocolMap(protocol);
    map.set(String(name), value);
    return this;
  }

  prepare(list, options = {}) {
    if (!Array.isArray(list)) list = list == null ? [] : [list];
    if (list.length > this.maxMiddleware) throw new MiddlewareResolutionError(`Middleware stack exceeds ${this.maxMiddleware} entries.`, { protocol: options.protocol });
    return list.map((entry) => this._descriptor(entry, options.protocol));
  }

  async resolve(descriptor, context = {}) {
    let target = descriptor.target;
    if (typeof target === 'string') target = await this._resolveString(target, descriptor.protocol, context.container || this.container);
    if (typeof target === 'function' && isClass(target)) {
      const resolved = await resolveContainer(context.container || this.container, target, null);
      target = resolved || new target(this.app || context.app || null);
    }
    if (!target) throw new MiddlewareResolutionError(`Unable to resolve middleware '${descriptor.display}'.`, { protocol: descriptor.protocol });
    return { target, parameters: descriptor.parameters };
  }

  _descriptor(entry, protocol) {
    if (typeof entry === 'string') {
      const [name, raw = ''] = splitOnce(entry, ':');
      return Object.freeze({ target: name, parameters: parseParameters(raw), protocol, display: entry });
    }
    return Object.freeze({ target: entry, parameters: [], protocol, display: entry?.name || entry?.constructor?.name || 'middleware' });
  }

  async _resolveString(name, protocol, container) {
    const protocolMap = this.protocolAliases.get(String(protocol));
    if (protocolMap?.has(name)) return protocolMap.get(name);
    if (this.aliases.has(name)) return this.aliases.get(name);
    const candidates = [`middleware.${protocol}.${name}`, `middleware.${name}`, name];
    for (const candidate of candidates) {
      const value = await resolveContainer(container, candidate, null);
      if (value != null) return value;
    }
    throw new MiddlewareResolutionError(`Middleware '${name}' is not registered for protocol '${protocol}'.`, { protocol });
  }

  _protocolMap(protocol) { const name = String(protocol); let map = this.protocolAliases.get(name); if (!map) { map = new Map(); this.protocolAliases.set(name, map); } return map; }
}

function parseParameters(raw) {
  if (!raw) return [];
  return String(raw).split(',').map((value) => value.trim()).filter(Boolean);
}
function splitOnce(value, separator) { const index = value.indexOf(separator); return index === -1 ? [value, ''] : [value.slice(0, index), value.slice(index + separator.length)]; }
function isClass(value) { return typeof value === 'function' && (/^class\s/.test(Function.prototype.toString.call(value)) || value.prototype?.handle); }
async function resolveContainer(container, key, fallback) {
  if (!container) return fallback;
  for (const method of ['makeAsync', 'resolveAsync', 'resolve', 'make', 'get', 'tryResolve']) {
    if (typeof container[method] !== 'function') continue;
    try { const value = await container[method](key); if (value !== undefined && value !== null) return value; }
    catch (error) { if (!/missing|not found|not bound|unknown/i.test(String(error?.message || ''))) throw error; }
  }
  return fallback;
}

export default MiddlewareResolver;


