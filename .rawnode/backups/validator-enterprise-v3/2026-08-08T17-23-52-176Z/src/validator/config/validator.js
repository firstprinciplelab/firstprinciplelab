'use strict';

function bool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(String(value).toLowerCase());
}
function int(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? Math.trunc(value) : fallback;
}

module.exports = {
  profile: process.env.VALIDATOR_PROFILE || 'legacy',
  bail: process.env.VALIDATOR_BAIL || false,
  unknownKeys: process.env.VALIDATOR_UNKNOWN_KEYS || undefined,
  coercion: bool('VALIDATOR_COERCION', false),
  strictSchema: bool('VALIDATOR_STRICT_SCHEMA', process.env.NODE_ENV === 'production'),
  compilerCacheMax: int('VALIDATOR_COMPILER_CACHE_MAX', 1000),
  limits: {
    maxDepth: int('VALIDATOR_MAX_DEPTH', 32),
    maxKeys: int('VALIDATOR_MAX_KEYS', 10000),
    maxArrayItems: int('VALIDATOR_MAX_ARRAY_ITEMS', 100000),
    maxStringBytes: int('VALIDATOR_MAX_STRING_BYTES', 2 * 1024 * 1024),
    maxInputBytes: int('VALIDATOR_MAX_INPUT_BYTES', 16 * 1024 * 1024),
    maxErrors: int('VALIDATOR_MAX_ERRORS', 250),
    maxRuleExecutions: int('VALIDATOR_MAX_RULE_EXECUTIONS', 1000000),
    maxAsyncConcurrency: int('VALIDATOR_ASYNC_CONCURRENCY', 16),
    maxQueuedAsyncRules: int('VALIDATOR_MAX_QUEUED_ASYNC_RULES', 10000),
    deadlineMs: int('VALIDATOR_DEADLINE_MS', 10000),
    cooperativeBudgetMs: int('VALIDATOR_BUDGET_MS', 6),
    cooperativeMaxPerSlice: int('VALIDATOR_MAX_PER_SLICE', 256),
  },
  security: {
    blockedKeyPolicy: process.env.VALIDATOR_BLOCKED_KEY_POLICY || undefined,
    getterPolicy: process.env.VALIDATOR_GETTER_POLICY || undefined,
    cyclePolicy: process.env.VALIDATOR_CYCLE_POLICY || undefined,
    unicode: process.env.VALIDATOR_UNICODE_POLICY || undefined,
  },
  sanitize: {
    enabled: bool('VALIDATOR_SANITIZE', false),
    trim: bool('VALIDATOR_SANITIZE_TRIM', false),
    htmlEscape: bool('VALIDATOR_SANITIZE_HTML', false),
  },
  observability: {
    enabled: process.env.VALIDATOR_METRICS !== 'false',
    emitEvents: process.env.VALIDATOR_EVENTS !== 'false',
    slowMs: int('VALIDATOR_SLOW_MS', 25),
    redact: true,
  },
  worker: {
    enabled: bool('VALIDATOR_WORKERS', false),
    size: int('VALIDATOR_WORKER_SIZE', 0),
    maxQueued: int('VALIDATOR_WORKER_MAX_QUEUED', 1000),
    timeoutMs: int('VALIDATOR_WORKER_TIMEOUT_MS', 30000),
    closeTimeoutMs: int('VALIDATOR_WORKER_CLOSE_TIMEOUT_MS', 5000),
  },
  email: {
    profile: process.env.VALIDATOR_EMAIL_PROFILE || process.env.VALIDATOR_PROFILE || 'legacy',
    deadlineMs: int('VALIDATOR_EMAIL_DEADLINE_MS', 15000),
    concurrency: {
      maxSockets: int('VALIDATOR_EMAIL_MAX_SOCKETS', 10),
      maxQueued: int('VALIDATOR_EMAIL_MAX_QUEUED', 1000),
      closeTimeoutMs: int('VALIDATOR_EMAIL_CLOSE_TIMEOUT_MS', 2000),
    },
    blacklist: { enabled: process.env.VALIDATOR_EMAIL_BLACKLIST !== 'false', autoRefresh: bool('VALIDATOR_EMAIL_BLACKLIST_REFRESH', false) },
    smtp: {
      enabled: process.env.VALIDATOR_EMAIL_SMTP !== 'false',
      allowRcptProbe: bool('VALIDATOR_EMAIL_RCPT_PROBE', false),
      useTlsProbe: bool('VALIDATOR_EMAIL_TLS_PROBE', false),
      rejectUnauthorized: process.env.VALIDATOR_EMAIL_TLS_VERIFY !== 'false',
    },
  },
};
