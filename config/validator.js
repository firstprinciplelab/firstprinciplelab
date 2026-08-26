'use strict';

// config/validator.js
// Framework-level configuration consumed by ValidatorServiceProvider.
// Keep `legacy` as the default until application compatibility tests pass;
// production can opt into `enterprise` through VALIDATOR_PROFILE.

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enable', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disable', 'disabled']);

function bool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function int(name, fallback, min = 0) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? Math.max(min, Math.trunc(value)) : fallback;
}

function list(name, fallback = []) {
  const value = process.env[name];
  if (value == null || String(value).trim() === '') return fallback;
  return String(value).split(',').map((item) => item.trim()).filter(Boolean);
}

function bail(value, fallback = false) {
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  if (normalized === 'field' || normalized === 'global') return normalized;
  return fallback;
}

const environment = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
const production = environment === 'production';
const profile = String(process.env.VALIDATOR_PROFILE || 'legacy').toLowerCase();

export default {
  profile,
  bail: bail(process.env.VALIDATOR_BAIL, profile === 'legacy' ? false : 'field'),
  unknownKeys: process.env.VALIDATOR_UNKNOWN_KEYS || undefined,
  coercion: bool('VALIDATOR_COERCION', false),
  strictSchema: bool('VALIDATOR_STRICT_SCHEMA', production),
  compilerCacheMax: int('VALIDATOR_COMPILER_CACHE_MAX', 1_000, 16),

  limits: {
    maxDepth: int('VALIDATOR_MAX_DEPTH', 32),
    maxKeys: int('VALIDATOR_MAX_KEYS', 10_000),
    maxArrayItems: int('VALIDATOR_MAX_ARRAY_ITEMS', 100_000),
    maxStringBytes: int('VALIDATOR_MAX_STRING_BYTES', 2 * 1024 * 1024),
    maxInputBytes: int('VALIDATOR_MAX_INPUT_BYTES', 16 * 1024 * 1024),
    maxErrors: int('VALIDATOR_MAX_ERRORS', 250),
    maxRuleExecutions: int('VALIDATOR_MAX_RULE_EXECUTIONS', 1_000_000),
    maxAsyncConcurrency: int('VALIDATOR_ASYNC_CONCURRENCY', 16, 1),
    maxQueuedAsyncRules: int('VALIDATOR_MAX_QUEUED_ASYNC_RULES', 10_000, 1),
    deadlineMs: int('VALIDATOR_DEADLINE_MS', 10_000),
    cooperativeBudgetMs: int('VALIDATOR_BUDGET_MS', 6, 1),
    cooperativeMaxPerSlice: int('VALIDATOR_MAX_PER_SLICE', 256, 1),
  },

  security: {
    blockedKeyPolicy: process.env.VALIDATOR_BLOCKED_KEY_POLICY || undefined,
    getterPolicy: process.env.VALIDATOR_GETTER_POLICY || undefined,
    cyclePolicy: process.env.VALIDATOR_CYCLE_POLICY || undefined,
    unicode: process.env.VALIDATOR_UNICODE_POLICY || undefined,
  },

  sanitize: {
    enabled: bool('VALIDATOR_SANITIZE', profile === 'legacy'),
    trim: bool('VALIDATOR_SANITIZE_TRIM', profile === 'legacy'),
    htmlEscape: bool('VALIDATOR_SANITIZE_HTML', profile === 'legacy'),
  },

  observability: {
    enabled: bool('VALIDATOR_METRICS', profile === 'enterprise'),
    emitEvents: bool('VALIDATOR_EVENTS', profile === 'enterprise'),
    slowMs: int('VALIDATOR_SLOW_MS', 25),
    redact: bool('VALIDATOR_REDACT', true),
  },

  metrics: {
    enabled: bool('VALIDATOR_METRICS', profile === 'enterprise'),
    prefix: process.env.VALIDATOR_METRICS_PREFIX || 'rawnode_validator',
    historyLimit: int('VALIDATOR_METRICS_HISTORY', 256),
  },

  worker: {
    enabled: bool('VALIDATOR_WORKERS', false),
    size: int('VALIDATOR_WORKER_SIZE', 0),
    maxQueued: int('VALIDATOR_WORKER_MAX_QUEUED', 1_000, 1),
    timeoutMs: int('VALIDATOR_WORKER_TIMEOUT_MS', 30_000, 1),
    closeTimeoutMs: int('VALIDATOR_WORKER_CLOSE_TIMEOUT_MS', 5_000, 1),
  },

  provider: {
    enabled: bool('VALIDATOR_ENABLED', true),
    failFast: bool('VALIDATOR_FAIL_FAST', production),
    registerCommands: bool('VALIDATOR_REGISTER_COMMANDS', true),
    registerAppHelpers: bool('VALIDATOR_APP_HELPERS', true),
    eagerManager: bool('VALIDATOR_EAGER_MANAGER', true),
    eagerEmail: bool('VALIDATOR_EAGER_EMAIL', false),
    freezeRegistry: bool('VALIDATOR_FREEZE_REGISTRY', production),
    runHealthCheckOnBoot: bool('VALIDATOR_HEALTH_ON_BOOT', true),
    runCompatibilityCheckOnBoot: bool('VALIDATOR_COMPATIBILITY_ON_BOOT', production),
    warnLegacyInProduction: true,
    logReady: bool('VALIDATOR_LOG_READY', true),
    eventErrorPolicy: process.env.VALIDATOR_EVENT_ERROR_POLICY || 'isolate',
    shutdownTimeoutMs: int('VALIDATOR_SHUTDOWN_TIMEOUT_MS', 5_000, 1),
  },

  database: {
    enabled: bool('VALIDATOR_DATABASE', true),
    required: bool('VALIDATOR_DATABASE_REQUIRED', false),
    binding: process.env.VALIDATOR_DATABASE_BINDING || null,
    adapterBinding: process.env.VALIDATOR_DATABASE_ADAPTER_BINDING || null,
    candidates: ['db', 'mongo.db', 'mongo', 'rawmongo'],
    owned: false,
    tenantKey: process.env.VALIDATOR_TENANT_KEY || 'tenant_id',
    teamKey: process.env.VALIDATOR_TEAM_KEY || 'team_id',
    softDeleteKey: process.env.VALIDATOR_SOFT_DELETE_KEY || 'deleted_at',
  },

  localization: {
    fallbackLocale: process.env.VALIDATOR_FALLBACK_LOCALE || 'en',
    locales: {},
    attributes: {},
  },

  extensions: {
    duplicate: process.env.VALIDATOR_RULE_DUPLICATE || 'reject',
    rules: [],
    messages: {},
  },

  warmup: {
    enabled: bool('VALIDATOR_WARMUP', false),
    schemas: list('VALIDATOR_WARMUP_SCHEMAS', []),
    failFast: bool('VALIDATOR_WARMUP_FAIL_FAST', production),
    maxSchemas: int('VALIDATOR_WARMUP_MAX_SCHEMAS', 1_000, 1),
  },

  diagnostics: {
    routes: {
      enabled: bool('VALIDATOR_DIAGNOSTICS_ROUTES', false),
      healthPath: process.env.VALIDATOR_HEALTH_PATH || '/health/validator',
      metricsPath: process.env.VALIDATOR_METRICS_PATH || '/metrics/validator',
    },
  },

  email: {
    profile: process.env.VALIDATOR_EMAIL_PROFILE || profile,
    mode: process.env.VALIDATOR_EMAIL_MODE || 'deliverability',
    eager: bool('VALIDATOR_EAGER_EMAIL', false),
    deadlineMs: int('VALIDATOR_EMAIL_DEADLINE_MS', 15_000, 1),
    concurrency: {
      maxSockets: int('VALIDATOR_EMAIL_MAX_SOCKETS', 10, 1),
      maxQueued: int('VALIDATOR_EMAIL_MAX_QUEUED', 1_000, 1),
      closeTimeoutMs: int('VALIDATOR_EMAIL_CLOSE_TIMEOUT_MS', 2_000, 1),
    },
    blacklist: {
      enabled: bool('VALIDATOR_EMAIL_BLACKLIST', true),
      autoRefresh: bool('VALIDATOR_EMAIL_BLACKLIST_REFRESH', false),
    },
    dns: {
      useDnssec: bool('VALIDATOR_EMAIL_DNSSEC', true),
      trustedOnly: bool('VALIDATOR_EMAIL_DNSSEC_REQUIRED', false),
      geoDistributed: bool('VALIDATOR_EMAIL_GEO_DNS', true),
      resolvers: list('VALIDATOR_EMAIL_DNS_RESOLVERS', ['1.1.1.1', '8.8.8.8']),
      dohUrl: process.env.VALIDATOR_EMAIL_DOH_URL || 'https://cloudflare-dns.com/dns-query',
      timeoutMs: int('VALIDATOR_EMAIL_DNS_TIMEOUT_MS', 3_000, 1),
    },
    smtp: {
      enabled: bool('VALIDATOR_EMAIL_SMTP', true),
      ports: list('VALIDATOR_EMAIL_SMTP_PORTS', ['25', '587']).map(Number).filter(Number.isInteger),
      heloName: process.env.VALIDATOR_EMAIL_HELO_NAME || 'rawnode.local',
      allowRcptProbe: bool('VALIDATOR_EMAIL_RCPT_PROBE', false),
      useTlsProbe: bool('VALIDATOR_EMAIL_TLS_PROBE', false),
      rejectUnauthorized: bool('VALIDATOR_EMAIL_TLS_VERIFY', profile === 'enterprise'),
    },
    events: { forward: true },
  },
};