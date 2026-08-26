'use strict';

import { AuthenticationStatus } from '../results/AuthenticationStatus.js';
import { boundedInteger, deepFreeze, uniqueStrings } from '../support.js';

export class CredentialBroker {
  constructor(options = {}) {
    this.options = Object.freeze({
      conflictPolicy: options.conflictPolicy || options.conflict || 'reject',
      maxHeaderBytes: boundedInteger(options.maxHeaderBytes, 16 * 1024, 256, 1024 * 1024),
      maxTokenBytes: boundedInteger(options.maxTokenBytes, 128 * 1024, 32, 1024 * 1024),
      maxSources: boundedInteger(options.maxSources, 8, 1, 64),
      allowQueryTokens: options.allowQueryTokens === true,
      headerName: String(options.headerName || 'authorization').toLowerCase(),
      bearerPrefix: options.bearerPrefix || 'Bearer ',
      cookieNames: uniqueStrings(options.cookieNames || []),
    });
    this.extractors = [];
    this.register(new ExplicitCredentialExtractor(), { priority: 1_000 });
    this.register(new SessionCredentialExtractor(), { priority: 900 });
    this.register(new AuthorizationCredentialExtractor(this.options), { priority: 800 });
    this.register(new CookieCredentialExtractor(this.options), { priority: 700 });
    if (this.options.allowQueryTokens) this.register(new QueryCredentialExtractor(this.options), { priority: 100 });
    for (const entry of options.extractors || []) this.register(entry.extractor || entry, entry);
  }

  register(extractor, options = {}) {
    if (!extractor || typeof extractor.extract !== 'function') throw new TypeError('Credential extractor must expose extract(context).');
    const record = { extractor, name: String(options.name || extractor.name || extractor.constructor?.name || `extractor-${this.extractors.length}`), priority: Number(options.priority ?? extractor.priority ?? 0), enabled: options.enabled !== false };
    this.extractors.push(record);
    this.extractors.sort((a, b) => b.priority - a.priority || a.name.localeCompare(b.name));
    return this;
  }

  async extract(context = {}, options = {}) {
    const credentials = [];
    const errors = [];
    for (const record of this.extractors) {
      if (!record.enabled || credentials.length >= this.options.maxSources) continue;
      try {
        const result = await record.extractor.extract(context, { ...this.options, ...options });
        const values = Array.isArray(result) ? result : result ? [result] : [];
        for (const value of values) {
          if (!value) continue;
          if (value.error) errors.push(normalizeError(value.error, value.source || record.name));
          else credentials.push(normalizeCredential(value, record.name));
        }
      } catch (error) { errors.push(normalizeError(error, record.name)); }
    }

    if (errors.length) return deepFreeze({ ok: false, status: errors[0].status || AuthenticationStatus.CREDENTIALS_MALFORMED, credentials, errors, selected: null, conflict: null });
    const conflict = findConflict(credentials);
    const policy = options.conflictPolicy || options.conflict || this.options.conflictPolicy;
    if (conflict && policy === 'reject') {
      return deepFreeze({ ok: false, status: AuthenticationStatus.CREDENTIALS_CONFLICT, credentials, errors: [], selected: null, conflict });
    }
    const selected = selectCredential(credentials, policy, options.expectedType);
    return deepFreeze({ ok: true, status: selected ? AuthenticationStatus.AUTHENTICATED : AuthenticationStatus.CREDENTIALS_MISSING, credentials, errors: [], selected, conflict });
  }

  snapshot() { return deepFreeze({ options: this.options, extractors: this.extractors.map((entry) => ({ name: entry.name, priority: entry.priority, enabled: entry.enabled })) }); }
}

export class ExplicitCredentialExtractor {
  constructor() { this.name = 'explicit'; }
  extract(context) {
    const value = context.credential || context.credentials?.presented || context.explicitCredential || null;
    if (!value) return null;
    if (typeof value === 'string') return { source: 'explicit', type: 'token', value, strength: 100 };
    return { source: 'explicit', type: value.type || 'explicit', value: value.value ?? value.token ?? value, strength: value.strength ?? 100, metadata: value.metadata || {} };
  }
}

export class SessionCredentialExtractor {
  constructor() { this.name = 'session'; }
  async extract(context, options = {}) {
    const session = context.session || context.request?.session || context.req?.session;
    const key = options.sessionKey || context.sessionKey;
    if (!session || !key) return null;
    const value = typeof session.get === 'function' ? await session.get(key) : session[key];
    if (value == null || value === '') return null;
    return { source: 'session', type: 'session', value: String(value), strength: 50, metadata: { sessionKey: key } };
  }
}

export class AuthorizationCredentialExtractor {
  constructor(options = {}) { this.name = 'authorization'; this.options = options; }
  extract(context, options = {}) {
    const req = context.request || context.req || context;
    const headers = req?.headers || {};
    const name = String(options.headerName || this.options.headerName || 'authorization').toLowerCase();
    const raw = headers[name] ?? headers[options.headerName] ?? headers[name.toUpperCase()];
    if (raw == null) return null;
    const values = Array.isArray(raw) ? raw : [raw];
    if (values.length !== 1) return { source: 'header', error: error('AUTH_CREDENTIAL_HEADER_DUPLICATE', 'Duplicate Authorization headers are not allowed.', AuthenticationStatus.CREDENTIALS_MALFORMED) };
    const text = String(values[0]);
    if (Buffer.byteLength(text) > Number(options.maxHeaderBytes || this.options.maxHeaderBytes)) return { source: 'header', error: error('AUTH_CREDENTIAL_HEADER_TOO_LARGE', 'Authorization header is too large.', AuthenticationStatus.CREDENTIALS_MALFORMED, 413) };
    const match = /^\s*([A-Za-z][A-Za-z0-9_-]*)\s+([^\s,]+)\s*$/.exec(text);
    if (!match) return { source: 'header', error: error('AUTH_CREDENTIAL_HEADER_MALFORMED', 'Authorization header is malformed.', AuthenticationStatus.CREDENTIALS_MALFORMED) };
    const scheme = match[1].toLowerCase();
    const value = match[2];
    if (Buffer.byteLength(value) > Number(options.maxTokenBytes || this.options.maxTokenBytes)) return { source: 'header', error: error('AUTH_CREDENTIAL_TOO_LARGE', 'Authentication credential is too large.', AuthenticationStatus.CREDENTIALS_MALFORMED, 413) };
    return { source: 'header', type: scheme === 'bearer' ? 'bearer' : scheme, value, scheme, strength: scheme === 'bearer' ? 80 : 70 };
  }
}

export class CookieCredentialExtractor {
  constructor(options = {}) { this.name = 'cookie'; this.options = options; }
  extract(context, options = {}) {
    const req = context.request || context.req || context;
    const header = req?.headers?.cookie;
    if (typeof header !== 'string' || !header) return null;
    const names = uniqueStrings(options.cookieNames || this.options.cookieNames || []);
    if (!names.length) return null;
    const cookies = parseCookies(header);
    const output = [];
    for (const name of names) {
      if (!Object.prototype.hasOwnProperty.call(cookies, name)) continue;
      let value;
      try { value = decodeURIComponent(cookies[name]); }
      catch { return { source: 'cookie', error: error('AUTH_CREDENTIAL_COOKIE_MALFORMED', `Authentication cookie [${name}] is malformed.`, AuthenticationStatus.CREDENTIALS_MALFORMED) }; }
      if (Buffer.byteLength(value) > Number(options.maxTokenBytes || this.options.maxTokenBytes)) return { source: 'cookie', error: error('AUTH_CREDENTIAL_TOO_LARGE', 'Authentication credential is too large.', AuthenticationStatus.CREDENTIALS_MALFORMED, 413) };
      output.push({ source: 'cookie', type: name, value, strength: 60, metadata: { cookieName: name } });
    }
    return output;
  }
}

export class QueryCredentialExtractor {
  constructor(options = {}) { this.name = 'query'; this.options = options; }
  extract(context, options = {}) {
    if (options.allowQueryTokens !== true && this.options.allowQueryTokens !== true) return null;
    const req = context.request || context.req || context;
    if (typeof req?.url !== 'string' || !req.url.includes('?')) return null;
    const names = uniqueStrings(options.queryKeys || options.queryKey || []);
    if (!names.length) return null;
    let url;
    try { url = new URL(req.url, `http://${req.headers?.host || 'localhost'}`); } catch { return null; }
    for (const name of names) {
      const value = url.searchParams.get(name);
      if (value) return { source: 'query', type: name, value, strength: 10, metadata: { queryKey: name } };
    }
    return null;
  }
}

function normalizeCredential(value, fallbackSource) {
  return deepFreeze({ source: String(value.source || fallbackSource), type: String(value.type || 'unknown'), value: value.value, scheme: value.scheme || null, strength: Number(value.strength || 0), metadata: deepFreeze({ ...(value.metadata || {}) }) });
}
function normalizeError(value, source) { return deepFreeze({ source, code: value?.code || 'AUTH_CREDENTIAL_ERROR', message: value?.message || String(value), status: value?.authStatus || AuthenticationStatus.CREDENTIALS_MALFORMED, statusCode: value?.status || 400 }); }
function error(code, message, authStatus, status = 400) { return Object.assign(new Error(message), { code, authStatus, status }); }
function findConflict(credentials) {
  if (credentials.length < 2) return null;
  const unique = new Map();
  for (const credential of credentials) unique.set(`${credential.type}:${String(credential.value)}`, credential);
  if (unique.size <= 1) return null;
  return deepFreeze({ sources: credentials.map((entry) => entry.source), types: credentials.map((entry) => entry.type) });
}
function selectCredential(credentials, policy, expectedType = null) {
  let values = credentials;
  if (expectedType) values = values.filter((entry) => entry.type === expectedType || entry.scheme === expectedType);
  if (!values.length) return null;
  if (policy === 'first-success') return values[0];
  if (policy === 'prefer-explicit') return values.find((entry) => entry.source === 'explicit') || values[0];
  if (policy === 'prefer-strongest' || policy === 'reject') return [...values].sort((a, b) => b.strength - a.strength)[0];
  if (policy === 'header') return values.find((entry) => entry.source === 'header') || values[0];
  if (policy === 'cookie') return values.find((entry) => entry.source === 'cookie') || values[0];
  return values[0];
}
function parseCookies(header) { const output = Object.create(null); for (const part of String(header).split(';')) { const index = part.indexOf('='); if (index <= 0) continue; const key = part.slice(0, index).trim(); if (!key || Object.prototype.hasOwnProperty.call(output, key)) continue; output[key] = part.slice(index + 1).trim(); } return output; }

export default CredentialBroker;
