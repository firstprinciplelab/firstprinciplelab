'use strict';

// app/Http/Controllers/Docs/RawMongo/GridfsController.js

export default class GridfsController {
  constructor(app) {
    this.app = app;
  }

  _data(docPath, title = null) {
    return {
      section: 'rawmongo-gridfs',
      docsSection: 'rawmongo-gridfs',
      docPath,
      title,
    };
  }

  _page(res, name, title = null) {
    const suffix = name === 'index' ? 'index' : name;
    const docPath = name === 'index' ? 'rawmongo/gridfs' : `rawmongo/gridfs/${name}`;

    return res.docs(`docs.rawmongo.gridfs.${suffix}`, this._data(docPath, title));
  }

  async index(req, res, next) {
    return this._page(res, 'index', 'GridFS');
  }

  async publicApi(req, res, next) {
    return this._page(res, 'public-api', 'Public API Reference');
  }

  async fileManagement(req, res, next) {
    return this._page(res, 'file-management', 'File Management');
  }

  async recipes(req, res, next) {
    return this._page(res, 'recipes', 'Recipes ');
  }

  async performance(req, res, next) {
    return this._page(res, 'performance', 'Performance');
  }

  async invariants(req, res, next) {
    return this._page(res, 'invariants', 'Behavioral Invariants');
  }

  async graph(req, res, next) {
    return this._page(res, 'graph', 'Graph');
  }

  async extension(req, res, next) {
    return this._page(res, 'extension', 'Extension');
  }

  async runbooks(req, res, next) {
    return this._page(res, 'runbooks', 'Runbooks');
  }

  async edgeCases(req, res, next) {
    return this._page(res, 'edge-cases', 'Edge Cases');
  }

  async observability(req, res, next) {
    return this._page(res, 'observability', 'Observability');
  }

  async bootstrap(req, res, next) {
    return this._page(res, 'bootstrap', 'Bootstrap');
  }

  async modules(req, res, next) {
    return this._page(res, 'modules', 'Modules');
  }

  async source(req, res, next) {
    return this._page(res, 'source', 'Source');
  }

  async contract(req, res, next) {
    return this._page(res, 'contract', 'Contract');
  }

  async gridFSCompatibility(req, res, next) { // eslint-disable-line no-unused-varsCompatibility
    return this._page(res, 'gridfs-compatibility', 'Compatibility');
  }

  async inferredTypes(req, res, next) {
    return this._page(res, 'inferred-types', 'Inferred Types');
  }

  async changeManagement(req, res, next) {
    return this._page(res, 'change-management', 'Change Management');
  }

  async executableConformance(req, res, next) {
    return this._page(res, 'executable-conformance', 'Executable Conformance');
  }

  async storageSchema(req, res, next) {
    return this._page(res, 'storage-schema', 'Storage Schema');
  }

  async mainFeatures(req, res, next) {
    return this._page(res, 'main-features', 'Main Features');
  }

  async mentalModel(req, res, next) {
    return this._page(res, 'mental-model', 'Mental Model');
  }

  async exhaustiveApi(req, res, next) {
    return this._page(res, 'exhaustive-api', 'Exhaustive API');
  }

  async configuration(req, res, next) {
    return this._page(res, 'configuration', 'Configuration');
  }

  async faq(req, res, next) {
    return this._page(res, 'faq', 'FAQ');
  }

  async maintenance(req, res, next) {
    return this._page(res, 'maintenance', 'Maintenance');
  }

  async integration(req, res, next) {
    return this._page(res, 'integration', 'Integration');
  }
}
