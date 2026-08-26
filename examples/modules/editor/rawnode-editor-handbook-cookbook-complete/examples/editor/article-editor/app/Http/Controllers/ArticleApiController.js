'use strict';

import {
  EditorConflictError,
  asEditorError,
  normalizeEditorOperation,
} from '#editor';
import Article from '../../Models/Article.js';

function identity(value) { return value?.id ?? value?._id ?? value?.sub ?? null; }
function context(req) {
  const actor = req?.user || req?.auth?.user || null;
  return {
    actor,
    actorId: identity(actor),
    tenantId: req?.headers?.['x-tenant-id'] || null,
    workspaceId: req?.headers?.['x-workspace-id'] || null,
    requestId: req?.id || null,
    transport: 'http',
    signal: req?.signal,
  };
}
function body(req) { return req?.body && typeof req.body === 'object' ? req.body : {}; }
function etag(version) { return `"${Number(version || 0)}"`; }
function ifMatch(req) {
  const raw = req?.headers?.['if-match'];
  if (raw == null || raw === '*') return null;
  const parsed = Number(String(raw).replace(/^W\//, '').replace(/^"|"$/g, ''));
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}
function sendError(res, error) {
  const normalized = asEditorError(error);
  return res.status(normalized.statusCode || 500).json({ error: normalized.toJSON({ includeDetails: true }) });
}

export class ArticleApiController {
  constructor(app) { this.app = app; }
  engine() { return this.app.resolve('editor'); }

  async create(req, res) {
    try {
      const article = await Article.create(this.engine(), body(req), context(req));
      res.setHeader?.('ETag', etag(article.version));
      return res.status(201).json({ document: article.toJSON() });
    } catch (error) { return sendError(res, error); }
  }

  async get(req, res) {
    try {
      const article = await Article.findOrFail(this.engine(), req.params.id, context(req));
      res.setHeader?.('ETag', etag(article.version));
      return res.json({ document: article.toJSON() });
    } catch (error) { return sendError(res, error); }
  }

  async apply(req, res) {
    try {
      const article = await Article.findOrFail(this.engine(), req.params.id, context(req));
      const input = body(req).operation || body(req);
      const operation = normalizeEditorOperation({
        ...input,
        documentId: article.id,
        baseVersion: ifMatch(req) ?? input.baseVersion,
      });
      if (operation.baseVersion == null) {
        throw new EditorConflictError('If-Match or operation.baseVersion is required.', {
          code: 'EDITOR_VERSION_PRECONDITION_REQUIRED',
          statusCode: 428,
          details: { currentVersion: article.version },
        });
      }
      const result = await article.apply(operation, context(req));
      res.setHeader?.('ETag', etag(result.document.version));
      return res.json(result);
    } catch (error) { return sendError(res, error); }
  }

  async revisions(req, res) {
    try {
      const article = await Article.findOrFail(this.engine(), req.params.id, context(req));
      return res.json({ revisions: await article.revisions({ limit: 100 }) });
    } catch (error) { return sendError(res, error); }
  }

  async publish(req, res) {
    try {
      const article = await Article.findOrFail(this.engine(), req.params.id, context(req));
      const document = await article.publish(context(req));
      res.setHeader?.('ETag', etag(document.version));
      return res.json({ document });
    } catch (error) { return sendError(res, error); }
  }
}

export default ArticleApiController;
