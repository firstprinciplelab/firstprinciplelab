'use strict';

// app/Http/Controllers/ServersController.js

/**
 * Controller: ServersController
 *
 * Router example:
 *   import ServersController from '#controllers/ServersController.js'
 *   router.get('/', [ServersController, 'index'])
 */
export default class ServersController {
  constructor(app) {
    this.app = app;
  }
  async index(req, res) {
    return res.render('servers.index', { title: 'Servers' });
  }
  async tcp (req, res) {
    return res.render('servers.tcp', { title: 'Servers' });
  }
  async udp (req, res) {
    return res.render('servers.udp', { title: 'Servers' });
  }

  async websocket (req, res) {
    return res.render('servers.websocket', { title: 'Servers' });
  }
  async http (req, res) {
    return res.render('servers.http', { title: 'Servers' });
  }
  async unified (req, res) {
    return res.render('servers.unified', { title: 'Servers' });
  }
  async gettingStarted (req, res) {
    return res.render('servers.getting-started', { title: 'Servers' });
  }
  async mainFeatures (req, res) {
    return res.render('servers.main-features', { title: 'Servers' });
  }
}
