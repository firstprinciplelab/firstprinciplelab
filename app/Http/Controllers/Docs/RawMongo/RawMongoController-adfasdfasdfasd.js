'use strict';

// app/Http/Controllers/Docs/RawMongo/RawMongoController.js

import {
  RAWMONGO_SUBMODULES,
  rawMongoSubmodule,
} from '#configs/docs/menus/rawmongo/catalog.js';

import {
  createRawMongoSidebar,
} from '#configs/docs/menus/rawmongo/index.js';

const RAWMONGO_ROOT_GUIDES = Object.freeze({
  'main-features': Object.freeze({
    slug: 'main-features',
    method: 'mainFeatures',
    view: 'docs.rawmongo.main-features',
    docPath: 'rawmongo/main-features',
    title: 'Main Features',
  }),

  'quick-start': Object.freeze({
    slug: 'quick-start',
    method: 'quickStart',
    view: 'docs.rawmongo.quick-start',
    docPath: 'rawmongo/quick-start',
    title: 'Quick Start',
  }),

  architecture: Object.freeze({
    slug: 'architecture',
    method: 'architecture',
    view: 'docs.rawmongo.architecture',
    docPath: 'rawmongo/architecture',
    title: 'Architecture',
  }),

  configuration: Object.freeze({
    slug: 'configuration',
    method: 'configuration',
    view: 'docs.rawmongo.configuration',
    docPath: 'rawmongo/configuration',
    title: 'Configuration',
  }),
});

function clean(value) {
  return String(value ?? '').trim();
}

function docsVersion() {
  return clean(process.env.DOCS_VERSION || '1.x') || '1.x';
}

function docsRoot(version = docsVersion()) {
  return (
    clean(process.env.DOCS_BASE_PATH || `/docs/${version}`) ||
    `/docs/${version}`
  ).replace(/\/+$/g, '');
}

function rawMongoBase(version = docsVersion()) {
  return `${docsRoot(version)}/rawmongo`;
}

function requestPath(req, fallback) {
  const source = clean(
    req?.path ||
    req?.pathname ||
    req?.url ||
    fallback,
  );

  const pathname = source.split('?')[0] || fallback || '/';
  return pathname.replace(/\/{2,}/g, '/');
}

function wantsJson(req) {
  const accept = clean(req?.headers?.accept).toLowerCase();
  const requestedWith = clean(
    req?.headers?.['x-requested-with'],
  ).toLowerCase();

  return (
    accept.includes('application/json') ||
    requestedWith === 'xmlhttprequest'
  );
}

function completeRawMongoSidebar(version = docsVersion()) {
  const root = docsRoot(version);
  const base = rawMongoBase(version);

  return createRawMongoSidebar({
    version,
    docsRoot: root,
    basePath: base,

    // The RawMongo root documentation context is the canonical module
    // catalogue and must always show every root guide and submodule.
    showAll: true,
    respectEnvironment: false,
    hiddenModules: [],
    disabledModules: [],
  });
}

function rawMongoRootData(req, options = {}) {
  const version = docsVersion();
  const root = docsRoot(version);
  const base = rawMongoBase(version);
  const sidebar = completeRawMongoSidebar(version);

  return {
    version,
    root,
    base,
    sidebar,

    data: {
      docsVersion: version,
      docsBase: root,
      docsBasePath: root,

      docsNode: 'framework.rawmongo',
      docsContext: 'framework.rawmongo',
      docsSection: 'rawmongo',

      docsCurrentPath: requestPath(
        req,
        options.currentPath || base,
      ),

      // Use this exact root menu for overview and root guide pages.
      docsNavTree: sidebar,
      docsUseSectionNavComponent: false,
      docsSidebar: {
        nav: false,
      },
      docsOverrides: {
        sidebar: {
          nav: false,
        },
      },

      rawMongoSubmodules: RAWMONGO_SUBMODULES,
      rawMongoSidebarNodeCount: sidebar.length,
      rawMongoSubmoduleCount: RAWMONGO_SUBMODULES.length,

      ...options.data,
    },
  };
}

function renderNotFound(req, res, message, details = {}) {
  const version = docsVersion();
  const root = docsRoot(version);
  const base = rawMongoBase(version);

  if (wantsJson(req)) {
    return res.status(404).json({
      ok: false,
      code: 'DOCS_PAGE_NOT_FOUND',
      message,
      details,
    });
  }

  return res.status(404).render('errors.404', {
    title: 'Documentation Page Not Found',
    message,
    docsVersion: version,
    docsBase: root,
    docsBasePath: root,
    backUrl: base,
    backLabel: 'Back to RawMongo',
    ...details,
  });
}

export default class RawMongoController {
  index(req, res) {
    const context = rawMongoRootData(req, {
      currentPath: rawMongoBase(),
      data: {
        docPath: 'rawmongo',
      },
    });

    return res.docs(
      'docs.rawmongo.index',
      context.data,
      {
        layout: 'layouts/docs',
        toc: true,
        tocDepth: 3,
        components: true,
      },
    );
  }

  renderRootGuide(req, res, slug) {
    const page = RAWMONGO_ROOT_GUIDES[slug] || null;

    if (!page) {
      return renderNotFound(
        req,
        res,
        'RawMongo documentation page not found.',
        { slug },
      );
    }

    const context = rawMongoRootData(req, {
      currentPath: `${rawMongoBase()}/${page.slug}`,
      data: {
        docPath: page.docPath,
        rawMongoRootPage: page,
      },
    });

    return res.docs(
      page.view,
      context.data,
      {
        layout: 'layouts/docs',
        toc: true,
        tocDepth: 3,
        components: true,
      },
    );
  }

  mainFeatures(req, res) {
    return this.renderRootGuide(
      req,
      res,
      'main-features',
    );
  }

  quickStart(req, res) {
    return this.renderRootGuide(
      req,
      res,
      'quick-start',
    );
  }

  architecture(req, res) {
    return this.renderRootGuide(
      req,
      res,
      'architecture',
    );
  }

  configuration(req, res) {
    return this.renderRootGuide(
      req,
      res,
      'configuration',
    );
  }

  /**
   * Render a primitive submodule landing page.
   *
   * Examples:
   *   /docs/1.x/rawmongo/model
   *     -> resources/views/docs/rawmongo/model/index.md
   *
   *   /docs/1.x/rawmongo/gridfs
   *     -> resources/views/docs/rawmongo/gridfs/index.md
   *
   * Root guides such as main-features are not submodules and are handled by
   * explicit controller actions/routes above.
   */
  submodule(req, res) {
    const slug = clean(req?.params?.module).toLowerCase();
    const submodule = rawMongoSubmodule(slug);

    if (!submodule) {
      return renderNotFound(
        req,
        res,
        'RawMongo documentation module not found.',
        { module: slug },
      );
    }

    const version = docsVersion();
    const root = docsRoot(version);
    const base = rawMongoBase(version);

    return res.docs(
      `docs.rawmongo.${submodule.slug}.index`,
      {
        docsVersion: version,
        docsBase: root,
        docsBasePath: root,

        docsNode: `framework.rawmongo.${submodule.slug}`,
        docsContext: `framework.rawmongo.${submodule.slug}`,
        docsSection: `rawmongo-${submodule.slug}`,

        docPath: `rawmongo/${submodule.slug}`,
        docsCurrentPath: requestPath(
          req,
          `${base}/${submodule.slug}`,
        ),

        rawMongoSubmodule: submodule,
      },
      {
        layout: 'layouts/docs',
        toc: true,
        tocDepth: 3,
        components: true,
      },
    );
  }
}

export {
  RAWMONGO_ROOT_GUIDES,
};
