'use strict';

import path from 'node:path';

function bool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return /^(1|true|yes|on)$/i.test(String(value).trim());
}

function integer(name, fallback, minimum = 0) {
  const value = Number.parseInt(process.env[name] || '', 10);
  return Number.isFinite(value) && value >= minimum ? value : fallback;
}

function list(name, fallback = []) {
  const value = process.env[name];
  if (!value) return Object.freeze([...fallback]);
  return Object.freeze(
    value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  );
}

const root = process.cwd();

const configuration = {
  strict: bool('FPL_COMMISSIONING_STRICT', process.env.NODE_ENV === 'production'),
  requireProductionEnvironment: bool('FPL_COMMISSIONING_REQUIRE_PRODUCTION', false),
  requireRawMongo: bool('FPL_COMMISSIONING_REQUIRE_RAWMONGO', process.env.NODE_ENV === 'production'),
  requireHttpAcceptance: bool('FPL_COMMISSIONING_REQUIRE_HTTP', false),
  requireRestartProof: bool('FPL_COMMISSIONING_REQUIRE_RESTART', process.env.NODE_ENV === 'production'),
  requireRecoveryProof: bool('FPL_COMMISSIONING_REQUIRE_RECOVERY', process.env.NODE_ENV === 'production'),
  reportDirectory: path.resolve(
    root,
    process.env.FPL_COMMISSIONING_REPORT_DIR || 'storage/commissioning',
  ),
  checkpointDirectory: path.resolve(
    root,
    process.env.FPL_COMMISSIONING_CHECKPOINT_DIR || 'storage/commissioning/checkpoints',
  ),
  baseUrl: String(process.env.FPL_COMMISSIONING_BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, ''),
  ownerEmail: String(process.env.FPL_COMMISSIONING_OWNER_EMAIL || '').trim().toLowerCase(),
  contextModule: String(
    process.env.FPL_IDENTITY_CONTEXT_MODULE || './bootstrap/institutional-context.js',
  ).trim(),
  applicationModule: String(process.env.FPL_APPLICATION_MODULE || '').trim(),
  requestTimeoutMs: integer('FPL_COMMISSIONING_HTTP_TIMEOUT_MS', 15_000, 1_000),
  secretMinimumBytes: integer('FPL_COMMISSIONING_SECRET_MIN_BYTES', 32, 16),
  acceptedEnvironments: list('FPL_COMMISSIONING_ACCEPTED_ENVIRONMENTS', ['staging', 'production']),
  criticalCollections: list('FPL_COMMISSIONING_CRITICAL_COLLECTIONS', []),
  workflowSubjectId: String(
    process.env.FPL_COMMISSIONING_WORKFLOW_SUBJECT_ID || 'FPL-TR-2026-001',
  ).trim(),
  workflowInstanceId: String(process.env.FPL_COMMISSIONING_WORKFLOW_INSTANCE_ID || '').trim(),
  backupFile: String(process.env.FPL_COMMISSIONING_BACKUP_FILE || '').trim(),
  restoreContextModule: String(process.env.FPL_COMMISSIONING_RESTORE_CONTEXT_MODULE || '').trim(),
};

export default Object.freeze(configuration);
