'use strict';

import path from 'node:path';

function bool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return /^(1|true|yes|on|enabled)$/i.test(String(value).trim());
}
function integer(name, fallback, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? Math.min(maximum, Math.max(minimum, Math.trunc(value))) : fallback;
}

const root = path.resolve(process.env.FPL_FILE_COMMISSIONING_ROOT || process.cwd());
const environment = String(process.env.NODE_ENV || 'development').trim().toLowerCase();
const mode = String(process.env.FPL_FILE_COMMISSIONING_MODE || 'preflight').trim().toLowerCase();
if (!['preflight', 'acceptance', 'crash', 'recovery'].includes(mode)) {
  throw new Error(`Unsupported FPL file commissioning mode '${mode}'.`);
}

const config = Object.freeze({
  root,
  environment,
  production: environment === 'production' || environment === 'prod',
  mode,
  contextModule: process.env.FPL_FILE_COMMISSIONING_CONTEXT_MODULE
    || path.join(root, 'bootstrap', 'file-commissioning-context.js'),
  reportDirectory: path.resolve(
    process.env.FPL_FILE_COMMISSIONING_REPORT_DIR
      || path.join(root, 'storage', 'commissioning', 'files'),
  ),
  timeoutMs: integer('FPL_FILE_COMMISSIONING_TIMEOUT_MS', 120_000, 1_000),
  failFast: bool('FPL_FILE_COMMISSIONING_FAIL_FAST', false),
  allowMutations: bool('FPL_FILE_COMMISSIONING_ALLOW_MUTATIONS', false),
  allowRestoreDrill: bool('FPL_FILE_COMMISSIONING_ALLOW_RESTORE_DRILL', false),
  allowCrashProbe: bool('FPL_FILE_COMMISSIONING_ALLOW_CRASH_PROBE', false),
  crashProbeIsolated: bool('FPL_FILE_CRASH_PROBE_ISOLATED', false),
  streamingBytes: integer('FPL_FILE_COMMISSIONING_STREAM_BYTES', 256 * 1024 * 1024, 1),
  streamingChunkBytes: integer('FPL_FILE_COMMISSIONING_CHUNK_BYTES', 256 * 1024, 4 * 1024),
  maximumEventLoopP99Ms: integer('FPL_FILE_COMMISSIONING_EVENT_LOOP_P99_MS', 50, 1),
  clientAssetId: String(process.env.FPL_FILE_CLIENT_ASSET_ID || '').trim(),
  clientAOrganizationId: String(process.env.FPL_FILE_CLIENT_A_ORGANIZATION_ID || '').trim(),
  clientBOrganizationId: String(process.env.FPL_FILE_CLIENT_B_ORGANIZATION_ID || '').trim(),
  handoffId: String(process.env.FPL_FILE_HANDOFF_ID || '').trim(),
  recoveryEvidencePath: process.env.FPL_FILE_RECOVERY_EVIDENCE_PATH
    ? path.resolve(process.env.FPL_FILE_RECOVERY_EVIDENCE_PATH)
    : null,
});

export default config;
