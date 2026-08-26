'use strict';

import { authId, safeUser } from '../../contracts/authenticatable.js';
import { deepFreeze, normalizeIdentifier, uniqueStrings } from '../support.js';

export class AuthPrincipal {
  constructor(input = {}) {
    const user = input.user ?? null;
    const subjectId = normalizeIdentifier(input.subjectId ?? input.sub ?? authId(user));
    const actor = input.actor || input.impersonator || null;
    const actorId = normalizeIdentifier(input.actorId ?? authId(actor));

    this.authenticated = input.authenticated !== false && subjectId !== null;
    this.subjectId = subjectId;
    this.subjectType = String(input.subjectType || input.type || (user ? user.constructor?.name || 'User' : 'guest'));
    this.user = user;
    this.guard = input.guard == null ? null : String(input.guard);
    this.mechanism = input.mechanism == null ? null : String(input.mechanism);
    this.tenantId = normalizeIdentifier(input.tenantId ?? input.tenant_id);
    this.teamId = normalizeIdentifier(input.teamId ?? input.team_id);
    this.sessionId = normalizeIdentifier(input.sessionId ?? input.session_id);
    this.deviceId = normalizeIdentifier(input.deviceId ?? input.device_id);
    this.tokenId = normalizeIdentifier(input.tokenId ?? input.token_id);
    this.tokenFamilyId = normalizeIdentifier(input.tokenFamilyId ?? input.token_family_id);
    this.authenticatedAt = normalizeDate(input.authenticatedAt) || new Date();
    this.issuedAt = normalizeDate(input.issuedAt);
    this.expiresAt = normalizeDate(input.expiresAt);
    this.methods = uniqueStrings(input.methods || input.amr || (this.mechanism ? [this.mechanism] : []));
    this.assurance = normalizeAssurance(input.assurance ?? input.authLevel ?? input.acr);
    this.abilities = uniqueStrings(input.abilities || input.scopes || []);
    this.scopes = uniqueStrings(input.scopes || input.abilities || []);
    this.roles = uniqueStrings(input.roles || []);
    this.permissions = uniqueStrings(input.permissions || []);
    this.actor = actor;
    this.actorId = actorId;
    this.impersonating = actorId !== null && actorId !== subjectId;
    this.securityStamp = input.securityStamp == null ? null : String(input.securityStamp);
    this.risk = input.risk && typeof input.risk === 'object' ? deepFreeze({ ...input.risk }) : null;
    this.requestId = normalizeIdentifier(input.requestId ?? input.request_id);
    this.correlationId = normalizeIdentifier(input.correlationId ?? input.correlation_id);
    this.metadata = deepFreeze({ ...(input.metadata || {}) });
    Object.freeze(this);
  }

  static guest(input = {}) {
    return new AuthPrincipal({ ...input, authenticated: false, subjectId: null, user: null, assurance: 0, methods: [] });
  }

  static fromUser(user, input = {}) {
    return new AuthPrincipal({ ...input, user, subjectId: input.subjectId ?? authId(user), authenticated: !!user });
  }

  isGuest() { return !this.authenticated; }
  isAuthenticated() { return this.authenticated; }
  isImpersonating() { return this.impersonating; }
  hasMethod(method) { return this.methods.includes(String(method)); }
  hasAssurance(minimum) { return this.assurance.level >= normalizeAssurance(minimum).level; }
  can(ability) { return abilityMatches(this.abilities, ability); }

  toJSON(options = {}) {
    return {
      authenticated: this.authenticated,
      subjectId: this.subjectId,
      subjectType: this.subjectType,
      user: options.includeUser === false ? undefined : safeUser(this.user, options.user || {}),
      guard: this.guard,
      mechanism: this.mechanism,
      tenantId: this.tenantId,
      teamId: this.teamId,
      sessionId: options.includeSessionId === true ? this.sessionId : null,
      deviceId: this.deviceId,
      tokenId: options.includeTokenId === true ? this.tokenId : null,
      tokenFamilyId: options.includeTokenId === true ? this.tokenFamilyId : null,
      authenticatedAt: this.authenticatedAt?.toISOString?.() || null,
      issuedAt: this.issuedAt?.toISOString?.() || null,
      expiresAt: this.expiresAt?.toISOString?.() || null,
      methods: [...this.methods],
      assurance: { ...this.assurance },
      abilities: [...this.abilities],
      scopes: [...this.scopes],
      roles: [...this.roles],
      permissions: [...this.permissions],
      actorId: this.actorId,
      impersonating: this.impersonating,
      securityStamp: options.includeSecurityStamp === true ? this.securityStamp : null,
      risk: this.risk,
      requestId: this.requestId,
      correlationId: this.correlationId,
      metadata: this.metadata,
    };
  }
}

function normalizeDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function normalizeAssurance(value) {
  if (value && typeof value === 'object') {
    const level = Number(value.level ?? value.value ?? 0);
    return Object.freeze({ level: Number.isFinite(level) ? level : 0, name: String(value.name || assuranceName(level)) });
  }
  const level = typeof value === 'string' ? assuranceValue(value) : Number(value || 0);
  return Object.freeze({ level: Number.isFinite(level) ? level : 0, name: assuranceName(level) });
}

function assuranceValue(value) {
  const normalized = String(value).toLowerCase();
  return normalized === 'hardware' ? 4
    : normalized === 'phishing-resistant' || normalized === 'phishing_resistant' ? 3
      : normalized === 'mfa' || normalized === 'multi-factor' ? 2
        : normalized === 'single-factor' || normalized === 'single_factor' ? 1 : 0;
}
function assuranceName(level) {
  return level >= 4 ? 'hardware'
    : level >= 3 ? 'phishing-resistant'
      : level >= 2 ? 'mfa'
        : level >= 1 ? 'single-factor' : 'anonymous';
}

function abilityMatches(granted, required) {
  const list = Array.isArray(granted) ? granted : [];
  const target = String(required || '');
  if (!target) return false;
  if (list.includes('*') || list.includes(target)) return true;
  const segments = target.split('.');
  for (const candidate of list) {
    const parts = String(candidate).split('.');
    let matched = true;
    for (let index = 0; index < Math.max(parts.length, segments.length); index++) {
      const part = parts[index];
      if (part === '**') return true;
      if (part === '*' || part === segments[index]) continue;
      matched = false;
      break;
    }
    if (matched && parts.length === segments.length) return true;
  }
  return false;
}

export default AuthPrincipal;
