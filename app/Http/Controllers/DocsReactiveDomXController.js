'use strict';

// app/Http/Controllers/DocsReactiveDomXController.js

/**
 * HTTP Controller scaffold.
 *
 * Router example:
 *   import DocsReactiveDomXController from "#controllers/DocsReactiveDomXController.js"
 *   router.get('/your-path', [DocsReactiveDomXController, 'index']);
 */
export default class DocsReactiveDomXController {

  static properties = ['app'];

  constructor(app) {
    this.app = app;
  }

  async index(req, res, next) {
    return res.render('reactive.domx.index', { title: 'Docs' }, { forceServerSpa: true });
  }

  async mainFeatures(req, res, next) {
    return res.render('reactive.domx.main-features', { title: 'Docs' }, { forceServerSpa: true });
  }

  async introduction(req, res, next) {
    return res.render('reactive.domx.introduction', { title: 'Docs' }, { forceServerSpa: true });
  }

  async gettingStarted(req, res, next) {
    return res.render('reactive.domx.getting-started', { title: 'Docs' }, { forceServerSpa: true });
  }

  async bestPractices(req, res, next) {
    return res.render('reactive.domx.best-practices', { title: 'Docs' }, { forceServerSpa: true });
  }

  async coreArchitectureOverview(req, res, next) {
    return res.render(
      'reactive.domx.core-architecture-overview',
      { title: 'Docs' },
      { forceServerSpa: true }
    );
  }

  async corePhilosophy(req, res, next) {
    return res.render('reactive.domx.core-philosophy', { title: 'Docs' }, { forceServerSpa: true });
  }

  async devTools(req, res, next) {
    return res.render('reactive.domx.dev-tools', { title: 'Docs' }, { forceServerSpa: true });
  }
  async whenToUseDomX(req, res, next) {
    return res.render('reactive.domx.when-to-use-domx', { title: 'Docs' }, { forceServerSpa: true });
  }

  async coreConcepts(req, res, next) {
    return res.render('reactive.domx.core-concepts', { title: 'Docs' }, { forceServerSpa: true });
  }

  async quickStart(req, res, next) {
    return res.render('reactive.domx.quick-start', { title: 'Docs' }, { forceServerSpa: true });
  }
  async apiReference(req, res, next) {
    return res.render('reactive.domx.api-reference', { title: 'Docs' }, { forceServerSpa: true });
  }

  async configuration(req, res, next) {
    return res.render('reactive.domx.configuration', { title: 'Docs' }, { forceServerSpa: true });
  }

  async realWorldRecipes(req, res, next) {
    return res.render('reactive.domx.real-world-recipes', { title: 'Docs' }, { forceServerSpa: true });
  }

  async performance (req, res, next) {
    return res.render('reactive.domx.performance', { title: 'Docs' }, { forceServerSpa: true });
  }

  async security(req, res, next) {
    return res.render('reactive.domx.security', { title: 'Docs' }, { forceServerSpa: true });
  }

  async compatibility(req, res, next) {
    return res.render('reactive.domx.compatibility', { title: 'Docs' }, { forceServerSpa: true });
  }

  async migrationGuide(req, res, next) {
    return res.render('reactive.domx.migration-guide', { title: 'Docs' }, { forceServerSpa: true });
  }

  async faq(req, res, next) {
    return res.render('reactive.domx.faq', { title: 'Docs' }, { forceServerSpa: true });
  }

  async plugins (req, res, next) {
    return res.render('reactive.domx.plugins', { title: 'Docs' }, { forceServerSpa: true });
  }

  async appendix(req, res, next) {
    return res.render('reactive.domx.appendix', { title: 'Docs' }, { forceServerSpa: true });
  }

  async whenToUseDomX(req, res, next) {
    return res.render('reactive.domx.when-to-use-domx', { title: 'Docs' }, { forceServerSpa: true });
  }

  async installation(req, res, next) {
    return res.render('reactive.domx.installation', { title: 'Docs' }, { forceServerSpa: true });
  }

  async security(req, res, next) {
    return res.render('reactive.domx.security', { title: 'Docs' }, { forceServerSpa: true });
  }

  async compatibility(req, res, next) {
    return res.render('reactive.domx.compatibility', { title: 'Docs' }, { forceServerSpa: true });
  }

  async migrationGuide(req, res, next) {
    return res.render('reactive.domx.migration-guide', { title: 'Docs' }, { forceServerSpa: true });
  }

  async faq(req, res, next) {
    return res.render('reactive.domx.faq', { title: 'Docs' }, { forceServerSpa: true });
  }


  async troubleshooting(req, res, next) {
    return res.render('reactive.domx.troubleshooting', { title: 'Docs' }, { forceServerSpa: true });
  }

  async contributing(req, res, next) {
    return res.render('reactive.domx.contributing', { title: 'Docs' }, { forceServerSpa: true });
  }

  async releaseNotes(req, res, next) {
    return res.render('reactive.domx.release-notes', { title: 'Docs' }, { forceServerSpa: true });
  }


  async integration(req, res, next) {
    return res.render('reactive.domx.integration', { title: 'Docs' }, { forceServerSpa: true });
  }

  async testing (req, res, next) {
    return res.render('reactive.domx.testing', { title: 'Docs' }, { forceServerSpa: true });
  }
}
