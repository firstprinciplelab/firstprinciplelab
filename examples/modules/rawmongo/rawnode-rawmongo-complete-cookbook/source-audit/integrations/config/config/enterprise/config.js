'use strict';

const bool = (name, fallback = false) => {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(String(value).trim().toLowerCase());
};

const integer = (name, fallback) => {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) ? value : fallback;
};

export default Object.freeze({
  profile: process.env.RAWNODE_CONFIG_PROFILE || 'compat',
  watch: bool('RAWNODE_CONFIG_WATCH', process.env.NODE_ENV !== 'production'),
  strict: bool('RAWNODE_CONFIG_STRICT', false),
  envOverlay: bool('RAWNODE_CONFIG_ENV_OVERLAY', false),
  envOverlayPrefix: process.env.RAWNODE_CONFIG_ENV_PREFIX || 'RAWNODE__',
  envOverlayDelim: process.env.RAWNODE_CONFIG_ENV_DELIMITER || '__',
  allowSet: bool('RAWNODE_CONFIG_RUNTIME_MUTATION', false),
  validationWorkers: integer('RAWNODE_CONFIG_VALIDATION_WORKERS', 1),
  validationMaxQueued: integer('RAWNODE_CONFIG_VALIDATION_MAX_QUEUED', 128),
  validationTimeoutMs: integer('RAWNODE_CONFIG_VALIDATION_TIMEOUT_MS', 30_000),
  maxConfigBytes: integer('RAWNODE_CONFIG_MAX_BYTES', 32 * 1024 * 1024),
  maxConfigKeys: integer('RAWNODE_CONFIG_MAX_KEYS', 100_000),
  maxConfigDepth: integer('RAWNODE_CONFIG_MAX_DEPTH', 128),
  lastKnownGood: {
    enabled: bool('RAWNODE_CONFIG_LKG_ENABLED', process.env.NODE_ENV === 'production'),
    path: process.env.RAWNODE_CONFIG_LKG_PATH || 'storage/framework/config/last-known-good.json',
    hmacKey: process.env.RAWNODE_CONFIG_LKG_HMAC_KEY || '',
    requireSignature: bool('RAWNODE_CONFIG_LKG_REQUIRE_SIGNATURE', process.env.NODE_ENV === 'production'),
  },
  enterprise: {
    historyLimit: integer('RAWNODE_CONFIG_HISTORY_LIMIT', 64),
    historyMaxBytes: integer('RAWNODE_CONFIG_HISTORY_MAX_BYTES', 64 * 1024 * 1024),
    auditLimit: integer('RAWNODE_CONFIG_AUDIT_LIMIT', 2048),
    auditMaxBytes: integer('RAWNODE_CONFIG_AUDIT_MAX_BYTES', 16 * 1024 * 1024),
    patch: {
      requireSignature: bool('RAWNODE_CONFIG_PATCH_REQUIRE_SIGNATURE', process.env.NODE_ENV === 'production'),
      requireNonce: true,
      requireBaseHash: bool('RAWNODE_CONFIG_PATCH_REQUIRE_BASE_HASH', process.env.NODE_ENV === 'production'),
      requireSequence: bool('RAWNODE_CONFIG_PATCH_REQUIRE_SEQUENCE', false),
      hmacKey: process.env.RAWNODE_CONFIG_PATCH_HMAC_KEY || '',
      publicKey: process.env.RAWNODE_CONFIG_PATCH_PUBLIC_KEY || '',
    },
  },
});
