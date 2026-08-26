'use strict';

// app/Http/Controllers/Docs/RawMongo/BuilderController.js

const SECTION = 'rawmongo-builder';
const BASE_DOC_PATH = 'rawmongo/builder';
const BASE_VIEW = 'docs.rawmongo.builder';

function docsData(docPath = BASE_DOC_PATH, title = null) {
  return {
    section: SECTION,
    docsSection: SECTION,
    docPath,
    title,
  };
}

export default class BuilderController {
  constructor(app) {
    this.app = app;
  }

  _page(res, name, title = null) {
    const view = name === 'index' ? BASE_VIEW + '.index' : BASE_VIEW + '.' + name;
    const docPath = name === 'index' ? BASE_DOC_PATH : BASE_DOC_PATH + '/' + name;

    return res.docs(view, docsData(docPath, title));
  }

  async index(req, res, next) {
    return this._page(res, 'index', 'Query Builder');
  }

  async corePhilosophy(req, res, next) {
    return this._page(res, 'core-philosophy', 'Core Philosophy');
  }

  async exhaustiveApi(req, res, next) {
    return this._page(res, 'exhaustive-api', 'Exhaustive API');
  }

  async apiReference(req, res, next) {
    return this._page(res, 'api-reference', 'API Reference');
  }

  async faq(req, res, next) {
    return this._page(res, 'faq', 'FAQ');
  }

  async integration(req, res, next) {
    return this._page(res, 'integration', 'Integration');
  }

  async state(req, res, next) {
    return this._page(res, 'state', 'State');
  }

  async layer(req, res, next) {
    return this._page(res, 'layer', 'Layer');
  }

  async testing(req, res, next) {
    return this._page(res, 'testing', 'Testing');
  }

  async flows(req, res, next) {
    return this._page(res, 'flows', 'Flows');
  }

  async operator(req, res, next) {
    return this._page(res, 'operator', 'Operator');
  }

  async relationship(req, res, next) {
    return this._page(res, 'relationship', 'Relationship');
  }

  async model(req, res, next) {
    return this._page(res, 'model', 'Model');
  }

  async hydration(req, res, next) {
    return this._page(res, 'hydration', 'Hydration');
  }

  async source(req, res, next) {
    return this._page(res, 'source', 'Source');
  }

  async configuration(req, res, next) {
    return this._page(res, 'configuration', 'Configuration');
  }
  async cacheSemantics(req, res, next) {
    return this._page(res, 'cache-semantics', 'Cache Semantics');
  } // TODO: add acheSemantics

  async contracts(req, res, next) {
    return this._page(res, 'contracts', 'Contracts');
  }

  async queryComposition(req, res, next) {
    return this._page(res, 'query-composition', 'Query Composition');
  } // TODO: add query composition

  async queryPlanning(req, res, next) {
    return this._page(res, 'query-planning', 'Query Planning');
  }
  async translationGuide(req, res, next) {
    return this._page(res, 'translation-guide', 'Translation Guide');
  } // TODO: add translation guide

  async mainFeatures(req, res, next) {
    return this._page(res, 'main-features', 'Main Features');
  }
}
