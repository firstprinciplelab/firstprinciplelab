'use strict';

import { isPlainObject, resolveMaybe } from '../support.js';
import { SdspaPageDescriptor } from '../contracts/SdspaPageDescriptor.js';
import { SdspaRenderError } from '../errors/index.js';
import { resolveSdspaViewFormat } from '../core/SdspaViewFormat.js';

/**
 * Normalizes controller, view, Live, and descriptor-returning routes into one
 * page-render result without taking ownership of the underlying framework.
 */
export class SdspaPageRenderer {
  constructor(options = {}) {
    this.app = options.app || null;
    this.view = options.view || null;
    this.live = options.live || null;
    this.viewOptions = isPlainObject(options.viewOptions)
      ? { ...options.viewOptions }
      : {};
  }

  async render(input = {}, context = {}) {
    const { ComponentClass, options = {}, req = null, res = null } = input;
    const app = context.app || req?.app || res?.app || this.app;
    const props = await resolveMaybe(options.props, {}, req, res);
    const base = {
      html: '', title: null, head: {}, assets: [], modules: [], regions: [], state: {},
      cache: null, prefetch: null, hydration: null, history: null, transition: null,
      focus: null, scroll: null, morph: undefined, preserveScroll: undefined,
      titleStrategy: null, status: Number(options.status || 200), redirect: null,
      errors: [], metadata: {}, component: null, view: null, format: null,
      formatSource: null, layoutData: {}, layout: undefined,
      target: undefined, layoutTarget: undefined, layoutVersion: undefined,
      layoutKey: undefined, buildId: undefined, importMapBuildId: undefined,
      importMapHash: undefined, canonicalUrl: undefined, security: undefined,
      integration: null,
      props: isPlainObject(props) ? props : {}, descriptor: null,
    };

    if (options.descriptor || ComponentClass instanceof SdspaPageDescriptor) {
      return { ...base, descriptor: SdspaPageDescriptor.from(options.descriptor || ComponentClass), integration: 'descriptor' };
    }

    const explicitRenderer = options.renderPage || options.rendererFunction;
    if (typeof explicitRenderer === 'function') {
      const value = await explicitRenderer({ req, res, app, props: base.props, options, ComponentClass });
      return this.normalize(value, { ...base, integration: 'custom' });
    }

    if (typeof ComponentClass === 'string' || options.view) {
      const requestedView = String(options.view || ComponentClass);
      const formatContract = resolveSdspaViewFormat(
        options,
        requestedView,
        {
          ...this.viewOptions,
          format: this.viewOptions.defaultFormat || 'rnv',
        },
      );
      const renderData = {
        ...base.props,
        request: req,
        sdspa: true,
      };
      const renderContext = {
        ...options,
        app,
        formatContract,
      };
      const value = typeof this.view?.renderResult === 'function'
        ? await this.view.renderResult(formatContract.view, renderData, renderContext)
        : {
            html: await this.view.render(
              formatContract.view,
              renderData,
              renderContext,
            ),
            view: formatContract.view,
            format: formatContract.format,
            formatSource: formatContract.source,
          };

      return this.normalize(value, {
        ...base,
        integration: value?.integration || formatContract.format,
        view: formatContract.view,
        format: formatContract.format,
        formatSource: formatContract.source,
      });
    }

    if (isPlainObject(ComponentClass) && !ComponentClass.prototype) {
      return this.normalize(ComponentClass, { ...base, integration: 'descriptor-object' });
    }

    if (this.live?.canRender?.(ComponentClass, options) && this.live.available?.(app)) {
      const component = String(options.component || ComponentClass?.key || ComponentClass?.componentName || ComponentClass?.name || '');
      const room = await resolveMaybe(options.room, null, req, res, base.props);
      const html = await this.live.render(ComponentClass, base.props, { app, req, res, room, name: component });
      return this.normalize({ html, component }, { ...base, integration: 'live', component });
    }

    const value = await invokeController(ComponentClass, { req, res, app, props: base.props, options });
    return this.normalize(value, { ...base, integration: 'controller', component: ComponentClass?.name || null });
  }

  normalize(value, defaults = {}) {
    if (value instanceof SdspaPageDescriptor) return { ...defaults, descriptor: value };
    if (value == null) {
      if (responseCommitted(defaults.res)) return { ...defaults, html: '' };
      throw new SdspaRenderError('SDSPA route renderer returned no page content.', { code: 'SDSPA_RENDER_EMPTY' });
    }
    if (typeof value === 'string' || Buffer.isBuffer(value)) return { ...defaults, html: String(value) };
    if (!isPlainObject(value)) return { ...defaults, html: String(value) };
    if (value.descriptor) return { ...defaults, ...value, descriptor: SdspaPageDescriptor.from(value.descriptor) };
    return {
      ...defaults,
      ...value,
      html: String(value.html ?? value.content ?? value.body ?? defaults.html ?? ''),
      title: value.title ?? defaults.title ?? null,
      head: value.head ?? defaults.head ?? {},
      assets: array(value.assets ?? defaults.assets),
      modules: array(value.modules ?? value.pageModules ?? defaults.modules),
      regions: value.regions ?? defaults.regions ?? [],
      state: value.state ?? value.ctx ?? defaults.state ?? {},
      cache: value.cache ?? defaults.cache ?? null,
      prefetch: value.prefetch ?? defaults.prefetch ?? null,
      hydration: value.hydration ?? defaults.hydration ?? null,
      history: value.history ?? defaults.history ?? null,
      transition: value.transition ?? defaults.transition ?? null,
      focus: value.focus ?? defaults.focus ?? null,
      scroll: value.scroll ?? defaults.scroll ?? null,
      morph: value.morph ?? defaults.morph,
      preserveScroll: value.preserveScroll ?? defaults.preserveScroll,
      titleStrategy: value.titleStrategy ?? defaults.titleStrategy ?? null,
      metadata: { ...(defaults.metadata || {}), ...(value.metadata || value.meta || {}) },
      layoutData: isPlainObject(value.layoutData)
        ? value.layoutData
        : (defaults.layoutData || {}),
      layout: value.layout !== undefined ? value.layout : defaults.layout,
      target: value.target !== undefined ? value.target : defaults.target,
      layoutTarget: value.layoutTarget !== undefined
        ? value.layoutTarget
        : defaults.layoutTarget,
      layoutVersion: value.layoutVersion !== undefined
        ? value.layoutVersion
        : defaults.layoutVersion,
      layoutKey: value.layoutKey
        ?? value.layoutCompatibilityKey
        ?? defaults.layoutKey,
      buildId: value.buildId ?? value.build ?? defaults.buildId,
      importMapBuildId: value.importMapBuildId ?? defaults.importMapBuildId,
      importMapHash: value.importMapHash ?? defaults.importMapHash,
      canonicalUrl: value.canonicalUrl ?? defaults.canonicalUrl,
      security: value.security ?? defaults.security,
      props: isPlainObject(value.props) ? value.props : defaults.props,
      status: Number(value.status || defaults.status || 200),
      redirect: value.redirect || null,
      errors: array(value.errors),
      component: value.component ?? defaults.component ?? null,
      view: value.view ?? defaults.view ?? null,
      format: value.format ?? defaults.format ?? null,
      formatSource: value.formatSource ?? defaults.formatSource ?? null,
      integration: value.integration ?? defaults.integration ?? null,
    };
  }
}

async function invokeController(target, context) {
  if (typeof target !== 'function') throw new SdspaRenderError('SDSPA route requires a view, controller, Live component, or page descriptor.', { code: 'SDSPA_RENDERER_UNSUPPORTED' });
  if (!looksLikeClass(target)) return await target(context.req, context.res, context);
  const instance = construct(target, context.app);
  const action = context.options.action || context.options.method || 'render';
  if (typeof instance[action] === 'function') return await instance[action](context.req, context.res, context);
  if (typeof instance.handle === 'function') return await instance.handle(context.req, context.res, context);
  if (typeof instance.__invoke === 'function') return await instance.__invoke(context.req, context.res, context);
  throw new SdspaRenderError(`SDSPA controller '${target.name || 'anonymous'}' has no callable '${action}', handle(), or __invoke(). method.`, { code: 'SDSPA_CONTROLLER_ACTION_MISSING' });
}
function construct(Target, app) {
  try {
    const resolved = app?.make?.(Target) ?? app?.container?.make?.(Target);
    if (resolved) return resolved;
  } catch {}
  try { return new Target(app); } catch { return new Target(); }
}
function looksLikeClass(value) { return /^class\s/.test(Function.prototype.toString.call(value)) || Boolean(value.prototype && Object.getOwnPropertyNames(value.prototype).length > 1); }
function responseCommitted(res) { return Boolean(res?.headersSent || res?.raw?.headersSent || res?.raw?.writableEnded); }
function array(value) { return value == null ? [] : (Array.isArray(value) ? value : [value]); }

export default SdspaPageRenderer;
