'use strict';

import { SdspaSecurityError } from '../core/errors.js';

export class SdspaNavigationPolicy {
  constructor(options = {}) {
    this.sameOrigin = options.sameOrigin !== false;
    this.allowedPrefixes = normalizePrefixes(options.allowedPrefixes || ['/']);
    this.deny = normalizePrefixes(options.deny || []);
    this.redirectLimit = Math.max(0, Math.min(50, Number(options.redirectLimit) || 10));
    this.security = options.security || null;
  }

  allows(value, base = 'http://rawnode.local/') {
    let url;
    try { url = new URL(String(value), base); } catch { return false; }
    const origin = new URL(base).origin;
    if (this.sameOrigin && url.origin !== origin) return false;
    if (this.deny.some((prefix) => url.pathname === prefix || url.pathname.startsWith(`${prefix}/`))) return false;
    return this.allowedPrefixes.some((prefix) => prefix === '/' || url.pathname === prefix || url.pathname.startsWith(`${prefix}/`));
  }

  assert(value, base) {
    if (!this.allows(value, base)) throw new SdspaSecurityError(`SDSPA navigation target '${value}' is not allowed.`, { code: 'SDSPA_NAVIGATION_REJECTED' });
    return true;
  }

  assertRedirect(redirect, base) {
    if (!redirect) return true;
    const target = typeof redirect === 'string' ? redirect : redirect.url;
    return this.assert(target, base);
  }
}

function normalizePrefixes(values) {
  return [...new Set((Array.isArray(values) ? values : [values]).map((entry) => String(entry || '').trim()).filter(Boolean).map((entry) => entry === '/' ? '/' : `/${entry.replace(/^\/+|\/+$/g, '')}`))];
}

export default SdspaNavigationPolicy;
