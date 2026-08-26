'use strict';

// app/Http/Controllers/Docs/RawMongo/MigratorController.js

const SECTION = 'rawmongo-migrator';
const ROOT = 'docs.rawmongo.migrator';
const DOC_ROOT = 'rawmongo/migrator';

function payload(docPath = DOC_ROOT) {
  return {
    section: SECTION,
    docsSection: SECTION,
    docPath,
  };
}

export default class MigratorController {
  constructor(app = null) {
    this.app = app;
  }

  async index(req, res, next) {
    return res.docs(`${ROOT}.index`, payload(DOC_ROOT));
  }

  async mentalModel(req, res, next) {
    return res.docs(`${ROOT}.mental-model`, payload(`${DOC_ROOT}/mental-model`));
  }

  async exhaustiveApi(req, res, next) {
    return res.docs(`${ROOT}.exhaustive-api`, payload(`${DOC_ROOT}/exhaustive-api`));
  }

  async configuration(req, res, next) {
    return res.docs(`${ROOT}.configuration`, payload(`${DOC_ROOT}/configuration`));
  }

  async recipes(req, res, next) {
    return res.docs(`${ROOT}.recipes`, payload(`${DOC_ROOT}/recipes`));
  }

  async performance(req, res, next) {
    return res.docs(`${ROOT}.performance`, payload(`${DOC_ROOT}/performance`));
  }

  async security(req, res, next) {
    return res.docs(`${ROOT}.security`, payload(`${DOC_ROOT}/security`));
  }

  async faq(req, res, next) {
    return res.docs(`${ROOT}.faq`, payload(`${DOC_ROOT}/faq`));
  }

  async machinery(req, res, next) {
    return res.docs(`${ROOT}.machinery`, payload(`${DOC_ROOT}/machinery`));
  }

  async testing(req, res, next) {
    return res.docs(`${ROOT}.testing`, payload(`${DOC_ROOT}/testing`));
  }

  async guide(req, res, next) {
    return res.docs(`${ROOT}.guide`, payload(`${DOC_ROOT}/guide`));
  }

  async integration(req, res, next) {
    return res.docs(`${ROOT}.integration`, payload(`${DOC_ROOT}/integration`));
  }

  async hardening(req, res, next) {
    return res.docs(`${ROOT}.hardening`, payload(`${DOC_ROOT}/hardening`));
  }

  async contract(req, res, next) {
    return res.docs(`${ROOT}.contract`, payload(`${DOC_ROOT}/contract`));
  }

  async errata(req, res, next) {
    return res.docs(`${ROOT}.errata`, payload(`${DOC_ROOT}/errata`));
  }

  async stateMachine(req, res, next) {
    return res.docs(`${ROOT}.state-machine`, payload(`${DOC_ROOT}/state-machine`));
  }

  async operations(req, res, next) {
    return res.docs(`${ROOT}.operations`, payload(`${DOC_ROOT}/operations`));
  }

  async cli(req, res, next) {
    return res.docs(`${ROOT}.cli`, payload(`${DOC_ROOT}/cli`));
  }

  async idempotency(req, res, next) {
    return res.docs(`${ROOT}.idempotency`, payload(`${DOC_ROOT}/idempotency`));
  }

  async multiDatabase(req, res, next) {
    return res.docs(`${ROOT}.multi-database`, payload(`${DOC_ROOT}/multi-database`));
  }

  async governance(req, res, next) {
    return res.docs(`${ROOT}.governance`, payload(`${DOC_ROOT}/governance`));
  }

  async mainFeatures(req, res, next) {
    return res.docs(`${ROOT}.main-features`, payload(`${DOC_ROOT}/main-features`));
  }
}
