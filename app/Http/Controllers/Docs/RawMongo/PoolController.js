'use strict';

// app/Http/Controllers/Docs/RawMongo/PoolController.js

const SECTION = 'rawmongo-pool';
const VIEW_ROOT = 'docs.rawmongo.pool';
const DOC_ROOT = 'rawmongo/pool';

export default class PoolController {
  constructor(app = null) {
    this.app = app;
  }

  async index(req, res, next) {
    return this._page(res, 'index', 'RawMongo Pool');
  }
  async construction(req, res, next) {
    return this._page(res, 'construction', 'Construction');
  }
  async connectionRuntime(req, res, next) {
    return this._page(res, 'connection-runtime', 'Connection Runtime');
  }
  async integrationPatterns(req, res, next) {
    return this._page(res, 'integration-patterns', 'Integration Patterns');
  }
  async troubleshooting(req, res, next) {
    return this._page(res, 'troubleshooting', 'Troubleshooting');
  }
  async faq(req, res, next) {
    return this._page(res, 'faq', 'FAQ');
  }
  async sourceWalkthrough(req, res, next) {
    return this._page(res, 'source-walkthrough', 'Source Walkthrough');
  }
  async behavioralSnapshot(req, res, next) {
    return this._page(res, 'behavioral-snapshot', 'Behavioral Snapshot');
  }
  async routing(req, res, next) {
    return this._page(res, 'routing', 'Routing');
  }
  async protocol(req, res, next) {
    return this._page(res, 'protocol', 'Protocol');
  }
  async resourceOwnership(req, res, next) {
    return this._page(res, 'resource-ownership', 'Resource Ownership');
  }
  async execution(req, res, next) {
    return this._page(res, 'execution', 'Execution');
  }
  async verifiedQuirks(req, res, next) {
    return this._page(res, 'verified-quirks', 'Verified Quirks');
  }
  async errorPropagation(req, res, next) {
    return this._page(res, 'error-propagation', 'Error Propagation');
  }
  async productionPatterns(req, res, next) {
    return this._page(res, 'production-patterns', 'Production Patterns');
  }
  async concurrencyModel(req, res, next) {
    return this._page(res, 'concurrency-model', 'Concurrency Model');
  }
  async deploymentRunbooks(req, res, next) {
    return this._page(res, 'deployment-runbooks', 'Deployment Runbooks');
  }
  async auditMap(req, res, next) {
    return this._page(res, 'audit-map', 'Audit Map');
  }
  async compatibilityContracts(req, res, next) {
    return this._page(res, 'compatibility-contracts', 'Compatibility Contracts');
  }
  async apiContract(req, res, next) {
    return this._page(res, 'api-contract', 'API Contract');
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
  async operatingModel(req, res, next) {
    return this._page(res, 'operating-model', 'Operating Model');
  }
}
