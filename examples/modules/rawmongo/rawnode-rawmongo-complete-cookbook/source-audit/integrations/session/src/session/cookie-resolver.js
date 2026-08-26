'use strict';

// src/session/cookie-resolver.js
// Resolves one request-aware canonical cookie identity while reading migration aliases.

import {
  applyCookiePrefixPolicy,
  parseCookieHeader,
  serialize,
  stripCookiePrefix,
} from './cookie.js';
import { SessionCookieError } from './errors.js';

export class SessionCookieResolver {
  constructor(cookieName = 'sid', cookieOptions = {}, options = {}) {
    this.baseName = stripCookiePrefix(cookieName || 'sid');
    this.cookieOptions = { ...(cookieOptions || {}) };
    this.aliases = unique([
      ...(options.aliases || options.cookieAliases || []),
      ...(cookieOptions.aliases || []),
    ].map(String));
    this.parser = {
      maxBytes: Number(options.maxBytes ?? options.parser?.maxBytes) || 16 * 1024,
      maxPairs: Number(options.maxPairs ?? options.parser?.maxPairs) || 256,
      duplicate: options.duplicate || options.parser?.duplicate || 'last',
    };
    this.clearAliases = options.clearAliases !== false;
  }

  identity(context = {}) {
    const secure = context.secure === true;
    const options = {
      ...this.cookieOptions,
      ...(context.options || {}),
      secure: this.cookieOptions.secure === 'auto' ? secure : this.cookieOptions.secure === true,
    };
    const applied = applyCookiePrefixPolicy(this.baseName, options);
    return Object.freeze({ name: applied.name, options: Object.freeze(applied.options), secure });
  }

  candidateNames(context = {}) {
    const canonical = this.identity(context).name;
    const names = [canonical, this.baseName, `__Host-${this.baseName}`, `__Secure-${this.baseName}`];
    for (const alias of this.aliases) {
      const base = stripCookiePrefix(alias);
      names.push(alias, base, `__Host-${base}`, `__Secure-${base}`);
    }
    return unique(names);
  }

  read(header, context = {}) {
    const parsed = parseCookieHeader(header || '', this.parser);
    if (parsed.tooLarge) return { value: null, name: null, hadCookie: false, parsed, rejected: 'too_large' };
    const candidates = this.candidateNames(context);
    const matches = parsed.pairs.filter((entry) => candidates.includes(entry.key));
    if (!matches.length) return { value: null, name: null, hadCookie: false, parsed };

    if (this.parser.duplicate === 'reject' && matches.length > 1) {
      throw new SessionCookieError('Multiple session-cookie candidates were supplied.', {
        code: 'SESSION_COOKIE_DUPLICATE',
        details: { names: matches.map((entry) => entry.key) },
      });
    }

    const chosen = this.parser.duplicate === 'first' ? matches[0] : matches[matches.length - 1];
    const canonical = this.identity(context).name;
    return {
      value: chosen.value,
      name: chosen.key,
      canonicalName: canonical,
      hadCookie: true,
      shouldMigrate: chosen.key !== canonical,
      parsed,
    };
  }

  serialize(token, context = {}, overrides = {}) {
    const identity = this.identity({ ...context, options: { ...(context.options || {}), ...(overrides || {}) } });
    return serialize(identity.name, token, identity.options);
  }

  clear(context = {}, overrides = {}) {
    const identity = this.identity({ ...context, options: { ...(context.options || {}), ...(overrides || {}) } });
    return serialize(identity.name, '', { ...identity.options, maxAge: 0, expires: new Date(0) });
  }

  clearAll(context = {}, overrides = {}) {
    const identity = this.identity({ ...context, options: { ...(context.options || {}), ...(overrides || {}) } });
    const names = this.clearAliases ? this.candidateNames(context) : [identity.name];
    return unique(names).map((name) => {
      const forced = name.startsWith('__Host-')
        ? { ...identity.options, secure: true, path: '/', domain: undefined, prefixPolicy: 'host' }
        : name.startsWith('__Secure-')
          ? { ...identity.options, secure: true, prefixPolicy: 'secure' }
          : { ...identity.options, prefixPolicy: 'none' };
      return serialize(name, '', { ...forced, maxAge: 0, expires: new Date(0) });
    });
  }
}

function unique(values) { return [...new Set(values.filter(Boolean))]; }
export default SessionCookieResolver;
