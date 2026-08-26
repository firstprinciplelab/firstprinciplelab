'use strict';

import {
  RAWMONGO_ADMIN_PAGES,
  rawMongoAdminPage,
} from '../../../../../config/docs/menus/rawmongo/admin/catalog.js';

function clean(value) {
  return String(value ?? '').trim();
}

function requestParam(req, name) {
  return clean(
    req?.params?.[name]
      ?? req?.param?.(name)
      ?? req?.input?.(name)
      ?? '',
  );
}

function notFound(page) {
  const error = new Error(`RawMongo Admin documentation page '${page}' was not found.`);
  error.statusCode = 404;
  error.status = 404;
  error.code = 'DOCS_RAWMONGO_ADMIN_PAGE_NOT_FOUND';
  return error;
}

export default class AdminController {
  constructor(app = null) {
    this.app = app;
  }

  render(req, res, pageValue = 'overview', data = {}, options = {}) {
    const page = rawMongoAdminPage(pageValue);
    if (!page) throw notFound(pageValue);

    const version = clean(
      data.docsVersion
        || process.env.DOCS_VERSION
        || '1.x',
    ) || '1.x';

    const docsBase = clean(
      data.docsBase
        || process.env.DOCS_BASE_PATH
        || `/docs/${version}`,
    ) || `/docs/${version}`;

    const adminBase = `${docsBase.replace(/\/+$/, '')}/rawmongo/admin`;
    const index = RAWMONGO_ADMIN_PAGES.findIndex((entry) => entry.slug === page.slug);
    const previous = index > 0 ? RAWMONGO_ADMIN_PAGES[index - 1] : null;
    const next = index >= 0 && index < RAWMONGO_ADMIN_PAGES.length - 1
      ? RAWMONGO_ADMIN_PAGES[index + 1]
      : null;

    const docPath = page.path
      ? `rawmongo/admin/${page.path}`
      : 'rawmongo/admin';

    const currentPath = page.path
      ? `${adminBase}/${page.path}`
      : adminBase;

    const pageUrl = (entry) => (
      entry?.path
        ? `${adminBase}/${entry.path}`
        : adminBase
    );

    return res.docs(
      `docs.rawmongo.admin.${page.view}`,
      {
        section: 'rawmongo-admin',
        docsSection: 'rawmongo-admin',
        docsNode: 'framework.rawmongo.admin',
        docPath,
        docsCurrentPath: currentPath,
        docsVersion: version,
        docsBase,
        docsAssetVersion:
          process.env.DOCS_ASSET_VERSION
          || '6',

        rawMongoAdminPage: page,
        rawMongoAdminPages: RAWMONGO_ADMIN_PAGES,

        previousTitle: previous?.label || null,
        previousUrl: previous ? pageUrl(previous) : null,
        nextTitle: next?.label || null,
        nextUrl: next ? pageUrl(next) : null,

        ...data,
      },
      {
        layout: 'layouts/docs',
        toc: true,
        tocDepth: 4,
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

  recipes(req, res) {
    return this.render(req, res, 'recipes');
  }

  faq(req, res) {
    return this.render(req, res, 'faq');
  }

  reference(req, res) {
    return this.render(req, res, 'reference');
  }

  /**
   * Optional generic action for carefully ordered routes such as
   * /docs/1.x/rawmongo/admin/:page. Explicit routes remain preferred.
   */
  show(req, res) {
    return this.render(req, res, requestParam(req, 'page'));
  }

  /**
   * Legacy alias from the original planning document. The canonical Admin
   * landing is the overview route, so this URL redirects instead of creating
   * duplicate documentation content.
   */
  landing(req, res) {
    const version = clean(process.env.DOCS_VERSION || '1.x') || '1.x';
    const docsBase = clean(process.env.DOCS_BASE_PATH || `/docs/${version}`) || `/docs/${version}`;
    return res.redirect(`${docsBase.replace(/\/+$/, '')}/rawmongo/admin`);
  }
}
