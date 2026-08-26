'use strict';

// app/Http/Controllers/Docs/RawMongoController.js

/**
 * HTTP Controller scaffold.
 *
 * Router example:
 *   import RawMongoController from "#controllers/Docs/RawMongoController.js"
 *   router.get('/your-path', [RawMongoController, 'index']);
 */
export default class RawMongoController {
  constructor(app) {
    this.app = app;
  }

  async index(req, res, next) {
    return res.render("markdown", { title: "RawMongo" }, { forceServerSpa: true });
  }
}
