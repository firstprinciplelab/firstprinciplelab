'use strict';

import {
  ControllerActionNotFoundError,
  ControllerResolutionError,
} from './errors/RouteError.js';

export class ControllerActionResolver {
  constructor(options = {}) {
    this.app = options.app || null;
    this.container = options.container || this.app?.container || this.app || null;
    this.defaultAction = options.defaultAction || 'handle';
    this.metrics = options.metrics || null;
  }

  prepare(action, options = {}) {
    const descriptor = normalizeAction(action, this.defaultAction);
    const protocol = options.protocol || null;
    const route = options.route || null;

    return async (request, response, context = {}) => {
      let target;
      try {
        target = await this._resolveTarget(descriptor.target, context.container || this.container);
      } catch (cause) {
        throw new ControllerResolutionError(`Unable to resolve controller '${descriptor.display}'.`, {
          cause, protocol, route: route?.nameOrSignature || route?.routeName || route || null,
        });
      }

      const callable = selectCallable(target, descriptor.action);
      if (!callable) {
        throw new ControllerActionNotFoundError(
          `Controller action '${descriptor.action}' was not found on '${descriptor.display}'.`,
          { protocol, route: route?.nameOrSignature || route?.routeName || route || null },
        );
      }

      this.metrics?.resolved?.(route);
      return await callable.call(target, request, response, context);
    };
  }

  async _resolveTarget(target, container) {
    if (target == null) throw new TypeError('Controller target is required.');
    if (typeof target === 'object') return target;

    if (typeof target === 'string') {
      const value = await resolveContainer(container, target);
      if (value == null) throw new Error(`Container binding '${target}' is unavailable.`);
      return value;
    }

    if (typeof target !== 'function') throw new TypeError('Unsupported controller target.');
    if (!isClass(target)) return target;

    const resolved = await resolveContainer(container, target, Symbol.for('not-found'));
    if (resolved !== Symbol.for('not-found') && resolved != null) return resolved;

    const dependencies = Array.isArray(target.dependencies) ? target.dependencies : [];
    if (dependencies.length && container) {
      const values = [];
      for (const dependency of dependencies) values.push(await resolveContainer(container, dependency));
      return new target(...values);
    }
    return new target(this.app || container || null);
  }
}

function normalizeAction(action, defaultAction) {
  if (Array.isArray(action)) {
    if (action.length < 1 || action.length > 2) throw new TypeError('Controller array syntax must be [Controller, method].');
    return { target: action[0], action: String(action[1] || defaultAction), display: display(action[0]) };
  }
  if (typeof action === 'string' && action.includes('@')) {
    const [target, method] = action.split('@', 2);
    return { target, action: method || defaultAction, display: target };
  }
  if (typeof action === 'function' && !isClass(action)) {
    return { target: { __rawHandler: action }, action: '__rawHandler', display: action.name || 'anonymous' };
  }
  if (typeof action === 'object' && action && typeof action.handle === 'function') {
    return { target: action, action: defaultAction, display: display(action) };
  }
  return { target: action, action: defaultAction, display: display(action) };
}

function selectCallable(target, action) {
  if (target == null) return null;
  if (typeof target === 'function' && action === 'handle') return target;
  if (typeof target[action] === 'function') return target[action];
  if (action === 'handle' && typeof target.__invoke === 'function') return target.__invoke;
  return null;
}

async function resolveContainer(container, key, fallback = undefined) {
  if (!container) return fallback;
  for (const method of ['makeAsync', 'resolveAsync', 'getAsync']) {
    if (typeof container[method] === 'function') {
      try { const value = await container[method](key); if (value !== undefined) return value; }
      catch (error) { if (!isMissing(error)) throw error; }
    }
  }
  for (const method of ['resolve', 'make', 'get', 'tryResolve']) {
    if (typeof container[method] === 'function') {
      try { const value = container[method](key); if (value !== undefined && value !== null) return value; }
      catch (error) { if (!isMissing(error)) throw error; }
    }
  }
  return fallback;
}
function isMissing(error) { return /missing|not found|not bound|unavailable|unknown service/i.test(String(error?.message || '')); }
function isClass(value) { return typeof value === 'function' && (/^class\s/.test(Function.prototype.toString.call(value)) || value.prototype?.handle || value.prototype?.__invoke); }
function display(value) { return typeof value === 'string' ? value : value?.name || value?.constructor?.name || 'anonymous'; }

export default ControllerActionResolver;


