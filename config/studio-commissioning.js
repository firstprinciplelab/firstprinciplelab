'use strict';

import path from 'node:path';

const TRUE = new Set(['1', 'true', 'yes', 'on', 'enabled']);
const bool = (name, fallback = false) => process.env[name] == null
  ? fallback
  : TRUE.has(String(process.env[name]).trim().toLowerCase());
const int = (name, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) => {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= min && value <= max ? value : fallback;
};
const text = (name, fallback = '') => String(process.env[name] || fallback).trim();
const csv = (name, fallback = []) => text(name)
  ? text(name).split(',').map((value) => value.trim()).filter(Boolean)
  : [...fallback];

const root = path.resolve(text('FPL_STUDIO_COMMISSIONING_ROOT', process.cwd()));
const environment = text('APP_ENV', text('NODE_ENV', 'development')).toLowerCase();
const production = ['production', 'prod'].includes(environment);
const mode = text('FPL_STUDIO_COMMISSIONING_MODE', 'preflight').toLowerCase();
if (!['preflight', 'acceptance', 'restart', 'recovery'].includes(mode)) {
  throw new Error(`Unsupported Studio commissioning mode '${mode}'.`);
}

const expectedRoutes = Object.freeze(csv('FPL_STUDIO_COMMISSIONING_ROUTES', [
  'workspace.studio.index',
  'workspace.studio.work-queue',
  'workspace.studio.engagements.create',
  'workspace.studio.engagements.show',
  'workspace.studio.engagements.section',
  'workspace.studio.engagements.transition',
  'client-portal.index',
  'client-portal.engagements.show',
  'client-portal.engagements.section',
  'client-portal.engagements.action',
]));

const expectedCollections = Object.freeze(csv('FPL_STUDIO_COMMISSIONING_COLLECTIONS', [
  'fpl_studio_engagements',
  'fpl_studio_records',
  'fpl_studio_audit',
  'fpl_studio_outbox',
  'fpl_studio_client_projections',
]));

function client(prefix) {
  return Object.freeze({
    email: text(`${prefix}_EMAIL`).toLowerCase(),
    password: text(`${prefix}_PASSWORD`),
    organizationId: text(`${prefix}_ORGANIZATION_ID`),
    engagementId: text(`${prefix}_ENGAGEMENT_ID`),
  });
}

export default Object.freeze({
  mode,
  environment,
  production,
  root,
  baseUrl: text('FPL_STUDIO_COMMISSIONING_BASE_URL', 'http://127.0.0.1:3000').replace(/\/+$/, ''),
  contextModule: text(
    'FPL_STUDIO_COMMISSIONING_CONTEXT_MODULE',
    './bootstrap/studio-commissioning-context.js',
  ),
  reportDirectory: path.resolve(
    root,
    text('FPL_STUDIO_COMMISSIONING_REPORT_DIRECTORY', 'storage/commissioning/studio-client-portal'),
  ),
  timeoutMs: int('FPL_STUDIO_COMMISSIONING_TIMEOUT_MS', 60_000, 1_000, 30 * 60_000),
  processTimeoutMs: int('FPL_STUDIO_COMMISSIONING_PROCESS_TIMEOUT_MS', 120_000, 5_000),
  failFast: bool('FPL_STUDIO_COMMISSIONING_FAIL_FAST', false),
  allowMutations: bool('FPL_STUDIO_COMMISSIONING_ALLOW_MUTATIONS', false),
  allowRestoreDrill: bool('FPL_STUDIO_COMMISSIONING_ALLOW_RESTORE_DRILL', false),
  requireProductionDrivers: bool('FPL_STUDIO_COMMISSIONING_REQUIRE_PRODUCTION_DRIVERS', production),
  runRouteCommands: bool('FPL_STUDIO_COMMISSIONING_RUN_ROUTE_COMMANDS', true),
  institutionOrganizationId: text('FPL_INSTITUTION_ORGANIZATION_ID', 'fpl-main'),
  clientA: client('FPL_STUDIO_CLIENT_A'),
  clientB: client('FPL_STUDIO_CLIENT_B'),
  mutationReason: text(
    'FPL_STUDIO_COMMISSIONING_MUTATION_REASON',
    'Commissioning verifies idempotency, audit, outbox, and optimistic concurrency.',
  ),
  expectedRoutes,
  expectedCollections,
  restart: Object.freeze({
    phase: text('FPL_STUDIO_RESTART_PHASE', 'prepare').toLowerCase(),
    snapshotFile: path.resolve(
      root,
      text('FPL_STUDIO_RESTART_SNAPSHOT', 'storage/commissioning/studio-client-portal-restart.json'),
    ),
  }),
  commands: Object.freeze({
    routeDoctor: text('FPL_STUDIO_ROUTE_DOCTOR', 'node raw route:doctor'),
    routeList: text('FPL_STUDIO_ROUTE_LIST', 'node raw route:list --protocol=http'),
    studioDoctor: text('FPL_STUDIO_DOCTOR_COMMAND', 'node scripts/studio-workflow-doctor.mjs'),
    backup: text('FPL_STUDIO_BACKUP_COMMAND', 'node scripts/institutional-backup.mjs'),
    restore: text('FPL_STUDIO_RESTORE_COMMAND', 'node scripts/institutional-restore.mjs'),
  }),
});
