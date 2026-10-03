'use strict';

export function secureHeaders(options = {}) {
  const defaults = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': options.frameOptions || 'SAMEORIGIN',
    'Referrer-Policy': options.referrerPolicy || 'strict-origin-when-cross-origin',
    'Cross-Origin-Opener-Policy': options.crossOriginOpenerPolicy || 'same-origin',
    'Cross-Origin-Resource-Policy': options.crossOriginResourcePolicy || 'same-origin',
    'Permissions-Policy': options.permissionsPolicy || 'camera=(), microphone=(), geolocation=()',
  };
  if (options.hidePoweredBy !== false) defaults['X-Powered-By'] = null;
  if (options.hsts) {
    const maxAge = Number(options.hsts.maxAge ?? options.hsts ?? 15_552_000);
    defaults['Strict-Transport-Security'] = `max-age=${Math.max(0, Math.floor(maxAge))}${options.hsts.includeSubDomains ? '; includeSubDomains' : ''}${options.hsts.preload ? '; preload' : ''}`;
  }
  if (options.contentSecurityPolicy) {
    defaults['Content-Security-Policy'] = typeof options.contentSecurityPolicy === 'string'
      ? options.contentSecurityPolicy
      : Object.entries(options.contentSecurityPolicy).map(([directive, values]) => `${directive} ${(Array.isArray(values) ? values : [values]).join(' ')}`).join('; ');
  }
  const headers = { ...defaults, ...(options.headers || {}) };

  return function secureHeadersMiddleware(_req, res, next) {
    for (const [name, value] of Object.entries(headers)) {
      if (value == null) res.removeHeader(name);
      else if (!res.getHeader(name)) res.setHeader(name, value);
    }
    return next();
  };
}
