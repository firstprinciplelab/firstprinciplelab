'use strict';

// app/Http/Controllers/Admin/ServersController.js

/**
 * HTTP Controller scaffold.
 *
 * Router example:
 *   import ServersController from "#controllers/Admin/ServersController.js"
 *   router.get('/your-path', [ServersController, 'index']);
 */
export default class ServersController {
  constructor(app) {
    this.app = app;
  }

  async index(req, res, next) {
    return res.json({ message: 'Hello from ServersController' });
  }
}
