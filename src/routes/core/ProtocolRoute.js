'use strict';

import RouteSourceContext from './RouteSourceContext.js';
import RouteConcurrencyGate from './RouteConcurrencyGate.js';
import { RouteConfigurationError } from './errors/RouteError.js';
import { flatten, isPlainObject, safeClone } from '../support/safe.js';

let registrationSequence = 0;

export class ProtocolRoute {
  constructor(protocol, kind, matcher, handler, options = {}) {
    this.protocol = String(protocol);
    this.kind = String(kind);
    this.matcher = Object.freeze({ ...(matcher || {}) });
    this.handler = handler;
    this.source = options.source || RouteSourceContext.current();
    this.order = ++registrationSequence;
    this.routeName = null;
    this.middlewares = [];
    this.timeoutMs = options.timeoutMs == null ? null : positive(options.timeoutMs, 'timeout');
    this.constraints = new Map();
    this.metadata = Object.create(null);
    this.routeTags = new Set();
    this.routeLimits = Object.create(null);
    this.authPolicy = null;
    this.ability = null;
    this.schemaDefinition = null;
    this.concurrencyLimit = Math.max(0, Number(options.concurrency || 0));
    this.gate = new RouteConcurrencyGate(this.concurrencyLimit);
    this._collection = options.collection || null;
    this._sealed = false;
    this._compiled = null;
  }

  get nameValue() { return this.routeName; }
  get nameKey() { return this.routeName; }
  get nameOrSignature() { return this.routeName || this.signature(); }
  get sealed() { return this._sealed; }

  name(value) {
    this._assertMutable();
    const previous = this.routeName;
    this.routeName = this._collection?.names?.register(this, value, previous) || String(value);
    return this;
  }

  middleware(...values) { this._assertMutable(); this.middlewares.push(...flatten(values)); return this; }
  timeout(ms) { this._assertMutable(); this.timeoutMs = positive(ms, 'timeout'); return this; }
  where(parameter, constraint) {
    this._assertMutable();
    const name = String(parameter || '').trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new RouteConfigurationError(`Invalid route parameter '${name}'.`, { protocol: this.protocol });
    if (!(constraint instanceof RegExp) && typeof constraint !== 'function' && !Array.isArray(constraint) && typeof constraint !== 'string' && typeof constraint !== 'number') {
      throw new RouteConfigurationError(`Invalid constraint for '${name}'.`, { protocol: this.protocol });
    }
    this.constraints.set(name, constraint);
    return this;
  }
  meta(key, value) {
    this._assertMutable();
    if (arguments.length === 1 && isPlainObject(key)) {
      for (const [name, item] of Object.entries(key)) this._safeMeta(name, item);
    } else this._safeMeta(key, value);
    return this;
  }
  tags(...values) { this._assertMutable(); for (const value of flatten(values)) this.routeTags.add(String(value)); return this; }
  limits(value) { this._assertMutable(); if (!isPlainObject(value)) throw new RouteConfigurationError('Route limits must be an object.', { protocol: this.protocol }); Object.assign(this.routeLimits, value); return this; }
  auth(value = true) { this._assertMutable(); this.authPolicy = value; return this; }
  can(ability, resource = null) { this._assertMutable(); this.ability = { ability: String(ability), resource }; return this; }
  schema(value) { this._assertMutable(); this.schemaDefinition = value; return this; }
  concurrency(value) { this._assertMutable(); this.concurrencyLimit = Math.max(0, Number(value) || 0); this.gate = new RouteConcurrencyGate(this.concurrencyLimit); return this; }

  setCompiled(dispatch) { this._assertMutable(); if (typeof dispatch !== 'function') throw new TypeError('Compiled route dispatch must be callable.'); this._compiled = dispatch; return this; }
  dispatch(...args) { if (!this._compiled) throw new RouteConfigurationError(`Route '${this.nameOrSignature}' has not been compiled.`, { protocol: this.protocol }); return this._compiled(...args); }
  seal() {
    if (this._sealed) return this;
    this._sealed = true;
    Object.freeze(this.middlewares);
    Object.freeze(this.metadata);
    Object.freeze(this.routeLimits);
    Object.freeze(this.matcher);
    return this;
  }

  signature() { return `${this.protocol}:${this.kind}:${JSON.stringify(this.matcher)}`; }

  manifest() {
    const handler = describeHandler(this.handler);
    return Object.freeze({
      protocol: this.protocol,
      kind: this.kind,
      name: this.routeName,
      matcher: safeClone(this.matcher),
      middleware: this.middlewares.map(describeMiddleware),
      controller: handler.controller,
      action: handler.action,
      source: this.source,
      timeoutMs: this.timeoutMs,
      limits: safeClone(this.routeLimits),
      concurrency: this.concurrencyLimit,
      tags: Array.from(this.routeTags),
      metadata: safeClone(this.metadata),
      auth: describePolicy(this.authPolicy),
      ability: this.ability ? safeClone(this.ability) : null,
      schema: this.schemaDefinition ? describeSchema(this.schemaDefinition) : null,
      order: this.order,
    });
  }

  _safeMeta(key, value) {
    const name = String(key || '').trim();
    if (!name || ['__proto__', 'prototype', 'constructor'].includes(name)) throw new RouteConfigurationError('Invalid route metadata key.', { protocol: this.protocol });
    this.metadata[name] = value;
  }
  _assertMutable() { if (this._sealed) throw new RouteConfigurationError(`Route '${this.nameOrSignature}' is sealed.`, { protocol: this.protocol, route: this.routeName }); }
}

function positive(value, name) { const number = Number(value); if (!Number.isFinite(number) || number <= 0) throw new RouteConfigurationError(`Route ${name} must be greater than zero.`); return Math.trunc(number); }
function describeHandler(handler) {
  if (Array.isArray(handler)) return { controller: display(handler[0]), action: String(handler[1] || 'handle') };
  if (typeof handler === 'string') { const [controller, action] = handler.split('@'); return { controller, action: action || 'handle' }; }
  if (typeof handler === 'function') return { controller: handler.name || 'anonymous', action: isClass(handler) ? 'handle' : null };
  if (handler && typeof handler === 'object') return { controller: handler.constructor?.name || 'object', action: typeof handler.handle === 'function' ? 'handle' : null };
  return { controller: 'unknown', action: null };
}
function describeMiddleware(value) { if (typeof value === 'string') return value; if (typeof value === 'function') return value.name || 'anonymous'; return value?.constructor?.name || 'object'; }
function describePolicy(value) { if (value == null) return null; if (typeof value === 'string' || typeof value === 'boolean') return value; return display(value); }
function describeSchema(value) { if (typeof value === 'string') return value; if (typeof value === 'function') return value.name || 'function'; return 'object'; }
function display(value) { return typeof value === 'string' ? value : value?.name || value?.constructor?.name || 'anonymous'; }
function isClass(value) { return typeof value === 'function' && (/^class\s/.test(Function.prototype.toString.call(value)) || value.prototype?.handle); }

export default ProtocolRoute;


