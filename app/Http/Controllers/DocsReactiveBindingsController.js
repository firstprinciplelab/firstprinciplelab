'use strict';

// app/Http/Controllers/DocsReactiveBindingsController.js

/**
 * HTTP Controller scaffold.
 *
 * Router example:
 *   import DocsReactiveBindingsController from "#controllers/DocsReactiveBindingsController.js"
 *   router.get('/your-path', [DocsReactiveBindingsController, 'index']);
 */
export default class DocsReactiveBindingsController {
  constructor(app) {
    this.app = app;
  }

  async index(req, res, next) {
    return res.render('reactive.bindings.index');
  }

  async mainFeatures(req, res, next) {
    return res.render('reactive.bindings.main-features');
  }

  async whenToUseBindings(req, res, next) {
    return res.render('reactive.bindings.when-to-use-bindings');
  }

  async gettingStarted(req, res, next) {
    return res.render('reactive.bindings.getting-started');
  }

  async apiReference(req, res, next) {
    return res.render('reactive.bindings.api-reference');
  }

  async coreConcepts(req, res, next) {
    return res.render('reactive.bindings.core-concepts');
  }

  async corePhilosophy(req, res, next) {
    return res.render('reactive.bindings.core-philosophy');
  }

  async bestPractices(req, res, next) {
    return res.render('reactive.bindings.best-practices');
  }
  async configuration(req, res, next) {
    return res.render('reactive.bindings.configuration');
  }

  async troubleshooting(req, res, next) {
    return res.render('reactive.bindings.troubleshooting');
  }

  async faq(req, res, next) {
    return res.render('reactive.bindings.faq');
  }
  async realWorldRecipes(req, res, next) {
    return res.render('reactive.bindings.real-world-recipes');
  }
  async plugins(req, res, next) {
    return res.render('reactive.bindings.plugins');
  }

  async integrations(req, res, next) {
    return res.render('reactive.bindings.integrations');
  }
  async performance(req, res, next) {
    return res.render('reactive.bindings.performance');
  }

  async security(req, res, next) {
    return res.render('reactive.bindings.security');
  }

  async migrationGuide(req, res, next) {
    return res.render('reactive.bindings.migration-guide');
  }

  async releaseNotes(req, res, next) {
    return res.render('reactive.bindings.release-notes');
  }

  async roadmap(req, res, next) {
    return res.render('reactive.bindings.roadmap');
  }

  async community(req, res, next) {
    return res.render('reactive.bindings.community');
  }

  async contributing(req, res, next) {
    return res.render('reactive.bindings.contributing');
  }

  async codeOfConduct(req, res, next) {
    return res.render('reactive.bindings.code-of-conduct');
  }

  async support(req, res, next) {
    return res.render('reactive.bindings.support');
  }

  async contact(req, res, next) {
    return res.render('reactive.bindings.contact');
  }

  async testing (req, res, next) {
    return res.render('reactive.bindings.testing');
  }

  async debugging (req, res, next) {
    return res.render('reactive.bindings.debugging');
  }

  async performanceOptimization (req, res, next) {
    return res.render('reactive.bindings.performance-optimization');
  }

  async securityBestPractices (req, res, next) {
    return res.render('reactive.bindings.security-best-practices');
  }

  async accessibility (req, res, next) {
    return res.render('reactive.bindings.accessibility');
  }
  async appendix(req, res, next) {
    return res.render('reactive.bindings.appendix');
  }
  async quickStart (req, res, next) {
    return res.render('reactive.bindings.quick-start');
  }

  async compatibility(req, res, next) {
    return res.render('reactive.bindings.compatibility');
  }

  async coreArchitectureOverview(req, res, next) {
    return res.render('reactive.bindings.core-architecture-overview');
  }
  async integration(req, res, next) {
    return res.render('reactive.bindings.integration');
  }
  async coreArchitecture(req, res, next) {
    return res.render('reactive.bindings.core-architecture');
  }
}
