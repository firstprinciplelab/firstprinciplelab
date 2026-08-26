'use strict';

// src/http/sdspa/SdspaManager.js
// Enterprise server-side SDSPA coordinator. Keeps Router.app() compatibility by
// accepting the same ComponentClass/options shape and rendering through Live + View.

import {
  appendSdspaVary,
  detectSdspaRequest,
  normalizeStringArray,
  normalizeViewName,
  nowMs,
  resolveMaybe,
  setSdspaHeaders,
  toSdspaPayload,
} from './SdspaProtocol.js';
import { SdspaManifest } from './SdspaManifest.js';
import { SdspaMiddleware } from './SdspaMiddleware.js';

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function safeResolve(app, key, fallback = null) {
  try {
    return app?.resolve?.(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function callMaybe(fn, ...args) {
  try {
    if (typeof fn === 'function') return fn(...args);
  } catch {}
  return undefined;
}

function serializeMiddlewareName(mw) {
  if (typeof mw === 'string') return mw;
  return mw?.name || mw?.constructor?.name || 'anonymous';
}

function jsonForHeader(value) {
  try { return JSON.stringify(value); } catch { return '[]'; }
}

export class SdspaManager {
  constructor(app, options = {}) {
    this.app = app || null;
    this.options = options || {};
    this.manifest = options.manifest || safeResolve(app, 'sdspa.manifest') || new SdspaManifest(options.manifestOptions || {});
    this.metrics = {
      started: 0,
      completed: 0,
      errors: 0,
      spaRequests: 0,
      fullRequests: 0,
      componentOnly: 0,
      layoutRenders: 0,
      lastError: null,
      lastRoute: null,
      lastDurationMs: 0,
    };
  }

  isEnabled() {
    return this.options.enabled !== false;
  }

  config() {
    return this.options;
  }

  middleware(options = {}) {
    return new SdspaMiddleware({ ...this.options, ...(options || {}) });
  }

  detect(req) {
    return detectSdspaRequest(req, this.options.protocol || {});
  }

  toPayload(html, options = {}) {
    return toSdspaPayload(html, options);
  }

  headers(res, meta = {}) {
    return setSdspaHeaders(res, {
      target: this.options.target || '#app',
      layoutTarget: this.options.layoutTarget || '#rn-layout',
      morph: this.options.morph !== false,
      preserveScroll: this.options.preserveScroll !== false,
      titleStrategy: this.options.titleStrategy || 'server',
      ...meta,
    });
  }

  snapshot() {
    return {
      enabled: this.isEnabled(),
      config: this.publicConfig(),
      metrics: { ...this.metrics },
      manifest: this.manifest?.snapshot?.() || null,
    };
  }

  publicConfig() {
    const cfg = this.options || {};
    return {
      enabled: cfg.enabled !== false,
      layout: cfg.layout,
      target: cfg.target,
      layoutTarget: cfg.layoutTarget,
      morph: cfg.morph,
      preserveScroll: cfg.preserveScroll,
      layoutOnSpa: cfg.layoutOnSpa,
      titleStrategy: cfg.titleStrategy,
      regions: Array.isArray(cfg.regions) ? cfg.regions.slice() : [],
      head: cfg.head ? { ...cfg.head } : undefined,
      navigation: cfg.navigation ? { ...cfg.navigation } : undefined,
      diagnostics: cfg.diagnostics ? { ...cfg.diagnostics, routes: { ...(cfg.diagnostics.routes || {}) } } : undefined,
    };
  }

  async renderRoute({ req, res, router, routePath, ComponentClass, options = {} }) {
    if (!this.isEnabled()) return null;

    const started = nowMs();
    this.metrics.started++;

    const app = req?.app || res?.app || this.app;
    const events = safeResolve(app, 'events');

    try {
      callMaybe(events?.dispatch?.bind(events), 'sdspa:request:started', { req, routePath });
      callMaybe(events?.emit?.bind(events), 'sdspa:request:started', { req, routePath });

      const live = safeResolve(app, 'live');
      if (!live) throw new Error('LiveRuntime not registered in container. Register the Live provider before using Router.sdspa().');

      const cfg = this.options || {};
      const requestInfo = this.detect(req);
      const spaMode = requestInfo.enabled === true;
      if (spaMode) this.metrics.spaRequests++;
      else this.metrics.fullRequests++;

      const layout = normalizeViewName(await resolveMaybe(options.layout, cfg.layout ?? 'layouts.app', req, res));
      const layoutOnSpa = await resolveMaybe(options.layoutOnSpa, cfg.layoutOnSpa ?? true, req, res);
      const target = String(await resolveMaybe(options.target, cfg.target ?? '#app', req, res)) || '#app';
      const layoutTarget = String(await resolveMaybe(options.layoutTarget, cfg.layoutTarget ?? '#rn-layout', req, res)) || '#rn-layout';
      const morph = Boolean(await resolveMaybe(options.morph, cfg.morph ?? true, req, res));
      const preserveScroll = Boolean(await resolveMaybe(options.preserveScroll, cfg.preserveScroll ?? true, req, res));
      const titleStrategy = String(await resolveMaybe(options.titleStrategy, cfg.titleStrategy ?? 'server', req, res)) || 'server';
      const status = Number.isFinite(Number(options.status)) ? Math.trunc(Number(options.status)) : 200;

      const componentName = ComponentClass?.key || ComponentClass?.componentName || ComponentClass?.name;
      if (!componentName) throw new Error('Router.sdspa() could not infer component name. Set static key or static componentName.');

      if (typeof ComponentClass === 'function') {
        try { live.register(String(componentName), ComponentClass); } catch {}
      }

      const props = await resolveMaybe(options.props, {}, req, res);
      const room = await resolveMaybe(options.room, cfg.room ?? null, req, res, props);
      const cookie = req?.headers?.cookie || req?.raw?.headers?.cookie || '';

      await this._runDefaultMiddleware({ req, res, router });
      if (res?.headersSent || res?.raw?.headersSent) return res;

      const componentHtml = await live.renderComponent(String(componentName), props || {}, {
        request: req,
        cookie,
        room: typeof room === 'string' && room.trim() ? room.trim() : null,
      });

      const resolvedTitle = await resolveMaybe(
        options.title,
        ComponentClass?.title || ComponentClass?.pageTitle || null,
        req,
        res,
        props
      );

      const head = await resolveMaybe(options.head, '', req, res, props);
      const layoutData = await resolveMaybe(options.layoutData, {}, req, res, props);
      const rawRegions = await resolveMaybe(options.regions, cfg.regions ?? [], req, res, props);
      const resolvedRegions = normalizeStringArray(rawRegions);

      const routeMeta = {
        path: routePath,
        method: 'GET',
        name: options.name || null,
        component: String(componentName),
        layout,
        target,
        layoutTarget,
        regions: resolvedRegions,
        middleware: normalizeStringArray(options.middleware || []),
        meta: options.meta || null,
      };

      this.manifest?.register?.(routeMeta);
      this.metrics.lastRoute = routePath;

      this.headers(res, {
        component: String(componentName),
        url: req?.url || routePath,
        target,
        layoutTarget,
        morph,
        preserveScroll,
        titleStrategy,
        title: typeof resolvedTitle === 'string' ? resolvedTitle : null,
        regions: resolvedRegions,
        layout,
      });

      appendSdspaVary(res);

      if (layout === false || layout === null || layout === undefined) {
        this.metrics.componentOnly++;
        return res.status(status).send(componentHtml);
      }

      if (spaMode && layoutOnSpa === false) {
        this.metrics.componentOnly++;
        return res.status(status).send(componentHtml);
      }

      this.metrics.layoutRenders++;

      const page = {
        url: req?.url || routePath,
        component: String(componentName),
        title: typeof resolvedTitle === 'string' ? resolvedTitle : null,
        props: props || {},
        head: typeof head === 'string' ? head : '',
        layout: typeof layout === 'string' ? layout : null,
        regions: resolvedRegions,
      };

      const sdspa = {
        enabled: true,
        target,
        layoutTarget,
        morph,
        preserveScroll,
        titleStrategy,
        layout: page.layout,
        regions: resolvedRegions,
        request: requestInfo,
      };

      const result = await res.status(status).render(String(layout), {
        ...(isPlainObject(layoutData) ? layoutData : {}),
        slot: componentHtml,
        $slot: componentHtml,
        page,
        $page: page,
        sdspa,
        $sdspa: sdspa,
        request: req,
      });

      this.metrics.completed++;
      this.metrics.lastDurationMs = nowMs() - started;
      callMaybe(events?.dispatch?.bind(events), 'sdspa:request:finished', { req, routePath, durationMs: this.metrics.lastDurationMs });
      callMaybe(events?.emit?.bind(events), 'sdspa:request:finished', { req, routePath, durationMs: this.metrics.lastDurationMs });
      return result;
    } catch (error) {
      this.metrics.errors++;
      this.metrics.lastError = { message: error?.message || String(error), at: Date.now() };
      this.metrics.lastDurationMs = nowMs() - started;
      callMaybe(events?.dispatch?.bind(events), 'sdspa:request:error', { req, routePath, error });
      callMaybe(events?.emit?.bind(events), 'sdspa:request:error', { req, routePath, error });
      throw error;
    }
  }

  async _runDefaultMiddleware({ req, res, router }) {
    const list = normalizeStringArray(this.options.middleware || []);
    if (!list.length) return;

    for (const ref of list) {
      if (res?.headersSent || res?.raw?.headersSent) return;
      const middleware = this._resolveMiddleware(ref, router);
      await this._invokeMiddleware(middleware, req, res);
    }
  }

  _resolveMiddleware(ref, router) {
    if (!ref) return null;

    if (router && typeof router._resolveMiddlewareRef === 'function') {
      try { return router._resolveMiddlewareRef(ref); } catch {}
    }

    if (typeof ref !== 'string') return ref;

    const exact = String(ref).trim();
    const [name] = exact.split(':');
    const keys = [exact, name, `middleware.${exact}`, `middleware.${name}`];

    for (const key of keys) {
      const value = safeResolve(this.app, key, undefined);
      if (value !== undefined && value !== null) return value;
    }

    throw new Error(`Unknown SDSPA middleware alias: ${ref}`);
  }

  _invokeMiddleware(middleware, req, res) {
    if (!middleware) return Promise.resolve();

    if (typeof middleware === 'function' && middleware.prototype && typeof middleware.prototype.handle === 'function') {
      middleware = new middleware(this.app);
    }

    const fn = typeof middleware === 'function'
      ? middleware
      : (typeof middleware.handle === 'function' ? middleware.handle.bind(middleware) : null);

    if (!fn) throw new Error(`Invalid SDSPA middleware: ${serializeMiddlewareName(middleware)}`);

    return new Promise((resolve, reject) => {
      let settled = false;
      const next = (err) => {
        if (settled) return;
        settled = true;
        if (err) reject(err);
        else resolve();
      };

      try {
        const out = fn(req, res, next);
        if (out && typeof out.then === 'function') {
          out.then(() => { if (!settled) resolve(); }).catch(reject);
          return;
        }
        if (fn.length < 3 && !settled) resolve();
      } catch (error) {
        reject(error);
      }
    });
  }

  diagnostics() {
    const snap = this.snapshot();
    return {
      status: snap.enabled ? 'ready' : 'disabled',
      counts: snap.manifest?.counts || { routes: 0, components: 0 },
      metrics: snap.metrics,
      config: snap.config,
    };
  }

  close() {
    return Promise.resolve();
  }
}

export default SdspaManager;
