'use strict';

// app/Http/Controllers/HomeController.js

/**
 * HTTP Controller scaffold.
 *
 * Router example:
 *   import HomeController from "#controllers/HomeController.js"
 *   router.get('/your-path', [HomeController, 'index']);
 */
export default class HomeController {
  constructor(app) {
    this.app = app;
  }

  async index(req, res, next) {
    return res.render('home');
  }
}
