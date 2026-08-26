'use strict';
export default function editorRoutes(router, app) {
  const controller = app.resolve?.('editor.controller');
  router.get?.('/editor/:documentId', controller?.show?.bind(controller));
  router.get?.('/editor/:documentId/preview', async (req, res) => res.html(await app.resolve('editor.studio').render(req.params.definition || 'article', { document: await app.resolve('editor').get(req.params.documentId, req) })));
}
