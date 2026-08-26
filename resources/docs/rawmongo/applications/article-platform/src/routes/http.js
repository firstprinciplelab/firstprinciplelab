export function registerArticleRoutes(router, controller) {
  router.get('/articles', controller.index.bind(controller));
  router.get('/articles/:slug', controller.show.bind(controller));
  router.post('/articles', controller.store.bind(controller));
  router.post('/articles/:id/publish', controller.publish.bind(controller));
  return router;
}

export default registerArticleRoutes;
