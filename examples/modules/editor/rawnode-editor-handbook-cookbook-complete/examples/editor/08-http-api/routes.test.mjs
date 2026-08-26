'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { registerEditorRoutes, createEditorConfig } from 'rawnode/editor';

class Router {
  constructor() { this.routes = []; }
  get(path, handler) { this.routes.push(['GET', path, handler]); }
  post(path, handler) { this.routes.push(['POST', path, handler]); }
  delete(path, handler) { this.routes.push(['DELETE', path, handler]); }
}

test('automatic route registration exposes the current HTTP surface', () => {
  const router = new Router();
  const config = createEditorConfig({ profile: 'testing' });
  const app = { resolve: (key) => key === 'editor.config' ? config : null };
  registerEditorRoutes(router, app, { config });
  const paths = router.routes.map(([method, path]) => `${method} ${path}`);
  for (const expected of [
    'POST /api/editor',
    'GET /api/editor/health',
    'GET /api/editor/:id',
    'POST /api/editor/:id/ops',
    'GET /api/editor/:id/render',
    'GET /api/editor/:id/revisions',
    'POST /api/editor/:id/revisions/:version/restore',
    'DELETE /api/editor/:id',
  ]) assert.ok(paths.includes(expected), expected);
});
