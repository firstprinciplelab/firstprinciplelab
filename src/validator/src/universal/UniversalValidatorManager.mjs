'use strict';

import { VALIDATION_TARGET } from './contracts.mjs';
import { registerUniversalBuiltins } from './builtins.mjs';
import { UniversalSchemaCompiler } from './SchemaCompiler.mjs';
import { UniversalValidationEngine } from './ValidationEngine.mjs';
import { UniversalRuleRegistry } from './UniversalRuleRegistry.mjs';
import { UniversalValidationScheduler } from './ValidationScheduler.mjs';
import { cloneSafe, estimateBytes, getPath, setPath, stableId } from './support.mjs';
import { UniversalSchemaDefinition } from './SchemaDefinition.mjs';

export const UNIVERSAL_PROFILE_DEFAULTS = Object.freeze({
  universal: Object.freeze({ profile: 'universal', target: VALIDATION_TARGET.UNIVERSAL, unknownKeys: 'strip', cloneInput: true, coerce: false, bail: 'field', security: { blockedKeyPolicy: 'error', getterPolicy: 'reject', cyclePolicy: 'error', unicode: 'observe', normalization: 'NFC' }, limits: { maxDepth: 32, maxKeys: 10_000, maxArrayItems: 100_000, maxStringBytes: 2 * 1024 * 1024, maxInputBytes: 16 * 1024 * 1024, maxErrors: 250, maxRuleExecutions: 1_000_000, maxWildcardMatches: 100_000, maxAsyncConcurrency: 16, maxQueuedAsyncRules: 10_000, maxQueuedAsyncBytes: 32 * 1024 * 1024, maxAsyncTaskBytes: 2 * 1024 * 1024, deadlineMs: 10_000, cooperativeBudgetMs: 6, cooperativeMaxPerSlice: 256 }, cache: { maxEntries: 1_000, maxBytes: 32 * 1024 * 1024 } }),
  browser: Object.freeze({ profile: 'browser', target: VALIDATION_TARGET.BROWSER, unknownKeys: 'strip', cloneInput: true, coerce: false, bail: 'field', security: { blockedKeyPolicy: 'error', getterPolicy: 'reject', cyclePolicy: 'error', unicode: 'observe', normalization: 'NFC' }, limits: { maxDepth: 24, maxKeys: 5_000, maxArrayItems: 25_000, maxStringBytes: 1024 * 1024, maxInputBytes: 8 * 1024 * 1024, maxErrors: 100, maxRuleExecutions: 250_000, maxWildcardMatches: 25_000, maxAsyncConcurrency: 8, maxQueuedAsyncRules: 2_000, maxQueuedAsyncBytes: 8 * 1024 * 1024, maxAsyncTaskBytes: 1024 * 1024, deadlineMs: 10_000, cooperativeBudgetMs: 5, cooperativeMaxPerSlice: 128 }, cache: { maxEntries: 256, maxBytes: 8 * 1024 * 1024 } }),
  production: Object.freeze({ profile: 'production', target: VALIDATION_TARGET.NODE, unknownKeys: 'error', cloneInput: true, coerce: false, bail: 'field', security: { blockedKeyPolicy: 'error', getterPolicy: 'reject', cyclePolicy: 'error', unicode: 'error', normalization: 'NFC' }, limits: { maxDepth: 24, maxKeys: 10_000, maxArrayItems: 50_000, maxStringBytes: 1024 * 1024, maxInputBytes: 8 * 1024 * 1024, maxErrors: 100, maxRuleExecutions: 500_000, maxWildcardMatches: 50_000, maxAsyncConcurrency: 16, maxQueuedAsyncRules: 5_000, maxQueuedAsyncBytes: 32 * 1024 * 1024, maxAsyncTaskBytes: 2 * 1024 * 1024, deadlineMs: 10_000, cooperativeBudgetMs: 5, cooperativeMaxPerSlice: 256 }, cache: { maxEntries: 2_000, maxBytes: 64 * 1024 * 1024 } }),
  strict: Object.freeze({ profile: 'strict', target: VALIDATION_TARGET.UNIVERSAL, unknownKeys: 'error', cloneInput: true, coerce: false, bail: 'field', security: { blockedKeyPolicy: 'error', getterPolicy: 'reject', cyclePolicy: 'error', unicode: 'error', normalization: 'NFC' }, limits: { maxDepth: 16, maxKeys: 5_000, maxArrayItems: 25_000, maxStringBytes: 512 * 1024, maxInputBytes: 4 * 1024 * 1024, maxErrors: 50, maxRuleExecutions: 250_000, maxWildcardMatches: 25_000, maxAsyncConcurrency: 8, maxQueuedAsyncRules: 2_000, maxQueuedAsyncBytes: 8 * 1024 * 1024, maxAsyncTaskBytes: 512 * 1024, deadlineMs: 5_000, cooperativeBudgetMs: 4, cooperativeMaxPerSlice: 128 }, cache: { maxEntries: 256, maxBytes: 8 * 1024 * 1024 } }),
});

function merge(base, overlay) {
  if (!base || typeof base !== 'object' || Array.isArray(base)) return overlay;
  const output = { ...base };
  for (const [key, value] of Object.entries(overlay || {})) output[key] = value && typeof value === 'object' && !Array.isArray(value) && base[key] && typeof base[key] === 'object' && !Array.isArray(base[key]) ? merge(base[key], value) : value;
  return output;
}
function containsFunction(value, seen = new WeakSet()) {
  if (typeof value === 'function') return true;
  if (!value || typeof value !== 'object' || seen.has(value)) return false;
  seen.add(value); return Object.values(value).some((item) => containsFunction(item, seen));
}

export function normalizeUniversalManagerOptions(options = {}) {
  const configured = options?.configuration && typeof options.configuration === 'object' && !Array.isArray(options.configuration)
    ? merge(options.configuration, options)
    : { ...(options || {}) };
  delete configured.configuration;

  const schedulerInstance = configured.scheduler && typeof configured.scheduler.run === 'function'
    ? configured.scheduler
    : null;
  const schedulerOptions = configured.scheduler && !schedulerInstance && typeof configured.scheduler === 'object' && !Array.isArray(configured.scheduler)
    ? configured.scheduler
    : configured.schedulerOptions && typeof configured.schedulerOptions === 'object'
      ? configured.schedulerOptions
      : {};
  delete configured.scheduler;
  delete configured.schedulerOptions;

  const limits = { ...(configured.limits || {}) };
  const schedulerMappings = {
    concurrency: 'maxAsyncConcurrency',
    maxQueued: 'maxQueuedAsyncRules',
    maxQueuedBytes: 'maxQueuedAsyncBytes',
    maxTaskBytes: 'maxAsyncTaskBytes',
    deadlineMs: 'deadlineMs',
    cooperativeBudgetMs: 'cooperativeBudgetMs',
    cooperativeMaxPerSlice: 'cooperativeMaxPerSlice',
  };
  for (const [source, target] of Object.entries(schedulerMappings)) {
    if (schedulerOptions[source] !== undefined && limits[target] === undefined) limits[target] = schedulerOptions[source];
  }
  if (configured.maxWildcardPaths !== undefined && limits.maxWildcardMatches === undefined) limits.maxWildcardMatches = configured.maxWildcardPaths;
  if (configured.maxWildcardMatches !== undefined && limits.maxWildcardMatches === undefined) limits.maxWildcardMatches = configured.maxWildcardMatches;

  const cache = { ...(configured.cache || {}) };
  if (configured.cacheMaxEntries !== undefined && cache.maxEntries === undefined) cache.maxEntries = configured.cacheMaxEntries;
  if (configured.cacheMaxBytes !== undefined && cache.maxBytes === undefined) cache.maxBytes = configured.cacheMaxBytes;

  return {
    ...configured,
    limits,
    cache,
    scheduler: schedulerInstance,
    schedulerOptions,
  };
}

export class UniversalManagedValidator {
  constructor(manager, schema, options = {}) { this.manager = manager; this.schema = schema; this.options = options; this.compiled = manager.compile(schema, options); }
  validate(data, context = {}) { return this.manager.engine.validate(this.compiled, data, context, this.options); }
  validateAsync(data, context = {}) { return this.manager.engine.validateAsync(this.compiled, data, context, this.options); }
  validateAt(path, value, context = {}) { return this.manager.validateAt(this.schema, path, value, context, this.options); }
  validateChanged(previous, next, context = {}) { return this.manager.validateChanged(this.schema, previous, next, context, this.options); }
  manifest(options = {}) { return this.compiled.toManifest(options); }
  describe() { return this.compiled.describe(); }
  toJSONSchema() { return this.compiled.toJSONSchema(); }
  toOpenApiSchema() { return this.compiled.toOpenApiSchema(); }
}

export class UniversalValidatorManager {
  constructor(options = {}) {
    const input = normalizeUniversalManagerOptions(options);
    const profile = String(input.profile || (input.target === VALIDATION_TARGET.BROWSER ? 'browser' : 'universal')).toLowerCase();
    this.configuration = Object.freeze(merge(UNIVERSAL_PROFILE_DEFAULTS[profile] || UNIVERSAL_PROFILE_DEFAULTS.universal, input));
    this.registry = input.registry || new UniversalRuleRegistry({ maxRules: input.maxRules, duplicate: input.duplicate || 'reject' });
    if (this.registry.rules.size === 0) registerUniversalBuiltins(this.registry);
    this.scheduler = input.scheduler || new UniversalValidationScheduler({
      maxConcurrency: this.configuration.limits.maxAsyncConcurrency,
      maxQueued: this.configuration.limits.maxQueuedAsyncRules,
      maxQueuedBytes: this.configuration.limits.maxQueuedAsyncBytes,
      maxTaskBytes: this.configuration.limits.maxAsyncTaskBytes,
      cooperativeBudgetMs: this.configuration.limits.cooperativeBudgetMs,
      cooperativeMaxPerSlice: this.configuration.limits.cooperativeMaxPerSlice,
    });
    this.compiler = input.compiler || new UniversalSchemaCompiler({ registry: this.registry, strict: input.strict !== false, target: this.configuration.target, unknownKeys: this.configuration.unknownKeys, profile });
    this.engine = input.engine || new UniversalValidationEngine({ ...this.configuration, scheduler: this.scheduler, adapters: input.adapters, events: input.events, metrics: input.metrics });
    this.adapters = new Map(Object.entries(input.adapters || {}));
    this.cache = new Map(); this.cacheBytes = 0; this.cacheHits = 0; this.cacheMisses = 0; this.cacheEvictions = 0;
    this.cacheMax = Math.max(1, Number(this.configuration.cache?.maxEntries || 1_000));
    this.cacheMaxBytes = Math.max(1, Number(this.configuration.cache?.maxBytes || 32 * 1024 * 1024));
    this.closed = false;
  }

  compile(schema, options = {}) {
    if (schema?.kind === 'rawnode.validator.compiled') return schema;
    const cacheable = !containsFunction(schema) && options.cache !== false;
    const key = cacheable ? stableId({ schema, options: { target: options.target, unknownKeys: options.unknownKeys, schema: options.schema }, generation: this.registry.generation }, 'universal-cache') : null;
    if (key && this.cache.has(key)) { const record = this.cache.get(key); this.cache.delete(key); this.cache.set(key, record); this.cacheHits++; return record.compiled; }
    this.cacheMisses++;
    const compiled = this.compiler.compile(schema, { ...options, target: options.target || this.configuration.target });
    if (key) {
      const bytes = estimateBytes(compiled.describe(), { maxDepth: 32 });
      if (bytes <= this.cacheMaxBytes) { this.cache.set(key, { compiled, bytes }); this.cacheBytes += bytes; this.evictCache(); }
    }
    return compiled;
  }
  evictCache() { while (this.cache.size > this.cacheMax || this.cacheBytes > this.cacheMaxBytes) { const key = this.cache.keys().next().value; const record = this.cache.get(key); this.cache.delete(key); this.cacheBytes -= record?.bytes || 0; this.cacheEvictions++; } }
  clearCache() { this.cache.clear(); this.cacheBytes = 0; return this; }
  cacheStats() { return Object.freeze({ size: this.cache.size, bytes: this.cacheBytes, maxEntries: this.cacheMax, maxBytes: this.cacheMaxBytes, hits: this.cacheHits, misses: this.cacheMisses, evictions: this.cacheEvictions }); }
  make(schema, options = {}) { return new UniversalManagedValidator(this, schema, options); }
  validate(schema, data, context = {}, options = {}) { return this.make(schema, options).validate(data, this.context(context)); }
  validateAsync(schema, data, context = {}, options = {}) { return this.make(schema, options).validateAsync(data, this.context(context)); }
  validateAt(schema, path, value, context = {}, options = {}) { const input = Object.create(null); setPath(input, path, value); return this.validateAsync(schema, input, context, { ...options, fieldMask: [String(path)] }); }
  validateChanged(schema, previous = {}, next = {}, context = {}, options = {}) {
    const compiled = this.compile(schema, options); const changed = [];
    for (const field of compiled.fields) { const before = getPath(previous, field.path); const after = getPath(next, field.path); if (!Object.is(before, after)) changed.push(field.field); }
    return this.engine.validateAsync(compiled, next, this.context(context), { ...options, fieldMask: compiled.affected(changed) });
  }
  manifest(schema, options = {}) { return this.compile(schema, options).toManifest(options); }
  registerRule(name, definition, options = {}) { const result = this.registry.register(name, definition, options); this.clearCache(); return result; }
  unregisterRule(name) { const result = this.registry.unregister(name); if (result) this.clearCache(); return result; }
  registerAdapter(name, adapter) { this.adapters.set(String(name), adapter); this.engine.options.adapters = Object.fromEntries(this.adapters); return this; }
  adapter(name) { return this.adapters.get(String(name)) || null; }
  context(input = {}) { return { ...input, adapters: { ...Object.fromEntries(this.adapters), ...(input.adapters || {}) }, target: input.target || this.configuration.target, mode: input.mode || 'local' }; }
  freeze() { this.registry.freeze(); return this; }
  snapshot() { return Object.freeze({ profile: this.configuration.profile, target: this.configuration.target, rules: this.registry.snapshot(), cache: this.cacheStats(), scheduler: this.scheduler.snapshot(), adapters: [...this.adapters.keys()], closed: this.closed }); }
  async close() { this.closed = true; for (const adapter of this.adapters.values()) await adapter?.close?.(); this.adapters.clear(); this.clearCache(); }
}

export function createUniversalValidator(schema, options = {}) { const manager = options.manager || new UniversalValidatorManager(options); const validator = manager.make(schema, options); validator.ownsManager = !options.manager; validator.close = async () => { if (validator.ownsManager) await manager.close(); }; return validator; }

export default UniversalValidatorManager;
