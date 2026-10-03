'use strict';
import { BadRequestError, ForbiddenError } from '../errors/HttpError.js';

function normalizeHost(value) {
  const host = String(value || '').trim().toLowerCase();
  if (!host || /[\r\n\0]/.test(host)) return '';
  if (host.startsWith('[')) return host.slice(0, host.indexOf(']') + 1);
  const colon = host.lastIndexOf(':');
  return colon > -1 && host.indexOf(':') === colon ? host.slice(0, colon) : host;
}

export function hostPolicy(options = {}) {
  const allowed = options.allowed || options.hosts || [];
  const rules = Array.isArray(allowed) ? allowed : [allowed];
  return function hostPolicyMiddleware(req, _res, next) {
    const host = normalizeHost(req.get?.('host') || req.headers?.host);
    if (!host) return next(new BadRequestError('Host header is required', { code: 'HOST_REQUIRED' }));
    if (!rules.length) return next();
    const ok = rules.some((rule) => {
      if (typeof rule === 'function') return rule(host, req);
      if (rule instanceof RegExp) return rule.test(host);
      const text = String(rule).toLowerCase();
      if (text.startsWith('*.')) return host.endsWith(text.slice(1)) && host !== text.slice(2);
      return host === text;
    });
    return ok ? next() : next(new ForbiddenError('Host is not allowed', { code: 'HOST_NOT_ALLOWED' }));
  };
}
