'use strict';

import { AuthPrincipal } from '../principal/AuthPrincipal.js';
import { AuthenticationStatus, AUTHENTICATION_CHALLENGE_STATUSES } from './AuthenticationStatus.js';
import { cloneSafe, deepFreeze, randomId } from '../support.js';

export class AuthenticationResult {
  constructor(input = {}) {
    this.status = String(input.status || (input.principal?.authenticated ? AuthenticationStatus.AUTHENTICATED : AuthenticationStatus.GUEST));
    this.authenticated = input.authenticated ?? this.status === AuthenticationStatus.AUTHENTICATED;
    this.ok = input.ok ?? this.authenticated;
    this.challenge = input.challenge || null;
    this.challengeRequired = input.challengeRequired ?? AUTHENTICATION_CHALLENGE_STATUSES.has(this.status);
    this.principal = input.principal instanceof AuthPrincipal
      ? input.principal
      : input.principal ? new AuthPrincipal(input.principal) : (this.authenticated ? null : AuthPrincipal.guest({ guard: input.guard }));
    this.user = this.principal?.user || null;
    this.guard = input.guard ?? this.principal?.guard ?? null;
    this.mechanism = input.mechanism ?? this.principal?.mechanism ?? null;
    this.reason = input.reason || this.status;
    this.code = input.code || codeForStatus(this.status);
    this.message = input.message || messageForStatus(this.status);
    this.statusCode = Number(input.statusCode || httpStatusForStatus(this.status));
    this.retryAfterMs = Number(input.retryAfterMs || 0);
    this.attemptedGuards = Object.freeze([...(input.attemptedGuards || (this.guard ? [this.guard] : []))]);
    this.timings = deepFreeze({ ...(input.timings || {}) });
    this.decisionId = String(input.decisionId || randomId('auth-decision'));
    this.error = input.error ? safeError(input.error) : null;
    this.metadata = deepFreeze({ ...(input.metadata || {}) });
    this.createdAt = input.createdAt instanceof Date ? input.createdAt : new Date(input.createdAt || Date.now());
    Object.freeze(this);
  }

  static authenticated(principal, input = {}) {
    const value = principal instanceof AuthPrincipal ? principal : new AuthPrincipal(principal || {});
    return new AuthenticationResult({ ...input, status: AuthenticationStatus.AUTHENTICATED, authenticated: true, ok: true, principal: value });
  }

  static guest(input = {}) {
    return new AuthenticationResult({ ...input, status: AuthenticationStatus.GUEST, authenticated: false, ok: false, principal: input.principal || AuthPrincipal.guest(input) });
  }

  static failure(status = AuthenticationStatus.CREDENTIALS_INVALID, input = {}) {
    return new AuthenticationResult({ ...input, status, authenticated: false, ok: false });
  }

  static challenge(status = AuthenticationStatus.STEP_UP_REQUIRED, input = {}) {
    return new AuthenticationResult({ ...input, status, authenticated: false, ok: false, challengeRequired: true });
  }

  legacyUser() { return this.authenticated ? this.user : null; }
  legacyBoolean() { return this.authenticated; }
  is(status) { return this.status === status; }
  requiresChallenge() { return this.challengeRequired; }

  toJSON(options = {}) {
    return {
      ok: this.ok,
      authenticated: this.authenticated,
      status: this.status,
      code: this.code,
      message: this.message,
      statusCode: this.statusCode,
      reason: this.reason,
      guard: this.guard,
      mechanism: this.mechanism,
      challengeRequired: this.challengeRequired,
      challenge: cloneSafe(this.challenge, { redact: true }),
      retryAfterMs: this.retryAfterMs,
      principal: this.principal?.toJSON?.(options.principal || {}) || null,
      attemptedGuards: [...this.attemptedGuards],
      timings: this.timings,
      decisionId: this.decisionId,
      error: this.error,
      metadata: this.metadata,
      createdAt: this.createdAt.toISOString(),
    };
  }
}

function safeError(error) {
  return deepFreeze({
    name: error?.name || 'Error',
    code: error?.code || null,
    message: error?.message || String(error),
    retryable: error?.retryable === true,
  });
}

function codeForStatus(status) { return `AUTH_${String(status).toUpperCase()}`; }
function messageForStatus(status) {
  const map = {
    [AuthenticationStatus.AUTHENTICATED]: 'Authenticated.',
    [AuthenticationStatus.GUEST]: 'Guest.',
    [AuthenticationStatus.CREDENTIALS_MISSING]: 'Authentication credentials are required.',
    [AuthenticationStatus.CREDENTIALS_MALFORMED]: 'Authentication credentials are malformed.',
    [AuthenticationStatus.CREDENTIALS_CONFLICT]: 'Conflicting authentication credentials were presented.',
    [AuthenticationStatus.CREDENTIALS_INVALID]: 'Invalid credentials.',
    [AuthenticationStatus.CREDENTIAL_EXPIRED]: 'The authentication credential has expired.',
    [AuthenticationStatus.CREDENTIAL_REVOKED]: 'The authentication credential has been revoked.',
    [AuthenticationStatus.CREDENTIAL_REUSED]: 'Credential reuse was detected.',
    [AuthenticationStatus.ACCOUNT_DISABLED]: 'The account is disabled.',
    [AuthenticationStatus.ACCOUNT_LOCKED]: 'The account is locked.',
    [AuthenticationStatus.ACCOUNT_SUSPENDED]: 'The account is suspended.',
    [AuthenticationStatus.ACCOUNT_DELETED]: 'The account is unavailable.',
    [AuthenticationStatus.ACCOUNT_UNVERIFIED]: 'Account verification is required.',
    [AuthenticationStatus.PASSWORD_EXPIRED]: 'The password has expired.',
    [AuthenticationStatus.TENANT_DENIED]: 'The account is not available for this tenant.',
    [AuthenticationStatus.MFA_REQUIRED]: 'Multi-factor authentication is required.',
    [AuthenticationStatus.STEP_UP_REQUIRED]: 'Additional authentication is required.',
    [AuthenticationStatus.RISK_DENIED]: 'Authentication was denied by security policy.',
    [AuthenticationStatus.RATE_LIMITED]: 'Too many authentication attempts.',
    [AuthenticationStatus.TIMEOUT]: 'Authentication timed out.',
    [AuthenticationStatus.ABORTED]: 'Authentication was cancelled.',
    [AuthenticationStatus.DEPENDENCY_ERROR]: 'An authentication dependency is unavailable.',
    [AuthenticationStatus.CONFIGURATION_ERROR]: 'Authentication is not configured correctly.',
  };
  return map[status] || 'Authentication failed.';
}
function httpStatusForStatus(status) {
  if (status === AuthenticationStatus.AUTHENTICATED || status === AuthenticationStatus.GUEST) return 200;
  if (status === AuthenticationStatus.RATE_LIMITED) return 429;
  if (status === AuthenticationStatus.ACCOUNT_LOCKED || status === AuthenticationStatus.MFA_REQUIRED || status === AuthenticationStatus.STEP_UP_REQUIRED) return 423;
  if (status === AuthenticationStatus.ACCOUNT_DISABLED || status === AuthenticationStatus.ACCOUNT_SUSPENDED || status === AuthenticationStatus.TENANT_DENIED || status === AuthenticationStatus.RISK_DENIED) return 403;
  if (status === AuthenticationStatus.DEPENDENCY_ERROR || status === AuthenticationStatus.TIMEOUT) return 503;
  if (status === AuthenticationStatus.CONFIGURATION_ERROR || status === AuthenticationStatus.INTERNAL_ERROR) return 500;
  return 401;
}

export default AuthenticationResult;
