'use strict';

import mime from '../mime/index.js';
import { asHttpError, statusMessage } from '../errors/HttpError.js';

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function environment(req) {
  return req?.app?.settings?.env || process.env.NODE_ENV || 'development';
}

function ensureContentType(res, type) {
  if (res.getHeader?.('Content-Type')) return;
  if (typeof res.type === 'function') res.type(type);
  else res.setHeader('Content-Type', mime.contentType(type));
}

function applyErrorHeaders(error, res) {
  if (error.headers) for (const [name, value] of Object.entries(error.headers)) res.setHeader(name, value);
  if (error.retryAfter != null && !res.getHeader('Retry-After')) res.setHeader('Retry-After', String(error.retryAfter));
}

export function defaultNotFoundHandler(req, res) {
  const method = String(req.method || 'GET').toUpperCase();
  const url = req.originalUrl || req.url || '/';
  const profile = req.app?.settings?.profile || 'compat';
  const settings = req.app?.settings || Object.create(null);
  const allowed = profile !== 'compat' && typeof req.app?.allowedMethods === 'function'
    ? req.app.allowedMethods(req)
    : [];

  if (allowed.length && method === 'OPTIONS' && settings['automatic options'] === true) {
    if (res.headersSent) return res.end();
    res.statusCode = 204;
    res.setHeader('Allow', allowed.join(', '));
    res.setHeader('Content-Length', '0');
    return res.end();
  }

  const methodMismatch = allowed.length > 0 && !allowed.includes(method) && settings['method not allowed'] === true;
  const status = methodMismatch ? 405 : 404;
  const code = methodMismatch ? 'METHOD_NOT_ALLOWED' : 'NOT_FOUND';
  const message = methodMismatch ? `Method ${method} is not allowed for ${url}` : `Cannot ${method} ${url}`;

  if (res.headersSent) return res.end();
  res.statusCode = status;
  if (methodMismatch) res.setHeader('Allow', allowed.join(', '));

  const accepted = req.accepts?.('json', 'html', 'text');
  if (profile !== 'compat' && (accepted === 'application/json' || accepted === 'json')) {
    return res.json({ error: message, status, code, requestId: req.id || undefined });
  }
  if (typeof res.format === 'function') {
    return res.format({
      html() { this.send(`<!doctype html><html><head><meta charset="utf-8"><title>${status} ${escapeHtml(statusMessage(status))}</title></head><body><h1>${escapeHtml(message)}</h1></body></html>`); },
      json() { this.json(profile === 'compat' ? { error: message } : { error: message, status, code, requestId: req.id || undefined }); },
      text() { ensureContentType(this, 'text/plain'); this.send(message); },
      default() { ensureContentType(this, 'text/plain'); this.send(message); },
    });
  }
  ensureContentType(res, 'text/plain');
  res.end(message);
}

export function defaultErrorHandler(inputError, req, res) {
  const error = asHttpError(inputError);
  const env = environment(req);
  const development = env !== 'production';
  const profile = req.app?.settings?.profile || 'compat';

  if (res.headersSent) {
    if (!res.writableEnded) res.destroy(error);
    return;
  }

  applyErrorHeaders(error, res);
  res.statusCode = error.status;
  const publicMessage = error.expose ? error.message : statusMessage(error.status);
  const stack = development ? (inputError?.stack || error.stack || publicMessage) : null;
  const requestId = req.id || req.requestId || null;

  if (profile !== 'compat' && String(req.get?.('accept') || '').includes('application/problem+json')) {
    res.type('application/problem+json');
    res.json({
      type: error.type || 'about:blank',
      title: statusMessage(error.status),
      status: error.status,
      detail: publicMessage,
      instance: error.instance || req.originalUrl || req.url,
      code: error.code,
      requestId: requestId || undefined,
      ...(error.expose && error.details != null ? { details: error.details } : {}),
      ...(development ? { stack } : {}),
    });
  } else {
    const html = development
      ? `<!doctype html><html><head><meta charset="utf-8"><title>${error.status}</title></head><body><h1>${escapeHtml(publicMessage)}</h1><pre>${escapeHtml(stack)}</pre>${requestId ? `<p>Request ID: ${escapeHtml(requestId)}</p>` : ''}</body></html>`
      : `<!doctype html><html><head><meta charset="utf-8"><title>${error.status}</title></head><body><h1>${escapeHtml(publicMessage)}</h1>${requestId ? `<p>Request ID: ${escapeHtml(requestId)}</p>` : ''}</body></html>`;
    const text = development ? String(stack) : publicMessage;
    const json = profile === 'compat'
      ? (development ? { error: publicMessage, status: error.status, stack } : { error: publicMessage, status: error.status })
      : { error: publicMessage, status: error.status, code: error.code, requestId: requestId || undefined, ...(error.expose && error.details != null ? { details: error.details } : {}), ...(development ? { stack } : {}) };

    if (typeof res.format === 'function') {
      res.format({
        html() { this.send(html); },
        json() { this.json(json); },
        text() { ensureContentType(this, 'text/plain'); this.send(text); },
        default() { ensureContentType(this, 'text/plain'); this.send(text); },
      });
    } else {
      ensureContentType(res, 'text/plain');
      res.end(text);
    }
  }

  if (error.destroyAfterResponse) res.once('finish', () => req.socket?.destroy());
}
