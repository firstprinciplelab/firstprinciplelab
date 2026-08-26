'use strict';

// app/Http/Controllers/Docs/RawMongo/ModelController.js

import CatalogDocsContext
  from '#app/Support/Docs/CatalogDocsContext.js';

import {
  createRawMongoModelSidebar,
} from '#configs/docs/menus/rawmongo/model/index.js';

import {
  rawMongoModelPage,
  rawMongoModelSequence,
} from '#configs/docs/menus/rawmongo/model/catalog.js';

const MODEL_DOCS = new CatalogDocsContext({
  id: 'rawmongo-model',
  context: 'rawmongo.model',
  module: 'rawmongo',
  submodule: 'RawMongo Model',
  version: process.env.DOCS_VERSION || '1.x',
  docsBasePath:
    process.env.DOCS_BASE_PATH
    || `/docs/${process.env.DOCS_VERSION || '1.x'}`,
  basePath:
    process.env.DOCS_RAWMONGO_MODEL_BASE_PATH
    || `/docs/${process.env.DOCS_VERSION || '1.x'}/rawmongo/model`,
  searchUrl: process.env.DOCS_SEARCH_URL || '/docs/search',
  lookup: rawMongoModelPage,
  sequence: rawMongoModelSequence,
  menu: createRawMongoModelSidebar,
  tocDepth: 4,
});

/**
 * Dedicated controller for the complete RawMongo Model documentation context.
 *
 * Each public method exists deliberately so route registration can fail fast
 * when catalogue and controller surfaces drift apart. Shared rendering,
 * breadcrumbs, previous/next sequencing, Markdown mapping, and SDSPA region
 * behavior remain centralized in CatalogDocsContext.
 */
export default class ModelController {
  async index(req, res) {
    return await MODEL_DOCS.render(req, res, 'index');
  }

  async quickStart(req, res) {
    return await MODEL_DOCS.render(req, res, 'quick-start');
  }

  async overview(req, res) {
    return await MODEL_DOCS.render(req, res, 'overview');
  }

  async anatomy(req, res) {
    return await MODEL_DOCS.render(req, res, 'anatomy');
  }

  async appendix(req, res) {
    return await MODEL_DOCS.render(req, res, 'appendix');
  }

  async blueprints(req, res) {
    return await MODEL_DOCS.render(req, res, 'blueprints');
  }

  async choosing(req, res) {
    return await MODEL_DOCS.render(req, res, 'choosing');
  }

  async configuration(req, res) {
    return await MODEL_DOCS.render(req, res, 'configuration');
  }

  async edgeCases(req, res) {
    return await MODEL_DOCS.render(req, res, 'edge-cases');
  }

  async errorHandling(req, res) {
    return await MODEL_DOCS.render(req, res, 'error-handling');
  }

  async invariants(req, res) {
    return await MODEL_DOCS.render(req, res, 'invariants');
  }

  async mentalModel(req, res) {
    return await MODEL_DOCS.render(req, res, 'mental-model');
  }

  async observability(req, res) {
    return await MODEL_DOCS.render(req, res, 'observability');
  }

  async performance(req, res) {
    return await MODEL_DOCS.render(req, res, 'performance');
  }

  async proxyApis(req, res) {
    return await MODEL_DOCS.render(req, res, 'proxy-apis');
  }

  async refactoring(req, res) {
    return await MODEL_DOCS.render(req, res, 'refactoring');
  }

  async relationships(req, res) {
    return await MODEL_DOCS.render(req, res, 'relationships');
  }

  async security(req, res) {
    return await MODEL_DOCS.render(req, res, 'security');
  }

  async testing(req, res) {
    return await MODEL_DOCS.render(req, res, 'testing');
  }

  async traces(req, res) {
    return await MODEL_DOCS.render(req, res, 'traces');
  }
}
