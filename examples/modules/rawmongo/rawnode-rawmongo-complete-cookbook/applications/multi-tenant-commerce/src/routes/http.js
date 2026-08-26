export function registerCommerceRoutes(router, controller, middleware = []) {
  const handler = controller.store.bind(controller);
  if (typeof router.post !== 'function') throw new TypeError('RawNode router.post() is required.');
  router.post('/commerce/orders', ...middleware, handler);
  return router;
}

export default registerCommerceRoutes;
