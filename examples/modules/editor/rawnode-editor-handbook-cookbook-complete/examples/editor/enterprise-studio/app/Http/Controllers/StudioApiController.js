'use strict';

import {
  EditorAuthorizationError,
  EditorError,
  EditorInputError,
  sendEditorError,
  sendJson,
} from 'rawnode/editor';
import { runInEditorScope } from '../../Services/EditorScope.js';

function scopeFromRequest(req) {
  return {
    tenantId: req.params.tenantId,
    workspaceId: req.params.workspaceId,
    actor: req.user,
    actorId: req.user?.id || req.user?._id || null,
    requestId: req.id || req.requestId,
    transport: 'http',
    signal: req.signal,
  };
}

async function requestBody(req) {
  if (req?.body && typeof req.body === 'object') return req.body;
  if (typeof req?.json === 'function') return await req.json();
  return {};
}

function statusFor(error) {
  if (Number.isInteger(error?.statusCode)) return error.statusCode;
  if (Number.isInteger(error?.status)) return error.status;
  const code = String(error?.code || '');
  if (code.includes('FORBIDDEN')) return 403;
  if (code.includes('NOT_FOUND')) return 404;
  if (code.includes('CONFLICT') || code.includes('TRANSITION')) return 409;
  if (code.includes('INVALID') || code.includes('COMMENT') || code.includes('PROTOCOL')) return 422;
  return 500;
}

function asTransportError(error) {
  if (error instanceof EditorError) return error;
  return new EditorError(error?.message || 'Documentation Studio request failed.', {
    code: error?.code || 'EDITOR_STUDIO_ERROR',
    statusCode: statusFor(error),
    details: error?.details || null,
    retryable: error?.retryable === true,
    expose: statusFor(error) < 500,
    cause: error,
  });
}

export default class StudioApiController {
  constructor(app) { this.app = app; }

  async #run(req, res, callback) {
    const scope = scopeFromRequest(req);
    try {
      return await runInEditorScope(scope, () => callback(scope));
    } catch (error) {
      return sendEditorError(res, asTransportError(error), {
        requestId: scope.requestId,
        exposeInternal: process.env.NODE_ENV !== 'production',
        includeDetails: process.env.NODE_ENV !== 'production',
      });
    }
  }

  async #authorize(action, scope, resource) {
    const allowed = await this.app.resolve('documentation.editor.policy')
      .authorize(action, scope.actor, resource, scope);
    if (!allowed) throw new EditorAuthorizationError('Documentation Editor action is forbidden.');
  }

  async revisions(req, res) {
    return this.#run(req, res, async (scope) => {
      const documentId = req.params.documentId;
      await this.#authorize('editor.read', scope, { documentId });
      const revisions = await this.app.resolve('editor').revisions(documentId, {
        context: scope,
        limit: req.query?.limit,
      });
      return sendJson(res, 200, { ok: true, revisions }, { 'x-request-id': scope.requestId });
    });
  }

  async diff(req, res) {
    return this.#run(req, res, async (scope) => {
      const documentId = req.params.documentId;
      await this.#authorize('editor.read', scope, { documentId });
      const diff = await this.app.resolve('editor').compareRevisions(
        documentId,
        req.params.leftVersion,
        req.params.rightVersion,
        scope,
      );
      return sendJson(res, 200, { ok: true, diff }, { 'x-request-id': scope.requestId });
    });
  }

  async restore(req, res) {
    return this.#run(req, res, async (scope) => {
      const documentId = req.params.documentId;
      await this.#authorize('editor.restore', scope, { documentId });
      const result = await this.app.resolve('editor').restore(documentId, req.params.version, scope);
      return sendJson(res, 200, {
        ok: true,
        document: result.document,
        operation: result.operation,
      }, { 'x-request-id': scope.requestId });
    });
  }

  async comments(req, res) {
    return this.#run(req, res, async (scope) => {
      const documentId = req.params.documentId;
      await this.#authorize('editor.read', scope, { documentId });
      const comments = await this.app.resolve('documentation.editor.comments').list(documentId);
      return sendJson(res, 200, { ok: true, comments }, { 'x-request-id': scope.requestId });
    });
  }

  async createComment(req, res) {
    return this.#run(req, res, async (scope) => {
      const input = await requestBody(req);
      const anchor = input.anchor;
      if (!anchor || typeof anchor.blockId !== 'string' || !anchor.blockId) {
        throw new EditorInputError('A comment anchor with blockId is required.', {
          code: 'EDITOR_COMMENT_ANCHOR_INVALID',
        });
      }
      const thread = await this.app.resolve('documentation.editor.comments').createThread({
        documentId: req.params.documentId,
        anchor: {
          blockId: anchor.blockId,
          from: Math.max(0, Number(anchor.from) || 0),
          to: Math.max(0, Number(anchor.to) || Number(anchor.from) || 0),
        },
        body: input.body,
        actor: scope.actor,
        metadata: input.metadata || {},
      });
      return sendJson(res, 201, { ok: true, thread }, { 'x-request-id': scope.requestId });
    });
  }

  async replyComment(req, res) {
    return this.#run(req, res, async (scope) => {
      const input = await requestBody(req);
      const thread = await this.app.resolve('documentation.editor.comments').reply(
        req.params.threadId,
        { body: input.body, actor: scope.actor },
      );
      return sendJson(res, 200, { ok: true, thread }, { 'x-request-id': scope.requestId });
    });
  }

  async resolveComment(req, res) {
    return this.#run(req, res, async (scope) => {
      const input = await requestBody(req);
      const thread = await this.app.resolve('documentation.editor.comments').resolve(
        req.params.threadId,
        { actor: scope.actor, resolved: input.resolved !== false },
      );
      return sendJson(res, 200, { ok: true, thread }, { 'x-request-id': scope.requestId });
    });
  }

  async transitionWorkflow(req, res) {
    return this.#run(req, res, async (scope) => {
      const input = await requestBody(req);
      const documentId = req.params.documentId;
      if (typeof input.to !== 'string' || !input.to) {
        throw new EditorInputError('Workflow destination state is required.', {
          code: 'EDITOR_WORKFLOW_STATE_REQUIRED',
        });
      }
      const documents = this.app.resolve('documentation.editor.documents');
      const document = await documents.get(documentId);
      if (!document) {
        throw new EditorError('Document not found.', {
          code: 'EDITOR_NOT_FOUND',
          statusCode: 404,
          expose: true,
        });
      }
      const saved = await this.app.resolve('documentation.editor.workflow').transition(document, {
        to: input.to,
        actor: scope.actor,
        reason: input.reason || null,
        expectedVersion: input.expectedVersion == null
          ? document.version
          : Number(input.expectedVersion),
      });
      const history = saved.workflow?.history || [];
      const entry = history.at(-1) || null;
      if (entry) {
        await this.app.resolve('documentation.workflow.audit').record({ document: saved, entry, scope });
      }
      return sendJson(res, 200, { ok: true, document: saved }, { 'x-request-id': scope.requestId });
    });
  }

  async workflowAudit(req, res) {
    return this.#run(req, res, async (scope) => {
      await this.#authorize('editor.read', scope, { documentId: req.params.documentId });
      const entries = await this.app.resolve('documentation.workflow.audit').list({
        tenantId: scope.tenantId,
        workspaceId: scope.workspaceId,
        documentId: req.params.documentId,
        limit: req.query?.limit,
      });
      return sendJson(res, 200, { ok: true, entries }, { 'x-request-id': scope.requestId });
    });
  }
}
