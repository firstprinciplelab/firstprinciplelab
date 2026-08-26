'use strict';

// app/Http/Controllers/Docs/RawMongo/AdminController.js

export default class AdminController {
  render(res, page = 'index', data = {}, options = {}) {
    const normalized = String(page || 'index').trim() || 'index';
    const docPath = normalized === 'index'
      ? 'rawmongo/admin'
      : `rawmongo/admin/${normalized}`;

    return res.docs(
      `docs.rawmongo.admin.${normalized}`,
      {
        docPath,
        docsVersion: '1.x',
        docsBase: '/docs/1.x',
        docsAssetVersion: '6',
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
    return this.render(res, 'index');
  }

  corePhilosophy(req, res) {
    return this.render(res, 'core-philosophy');
  }

  exhaustiveApi(req, res) {
    return this.render(res, 'exhaustive-api');
  }

  enterpriseAdoption(req, res) {
    return this.render(res, 'enterprise-adoption');
  }

  /**
   * Example of a single page overriding inherited sidebar chrome without
   * creating another layout.
   */
  observability(req, res) {
    return this.render(res, 'observability', {
      docsOverrides: {
        chrome: {
          logo: {
            text: 'RawMongo Observability',
            badge: 'Admin',
            icon: 'tabler-activity-heartbeat',
            tone: 'info',
          },
        },
      },
    });
  }
}
