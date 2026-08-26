'use strict';

import { createHash } from 'node:crypto';
import { asEditorError } from '../core/EditorError.js';

export function editorEtag(document) {
  if (!document) return null;
  const identity = `${document.id}:${document.version}:${document.schemaVersion || 1}`;
  return `"rn-editor-${createHash('sha256').update(identity).digest('base64url').slice(0, 24)}"`;
}

export function parseEditorEtag(value) {
  const raw = String(value || '').trim();
  const match = raw.match(/rn-editor-[^"\s]+/);
  if (!match) return null;
  return raw;
}

export function setHeader(res, name, value) {
  const raw = res?.raw || res;
  raw?.setHeader?.(name, value);
}

export function sendJson(res, status, payload, headers = {}) {
  for (const [name, value] of Object.entries(headers)) if (value != null) setHeader(res, name, value);
  if (res && typeof res.status === 'function' && typeof res.json === 'function') return res.status(status).json(payload);
  const raw = res?.raw || res;
  raw.statusCode = status;
  raw.setHeader?.('content-type', 'application/json; charset=utf-8');
  raw.end?.(JSON.stringify(payload));
}

export function sendHtml(res, status, body, headers = {}) {
  for (const [name, value] of Object.entries(headers)) if (value != null) setHeader(res, name, value);
  if (res && typeof res.status === 'function' && typeof res.send === 'function') {
    res.status(status);
    res.type?.('text/html');
    return res.send(body);
  }
  const raw = res?.raw || res;
  raw.statusCode = status;
  raw.setHeader?.('content-type', 'text/html; charset=utf-8');
  raw.end?.(body);
}

export function sendEditorError(res, error, options = {}) {
  const normalized = asEditorError(error, { requestId: options.requestId, traceId: options.traceId });
  return sendJson(res, normalized.statusCode, {
    ok: false,
    error: normalized.toJSON({ exposeInternal: options.exposeInternal, includeDetails: options.includeDetails }),
  }, {
    'x-request-id': options.requestId,
    ...(normalized.retryable ? { 'retry-after': String(options.retryAfter || 1) } : {}),
  });
}
