'use strict';

// app/Http/Controllers/Docs/RawMongo/MongoClientController.js

const SECTION = 'rawmongo-mongo-client';
const VIEW_ROOT = 'docs.rawmongo.mongo-client';
const DOC_ROOT = 'rawmongo/mongo-client';

export default class MongoClientController {
  constructor(app = null) {
    this.app = app;
  }

  async index(req, res, next) {
    return this._page(res, 'index', 'MongoClient');
  }
  async runtimeModel(req, res, next) {
    return this._page(res, 'runtime-model', 'Runtime Model');
  }
  async exhaustiveApi(req, res, next) {
    return this._page(res, 'exhaustive-api', 'Exhaustive API');
  }
  async configuration(req, res, next) {
    return this._page(res, 'configuration', 'Configuration');
  }
  async recipes(req, res, next) {
    return this._page(res, 'recipes', 'Recipes');
  }
  async performance(req, res, next) {
    return this._page(res, 'performance', 'Performance');
  }
  async failureModes(req, res, next) {
    return this._page(res, 'failure-modes', 'Failure Modes');
  }
  async security(req, res, next) {
    return this._page(res, 'security', 'Security');
  }
  async faq(req, res, next) {
    return this._page(res, 'faq', 'FAQ');
  }
  async appendix(req, res, next) {
    return this._page(res, 'appendix', 'Appendix');
  }
  async decisionGuide(req, res, next) {
    return this._page(res, 'decision-guide', 'Decision Guide');
  }
  async sourceWalkthrough(req, res, next) {
    return this._page(res, 'source-walkthrough', 'Source Walkthrough');
  }
  async testing(req, res, next) {
    return this._page(res, 'testing', 'Testing');
  }
  async limitations(req, res, next) {
    return this._page(res, 'limitations', 'Limitations');
  }
  async moduleSelection(req, res, next) {
    return this._page(res, 'module-selection', 'Module Selection');
  }
  async incrementalAdoption(req, res, next) {
    return this._page(res, 'incremental-adoption', 'Incremental Adoption');
  }
  async deploymentTopologies(req, res, next) {
    return this._page(res, 'deployment-topologies', 'Deployment Topologies');
  }
  async operationRunbooks(req, res, next) {
    return this._page(res, 'operation-runbooks', 'Operation Runbooks');
  }
  async observability(req, res, next) {
    return this._page(res, 'observability', 'Observability');
  }
  async contractTests(req, res, next) {
    return this._page(res, 'contract-tests', 'Contract Tests');
  }
  async runtimeTemplates(req, res, next) {
    return this._page(res, 'runtime-templates', 'Runtime Templates');
  }

  _page(res, page, category) {
    const slug = page === 'index' ? '' : `/${page}`;

    return res.docs(`${VIEW_ROOT}.${page}`, {
      section: SECTION,
      docsSection: SECTION,
      docPath: `${DOC_ROOT}${slug}`,
      category,
    });
  }

  async mainFeatures(req, res, next) {
    return this._page(res, 'main-features', 'Main Features');
  }

  async corePhilosophy(req, res, next) {
    return this._page(res, 'core-philosophy', 'Core Philosophy');
}
}