'use strict';

import { safeResolve } from '../support.js';
import { SdspaRenderError } from '../errors/index.js';
import {
  normalizeSdspaViewFormat,
  resolveSdspaViewFormat,
  resolveSdspaViewFormatOptions,
} from '../core/SdspaViewFormat.js';

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function array(value) {
  if (value == null) return [];
  return Array.isArray(value) ? value.filter(Boolean) : [value];
}

function cloneObject(value) {
  if (!isPlainObject(value)) return Object.create(null);
  const output = Object.create(null);
  for (const [key, child] of Object.entries(value)) {
    if (!BLOCKED_KEYS.has(key)) output[key] = child;
  }
  return output;
}

function mergeClassNames(...values) {
  const output = [];
  for (const value of values) {
    if (!value) continue;
    const entries = Array.isArray(value)
      ? value.flatMap((entry) => String(entry ?? '').split(/\s+/))
      : String(value).split(/\s+/);
    for (const entry of entries) {
      if (entry && !output.includes(entry)) output.push(entry);
    }
  }
  return output.join(' ');
}

function frontMatterValue(meta, ...keys) {
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(meta || {}, key)) return meta[key];
  }
  return undefined;
}

function formatCapability(view, format) {
  if (format === 'rnv') return typeof view?.render === 'function';
  if (format === 'markdown') return typeof view?.compileMarkdown === 'function'
    || typeof view?.renderMarkdown === 'function';
  if (format === 'docs') return typeof view?.compileMarkdown === 'function'
    || typeof view?.renderDocs === 'function';
  return false;
}

function missingCapability(format, name) {
  const method = format === 'rnv'
    ? 'render()'
    : format === 'docs'
      ? 'compileMarkdown() or renderDocs()'
      : 'compileMarkdown() or renderMarkdown()';

  return new SdspaRenderError(
    `RawNode View does not expose ${method} for SDSPA ${format} view '${String(name)}'.`,
    {
      code: 'SDSPA_VIEW_FORMAT_CAPABILITY_MISSING',
      details: {
        view: String(name),
        format,
        required: method,
      },
    },
  );
}

/**
 * Thin adapter over RawNode View.
 *
 * It keeps View as the authority for RNV and Markdown compilation while adding
 * one canonical, format-aware rendering contract for SDSPA routes.
 */
export class SdspaViewAdapter {
  constructor(options = {}) {
    this.app = options.app || null;
    this.view = options.view || null;
    this.options = Object.freeze({
      ...(isPlainObject(options.viewOptions) ? options.viewOptions : {}),
    });
  }

  resolve(app = this.app) {
    return this.view
      || safeResolve(app, 'view')
      || safeResolve(app, 'rawview')
      || safeResolve(app, 'view.engine')
      || null;
  }

  capabilities(app = this.app) {
    const view = this.resolve(app);
    return Object.freeze({
      rnv: formatCapability(view, 'rnv'),
      markdown: formatCapability(view, 'markdown'),
      docs: formatCapability(view, 'docs'),
    });
  }

  available(app = this.app, format = 'rnv') {
    const view = this.resolve(app);
    const normalized = normalizeSdspaViewFormat(format, {
      allowAuto: false,
      fallback: 'rnv',
      field: 'format',
    });
    return Boolean(view && formatCapability(view, normalized));
  }

  /**
   * Backward-compatible string renderer.
   */
  async render(name, data = {}, options = {}) {
    const result = await this.renderResult(name, data, options);
    return String(result.html ?? '');
  }

  /**
   * Render an RNV, Markdown or Docs source and return structured page data.
   */
  async renderResult(name, data = {}, options = {}) {
    const app = options.app || this.app;
    const view = this.resolve(app);
    const contract = options.formatContract
      || resolveSdspaViewFormat(options, name, {
        ...this.options,
        format: this.options.defaultFormat || 'rnv',
      });
    const format = contract.format;
    const viewName = contract.view || String(name);
    const formatOptions = resolveSdspaViewFormatOptions(
      options,
      format,
      this.options,
    );

    if (!view) {
      throw new SdspaRenderError(
        `RawNode View is required to render SDSPA ${format} view '${String(viewName)}'.`,
        {
          code: 'SDSPA_VIEW_SERVICE_MISSING',
          details: { view: String(viewName), format },
        },
      );
    }

    if (!formatCapability(view, format)) {
      throw missingCapability(format, viewName);
    }

    if (format === 'rnv') {
      const html = await view.render(
        String(viewName),
        data || {},
        Object.keys(formatOptions).length ? formatOptions : null,
      );

      return {
        html: String(html ?? ''),
        view: String(viewName),
        format,
        formatSource: contract.source,
        integration: 'view',
        metadata: {
          viewFormat: format,
          viewFormatSource: contract.source,
        },
      };
    }

    return await this._renderMarkdownLike({
      view,
      viewName: String(viewName),
      data: data || {},
      format,
      contract,
      options,
      formatOptions,
    });
  }

  async _renderMarkdownLike(context) {
    const {
      view,
      viewName,
      data,
      format,
      contract,
      options,
      formatOptions,
    } = context;

    const compileOptions = {
      components: true,
      ...formatOptions,
    };

    let compiled;

    if (typeof view.compileMarkdown === 'function') {
      compiled = await view.compileMarkdown(viewName, data, compileOptions);
    } else if (format === 'docs' && typeof view.renderDocs === 'function') {
      const html = await view.renderDocs(viewName, data, {
        ...compileOptions,
        layout: false,
      });
      compiled = {
        html: String(html ?? ''),
        markdown: null,
        meta: Object.create(null),
        toc: [],
        title: null,
      };
    } else {
      const html = await view.renderMarkdown(viewName, data, compileOptions);
      compiled = {
        html: String(html ?? ''),
        markdown: null,
        meta: Object.create(null),
        toc: [],
        title: null,
      };
    }

    const meta = cloneObject(compiled?.meta);
    const title = compiled?.title
      || (typeof meta.title === 'string' ? meta.title : null);
    const description = frontMatterValue(meta, 'description', 'summary') ?? null;
    const docsData = format === 'docs'
      ? await this._resolveDocsData(view, viewName, data, compiled, compileOptions)
      : null;
    const layoutData = this._layoutData({
      data,
      compiled,
      meta,
      title,
      description,
      docsData,
    });

    const exposeFrontMatter = options.exposeFrontMatter === true
      || formatOptions.exposeFrontMatter === true;

    const metadata = {
      viewFormat: format,
      viewFormatSource: contract.source,
      markdown: {
        source: viewName,
        title,
        tocCount: Array.isArray(compiled?.toc) ? compiled.toc.length : 0,
        frontMatterKeys: Object.freeze(Object.keys(meta).sort()),
        ...(exposeFrontMatter ? { frontMatter: meta } : {}),
      },
    };

    const resolvedLayout = options.layout !== undefined
      ? options.layout
      : frontMatterValue(meta, 'layout')
        ?? docsData?.layout
        ?? (format === 'docs'
          ? this.options.docs?.defaultLayout || 'layouts/docs'
          : undefined);
    const resolvedLayoutTarget = options.layoutTarget !== undefined
      ? options.layoutTarget
      : (format === 'docs'
        ? this.options.docs?.defaultLayoutTarget || '#rn-docs-layout'
        : undefined);

    return {
      html: String(compiled?.html ?? ''),
      title,
      layout: resolvedLayout,
      layoutTarget: resolvedLayoutTarget,
      status: Number.isFinite(Number(meta.status))
        ? Number(meta.status)
        : undefined,
      head: isPlainObject(meta.head) || typeof meta.head === 'string'
        ? meta.head
        : {},
      assets: array(frontMatterValue(meta, 'assets', 'sdspaAssets')),
      modules: array(frontMatterValue(meta, 'modules', 'pageModules', 'sdspaModules')),
      regions: frontMatterValue(meta, 'regions', 'sdspaRegions') || [],
      state: isPlainObject(meta.state) ? meta.state : {},
      cache: isPlainObject(meta.cache) ? meta.cache : null,
      prefetch: isPlainObject(meta.prefetch) ? meta.prefetch : null,
      hydration: isPlainObject(meta.hydration) ? meta.hydration : null,
      history: isPlainObject(meta.history) ? meta.history : null,
      transition: isPlainObject(meta.transition) ? meta.transition : null,
      focus: isPlainObject(meta.focus) ? meta.focus : null,
      scroll: isPlainObject(meta.scroll) ? meta.scroll : null,
      morph: typeof meta.morph === 'boolean' ? meta.morph : undefined,
      preserveScroll: typeof meta.preserveScroll === 'boolean'
        ? meta.preserveScroll
        : undefined,
      titleStrategy: typeof meta.titleStrategy === 'string'
        ? meta.titleStrategy
        : undefined,
      canonicalUrl: typeof meta.canonical === 'string'
        ? meta.canonical
        : undefined,
      view: viewName,
      format,
      formatSource: contract.source,
      integration: format,
      metadata,
      layoutData,
    };
  }

  async _resolveDocsData(view, viewName, data, compiled, options) {
    if (typeof view?.docsResolver !== 'function') return null;

    const resolved = await view.docsResolver({
      viewName,
      data,
      compiled,
      options,
      view,
    });

    return isPlainObject(resolved) ? resolved : null;
  }

  _layoutData({ data, compiled, meta, title, description, docsData }) {
    const resolved = cloneObject(docsData);
    const resolvedMeta = cloneObject(resolved.meta);
    delete resolved.layout;
    delete resolved.meta;

    const mergedMeta = {
      ...resolvedMeta,
      ...meta,
    };

    if (resolvedMeta.bodyClass || meta.bodyClass) {
      mergedMeta.bodyClass = mergeClassNames(
        resolvedMeta.bodyClass,
        meta.bodyClass,
      );
    }

    return {
      ...(isPlainObject(data) ? data : {}),
      ...resolved,
      meta: mergedMeta,
      doc: compiled,
      content: String(compiled?.html ?? ''),
      markdown: compiled?.markdown ?? null,
      toc: Array.isArray(compiled?.toc) ? compiled.toc : [],
      title: title || data?.title || 'Documentation',
      description: data?.description ?? description,
    };
  }

  snapshot() {
    return Object.freeze({
      available: this.capabilities(),
      options: Object.freeze({
        defaultFormat: this.options.defaultFormat || 'rnv',
        inferFromExtension: this.options.inferFromExtension !== false,
        acceptAliases: this.options.acceptAliases !== false,
        allowedFormats: Object.freeze([
          ...(this.options.allowedFormats || ['rnv', 'markdown', 'docs']),
        ]),
      }),
    });
  }
}

export default SdspaViewAdapter;
