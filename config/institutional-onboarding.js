

'use strict';

import { createHash } from 'node:crypto';

const TRUE = new Set(['1', 'true', 'yes', 'on', 'enabled']);
const bool = (name, fallback = false) => process.env[name] == null ? fallback : TRUE.has(String(process.env[name]).trim().toLowerCase());
const int = (name, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) => {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= min && value <= max ? value : fallback;
};
const csv = (name, fallback = []) => process.env[name]
  ? String(process.env[name]).split(',').map((value) => value.trim()).filter(Boolean)
  : [...fallback];
const environment = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
const production = ['production', 'prod'].includes(environment);

const developmentRoot = String(
  process.env.FPL_DEVELOPMENT_ROOT_SECRET
  || process.env.APP_KEY
  || 'first-principle-lab-development-only-root',
);
const developmentSecret = (purpose) => createHash('sha256')
  .update(`fpl:onboarding:${purpose}:${developmentRoot}`)
  .digest('base64url');

const invitationSecret = process.env.FPL_INVITATION_TOKEN_SECRET
  || (!production ? developmentSecret('invitation') : undefined);
const csrfSecret = process.env.FPL_ONBOARDING_CSRF_SECRET
  || (!production ? developmentSecret('csrf') : undefined);
const stepUpSecret = process.env.FPL_STEP_UP_RECEIPT_SECRET
  || (!production ? developmentSecret('step-up') : undefined);

const config = Object.freeze({
  enabled: bool('FPL_ONBOARDING_ENABLED', true),
  environment,
  driver: process.env.FPL_ONBOARDING_DRIVER || (production ? 'rawmongo' : 'memory'),
  requireTransactions: bool('FPL_ONBOARDING_REQUIRE_TRANSACTIONS', production),
  invitation: Object.freeze({
    secret: invitationSecret,
    issuer: process.env.FPL_INVITATION_TOKEN_ISSUER || 'first-principle-lab',
    ttlMs: int('FPL_INVITATION_TTL_MS', 7 * 86400000, 60000),
    maxRoles: int('FPL_INVITATION_MAX_ROLES', 12, 1, 64),
    baseUrl: process.env.FPL_INVITATION_BASE_URL || 'http://localhost:3000',
    requireMail: bool('FPL_INVITATION_REQUIRE_MAIL', production),
  }),
  csrf: Object.freeze({
    secret: csrfSecret,
    ttlMs: int('FPL_ONBOARDING_CSRF_TTL_MS', 15 * 60000, 60000),
  }),
  passkey: Object.freeze({
    required: bool('FPL_PASSKEY_REQUIRED', production),
    rpId: process.env.FPL_PASSKEY_RP_ID || 'localhost',
    rpName: process.env.FPL_PASSKEY_RP_NAME || 'First Principle Lab',
    origin: process.env.FPL_PASSKEY_ORIGIN || 'http://localhost:3000',
  }),
  mfa: Object.freeze({ required: bool('FPL_MFA_REQUIRED', production) }),
  stepUp: Object.freeze({
    secret: stepUpSecret,
    challengeTtlMs: int('FPL_STEP_UP_CHALLENGE_TTL_MS', 5 * 60000, 60000),
    receiptTtlMs: int('FPL_STEP_UP_RECEIPT_TTL_MS', 10 * 60000, 60000),
  }),
  governance: Object.freeze({
    highRiskTransitions: Object.freeze(csv('FPL_HIGH_RISK_TRANSITIONS', [
      'approve', 'publish', 'approve_release', 'release',
      'classify_verified', 'classify_refuted', 'classify_inconclusive',
    ])),
  }),
  allowedRoles: Object.freeze(csv('FPL_INVITATION_ALLOWED_ROLES', [])),
  worker: Object.freeze({
    autoStart: bool('FPL_INVITATION_WORKER_AUTOSTART', false),
    pollMs: int('FPL_INVITATION_WORKER_POLL_MS', 1000, 100),
    batchSize: int('FPL_INVITATION_WORKER_BATCH_SIZE', 25, 1, 500),
    leaseMs: int('FPL_INVITATION_WORKER_LEASE_MS', 30000, 1000),
    maxAttempts: int('FPL_INVITATION_MAX_ATTEMPTS', 8, 1, 100),
  }),
  collections: Object.freeze({
    invitations: 'fpl_invitations', assignments: 'fpl_reviewer_assignments',
    conflicts: 'fpl_conflict_declarations', challenges: 'fpl_step_up_challenges',
    receipts: 'fpl_step_up_receipts', audit: 'fpl_onboarding_audit',
    outbox: 'fpl_onboarding_outbox', lifecycle: 'fpl_membership_lifecycle',
  }),
});

if (production) {
  const secrets = [
    ['FPL_INVITATION_TOKEN_SECRET', invitationSecret],
    ['FPL_ONBOARDING_CSRF_SECRET', csrfSecret],
    ['FPL_STEP_UP_RECEIPT_SECRET', stepUpSecret],
  ];
  for (const [name, value] of secrets) {
    if (Buffer.byteLength(String(value || '')) < 32) throw new Error(`${name} must contain at least 32 bytes in production.`);
  }
  if (new Set(secrets.map(([, value]) => String(value))).size !== secrets.length) {
    throw new Error('Invitation, onboarding CSRF, and step-up receipt secrets must be purpose-separated in production.');
  }
  const invitationOrigin = new URL(config.invitation.baseUrl).origin;
  const passkeyOrigin = new URL(config.passkey.origin).origin;
  if (!invitationOrigin.startsWith('https://') || !passkeyOrigin.startsWith('https://')) {
    throw new Error('Production invitation and passkey origins must use HTTPS.');
  }
  if (invitationOrigin !== passkeyOrigin) throw new Error('Invitation and passkey origins must match in production.');
}

export default config;
