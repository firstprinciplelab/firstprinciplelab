'use strict';

// app/Http/Controllers/Docs/RawMongo/ModelController.js

const SECTION = 'rawmongo-model';
const ROOT = 'docs.rawmongo.model';
const DOC_ROOT = 'rawmongo/model';

function payload(docPath = DOC_ROOT) {
  return {
    section: SECTION,
    docsSection: SECTION,
    docPath,
  };
}

export default class ModelController {
  constructor(app = null) {
    this.app = app;
  }

  async index(req, res, next) {
    return res.docs(`${ROOT}.index`, payload(DOC_ROOT));
  }

  async mentalModel(req, res, next) {
    return res.docs(`${ROOT}.mental-model`, payload(`${DOC_ROOT}/mental-model`));
  }

  async anatomy(req, res, next) {
    return res.docs(`${ROOT}.anatomy`, payload(`${DOC_ROOT}/anatomy`));
  }

  async lifecycle(req, res, next) {
    return res.docs(`${ROOT}.lifecycle`, payload(`${DOC_ROOT}/lifecycle`));
  }

  async relationships(req, res, next) {
    return res.docs(`${ROOT}.relationships`, payload(`${DOC_ROOT}/relationships`));
  }

  async proxyApis(req, res, next) {
    return res.docs(`${ROOT}.proxy-apis`, payload(`${DOC_ROOT}/proxy-apis`));
  }

  async performance(req, res, next) {
    return res.docs(`${ROOT}.performance`, payload(`${DOC_ROOT}/performance`));
  }

  async appendix(req, res, next) {
    return res.docs(`${ROOT}.appendix`, payload(`${DOC_ROOT}/appendix`));
  }

  async edgeCases(req, res, next) {
    return res.docs(`${ROOT}.edge-cases`, payload(`${DOC_ROOT}/edge-cases`));
  }

  async patterns(req, res, next) {
    return res.docs(`${ROOT}.patterns`, payload(`${DOC_ROOT}/patterns`));
  }

  async invariants(req, res, next) {
    return res.docs(`${ROOT}.invariants`, payload(`${DOC_ROOT}/invariants`));
  }

  async traces(req, res, next) {
    return res.docs(`${ROOT}.traces`, payload(`${DOC_ROOT}/traces`));
  }

  async blueprints(req, res, next) {
    return res.docs(`${ROOT}.blueprints`, payload(`${DOC_ROOT}/blueprints`));
  }

  async testing(req, res, next) {
    return res.docs(`${ROOT}.testing`, payload(`${DOC_ROOT}/testing`));
  }

  async choosing(req, res, next) {
    return res.docs(`${ROOT}.choosing`, payload(`${DOC_ROOT}/choosing`));
  }

  async refactoring(req, res, next) {
    return res.docs(`${ROOT}.refactoring`, payload(`${DOC_ROOT}/refactoring`));
  }

  async configuration(req, res, next) {
    return res.docs(`${ROOT}.configuration`, payload(`${DOC_ROOT}/configuration`));
  }

  async limitations(req, res, next) {
    return res.docs(`${ROOT}.limitations`, payload(`${DOC_ROOT}/limitations`));
  }

  async security(req, res, next) {
    return res.docs(`${ROOT}.security`, payload(`${DOC_ROOT}/security`));
  }

  async errorHandling(req, res, next) {
    return res.docs(`${ROOT}.error-handling`, payload(`${DOC_ROOT}/error-handling`));
  }

  async observability(req, res, next) {
    return res.docs(`${ROOT}.observability`, payload(`${DOC_ROOT}/observability`));
  }

  async mainFeatures(req, res, next) {
    return res.docs(`${ROOT}.main-features`, payload(`${DOC_ROOT}/main-features`));
  }
}
