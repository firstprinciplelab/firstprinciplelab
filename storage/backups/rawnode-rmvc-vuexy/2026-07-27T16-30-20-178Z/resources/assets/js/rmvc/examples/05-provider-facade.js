'use strict';

/**
 * Compatibility/high-level RouteServiceProvider facade.
 * Use this when your application already registers routes through #Router.
 * The complete RMVC example uses core Router directly for its transactional
 * DOM response surface and explicit browser ViewRegistryEngine.
 */
import Router from '#Router';
import { store } from '#core/Store.js';
import ProjectController from '#rmvc/controllers/ProjectController.js';

const projects = new ProjectController({ store, Router });

Router
  .useStore(store)
  .defineMiddleware('auth', async (_req, _res, next) => next());

Router.group({
  prefix: '/projects',
  name: 'projects.',
  middleware: ['auth'],
}, () => {
  Router.get('/', projects.index).name('index');
  Router.get('/create', projects.create).name('create');
  Router.post('/', projects.store).name('store');
});

await Router.resolve();
