'use strict';

import { Guard } from './guard.js';
import { abilityAllows } from '../support.js';
import { AuthPrincipal } from '../identity/principal/AuthPrincipal.js';
import { AuthenticationResult } from '../identity/results/AuthenticationResult.js';
import { AuthenticationStatus } from '../identity/results/AuthenticationStatus.js';

export class TokenGuard extends Guard {
  constructor(name, provider, req, options = {}) {
    super();
    this.name = name;
    this.provider = provider;
    this.req = req;
    this.options = { header: 'authorization', bearerPrefix: 'Bearer ', queryKey: null, maxHeaderBytes: 16 * 1024, maxTokenBytes: 128 * 1024, conflictPolicy: 'reject', ...options };
    this.currentUser = null;
    this.currentPrincipal = null;
    this.currentAccessToken = null;
    this.lastAuthenticationResult = null;
    this.tokenRepository = this.options.tokenRepository || null;
    this.credentialBroker = this.options.credentialBroker || this.options.identity?.credentials || null;
    this.identity = this.options.identity || this.options.identityPlatform || null;
    this._resolved = false;
    this._userPromise = null;
    this._tokenResolved = false;
    this._tokenString = null;
    this._credential = null;
    this._credentialError = null;
  }

  async hasCredentials() { return !!(await this.getTokenFromRequest()); }

  async user() {
    if (this._resolved) return this.currentUser;
    if (this._userPromise) return await this._userPromise;
    this._userPromise = this._resolveUser().finally(() => { this._userPromise = null; });
    return await this._userPromise;
  }

  async _resolveUser() {
    let tokenString;
    try { tokenString = await this.getTokenFromRequest(); }
    catch (error) { this._credentialError = error; this._reject(error.code || 'AUTH_TOKEN_CREDENTIAL_INVALID', error); return null; }
    if (!tokenString) { this._guest(AuthenticationStatus.CREDENTIALS_MISSING); return null; }

    if (this.tokenRepository) {
      const accessToken = await this.tokenRepository.findValid(tokenString, {
        type: this.options.type || 'api',
        requiredAbilities: this.options.requiredAbilities || null,
        req: this.req,
        audience: this.options.audience,
        issuer: this.options.issuer,
        tenantId: this._tenantId(),
        teamId: this._teamId(),
        idleTtl: this.options.idleTtl,
      });
      if (!accessToken) { this._reject('AUTH_TOKEN_INVALID'); return null; }
      const user = await this.provider.retrieveById(accessToken.user_id, this._operationContext());
      if (!user) { this._reject('AUTH_TOKEN_USER_MISSING'); return null; }
      if (accessToken.security_stamp != null) {
        const stamp = user.security_stamp ?? user.securityStamp;
        if (stamp != null && String(stamp) !== String(accessToken.security_stamp)) { this._reject('AUTH_TOKEN_SECURITY_STAMP_MISMATCH'); return null; }
      }
      this.currentAccessToken = accessToken;
      this._accept(user, accessToken);
      return user;
    }

    if (tokenString.includes('|')) {
      const index = tokenString.indexOf('|');
      const id = tokenString.slice(0, index); const value = tokenString.slice(index + 1);
      if (!id || !value) { this._reject('AUTH_TOKEN_MALFORMED'); return null; }
      const user = await this.provider.retrieveByToken(id, value, this.options.type || 'api', this._operationContext());
      if (!user) { this._reject('AUTH_TOKEN_INVALID'); return null; }
      this._accept(user, null);
      return user;
    }

    const user = await this.provider.retrieveByToken(null, tokenString, this.options.type || 'api', this._operationContext());
    if (!user) { this._reject('AUTH_TOKEN_INVALID'); return null; }
    this._accept(user, null);
    return user;
  }

  async token() { return await this.getTokenFromRequest(); }

  tokenCan(abilities) {
    if (!this.currentAccessToken) return false;
    return abilityAllows(this.currentAccessToken.abilities || [], abilities);
  }
  tokenCant(abilities) { return !this.tokenCan(abilities); }

  async getTokenFromRequest() {
    if (this._tokenResolved) return this._tokenString;
    this._tokenResolved = true;
    if (this.credentialBroker) {
      const result = await this.credentialBroker.extract({ req: this.req, request: this.req }, {
        expectedType: ['bearer', this.options.type || 'api'],
        headerName: this.options.header || 'authorization',
        bearerPrefix: this.options.bearerPrefix || 'Bearer ',
        maxHeaderBytes: this.options.maxHeaderBytes,
        maxTokenBytes: this.options.maxTokenBytes,
        allowQueryTokens: this.options.allowQueryToken === true,
        queryKey: this.options.queryKey,
        conflictPolicy: this.options.conflictPolicy || 'reject',
      });
      if (!result.ok) {
        const issue = result.errors?.[0];
        throw Object.assign(new Error(issue?.message || 'Authentication credential is invalid.'), { code: issue?.code || 'AUTH_CREDENTIAL_INVALID', status: issue?.statusCode || 400, authStatus: result.status });
      }
      this._credential = result.selected;
      this._tokenString = result.selected?.value ? String(result.selected.value) : null;
      return this._tokenString;
    }

    const headerName = String(this.options.header || 'authorization').toLowerCase();
    const headerValue = this.req?.headers?.[headerName] ?? this.req?.headers?.[headerName.toUpperCase()];
    if (Array.isArray(headerValue) && headerValue.length !== 1) throw credentialError('AUTH_TOKEN_HEADER_DUPLICATE', 'Duplicate Authorization headers are not allowed.');
    if (headerValue != null) {
      const text = String(Array.isArray(headerValue) ? headerValue[0] : headerValue);
      if (Buffer.byteLength(text) > Number(this.options.maxHeaderBytes)) throw credentialError('AUTH_TOKEN_HEADER_TOO_LARGE', 'Authorization header is too large.', 413);
      const prefix = String(this.options.bearerPrefix || 'Bearer ');
      if (text.slice(0, prefix.length).toLowerCase() !== prefix.toLowerCase()) throw credentialError('AUTH_TOKEN_HEADER_MALFORMED', `Authorization header must use ${prefix.trim()} credentials.`);
      this._tokenString = text.slice(prefix.length).trim() || null;
    }
    if (this._tokenString && Buffer.byteLength(this._tokenString) > Number(this.options.maxTokenBytes)) throw credentialError('AUTH_TOKEN_TOO_LARGE', 'Authentication token is too large.', 413);

    if (!this._tokenString && this.options.queryKey && this.options.allowQueryToken === true && typeof this.req?.url === 'string' && this.req.url.includes('?')) {
      try { const url = new URL(this.req.url, `http://${this.req?.headers?.host || 'localhost'}`); this._tokenString = url.searchParams.get(this.options.queryKey); }
      catch {}
    }
    return this._tokenString;
  }

  async validate() { return (await this.user()) !== null; }
  async principal() { if (!this._resolved) await this.user(); return this.currentPrincipal || AuthPrincipal.guest({ guard: this.name, mechanism: 'token' }); }
  async result() { if (!this._resolved) await this.user(); return this.lastAuthenticationResult || AuthenticationResult.guest({ guard: this.name }); }

  async setUser(user) {
    if (user) this._accept(user, this.currentAccessToken);
    else this._guest(AuthenticationStatus.GUEST);
    return this;
  }

  forgetUser() { this.currentUser = null; this.currentPrincipal = null; this.lastAuthenticationResult = null; this.currentAccessToken = null; this._resolved = false; this._userPromise = null; return this; }

  _accept(user, token) {
    this.currentUser = user;
    this.currentPrincipal = AuthPrincipal.fromUser(user, {
      guard: this.name,
      mechanism: token?.type === 'refresh' ? 'refresh-token' : 'personal-access-token',
      methods: [token?.type === 'refresh' ? 'refresh-token' : 'token'],
      assurance: 'single-factor',
      tenantId: token?.tenant_id ?? this._tenantId(),
      teamId: token?.team_id ?? this._teamId(),
      deviceId: token?.device_id || null,
      tokenId: token?.id || token?._id || null,
      tokenFamilyId: token?.family_id || null,
      issuedAt: token?.created_at || null,
      expiresAt: token?.expires_at || null,
      abilities: token?.abilities || [],
      scopes: token?.scopes || token?.abilities || [],
      securityStamp: token?.security_stamp || null,
      requestId: this.req?.id || this.req?.requestId || null,
      metadata: { tokenType: token?.type || this.options.type || 'api', tokenName: token?.name || null, credentialSource: this._credential?.source || 'header' },
    });
    this.lastAuthenticationResult = AuthenticationResult.authenticated(this.currentPrincipal, { guard: this.name, mechanism: this.currentPrincipal.mechanism });
    this._resolved = true;
    return user;
  }

  _guest(status) { this.currentUser = null; this.currentPrincipal = AuthPrincipal.guest({ guard: this.name, mechanism: 'token' }); this.lastAuthenticationResult = status === AuthenticationStatus.GUEST ? AuthenticationResult.guest({ guard: this.name, principal: this.currentPrincipal }) : AuthenticationResult.failure(status, { guard: this.name, principal: this.currentPrincipal }); this._resolved = true; }
  _reject(code, error = null) { this.currentUser = null; this.currentPrincipal = AuthPrincipal.guest({ guard: this.name, mechanism: 'token' }); this.lastAuthenticationResult = AuthenticationResult.failure(error?.authStatus || AuthenticationStatus.CREDENTIALS_INVALID, { guard: this.name, principal: this.currentPrincipal, code, error }); this._resolved = true; }
  _tenantId() { return this.req?.tenantId ?? this.req?.tenant_id ?? this.req?.tenant?.id ?? null; }
  _teamId() { return this.req?.teamId ?? this.req?.team_id ?? this.req?.team?.id ?? null; }
  _operationContext() { return { req: this.req, request: this.req, signal: this.req?.signal, tenantId: this._tenantId(), teamId: this._teamId(), guard: this.name }; }
}
function credentialError(code, message, status = 400) { return Object.assign(new Error(message), { name: 'AuthCredentialError', code, status, authStatus: AuthenticationStatus.CREDENTIALS_MALFORMED }); }
export default TokenGuard;
