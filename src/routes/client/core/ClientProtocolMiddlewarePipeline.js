'use strict';

import { toArray, withTimeout } from './safe.js';
import { clientRouteError } from './errors/ClientProtocolRouteError.js';

export class ClientProtocolMiddlewarePipeline {
  constructor(options = {}) {
    this.container = options.container || null;
    this.defaultTimeoutMs = Math.max(0, Number(options.timeoutMs) || 0);
    this.cache = new Map();
  }

  async run(middleware, context, destination) {
    const stack = toArray(middleware);
    const dispatch = async (index) => {
      if (index >= stack.length) return await destination();
      const target = this.resolve(stack[index]);
      let called = false;
      const next = async () => {
        if (called) {
          throw clientRouteError('Client middleware next() called more than once.', 'CLIENT_MIDDLEWARE_NEXT_MULTIPLE');
        }
        called = true;
        return await dispatch(index + 1);
      };
      const result = invoke(target, context, next);
      return await withTimeout(result, context.route?.timeoutMs || this.defaultTimeoutMs, {
        protocol: context.protocol,
        route: context.route?.nameOrSignature,
        code: 'CLIENT_MIDDLEWARE_TIMEOUT',
        phase: 'middleware',
      });
    };
    return await dispatch(0);
  }

  resolve(descriptor) {
    const target = Array.isArray(descriptor) ? descriptor[0] : descriptor;
    const parameters = Array.isArray(descriptor) ? descriptor.slice(1) : [];
    if (typeof target !== 'function') return { target, parameters };
    if (!isClass(target)) return { target, parameters };
    if (this.cache.has(target)) return { target: this.cache.get(target), parameters };

    let instance = null;
    if (this.container?.resolve) {
      try { instance = this.container.resolve(target); } catch {}
    }
    if (!instance) {
      const dependencies = Array.isArray(target.dependencies) ? target.dependencies : [];
      instance = new target(...dependencies.map((key) => {
        try { return this.container?.resolve?.(key); } catch { return null; }
      }));
    }
    this.cache.set(target, instance);
    return { target: instance, parameters };
  }

  clear() { this.cache.clear(); }
}

function invoke(resolved, context, next) {
  const target = resolved.target;
  const parameters = resolved.parameters || [];
  if (typeof target === 'function') return target(context, next, ...parameters);
  if (target && typeof target.handle === 'function') return target.handle(context, next, ...parameters);
  throw clientRouteError('Client middleware is not callable.', 'CLIENT_MIDDLEWARE_INVALID');
}

function isClass(value) {
  return typeof value === 'function' && /^class\s/u.test(Function.prototype.toString.call(value));
}

export default ClientProtocolMiddlewarePipeline;
