'use strict';

const production = String(process.env.NODE_ENV || '').trim().toLowerCase() === 'production';

function bool(name, fallback) {
  const raw = process.env[name];
  if (raw == null || raw === '') return fallback;
  return /^(1|true|yes|on)$/i.test(String(raw).trim());
}

function integer(name, fallback, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const value = Number.parseInt(process.env[name] ?? '', 10);
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function text(name, fallback) {
  const value = String(process.env[name] ?? '').trim();
  return value || fallback;
}

export default Object.freeze({
  production,
  driver: text('FPL_IDENTITY_DRIVER', production ? 'rawmongo' : 'memory'),
  organization: Object.freeze({
    id: text('FPL_ORGANIZATION_ID', 'fpl-org-0001'),
    slug: text('FPL_ORGANIZATION_SLUG', 'first-principle-lab'),
    name: text('FPL_ORGANIZATION_NAME', 'First Principle Lab'),
    status: text('FPL_ORGANIZATION_STATUS', 'ACTIVE'),
  }),
  session: Object.freeze({
    key: text('FPL_IDENTITY_SESSION_KEY', 'fpl.identity'),
    recentAuthenticationSeconds: integer('FPL_RECENT_AUTH_SECONDS', 900, { min: 60, max: 86400 }),
    absoluteSeconds: integer('FPL_SESSION_ABSOLUTE_SECONDS', 43200, { min: 900, max: 2592000 }),
    inactivitySeconds: integer('FPL_SESSION_INACTIVITY_SECONDS', 3600, { min: 300, max: 604800 }),
  }),
  security: Object.freeze({
    requireRawNodeAuth: bool('FPL_REQUIRE_RAWNODE_AUTH', production),
    requireRawNodeAccess: bool('FPL_REQUIRE_RAWNODE_ACCESS', production),
    requireRawNodeHash: bool('FPL_REQUIRE_RAWNODE_HASH', true),
    allowOwnerGovernanceException: bool('FPL_ALLOW_OWNER_GOVERNANCE_EXCEPTION', true),
    governanceExceptionSeconds: integer('FPL_GOVERNANCE_EXCEPTION_SECONDS', 600, { min: 60, max: 3600 }),
    minimumPasswordLength: integer('FPL_MINIMUM_PASSWORD_LENGTH', 14, { min: 12, max: 128 }),
  }),
  bootstrap: Object.freeze({
    allowOwnerBootstrap: bool('FPL_ALLOW_OWNER_BOOTSTRAP', !production),
  }),
  projections: Object.freeze({
    directory: text('FPL_PUBLIC_PROJECTION_DIRECTORY', 'storage/projections/publications'),
    secret: text('FPL_PUBLIC_PROJECTION_SECRET', ''),
    requireSignature: bool('FPL_REQUIRE_PROJECTION_SIGNATURE', production),
  }),
  backup: Object.freeze({
    directory: text('FPL_BACKUP_DIRECTORY', 'storage/backups/institutional'),
  }),
  collections: Object.freeze({
    people: text('FPL_PEOPLE_COLLECTION', 'fpl_people'),
    accounts: text('FPL_ACCOUNTS_COLLECTION', 'fpl_user_accounts'),
    organizations: text('FPL_ORGANIZATIONS_COLLECTION', 'fpl_organizations'),
    memberships: text('FPL_MEMBERSHIPS_COLLECTION', 'fpl_organization_memberships'),
    sessions: text('FPL_IDENTITY_SESSIONS_COLLECTION', 'fpl_identity_sessions'),
    governanceExceptions: text('FPL_GOVERNANCE_EXCEPTIONS_COLLECTION', 'fpl_governance_exceptions'),
    audit: text('FPL_IDENTITY_AUDIT_COLLECTION', 'fpl_identity_audit'),
    outbox: text('FPL_IDENTITY_OUTBOX_COLLECTION', 'fpl_identity_outbox'),
    projections: text('FPL_PROJECTION_MANIFESTS_COLLECTION', 'fpl_publication_projection_manifests'),
  }),
});
