'use strict';

import path from 'node:path';

const TRUE = new Set(['1', 'true', 'yes', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'off', 'disabled']);
function bool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}
function integer(name, fallback, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  const value = Number(process.env[name]);
  return Number.isFinite(value)
    ? Math.min(maximum, Math.max(minimum, Math.trunc(value)))
    : fallback;
}
function csv(name, fallback = []) {
  const value = process.env[name];
  if (value == null || value === '') return [...fallback];
  return String(value).split(',').map((entry) => entry.trim()).filter(Boolean);
}

const production = process.env.NODE_ENV === 'production';
const root = process.cwd();
const storageRoot = path.resolve(process.env.FPL_FILE_STORAGE_ROOT || path.join(root, 'storage', 'files'));
const quarantineRoot = path.resolve(process.env.FPL_FILE_QUARANTINE_ROOT || path.join(root, 'storage', 'file-quarantine'));
const productionAcknowledged = bool('FPL_FILE_FILESYSTEM_PRODUCTION_ACK', false);

const config = Object.freeze({
  production,
  driver: String(process.env.FPL_FILE_DRIVER || (production ? 'rawmongo' : 'memory')).toLowerCase(),
  storageDriver: String(process.env.FPL_FILE_STORAGE_DRIVER || (production ? 'filesystem' : 'memory')).toLowerCase(),
  requireTransactions: bool('FPL_FILE_REQUIRE_TRANSACTIONS', production),
  allowFilesystemInProduction: productionAcknowledged,
  institutionOrganizationId: String(process.env.FPL_INSTITUTION_ORGANIZATION_ID || 'fpl-main'),
  csrfSecret: process.env.FPL_FILE_CSRF_SECRET || null,
  uploadTokenSecret: process.env.FPL_FILE_UPLOAD_TOKEN_SECRET || null,
  downloadTokenSecret: process.env.FPL_FILE_DOWNLOAD_TOKEN_SECRET || null,
  storage: Object.freeze({
    root: storageRoot,
    quarantineRoot,
    fileMode: 0o600,
    directoryMode: 0o700,
    fsync: bool('FPL_FILE_FSYNC', production),
    productionAcknowledged,
    objectNamespace: process.env.FPL_FILE_OBJECT_NAMESPACE || 'fpl/files',
    objectQuarantineNamespace: process.env.FPL_FILE_OBJECT_QUARANTINE_NAMESPACE || 'fpl/quarantine',
  }),
  upload: Object.freeze({
    maxFileBytes: integer('FPL_FILE_MAX_BYTES', 256 * 1024 * 1024, 1, 4 * 1024 * 1024 * 1024),
    maxFieldBytes: integer('FPL_FILE_MAX_FIELD_BYTES', 64 * 1024, 1, 1024 * 1024),
    maxParts: integer('FPL_FILE_MAX_PARTS', 16, 1, 128),
    intentTtlMs: integer('FPL_FILE_UPLOAD_INTENT_TTL_MS', 30 * 60 * 1000, 60_000),
    claimTtlMs: integer('FPL_FILE_UPLOAD_CLAIM_TTL_MS', 15 * 60 * 1000, 60_000),
  }),
  download: Object.freeze({
    ttlMs: integer('FPL_FILE_DOWNLOAD_TTL_MS', 5 * 60 * 1000, 10_000),
    maxUses: integer('FPL_FILE_DOWNLOAD_MAX_USES', 1, 1, 10),
    recheckBytes: integer('FPL_FILE_DOWNLOAD_RECHECK_BYTES', 4 * 1024 * 1024, 64 * 1024),
    recheckMs: integer('FPL_FILE_DOWNLOAD_RECHECK_MS', 5_000, 100),
  }),
  preview: Object.freeze({
    maxBytes: integer('FPL_FILE_PREVIEW_MAX_BYTES', 8 * 1024 * 1024, 1),
    inlineMimeTypes: Object.freeze(csv('FPL_FILE_INLINE_TYPES', [
      'image/png', 'image/jpeg', 'image/gif', 'image/webp',
      'text/plain', 'text/csv', 'text/markdown', 'application/json',
    ])),
  }),
  typePolicy: Object.freeze({
    allowedMimeTypes: Object.freeze(csv('FPL_FILE_ALLOWED_TYPES', [
      'application/pdf', 'application/json', 'application/zip', 'application/gzip',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'image/png', 'image/jpeg', 'image/gif', 'image/webp',
      'text/plain', 'text/csv', 'text/markdown',
    ])),
    blockedExtensions: Object.freeze(csv('FPL_FILE_BLOCKED_EXTENSIONS', [
      'exe', 'dll', 'com', 'msi', 'bat', 'cmd', 'ps1', 'sh', 'bash', 'zsh',
      'js', 'mjs', 'cjs', 'php', 'phar', 'jar', 'class', 'wasm', 'apk',
      'dmg', 'pkg', 'app', 'html', 'htm', 'svg', 'xml',
    ])),
  }),
  classification: Object.freeze({
    default: String(process.env.FPL_FILE_DEFAULT_CLASSIFICATION || 'CLIENT_CONFIDENTIAL'),
    clientShareable: Object.freeze(csv('FPL_FILE_CLIENT_SHAREABLE_CLASSES', [
      'PUBLIC', 'CLIENT_CONFIDENTIAL',
    ])),
  }),
  scanning: Object.freeze({
    contentPolicy: bool('FPL_FILE_CONTENT_SCAN', true),
    requireMalwareScanner: bool('FPL_FILE_REQUIRE_MALWARE_SCANNER', production),
    clamav: Object.freeze({
      enabled: bool('FPL_FILE_CLAMAV_ENABLED', false),
      socketPath: process.env.FPL_FILE_CLAMAV_SOCKET || null,
      host: process.env.FPL_FILE_CLAMAV_HOST || '127.0.0.1',
      port: integer('FPL_FILE_CLAMAV_PORT', 3310, 1, 65535),
      timeoutMs: integer('FPL_FILE_CLAMAV_TIMEOUT_MS', 120_000, 1_000),
      healthTimeoutMs: integer('FPL_FILE_CLAMAV_HEALTH_TIMEOUT_MS', 2_000, 100),
      maxChunkBytes: integer('FPL_FILE_CLAMAV_CHUNK_BYTES', 64 * 1024, 1024, 1024 * 1024),
    }),
  }),
  worker: Object.freeze({
    autostart: bool('FPL_FILE_WORKER_AUTOSTART', false),
    pollMs: integer('FPL_FILE_WORKER_POLL_MS', 750, 50),
    batchSize: integer('FPL_FILE_WORKER_BATCH_SIZE', 16, 1, 500),
    concurrency: integer('FPL_FILE_WORKER_CONCURRENCY', 4, 1, 64),
    leaseMs: integer('FPL_FILE_WORKER_LEASE_MS', 60_000, 1_000),
    heartbeatMs: integer('FPL_FILE_WORKER_HEARTBEAT_MS', 15_000, 100),
    healthPersistMs: integer('FPL_FILE_WORKER_HEALTH_PERSIST_MS', 10_000, 1_000),
    healthTtlMs: integer('FPL_FILE_WORKER_HEALTH_TTL_MS', 90_000, 10_000),
    maxAttempts: integer('FPL_FILE_WORKER_MAX_ATTEMPTS', 8, 1, 100),
    retryBaseMs: integer('FPL_FILE_WORKER_RETRY_BASE_MS', 1_000, 100),
    retryMaxMs: integer('FPL_FILE_WORKER_RETRY_MAX_MS', 15 * 60 * 1000, 1_000),
  }),
  operations: Object.freeze({
    inventoryLimit: integer('FPL_FILE_INVENTORY_LIMIT', 100_000, 1),
    quarantineMaxAgeMs: integer('FPL_FILE_QUARANTINE_MAX_AGE_MS', 24 * 60 * 60 * 1000, 0),
    capacityWarningPercent: integer('FPL_FILE_CAPACITY_WARNING_PERCENT', 80, 1, 99),
    capacityCriticalPercent: integer('FPL_FILE_CAPACITY_CRITICAL_PERCENT', 90, 2, 100),
    minimumFreeBytes: integer('FPL_FILE_MINIMUM_FREE_BYTES', production ? 5 * 1024 * 1024 * 1024 : 0, 0),
    replayReasonMinimum: integer('FPL_FILE_REPLAY_REASON_MINIMUM', 30, 20, 1000),
    maxReplays: integer('FPL_FILE_MAX_REPLAYS', 3, 1, 100),
  }),
  retention: Object.freeze({
    defaultDays: integer('FPL_FILE_RETENTION_DAYS', 365, 1, 36500),
    deleteBatch: integer('FPL_FILE_RETENTION_BATCH', 100, 1, 10000),
  }),
  collections: Object.freeze({
    assets: process.env.FPL_FILE_ASSETS_COLLECTION || 'fpl_file_assets',
    versions: process.env.FPL_FILE_VERSIONS_COLLECTION || 'fpl_file_versions',
    grants: process.env.FPL_FILE_GRANTS_COLLECTION || 'fpl_file_grants',
    downloadIntents: process.env.FPL_FILE_DOWNLOAD_INTENTS_COLLECTION || 'fpl_file_download_intents',
    acknowledgements: process.env.FPL_FILE_ACKNOWLEDGEMENTS_COLLECTION || 'fpl_file_acknowledgements',
    handoffs: process.env.FPL_STUDIO_HANDOFFS_COLLECTION || 'fpl_studio_handoffs',
    audit: process.env.FPL_FILE_AUDIT_COLLECTION || 'fpl_file_audit',
    outbox: process.env.FPL_FILE_OUTBOX_COLLECTION || 'fpl_file_outbox',
    workers: process.env.FPL_FILE_WORKERS_COLLECTION || 'fpl_file_workers',
    operationsAudit: process.env.FPL_FILE_OPERATIONS_AUDIT_COLLECTION || 'fpl_file_operations_audit',
    storageSnapshots: process.env.FPL_FILE_STORAGE_SNAPSHOTS_COLLECTION || 'fpl_file_storage_snapshots',
  }),
});

if (!['memory', 'filesystem', 'object'].includes(config.storageDriver)) {
  throw new Error(`Unsupported FPL file storage driver '${config.storageDriver}'.`);
}
if (config.worker.heartbeatMs >= config.worker.leaseMs) {
  throw new Error('FPL file worker heartbeat must be shorter than the claim lease.');
}
if (config.operations.capacityWarningPercent >= config.operations.capacityCriticalPercent) {
  throw new Error('FPL file capacity warning threshold must be lower than the critical threshold.');
}

if (production) {
  if (config.driver !== 'rawmongo') throw new Error('Production file metadata persistence must use RawMongo.');
  if (config.storageDriver === 'memory') throw new Error('Production file bytes cannot use the memory store.');
  if (config.storageDriver === 'filesystem' && !config.storage.productionAcknowledged) {
    throw new Error('Production filesystem storage requires FPL_FILE_FILESYSTEM_PRODUCTION_ACK=true and a durable shared volume.');
  }
  if (!config.requireTransactions) throw new Error('Production file metadata authority requires RawMongo transactions.');
  const secrets = [
    ['FPL_FILE_CSRF_SECRET', config.csrfSecret],
    ['FPL_FILE_UPLOAD_TOKEN_SECRET', config.uploadTokenSecret],
    ['FPL_FILE_DOWNLOAD_TOKEN_SECRET', config.downloadTokenSecret],
  ];
  for (const [name, value] of secrets) {
    if (!value || String(value).length < 32) throw new Error(`${name} must contain at least 32 characters in production.`);
  }
  if (new Set(secrets.map(([, value]) => value)).size !== secrets.length) {
    throw new Error('File CSRF, upload-token, and download-token secrets must be purpose-separated.');
  }
  if (config.scanning.requireMalwareScanner && !config.scanning.clamav.enabled) {
    throw new Error('Production file scanning requires an enabled malware scanner.');
  }
}

export default config;
