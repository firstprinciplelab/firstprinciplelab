'use strict';

// app/Http/Controllers/Docs/RawMongo/ValidatorController.js

export default class ValidatorController {
  constructor(app = null) {
    this.app = app;
  }

  _page(res, page, docPath) {
    return res.docs(`docs.rawmongo.validator.${page}`, {
      section: 'rawmongo-validator',
      docsSection: 'rawmongo-validator',
      docPath,
    });
  }

  async index(req, res, next) {
    return this._page(res, 'index', 'rawmongo/validator');
  }

  async exhaustiveApi(req, res, next) {
    return this._page(res, 'exhaustive-api', 'rawmongo/validator/exhaustive-api');
  }

  async configuration(req, res, next) {
    return this._page(res, 'configuration', 'rawmongo/validator/configuration');
  }

  async recipes(req, res, next) {
    return this._page(res, 'recipes', 'rawmongo/validator/recipes');
  }

  async performance(req, res, next) {
    return this._page(res, 'performance', 'rawmongo/validator/performance');
  }

  async debugging(req, res, next) {
    return this._page(res, 'debugging', 'rawmongo/validator/debugging');
  }

  async faq(req, res, next) {
    return this._page(res, 'faq', 'rawmongo/validator/faq');
  }

  async sourceWalkthrough(req, res, next) {
    return this._page(res, 'source-walkthrough', 'rawmongo/validator/source-walkthrough');
  }

  async testing(req, res, next) {
    return this._page(res, 'testing', 'rawmongo/validator/testing');
  }

  async interoperability(req, res, next) {
    return this._page(res, 'interoperability', 'rawmongo/validator/interoperability');
  }

  async sessions(req, res, next) {
    return this._page(res, 'sessions', 'rawmongo/validator/sessions');
  }

  async consumerContract(req, res, next) {
    return this._page(res, 'consumer-contract', 'rawmongo/validator/consumer-contract');
  }

  async crossModule(req, res, next) {
    return this._page(res, 'cross-module', 'rawmongo/validator/cross-module');
  }

  async formalSemantics(req, res, next) {
    return this._page(res, 'formal-semantics', 'rawmongo/validator/formal-semantics');
  }

  async migrationPlaybook(req, res, next) {
    return this._page(res, 'migration-playbook', 'rawmongo/validator/migration-playbook');
  }

  async productionGovernance(req, res, next) {
    return this._page(res, 'production-governance', 'rawmongo/validator/production-governance');
  }

  async incidentResponse(req, res, next) {
    return this._page(res, 'incident-response', 'rawmongo/validator/incident-response');
  }

  async ciConformance(req, res, next) {
    return this._page(res, 'ci-conformance', 'rawmongo/validator/ci-conformance');
  }

  async compatibilityEvolution(req, res, next) {
    return this._page(res, 'compatibility-evolution', 'rawmongo/validator/compatibility-evolution');
  }

  async cheatSheet(req, res, next) {
    return this._page(res, 'cheat-sheet', 'rawmongo/validator/cheat-sheet');
  }

  async mainFeatures(req, res, next) {
    return this._page(res, 'main-features', 'rawmongo/validator/main-features');
  }

  async mentalModel(req, res, next) {
    return this._page(res, 'mental-model', 'rawmongo/validator/mental-model');
  }

}
