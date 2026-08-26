'use strict';

import { HttpServerManager } from '../server/HttpServerManager.js';
import { ExceptionHandler } from '../exceptions/ExceptionHandler.js';
import { HttpMetrics } from '../observability/HttpMetrics.js';
import { HealthCheck } from '../observability/HealthCheck.js';
import { RequestIdMiddleware } from '../middleware/RequestIdMiddleware.js';
import { TrustedProxyMiddleware } from '../middleware/TrustedProxyMiddleware.js';
import { SecurityHeadersMiddleware } from '../middleware/SecurityHeadersMiddleware.js';
import { CorsMiddleware } from '../middleware/CorsMiddleware.js';
import { RateLimitMiddleware } from '../middleware/RateLimitMiddleware.js';

export class HttpServiceProvider {
  static dependencies = ['app'];
  static priority = 6;

  constructor(app) {
    this.app = app;
  }

  register() {
    const app = this.app;

    app.singleton?.('http.config', () => this._config());
    app.singleton?.('http.responseListenerBudget', () => {
      const response = this._config().response || {};
      return Object.freeze({
        maxListeners: response.maxListeners,
        pipelineHeadroom: response.pipelineHeadroom ?? response.pipelineListenerHeadroom,
      });
    });
    app.singleton?.('http.exceptions', () => new ExceptionHandler({
      ...(this._config().exceptions || {}),
      logger: safeResolve(app, 'logger') || console,
    }));
    app.singleton?.('http.metrics', () => new HttpMetrics(this._config().metrics || {}));
    app.singleton?.('http.health', () => new HealthCheck(this._config().health || {}));
    app.singleton?.('http.server', () => new HttpServerManager(app, this._config().server || {}));

    app.singleton?.('middleware.requestId', () => new RequestIdMiddleware(this._config().requestId || {}));
    app.singleton?.('middleware.trustedProxy', () => new TrustedProxyMiddleware(this._config().trustedProxy || {}));
    app.singleton?.('middleware.securityHeaders', () => new SecurityHeadersMiddleware(this._config().security?.headers || this._config().security || {}));
    app.singleton?.('middleware.cors', () => new CorsMiddleware(this._config().cors || {}));
    app.singleton?.('middleware.throttle', () => new RateLimitMiddleware(this._config().rateLimit || {}));

    app.singleton?.('http.routeMiddleware', () => ({
      requestId: app.resolve('middleware.requestId'),
      trustedProxy: app.resolve('middleware.trustedProxy'),
      security: app.resolve('middleware.securityHeaders'),
      securityHeaders: app.resolve('middleware.securityHeaders'),
      cors: app.resolve('middleware.cors'),
      throttle: app.resolve('middleware.throttle'),
      rateLimit: app.resolve('middleware.throttle'),
    }));

    // Kernel already supports `kernel.global`. Register a compatibility-safe stack
    // only if the application has not explicitly bound one already.
    if (!safeHas(app, 'kernel.global')) {
      app.singleton?.('kernel.global', () => this._globalMiddleware());
    }

    if (typeof app.http !== 'function') app.http = () => app.resolve('http.server');
    if (typeof app.health !== 'function') app.health = () => app.resolve('http.health');
  }

  async boot() {
    const health = safeResolve(this.app, 'http.health');
    health?.ready?.(true);

    this._registerRouteAliases();

    const cfg = this._config();
    if (cfg.metrics?.bindEvents === true) {
      const events = safeResolve(this.app, 'events');
      safeResolve(this.app, 'http.metrics')?.bindEvents?.(events);
    }

    if (cfg.diagnostics?.routes?.enabled === true) this._registerDiagnosticsRoutes(cfg);
  }

  async teardown() {
    try { await safeResolve(this.app, 'http.server')?.close?.(); } catch {}
    try { safeResolve(this.app, 'http.health')?.close?.(); } catch {}
  }

  _globalMiddleware() {
    const app = this.app;
    const cfg = this._config();
    const stack = [];

    if (cfg.requestId?.enabled !== false) stack.push(app.resolve('middleware.requestId'));
    if (cfg.trustedProxy?.enabled === true) stack.push(app.resolve('middleware.trustedProxy'));
    if (cfg.security?.enabled === true || cfg.security?.headers?.enabled === true) stack.push(app.resolve('middleware.securityHeaders'));
    if (cfg.cors?.enabled === true) stack.push(app.resolve('middleware.cors'));
    if (cfg.rateLimit?.enabled === true) stack.push(app.resolve('middleware.throttle'));
    if (cfg.metrics?.enabled !== false) stack.push(app.resolve('http.metrics').middleware(cfg.metrics?.middleware || {}));

    return stack;
  }

  _registerRouteAliases() {
    const router = safeResolve(this.app, 'router');
    const aliases = safeResolve(this.app, 'http.routeMiddleware');
    if (!router || !aliases || typeof aliases !== 'object') return;

    if (typeof router.aliases === 'function') {
      router.aliases(aliases);
      return;
    }

    if (typeof router.setMiddlewareMap === 'function') {
      router.setMiddlewareMap({ ...(router.middlewareMap || {}), ...aliases });
    }
  }

  _registerDiagnosticsRoutes(cfg) {
    const router = safeResolve(this.app, 'router');
    if (!router || typeof router.get !== 'function') return;

    const routes = cfg.diagnostics.routes || {};
    const health = safeResolve(this.app, 'http.health');
    const metrics = safeResolve(this.app, 'http.metrics');

    const addIfMissing = (method, path, handler) => {
      if (!path || typeof handler !== 'function') return;
      if (typeof router.has === 'function' && router.has(method, path)) return;
      const route = router[method.toLowerCase()](path, handler);
      route.withoutSession?.();
      route.name?.(`diagnostics.${path.replace(/^\/+/, '').replace(/\W+/g, '.') || 'root'}`);
    };

    addIfMissing('GET', routes.livePath || '/health', health?.middleware?.('live'));
    addIfMissing('GET', routes.readyPath || '/ready', health?.middleware?.('ready'));

    if (routes.metrics !== false && metrics) {
      addIfMissing('GET', routes.metricsPath || '/metrics', (_req, res) => {
        const text = metrics.prometheus();
        return res.status(200).type('text/plain; version=0.0.4; charset=utf-8').end(text);
      });
    }
  }

  _config() {
    const cfg = safeResolve(this.app, 'config');
    const raw = cfgGet(cfg, 'http', {}) || {};
    return raw && typeof raw === 'object' ? raw : {};
  }
}

function safeResolve(app, key) {
  try { return app?.resolve?.(key); } catch { return null; }
}

function safeHas(app, key) {
  try { return !!app?.container?.has?.(key); } catch { return false; }
}

function cfgGet(config, key, fallback) {
  try {
    if (config && typeof config.get === 'function') {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    }
  } catch {}
  return fallback;
}


