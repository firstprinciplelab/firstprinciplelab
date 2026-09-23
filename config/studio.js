'use strict';

function boolean(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return /^(1|true|yes|on)$/i.test(String(value));
}

function integer(name, fallback, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  const value = Number(process.env[name]);
  return Number.isFinite(value)
    ? Math.min(maximum, Math.max(minimum, Math.trunc(value)))
    : fallback;
}

const production = process.env.NODE_ENV === 'production';

const config = Object.freeze({
  driver: String(process.env.FPL_STUDIO_DRIVER || (production ? 'rawmongo' : 'memory')).toLowerCase(),
  requireTransactions: boolean('FPL_STUDIO_REQUIRE_TRANSACTIONS', production),
  institutionOrganizationId: String(process.env.FPL_INSTITUTION_ORGANIZATION_ID || 'fpl-main'),
  csrfSecret: process.env.FPL_STUDIO_CSRF_SECRET || null,
  clientPortalCsrfSecret: process.env.FPL_CLIENT_PORTAL_CSRF_SECRET || null,
  clientPortalOrigin: process.env.FPL_CLIENT_PORTAL_ORIGIN || null,
  publicProjectionSecret: process.env.FPL_STUDIO_PROJECTION_SECRET || null,
  developmentActorFallback: boolean('FPL_STUDIO_DEV_OWNER_FALLBACK', !production),
  pageSize: integer('FPL_STUDIO_PAGE_SIZE', 50, 1, 500),
  clientHistoryLimit: integer('FPL_CLIENT_PORTAL_HISTORY_LIMIT', 250, 1, 5_000),
  clientActionMaxBody: integer('FPL_CLIENT_ACTION_MAX_BODY', 10_000, 100, 100_000),
  requireClientActionIdempotency: boolean('FPL_CLIENT_ACTION_REQUIRE_IDEMPOTENCY', true),
  collections: Object.freeze({
    engagements: process.env.FPL_STUDIO_ENGAGEMENTS_COLLECTION || 'fpl_studio_engagements',
    records: process.env.FPL_STUDIO_RECORDS_COLLECTION || 'fpl_studio_records',
    audit: process.env.FPL_STUDIO_AUDIT_COLLECTION || 'fpl_studio_audit',
    outbox: process.env.FPL_STUDIO_OUTBOX_COLLECTION || 'fpl_studio_outbox',
    clientProjections: process.env.FPL_STUDIO_CLIENT_PROJECTIONS_COLLECTION || 'fpl_studio_client_projections',
  }),
});

if (production) {
  if (config.driver !== 'rawmongo') {
    throw new Error('Production Studio persistence must use RawMongo.');
  }
  if (!config.requireTransactions) {
    throw new Error('Production Studio authority requires RawMongo transactions.');
  }
  for (const [name, value] of [
    ['FPL_STUDIO_CSRF_SECRET', config.csrfSecret],
    ['FPL_CLIENT_PORTAL_CSRF_SECRET', config.clientPortalCsrfSecret],
    ['FPL_STUDIO_PROJECTION_SECRET', config.publicProjectionSecret],
  ]) {
    if (!value || String(value).length < 32) {
      throw new Error(`${name} must contain at least 32 characters in production.`);
    }
  }
  if (config.csrfSecret === config.clientPortalCsrfSecret) {
    throw new Error('Studio and Client Portal CSRF secrets must be purpose-separated.');
  }
  if (config.clientPortalCsrfSecret === config.publicProjectionSecret) {
    throw new Error('Client Portal CSRF and projection secrets must be purpose-separated.');
  }
  if (config.developmentActorFallback) {
    throw new Error('The Studio development actor fallback is forbidden in production.');
  }
}

export default config;
