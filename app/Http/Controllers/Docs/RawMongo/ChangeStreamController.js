'use strict';

// app/Http/Controllers/Docs/RawMongo/ChangeStreamController.js

const SECTION = 'rawmongo-change-stream';
const VIEW_BASE = 'docs.rawmongo.change-stream';
const DOC_BASE = 'rawmongo/change-stream';

function pageData(docPath, category, extra = {}) {
  return {
    section: SECTION,
    docsSection: SECTION,
    docPath,
    category,
    ...extra,
  };
}

export default class ChangeStreamController {
  constructor(app = null) {
    this.app = app;
  }

  _page(res, slug, category, extra = {}) {
    const viewName = slug === 'index' ? `${VIEW_BASE}.index` : `${VIEW_BASE}.${slug}`;
    const docPath = slug === 'index' ? DOC_BASE : `${DOC_BASE}/${slug}`;

    return res.docs(viewName, pageData(docPath, category, extra));
  }

  async index(req, res, next) {
    return this._page(res, 'index', 'Change Stream');
  }

  async model(req, res, next) {
    return this._page(res, 'model', 'Model');
  }

  async exhaustiveApi(req, res, next) {
    return this._page(res, 'exhaustive-api', 'Exhaustive API');
  }

  async recipes(req, res, next) {
    return this._page(res, 'recipes', 'Recipes');
  }

  async turning(req, res, next) {
    return this._page(res, 'turning', 'Turning');
  }

  async faq(req, res, next) {
    return this._page(res, 'faq', 'FAQ');
  }

  async source(req, res, next) {
    return this._page(res, 'source', 'Source');
  }

  async edgeCases(req, res, next) {
    return this._page(res, 'edge-cases', 'Edge Cases');
  }

  async orm(req, res, next) {
    return this._page(res, 'orm', 'ORM');
  }

  async sessions(req, res, next) {
    return this._page(res, 'sessions', 'Sessions');
  }

  async contract(req, res, next) {
    return this._page(res, 'contract', 'Contract');
  }

  async stability(req, res, next) {
    return this._page(res, 'stability', 'Stability');
  }

  async concordance(req, res, next) {
    return this._page(res, 'concordance', 'Concordance');
  }

  async consolidation(req, res, next) {
    return this._page(res, 'consolidation', 'Consolidation');
  }

  async patterns(req, res, next) {
    return this._page(res, 'patterns', 'Patterns');
  }

  async failureInjection(req, res, next) {
    return this._page(res, 'failure-injection', 'Failure Injection');
  }

  async sourceDerived(req, res, next) { // TODO: source-derived
    return this._page(res, 'source-derived', 'Source Derived');
  }

  async productionReadiness(req, res, next) { // TODO: production-readiness
    return this._page(res, 'production-readiness', 'Production Readiness');
  }

  async security(req, res, next) {
    return this._page(res, 'security', 'Security');
  }

  async masterIndex(req, res, next) { // TODO: master-index, index
    return this._page(res, 'master-index', 'Master Index');
  }
  async mainFeatures(req, res, next) {
    return this._page(res, 'main-features', 'Main Features');
  }
}
