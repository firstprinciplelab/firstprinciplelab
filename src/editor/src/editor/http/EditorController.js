'use strict';

import { EditorRequestReader, requestHeader } from './EditorRequestReader.js';
import { editorEtag, sendJson, sendHtml, sendEditorError, setHeader } from './EditorResponse.js';
import { EditorProtocol } from '../protocol/EditorProtocol.js';
import { EditorInputError, EditorNotFoundError } from '../core/EditorError.js';

function identity(value) {
  if (value == null) return null;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint') return String(value);
  return value.id != null ? String(value.id) : (value._id != null ? String(value._id) : (value.sub != null ? String(value.sub) : null));
}

function actorFromRequest(req) {
  return req?.user || req?.auth?.user || req?.auth || null;
}

function requestContext(req, config) {
  const actor = actorFromRequest(req);
  const tenancy = config.security.tenancy;
  const tenant = req?.tenant || req?.context?.tenant || requestHeader(req, tenancy.header);
  const workspace = req?.workspace || req?.team || req?.context?.workspace || requestHeader(req, tenancy.workspaceHeader);
  const raw = req?.raw || req;
  return {
    actor,
    user: actor,
    actorId: identity(actor) || identity(req?.session?.user_id),
    tenantId: identity(tenant),
    workspaceId: identity(workspace),
    sessionId: identity(req?.session?.id),
    requestId: identity(req?.id || req?.requestId || requestHeader(req, 'x-request-id')),
    traceId: identity(req?.traceId || requestHeader(req, 'traceparent')),
    correlationId: identity(requestHeader(req, 'x-correlation-id')),
    transport: 'http',
    ip: req?.ip || raw?.socket?.remoteAddress || null,
    userAgent: requestHeader(req, 'user-agent'),
    signal: req?.signal || raw?.signal || null,
  };
}

function routeId(req) {
  return String(req?.params?.id || req?.query?.id || '').trim();
}

function expectedVersion(req, body = {}) {
  if (Number.isFinite(Number(body.expectedVersion))) return Math.max(0, Math.trunc(Number(body.expectedVersion)));
  const editorVersion = requestHeader(req, 'x-editor-version');
  if (Number.isFinite(Number(editorVersion))) return Math.max(0, Math.trunc(Number(editorVersion)));
  const ifMatch = String(requestHeader(req, 'if-match') || '');
  const explicit = ifMatch.match(/(?:version[-=: ]+|v)(\d+)/i);
  if (explicit) return Number(explicit[1]);
  return null;
}

function notModified(req, document) {
  const current = editorEtag(document);
  const candidate = String(requestHeader(req, 'if-none-match') || '');
  return !!current && candidate.split(',').map((value) => value.trim()).includes(current);
}

export class EditorController {
  constructor(app, options = {}) {
    this.app = app;
    this.config = options.config || app.resolve('editor.config');
    this.reader = options.reader || new EditorRequestReader({ maxBytes: this.config.security.limits.maxRequestBytes });
    this.protocol = options.protocol || new EditorProtocol(this.config.protocol);
  }

  engine() {
    return this.app.resolve('editor');
  }

  async load(req, res) {
    const context = requestContext(req, this.config);
    try {
      const id = routeId(req);
      const document = await this.engine().get(id, {
        context,
        create: this.config.routes.autoCreateOnRead,
      });
      if (!document) throw new EditorNotFoundError('Editor document was not found.');
      const etag = editorEtag(document);
      if (notModified(req, document)) {
        const raw = res?.raw || res;
        raw.statusCode = 304;
        setHeader(res, 'etag', etag);
        return raw.end?.();
      }
      return sendJson(res, 200, { ok: true, document }, { etag, 'x-request-id': context.requestId });
    } catch (error) {
      return sendEditorError(res, error, { requestId: context.requestId, exposeInternal: process.env.NODE_ENV !== 'production' });
    }
  }

  async create(req, res) {
    const context = requestContext(req, this.config);
    try {
      const body = await this.reader.json(req, { signal: context.signal });
      const document = await this.engine().create(body.document || body, context);
      return sendJson(res, 201, { ok: true, document }, {
        etag: editorEtag(document),
        location: `${this.config.routes.prefix}/${encodeURIComponent(document.id)}`,
        'x-request-id': context.requestId,
      });
    } catch (error) {
      return sendEditorError(res, error, { requestId: context.requestId, exposeInternal: process.env.NODE_ENV !== 'production' });
    }
  }

  async apply(req, res) {
    const context = requestContext(req, this.config);
    try {
      const id = routeId(req);
      const body = await this.reader.json(req, { signal: context.signal, maxBytes: this.config.security.limits.maxOperationBytes });
      const envelope = this.protocol.decode(body, context);
      if (envelope.operation.documentId && envelope.operation.documentId !== id) {
        throw new EditorInputError('Operation document id does not match the route document id.', {
          code: 'EDITOR_DOCUMENT_ID_MISMATCH',
        });
      }
      const expected = expectedVersion(req, body);
      if (expected !== null && envelope.operation.baseVersion === null) envelope.operation.baseVersion = expected;
      const result = await this.engine().apply(id, envelope.operation, context);
      const payload = this.protocol.ack(result, envelope);
      if (this.config.routes.minimalMutationResponses) delete payload.document;
      return sendJson(res, 200, payload, {
        etag: editorEtag(result.document),
        'x-editor-version': String(result.document.version),
        'x-request-id': context.requestId,
      });
    } catch (error) {
      return sendEditorError(res, error, { requestId: context.requestId, exposeInternal: process.env.NODE_ENV !== 'production' });
    }
  }

  async save(req, res) {
    const context = requestContext(req, this.config);
    try {
      const id = routeId(req);
      const body = await this.reader.json(req, { signal: context.signal });
      const input = body.document || body;
      if (input.id && String(input.id) !== id) {
        throw new EditorInputError('Document id does not match the route document id.', {
          code: 'EDITOR_DOCUMENT_ID_MISMATCH',
        });
      }
      const document = await this.engine().save({ ...input, id }, {
        ...context,
        expectedVersion: expectedVersion(req, body),
      });
      return sendJson(res, 200, { ok: true, document }, {
        etag: editorEtag(document),
        'x-editor-version': String(document.version),
        'x-request-id': context.requestId,
      });
    } catch (error) {
      return sendEditorError(res, error, { requestId: context.requestId, exposeInternal: process.env.NODE_ENV !== 'production' });
    }
  }

  async render(req, res) {
    const context = requestContext(req, this.config);
    try {
      const id = routeId(req);
      const document = await this.engine().get(id, { context, create: false });
      if (!document) {
        if (this.config.routes.renderMissingAsEmpty) return sendHtml(res, 200, '');
        throw new EditorNotFoundError('Editor document was not found.');
      }
      const output = await this.engine().renderHtml(document, { context });
      return sendHtml(res, 200, output, { etag: editorEtag(document), 'x-request-id': context.requestId });
    } catch (error) {
      return sendEditorError(res, error, { requestId: context.requestId, exposeInternal: process.env.NODE_ENV !== 'production' });
    }
  }

  async history(req, res) {
    const context = requestContext(req, this.config);
    try {
      const operations = await this.engine().history(routeId(req), {
        context,
        limit: req?.query?.limit,
        afterVersion: req?.query?.afterVersion,
      });
      return sendJson(res, 200, { ok: true, operations }, { 'x-request-id': context.requestId });
    } catch (error) { return sendEditorError(res, error, { requestId: context.requestId }); }
  }

  async operationsSince(req, res) {
    const context = requestContext(req, this.config);
    try {
      const operations = await this.engine().operationsSince(routeId(req), Number(req?.query?.version || 0), {
        context,
        limit: req?.query?.limit,
      });
      return sendJson(res, 200, { ok: true, operations }, { 'x-request-id': context.requestId });
    } catch (error) { return sendEditorError(res, error, { requestId: context.requestId }); }
  }

  async revisions(req, res) {
    const context = requestContext(req, this.config);
    try {
      const revisions = await this.engine().revisions(routeId(req), { context, limit: req?.query?.limit });
      return sendJson(res, 200, { ok: true, revisions }, { 'x-request-id': context.requestId });
    } catch (error) { return sendEditorError(res, error, { requestId: context.requestId }); }
  }

  async revision(req, res) {
    const context = requestContext(req, this.config);
    try {
      const revision = await this.engine().revision(routeId(req), req?.params?.version, context);
      return sendJson(res, 200, { ok: true, revision }, { 'x-request-id': context.requestId });
    } catch (error) { return sendEditorError(res, error, { requestId: context.requestId }); }
  }

  async restore(req, res) {
    const context = requestContext(req, this.config);
    try {
      const result = await this.engine().restore(routeId(req), req?.params?.version, context);
      return sendJson(res, 200, { ok: true, document: result.document, operation: result.operation }, {
        etag: editorEtag(result.document),
        'x-request-id': context.requestId,
      });
    } catch (error) { return sendEditorError(res, error, { requestId: context.requestId }); }
  }

  async destroy(req, res) {
    const context = requestContext(req, this.config);
    try {
      await this.engine().delete(routeId(req), context);
      const raw = res?.raw || res;
      raw.statusCode = 204;
      return raw.end?.();
    } catch (error) { return sendEditorError(res, error, { requestId: context.requestId }); }
  }

  async health(req, res) {
    try {
      const result = await this.engine().health();
      return sendJson(res, result.ok ? 200 : 503, result);
    } catch (error) { return sendEditorError(res, error); }
  }
}

export { requestContext as editorContextFromRequest };
