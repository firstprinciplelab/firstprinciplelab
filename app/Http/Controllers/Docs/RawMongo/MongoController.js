'use strict';

// app/Http/Controllers/Docs/RawMongo/MongoController.js

const SECTION = 'rawmongo-mongo';
const BASE_VIEW = 'docs.rawmongo.mongo';
const BASE_DOC = 'rawmongo/mongo';

function pageData(slug, extra = {}) {
  return {
    section: SECTION,
    docsSection: SECTION,
    docPath: slug ? `${BASE_DOC}/${slug}` : BASE_DOC,
    ...extra,
  };
}

export default class MongoController {
  constructor(app = null) {
    this.app = app;
  }

  _page(res, slug = '', extra = {}) {
    const view = slug ? `${BASE_VIEW}.${slug}` : `${BASE_VIEW}.index`;
    return res.docs(view, pageData(slug, extra));
  }

  async index(req, res) {
    return this._page(res);
  }

  async corePhilosophy(req, res) {
    return this._page(res, 'core-philosophy');
  }

  async publicApi(req, res) {
    return this._page(res, 'public-api');
  }

  async mentalModel(req, res) {
    return this._page(res, 'mental-model');
  }

  async quickStart(req, res) {
    return this._page(res, 'quick-start');
  }

  async configuration(req, res) {
    return this._page(res, 'configuration');
  }

  async recipes(req, res) {
    return this._page(res, 'recipes');
  }

  async performance(req, res) {
    return this._page(res, 'performance');
  }

  async appendix(req, res) {
    return this._page(res, 'appendix');
  }

  async faq(req, res) {
    return this._page(res, 'faq');
  }

  async testing(req, res) {
    return this._page(res, 'testing');
  }

  async advancedIntegration(req, res) {
    return this._page(res, 'advanced-integration');
  }

  async layer(req, res) {
    return this._page(res, 'layer');
  }

  async surfaceMap(req, res) {
    return this._page(res, 'surface-map');
  }

  async truthOverrides(req, res) {
    return this._page(res, 'truth-overrides');
  }

  async productionIntegration(req, res) {
    return this._page(res, 'production-integration');
  }

  async failureModes(req, res) {
    return this._page(res, 'failure-modes');
  }

  async observability(req, res) {
    return this._page(res, 'observability');
  }

  async nativeDriver(req, res) {
    return this._page(res, 'native-driver');
  }

  async walkthrough(req, res) {
    return this._page(res, 'walkthrough');
  }

  async mainFeatures(req, res) {
    return this._page(res, 'main-features');
  }
}
