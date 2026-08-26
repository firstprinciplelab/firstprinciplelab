'use strict';

import { EditorController } from './EditorController.js';

function route(router, method, path, handler) {
  if (typeof router?.[method] === 'function') router[method](path, handler);
}

/**
 * Registers the original v1 routes unchanged, then adds enterprise endpoints.
 * Static routes are installed before parameter routes for compatibility with
 * routers that use first-match semantics rather than radix specificity.
 */
export function registerEditorRoutes(router, app, options = {}) {
  const config = options.config || app.resolve('editor.config');
  const controller = new EditorController(app, { ...options, config });
  const prefix = config.routes.prefix || '/api/editor';

  // Static additive routes first.
  route(router, 'post', prefix, controller.create.bind(controller));
  route(router, 'get', `${prefix}/health`, controller.health.bind(controller));

  if (config.routes.v2) {
    route(router, 'post', `${prefix}/v2/:id/operations`, controller.apply.bind(controller));
    route(router, 'get', `${prefix}/v2/:id/operations`, controller.operationsSince.bind(controller));
  }

  // More-specific document routes before the base /:id compatibility route.
  route(router, 'post', `${prefix}/:id/ops`, controller.apply.bind(controller));
  route(router, 'get', `${prefix}/:id/render`, controller.render.bind(controller));
  route(router, 'get', `${prefix}/:id/history`, controller.history.bind(controller));
  route(router, 'get', `${prefix}/:id/operations`, controller.operationsSince.bind(controller));
  route(router, 'get', `${prefix}/:id/revisions`, controller.revisions.bind(controller));
  route(router, 'get', `${prefix}/:id/revisions/:version`, controller.revision.bind(controller));
  route(router, 'post', `${prefix}/:id/revisions/:version/restore`, controller.restore.bind(controller));

  // Existing compatibility surface remains unchanged.
  route(router, 'get', `${prefix}/:id`, controller.load.bind(controller));
  route(router, 'post', `${prefix}/:id`, controller.save.bind(controller));
  route(router, 'delete', `${prefix}/:id`, controller.destroy.bind(controller));

  return router;
}
