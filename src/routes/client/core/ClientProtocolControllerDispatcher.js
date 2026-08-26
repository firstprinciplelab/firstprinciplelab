'use strict';

import { clientRouteError } from './errors/ClientProtocolRouteError.js';

export class ClientProtocolControllerDispatcher {
  constructor(options = {}) {
    this.container = options.container || null;
    this.cacheControllers = options.cacheControllers !== false;
    this.cache = new Map();
  }

  async dispatch(handler, request, response, context = {}) {
    const resolved = this.resolve(handler);
    if (!resolved) {
      throw clientRouteError(
        `Client route '${request.route?.nameOrSignature || 'unknown'}' has no controller handler.`,
        'CLIENT_ROUTE_HANDLER_MISSING',
        { protocol: request.protocol, route: request.route?.nameOrSignature },
      );
    }

    const { target, method } = resolved;
    try {
      if (typeof target.before === 'function') await target.before(request, response, context);
      const result = await method.call(target, request, response, context);
      if (typeof target.after === 'function') await target.after(request, response, result, context);
      return result;
    } catch (error) {
      if (typeof target.onError === 'function') return await target.onError(error, request, response, context);
      throw error;
    } finally {
      if (typeof target.onFinally === 'function') await target.onFinally(request, response, context);
    }
  }

  resolve(handler) {
    if (typeof handler === 'function' && !isClass(handler)) return { target: null, method: handler };

    if (Array.isArray(handler) && handler.length >= 2) {
      const target = this.resolveTarget(handler[0]);
      const method = target?.[handler[1]];
      if (typeof method !== 'function') {
        throw clientRouteError(
          `Client controller method '${String(handler[1])}' is not callable.`,
          'CLIENT_CONTROLLER_METHOD_INVALID',
        );
      }
      return { target, method };
    }

    if (isClass(handler)) {
      const target = this.resolveTarget(handler);
      const method = target?.handle;
      if (typeof method !== 'function') {
        throw clientRouteError('Client controller class must expose handle().', 'CLIENT_CONTROLLER_METHOD_INVALID');
      }
      return { target, method };
    }

    if (handler && typeof handler.handle === 'function') return { target: handler, method: handler.handle };
    return null;
  }

  resolveTarget(target) {
    if (typeof target !== 'function') return target;
    if (this.cacheControllers && this.cache.has(target)) return this.cache.get(target);

    let instance = null;
    if (this.container?.resolve) {
      try { instance = this.container.resolve(target); } catch {}
    }
    if (!instance) {
      const dependencies = Array.isArray(target.dependencies) ? target.dependencies : [];
      const argumentsList = dependencies.map((key) => {
        try { return this.container?.resolve?.(key); } catch { return null; }
      });
      instance = new target(...argumentsList);
    }
    if (this.cacheControllers) this.cache.set(target, instance);
    return instance;
  }

  clear() { this.cache.clear(); }
}

function isClass(value) {
  if (typeof value !== 'function') return false;
  return /^class\s/u.test(Function.prototype.toString.call(value));
}

export default ClientProtocolControllerDispatcher;
