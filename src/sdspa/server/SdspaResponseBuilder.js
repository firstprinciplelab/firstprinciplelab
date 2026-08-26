'use strict';

import { SdspaConfiguration } from '../core/SdspaConfiguration.js';
import { SdspaPageDescriptor } from '../contracts/SdspaPageDescriptor.js';
import { SdspaLayoutDescriptor } from '../contracts/SdspaLayoutDescriptor.js';
import { SdspaProtocol } from '../protocol/SdspaProtocol.js';
import { extractHtmlInner, parseHtmlAttributes } from '../protocol/SdspaResponse.js';

/** Standalone response composer used by adapters and tests. */
export class SdspaResponseBuilder {
  constructor(options = {}) {
    this.configuration = options.configuration instanceof SdspaConfiguration
      ? options.configuration
      : SdspaConfiguration.from(options.configuration || options.config || options);
    this.config = this.configuration.value;
    this.protocol = options.protocol || new SdspaProtocol({ configuration: this.configuration });
    this.manifest = options.manifest || null;
  }

  descriptor(html, metadata = {}, request = {}) {
    const source = String(html ?? '');
    const target = String(metadata.target || this.config.target);
    const layoutTarget = String(metadata.layoutTarget || this.config.layoutTarget);
    const layoutInput = metadata.layout === false ? false : (metadata.layout || this.config.layout);
    const composed = this.manifest?.compose?.({
      layout: typeof layoutInput === 'object' ? layoutInput.id || layoutInput.key : layoutInput,
      page: metadata.page || metadata.id || metadata.routeName || metadata.routePath,
      assets: metadata.assets || [],
      modules: metadata.modules || metadata.pageModules || [],
      strict: metadata.strictAssets,
    }) || { layout: null, page: null, assets: [], modules: [] };
    const layout = new SdspaLayoutDescriptor(
      layoutInput === false ? false : { ...(composed.layout || {}), ...(typeof layoutInput === 'object' ? layoutInput : { id: layoutInput }) },
      {
        target: layoutTarget,
        pageTarget: target,
        buildId: metadata.buildId || metadata.build || null,
        importMapBuildId: metadata.importMapBuildId || metadata.importMap || null,
        importMapHash: metadata.importMapHash || null,
      },
    );
    const declaredAssets = this.manifest ? (composed.assets || []) : array(metadata.assets);
    const declaredModules = this.manifest ? (composed.modules || []) : array(metadata.modules || metadata.pageModules);
    const sameLayout = request?.accepted === true
      && request?.layoutCompatible?.(layout)
      && request?.buildCompatible?.({ buildId: metadata.buildId || metadata.build || null })
      && request?.importMapCompatible?.({ importMapBuildId: metadata.importMapBuildId || metadata.importMap || null, importMapHash: metadata.importMapHash || null });
    const pageHtml = metadata.html != null ? String(metadata.html) : extractTarget(source, target) ?? extractHtmlInner(source, 'body') ?? source;
    return new SdspaPageDescriptor({
      protocolVersion: this.config.protocol.version,
      requestId: metadata.requestId || null,
      traceId: metadata.traceId || metadata.trace || null,
      navigationId: metadata.navigationId || request?.navigationId || null,
      buildId: metadata.buildId || metadata.build || null,
      importMapBuildId: metadata.importMapBuildId || metadata.importMap || null,
      importMapHash: metadata.importMapHash || null,
      url: metadata.url || request?.url || '/',
      canonicalUrl: metadata.canonicalUrl || null,
      status: metadata.status || 200,
      target,
      layoutTarget,
      layout,
      id: metadata.id || metadata.page || metadata.routeName || metadata.routePath,
      title: metadata.title || extractTitle(source),
      titleStrategy: metadata.titleStrategy || this.config.titleStrategy,
      kind: metadata.kind || composed.page?.kind || 'view',
      component: metadata.component || null,
      view: metadata.view || null,
      format:
        metadata.format
        || metadata.viewFormat
        || composed.page?.format
        || composed.page?.viewFormat
        || null,
      html: pageHtml,
      documentHtml: source,
      document: {
        head: extractHtmlInner(source, 'head') || '',
        body: extractHtmlInner(source, 'body') || source,
        htmlAttributes: parseHtmlAttributes(openingAttributes(source, 'html')),
        bodyAttributes: parseHtmlAttributes(openingAttributes(source, 'body')),
      },
      head: metadata.head || { html: extractHtmlInner(source, 'head') || '' },
      regions: metadata.regions || composed.page?.regions || this.config.regions,
      assets: [...declaredAssets, ...array(metadata.inlineAssets)],
      modules: [...declaredModules, ...array(metadata.inlineModules)],
      state: metadata.state || metadata.ctx || {},
      redirect: metadata.redirect || null,
      errors: metadata.errors || [],
      morph: metadata.morph ?? this.config.morph,
      preserveScroll: metadata.preserveScroll ?? this.config.preserveScroll,
      history: metadata.history || this.config.history,
      cache: metadata.cache || this.config.cache,
      prefetch: metadata.prefetch || this.config.prefetch,
      hydration: metadata.hydration || {},
      focus: metadata.focus || this.config.focus,
      scroll: metadata.scroll || this.config.scroll,
      shellMode: metadata.shellMode || (sameLayout ? 'preserve' : 'replace'),
      componentOnly: metadata.componentOnly === true,
      metadata: { ...(composed.page?.metadata || composed.page?.meta || {}), ...(metadata.metadata || metadata.meta || {}) },
    }, { limits: this.config.limits, moduleTimeoutMs: this.config.lifecycle.mountTimeoutMs });
  }

  serialize(html, context = {}) {
    const request = context.request || this.protocol.request(context.req || null);
    const page = context.page instanceof SdspaPageDescriptor ? context.page : this.descriptor(html, context.page || context.metadata || {}, request);
    this.protocol.headers(context.res, page, { accepted: request.accepted });
    return {
      page,
      kind: request.accepted ? (request.wantsJson?.() === true || this.config.protocol.navigationResponse === 'json' ? 'json' : 'html') : 'document',
      body: request.accepted ? this.protocol.send(context.res, html, page, request, context) : this.protocol.initial(html, page, context),
    };
  }

  initialDocument(html, page, options = {}) { return this.protocol.initial(String(html ?? ''), SdspaPageDescriptor.from(page), options); }
}

function extractTarget(html, selector) {
  if (!String(selector || '').startsWith('#')) return null;
  const id = escapeRegExp(String(selector).slice(1));
  return String(html).match(new RegExp(`<([A-Za-z][\\w:-]*)\\b[^>]*\\bid=(?:"${id}"|'${id}')[^>]*>([\\s\\S]*?)<\\/\\1>`, 'i'))?.[2] ?? null;
}
function extractTitle(html) { return String(html).match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.replace(/<[^>]*>/g, '').trim() || null; }
function openingAttributes(html, tag) { return String(html).match(new RegExp(`<${tag}\\b([^>]*)>`, 'i'))?.[1] || ''; }
function escapeRegExp(value) { return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function array(value) { return value == null ? [] : (Array.isArray(value) ? value : [value]); }
export default SdspaResponseBuilder;
