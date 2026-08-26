"use strict";

// app/Http/Controllers/Docs/RawMongo/DbController.js

export default class DbController {
  constructor(app = null) {
    this.app = app;
  }

  _data(slug, title = null) {
    return {
      section: 'rawmongo-db',
      docsSection: 'rawmongo-db',
      docPath: slug === 'index' ? 'rawmongo/db' : `rawmongo/db/${slug}`,
      title,
    };
  }

  _page(slug) {
    return slug === 'index' ? 'docs.rawmongo.db.index' : `docs.rawmongo.db.${slug}`;
  }

  _render(res, slug, title = null) {
    return res.docs(this._page(slug), this._data(slug, title));
  }

  async index(req, res, next) {
    return this._render(res, 'index', 'RawMongo DB');
  }

  async mentalModel(req, res, next) {
    return this._render(res, 'mental-model', 'Mental Model');
  }

  async construction(req, res, next) {
    return this._render(res, 'construction', 'Construction');
  }

  async commands(req, res, next) {
    return this._render(res, 'commands', 'Commands');
  }

  async adminCommands(req, res, next) {
    return this._render(res, 'admin-commands', 'Admin Commands');
  }

  async cursors(req, res, next) {
    return this._render(res, 'cursors', 'Cursors');
  }

  async patterns(req, res, next) {
    return this._render(res, 'patterns', 'Patterns');
  }

  async faq(req, res, next) {
    return this._render(res, 'faq', 'FAQ');
  }

  async tests(req, res, next) {
    return this._render(res, 'tests', 'Tests');
  }

  async walkthrough(req, res, next) {
    return this._render(res, 'walkthrough', 'Walkthrough');
  }

  async integration(req, res, next) {
    return this._render(res, 'integration', 'Integration');
  }

  async semantics(req, res, next) {
    return this._render(res, 'semantics', 'Semantics');
  }

  async payloads(req, res, next) {
    return this._render(res, 'payloads', 'Payloads');
  }

  async shellStyle(req, res, next) {
    return this._render(res, 'shell-style', 'Shell Style');
  }

  async errorSurfaces(req, res, next) {
    return this._render(res, 'error-surfaces', 'Error Surfaces');
  }

  async security(req, res, next) {
    return this._render(res, 'security', 'Security');
  }

  async performance(req, res, next) {
    return this._render(res, 'performance', 'Performance');
  }

  async profiles(req, res, next) {
    return this._render(res, 'profiles', 'Profiles');
  }

  async typeSurface(req, res, next) {
    return this._render(res, 'type-surface', 'Type Surface');
  }

  async mainFeatures(req, res, next) {
    return this._render(res, 'main-features', 'Main Features');
  }
}
