'use strict';

// app/Http/Controllers/Docs/RawMongo/CollectionController.js

const SECTION = 'rawmongo-collection';
const VIEW_BASE = 'docs.rawmongo.collection';
const DOC_BASE = 'rawmongo/collection';

function pageData(docPath, category, extra = {}) {
  return {
    section: SECTION,
    docsSection: SECTION,
    docPath,
    category,
    ...extra,
  };
}

export default class CollectionController {
  constructor(app = null) {
    this.app = app;
  }

  _page(res, slug, category, extra = {}) {
    const viewName = slug === 'index' ? `${VIEW_BASE}.index` : `${VIEW_BASE}.${slug}`;
    const docPath = slug === 'index' ? DOC_BASE : `${DOC_BASE}/${slug}`;

    return res.docs(viewName, pageData(docPath, category, extra));
  }

  async index(req, res, next) {
    return this._page(res, 'index', 'Collection');
  }

  async mentalModel(req, res, next) {
    return this._page(res, 'mental-model', 'Mental Model');
  }

  async publicApi(req, res, next) {
    return this._page(res, 'public-api', 'Public API');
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

  async diagnostics(req, res, next) {
    return this._page(res, 'diagnostics', 'Diagnostics');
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

  async lifecycle(req, res, next) {
    return this._page(res, 'lifecycle', 'Lifecycle');
  }

  async layer(req, res, next) {
    return this._page(res, 'layer', 'Layer');
  }

  async audit(req, res, next) {
    return this._page(res, 'audit', 'Audit');
  }

  async mutationMatrix(req, res, next) {
    return this._page(res, 'mutation-matrix', 'Mutation Matrix');
  }

  async atlas(req, res, next) {
    return this._page(res, 'atlas', 'Atlas');
  }

  async testing(req, res, next) {
    return this._page(res, 'testing', 'Testing');
  }

  async runbooks(req, res, next) {
    return this._page(res, 'runbooks', 'Runbooks');
  }

  async sessions(req, res, next) {
    return this._page(res, 'sessions', 'Sessions');
  }

  async edgeCases(req, res, next) {
    return this._page(res, 'edge-cases', 'Edge Cases');
  }

  async contractSketch(req, res, next) {
    return this._page(res, 'contract-sketch', 'Contract Sketch');
  }
  async mainFeatures(req, res, next) {
    return this._page(res, 'main-features', 'Main Features');
  }
}
