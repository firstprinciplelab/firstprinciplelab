'use strict';

// app/Http/Controllers/Docs/RawMongo/AuthController.js

/**
 * HTTP Controller scaffold.
 *
 * Router example:
 *   import AuthController from "#controllers/Docs/RawMongo/AuthController.js"
 *   router.get('/your-path', [AuthController, 'index']);
 */
export default class AuthController {
  constructor(app) {
    this.app = app;
  }

  async index(req, res, next) {
     return res.docs('docs.rawmongo.auth.index',{
        section: 'rawmongo-auth',
        docsSection: 'rawmongo-auth',
        docPath: 'rawmongo/auth',
    })
  }
  async introduction(req, res, next) {
    return res.docs('docs.rawmongo.auth.introduction',{
        section: 'rawmongo-auth',
        docsSection: 'rawmongo-auth',
        docPath: 'rawmongo/auth/introduction',
    })
  }
  async exhaustiveApi(req, res, next) { // TODO: add a  docs.rawmongo.auth.exhaustive API
    return res.docs('docs.rawmongo.auth.exhaustive-api',{
        section: 'rawmongo-auth',
        docsSection: 'rawmongo-auth',
        docPath: 'rawmongo/auth/exhaustive-api',
    })
  }

  async mentalModel(req, res, next) {
    return res.docs('docs.rawmongo.auth.mental-model',{
        section: 'rawmongo-auth',
        docsSection: 'rawmongo-auth',
        docPath: 'rawmongo/auth/mental-model',
    })
  }
  async configuration(req, res, next) {
    return res.docs('docs.rawmongo.auth.configuration',{
        section: 'rawmongo-auth',
        docsSection: 'rawmongo-auth',
        docPath: 'rawmongo/auth/configuration',
    })
  }

  async recipes(req, res, next) {
    return res.docs('docs.rawmongo.auth.recipes',{
        section: 'rawmongo-auth',
        docsSection: 'rawmongo-auth',
        docPath: 'rawmongo/auth/recipes',
    })
  }

  async performance(req, res, next) {
    return res.docs('docs.rawmongo.auth.performance',{
        section: 'rawmongo-auth',
        docsSection: 'rawmongo-auth',
        docPath: 'rawmongo/auth/performance',
    })
  }

  async faq(req, res, next) {
    return res.docs('docs.rawmongo.auth.faq',{
        section: 'rawmongo-auth',
        docsSection: 'rawmongo-auth',
        docPath: 'rawmongo/auth/faq',
    })
  }
  async maintenance(req, res, next) {
    return res.docs('docs.rawmongo.auth.maintenance',{
        section: 'rawmongo-auth',
        docsSection: 'rawmongo-auth',
        docPath: 'rawmongo/auth/maintenance',
    })
  }

  async source(req, res, next) {
    return res.docs('docs.rawmongo.auth.source',{
        section: 'rawmongo-auth',
        docsSection: 'rawmongo-auth',
        docPath: 'rawmongo/auth/source',
    })
  }

  async integration(req, res, next) {
    return res.docs('docs.rawmongo.auth.integration',{
        section: 'rawmongo-auth',
        docsSection: 'rawmongo-auth',
        docPath: 'rawmongo/auth/integration',
    })
  }

  async finalContract(req, res, next) {
    return res.docs('docs.rawmongo.auth.final-contract',{
        section: 'rawmongo-auth',
        docsSection: 'rawmongo-auth',
        docPath: 'rawmongo/auth/final-contract',
    })
  }

  async failedConnections(req, res, next) {
    return res.docs('docs.rawmongo.auth.failed-connections',{
        section: 'rawmongo-auth',
        docsSection: 'rawmongo-auth',
        docPath: 'rawmongo/auth/failed-connections',
    })
  }

  async hardening(req, res, next) {
    return res.docs('docs.rawmongo.auth.hardening',{
        section: 'rawmongo-auth',
        docsSection: 'rawmongo-auth',
        docPath: 'rawmongo/auth/hardening',
    })
  }
}