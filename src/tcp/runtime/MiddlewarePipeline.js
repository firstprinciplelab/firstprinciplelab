'use strict';

import { TcpStateError, TcpTimeoutError } from '../errors/TcpError.js';

function withDeadline(promise, context = {}) {
  const timeoutMs = Number(context.timeoutMs) || 0;
  const signal = context.signal;
  if (!timeoutMs && !signal) return promise;
  return new Promise((resolve, reject) => {
    let timer = null; let settled = false;
    const finish = (fn, value) => { if (settled) return; settled = true; if (timer) clearTimeout(timer); signal?.removeEventListener?.('abort', onAbort); fn(value); };
    const onAbort = () => finish(reject, signal.reason || new Error('ABORTED'));
    if (signal?.aborted) return onAbort();
    signal?.addEventListener?.('abort', onAbort, { once: true });
    if (timeoutMs > 0) { timer = setTimeout(() => finish(reject, new TcpTimeoutError('Middleware pipeline timed out', { code: 'TCP_MIDDLEWARE_TIMEOUT' })), timeoutMs); if (context.unrefTimers) timer.unref?.(); }
    Promise.resolve(promise).then((v) => finish(resolve, v), (e) => finish(reject, e));
  });
}

export class MiddlewarePipeline {
  constructor(options = {}) { this.container = options.container || null; this.aliases = new Map(Object.entries(options.aliases || {})); }
  alias(name, middleware) { this.aliases.set(String(name), middleware); return this; }
  resolve(middleware, context = {}) {
    let target = middleware;
    if (typeof target === 'string') target = this.aliases.get(target) || safeResolve(context.container || this.container, target) || safeResolve(context.container || this.container, `middleware.${target}`);
    if (typeof target === 'function' && target.prototype?.handle) target = safeMake(context.container || this.container, target) || new target();
    return target;
  }
  run(stack, context, destination) {
    const middleware = Array.isArray(stack) ? stack : [];
    const dispatch = async (index) => {
      if (index === middleware.length) return destination(context);
      if (index > middleware.length) throw new TcpStateError('Middleware next() called multiple times', { code: 'TCP_MIDDLEWARE_DOUBLE_NEXT' });
      const target = this.resolve(middleware[index], context);
      if (!target) throw new TypeError(`Unable to resolve middleware at index ${index}`);
      let nextCalled = false;
      const next = async () => { if (nextCalled) throw new TcpStateError('Middleware next() called multiple times', { code: 'TCP_MIDDLEWARE_DOUBLE_NEXT' }); nextCalled = true; return dispatch(index + 1); };
      const invoke = typeof target.handle === 'function' ? target.handle.bind(target) : target;
      if (typeof invoke !== 'function') throw new TypeError('Middleware must be a function or expose handle()');
      let result;
      if (invoke.length >= 3 && context.req && context.res) result = invoke(context.req, context.res, next);
      else if (invoke.length >= 2) result = invoke(context, next);
      else result = invoke(context);
      return withDeadline(Promise.resolve(result), context);
    };
    return dispatch(0);
  }
}
function safeResolve(container, key) { try { return container?.resolve?.(key) ?? container?.get?.(key) ?? null; } catch { return null; } }
function safeMake(container, Class) { try { return container?.make?.(Class) ?? container?.resolve?.(Class) ?? null; } catch { return null; } }
export default MiddlewarePipeline;
