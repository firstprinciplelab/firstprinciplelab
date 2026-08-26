'use strict';

// app/Http/Controllers/Docs/RawMongo/SchemaController.js

export default class SchemaController {
  constructor(app = null) {
    this.app = app;
  }

  _title(title) {
    return title === 'Schema' ? 'RawMongo Schema' : `${title}`;
  }

  _docPath(slug) {
    return slug === 'index' ? 'rawmongo/schema' : `rawmongo/schema/${slug}`;
  }

  _page(res, slug, title) {
    return res.docs(`docs.rawmongo.schema.${slug}`, {
      section: 'rawmongo-schema',
      docsSection: 'rawmongo-schema',
      docPath: this._docPath(slug),
      title: this._title(title),
      category: title,
    });
  }

  async index(req, res, next) {
    return this._page(res, 'index', 'Schema');
  }

  async corePhilosophy(req, res, next) {
    return this._page(res, 'core-philosophy', 'Core Philosophy');
  }

  async setup(req, res, next) {
    return this._page(res, 'setup', 'Setup');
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

  async recipes(req, res, next) {
    return this._page(res, 'recipes', 'Recipes');
  }

  async performance(req, res, next) {
    return this._page(res, 'performance', 'Performance');
  }

  async debugging(req, res, next) {
    return this._page(res, 'debugging', 'Debugging');
  }

  async security(req, res, next) {
    return this._page(res, 'security', 'Security');
  }

  async compatibility(req, res, next) {
    return this._page(res, 'compatibility', 'Compatibility');
  }

  async faq(req, res, next) {
    return this._page(res, 'faq', 'FAQ');
  }

  async appendix(req, res, next) {
    return this._page(res, 'appendix', 'Appendix');
  }

  async operationalPlaybook(req, res, next) {
    return this._page(res, 'operational-playbook', 'Operational Playbook');
  }

  async sourceWalkthrough(req, res, next) {
    return this._page(res, 'source-walkthrough', 'Source Walkthrough');
  }

  async behavioralInvariants(req, res, next) {
    return this._page(res, 'behavioral-invariants', 'Behavioral Invariants');
  }

  async migrationWorkflow(req, res, next) {
    return this._page(res, 'migration-workflow', 'Migration Workflow');
  }

  async nativeEscape(req, res, next) {
    return this._page(res, 'native-escape', 'Native Escape');
  }

  async declarationSemantics(req, res, next) {
    return this._page(res, 'declaration-semantics', 'Declaration Semantics');
  }

  async knownLimitations(req, res, next) {
    return this._page(res, 'known-limitations', 'Known Limitations');
  }

  async qualityGate(req, res, next) {
    return this._page(res, 'quality-gate', 'Quality Gate');
  }
  async mainFeatures(req, res, next) {
    return this._page(res, 'main-features', 'Main Features');
  }
}
