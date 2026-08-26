'use strict';

import { randomBytes } from 'node:crypto';

const PROFILES = Object.freeze({
  dev: {
    csp: false,
    hsts: false,
  },
  api: {
    csp: false,
    hsts: true,
    frameOptions: 'DENY',
  },
  spa: {
    csp: {
      "default-src": ["'self'"],
      "base-uri": ["'self'"],
      "object-src": ["'none'"],
      "frame-ancestors": ["'self'"],
      "img-src": ["'self'", 'data:', 'blob:'],
      "font-src": ["'self'", 'data:'],
      "style-src": ["'self'", "'unsafe-inline'"],
      "script-src": ["'self'"],
      "connect-src": ["'self'", 'ws:', 'wss:'],
    },
    hsts: true,
  },
  strict: {
    csp: {
      "default-src": ["'self'"],
      "base-uri": ["'self'"],
      "object-src": ["'none'"],
      "frame-ancestors": ["'none'"],
      "img-src": ["'self'", 'data:'],
      "font-src": ["'self'"],
      "style-src": ["'self'"],
      "script-src": ["'self'"],
      "connect-src": ["'self'"],
    },
    hsts: true,
    frameOptions: 'DENY',
  },
});

export class SecurityHeadersMiddleware {
  constructor(options = {}) {
    const profileName = options.profile || (isProd() ? 'spa' : 'dev');
    const profile = PROFILES[profileName] || PROFILES.spa;
    this.enabled = options.enabled !== false;
    this.options = mergeSecurity(profile, options);
  }

  handle(req, res, next) {
    if (!this.enabled) return next();

    const raw = res?.raw || res;
    if (!raw || raw.headersSent || raw.writableEnded) return next();

    const opts = this.options;
    let csp = typeof opts.csp === 'object' && opts.csp !== null ? cloneCsp(opts.csp) : opts.csp;

    if (opts.nonce === true || opts.cspNonce === true || (csp && typeof csp === 'object' && csp.nonce === true)) {
      const nonce = randomBytes(16).toString('base64url');
      req.cspNonce = nonce;
      req.raw && (req.raw.cspNonce = nonce);
      res.locals = res.locals && typeof res.locals === 'object' ? res.locals : Object.create(null);
      res.locals.cspNonce = nonce;
      injectNonce(csp, nonce, opts);
    }

    setIfMissing(raw, 'X-Content-Type-Options', 'nosniff');
    if (opts.frameOptions !== false) setIfMissing(raw, 'X-Frame-Options', opts.frameOptions || 'SAMEORIGIN');
    setIfMissing(raw, 'Referrer-Policy', opts.referrerPolicy || 'strict-origin-when-cross-origin');
    setIfMissing(raw, 'Cross-Origin-Opener-Policy', opts.crossOriginOpenerPolicy || 'same-origin');
    setIfMissing(raw, 'Permissions-Policy', opts.permissionsPolicy || 'camera=(), microphone=(), geolocation=()');

    if (opts.hsts && isHttps(req, opts)) {
      const seconds = opts.hstsMaxAge ?? 15_552_000;
      const include = opts.hstsIncludeSubDomains === false ? '' : '; includeSubDomains';
      const preload = opts.hstsPreload ? '; preload' : '';
      setIfMissing(raw, 'Strict-Transport-Security', `max-age=${seconds}${include}${preload}`);
    }

    if (csp) {
      const value = typeof csp === 'string' ? csp : compileCsp(csp);
      if (value) setIfMissing(raw, opts.cspReportOnly ? 'Content-Security-Policy-Report-Only' : 'Content-Security-Policy', value);
    }

    return next();
  }
}

/** Back-compatible class name for current imports. */
export class ContentSecurityPolicy extends SecurityHeadersMiddleware {}

function mergeSecurity(profile, options) {
  const out = { ...profile, ...options };
  if (profile.csp && options.csp && typeof options.csp === 'object') out.csp = mergeCsp(profile.csp, options.csp);
  return out;
}

function mergeCsp(base, extra) {
  const out = cloneCsp(base);
  for (const [key, value] of Object.entries(extra || {})) {
    if (value === false) delete out[key];
    else out[key] = Array.isArray(value) ? value.slice() : value;
  }
  return out;
}

function cloneCsp(csp) {
  if (!csp || typeof csp !== 'object') return csp;
  const out = Object.create(null);
  for (const [key, value] of Object.entries(csp)) out[key] = Array.isArray(value) ? value.slice() : value;
  return out;
}

function injectNonce(csp, nonce, opts = {}) {
  if (!csp || typeof csp !== 'object') return;
  const current = Array.isArray(csp['script-src']) ? csp['script-src'].slice() : ["'self'"];
  const token = `'nonce-${nonce}'`;
  if (!current.includes(token)) current.push(token);

  if (opts.removeUnsafeInlineWithNonce === true) {
    csp['script-src'] = current.filter((entry) => entry !== "'unsafe-inline'");
  } else {
    csp['script-src'] = current;
  }
}

function compileCsp(csp) {
  const parts = [];
  for (const [directive, value] of Object.entries(csp || {})) {
    if (directive === 'nonce' || value === false || value == null) continue;
    const list = Array.isArray(value) ? value : [value];
    parts.push(`${directive} ${list.join(' ')}`);
  }
  return parts.join('; ');
}

function setIfMissing(raw, key, value) {
  try {
    if (!raw.getHeader?.(key)) raw.setHeader?.(key, value);
  } catch {}
}

function isHttps(req, opts) {
  if (opts.forceHttps === true) return true;
  if (typeof req?.secure === 'function') return !!req.secure();
  return !!(req?.secure === true || req?.secureValue === true || req?._secure === true || req?.protocol === 'https' || req?.raw?.socket?.encrypted);
}

function isProd() {
  const env = process.env.APP_ENV || process.env.NODE_ENV || 'development';
  return env === 'production';
}


