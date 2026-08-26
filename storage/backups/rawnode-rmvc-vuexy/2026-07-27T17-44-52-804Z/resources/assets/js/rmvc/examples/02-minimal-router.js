'use strict';

import { Router, Route } from '#mvc';
import { ViewRegistryEngine } from '#rmvc/core/ViewRegistryEngine.js';
import { el } from '#rmvc/core/dom.js';

const engine = new ViewRegistryEngine()
  .register('home', () => el('h1', {}, 'Home'))
  .register('users.show', ({ user }) => el('h1', {}, `User: ${user.name}`));

const router = new Router(engine, '#app', {
  mode: 'client',
  forceClient: true,
  captureLinks: true,
  autoStart: false,
});

router.route(new Route({
  method: 'GET',
  path: '/',
  name: 'home',
  handler: Route.render('home'),
}));

router.get('/users/:id(\\d+)', async (req, res) => {
  return res.render('users.show', {
    user: { id: req.params.id, name: `User ${req.params.id}` },
  });
}, {
  name: 'users.show',
});

router.start();
await router.resolve(location.href, 'GET', { history: 'replace' });

console.log(router.url('users.show', { id: 42 })); // /users/42
