'use strict';

import { SdspaConfiguration } from '../core/SdspaConfiguration.js';
import { SdspaPageDescriptor } from '../contracts/SdspaPageDescriptor.js';
import { SdspaLayoutDescriptor } from '../contracts/SdspaLayoutDescriptor.js';
import { SdspaProtocol } from '../protocol/SdspaProtocol.js';
import { SdspaManifest } from './SdspaManifest.js';
import { SdspaAssetRegistry } from '../assets/SdspaAssetRegistry.js';
import { SdspaSecurityPolicy } from '../security/SdspaSecurityPolicy.js';
import { SdspaNavigationPolicy } from '../security/SdspaNavigationPolicy.js';
import { SdspaMetrics } from '../observability/SdspaMetrics.js';
import { SdspaTrace } from '../observability/SdspaTrace.js';
import { SdspaPageRenderer } from './SdspaPageRenderer.js';
import { SdspaViewAdapter } from './SdspaViewAdapter.js';
import { SdspaLiveAdapter } from './SdspaLiveAdapter.js';
import {
  extractElementInner as extractStructuredElementInner,
} from './SdspaHtmlDocument.js';
import { SdspaRenderError } from '../errors/index.js';
import {
  deepMerge,
  isPlainObject,
  normalizeViewName,
  nowMs,
  resolveMaybe,
  safeResolve,
  sanitizeObject,
  uniqueStrings,
} from '../support.js';

export class SdspaManager {
  constructor(app, options = {}) {
    this.app = app || null;
    this.configuration = options.configuration instanceof SdspaConfiguration
      ? options.configuration
      : SdspaConfiguration.from(options.configuration || options);
    this.options = this.configuration.value;
    this.protocol = options.protocol || new SdspaProtocol({ configuration: this.configuration });
    this.manifest = options.manifest || new SdspaManifest(this.options.manifest);
    this.assets = options.assets || new SdspaAssetRegistry(this.options.manifest);
    this.security = options.security || new SdspaSecurityPolicy({
      ...this.options.security,
      allowedModulePrefixes: this.options.assets.allowedModulePrefixes,
      assetAllowedOrigins: this.options.assets.allowedOrigins,
    });
    this.navigation = options.navigation || new SdspaNavigationPolicy({ ...this.options.navigation, security: this.security });
    this.metrics = options.metrics || new SdspaMetrics(this.options.metrics);
    this.trace = options.trace || new SdspaTrace(this.options.trace);
    this.view = options.view || new SdspaViewAdapter({
      app,
      viewOptions: this.options.view || {},
    });
    this.live = options.live || new SdspaLiveAdapter({ app });
    this.renderer = options.renderer || new SdspaPageRenderer({
      app,
      view: this.view,
      live: this.live,
      viewOptions: this.options.view || {},
    });
    this.closed = false;
    this.lastError = null;
  }

  isEnabled() { return !this.closed && this.options.enabled !== false; }
  config() { return this.options; }
  publicConfig() { return sanitizeObject(this.options, { maxDepth: 24, maxKeys: 10_000, maxArray: 10_000 }); }
  detect(req) { return this.protocol.request(req); }
  middleware(options = {}) {
    const Middleware = options.Middleware;
    if (Middleware) return new Middleware({ configuration: this.configuration, manager: this, metrics: this.metrics, ...options });
    return null;
  }

  async renderRoute({ req, res, router, routePath, ComponentClass, options = {} }) {
    if (!this.isEnabled()) return null;
    const stop = this.metrics.time('server_render_duration_ms');
    this.metrics.increment('request_total');
    const request = this.protocol.request(req);
    this.metrics.increment(request.accepted ? 'navigation_request_total' : 'document_request_total');
    const traceId = request.navigationId || req?.id || req?.requestId || req?.context?.requestId || null;
    this.trace.push('server.request.started', { traceId, path: routePath, request: request.toJSON() });

    try {
      await this._runDefaultMiddleware({ req, res, router });
      if (responseCommitted(res)) return res;

      const rendered = await this.renderer.render({ ComponentClass, options, req, res }, { app: req?.app || res?.app || this.app });
      if (rendered.format) {
        this.metrics.increment(`view_format_${rendered.format}_total`);
        this.trace.push('server.view.rendered', {
          traceId,
          path: routePath,
          view: rendered.view || null,
          format: rendered.format,
          formatSource: rendered.formatSource || null,
        });
      }
      if (rendered.descriptor) return await this._respondDescriptor(rendered.descriptor, { req, res, request, options, routePath, rendered });

      const page = await this._buildPage({ req, res, request, routePath, ComponentClass, options, rendered, traceId });
      this.security.assertPage(page, { base: requestBase(req) });
      this._registerRoute(routePath, ComponentClass, options, rendered, page);
      this.protocol.headers(res, page, { accepted: request.accepted });
      this._setResponseContext(res, page, request);

      const layoutOnSpa = await resolveMaybe(options.layoutOnSpa, this.options.layoutOnSpa, req, res, rendered.props);
      const shellCompatible = request.accepted
        && request.layoutCompatible(page.layout)
        && request.buildCompatible(page)
        && request.importMapCompatible(page);
      const componentOnly = shellCompatible && options.componentOnly !== false
        && (layoutOnSpa === false || options.preserveShell !== false);

      if (page.layout.id === false || componentOnly) {
        /* RAWNODE_SDSPA_DOCUMENT_TARGET_MATERIALIZATION:COMPONENT_CONTRACT */
        const fragmentPage = componentOnly
          ? new SdspaPageDescriptor({
              ...page.toJSON({ includeHtml: true }),
              page: undefined,
              html: page.html,
              shellMode: 'preserve',
              componentOnly: true,
              response: 'component',
              layout: page.layout,
            })
          : page;
        const document = minimalDocument(fragmentPage);
        return this._sendDirect(res, document, fragmentPage, request);
      }

      const shellMode = request.accepted && !request.layoutCompatible(page.layout) ? 'replace' : page.shellMode;
      const effectivePage = shellMode === page.shellMode ? page : clonePage(page, { shellMode });
      this._setResponseContext(res, effectivePage, request);

      const suppliedLayoutData = await resolveMaybe(
        options.layoutData,
        {},
        req,
        res,
        rendered.props,
      );
      const layoutData = deepMerge(
        isPlainObject(rendered.layoutData) ? rendered.layoutData : {},
        isPlainObject(suppliedLayoutData) ? suppliedLayoutData : {},
      );
      const data = {
        ...layoutData,
        title: effectivePage.title ?? layoutData.title ?? null,
        viewFormat: rendered.format || layoutData.viewFormat || null,
        $viewFormat: rendered.format || layoutData.$viewFormat || null,
        slot: effectivePage.html,
        $slot: effectivePage.html,
        page: pageView(effectivePage),
        $page: pageView(effectivePage),
        sdspa: effectivePage.toJSON({ includeHtml: false }),
        $sdspa: effectivePage.toJSON({ includeHtml: false }),
        __rnSdspaPage: effectivePage,
        request: req,
      };
      const status = effectivePage.status;
      if (typeof res?.status === 'function') res.status(status);
      if (typeof res?.render !== 'function') {
        const html = await this.view.render(effectivePage.layout.id, data);
        const transformed = this.transformResponseHtml(html, { req, res, data, page: effectivePage, request });
        return this._sendString(res, transformed, status);
      }
      const result = await res.render(String(effectivePage.layout.id), data);
      this.metrics.increment('request_completed_total');
      this.trace.push('server.request.completed', { traceId, path: routePath, status, shellMode: effectivePage.shellMode });
      return result;
    } catch (error) {
      this.lastError = { at: Date.now(), code: error?.code || null, message: error?.message || String(error) };
      this.metrics.increment('request_error_total');
      this.trace.push('server.request.error', { traceId, path: routePath, error: this.lastError });
      throw error;
    } finally {
      stop();
    }
  }

  async _buildPage({ req, res, request, routePath, ComponentClass, options, rendered, traceId }) {
    const importMap = safeResolve(req?.app || res?.app || this.app, 'view.importmap') || safeResolve(req?.app || res?.app || this.app, 'importmap');
    const importMapSnapshot = importMap?.snapshot?.({ includeMap: false }) || {};
    const buildId = await resolveMaybe(
      options.buildId ?? options.build,
      rendered.buildId
        ?? importMapSnapshot.buildId
        ?? process.env.RAWNODE_BUILD_ID
        ?? null,
      req,
      res,
      rendered.props,
    );
    const importMapBuildId = await resolveMaybe(
      options.importMapBuildId,
      rendered.importMapBuildId ?? importMapSnapshot.buildId ?? null,
      req,
      res,
      rendered.props,
    );
    const importMapHash = await resolveMaybe(
      options.importMapHash,
      rendered.importMapHash ?? importMapSnapshot.hash ?? null,
      req,
      res,
      rendered.props,
    );
    const target = String(await resolveMaybe(
      options.target,
      rendered.target ?? this.options.target,
      req,
      res,
      rendered.props,
    ) || '#app');
    const layoutTarget = String(await resolveMaybe(
      options.layoutTarget,
      rendered.layoutTarget ?? this.options.layoutTarget,
      req,
      res,
      rendered.props,
    ) || '#rn-layout');
    const layoutInput = await resolveMaybe(
      options.layout,
      rendered.layout !== undefined ? rendered.layout : this.options.layout,
      req,
      res,
      rendered.props,
    );
    const layoutName = layoutInput === false
      ? false
      : normalizeViewName(layoutInput);
    const layoutVersion = String(await resolveMaybe(
      options.layoutVersion,
      rendered.layoutVersion ?? '1',
      req,
      res,
      rendered.props,
    ));
    const layoutAssets = await resolveMaybe(options.layoutAssets, [], req, res, rendered.props);
    const layout = new SdspaLayoutDescriptor({
      id: layoutName,
      version: layoutVersion,
      target: layoutTarget,
      pageTarget: target,
      assets: assetReferences(layoutAssets),
      buildId,
      importMapBuildId,
      importMapHash,
      compatibilityKey: await resolveMaybe(
        options.layoutKey ?? options.layoutCompatibilityKey,
        rendered.layoutKey ?? null,
        req,
        res,
        rendered.props,
      ),
    });
    const title = await resolveMaybe(options.title, rendered.title ?? ComponentClass?.title ?? ComponentClass?.pageTitle ?? null, req, res, rendered.props);
    const head = await resolveMaybe(options.head, rendered.head || {}, req, res, rendered.props);
    const routeAssets = await resolveMaybe(options.assets, [], req, res, rendered.props);
    const routeModules = await resolveMaybe(options.modules ?? options.pageModules, [], req, res, rendered.props);
    const assets = this._resolveAssets([...(rendered.assets || []), ...array(routeAssets), ...array(layoutAssets)]);
    const modules = [...array(rendered.modules), ...array(routeModules)];
    const regions = await resolveMaybe(options.regions, rendered.regions || this.options.regions, req, res, rendered.props);
    const state = await resolveMaybe(options.state, rendered.state || {}, req, res, rendered.props);
    const cache = normalizeOption(options.cache ?? rendered.cache, this.options.cache);
    const prefetch = normalizeOption(options.prefetch ?? rendered.prefetch, this.options.prefetch);
    const hydration = normalizeOption(options.hydration ?? rendered.hydration, { mode: 'auto', required: false });
    const navigationId = request.navigationId || null;

    return new SdspaPageDescriptor({
      protocolVersion: this.options.protocol.version,
      requestId: req?.id || req?.requestId || null,
      traceId,
      navigationId,
      buildId,
      importMapBuildId,
      importMapHash,
      url: req?.url || routePath,
      canonicalUrl: options.canonicalUrl ?? rendered.canonicalUrl ?? null,
      status: Number(options.status ?? rendered.status ?? 200),
      target,
      layoutTarget,
      layout,
      id: options.pageId || options.name || routePath,
      title,
      kind: rendered.kind || options.kind || 'view',
      component: rendered.component || null,
      view: rendered.view
        || options.view
        || (typeof ComponentClass === 'string' ? ComponentClass : null),
      format: rendered.format
        || options.format
        || options.viewFormat
        || this.options.view?.defaultFormat
        || 'rnv',
      html: rendered.html,
      head,
      regions,
      assets,
      modules,
      state,
      redirect: rendered.redirect || options.redirect || null,
      errors: rendered.errors || [],
      morph: await resolveMaybe(options.morph ?? rendered.morph, this.options.morph, req, res, rendered.props),
      preserveScroll: await resolveMaybe(options.preserveScroll ?? rendered.preserveScroll, this.options.preserveScroll, req, res, rendered.props),
      titleStrategy: await resolveMaybe(options.titleStrategy ?? rendered.titleStrategy, this.options.titleStrategy, req, res, rendered.props),
      history: normalizeOption(options.history ?? rendered.history, this.options.history),
      cache,
      prefetch,
      hydration,
      transition: normalizeOption(options.transition ?? rendered.transition, {}),
      focus: normalizeOption(options.focus ?? rendered.focus, this.options.focus),
      scroll: normalizeOption(options.scroll ?? rendered.scroll, this.options.scroll),
      security: normalizeOption(options.security ?? rendered.security, {}),
      shellMode: request.accepted && !request.layoutCompatible(layout) ? 'replace' : 'preserve',
      metadata: deepMerge(
        rendered.metadata || {},
        options.meta || options.metadata || {},
        {
          component: rendered.component || null,
          integration: rendered.integration || null,
          viewFormat: rendered.format || null,
          viewFormatSource: rendered.formatSource || null,
        },
      ),
    }, {
      limits: this.options.limits,
      moduleTimeoutMs: this.options.lifecycle.mountTimeoutMs,
    });
  }

  _resolveAssets(entries) {
    const output = [];
    for (const entry of entries.flat(Infinity)) {
      if (!entry) continue;
      try { output.push(...this.assets.resolve(entry)); }
      catch (error) {
        if (typeof entry === 'string' && !this.assets.assets.has(entry)) output.push({ id: entry, url: entry });
        else throw error;
      }
    }
    return output;
  }

  _registerRoute(path, ComponentClass, options, rendered, page) {
    this.manifest.register({
      path,
      method: 'GET',
      name: options.name || null,
      component: rendered.component || ComponentClass?.key || ComponentClass?.componentName || ComponentClass?.name || null,
      renderer: rendered.integration,
      view: rendered.view || options.view || null,
      format: rendered.format || options.format || options.viewFormat || null,
      layout: page.layout.id,
      layoutVersion: page.layout.version,
      target: page.target,
      layoutTarget: page.layoutTarget,
      assets: page.assets,
      modules: page.modules,
      regions: page.regions,
      middleware: array(options.middleware),
      cache: page.cache,
      prefetch: page.prefetch,
      hydration: page.hydration,
      metadata: options.meta || options.metadata || {},
    }, { replace: true });
  }

  _setResponseContext(res, page, request) {
    if (!res) return;
    if (!res.locals || typeof res.locals !== 'object') res.locals = Object.create(null);
    res.locals.__rnSdspaPage = page;
    res.locals.__rnSdspaRequest = request;
    res.locals.__rnSdspaMeta = page.toJSON({ includeHtml: false });
    res.__rawnodeSdspaManager = this;
    res.__rawnodeSdspaPage = page;
    res.__rawnodeSdspaRequest = request;
  }

  async transformRenderedDocument(html, context = {}) {
    if (!this.isEnabled()) return String(html ?? '');
    const req = context.req || context.res?.req || null;
    const res = context.res || null;
    const request = context.request || res?.locals?.__rnSdspaRequest || this.protocol.request(req);
    let page = context.page || res?.locals?.__rnSdspaPage || context.data?.__rnSdspaPage || null;

    if (!page) {
      const sourceHtml = String(html ?? '');
      const supplied = context.options && typeof context.options === 'object' ? context.options : {};
      // const discoveredTarget = extractMarkedSelector(sourceHtml, 'data-rn-sdspa-target') || this.options.target;
      // const discoveredLayoutTarget = extractMarkedSelector(sourceHtml, 'data-rn-sdspa-shell') || this.options.layoutTarget;
      // const target = String(await resolveMaybe(supplied.target ?? supplied.sdspaTarget, discoveredTarget, req, res) || '#app');
      // const layoutTarget = String(await resolveMaybe(supplied.layoutTarget ?? supplied.sdspaLayoutTarget, discoveredLayoutTarget, req, res) || '#rn-layout');

      const discoveredTarget =
  extractMarkedSelector(
    sourceHtml,
    'data-rn-sdspa-target',
  )
  || this.options.target;

const discoveredLayoutTarget =
  extractMarkedSelector(
    sourceHtml,
    'data-rn-sdspa-layout-target',
  )
  || extractMarkedSelector(
    sourceHtml,
    'data-rn-sdspa-shell',
  )
  || this.options.layoutTarget;

const target = String(
  await resolveMaybe(
    supplied.target ?? supplied.sdspaTarget,
    discoveredTarget,
    req,
    res,
  )
  || '#app',
);

const layoutTarget = String(
  await resolveMaybe(
    supplied.layoutTarget ?? supplied.sdspaLayoutTarget,
    discoveredLayoutTarget,
    req,
    res,
  )
  || '#rn-layout',
);
      const layoutAttributes = extractElementAttributes(sourceHtml, layoutTarget);
      const discovered = extractDocumentAssetDeclarations(sourceHtml, this.options.assets || {});
      const options = {
        ...supplied,
        target,
        layoutTarget,
        layout: supplied.layout ?? supplied.sdspaLayout ?? layoutAttributes['data-rn-layout'] ?? this.options.layout,
        layoutVersion: supplied.layoutVersion ?? supplied.sdspaLayoutVersion ?? layoutAttributes['data-rn-layout-version'] ?? '1',
        layoutKey: supplied.layoutKey ?? supplied.layoutCompatibilityKey ?? supplied.sdspaLayoutKey ?? layoutAttributes['data-rn-layout-key'],
        buildId: supplied.buildId ?? supplied.build ?? supplied.sdspaBuild ?? layoutAttributes['data-rn-build'] ?? layoutAttributes['data-rn-shell-build'],
        importMapBuildId: supplied.importMapBuildId ?? supplied.sdspaImportMapBuild ?? layoutAttributes['data-rn-importmap-build'],
        importMapHash: supplied.importMapHash ?? supplied.sdspaImportMapHash ?? layoutAttributes['data-rn-importmap-hash'],
        assets: [...discovered.assets, ...array(supplied.assets ?? supplied.pageAssets)],
        modules: [...discovered.modules, ...array(supplied.modules ?? supplied.pageModules)],
        regions: materializeDocumentRegions(
          sourceHtml,
          supplied.regions
            ?? supplied.sdspaRegions
            ?? this.options.regions,
        ),
      };
      const rendered = {
        html: extractElementInner(sourceHtml, target) ?? extractDocumentBody(sourceHtml),
        title: options.title ?? extractDocumentTitle(sourceHtml),
        head: options.head ?? { html: extractDocumentHead(sourceHtml) },
        assets: array(options.assets),
        modules: array(options.modules),
        regions: array(options.regions),
        state: options.state || {},
        status: options.status || res?.statusCode || 200,
        integration: context.integration || 'document',
        view: context.view || supplied.view || null,
        format:
          context.format
          || supplied.format
          || supplied.viewFormat
          || null,
      };
      page = await this._buildPage({
        req,
        res,
        request,
        routePath: context.routePath || req?.route?.path || req?.url || '/',
        ComponentClass: context.ComponentClass || context.source || null,
        options,
        rendered,
        traceId: request.navigationId || req?.id || req?.requestId || null,
      });
      this.security.assertPage(page, { base: requestBase(req) });
      this._registerRoute(context.routePath || req?.route?.path || req?.url || '/', context.ComponentClass || context.source || null, options, rendered, page);
      this._setResponseContext(res, page, request);
    }

    /* RAWNODE_SDSPA_DOCUMENT_TARGET_MATERIALIZATION:SERVER_SYNC_BEGIN */
    if (page) {
      page = this._materializeRenderedDocumentPage(
        page,
        html,
        { req, res, request },
      );
    }

    return this.transformResponseHtml(html, { ...context, req, res, request, page });
  }

  _materializeRenderedDocumentPage(page, html, context = {}) {
    const sourceHtml = String(html ?? '');

    /*
     * `rendered.html` is a renderer fragment. `page.html` is the browser commit
     * contract and must be the inner HTML of the declared page target. They are
     * not interchangeable when a layout adds documentation chrome, toolbars,
     * wrappers, TOC regions, or other target-owned markup around the slot.
     */
    if (!looksLikeHtmlDocument(sourceHtml)) return page;

    const descriptor = page instanceof SdspaPageDescriptor
      ? page
      : new SdspaPageDescriptor(page, { limits: this.options.limits });
    const targetHtml = extractElementInner(sourceHtml, descriptor.target);

    if (targetHtml == null) return descriptor;

    const discovered = extractDocumentAssetDeclarations(
      sourceHtml,
      this.options.assets || {},
    );
    const declarations = mergeDocumentDeclarations(
      descriptor,
      discovered,
    );
    const synchronized = clonePage(descriptor, {
      html: targetHtml,
      documentHtml: sourceHtml,
      regions: materializeDocumentRegions(
        sourceHtml,
        descriptor.regions,
      ),
      assets: declarations.assets,
      modules: declarations.modules,
      componentOnly: false,
      response: 'document',
      metadata: deepMerge(
        descriptor.metadata || {},
        {
          documentTargetMaterialized: true,
          documentTarget: descriptor.target,
        },
      ),
    });

    this._setResponseContext(
      context.res,
      synchronized,
      context.request,
    );

    return synchronized;
  }
  /* RAWNODE_SDSPA_DOCUMENT_TARGET_MATERIALIZATION:SERVER_SYNC_END */

  transformResponseHtml(html, context = {}) {
    if (!this.isEnabled()) return String(html ?? '');
    const page = context.page || context.res?.locals?.__rnSdspaPage || context.data?.__rnSdspaPage;
    if (!page) return String(html ?? '');
    const descriptor = page instanceof SdspaPageDescriptor ? page : new SdspaPageDescriptor(page, { limits: this.options.limits });
    const request = context.request || context.res?.locals?.__rnSdspaRequest || this.protocol.request(context.req || context.res?.req);
    this.protocol.headers(context.res, descriptor, { accepted: request.accepted });
    if (request.accepted) return this.protocol.send(context.res, html, descriptor, request, { json: this.options.protocol.json });
    return this.protocol.initial(html, descriptor, { client: this.options.client.enabled !== false });
  }

  async _respondDescriptor(descriptor, context) {
    const page = descriptor instanceof SdspaPageDescriptor ? descriptor : new SdspaPageDescriptor(descriptor, { limits: this.options.limits });
    this._setResponseContext(context.res, page, context.request);
    const document = page.documentHtml || minimalDocument(page);
    return this._sendDirect(context.res, document, page, context.request);
  }

  _sendDirect(res, document, page, request) {
    const output = request.accepted
      ? this.protocol.send(res, document, page, request, { json: this.options.protocol.json })
      : this.protocol.initial(document, page, { client: this.options.client.enabled !== false });
    return this._sendString(res, output, page.status);
  }

  _sendString(res, output, status = 200) {
    if (typeof res?.status === 'function') res.status(status);
    if (typeof res?.send === 'function') return res.send(output);
    if (typeof res?.end === 'function') return res.end(output);
    throw new SdspaRenderError('Response does not expose send() or end().', { code: 'SDSPA_RESPONSE_UNSUPPORTED' });
  }

  async _runDefaultMiddleware({ req, res, router }) {
    for (const reference of uniqueStrings(this.options.middleware)) {
      if (responseCommitted(res)) return;
      const middleware = resolveMiddleware(reference, router, req?.app || this.app);
      if (!middleware) throw new SdspaRenderError(`Unknown SDSPA middleware '${reference}'.`, { code: 'SDSPA_MIDDLEWARE_MISSING' });
      await invokeMiddleware(middleware, req, res);
    }
  }

  snapshot() {
    return {
      enabled: this.isEnabled(),
      closed: this.closed,
      configuration: this.publicConfig(),
      manifest: this.manifest.snapshot(),
      assets: this.assets.snapshot(),
      metrics: this.metrics.snapshot(),
      trace: this.trace.snapshot(),
      viewFormats: this.view?.capabilities?.() || null,
      view: this.view?.snapshot?.() || null,
      lastError: this.lastError,
    };
  }
  diagnostics() { return this.snapshot(); }
  async close() {
    if (this.closed) return;
    this.closed = true;
    await this.renderer?.close?.();
    await this.live?.close?.();
    await this.view?.close?.();
    this.trace.push('server.closed');
  }
}

function array(value) { return value == null ? [] : (Array.isArray(value) ? value : [value]); }
function assetReferences(value) { return array(value).map((entry) => typeof entry === 'string' ? entry : entry?.id || entry?.url).filter(Boolean); }
function normalizeOption(value, fallback) { if (value == null) return isPlainObject(fallback) ? { ...fallback } : fallback; if (typeof value === 'string') return { mode: value }; if (value === true) return { enabled: true }; if (value === false) return { enabled: false }; return isPlainObject(value) ? { ...(isPlainObject(fallback) ? fallback : {}), ...value } : value; }
function pageView(page) { return { id: page.id, url: page.url, title: page.title, kind: page.kind, component: page.component, view: page.view, format: page.format, state: page.state, head: page.head, layout: page.layout.id, regions: page.regions, metadata: page.metadata }; }
function minimalDocument(page) { return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(page.title || '')}</title>${page.head.html || ''}</head><body><div id="${page.target.startsWith('#') ? page.target.slice(1) : 'app'}">${page.html}</div></body></html>`; }
function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]); }
function clonePage(page, changes) { const json = page.toJSON({ includeHtml: true }); return new SdspaPageDescriptor({ ...json, ...changes, layout: page.layout }, { limits: { maxHtmlBytes: 64 * 1024 * 1024, maxAssets: 10_000 } }); }
/**
 * Materialize selector-only region declarations from the same trusted
 * server-rendered document.
 *
 * Explicit region HTML always wins. Selectors that cannot be extracted retain
 * their previous null-HTML behavior.
 */
function materializeDocumentRegions(html, value) {
  return array(value).map((entry, index) => {
    if (typeof entry === 'string') {
      const selector = String(entry).trim();
      if (!selector) return entry;

      const regionHtml = extractElementInner(html, selector);
      if (regionHtml == null) return entry;

      return {
        name: selector.replace(/^[#.]/, '') || `region-${index}`,
        selector,
        html: regionHtml,
        mode: 'replace',
        morph: true,
        required: false,
        owner: 'sdspa:region',
      };
    }

    if (!isPlainObject(entry)) return entry;

    const selector = String(
      entry.selector || entry.target || '',
    ).trim();

    if (!selector || entry.html != null) return entry;

    const regionHtml = extractElementInner(html, selector);
    if (regionHtml == null) return entry;

    return {
      ...entry,
      selector,
      html: regionHtml,
    };
  });
}

/* RAWNODE_SDSPA_DOCUMENT_TARGET_MATERIALIZATION:HELPERS_BEGIN */
function looksLikeHtmlDocument(html) {
  return /<(?:!doctype\s+html|html|head|body)\b/i.test(
    String(html ?? ''),
  );
}

function descriptorValue(entry) {
  return typeof entry?.toJSON === 'function'
    ? entry.toJSON()
    : entry;
}

function declarationSource(entry, kind) {
  const value = descriptorValue(entry) || {};

  if (kind === 'module') {
    return String(
      value.specifier || value.url || value.module || '',
    ).trim();
  }

  if (value.url) {
    return `${String(value.type || '')}:${String(value.url)}`;
  }

  if (value.content != null) {
    return `${String(value.type || '')}:inline:${String(value.content)}`;
  }

  return '';
}

function mergeDocumentDeclarations(page, discovered = {}) {
  const assets = page.assets.map(descriptorValue);
  const modules = page.modules.map(descriptorValue);
  const usedIds = new Set([
    ...assets.map((entry) => String(entry?.id || '')).filter(Boolean),
    ...modules.map((entry) => String(entry?.id || '')).filter(Boolean),
  ]);
  const assetSources = new Set(
    assets.map((entry) => declarationSource(entry, 'asset')).filter(Boolean),
  );
  const moduleSources = new Set(
    modules.map((entry) => declarationSource(entry, 'module')).filter(Boolean),
  );

  for (const input of array(discovered.assets)) {
    const entry = descriptorValue(input);
    if (!entry) continue;
    const id = String(entry.id || '').trim();
    const source = declarationSource(entry, 'asset');
    if ((id && usedIds.has(id)) || (source && assetSources.has(source))) continue;
    if (id) usedIds.add(id);
    if (source) assetSources.add(source);
    assets.push(entry);
  }

  for (const input of array(discovered.modules)) {
    const entry = descriptorValue(input);
    if (!entry) continue;
    const id = String(entry.id || '').trim();
    const source = declarationSource(entry, 'module');
    if ((id && usedIds.has(id)) || (source && moduleSources.has(source))) continue;
    if (id) usedIds.add(id);
    if (source) moduleSources.add(source);
    modules.push(entry);
  }

  return { assets, modules };
}
/* RAWNODE_SDSPA_DOCUMENT_TARGET_MATERIALIZATION:HELPERS_END */

function extractDocumentTitle(html) {
  const match = String(html ?? '').match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  return match ? match[1].replace(/<[^>]+>/g, '').trim() : null;
}
function extractDocumentHead(html) {
  const match = String(html ?? '').match(/<head\b[^>]*>([\s\S]*?)<\/head>/i);
  return match ? match[1] : '';
}
function extractDocumentBody(html) {
  const match = String(html ?? '').match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  return match ? match[1] : String(html ?? '');
}

function extractElementInner(
  html,
  selector,
) {
  return extractStructuredElementInner(
    html,
    selector,
    {
      maxTags:
        250_000,
    },
  );
}
// function extractElementInner(html, selector) {
//   if (!String(selector || '').startsWith('#')) return null;
//   const id = String(selector).slice(1).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
//   const expression = new RegExp(
//     `<([a-zA-Z][\\w:-]*)\\b[^>]*\\bid=(?:"${id}"|'${id}')[^>]*>([\\s\\S]*?)<\\/\\1>`,
//     'i',
//   );
//   return String(html ?? '').match(expression)?.[2] ?? null;
// }
// function extractMarkedSelector(html, attribute) {
//   const expression = new RegExp(`<([a-zA-Z][\\w:-]*)\\b([^>]*\\b${escapeRegExp(attribute)}(?:=(?:"[^"]*"|'[^']*'|[^\\s>]+))?[^>]*)>`, 'i');
//   const match = String(html ?? '').match(expression);
//   if (!match) return null;
//   const attributes = parseHtmlAttributes(match[2]);
//   if (attributes.id) return `#${attributes.id}`;
//   const firstClass = String(attributes.class || '').trim().split(/\\s+/).filter(Boolean)[0];
//   return firstClass ? `.${firstClass}` : null;
// }

function extractMarkedSelector(html, attribute) {
  const source = String(html ?? '');
  const name = String(attribute ?? '')
    .trim()
    .toLowerCase();

  if (!name) return null;

  const expression =
    /<([a-zA-Z][\w:-]*)\b([^>]*)>/g;

  let match;

  while ((match = expression.exec(source))) {
    const attributes =
      parseHtmlAttributes(match[2]);

    if (!hasAttribute(attributes, name)) {
      continue;
    }

    const declared = String(
      attributes[name] ?? '',
    ).trim();

    const normalized =
      declared.toLowerCase();

    /*
     * A disabled marker does not own the target.
     * Continue searching for another matching element.
     */
    if (
      [
        '0',
        'false',
        'no',
        'off',
        'disabled',
      ].includes(normalized)
    ) {
      continue;
    }

    /*
     * An explicit selector is authoritative:
     *
     * data-rn-sdspa-target="#app"
     * data-rn-sdspa-layout-target="#rn-docs-layout"
     */
    if (
      declared
      && ![
        '1',
        'true',
        'yes',
        'on',
        'enabled',
      ].includes(normalized)
    ) {
      return declared;
    }

    /*
     * Marker-only form:
     *
     * <main id="app" data-rn-sdspa-target>
     */
    if (attributes.id) {
      return `#${attributes.id}`;
    }

    const firstClass = String(
      attributes.class || '',
    )
      .trim()
      .split(/\s+/)
      .filter(Boolean)[0];

    if (firstClass) {
      return `.${firstClass}`;
    }

    /*
     * Last bounded fallback for a marked element
     * without an id or class.
     */
    return String(match[1] || '')
      .toLowerCase()
      || null;
  }

  return null;
}
function extractElementAttributes(html, selector) {
  const source = String(html ?? '');
  if (!selector) return Object.create(null);
  if (String(selector).startsWith('#')) {
    const id = escapeRegExp(String(selector).slice(1));
    const match = source.match(new RegExp(`<([a-zA-Z][\\w:-]*)\\b([^>]*\\bid=(?:"${id}"|'${id}')[^>]*)>`, 'i'));
    return match ? parseHtmlAttributes(match[2]) : Object.create(null);
  }
  if (String(selector).startsWith('.')) {
    const name = escapeRegExp(String(selector).slice(1));
    const match = source.match(new RegExp(`<([a-zA-Z][\\w:-]*)\\b([^>]*\\bclass=(?:"[^"]*\\b${name}\\b[^"]*"|'[^']*\\b${name}\\b[^']*')[^>]*)>`, 'i'));
    return match ? parseHtmlAttributes(match[2]) : Object.create(null);
  }
  return Object.create(null);
}
function extractDocumentAssetDeclarations(html, configuration = {}) {
  const source = String(html ?? '');
  const head = extractDocumentHead(source);
  const assets = [];
  const modules = [];
  const ids = new Set();
  const add = (collection, descriptor) => {
    if (!descriptor?.id || ids.has(descriptor.id)) return;
    ids.add(descriptor.id);
    collection.push(descriptor);
  };

  const linkExpression = /<link\b([^>]*)>/gi;
  let match;
  while ((match = linkExpression.exec(head))) {
    const attributes = parseHtmlAttributes(match[1]);
    const rel = String(attributes.rel || '').toLowerCase().split(/\s+/).filter(Boolean);
    const url = attributes.href;
    if (!url) continue;
    const common = descriptorAttributes(attributes);
    const lifetime = assetLifetime(attributes);
    if (rel.includes('stylesheet')) {
      add(assets, {
        id: attributes['data-rn-asset-id'] || `style:${url}`,
        type: 'style',
        url,
        lifetime,
        critical: !hasAttribute(attributes, 'data-rn-optional'),
        blocking: !hasAttribute(attributes, 'data-rn-nonblocking'),
        preload: true,
        timeoutMs: Number(attributes['data-rn-timeout-ms']) || configuration.styleTimeoutMs || 10_000,
        ...common,
      });
    } else if (rel.includes('modulepreload')) {
      add(assets, {
        id: attributes['data-rn-asset-id'] || `module-preload:${url}`,
        type: 'module-preload',
        url,
        lifetime,
        critical: false,
        blocking: false,
        preload: true,
        ...common,
      });
    } else if (rel.includes('preload')) {
      add(assets, {
        id: attributes['data-rn-asset-id'] || `preload:${attributes.as || 'fetch'}:${url}`,
        type: attributes.as === 'font' ? 'font' : 'preload',
        url,
        as: attributes.as || null,
        lifetime,
        critical: hasAttribute(attributes, 'data-rn-critical'),
        blocking: hasAttribute(attributes, 'data-rn-critical'),
        preload: true,
        ...common,
      });
    } else if (rel.includes('preconnect')) {
      add(assets, {
        id: attributes['data-rn-asset-id'] || `preconnect:${url}`,
        type: 'preconnect',
        url,
        lifetime: lifetime === 'page' ? 'shell' : lifetime,
        critical: false,
        blocking: false,
        preload: true,
        ...common,
      });
    }
  }

  const scriptExpression = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  while ((match = scriptExpression.exec(head))) {
    const attributes = parseHtmlAttributes(match[1]);
    const url = attributes.src;
    if (!url) continue;
    const type = String(attributes.type || '').toLowerCase();
    const pageModule = hasAttribute(attributes, 'data-rn-page-module') || hasAttribute(attributes, 'data-rn-sdspa-module');
    const classic = hasAttribute(attributes, 'data-rn-sdspa-classic');
    if (type === 'module' && pageModule) {
      add(modules, {
        id: attributes['data-rn-asset-id'] || `module:${url}`,
        type: 'module',
        url,
        lifetime: assetLifetime(attributes),
        critical: !hasAttribute(attributes, 'data-rn-optional'),
        blocking: !hasAttribute(attributes, 'data-rn-optional'),
        preload: true,
        timeoutMs: Number(attributes['data-rn-timeout-ms']) || configuration.scriptTimeoutMs || 15_000,
        ...descriptorAttributes(attributes),
      });
    } else if (classic && configuration.allowClassicScripts === true) {
      add(assets, {
        id: attributes['data-rn-asset-id'] || `script:${url}`,
        type: 'script',
        url,
        lifetime: assetLifetime(attributes),
        critical: !hasAttribute(attributes, 'data-rn-optional'),
        blocking: !hasAttribute(attributes, 'async') && !hasAttribute(attributes, 'defer'),
        preload: true,
        timeoutMs: Number(attributes['data-rn-timeout-ms']) || configuration.scriptTimeoutMs || 15_000,
        ...descriptorAttributes(attributes),
      });
    }
  }

  const moduleTokens = new Set();
  const tokenExpression = /\bdata-rn-(?:page-modules|sdspa-modules)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  while ((match = tokenExpression.exec(source))) {
    for (const token of String(match[1] ?? match[2] ?? '').split(',').map((entry) => entry.trim()).filter(Boolean)) moduleTokens.add(token);
  }
  for (const token of moduleTokens) add(modules, { id: `module:${token}`, type: 'module', url: token, lifetime: 'page', critical: true, blocking: true, preload: true, timeoutMs: configuration.scriptTimeoutMs || 15_000 });

  const imageExpression = /<img\b([^>]*)>/gi;
  while ((match = imageExpression.exec(source))) {
    const attributes = parseHtmlAttributes(match[1]);
    if (!attributes.src || !hasAttribute(attributes, 'data-rn-critical')) continue;
    add(assets, {
      id: attributes['data-rn-asset-id'] || `image:${attributes.src}`,
      type: 'image',
      url: attributes.src,
      lifetime: assetLifetime(attributes),
      critical: true,
      blocking: true,
      preload: true,
      timeoutMs: Number(attributes['data-rn-timeout-ms']) || configuration.imageTimeoutMs || 10_000,
      ...descriptorAttributes(attributes),
    });
  }
  return { assets, modules };
}
function descriptorAttributes(attributes) {
  return {
    integrity: attributes.integrity || null,
    nonce: attributes.nonce || null,
    crossorigin: attributes.crossorigin ?? null,
    referrerpolicy: attributes.referrerpolicy || null,
    media: attributes.media || null,
    fetchpriority: attributes.fetchpriority || null,
    attributes: Object.fromEntries(Object.entries(attributes).filter(([key]) => key.startsWith('data-') && !key.startsWith('data-rn-'))),
  };
}
function assetLifetime(attributes) {
  if (hasAttribute(attributes, 'data-rn-core')) return 'core';
  if (hasAttribute(attributes, 'data-rn-shell') || hasAttribute(attributes, 'data-rn-head-shell')) return 'shell';
  if (hasAttribute(attributes, 'data-rn-layout-asset')) return 'layout';
  if (hasAttribute(attributes, 'data-rn-region-asset')) return 'region';
  if (hasAttribute(attributes, 'data-rn-prefetch-only')) return 'prefetch-only';
  return String(attributes['data-rn-lifetime'] || 'page');
}
function parseHtmlAttributes(source = '') {
  const attributes = Object.create(null);
  const expression = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match;
  while ((match = expression.exec(String(source)))) {
    const name = String(match[1] || '').trim().toLowerCase();
    if (!name || /^on/i.test(name) || ['__proto__', 'prototype', 'constructor'].includes(name)) continue;
    attributes[name] = decodeHtmlAttribute(match[2] ?? match[3] ?? match[4] ?? '');
  }
  return attributes;
}
function hasAttribute(attributes, name) { return Object.prototype.hasOwnProperty.call(attributes, String(name).toLowerCase()); }
function decodeHtmlAttribute(value) { return String(value).replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&amp;/gi, '&'); }
function escapeRegExp(value) { return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function requestBase(req) {
  const headers = req?.headers || {};
  const forwardedProto = String(headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const protocol = forwardedProto || (req?.socket?.encrypted ? 'https' : 'http');
  const forwardedHost = String(headers['x-forwarded-host'] || '').split(',')[0].trim();
  const host = forwardedHost || headers.host || 'rawnode.local';
  try { return new URL(`${protocol}://${host}/`).href; }
  catch { return 'http://rawnode.local/'; }
}
function responseCommitted(res) { return !!(res?.headersSent || res?.raw?.headersSent || res?.raw?.writableEnded); }
function resolveMiddleware(reference, router, app) { if (typeof reference !== 'string') return reference; try { return router?._resolveMiddlewareRef?.(reference) || router?.middlewareMap?.[reference] || safeResolve(app, reference) || safeResolve(app, `middleware.${reference}`); } catch { return null; } }
async function invokeMiddleware(middleware, req, res) {
  const handler = typeof middleware === 'function' ? middleware : middleware?.handle?.bind(middleware);
  if (!handler) throw new TypeError('SDSPA middleware must be callable or expose handle().');
  await new Promise((resolve, reject) => {
    let settled = false;
    const next = (error) => { if (settled) return; settled = true; error ? reject(error) : resolve(); };
    try {
      const result = handler(req, res, next);
      if (result?.then) result.then(() => { if (!settled) { settled = true; resolve(); } }, reject);
      else if (handler.length < 3 && !settled) { settled = true; resolve(); }
    } catch (error) { reject(error); }
  });
}

export default SdspaManager;
