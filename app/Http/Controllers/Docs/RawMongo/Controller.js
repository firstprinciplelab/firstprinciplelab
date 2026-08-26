'use strict';

// app/Http/Controllers/Docs/RawMongo/Controller.js

/**
 * HTTP Controller scaffold.
 *
 * Router example:
 *   import Controller from "#controllers/Docs/RawMongo/Controller.js"
 *   router.get('/your-path', [Controller, 'index']);
 */
export default class Controller {
  constructor(app) {
    this.app = app;
  }

  async index(req, res, next) {
     res.docs('docs.rawmongo',{
        section: 'rawmongo',
        docsSection: 'rawmongo',
        docPath: 'rawmongo',
    })
  }
}
