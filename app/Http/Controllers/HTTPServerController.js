'use strict';

// app/Http/Controllers/HTTPServerController.js

/**
 * Controller: HTTPServerController
 *
 * Router example:
 *   import HTTPServerController from '#controllers/HTTPServerController.js'
 *   router.get('/', [HTTPServerController, 'index'])
 */
export default class HTTPServerController {
  constructor(app) {
    this.app = app;
  }

  async index(req, res) {
    return res.render('servers.http.index', { title: 'Servers' });
  }
  async mainFeatures(req, res) {
    return res.render('servers.http.main-features', { title: 'Servers' });
   
  }
  async gettingStarted(req, res) {
    return res.render('servers.http.getting-started', { title: 'Servers' });
  }
  async request(req, res) {
    return res.render('servers.http.request', { title: 'Servers' });
  }
  async response (req, res) {
    return res.render('servers.http.response', { title: 'Servers' });
  }

  async routing (req, res) {
    return res.render('servers.http.routing', { title: 'Servers' });
  }

  async middleware (req, res) {

    return res.render('servers.http.middleware', { title: 'Servers' });
  }
}
