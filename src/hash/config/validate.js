'use strict';

const PROFILES = new Set(['focused-v1', 'core-v1', 'app-v1', 'balanced', 'hardened', 'fips', 'argon2id', 'testing']);
const MODES = new Set(['native', 'worker', 'auto']);
const HOOK_POLICIES = new Set(['isolate', 'propagate', 'collect']);
const DUPLICATE_POLICIES = new Set(['reject', 'replace', 'ignore']);
const SENSITIVE = /(?:secret|pepper|password|private[_-]?key|token|credential|authorization)/i;

export function validateHashConfig(input = {}, options = {}) {
  const config = input && typeof input === 'object' ? input : {};
  const production = options.production ?? config.production ?? (process.env.NODE_ENV === 'production' || process.env.APP_ENV === 'production');
  const errors = [];
  const warnings = [];
  const profile = String(config.profile || 'balanced');
  const mode = String(config.execution?.mode || 'native');
  const scheduler = config.execution?.scheduler || {};
  const worker = config.execution?.worker || {};

  if (!PROFILES.has(profile) && !config.profiles?.[profile]) error(errors, 'HASH_PROFILE_UNKNOWN', `Unknown hash profile: ${profile}`, 'profile');
  if (production && profile === 'testing') error(errors, 'HASH_TEST_PROFILE_IN_PRODUCTION', 'The testing profile is forbidden in production.', 'profile');
  if (!MODES.has(mode)) error(errors, 'HASH_EXECUTION_MODE_INVALID', `Unknown execution mode: ${mode}`, 'execution.mode');
  if (config.hooks?.errorPolicy != null && !HOOK_POLICIES.has(String(config.hooks.errorPolicy))) error(errors, 'HASH_HOOK_POLICY_INVALID', 'Invalid hook error policy.', 'hooks.errorPolicy');
  if (config.plugins?.duplicate != null && !DUPLICATE_POLICIES.has(String(config.plugins.duplicate))) error(errors, 'HASH_PLUGIN_POLICY_INVALID', 'Invalid duplicate-plugin policy.', 'plugins.duplicate');

  const concurrency = integer(scheduler.concurrency);
  const perTenant = integer(scheduler.maxActivePerTenant ?? scheduler.perTenantConcurrency);
  if (scheduler.concurrency != null && (concurrency == null || concurrency < 1)) error(errors, 'HASH_CONCURRENCY_INVALID', 'Scheduler concurrency must be a positive safe integer.', 'execution.scheduler.concurrency');
  if (perTenant != null && perTenant < 1) error(errors, 'HASH_TENANT_CONCURRENCY_INVALID', 'Per-tenant concurrency must be a positive safe integer.', 'execution.scheduler.maxActivePerTenant');
  if (concurrency != null && perTenant != null && perTenant > concurrency) error(errors, 'HASH_TENANT_CONCURRENCY_EXCEEDS_GLOBAL', 'Per-tenant concurrency cannot exceed global concurrency.', 'execution.scheduler.maxActivePerTenant');
  for (const [key, path] of [
    [scheduler.maxQueue, 'execution.scheduler.maxQueue'],
    [scheduler.maxQueuedBytes ?? scheduler.maxQueueBytes, 'execution.scheduler.maxQueuedBytes'],
    [scheduler.queueTimeoutMs, 'execution.scheduler.queueTimeoutMs'],
    [scheduler.operationTimeoutMs, 'execution.scheduler.operationTimeoutMs'],
    [worker.maxPending, 'execution.worker.maxPending'],
  ]) {
    if (key != null && (integer(key) == null || Number(key) < 0)) error(errors, 'HASH_LIMIT_INVALID', `${path} must be a non-negative safe integer.`, path);
  }
  if (worker.size != null && (integer(worker.size) == null || Number(worker.size) < 1)) error(errors, 'HASH_WORKER_SIZE_INVALID', 'Worker size must be a positive safe integer.', 'execution.worker.size');

  const hasPepper = config.pepper != null || (Array.isArray(config.keys) && config.keys.length > 0) || config.pepperResolver != null || config.peppers?.resolver != null;
  if (production && ['balanced', 'hardened', 'argon2id'].includes(profile) && !hasPepper) warning(warnings, 'HASH_PEPPER_NOT_CONFIGURED', 'A separately managed pepper/keyring is recommended for this production profile.', 'pepper');
  if (profile === 'fips' && config.fipsOnly === false) warning(warnings, 'HASH_FIPS_POLICY_WITHOUT_FIPS_ONLY', 'The fips profile is selected while fipsOnly is explicitly disabled.', 'fipsOnly');
  if (config.enforceRuntimeFips === true && profile !== 'fips' && config.fipsOnly !== true) warning(warnings, 'HASH_RUNTIME_FIPS_ENFORCEMENT_UNUSED', 'Runtime FIPS enforcement is enabled without a FIPS policy.', 'enforceRuntimeFips');
  if (mode === 'worker' && worker.size === 0) error(errors, 'HASH_WORKER_POOL_DISABLED', 'Worker execution requires at least one worker.', 'execution.worker.size');

  return Object.freeze({
    ok: errors.length === 0,
    production: Boolean(production),
    errors: Object.freeze(errors.map(Object.freeze)),
    warnings: Object.freeze(warnings.map(Object.freeze)),
    safeConfig: deepRedact(config),
  });
}

export function assertHashConfig(input = {}, options = {}) {
  const result = validateHashConfig(input, options);
  if (!result.ok) {
    const error = new Error(`Invalid RawNode Hash configuration: ${result.errors.map((entry) => entry.code).join(', ')}`);
    error.name = 'HashConfigurationError';
    error.code = 'HASH_CONFIGURATION_INVALID';
    error.details = result;
    throw error;
  }
  return result;
}

function error(list, code, message, path) { list.push({ severity: 'error', code, message, path }); }
function warning(list, code, message, path) { list.push({ severity: 'warning', code, message, path }); }
function integer(value) { const n = Number(value); return Number.isSafeInteger(n) ? n : null; }
function deepRedact(value, key = '', seen = new WeakMap(), depth = 0) {
  if (SENSITIVE.test(key)) return value == null || value === '' ? value : '[redacted]';
  if (value == null || typeof value !== 'object') return value;
  if (depth >= 32) return '[max-depth]';
  if (seen.has(value)) return '[circular]';
  seen.set(value, true);
  if (Array.isArray(value)) return Object.freeze(value.map((entry) => deepRedact(entry, key, seen, depth + 1)));
  const output = Object.create(null);
  for (const [childKey, child] of Object.entries(value)) output[childKey] = deepRedact(child, childKey, seen, depth + 1);
  return Object.freeze(output);
}
export default validateHashConfig;
