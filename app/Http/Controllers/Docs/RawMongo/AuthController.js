'use strict';

// app/Http/Controllers/Docs/RawMongo/AuthController.js

const SECTION = 'rawmongo-auth';
const BASE_DOC_PATH = 'rawmongo/auth';
const BASE_VIEW = 'docs.rawmongo.auth';

function docsData(docPath = BASE_DOC_PATH) {
  return {
    section: SECTION,
    docsSection: SECTION,
    docPath,
  };
}

export default class AuthController {
  constructor(app) {
    this.app = app;
  }

  async index(req, res, next) {
    return res.docs(`${BASE_VIEW}.index`, docsData(BASE_DOC_PATH));
  }

  async exhaustiveApi(req, res, next) {
    return res.docs(`${BASE_VIEW}.exhaustive-api`, docsData(`${BASE_DOC_PATH}/exhaustive-api`));
  }

  async mentalModel(req, res, next) {
    return res.docs(`${BASE_VIEW}.mental-model`, docsData(`${BASE_DOC_PATH}/mental-model`));
  }

  async configuration(req, res, next) {
    return res.docs(`${BASE_VIEW}.configuration`, docsData(`${BASE_DOC_PATH}/configuration`));
  }

  async recipes(req, res, next) {
    return res.docs(`${BASE_VIEW}.recipes`, docsData(`${BASE_DOC_PATH}/recipes`));
  }

  async performance(req, res, next) {
    return res.docs(`${BASE_VIEW}.performance`, docsData(`${BASE_DOC_PATH}/performance`));
  }

  async faq(req, res, next) {
    return res.docs(`${BASE_VIEW}.faq`, docsData(`${BASE_DOC_PATH}/faq`));
  }

  async maintenance(req, res, next) {
    return res.docs(`${BASE_VIEW}.maintenance`, docsData(`${BASE_DOC_PATH}/maintenance`));
  }

  async source(req, res, next) {
    return res.docs(`${BASE_VIEW}.source`, docsData(`${BASE_DOC_PATH}/source`));
  }

  async integration(req, res, next) {
    return res.docs(`${BASE_VIEW}.integration`, docsData(`${BASE_DOC_PATH}/integration`));
  }

  async finalContract(req, res, next) {
    return res.docs(`${BASE_VIEW}.final-contract`, docsData(`${BASE_DOC_PATH}/final-contract`));
  }

  async failedConnect(req, res, next) {
    return res.docs(`${BASE_VIEW}.failed-connect`, docsData(`${BASE_DOC_PATH}/failed-connect`));
  }

  async hardening(req, res, next) {
    return res.docs(`${BASE_VIEW}.hardening`, docsData(`${BASE_DOC_PATH}/hardening`));
  }
  async conformanceTest(req, res, next) {
    return res.docs(`${BASE_VIEW}.conformance-test`, docsData(`${BASE_DOC_PATH}/conformance-test`));
  }
  async operationalRunbook(req, res, next) { // OperationalRunbook
    return res.docs(`${BASE_VIEW}.operational-runbook`, docsData(`${BASE_DOC_PATH}/operational-runbook`));
  }
  async deploymentConfiguration(req, res, next) {
    return res.docs(`${BASE_VIEW}.deployment-configuration`, docsData(`${BASE_DOC_PATH}/deployment-configuration`));
  }
  async scramPayload(req, res, next) { // SCRAMPayload
    return res.docs(`${BASE_VIEW}.scram-payload`, docsData(`${BASE_DOC_PATH}/scram-payload`));
  }
  async cryptographicDerivation(req, res, next) {
    return res.docs(`${BASE_VIEW}.cryptographic-derivation`, docsData(`${BASE_DOC_PATH}/cryptographic-derivation`));
  }
  async flow(req, res, next) {
    return res.docs(`${BASE_VIEW}.flow`, docsData(`${BASE_DOC_PATH}/flow`));
  }
  async mainFeatures(req, res, next) {
    return res.docs(`${BASE_VIEW}.main-features`, docsData(`${BASE_DOC_PATH}/main-features`));
  }
}
