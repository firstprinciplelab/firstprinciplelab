'use strict';

const TRUE = new Set(['1', 'true', 'yes', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'off', 'disabled']);
const environment = String(
  process.env.APP_ENV || process.env.NODE_ENV || 'development',
).trim().toLowerCase();
const production = ['production', 'prod'].includes(environment);

function string(name, fallback = undefined) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return String(value).trim() || fallback;
}

function bool(name, fallback = false) {
  const value = string(name);
  if (value == null) return fallback;
  const normalized = value.toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function integer(name, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= min && value <= max
    ? value
    : fallback;
}

export default Object.freeze({
  enabled: bool('RESEARCH_WORKFLOW_ENABLED', true),
  environment,
  production,
  driver: string(
    'RESEARCH_WORKFLOW_DRIVER',
    string('WORKFLOW_DRIVER', production ? 'rawmongo' : 'memory'),
  ),
  organizationId: string(
    'RESEARCH_WORKFLOW_ORGANIZATION_ID',
    string('WORKFLOW_ORGANIZATION_ID', 'first-principle-lab'),
  ),

  developmentOwnerFallback: bool(
    'RESEARCH_WORKFLOW_DEV_OWNER_FALLBACK',
    bool('WORKFLOW_DEV_OWNER_FALLBACK', !production),
  ),
  developmentOwnerId: string(
    'RESEARCH_WORKFLOW_DEV_OWNER_ID',
    string('WORKFLOW_DEV_OWNER_ID', 'ericson-weah'),
  ),
  developmentOwnerName: string(
    'RESEARCH_WORKFLOW_DEV_OWNER_NAME',
    string('WORKFLOW_DEV_OWNER_NAME', 'Ericson Weah'),
  ),
  allowDevelopmentSeparationOverride: bool(
    'RESEARCH_WORKFLOW_DEV_SEPARATION_OF_DUTY_OVERRIDE',
    bool('WORKFLOW_DEV_SEPARATION_OF_DUTY_OVERRIDE', !production),
  ),

  csrf: Object.freeze({
    secret: string(
      'RESEARCH_WORKFLOW_CSRF_SECRET',
      string('WORKFLOW_CSRF_SECRET'),
    ),
    ttlMs: integer(
      'RESEARCH_WORKFLOW_CSRF_TTL_MS',
      integer('WORKFLOW_CSRF_TTL_MS', 2 * 60 * 60 * 1000, 60_000),
      60_000,
    ),
  }),

  projection: Object.freeze({
    secret: string(
      'RESEARCH_WORKFLOW_PROJECTION_SECRET',
      string('WORKFLOW_PROJECTION_SECRET'),
    ),
  }),

  persistence: Object.freeze({
    requireTransactions: bool(
      'RESEARCH_WORKFLOW_REQUIRE_TRANSACTIONS',
      bool('WORKFLOW_REQUIRE_TRANSACTIONS', production),
    ),
    collections: Object.freeze({
      definitions: string('WORKFLOW_DEFINITIONS_COLLECTION', 'workflow_definitions'),
      instances: string('WORKFLOW_INSTANCES_COLLECTION', 'workflow_instances'),
      transitions: string('WORKFLOW_TRANSITIONS_COLLECTION', 'workflow_transitions'),
      tasks: string('WORKFLOW_TASKS_COLLECTION', 'workflow_tasks'),
      reviews: string('WORKFLOW_REVIEWS_COLLECTION', 'workflow_reviews'),
      decisions: string('WORKFLOW_DECISIONS_COLLECTION', 'workflow_decisions'),
      approvals: string('WORKFLOW_APPROVALS_COLLECTION', 'workflow_approvals'),
      audit: string('WORKFLOW_AUDIT_COLLECTION', 'workflow_audit'),
      outbox: string('WORKFLOW_OUTBOX_COLLECTION', 'workflow_outbox'),
      projections: string('WORKFLOW_PROJECTIONS_COLLECTION', 'workflow_public_projections'),
      idempotency: string('WORKFLOW_IDEMPOTENCY_COLLECTION', 'workflow_idempotency'),
    }),
  }),

  workspace: Object.freeze({
    title: string(
      'RESEARCH_WORKFLOW_WORKSPACE_TITLE',
      'Research Finding Verification Workspace',
    ),
    defaultProjectId: string(
      'RESEARCH_WORKFLOW_DEFAULT_PROJECT',
      'fpl-rp-2026-001',
    ),
    defaultFindingId: string(
      'RESEARCH_WORKFLOW_DEFAULT_FINDING',
      'fpl-fd-2026-001',
    ),
  }),
});
