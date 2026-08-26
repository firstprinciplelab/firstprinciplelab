'use strict';

import { AuthenticationStatus } from '../results/AuthenticationStatus.js';
import { deepFreeze } from '../support.js';

export class AccountEligibilityPolicy {
  constructor(options = {}) {
    this.options = Object.freeze({
      statusField: options.statusField || 'status',
      activeValue: options.activeValue ?? 'active',
      enabledField: options.enabledField || null,
      lockedAtField: options.lockedAtField || 'locked_at',
      lockedUntilField: options.lockedUntilField || 'locked_until',
      suspendedAtField: options.suspendedAtField || 'suspended_at',
      deletedAtField: options.deletedAtField || 'deleted_at',
      softDeletes: options.softDeletes !== false,
      verifiedAtField: options.verifiedAtField || 'email_verified_at',
      requireVerified: options.requireVerified === true,
      passwordChangedAtField: options.passwordChangedAtField || 'password_changed_at',
      passwordMaxAgeMs: Number(options.passwordMaxAgeMs || 0),
      tenantField: options.tenantField || null,
      tenantMembershipField: options.tenantMembershipField || null,
      requiredSecurityStamp: options.requiredSecurityStamp || null,
      securityStampField: options.securityStampField || 'security_stamp',
      custom: Object.freeze([...(options.custom || [])].filter((entry) => typeof entry === 'function')),
    });
  }

  async evaluate(user, context = {}) {
    if (!user) return deny(AuthenticationStatus.CREDENTIALS_INVALID, 'user_missing');
    const o = this.options;
    if (o.softDeletes && truthyDate(user[o.deletedAtField])) return deny(AuthenticationStatus.ACCOUNT_DELETED, 'soft_deleted');
    if (o.enabledField && user[o.enabledField] === false) return deny(AuthenticationStatus.ACCOUNT_DISABLED, 'disabled');
    if (o.statusField && user[o.statusField] != null && o.activeValue != null && String(user[o.statusField]) !== String(o.activeValue)) {
      const status = String(user[o.statusField]).toLowerCase();
      if (status === 'suspended') return deny(AuthenticationStatus.ACCOUNT_SUSPENDED, 'suspended');
      if (status === 'locked') return deny(AuthenticationStatus.ACCOUNT_LOCKED, 'locked');
      if (status !== 'active' && status !== 'enabled') return deny(AuthenticationStatus.ACCOUNT_DISABLED, `status_${status}`);
    }
    if (truthyDate(user[o.suspendedAtField])) return deny(AuthenticationStatus.ACCOUNT_SUSPENDED, 'suspended');
    if (truthyDate(user[o.lockedAtField])) return deny(AuthenticationStatus.ACCOUNT_LOCKED, 'locked');
    const lockedUntil = truthyDate(user[o.lockedUntilField]);
    if (lockedUntil && lockedUntil.getTime() > Date.now()) return deny(AuthenticationStatus.ACCOUNT_LOCKED, 'locked_until', { lockedUntil });
    if (o.requireVerified && !truthyDate(user[o.verifiedAtField])) return deny(AuthenticationStatus.ACCOUNT_UNVERIFIED, 'verification_required', { challenge: { type: 'email-verification' } });
    if (o.passwordMaxAgeMs > 0) {
      const changedAt = truthyDate(user[o.passwordChangedAtField]);
      if (!changedAt || Date.now() - changedAt.getTime() > o.passwordMaxAgeMs) {
        return deny(AuthenticationStatus.PASSWORD_EXPIRED, 'password_expired', { challenge: { type: 'password-change' } });
      }
    }
    const tenantId = context.tenantId ?? context.tenant_id ?? null;
    if (tenantId != null && o.tenantField && user[o.tenantField] != null && String(user[o.tenantField]) !== String(tenantId)) {
      return deny(AuthenticationStatus.TENANT_DENIED, 'tenant_mismatch');
    }
    if (tenantId != null && o.tenantMembershipField && Array.isArray(user[o.tenantMembershipField])) {
      const member = user[o.tenantMembershipField].some((entry) => String(entry?.id ?? entry) === String(tenantId));
      if (!member) return deny(AuthenticationStatus.TENANT_DENIED, 'tenant_membership_missing');
    }
    if (o.requiredSecurityStamp != null && String(user[o.securityStampField] ?? '') !== String(o.requiredSecurityStamp)) {
      return deny(AuthenticationStatus.CREDENTIAL_REVOKED, 'security_stamp_mismatch');
    }
    for (const policy of o.custom) {
      const result = await policy(user, context);
      if (result === false) return deny(AuthenticationStatus.ACCOUNT_DISABLED, 'custom_policy_denied');
      if (result && typeof result === 'object' && result.allowed === false) return deepFreeze({ ...result });
    }
    return deepFreeze({ allowed: true, status: AuthenticationStatus.AUTHENTICATED, reason: 'eligible', challenge: null, metadata: {} });
  }
}

function deny(status, reason, extra = {}) { return deepFreeze({ allowed: false, status, reason, challenge: extra.challenge || null, metadata: { ...extra, challenge: undefined } }); }
function truthyDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export default AccountEligibilityPolicy;
