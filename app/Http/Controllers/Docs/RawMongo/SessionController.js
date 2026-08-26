'use strict';

// app/Http/Controllers/Docs/RawMongo/SessionController.js

export default class SessionController {
  constructor(app = null) {
    this.app = app;
  }

  _title(title) {
    return title === 'Session' ? 'RawMongo Session' : `${title}`;
  }

  _docPath(slug) {
    return slug === 'index' ? 'rawmongo/session' : `rawmongo/session/${slug}`;
  }

  _page(res, slug, title) {
    return res.docs(`docs.rawmongo.session.${slug}`, {
      section: 'rawmongo-session',
      docsSection: 'rawmongo-session',
      docPath: this._docPath(slug),
      title: this._title(title),
      category: title,
    });
  }

  async index(req, res, next) {
    return this._page(res, 'index', 'RawMongo Session');
  }

  async mentalModel(req, res, next) {
    return this._page(res, 'mental-model', 'Mental Model');
  }

  async apiReference(req, res, next) {
    return this._page(res, 'api-reference', 'API Reference');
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

  async debugging(req, res, next) {
    return this._page(res, 'debugging', 'Debugging');
  }

  async faq(req, res, next) {
    return this._page(res, 'faq', 'FAQ');
  }

  async machinery(req, res, next) {
    return this._page(res, 'machinery', 'Machinery');
  }

  async validation(req, res, next) {
    return this._page(res, 'validation', 'Validation');
  }

  async integration(req, res, next) {
    return this._page(res, 'integration', 'Integration');
  }

  async crossModule(req, res, next) {
    return this._page(res, 'cross-module', 'Cross-Module');
  }

  async productionAdoption(req, res, next) {
    return this._page(res, 'production-adoption', 'Production Adoption');
  }

  async sourceWalkthrough(req, res, next) {
    return this._page(res, 'source-walkthrough', 'Source Walkthrough');
  }

  async behavioralMismatch(req, res, next) {
    return this._page(res, 'behavioral-mismatch', 'Behavioral Mismatch');
  }

  async commandShape(req, res, next) {
    return this._page(res, 'command-shape', 'Command Shape');
  }

  async failureSemantics(req, res, next) {
    return this._page(res, 'failure-semantics', 'Failure Semantics');
  }

  async concurrency(req, res, next) {
    return this._page(res, 'concurrency', 'Concurrency');
  }

  async staticAnalysis(req, res, next) {
    return this._page(res, 'static-analysis', 'Static Analysis');
  }

  async operationalRunbooks(req, res, next) {
    return this._page(res, 'operational-runbooks', 'Operational Runbooks');
  }

  async canonicalProduction(req, res, next) {
    return this._page(res, 'canonical-production', 'Canonical Production');
  }
  async corePhilosophy(req, res, next) {
    return this._page(res, 'core-philosophy', 'Core Philosophy');
  }
  async overview(req, res, next) {
    return this._page(res, 'index', 'Overview');
  }

  async mainFeatures(req, res, next) {
    return this._page(res, 'main-features', 'Main Features');
  }
}
