'use strict';

import { toHttpException } from './HttpException.js';

const SECRETISH = /password|passwd|pwd|secret|token|authorization|cookie|set-cookie|key|signature|session|csrf/i;

/**
 * Central HTTP exception renderer.
 *
 * It is intentionally sync-friendly because Router/Kernel error callbacks are
 * sync-oriented. Reporters may be async, but rendering itself never waits.
 */
export class ExceptionHandler {
  constructor(options = {}) {
    this.debug = options.debug ?? isDev();
    this.logger = options.logger || console;
    this.reporters = Array.isArray(options.reporters) ? options.reporters.slice() : [];
    this.renderers = new Map();
    this.dontReport = new Set(options.dontReport || []);
    this.redact = Array.isArray(options.redact) ? options.redact.slice() : [];
    this.problemJson = options.problemJson !== false;
    this.reportClientAborts = options.reportClientAborts === true;
  }

  reportWith(reporter) {
    if (typeof reporter === 'function') this.reporters.push(reporter);
    return this;
  }

  render(type, renderer) {
    if (type && typeof renderer === 'function') this.renderers.set(type, renderer);
    return this;
  }

  ignore(type) {
    if (type) this.dontReport.add(type);
    return this;
  }

  handle(error, req, res) {
    const raw = rawResponseOf(res);
    const aborted = isClientAbort(error, req, raw);
    const ex = toHttpException(error);

    if (!aborted || this.reportClientAborts) {
      this.report(ex, req);
    }

    // A missing raw response means the wrapper was released/abandoned. A closed
    // socket cannot receive an error page, so reporting is the only safe action.
    if (!raw || alreadySent(res, raw)) return false;

    for (const [type, renderer] of this.renderers) {
      if (ex instanceof type || error instanceof type) {
        try {
          const rendered = renderer(ex, req, res, this);
          if (rendered !== false) return rendered;
        } catch (renderError) {
          this._log(renderError, req, 'error');
        }
      }
    }

    return this.renderDefault(ex, req, res, raw);
  }

  report(error, req) {
    for (const ignored of this.dontReport) {
      if (typeof ignored === 'function' && error instanceof ignored) return;
      if (typeof ignored === 'string' && (error.name === ignored || error.code === ignored)) return;
      if (ignored && typeof ignored === 'object' && (error.name === ignored.name || error.code === ignored.code)) return;
    }

    this._log(error, req, error.status >= 500 ? 'error' : 'warn');

    for (const reporter of this.reporters) {
      try {
        const out = reporter(error, req);
        if (out && typeof out.then === 'function') {
          out.catch((err) => this._log(err, req, 'error'));
        }
      } catch (err) {
        this._log(err, req, 'error');
      }
    }
  }

  renderDefault(error, req, res, rawResponse = null) {
    const raw = rawResponse || rawResponseOf(res);
    if (!raw || alreadySent(res, raw)) return false;

    raw.statusCode = error.status;

    for (const [key, value] of Object.entries(error.headers || {})) {
      try { raw.setHeader(key, value); } catch {}
    }

    const wantsProblem = this.problemJson && accepts(req, 'application/problem+json');
    const wantsJson = wantsProblem || accepts(req, 'application/json') || wantsJsonResponse(req);

    if (wantsJson) {
      const body = wantsProblem
        ? error.toProblem({ debug: this.debug, instance: req?.url })
        : error.toJSON({ debug: this.debug });
      const text = JSON.stringify(body);
      raw.setHeader('Content-Type', wantsProblem ? 'application/problem+json; charset=utf-8' : 'application/json; charset=utf-8');
      raw.setHeader('Content-Length', Buffer.byteLength(text));
      return raw.end(text);
    }

    const html = this.debug ? debugHtml(error) : safeHtml(error.status, error.title || error.message);
    raw.setHeader('Content-Type', 'text/html; charset=utf-8');
    raw.setHeader('Content-Length', Buffer.byteLength(html));
    return raw.end(html);
  }

  _log(error, req, level = 'error') {
    const logger = this.logger || console;
    const fn = typeof logger[level] === 'function' ? logger[level].bind(logger) : logger.log?.bind(logger);
    if (!fn) return;

    const root = error?.cause instanceof Error ? error.cause : error;
    const meta = {
      method: req?.method || req?.raw?.method,
      url: req?.url || req?.raw?.url,
      requestId: req?.id || req?.headers?.['x-request-id'] || req?.raw?.headers?.['x-request-id'],
      status: error?.status || error?.statusCode,
      code: error?.code || root?.code,
      headers: redactObject(req?.headers || req?.raw?.headers || {}, this.redact),
    };

    try { fn('[HTTP] request error', { message: root?.message || error?.message, stack: this.debug ? (root?.stack || error?.stack) : undefined, ...meta }); }
    catch { try { fn(error); } catch {} }
  }
}

function accepts(req, type) {
  const accept = String(req?.headers?.accept || req?.header?.('accept') || '');
  if (!accept || accept === '*/*') return false;
  return accept.includes(type) || (type.endsWith('+json') && accept.includes('+json'));
}

function wantsJsonResponse(req) {
  if (typeof req?.wantsJson === 'function') return !!req.wantsJson();
  const accept = String(req?.headers?.accept || '');
  const xhr = String(req?.headers?.['x-requested-with'] || '').toLowerCase() === 'xmlhttprequest';
  return xhr || accept.includes('/json') || accept.includes('+json');
}

function rawResponseOf(res) {
  if (!res) return null;
  if ('raw' in Object(res)) {
    const raw = res.raw;
    return raw && typeof raw.end === 'function' ? raw : null;
  }
  return typeof res.end === 'function' ? res : null;
}

function alreadySent(res, rawResponse = null) {
  const raw = rawResponse || rawResponseOf(res);
  if (!raw) return true;
  return !!(
    res?.headersSent ||
    raw.headersSent ||
    raw.writableEnded ||
    raw.writableFinished ||
    raw.destroyed ||
    raw.closed
  );
}

function isClientAbort(error, req, raw) {
  const root = error?.cause instanceof Error ? error.cause : error;
  const code = String(root?.code || error?.code || '').toUpperCase();
  if (code === 'HTTP_CLIENT_ABORTED' || code === 'ECONNRESET' || code === 'EPIPE' || code === 'ERR_STREAM_PREMATURE_CLOSE') return true;
  if (req?.aborted === true || req?.raw?.aborted === true) return true;
  return !!raw && raw.destroyed === true && raw.writableFinished !== true;
}

function redactObject(obj, extra = []) {
  const out = Object.create(null);
  const extraRegex = extra.length ? new RegExp(extra.map(escapeRe).join('|'), 'i') : null;
  for (const [key, value] of Object.entries(obj || {})) {
    out[key] = SECRETISH.test(key) || extraRegex?.test(key) ? '[redacted]' : value;
  }
  return out;
}

function escapeRe(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isDev() {
  const env = process.env.APP_ENV || process.env.NODE_ENV || 'development';
  return env !== 'production';
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHtml(status, message) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${status}</title></head><body><h1>${status}</h1><p>${escapeHtml(message)}</p></body></html>`;
}

function debugHtml(error) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${error.status} ${escapeHtml(error.name)}</title></head><body style="font-family:ui-sans-serif,system-ui;padding:24px"><h1>${error.status} ${escapeHtml(error.name)}</h1><p>${escapeHtml(error.message)}</p><pre style="white-space:pre-wrap;background:#111;color:#eee;padding:16px;border-radius:8px;overflow:auto">${escapeHtml(error.stack || '')}</pre></body></html>`;
}


