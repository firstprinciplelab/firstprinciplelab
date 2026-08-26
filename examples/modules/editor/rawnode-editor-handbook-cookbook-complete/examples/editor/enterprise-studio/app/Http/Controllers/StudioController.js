'use strict';

import { runInEditorScope } from '../../Services/EditorScope.js';

function scopeFromRequest(req) {
  return {
    tenantId: req.params.tenantId || req.tenant?.id,
    workspaceId: req.params.workspaceId || req.workspace?.id,
    actor: req.user,
    actorId: req.user?.id || req.user?._id || null,
    requestId: req.id || req.requestId,
    transport: 'http',
    signal: req.signal,
  };
}

function json(res, status, payload) {
  const target = res.status?.(status) || res;
  return target.json?.(payload) ?? payload;
}

export default class StudioController {
  constructor(app) { this.app = app; }

  async show(req, res) {
    const scope = scopeFromRequest(req);
    return runInEditorScope(scope, async () => {
      const document = await this.app.resolve('documentation.editor.documents').get(req.params.documentId);
      if (!document) return json(res, 404, { ok: false, error: { code: 'EDITOR_NOT_FOUND', message: 'Document not found.' } });
      const allowed = await this.app.resolve('documentation.editor.policy').authorize('editor.read', scope.actor, document, scope);
      if (!allowed) return json(res, 403, { ok: false, error: { code: 'EDITOR_FORBIDDEN', message: 'Editor access is forbidden.' } });
      const apiBase = `/api/studio/${encodeURIComponent(scope.tenantId)}/${encodeURIComponent(scope.workspaceId)}/${encodeURIComponent(document.id)}`;
      return res.view('docs.studio', {
        title: `${document.title || 'Untitled'} — Documentation Studio`,
        document,
        tenantId: scope.tenantId,
        workspaceId: scope.workspaceId,
        user: scope.actor,
        apiBase,
        realtimeNamespace: '/editor',
      });
    });
  }

  async published(req, res) {
    const scope = scopeFromRequest(req);
    return runInEditorScope(scope, async () => {
      const document = await this.app.resolve('documentation.editor.documents').get(req.params.documentId);
      const state = document?.workflow?.state || document?.status || document?.meta?.status;
      if (!document || state !== 'published') {
        return json(res, 404, { ok: false, error: { code: 'EDITOR_NOT_FOUND', message: 'Document not found.' } });
      }
      const html = await this.app.resolve('editor.renderer.html').render(document);
      const view = this.app.resolve('view');
      return res.view('docs.show', {
        title: document.title,
        document,
        html: view.security?.trusted
          ? view.security.trusted(html, { source: 'rawnode-editor', documentId: document.id })
          : html,
      });
    });
  }

  async health(_req, res) {
    const readiness = this.app.resolve('editor.readiness');
    const report = typeof readiness === 'function' ? await readiness({ retries: 0, cacheMs: 0 }) : { ok: true };
    return json(res, report.ok === false ? 503 : 200, {
      ok: report.ok !== false,
      editor: report,
      enterprise: this.app.resolve('documentation.editor.enterprise')?.telemetry?.snapshot?.() || null,
    });
  }
}
