'use strict';

import { performance } from 'node:perf_hooks';
import { RouteAbortedError, RouteTimeoutError } from './errors/RouteError.js';

export class RouteCompiler {
  constructor(options = {}) {
    this.app = options.app || null;
    this.container = options.container || this.app?.container || this.app || null;
    this.controllerResolver = options.controllerResolver;
    this.middlewareResolver = options.middlewareResolver;
    this.middlewarePipeline = options.middlewarePipeline;
    this.metrics = options.metrics || null;
    this.defaultTimeoutMs = Math.max(0, Number(options.timeoutMs) || 30_000);
    this.unrefTimers = options.unrefTimers !== false;
  }

  compile(route, options = {}) {
    const action = this.controllerResolver.prepare(route.handler, { protocol: route.protocol, route });
    const middleware = this.middlewareResolver.prepare([
      ...(options.globalMiddleware || []),
      ...(route.middlewares || []),
    ], { protocol: route.protocol });

    const destination = async (context) => {
      await validateSchema(route.schemaDefinition, context.request, context);
      await authorize(route, context);
      const result = await action(context.request, context.response, context);
      if (typeof options.onResult === 'function') await options.onResult(result, context, route);
      return result;
    };
    const piped = this.middlewarePipeline.compile(middleware, destination, { route, timeoutMs: route.timeoutMs || this.defaultTimeoutMs });

    const compiled = async (request, response, native = {}) => {
      const linked = linkAbortSignals([native.signal, request?.signal, native.connectionSignal]);
      const context = {
        protocol: route.protocol,
        kind: route.kind,
        app: native.app || this.app,
        container: native.container || this.container,
        request,
        response,
        route,
        signal: linked.signal,
        socket: native.socket || request?.socket || null,
        peer: native.peer || request?.peer || null,
        native,
      };
      const started = this.metrics?.begin?.(route) ?? performance.now();
      try {
        const result = await route.gate.run(
          () => this._runInScope(route, context, () => withDeadline(piped(context), route.timeoutMs || this.defaultTimeoutMs, linked.signal, linked.controller, this.unrefTimers, route)),
          { route: route.nameOrSignature, protocol: route.protocol },
        );
        this.metrics?.end?.(route, started, 'completed');
        return result;
      } catch (error) {
        const outcome = error instanceof RouteTimeoutError ? 'timedOut' : error instanceof RouteAbortedError ? 'aborted' : 'failed';
        this.metrics?.end?.(route, started, outcome);
        throw error;
      } finally {
        linked.dispose();
      }
    };

    route.setCompiled(async (...args) => compiled(...args));
    return compiled;
  }

  async _runInScope(route, context, callback) {
    const container = context.container;
    const message = { protocol: route.protocol, kind: route.kind, route: route.nameOrSignature, request: context.request };
    const seed = new Map([
      ['route', route], ['protocol.request', context.request], ['protocol.response', context.response],
      ['request', context.request], ['response', context.response], ['socket', context.socket], ['peer', context.peer],
    ]);
    if (typeof container?.runInMessageScope === 'function') return await container.runInMessageScope(message, callback, seed, { metadata: { protocol: route.protocol, route: route.nameOrSignature } });
    if (typeof container?.runInScope === 'function') return await container.runInScope('message', callback, seed, { metadata: { protocol: route.protocol, route: route.nameOrSignature } });
    return await callback();
  }
}

async function validateSchema(schema, request, context) {
  if (!schema) return;
  const input = request?.payload ?? request?.body;
  if (typeof schema === 'function') {
    const result = await schema(input, request, context);
    if (result === false) throw Object.assign(new Error('Route payload validation failed.'), { code: 'ROUTE_VALIDATION_FAILED', status: 422, expose: true });
    if (result && result.ok === false) throw Object.assign(new Error(result.message || 'Route payload validation failed.'), { code: 'ROUTE_VALIDATION_FAILED', status: 422, expose: true, details: result.errors });
    return;
  }
  const validator = context.container?.tryResolve?.('validator') || context.container?.tryResolve?.('validator.manager');
  if (validator?.validate) await validator.validate(input, schema, { signal: context.signal });
}
async function authorize(route, context) {
  if (route.authPolicy) {
    const auth = context.container?.tryResolve?.('auth') || context.app?.resolve?.('auth');
    if (typeof route.authPolicy === 'function') { if (!await route.authPolicy(context)) forbidden(); }
    else if (route.authPolicy !== true && typeof auth?.guard === 'function') { if (!await auth.guard(route.authPolicy, context).check()) unauthorized(); }
    else if (route.authPolicy === true && !context.request?.user) unauthorized();
  }
  if (route.ability) {
    const gate = context.container?.tryResolve?.('gate') || context.app?.resolve?.('gate') || context.container?.tryResolve?.('auth')?.gate?.();
    if (!gate || !await gate.allows?.(route.ability.ability, route.ability.resource ?? context.request)) forbidden();
  }
}
function unauthorized() { throw Object.assign(new Error('Unauthorized'), { code: 'ROUTE_UNAUTHORIZED', status: 401, expose: true }); }
function forbidden() { throw Object.assign(new Error('Forbidden'), { code: 'ROUTE_FORBIDDEN', status: 403, expose: true }); }

function withDeadline(value, timeoutMs, signal, controller, unrefTimers, route) {
  if (signal.aborted) return Promise.reject(new RouteAbortedError('Route execution was aborted.', { protocol: route.protocol, route: route.nameOrSignature, cause: signal.reason }));
  const racers = [Promise.resolve(value)];
  let timer = null;
  let abort = null;
  if (timeoutMs > 0) racers.push(new Promise((_, reject) => { timer = setTimeout(() => { const error = new RouteTimeoutError('Route execution timed out.', { protocol: route.protocol, route: route.nameOrSignature }); controller.abort(error); reject(error); }, timeoutMs); if (unrefTimers) timer.unref?.(); }));
  racers.push(new Promise((_, reject) => { abort = () => reject(signal.reason instanceof Error ? signal.reason : new RouteAbortedError('Route execution was aborted.', { protocol: route.protocol, route: route.nameOrSignature })); signal.addEventListener('abort', abort, { once: true }); }));
  return Promise.race(racers).finally(() => { if (timer) clearTimeout(timer); signal.removeEventListener('abort', abort); });
}

function linkAbortSignals(signals) {
  const controller = new AbortController();
  const listeners = [];
  for (const signal of signals.filter(Boolean)) {
    if (signal.aborted) { controller.abort(signal.reason); break; }
    const listener = () => controller.abort(signal.reason);
    signal.addEventListener('abort', listener, { once: true });
    listeners.push([signal, listener]);
  }
  return { controller, signal: controller.signal, dispose() { for (const [signal, listener] of listeners) signal.removeEventListener('abort', listener); } };
}

export default RouteCompiler;


