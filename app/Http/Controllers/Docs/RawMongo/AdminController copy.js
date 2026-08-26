'use strict';

// app/Http/Controllers/Docs/RawMongo/AdminController.js

/**
 * HTTP Controller scaffold.
 *
 * Router example:
 *   import AdminController from "#controllers/Docs/RawMongo/AdminController.js"
 *   router.get('/your-path', [AdminController, 'index']);
 */
export default class AdminController {
  constructor(app) {
    this.app = app;
  }

  async index(req, res, next) {
    return res.docs('docs.rawmongo.admin.index',{
        section: 'rawmongo-admin',
        docsSection: 'rawmongo-admin',
        docPath: 'rawmongo/admin',
    })
  }
  async corePhilosophy(req, res, next) {
    return res.docs('docs.rawmongo.admin.core-philosophy',{
        section: 'rawmongo-admin',
        docsSection: 'rawmongo-admin',
        docPath: 'rawmongo/admin/core-philosophy',
    })
  }
  async mentalModel(req, res, next) {
    return res.docs('docs.rawmongo.admin.mental-model',{
        section: 'rawmongo-admin',
        docsSection: 'rawmongo-admin',
        docPath: 'rawmongo/admin/mental-model',
    })
  }
  async exhaustiveApi(req, res, next) { // TODO: add a  docs.rawmongo.admin.exhaustive-api
    return res.docs('docs.rawmongo.admin.exhaustive-api',{
        section: 'rawmongo-admin',
        docsSection: 'rawmongo-admin',
        docPath: 'rawmongo/admin/exhaustive-api',
    })
  }

  async configuration(req, res, next) {
    return res.docs('docs.rawmongo.admin.configuration',{
        section: 'rawmongo-admin',
        docsSection: 'rawmongo-admin',
        docPath: 'rawmongo/admin/configuration',
    })
  }

  async security(req, res, next) {
    return res.docs('docs.rawmongo.admin.security',{
        section: 'rawmongo-admin',
        docsSection: 'rawmongo-admin',
        docPath: 'rawmongo/admin/security',
    })
  }
  async recipes(req, res, next) {
    return res.docs('docs.rawmongo.admin.recipes',{
        section: 'rawmongo-admin',
        docsSection: 'rawmongo-admin',
        docPath: 'rawmongo/admin/recipes',
    })
  }
  async performance(req, res, next) {
    return res.docs('docs.rawmongo.admin.performance',{
        section: 'rawmongo-admin',
        docsSection: 'rawmongo-admin',
        docPath: 'rawmongo/admin/performance',
    })
  }
  async faq(req, res, next) {
    return res.docs('docs.rawmongo.admin.faq',{
        section: 'rawmongo-admin',
        docsSection: 'rawmongo-admin',
        docPath: 'rawmongo/admin/faq',
    })
  }
  async reference(req, res, next) {
    return res.docs('docs.rawmongo.admin.reference',{
        section: 'rawmongo-admin',
        docsSection: 'rawmongo-admin',
        docPath: 'rawmongo/admin/reference',
    })
  }
  async integration(req, res, next) {
    return res.docs('docs.rawmongo.admin.integration',{
        section: 'rawmongo-admin',
        docsSection: 'rawmongo-admin',
        docPath: 'rawmongo/admin/integration',
    })
  }

  async source(req, res, next) {
    return res.docs('docs.rawmongo.admin.source',{
        section: 'rawmongo-admin',
        docsSection: 'rawmongo-admin',
        docPath: 'rawmongo/admin/source',
    })
  }
  async enterpriseAdoption(req, res, next) {
    return res.docs('docs.rawmongo.admin.enterprise-adoption',{
        section: 'rawmongo-admin',
        docsSection: 'rawmongo-admin',
        docPath: 'rawmongo/admin/enterprise-adoption',
    })
  }

  async finalAudit(req, res, next) {
    return res.docs('docs.rawmongo.admin.final-audit',{
        section: 'rawmongo-admin',
        docsSection: 'rawmongo-admin',
        docPath: 'rawmongo/admin/final-audit',
    })
  }

  async command(req, res, next) {
    return res.docs('docs.rawmongo.admin.command',{
        section: 'rawmongo-admin',
        docsSection: 'rawmongo-admin',
        docPath: 'rawmongo/admin/command',
    })
  }

  async contractTests(req, res, next) {
    return res.docs('docs.rawmongo.admin.contract-tests',{
        section: 'rawmongo-admin',
        docsSection: 'rawmongo-admin',
        docPath: 'rawmongo/admin/contract-tests',
    })
  }

  async contractTests(req, res, next) { // TODO: add a  docs.rawmongo.admin.contract-tests
    return res.docs('docs.rawmongo.admin.contract-tests',{
        section: 'rawmongo-admin',
        docsSection: 'rawmongo-admin',
        docPath: 'rawmongo/admin/contract-tests',
    })
  }

  async productionRunbooks(req, res, next) {
    return res.docs('docs.rawmongo.admin.production-runbooks',{
        section: 'rawmongo-admin',
        docsSection: 'rawmongo-admin',
        docPath: 'rawmongo/admin/production-runbooks',
    })
  }

  async observability(req, res, next) {
    return res.docs('docs.rawmongo.admin.observability',{
        section: 'rawmongo-admin',
        docsSection: 'rawmongo-admin',
        docPath: 'rawmongo/admin/observability',
    })
  }

  async typeSurface(req, res, next) {
    return res.docs('docs.rawmongo.admin.type-surface',{
        section: 'rawmongo-admin',
        docsSection: 'rawmongo-admin',
        docPath: 'rawmongo/admin/type-surface',
    })
  }

  async migrationPlaybooks(req, res, next) {
    return res.docs('docs.rawmongo.admin.migration-playbooks',{
        section: 'rawmongo-admin',
        docsSection: 'rawmongo-admin',
        docPath: 'rawmongo/admin/migration-playbooks',
    })
  }

  async serviceProvider(req, res, next) {
    return res.docs('docs.rawmongo.admin.service-provider',{
        section: 'rawmongo-admin',
        docsSection: 'rawmongo-admin',
        docPath: 'rawmongo/admin/service-provider',
    })
  }

  async mainFeatures(req, res, next) {
    return res.docs('docs.rawmongo.admin.main-features',{
        section: 'rawmongo-admin',
        docsSection: 'rawmongo-admin',
        docPath: 'rawmongo/admin/main-features',
    })
  }

 
}
