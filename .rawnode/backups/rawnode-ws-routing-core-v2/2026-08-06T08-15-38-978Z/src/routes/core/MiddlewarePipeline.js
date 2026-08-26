'use strict';

import {
  MiddlewareExecutionError,
  RouteAbortedError,
  RouteTimeoutError,
} from './errors/RouteError.js';

export class MiddlewarePipeline {
  constructor(options = {}) {
    this.resolver = options.resolver;
    this.metrics = options.metrics || null;
    this.maxDepth = Math.max(1, Number(options.maxDepth) || 128);
    this.defaultTimeoutMs = Math.max(0, Number(options.timeoutMs) || 0);
    this.unrefTimers = options.unrefTimers !== false;
  }

  compile(descriptors, destination, options = {}) {
    if (typeof destination !== 'function') throw new TypeError('Middleware destination must be callable.');
    const stack = Array.isArray(descriptors) ? descriptors.slice() : [];
    if (stack.length > this.maxDepth) throw new TypeError(`Middleware stack exceeds ${this.maxDepth} entries.`);
    if (stack.length === 0) return destination;

    return async (context) => {
      let index = -1;
      const route = options.route || context.route || null;
      const dispatch = async (position) => {
        if (position <= index) throw new MiddlewareExecutionError('next() was called more than once.', { protocol: context.protocol, route: route?.nameOrSignature });
        index = position;
        if (context.signal?.aborted) throw new RouteAbortedError('Route middleware was aborted.', { protocol: context.protocol, route: route?.nameOrSignature, cause: context.signal.reason });
        if (position === stack.length) return await destination(context);
        const descriptor = stack[position];
        let resolved;
        try { resolved = await this.resolver.resolve(descriptor, context); }
        catch (error) { throw error; }
        this.metrics?.middleware?.(route);
        let nextCalled = false;
        const next = async () => {
          if (nextCalled) throw new MiddlewareExecutionError('next() was called more than once.', { protocol: context.protocol, route: route?.nameOrSignature });
          nextCalled = true;
          return await dispatch(position + 1);
        };
        try {
          const result = invoke(resolved.target, context, next, resolved.parameters);
          return await withTimeout(result, options.timeoutMs ?? this.defaultTimeoutMs, context.signal, this.unrefTimers, context.protocol, route);
        } catch (cause) {
          if (cause instanceof RouteTimeoutError || cause instanceof RouteAbortedError || cause instanceof MiddlewareExecutionError) throw cause;
          throw new MiddlewareExecutionError(`Middleware '${descriptor.display}' failed.`, { cause, protocol: context.protocol, route: route?.nameOrSignature });
        }
      };
      return await dispatch(0);
    };
  }
}

function invoke(target, context, next, parameters) {
  const callable = typeof target?.handle === 'function' ? target.handle.bind(target) : target;
  if (typeof callable !== 'function') throw new TypeError('Middleware is not callable.');
  if (target?.protocols && !allows(target.protocols, context.protocol)) throw new TypeError(`Middleware does not support protocol '${context.protocol}'.`);
  const signature = target?.signature || callable.signature || 'context';
  if (signature === 'native' || callable.length >= 3) return callable(context.request, context.response, next, ...parameters);
  if (signature === 'socket') return callable(context.request?.socket || context.socket, next, ...parameters);
  return callable(context, next, ...parameters);
}
function allows(protocols, protocol) { const list = Array.isArray(protocols) ? protocols : [protocols]; return list.includes('*') || list.includes(protocol); }

function withTimeout(value, timeoutMs, signal, unrefTimers, protocol, route) {
  if (signal?.aborted) return Promise.reject(new RouteAbortedError('Route middleware was aborted.', { protocol, route: route?.nameOrSignature, cause: signal.reason }));
  const promise = Promise.resolve(value);
  const racers = [promise];
  let timer = null;
  let abort = null;
  if (timeoutMs > 0) racers.push(new Promise((_, reject) => { timer = setTimeout(() => reject(new RouteTimeoutError('Middleware execution timed out.', { protocol, route: route?.nameOrSignature })), timeoutMs); if (unrefTimers) timer.unref?.(); }));
  if (signal) racers.push(new Promise((_, reject) => { abort = () => reject(new RouteAbortedError('Route middleware was aborted.', { protocol, route: route?.nameOrSignature, cause: signal.reason })); signal.addEventListener('abort', abort, { once: true }); }));
  return Promise.race(racers).finally(() => { if (timer) clearTimeout(timer); if (signal && abort) signal.removeEventListener('abort', abort); });
}

export default MiddlewarePipeline;
