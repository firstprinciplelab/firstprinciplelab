'use strict';

// app/Http/Controllers/DocsHomeController.js

/**
 * HTTP Controller scaffold.
 *
 * Router example:
 *   import DocsHomeController from "#controllers/DocsHomeController.js"
 *   router.get('/your-path', [DocsHomeController, 'index']);
 */
export default class DocsHomeController {
  constructor(app) {
    this.app = app;
  }

  async index(req, res, next) {
    return res.json({ message: 'Hello from DocsHomeController' });
  }
}
