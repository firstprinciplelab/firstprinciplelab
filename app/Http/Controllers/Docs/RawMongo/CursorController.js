"use strict";

// app/Http/Controllers/Docs/RawMongo/CursorController.js

export default class CursorController {
  constructor(app = null) {
    this.app = app;
  }

  _data(slug, title = null) {
    return {
      section: 'rawmongo-cursor',
      docsSection: 'rawmongo-cursor',
      docPath: slug === 'index' ? 'rawmongo/cursor' : `rawmongo/cursor/${slug}`,
      title,
    };
  }

  _page(slug) {
    return slug === 'index' ? 'docs.rawmongo.cursor.index' : `docs.rawmongo.cursor.${slug}`;
  }

  _render(res, slug, title = null) {
    return res.docs(this._page(slug), this._data(slug, title));
  }

  async index(req, res, next) {
    return this._render(res, 'index', 'RawMongo Cursor');
  }

  async mentalModel(req, res, next) {
    return this._render(res, 'mental-model', 'Mental Model');
  }

  async exhaustiveApi(req, res, next) {
    return this._render(res, 'exhaustive-api', 'Exhaustive API');
  }

  async configuration(req, res, next) {
    return this._render(res, 'configuration', 'Configuration');
  }

  async performance(req, res, next) {
    return this._render(res, 'performance', 'Performance');
  }

  async contracts(req, res, next) {
    return this._render(res, 'contracts', 'Contracts');
  }

  async walkthrough(req, res, next) {
    return this._render(res, 'walkthrough', 'Walkthrough');
  }

  async playbook(req, res, next) {
    return this._render(res, 'playbook', 'Playbook');
  }

  async auditLedger(req, res, next) {
    return this._render(res, 'audit-ledger', 'Audit Ledger');
  }

  async traces(req, res, next) {
    return this._render(res, 'traces', 'Traces');
  }

  async atlas(req, res, next) {
    return this._render(res, 'atlas', 'Atlas');
  }

  async defectAudit(req, res, next) {
    return this._render(res, 'defect-audit', 'Defect Audit');
  }

  async crossReference(req, res, next) {
    return this._render(res, 'cross-reference', 'Cross-Reference');
  }

  async usageMatrix(req, res, next) {
    return this._render(res, 'usage-matrix', 'Usage Matrix');
  }

  async semanticsLedger(req, res, next) {
    return this._render(res, 'semantics-ledger', 'Semantics Ledger');
  }

  async seams(req, res, next) {
    return this._render(res, 'seams', 'Seams');
  }

  async harness(req, res, next) {
    return this._render(res, 'harness', 'Harness');
  }

  async runbooks(req, res, next) {
    return this._render(res, 'runbooks', 'Runbooks');
  }

  async blueprint(req, res, next) {
    return this._render(res, 'blueprint', 'Blueprint');
  }

  async migration(req, res, next) {
    return this._render(res, 'migration', 'Migration');
  }

  async consumerContracts(req, res, next) {
    return this._render(res, 'consumer-contracts', 'Consumer Contracts');
  }

  async mainFeatures(req, res, next) {
    return this._render(res, 'main-features', 'Main Features');
  }
}
