'use strict';

import Route from '#routes-http';
import StudioController from '../app/Http/Controllers/StudioController.js';
import StudioApiController from '../app/Http/Controllers/StudioApiController.js';

const studioMiddleware = ['web', 'auth', 'tenant', 'workspace'];
const apiMiddleware = ['api', 'auth', 'tenant', 'workspace'];
const apiBase = '/api/studio/:tenantId/:workspaceId/:documentId';

Route.get('/studio/:tenantId/:workspaceId/:documentId', [StudioController, 'show'])
  .middleware(studioMiddleware)
  .name('editor.studio');
Route.get('/workspaces/:workspaceId/docs/:documentId', [StudioController, 'published'])
  .middleware(['web', 'tenant', 'workspace'])
  .name('editor.studio.published');
Route.get('/health/editor-studio', [StudioController, 'health'])
  .middleware(['internal'])
  .name('editor.studio.health');

Route.get(`${apiBase}/revisions`, [StudioApiController, 'revisions']).middleware(apiMiddleware).name('editor.studio.revisions');
Route.get(`${apiBase}/diff/:leftVersion/:rightVersion`, [StudioApiController, 'diff']).middleware(apiMiddleware).name('editor.studio.diff');
Route.post(`${apiBase}/restore/:version`, [StudioApiController, 'restore']).middleware(apiMiddleware).name('editor.studio.restore');
Route.get(`${apiBase}/comments`, [StudioApiController, 'comments']).middleware(apiMiddleware).name('editor.studio.comments');
Route.post(`${apiBase}/comments`, [StudioApiController, 'createComment']).middleware(apiMiddleware).name('editor.studio.comments.create');
Route.post(`${apiBase}/comments/:threadId/reply`, [StudioApiController, 'replyComment']).middleware(apiMiddleware).name('editor.studio.comments.reply');
Route.post(`${apiBase}/comments/:threadId/resolve`, [StudioApiController, 'resolveComment']).middleware(apiMiddleware).name('editor.studio.comments.resolve');
Route.post(`${apiBase}/workflow`, [StudioApiController, 'transitionWorkflow']).middleware(apiMiddleware).name('editor.studio.workflow');
Route.get(`${apiBase}/workflow/audit`, [StudioApiController, 'workflowAudit']).middleware(apiMiddleware).name('editor.studio.workflow.audit');
