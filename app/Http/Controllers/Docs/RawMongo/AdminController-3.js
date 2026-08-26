'use strict';

import {
  RAWMONGO_ADMIN_PAGES,
  rawMongoAdminPage,
} from '../../../../../config/docs/menus/rawmongo/admin/catalog.js';

import {
  createRawMongoAdminSidebar,
} from '../../../../../config/docs/menus/rawmongo/admin/index.js';

function clean(value) {
  return String(value ?? '').trim();
}

function requestParam(req, name) {
  return clean(
    req?.params?.[name] ??
      req?.param?.(name) ??
      req?.input?.(name) ??
      '',
  );
}

function notFound(page) {
  const error = new Error(
    `RawMongo Admin documentation page '${page}' was not found.`,
  );
  error.statusCode = 404;
  error.status = 404;
  error.code = 'DOCS_RAWMONGO_ADMIN_PAGE_NOT_FOUND';
  return error;
}

function pageView(page) {
  return page?.path
    ? `docs.rawmongo.admin.${page.path}`
    : 'docs.rawmongo.admin.index';
}

function pageUrl(basePath, page) {
  return page?.path
    ? `${basePath}/${page.path}`
    : basePath;
}

function navigationSequence() {
  // Landing is a compatibility alias that redirects to the overview. Keep it
  // in the sidebar because the user requested every catalogued link, but do
  // not insert it between Overview and Main Features in previous/next paging.
  return RAWMONGO_ADMIN_PAGES.filter((page) => page.slug !== 'landing');
}

export default class AdminController {
  constructor(app = null) {
    this.app = app;
  }

  render(req, res, pageValue = 'overview', data = {}, options = {}) {
    const page = rawMongoAdminPage(pageValue);
    if (!page) throw notFound(pageValue);

    const version = clean(
      data.docsVersion || process.env.DOCS_VERSION || '1.x',
    ) || '1.x';

    const docsBase = clean(
      data.docsBase || process.env.DOCS_BASE_PATH || `/docs/${version}`,
    ) || `/docs/${version}`;

    const root = docsBase.replace(/\/+$/, '');
    const rawMongoBase = `${root}/rawmongo`;
    const adminBase = `${rawMongoBase}/admin`;

    const sidebar = createRawMongoAdminSidebar({
      version,
      docsRoot: root,
      rawMongoBase,
      basePath: adminBase,

      // Canonical Admin documentation pages must always show the complete
      // catalog. Publication flags remain available for other contexts.
      showAll: true,
      respectEnvironment: false,
      showLanding: true,
      hiddenPages: [],
      disabledPages: [],
    });

    const sequence = navigationSequence();
    const pageIndex = sequence.findIndex(
      (entry) => entry.slug === page.slug,
    );

    const previous = pageIndex > 0 ? sequence[pageIndex - 1] : null;
    const next = pageIndex >= 0 && pageIndex < sequence.length - 1
      ? sequence[pageIndex + 1]
      : null;

    const docPath = page.path
      ? `rawmongo/admin/${page.path}`
      : 'rawmongo/admin';

    const currentPath = pageUrl(adminBase, page);

    return res.docs(
      pageView(page),
      {
        ...data,

        section: 'rawmongo-admin',
        docsSection: 'rawmongo-admin',
        docsNode: 'framework.rawmongo.admin',
        docsContext: 'framework.rawmongo.admin',

        docPath,
        docsCurrentPath: currentPath,
        docsVersion: version,
        docsBase: root,
        docsBasePath: root,
        // Force the complete Admin catalogue into the sidebar. This avoids a
        // stale section component or inherited RawMongo menu replacing it.
        docsNavTree: sidebar,
        docsUseSectionNavComponent: false,

        docsSidebar: {
          ...(data.docsSidebar || {}),
          nav: false,
        },

        docsOverrides: {
          ...(data.docsOverrides || {}),
          sidebar: {
            ...(data.docsOverrides?.sidebar || {}),
            nav: false,
          },
        },

        rawMongoAdminPage: page,
        rawMongoAdminPages: RAWMONGO_ADMIN_PAGES,

        previousTitle: previous?.label || null,
        previousUrl: previous ? pageUrl(adminBase, previous) : null,
        nextTitle: next?.label || null,
        nextUrl: next ? pageUrl(adminBase, next) : null,
      },
      {
        layout: 'layouts/docs',
        toc: true,
        tocDepth: 4,
        morph: false,
        pageModules: ['docs'],
        sdspaRegions: ['#layout-menu'],
        components: true,
        ...options,
      },
    );
  }

  index(req, res) {
    return this.render(req, res, 'overview');
  }

  mainFeatures(req, res) {
    return this.render(req, res, 'main-features');
  }

  corePhilosophy(req, res) {
    return this.render(req, res, 'core-philosophy');
  }

  mentalModel(req, res) {
    return this.render(req, res, 'mental-model');
  }

  exhaustiveApi(req, res) {
    return this.render(req, res, 'exhaustive-api');
  }

  configuration(req, res) {
    return this.render(req, res, 'configuration');
  }

  command(req, res) {
    return this.render(req, res, 'command');
  }

  recipes(req, res) {
    return this.render(req, res, 'recipes');
  }

  reference(req, res) {
    return this.render(req, res, 'reference');
  }

  integration(req, res) {
    return this.render(req, res, 'integration');
  }

  serviceProvider(req, res) {
    return this.render(req, res, 'service-provider');
  }

  security(req, res) {
    return this.render(req, res, 'security');
  }

  performance(req, res) {
    return this.render(req, res, 'performance');
  }

  observability(req, res) {
    return this.render(req, res, 'observability');
  }

  productionRunbooks(req, res) {
    return this.render(req, res, 'production-runbooks');
  }

  enterpriseAdoption(req, res) {
    return this.render(req, res, 'enterprise-adoption');
  }

  migrationPlaybooks(req, res) {
    return this.render(req, res, 'migration-playbooks');
  }

  contractTests(req, res) {
    return this.render(req, res, 'contract-tests');
  }

  typeSurface(req, res) {
    return this.render(req, res, 'type-surface');
  }

  source(req, res) {
    return this.render(req, res, 'source');
  }

  finalAudit(req, res) {
    return this.render(req, res, 'final-audit');
  }

  faq(req, res) {
    return this.render(req, res, 'faq');
  }

  show(req, res) {
    return this.render(req, res, requestParam(req, 'page'));
  }

  /**
   * Compatibility landing URL. The complete sidebar still displays this link,
   * but the URL resolves to the canonical Admin overview.
   */
  landing(req, res) {
    const version = clean(process.env.DOCS_VERSION || '1.x') || '1.x';
    const docsBase = clean(
      process.env.DOCS_BASE_PATH || `/docs/${version}`,
    ) || `/docs/${version}`;

    return res.redirect(
      `${docsBase.replace(/\/+$/, '')}/rawmongo/admin`,
    );
  }
}
