'use strict';

/**
 * Optional example route registrar. Import and invoke this from routes/web.js.
 * It does not mutate the global Router at module-evaluation time.
 */
export function registerReactiveComponentExampleRoutes(Router) {
  if (!Router || typeof Router.get !== 'function') {
    throw new TypeError('A RawNode HTTP Router facade is required.');
  }

  Router.get('/examples/reactive-components', async (_req, res) => {
    return await res.render('examples.reactive-components');
  }).name?.('examples.reactive-components');

  return Router;
}

export default registerReactiveComponentExampleRoutes;
