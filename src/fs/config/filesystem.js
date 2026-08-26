'use strict';

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled']);
const production = ['production', 'prod'].includes(String(process.env.APP_ENV || process.env.NODE_ENV || '').toLowerCase());

function bool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function int(name, fallback, minimum = 0) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= minimum ? value : fallback;
}

function csv(name, fallback = []) {
  const value = process.env[name];
  return value == null || value === ''
    ? [...fallback]
    : String(value).split(',').map((entry) => entry.trim()).filter(Boolean);
}

const enabled = (name) => {
  const value = process.env[name];
  if (value === undefined || value === null || value === '') return false;
  return !FALSE.has(String(value).trim().toLowerCase());
};

export const links = {
  storage: {
    enabled: process.env.FS_LINK_STORAGE_ENABLED !== 'false',

    // Source directory where uploads are written by RNFS public disk:
    //   public://public/products/image.jpg -> ./public/storage/products/image.jpg
    source: process.env.FS_LINK_STORAGE_SOURCE || process.env.FS_PUBLIC_ROOT || 'public/storage',

    // Browser-facing assets mount:
    //   ./public/assets/images/products/image.jpg -> /assets/images/products/image.jpg
    target: process.env.FS_LINK_STORAGE_TARGET || 'public/assets/images',
    url: process.env.FS_LINK_STORAGE_URL || '/assets/images',

    // Symlinks are zero-copy. The explicit copy fallback supports hosts where
    // symlink creation is denied. The link command validates both paths first.
    strategy: process.env.FS_LINK_STRATEGY || 'symlink',
    relative: process.env.FS_LINK_RELATIVE !== 'false',
    copyOnUnsupported: process.env.FS_LINK_COPY_ON_UNSUPPORTED !== 'false',
    createSource: process.env.FS_LINK_CREATE_SOURCE !== 'false',
    required: true,
  },
};

export default {
  enabled: process.env.FS_ENABLED !== 'false',
  default: process.env.FS_DEFAULT_DISK || process.env.FILESYSTEM_DISK || 'local',
  compatibility: {
    profile: process.env.FS_PROFILE || (production ? 'production' : 'compat'),
  },

  failFast: process.env.FS_FAIL_FAST
    ? bool('FS_FAIL_FAST', production)
    : production,
  strictConfig: bool('FS_STRICT_CONFIG', false),
  autoDisableIncompleteMounts: bool('FS_AUTO_DISABLE_INCOMPLETE_MOUNTS', true),
  bootTimeoutMs: int('FS_BOOT_TIMEOUT_MS', 15_000, 1),
  closeTimeoutMs: int('FS_CLOSE_TIMEOUT_MS', 10_000, 1),

  execution: {
    maxConcurrent: int('FS_MAX_CONCURRENT', 64, 1),
    maxQueued: int('FS_MAX_QUEUED', 2_048, 0),
    maxInFlightBytes: process.env.FS_MAX_INFLIGHT_BYTES || '512mb',
    maxQueuedBytes: process.env.FS_MAX_QUEUED_BYTES || '2gb',
    defaultTimeoutMs: int('FS_OPERATION_TIMEOUT_MS', 30_000, 0),
    historyLimit: int('FS_OPERATION_HISTORY', 2_048, 0),
    closeTimeoutMs: int('FS_EXECUTOR_CLOSE_TIMEOUT_MS', 10_000, 1),
  },

  audit: {
    enabled: process.env.FS_AUDIT !== 'false',
    dir: process.env.FS_AUDIT_DIR || './storage/logs/rnfs',
    maxQueued: int('FS_AUDIT_MAX_QUEUED', 4_096, 1),
    maxQueuedBytes: process.env.FS_AUDIT_MAX_QUEUED_BYTES || '16mb',
    maxEventBytes: process.env.FS_AUDIT_MAX_EVENT_BYTES || '64kb',
    overflow: process.env.FS_AUDIT_OVERFLOW || (production ? 'reject' : 'drop-oldest'),
    fsync: bool('FS_AUDIT_FSYNC', production),
    failurePolicy: process.env.FS_AUDIT_FAILURE_POLICY || (production ? 'error' : 'log'),
  },

  limits: {
    maxBytes: process.env.FS_MAX_BYTES || 0,
    maxPathBytes: int('FS_MAX_PATH_BYTES', 4_096, 1),
    maxPathDepth: int('FS_MAX_PATH_DEPTH', 256, 1),
    maxSegmentBytes: int('FS_MAX_SEGMENT_BYTES', 255, 1),
    maxListItems: int('FS_MAX_LIST_ITEMS', 1_000, 1),
    maxListScan: int('FS_MAX_LIST_SCAN', 100_000, 1),
  },

  network: {
    allowHttp: bool('FS_NETWORK_ALLOW_HTTP', !production),
    allowPrivateNetworks: bool('FS_NETWORK_ALLOW_PRIVATE', !production),
    allowedHosts: csv('FS_NETWORK_ALLOWED_HOSTS'),
    deniedHosts: csv('FS_NETWORK_DENIED_HOSTS'),
    maxRedirects: int('FS_NETWORK_MAX_REDIRECTS', 0, 0),
    maxResponseBytes: process.env.FS_NETWORK_MAX_RESPONSE_BYTES || '8mb',
    connectTimeoutMs: int('FS_NETWORK_CONNECT_TIMEOUT_MS', 5_000, 1),
    headersTimeoutMs: int('FS_NETWORK_HEADERS_TIMEOUT_MS', 10_000, 1),
    bodyTimeoutMs: int('FS_NETWORK_BODY_TIMEOUT_MS', 30_000, 1),
    retries: int('FS_NETWORK_RETRIES', 2, 0),
  },

  encryption: {
    enabled: process.env.FS_ENCRYPTION === 'true',
    formatVersion: 1,
    // Preferred production key path:
    // bind `fs.keyResolver` in a secret provider or set FS_ENCRYPTION_KEY to
    // exactly 32 bytes encoded as base64 or 64 hexadecimal characters.
  },

  integrity: {
    algorithm: 'sha256',
    verifyOnRead: bool('FS_VERIFY_ON_READ', false),
  },

  reconciliation: {
    maxRecords: int('FS_RECONCILIATION_MAX_RECORDS', 10_000, 1),
  },

  health: {
    enabled: true,
    probe: process.env.FS_HEALTH_PROBE === 'true',
    timeoutMs: int('FS_HEALTH_TIMEOUT_MS', 1_000, 1),
    heartbeatMs: int('FS_HEALTH_HEARTBEAT_MS', 0, 0),
    probeUris: {
      // local: 'local://local/.rnfs-healthcheck',
    },
  },

  metrics: {
    enabled: process.env.FS_METRICS !== 'false',
    prefix: process.env.FS_METRICS_PREFIX || 'rawnode_fs',
    historyLimit: int('FS_METRICS_HISTORY', 2_048, 0),
    maxSeries: int('FS_METRICS_MAX_SERIES', 4_096, 1),
  },

  tenancy: {
    enabled: true,
    prefix: process.env.FS_TENANT_PREFIX || 'tenants',
    // `legacy` preserves the historical path exactly. `hashed` prevents two
    // distinct tenant identifiers from collapsing to the same sanitized path.
    pathStrategy: process.env.FS_TENANT_PATH_STRATEGY || (production ? 'hashed' : 'legacy'),
  },

  policies: {
    defaultEffect: process.env.FS_POLICY_DEFAULT || (production ? 'deny' : 'allow'),
    roles: {
      admin: { allow: [{ actions: ['*'], resources: ['*'] }] },
    },
    rules: [],
  },

  metadata: {
    driver: process.env.FS_METADATA_DRIVER || 'memory',
    database: process.env.FS_METADATA_DATABASE || 'rawnode',
    collection: process.env.FS_METADATA_COLLECTION || 'rnfs_objects',
    maxRecords: int('FS_METADATA_MAX_RECORDS', 100_000, 1),
    maxScan: int('FS_METADATA_MAX_SCAN', 100_000, 1),
    maxSearchLimit: int('FS_METADATA_MAX_SEARCH_LIMIT', 1_000, 1),
    maxRecordBytes: process.env.FS_METADATA_MAX_RECORD_BYTES || '256kb',
  },

  links,

  mounts: {
    local: {
      driver: 'local',
      root: process.env.FS_LOCAL_ROOT || './storage/app',
      fsync: process.env.FS_LOCAL_FSYNC !== 'false',
      followSymlinks: false,
      required: true,
    },

    // Private application objects. This mount sits outside the public web root
    // and must only be read through authorized controller routes.
    private: {
      driver: 'local',
      root: process.env.FS_PRIVATE_ROOT || './storage/app/private',
      fsync: process.env.FS_PRIVATE_FSYNC !== 'false',
      followSymlinks: false,
      visibility: 'private',
      required: true,
    },

    public: {
      driver: 'local',
      root: process.env.FS_PUBLIC_ROOT || './public/storage',
      fsync: process.env.FS_PUBLIC_FSYNC !== 'false',
      followSymlinks: false,
      visibility: 'public',
    },

    memory: {
      driver: 'memory',
      maxBytes: process.env.FS_MEMORY_MAX_BYTES || '32mb',
    },

    s3: {
      enabled: enabled('AWS_BUCKET'),
      driver: 's3',
      bucket: process.env.AWS_BUCKET,
      region: process.env.AWS_REGION || 'us-east-1',
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
        sessionToken: process.env.AWS_SESSION_TOKEN,
      },
    },

    spaces: {
      enabled: enabled('DO_SPACES_BUCKET'),
      driver: 'spaces',
      bucket: process.env.DO_SPACES_BUCKET,
      region: process.env.DO_SPACES_REGION || 'nyc3',
      accessKeyId: process.env.DO_SPACES_KEY,
      secretAccessKey: process.env.DO_SPACES_SECRET,
    },

    r2: {
      enabled: enabled('R2_BUCKET'),
      driver: 'r2',
      bucket: process.env.R2_BUCKET,
      accountId: process.env.R2_ACCOUNT_ID,
      accessKeyId: process.env.R2_ACCESS_KEY_ID,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
    },

    google: {
      enabled: enabled('GCS_BUCKET'),
      driver: 'google',
      bucket: process.env.GCS_BUCKET,
      clientEmail: process.env.GCS_CLIENT_EMAIL,
      privateKey: process.env.GCS_PRIVATE_KEY,
    },

    azure: {
      enabled: enabled('AZURE_STORAGE_CONTAINER'),
      driver: 'azure',
      account: process.env.AZURE_STORAGE_ACCOUNT,
      container: process.env.AZURE_STORAGE_CONTAINER,
      accountKey: process.env.AZURE_STORAGE_ACCOUNT_KEY,
    },

    minio: {
      enabled: enabled('MINIO_BUCKET'),
      driver: 'minio',
      bucket: process.env.MINIO_BUCKET,
      endpoint: process.env.MINIO_ENDPOINT || 'http://127.0.0.1:9000',
      accessKeyId: process.env.MINIO_ACCESS_KEY,
      secretAccessKey: process.env.MINIO_SECRET_KEY,
      network: {
        allowHttp: true,
        allowPrivateNetworks: true,
        allowedHosts: ['127.0.0.1', 'localhost'],
      },
    },

    webdav: {
      enabled: enabled('WEBDAV_URL'),
      driver: 'webdav',
      baseUrl: process.env.WEBDAV_URL,
      username: process.env.WEBDAV_USERNAME,
      password: process.env.WEBDAV_PASSWORD,
    },
  },
};
