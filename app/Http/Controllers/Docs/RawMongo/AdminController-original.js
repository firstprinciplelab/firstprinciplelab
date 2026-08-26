'use strict';

// app/Http/Controllers/Docs/RawMongo/AdminController.js

const DOCS_SECTION = 'rawmongo-admin';
const VIEW_PREFIX = 'docs.rawmongo.admin';
const DOC_PREFIX = 'rawmongo/admin';

export default class AdminController {
  constructor(app = null) {
    this.app = app;
  }

  render(res, page, data = {}, options = {}) {
    const normalizedPage = String(page || 'index').trim() || 'index';
    const docPath = normalizedPage === 'index'
      ? DOC_PREFIX
      : `${DOC_PREFIX}/${normalizedPage}`;

    return res.docs(
      `${VIEW_PREFIX}.${normalizedPage}`,
      {
        section: DOCS_SECTION,
        docsSection: DOCS_SECTION,
        docPath,
        docsVersion: '1.x',
        docsBase: '/docs/1.x',
        ...data,
      },
      {
        // Force the new shared Vuexy documentation shell. Remove this line
        // later if config/docs assigns a specialized module layout.
        layout: 'layouts/docs',
        toc: true,
        tocDepth: 3,
        components: true,
        ...options,
      },
    );
  }

  index(req, res) { return this.render(res, 'index'); }
  corePhilosophy(req, res) { return this.render(res, 'core-philosophy'); }
  mentalModel(req, res) { return this.render(res, 'mental-model'); }
  exhaustiveApi(req, res) { return this.render(res, 'exhaustive-api'); }
  configuration(req, res) { return this.render(res, 'configuration'); }
  security(req, res) { return this.render(res, 'security'); }
  recipes(req, res) { return this.render(res, 'recipes'); }
  performance(req, res) { return this.render(res, 'performance'); }
  faq(req, res) { return this.render(res, 'faq'); }
  reference(req, res) { return this.render(res, 'reference'); }
  integration(req, res) { return this.render(res, 'integration'); }
  source(req, res) { return this.render(res, 'source'); }
  enterpriseAdoption(req, res) { return this.render(res, 'enterprise-adoption'); }
  finalAudit(req, res) { return this.render(res, 'final-audit'); }
  command(req, res) { return this.render(res, 'command'); }
  contractTests(req, res) { return this.render(res, 'contract-tests'); }
  productionRunbooks(req, res) { return this.render(res, 'production-runbooks'); }
  observability(req, res) { return this.render(res, 'observability'); }
  typeSurface(req, res) { return this.render(res, 'type-surface'); }
  migrationPlaybooks(req, res) { return this.render(res, 'migration-playbooks'); }
  serviceProvider(req, res) { return this.render(res, 'service-provider'); }
  mainFeatures(req, res) { return this.render(res, 'main-features'); }
}