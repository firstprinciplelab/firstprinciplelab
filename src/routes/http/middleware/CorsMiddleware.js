'use strict';

function normalizeList(value) {
  if (value == null || value === false) return null;
  if (value === true || value === '*') return '*';
  if (Array.isArray(value)) return value.map(String).map((s) => s.trim()).filter(Boolean);
  return String(value).split(',').map((s) => s.trim()).filter(Boolean);
}

function vary(raw, value) {
  const prev = raw.getHeader?.('Vary');
  if (!prev) return raw.setHeader?.('Vary', value);
  const list = new Set(String(prev).split(',').map((s) => s.trim()).filter(Boolean));
  list.add(value);
  raw.setHeader?.('Vary', Array.from(list).join(', '));
}

export class CorsMiddleware {
  constructor(options = {}) {
    this.enabled = options.enabled ?? false;
    this.origins = normalizeList(options.origins ?? options.allowedOrigins ?? false);
    this.methods = normalizeList(options.methods ?? 'GET,POST,PUT,PATCH,DELETE,OPTIONS') || [];
    this.headers = normalizeList(options.headers ?? options.allowedHeaders ?? 'Content-Type,Authorization,X-Requested-With,X-CSRF-Token') || [];
    this.exposedHeaders = normalizeList(options.exposedHeaders ?? 'X-Request-Id') || [];
    this.credentials = options.credentials === true;
    this.maxAge = Number(options.maxAge ?? 600);
  }

  handle(req, res, next) {
    if (!this.enabled) return next();
    const raw = res?.raw || res;
    const origin = req?.header?.('origin') || req?.headers?.origin;

    if (origin && this._originAllowed(origin)) {
      raw.setHeader('Access-Control-Allow-Origin', this.origins === '*' && !this.credentials ? '*' : origin);
      vary(raw, 'Origin');
      if (this.credentials) raw.setHeader('Access-Control-Allow-Credentials', 'true');
      if (this.exposedHeaders.length) raw.setHeader('Access-Control-Expose-Headers', this.exposedHeaders.join(', '));
    }

    if (String(req?.method || '').toUpperCase() === 'OPTIONS') {
      raw.statusCode = 204;
      if (this.methods.length) raw.setHeader('Access-Control-Allow-Methods', this.methods.join(', '));
      if (this.headers.length) raw.setHeader('Access-Control-Allow-Headers', this.headers.join(', '));
      if (this.maxAge > 0) raw.setHeader('Access-Control-Max-Age', String(this.maxAge));
      return raw.end();
    }

    return next();
  }

  _originAllowed(origin) {
    if (!this.origins) return false;
    if (this.origins === '*') return true;
    for (const rule of this.origins) {
      if (rule === origin) return true;
      if (rule.startsWith('*.')) {
        const suffix = rule.slice(1);
        try {
          const host = new URL(origin).hostname;
          if (host.endsWith(suffix)) return true;
        } catch {}
      }
    }
    return false;
  }
}

export default CorsMiddleware;


