'use strict';

import { PipelineContext } from './pipeline/PipelineContext.js';
import { PipelineExecutor } from './pipeline/PipelineExecutor.js';
import { PipelineResolver } from './pipeline/PipelineResolver.js';
import { safeError, safeResolve } from './safe.js';

/**
 * HTTP compatibility adapter for the canonical protocol-neutral pipeline.
 * In the default compat profile it preserves the historic 500-render-and-return
 * behavior. Enterprise profiles delegate to the application exception handler,
 * while strict mode propagates unhandled failures.
 */
export class MiddlewareCompiler {
  constructor(container, options = {}) {
    this.container = container;
    this.options = { ...options };
  }

  compile(middlewareStack, destination) {
    if (!middlewareStack || middlewareStack.length === 0) return destination;
    const app = this.options.app || safeResolve(this.container, 'app', null);
    const manager = safeResolve(this.container, 'support.manager', null) || safeResolve(app, 'support.manager', null);
    const resolver = manager?.pipelineResolver || new PipelineResolver({
      app,
      container: this.container,
      maxMiddleware: this.options.maxDepth || 128,
      aliases: this.options.aliases,
      protocolAliases: this.options.protocolAliases,
    });
    const executor = manager?.pipelineExecutor || new PipelineExecutor({
      resolver,
      metrics: manager?.metrics,
      hooks: manager?.hooks,
      recorder: manager?.recorder,
      maxDepth: this.options.maxDepth || 128,
      timeoutMs: this.options.timeoutMs || 0,
      unrefTimers: this.options.unrefTimers !== false,
    });
    const descriptors = resolver.prepare([...middlewareStack], { method: 'handle', signature: 'native', protocol: 'http' });
    const callable = executor.compile(descriptors, (context) => destination(context.request, context.response), {
      app,
      container: this.container,
      protocol: 'http',
      signature: 'native',
      name: this.options.name || 'http-middleware',
      timeoutMs: this.options.timeoutMs,
      terminate: this.options.terminate === true || manager?.configuration?.profile?.pipeline?.terminate === true,
    });

    return async (req, res) => {
      const context = new PipelineContext({
        app,
        container: this.container,
        request: req,
        response: res,
        passable: req,
        signal: req?.signal,
        protocol: 'http',
        name: this.options.name || req?.route?.name || 'http-middleware',
        route: req?.route || null,
      });
      try { return await callable(context); }
      catch (error) { return await this._handleError(error, req, res, manager, app); }
    };
  }

  async _handleError(error, req, res, manager, app) {
    const profile = manager?.configuration?.profile;
    const policy = this.options.errorPolicy || profile?.pipeline?.legacyCompilerErrorPolicy || 'render';
    const handler = this.options.exceptionHandler
      || safeResolve(app, 'exception.handler', null)
      || safeResolve(app, 'exceptions', null)
      || safeResolve(app, 'http.exceptions', null)
      || safeResolve(this.container, 'exception.handler', null);

    if (handler) {
      try {
        if (typeof handler === 'function') return await handler(error, req, res);
        if (typeof handler.render === 'function') return await handler.render(error, req, res);
        if (typeof handler.handle === 'function') return await handler.handle(error, req, res);
      } catch (handlerError) {
        if (policy === 'propagate' || policy === 'delegate') throw handlerError;
      }
    }

    const logger = this.options.logger || safeResolve(app, 'logger', null) || safeResolve(this.container, 'logger', console) || console;
    logger?.error?.('[Middleware Error]', safeError(error, { stack: profile?.name !== 'production' }));

    if (policy === 'propagate' || policy === 'delegate') throw error;
    if (res?.headersSent) return undefined;
    if (typeof res?.status === 'function' && typeof res?.json === 'function') { res.status(500).json({ error: 'Internal Server Error' }); return undefined; }
    if (res && typeof res.end === 'function') {
      const body = Buffer.from(JSON.stringify({ error: 'Internal Server Error' }));
      res.statusCode = 500;
      try { res.setHeader?.('content-type', 'application/json; charset=utf-8'); res.setHeader?.('content-length', String(body.length)); } catch {}
      res.end(body);
    }
    return undefined;
  }
}

export default MiddlewareCompiler;
