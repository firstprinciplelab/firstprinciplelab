'use strict';

export const AuthenticationStatus = Object.freeze({
  AUTHENTICATED: 'authenticated',
  GUEST: 'guest',
  CREDENTIALS_MISSING: 'credentials_missing',
  CREDENTIALS_MALFORMED: 'credentials_malformed',
  CREDENTIALS_CONFLICT: 'credentials_conflict',
  CREDENTIALS_INVALID: 'credentials_invalid',
  CREDENTIAL_EXPIRED: 'credential_expired',
  CREDENTIAL_REVOKED: 'credential_revoked',
  CREDENTIAL_REUSED: 'credential_reused',
  ACCOUNT_DISABLED: 'account_disabled',
  ACCOUNT_LOCKED: 'account_locked',
  ACCOUNT_SUSPENDED: 'account_suspended',
  ACCOUNT_DELETED: 'account_deleted',
  ACCOUNT_UNVERIFIED: 'account_unverified',
  PASSWORD_EXPIRED: 'password_expired',
  TENANT_DENIED: 'tenant_denied',
  MFA_REQUIRED: 'mfa_required',
  STEP_UP_REQUIRED: 'step_up_required',
  RISK_DENIED: 'risk_denied',
  RATE_LIMITED: 'rate_limited',
  TIMEOUT: 'timeout',
  ABORTED: 'aborted',
  DEPENDENCY_ERROR: 'dependency_error',
  CONFIGURATION_ERROR: 'configuration_error',
  INTERNAL_ERROR: 'internal_error',
});

export const AUTHENTICATION_SUCCESS_STATUSES = Object.freeze(new Set([
  AuthenticationStatus.AUTHENTICATED,
]));

export const AUTHENTICATION_CHALLENGE_STATUSES = Object.freeze(new Set([
  AuthenticationStatus.MFA_REQUIRED,
  AuthenticationStatus.STEP_UP_REQUIRED,
  AuthenticationStatus.ACCOUNT_UNVERIFIED,
]));

export default AuthenticationStatus;
