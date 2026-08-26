'use strict';

import {
  DOCS_SHELL,
  docsRenderOptions,
} from '#app/Support/Sdspa/DocsShell.js';

function clean(value) {
  return String(value ?? '').trim();
}

function safeResolve(app, key) {
  try {
    return app?.resolve?.(key)
      ?? app?.container?.resolve?.(key)
      ?? null;
  } catch {
    return null;
  }
}

function requestPath(req, fallback = '/') {
  try {
    return new URL(
      String(req?.url || fallback),
      'http://rawnode.local',
    ).pathname;
  } catch {
    return fallback;
  }
}

function requestFormat(req) {
  const value =
    req?.query?.format
    ?? req?.input?.('format', '')
    ?? '';

  return clean(value).toLowerCase();
}

function canonicalUrl(pathname) {
  const base = clean(process.env.APP_URL).replace(/\/+$/, '');
  return base ? `${base}${pathname}` : pathname;
}

/**
 * Declare the persistent Vuexy documentation menu as a transactional region.
 *
 * SdspaManager materializes selector-only ID regions from the same trusted
 * rendered document, so direct document rendering and SDSPA navigation keep
 * one authoritative sidebar source.
 */
export function docsSidebarRegion(overrides = {}) {
  return {
    name: 'docs-sidebar',
    selector: '#layout-menu',
    mode: 'replace',
    morph: true,
    required: true,
    owner: 'sdspa:region',
    ...overrides,
  };
}

function immutable(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) {
    return value;
  }

  for (const child of Object.values(value)) immutable(child);
  return Object.freeze(value);
}

/**
 * Reusable renderer for a catalogue-backed documentation context.
 *
 * Collection, Mongo, GridFS, Admin, and future substantial RawMongo modules can
 * reuse this exact class with their own catalogue and menu factory.
 */
export class CatalogDocsContext {
  constructor(options = {}) {
    this.id = clean(options.id);
    this.context = clean(options.context);
    this.module = clean(options.module);
    this.submodule = clean(options.submodule);
    this.version = clean(options.version || '1.x') || '1.x';
    this.docsBasePath = clean(
      options.docsBasePath || `/docs/${this.version}`,
    ).replace(/\/+$/, '');
    this.basePath = clean(options.basePath).replace(/\/+$/, '');
    this.searchUrl = clean(options.searchUrl || '/docs/search');
    this.lookup = options.lookup;
    this.sequence = options.sequence;
    this.menu = options.menu;
    this.notFoundView = clean(options.notFoundView || 'errors.404');
    this.defaultTocDepth = Number.isInteger(options.tocDepth)
      ? options.tocDepth
      : 4;

    if (!this.id) throw new TypeError('CatalogDocsContext requires id.');
    if (!this.context) throw new TypeError('CatalogDocsContext requires context.');
    if (!this.module) throw new TypeError('CatalogDocsContext requires module.');
    if (!this.submodule) throw new TypeError('CatalogDocsContext requires submodule.');
    if (!this.basePath) throw new TypeError('CatalogDocsContext requires basePath.');
    if (typeof this.lookup !== 'function') {
      throw new TypeError('CatalogDocsContext requires lookup().');
    }
    if (typeof this.sequence !== 'function') {
      throw new TypeError('CatalogDocsContext requires sequence().');
    }
    if (typeof this.menu !== 'function') {
      throw new TypeError('CatalogDocsContext requires menu().');
    }

    Object.freeze(this);
  }

  page(slugOrAlias) {
    return this.lookup(slugOrAlias);
  }

  async render(req, res, slugOrAlias, overrides = {}) {
    const page = this.page(slugOrAlias);

    if (!page) {
      return await this.notFound(req, res, slugOrAlias);
    }

    const currentPath = requestPath(
      req,
      page.path ? `${this.basePath}/${page.path}` : this.basePath,
    );

    const sequence = this.sequence(page, {
      version: this.version,
      docsRoot: this.docsBasePath,
      basePath: this.basePath,
    });

    const docsNavTree = this.menu({
      version: this.version,
      docsRoot: this.docsBasePath,
      basePath: this.basePath,
      showAll: true,
      respectEnvironment: false,
      currentPath,
    });

    const data = {
      appName: process.env.APP_NAME || 'RawNode',
      title: page.title,
      description: page.description,

      docsVersion: this.version,
      docsBase: this.docsBasePath,
      docsBasePath: this.docsBasePath,
      docsSearchUrl: this.searchUrl,

      // Use the hierarchical registry full key so RawNode View selects the
      // nested child entry and can build RawMongo → Model → Current Page.
      docsContext: this.context,
      docsSection: this.context,

      docsCurrentPath: currentPath,
      docsCurrentDocKey: page.docPath,
      docPath: page.docPath,
      currentUrl: currentPath,
      canonicalUrl: canonicalUrl(currentPath),

      docsLayoutVersion: DOCS_SHELL.version,
      docsBuildId: DOCS_SHELL.buildId,
      docsShellBuild: DOCS_SHELL.buildId,

      docsNavTree,

      previousTitle: sequence.previous?.label || null,
      previousUrl: sequence.previous?.url || null,
      nextTitle: sequence.next?.label || null,
      nextUrl: sequence.next?.url || null,

      docsCatalog: immutable({
        contextId: this.id,
        context: this.context,
        module: this.module,
        submodule: this.submodule,
        index: sequence.index,
        total: sequence.total,
        current: page,
        previous: sequence.previous,
        next: sequence.next,
      }),

      ...(typeof overrides.data === 'function'
        ? await overrides.data({ req, res, page, sequence, currentPath })
        : (overrides.data || {})),
    };

    if (requestFormat(req) === 'md') {
      return await res.markdown(page.view, data, {
        components: true,
      });
    }

    const extraOptions = typeof overrides.options === 'function'
      ? await overrides.options({ req, res, page, sequence, currentPath })
      : (overrides.options || {});

    return await res.docs(
      page.view,
      data,
      docsRenderOptions({
        title: page.title,
        description: page.description,
        tocDepth: page.tocDepth || this.defaultTocDepth,
        regions: [docsSidebarRegion()],

        metadata: {
          page: page.id,
          docsContext: this.context,
          docsContextId: this.id,
          module: this.module,
          submodule: this.submodule,
          catalogIndex: sequence.index,
          catalogTotal: sequence.total,
        },

        ...extraOptions,
      }),
    );
  }

  async notFound(req, res, slugOrAlias) {
    const currentPath = requestPath(
      req,
      `${this.basePath}/${clean(slugOrAlias)}`,
    );

    return await res
      .status(404)
      .docs(
        this.notFoundView,
        {
          title: 'Documentation Page Not Found',
          description: 'The requested documentation page does not exist.',
          docsVersion: this.version,
          docsBase: this.docsBasePath,
          docsBasePath: this.docsBasePath,
          docsContext: this.context,
          docsSection: this.context,
          docsCurrentPath: currentPath,
          docsCurrentDocKey: 'errors/not-found',
          docPath: 'errors/not-found',
          currentUrl: currentPath,
          docsLayoutVersion: DOCS_SHELL.version,
          docsBuildId: DOCS_SHELL.buildId,
          docsShellBuild: DOCS_SHELL.buildId,
          backUrl: this.basePath,
          backLabel: `Back to ${this.submodule}`,
        },
        docsRenderOptions({
          status: 404,
          title: 'Documentation Page Not Found',
          regions: [docsSidebarRegion()],
          metadata: {
            docsContext: this.context,
            docsContextId: this.id,
            missingSlug: clean(slugOrAlias),
          },
        }),
      );
  }
}

export default CatalogDocsContext;
