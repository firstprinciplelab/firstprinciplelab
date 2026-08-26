'use strict';

import ArticleApiController from '../app/Http/Controllers/ArticleApiController.js';
import ArticleEditorController from '../app/Http/Controllers/ArticleEditorController.js';

export function registerRoutes(routes) {
  const router = routes?.httpRouter;
  if (!router) throw new Error('Article routes require ProtocolRouteManager.httpRouter.');

  router.get('/articles/:id/edit', [ArticleEditorController, 'edit']).name?.('articles.edit');
  router.get('/articles/:id', [ArticleEditorController, 'show']).name?.('articles.show');
  router.post('/api/articles', [ArticleApiController, 'create']).name?.('articles.api.create');
  router.get('/api/articles/:id/editor', [ArticleApiController, 'get']).name?.('articles.api.get');
  router.post('/api/articles/:id/editor/ops', [ArticleApiController, 'apply']).name?.('articles.api.apply');
  router.get('/api/articles/:id/revisions', [ArticleApiController, 'revisions']).name?.('articles.api.revisions');
  router.post('/api/articles/:id/publish', [ArticleApiController, 'publish']).name?.('articles.api.publish');
}

export default registerRoutes;
