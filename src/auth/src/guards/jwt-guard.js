'use strict';

import { Guard } from './guard.js';
import { AuthPrincipal } from '../identity/principal/AuthPrincipal.js';
import { AuthenticationResult } from '../identity/results/AuthenticationResult.js';
import { AuthenticationStatus } from '../identity/results/AuthenticationStatus.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS', 'TRACE']);

/** Stateless JWT guard delegating cryptographic policy to RawNode JwtRuntime. */
export class JwtGuard extends Guard {
  constructor(name, provider, req, options = {}) {
    super();
    this.name = name;
    this.provider = provider || null;
    this.req = req || null;
    this.options = options || {};
    this.identity = this.options.identity || this.options.identityPlatform || null;
    this.credentialBroker = this.options.credentialBroker || this.identity?.credentials || null;
    this.currentUser = null;
    this.currentPrincipal = null;
    this.currentPayload = null;
    this.currentMetadata = null;
    this.lastAuthenticationResult = null;
    this._resolved = false;
    this._userPromise = null;
    this._token = null;
    this._credential = null;
    this._idClaim = this.options.idClaim || this.options.subjectClaim || 'sub';
    this._lookupUser = this.options.lookupUser === true || this.options.lookup === true;
    this._fallbackToPayload = this.options.fallbackToPayload === true;
    this._mapUser = typeof this.options.mapUser === 'function' ? this.options.mapUser : null;
    this._jwtResolver = this.options.jwt || this.options.runtime || null;
    this._verifyBase = { nonBlocking: true, ...(this.options.verify || this.options.verifyOptions || this.options.jwtVerify || {}) };
    this._headerName = String(this.options.tokenHeader || this.options.headerName || 'authorization').toLowerCase();
    this._cookieName = this.options.tokenCookie || this.options.cookieName || null;
    this._bearerPrefix = String(this.options.bearerPrefix || 'Bearer ');
    this._maxHeaderBytes = Number(this.options.maxHeaderBytes || 16 * 1024);
    this._maxTokenBytes = Number(this.options.maxTokenBytes || 64 * 1024);
  }

  token() { return this._token; }
  payload() { return this.currentPayload; }
  metadata() { return this.currentMetadata; }
  async hasCredentials() { try { return !!(await this._extractToken()); } catch { return true; } }

  async user() {
    if (this._resolved) return this.currentUser;
    if (this._userPromise) return await this._userPromise;
    this._userPromise = this._resolveUser().finally(() => { this._userPromise = null; });
    return await this._userPromise;
  }

  async _resolveUser() {
    this.currentUser = null;
    this.currentPrincipal = null;
    this.currentPayload = null;
    this.currentMetadata = null;
    let token;
    try { token = await this._extractToken(); }
    catch (error) { this._reject(statusForError(error), error); return null; }
    this._token = token;
    if (!token) { this._guest(AuthenticationStatus.CREDENTIALS_MISSING); return null; }

    try { await this._enforceCookieCsrf(); }
    catch (error) { this._reject(AuthenticationStatus.CREDENTIALS_INVALID, error); return null; }

    let metadata;
    try { metadata = await this._verify(token); }
    catch (error) {
      if (isJwtAuthError(error)) { this._reject(statusForError(error), error); return null; }
      throw error;
    }
    if (!metadata?.payload) { this._reject(AuthenticationStatus.CREDENTIALS_INVALID); return null; }
    this.currentMetadata = metadata;
    this.currentPayload = metadata.payload;

    let user = null;
    if (this._mapUser) user = (await this._mapUser(metadata.payload, { token, guard: this, metadata })) || null;
    else if (this._lookupUser && this.provider?.retrieveById) {
      const id = claimToString(metadata.payload, this._idClaim);
      if (id !== undefined) user = await this.provider.retrieveById(id, this._operationContext());
      if (!user && !this._fallbackToPayload) { this._reject(AuthenticationStatus.CREDENTIALS_INVALID, null, 'AUTH_JWT_USER_MISSING'); return null; }
    }
    if (!user && this._fallbackToPayload) user = payloadAsUser(metadata.payload, this._idClaim);
    if (!user) { this._reject(AuthenticationStatus.CREDENTIALS_INVALID, null, 'AUTH_JWT_PRINCIPAL_UNRESOLVED'); return null; }

    this.currentUser = user;
    this.currentPrincipal = this._buildPrincipal(user, metadata);
    this.lastAuthenticationResult = AuthenticationResult.authenticated(this.currentPrincipal, {
      guard: this.name,
      mechanism: 'jwt',
      metadata: { algorithm: metadata.algorithm || metadata.header?.alg || null, kid: metadata.kid || metadata.header?.kid || null, credentialSource: this._credential?.source || 'header', hydrated: user !== metadata.payload },
    });
    this._resolved = true;
    return user;
  }

  async validate(credentials = {}) {
    const token = typeof credentials?.token === 'string' ? credentials.token : await this._extractToken();
    if (!token) return false;
    try { return !!(await this._verify(token))?.payload; }
    catch (error) { if (isJwtAuthError(error)) return false; throw error; }
  }

  async principal() { if (!this._resolved) await this.user(); return this.currentPrincipal || AuthPrincipal.guest({ guard: this.name, mechanism: 'jwt' }); }
  async result() { if (!this._resolved) await this.user(); return this.lastAuthenticationResult || AuthenticationResult.guest({ guard: this.name }); }

  async setUser(user) {
    this._resolved = true;
    this._userPromise = null;
    this.currentUser = user || null;
    this.currentPrincipal = user ? AuthPrincipal.fromUser(user, { guard: this.name, mechanism: 'manual', methods: ['manual'] }) : AuthPrincipal.guest({ guard: this.name });
    this.lastAuthenticationResult = user ? AuthenticationResult.authenticated(this.currentPrincipal) : AuthenticationResult.guest({ guard: this.name });
    return this.currentUser;
  }

  forgetUser() { this._resolved = false; this._userPromise = null; this.currentUser = null; this.currentPrincipal = null; this.currentPayload = null; this.currentMetadata = null; this.lastAuthenticationResult = null; this._token = null; this._credential = null; return this; }

  async _extractToken() {
    if (this._token) return this._token;
    if (this.credentialBroker) {
      const cookieNames = this._cookieName ? [this._cookieName] : [];
      const result = await this.credentialBroker.extract({ req: this.req, request: this.req }, {
        expectedType: ['bearer', this._cookieName].filter(Boolean),
        headerName: this._headerName,
        cookieNames,
        maxHeaderBytes: this._maxHeaderBytes,
        maxTokenBytes: this._maxTokenBytes,
        conflictPolicy: this.options.credentialConflict || this.options.conflict || 'reject',
      });
      if (!result.ok) {
        const issue = result.errors?.[0];
        throw Object.assign(new Error(issue?.message || 'JWT credential is invalid.'), { code: issue?.code || 'AUTH_JWT_CREDENTIAL_INVALID', status: issue?.statusCode || 400, authStatus: result.status });
      }
      this._credential = result.selected;
      this._token = result.selected?.value ? String(result.selected.value) : null;
      return this._token;
    }

    const headers = this.req?.headers || {};
    const rawHeader = headers[this._headerName] ?? headers[this._headerName.toUpperCase()];
    const values = rawHeader == null ? [] : (Array.isArray(rawHeader) ? rawHeader : [rawHeader]);
    if (values.length > 1) throw credentialError('AUTH_JWT_HEADER_DUPLICATE', 'Duplicate Authorization headers are not allowed.');
    let headerToken = null;
    if (values.length) {
      const text = String(values[0]);
      if (Buffer.byteLength(text) > this._maxHeaderBytes) throw credentialError('AUTH_JWT_HEADER_TOO_LARGE', 'Authorization header is too large.', 413);
      const match = /^\s*Bearer\s+([^\s,]+)\s*$/i.exec(text);
      if (match) headerToken = match[1];
      else if (this.options.acceptRaw === true) headerToken = text.trim();
      else throw credentialError('AUTH_JWT_HEADER_MALFORMED', 'Authorization header must use Bearer credentials.');
    }
    const cookieToken = this._cookieName ? readCookie(headers.cookie, this._cookieName) : null;
    if (headerToken && cookieToken && headerToken !== cookieToken) {
      const policy = this.options.credentialConflict || this.options.conflict || 'reject';
      if (policy === 'header') this._token = headerToken;
      else if (policy === 'cookie') this._token = cookieToken;
      else throw credentialError('AUTH_JWT_CREDENTIAL_CONFLICT', 'Conflicting JWT credentials were presented.');
    } else this._token = headerToken || cookieToken || null;
    this._credential = this._token ? { source: headerToken ? 'header' : 'cookie', value: this._token } : null;
    if (this._token && Buffer.byteLength(this._token) > this._maxTokenBytes) throw credentialError('AUTH_JWT_TOO_LARGE', 'JWT credential is too large.', 413);
    return this._token;
  }

  async _enforceCookieCsrf() {
    if (this._credential?.source !== 'cookie') return true;
    const method = String(this.req?.method || 'GET').toUpperCase();
    if (SAFE_METHODS.has(method) || this.options.cookieCsrf === false) return true;
    const headerName = String(this.options.csrfHeader || 'x-csrf-token').toLowerCase();
    const cookieName = this.options.csrfCookie || 'rawnode_csrf';
    const header = this.req?.headers?.[headerName];
    const cookie = readCookie(this.req?.headers?.cookie, cookieName);
    if (!header || !cookie || !constantEqual(String(Array.isArray(header) ? header[0] : header), String(cookie))) throw Object.assign(new Error('JWT cookie authentication requires a valid CSRF token.'), { code: 'AUTH_JWT_CSRF_INVALID', status: 403 });
    return true;
  }

  _resolveJwtRuntime() {
    const injected = typeof this._jwtResolver === 'function' ? this._jwtResolver() : this._jwtResolver;
    if (injected?.verify) return injected;
    const app = this.req?.app;
    for (const key of ['jwt.runtime', 'jwt', 'jwt.verifier']) {
      try { const value = app?.resolve?.(key); if (value?.verify || typeof value === 'function') return value; } catch {}
    }
    return null;
  }

  async _verify(token) {
    const runtime = this._resolveJwtRuntime();
    if (!runtime) throw Object.assign(new Error(`JwtGuard [${this.name}] requires the canonical RawNode JwtRuntime.`), { code: 'AUTH_JWT_RUNTIME_MISSING', status: 500 });
    const options = { ...this._verifyBase, returnMetadata: true, complete: true };
    const result = typeof runtime === 'function' ? await runtime(token, options) : await runtime.verify(token, options);
    if (result?.payload !== undefined) return { ...result, algorithm: result.algorithm || result.header?.alg, kid: result.kid || result.header?.kid };
    return { payload: result, header: null, algorithm: null, kid: null, verifiedAt: new Date() };
  }

  _buildPrincipal(user, metadata) {
    const payload = metadata.payload || {};
    const methods = Array.isArray(payload.amr) ? payload.amr : ['jwt'];
    const assurance = payload.acr || (methods.length > 1 ? 'mfa' : 'single-factor');
    const abilities = normalizeScope(payload.scope ?? payload.scopes ?? payload.abilities ?? []);
    return AuthPrincipal.fromUser(user, {
      subjectId: claimToString(payload, this._idClaim),
      guard: this.name,
      mechanism: 'jwt',
      methods,
      assurance,
      tenantId: payload.tenant_id ?? payload.tenantId ?? this.req?.tenantId ?? null,
      teamId: payload.team_id ?? payload.teamId ?? this.req?.teamId ?? null,
      sessionId: payload.sid || null,
      deviceId: payload.device_id ?? payload.deviceId ?? null,
      tokenId: payload.jti || null,
      issuedAt: numericDate(payload.iat),
      expiresAt: numericDate(payload.exp),
      abilities,
      scopes: abilities,
      roles: normalizeScope(payload.roles || []),
      permissions: normalizeScope(payload.permissions || []),
      securityStamp: payload.security_stamp ?? payload.securityStamp ?? null,
      requestId: this.req?.id || this.req?.requestId || null,
      metadata: { claimsOnly: user === payload || user?.sub === payload.sub, algorithm: metadata.algorithm || null, kid: metadata.kid || null },
    });
  }

  _guest(status) { this.currentUser = null; this.currentPrincipal = AuthPrincipal.guest({ guard: this.name, mechanism: 'jwt' }); this.lastAuthenticationResult = AuthenticationResult.failure(status, { guard: this.name, principal: this.currentPrincipal }); this._resolved = true; }
  _reject(status, error = null, code = null) { this.currentUser = null; this.currentPrincipal = AuthPrincipal.guest({ guard: this.name, mechanism: 'jwt' }); this.lastAuthenticationResult = AuthenticationResult.failure(status, { guard: this.name, principal: this.currentPrincipal, code: code || error?.code, error, statusCode: error?.status }); this._resolved = true; }
  _operationContext() { return { req: this.req, request: this.req, signal: this.req?.signal, tenantId: this.req?.tenantId ?? this.req?.tenant_id ?? null, teamId: this.req?.teamId ?? this.req?.team_id ?? null, guard: this.name }; }
}

function readCookie(header, name) { if (typeof header !== 'string' || !name) return null; for (const part of header.split(';')) { const index = part.indexOf('='); if (index < 0) continue; if (part.slice(0, index).trim() !== name) continue; try { return decodeURIComponent(part.slice(index + 1).trim()); } catch { return part.slice(index + 1).trim(); } } return null; }
function claimToString(payload, claim) { const value = payload?.[claim]; return value == null ? undefined : String(value); }
function payloadAsUser(payload, idClaim) { const id = claimToString(payload, idClaim) ?? claimToString(payload, 'sub') ?? claimToString(payload, 'id'); return id !== undefined && payload?.id === undefined ? { id, ...payload } : payload; }
function numericDate(value) { const number = Number(value); return Number.isFinite(number) ? new Date(number * 1000) : null; }
function normalizeScope(value) { if (value == null || value === '') return []; if (Array.isArray(value)) return value.map(String); return String(value).split(/[\s,]+/).filter(Boolean); }
function isJwtAuthError(error) { return !!error && (/JWT|Token|Claim|Key|Signature|Algorithm|Expired|Revoked/i.test(error.name || '') || /jwt|token|claim|signature|algorithm|expired|revoked/i.test(error.code || '')); }
function statusForError(error) { if (/expired/i.test(`${error?.name} ${error?.code}`)) return AuthenticationStatus.CREDENTIAL_EXPIRED; if (/revoked/i.test(`${error?.name} ${error?.code}`)) return AuthenticationStatus.CREDENTIAL_REVOKED; if (error?.authStatus) return error.authStatus; return AuthenticationStatus.CREDENTIALS_INVALID; }
function credentialError(code, message, status = 400) { return Object.assign(new Error(message), { name: 'AuthCredentialError', code, status, authStatus: AuthenticationStatus.CREDENTIALS_MALFORMED }); }
function constantEqual(a, b) { if (a.length !== b.length) return false; let result = 0; for (let index = 0; index < a.length; index++) result |= a.charCodeAt(index) ^ b.charCodeAt(index); return result === 0; }
export default JwtGuard;
