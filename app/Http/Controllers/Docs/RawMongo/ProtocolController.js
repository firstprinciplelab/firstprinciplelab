'use strict';

// app/Http/Controllers/Docs/RawMongo/ProtocolController.js

export default class ProtocolController {
  constructor(app = null) {
    this.app = app;
  }

  _title(title) {
     return title === 'Protocol' ? 'RawMongo Protocol' : `${title}`;
    // return title === 'Protocol' ? 'RawMongo Protocol' : `RawMongo Protocol — ${title}`;
  }

  _docPath(slug) {
    return slug === 'index' ? 'rawmongo/protocol' : `rawmongo/protocol/${slug}`;
  }

  _page(res, slug, title) {
    return res.docs(`docs.rawmongo.protocol.${slug}`, {
      section: 'rawmongo-protocol',
      docsSection: 'rawmongo-protocol',
      docPath: this._docPath(slug),
      title: this._title(title),
      category: title,
    });
  }

  async index(req, res, next) {
    return this._page(res, 'index', 'Protocol');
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

  async integrationPatterns(req, res, next) {
    return this._page(res, 'integration-patterns', 'Integration Patterns');
  }

  async performance(req, res, next) {
    return this._page(res, 'performance', 'Performance');
  }

  async troubleshooting(req, res, next) {
    return this._page(res, 'troubleshooting', 'Troubleshooting');
  }

  async security(req, res, next) {
    return this._page(res, 'security', 'Security');
  }

  async sourceAudit(req, res, next) {
    return this._page(res, 'source-audit', 'Source Audit');
  }

  async crossModule(req, res, next) {
    return this._page(res, 'cross-module', 'Cross Module');
  }

  async opMsgFrame(req, res, next) {
    return this._page(res, 'op-msg-frame', 'OP_MSG Frame');
  }

  async state(req, res, next) {
    return this._page(res, 'state', 'State');
  }

  async behavioralInvariants(req, res, next) {
    return this._page(res, 'behavioral-invariants', 'Behavioral Invariants');
  }

  async translationMatrix(req, res, next) {
    return this._page(res, 'translation-matrix', 'Translation Matrix');
  }

  async streamingContract(req, res, next) {
    return this._page(res, 'streaming-contract', 'Streaming Contract');
  }

  async activeRuntime(req, res, next) {
    return this._page(res, 'active-runtime', 'Active Runtime');
  }

  async testHarnesses(req, res, next) {
    return this._page(res, 'test-harnesses', 'Test Harnesses');
  }

  async operationalDiagnostics(req, res, next) {
    return this._page(res, 'operational-diagnostics', 'Operational Diagnostics');
  }

  async stabilizationPlan(req, res, next) {
    return this._page(res, 'stabilization-plan', 'Stabilization Plan');
  }

  async nonGoals(req, res, next) {
    return this._page(res, 'non-goals', 'Non-Goals');
  }

  async referenceCompendium(req, res, next) {
    return this._page(res, 'reference-compendium', 'Reference Compendium');
  }

  async mainFeatures(req, res, next) {
    return this._page(res, 'main-features', 'Main Features');
  }
}
