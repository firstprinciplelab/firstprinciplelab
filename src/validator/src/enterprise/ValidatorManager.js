'use strict';

const { EventEmitter } = require('node:events');
const Validator = require('../submodules/validator');
let bson = Object.create(null);
try { bson = require('../submodules/rnbson'); } catch {}

const { ValidatorConfiguration } = require('./ValidatorConfiguration');
const { RuleRegistry } = require('./RuleRegistry');
const { registerDefaultRules } = require('./builtins');
const { SchemaCompiler, CompiledSchema } = require('./SchemaCompiler');
const { ValidationEngine } = require('./ValidationEngine');
const { ValidatorMetrics } = require('./observability/ValidatorMetrics');
const { ValidatorHealth } = require('./observability/ValidatorHealth');
const { ValidationWorkerPool } = require('./workers/ValidationWorkerPool');
const { ValidationResult } = require('./ValidationResult');
const { ErrorBag } = require('./ErrorBag');
const { ValidationIssue } = require('./ValidationIssue');
const { ValidationContext } = require('./ValidationContext');
const { schemaHash, cloneSafe, nextImmediate, getPath, setPath } = require('./support');
const { ValidationConfigurationError } = require('./errors');
const { MessageRegistry } = require('./localization/MessageRegistry');
const { RuleBuilder } = require('./RuleBuilder');
const { SchemaDefinition } = require('./SchemaDefinition');

function serializeForWorker(value, seen = new WeakMap()) {
  if (value == null || typeof value !== 'object') return value;
  if (value instanceof RuleBuilder) return serializeForWorker(value.toSchemaRule(), seen);
  if (value instanceof SchemaDefinition) {
    return {
      __rawnodeSchemaDefinition: true,
      fields: serializeForWorker(value.fields, seen),
      options: serializeForWorker(value.options, seen),
    };
  }
  if (value instanceof RegExp) return new RegExp(value.source, value.flags);
  if (value instanceof Date) return new Date(value.getTime());
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (seen.has(value)) throw new ValidationConfigurationError('Worker schemas cannot contain circular references.');
  const output = Array.isArray(value) ? [] : Object.create(null);
  seen.set(value, output);
  for (const [key, item] of Object.entries(value)) output[key] = serializeForWorker(item, seen);
  return output;
}

function buildBsonTypes(source) {
  return Object.entries(source || {})
    .filter(([, value]) => typeof value === 'function')
    .reduce((output, [name, value]) => {
      output[name.toLowerCase()] = value;
      return output;
    }, Object.create(null));
}

function estimateCompiledBytes(compiled) {
  try { return Buffer.byteLength(JSON.stringify(compiled.describe())); }
  catch { return Math.max(256, Number(compiled?.fields?.length || 0) * 512); }
}

class ManagedValidator {
  constructor(manager, schema, options = {}) {
    this.manager = manager;
    this.rawSchema = schema;
    this.options = options;
    this.compiled = manager.compile(schema, options);
  }
  validate(data, context = {}) { return this.manager.engine.validate(this.compiled, data, this.manager.context(context), this.options); }
  validateAsync(data, context = {}) {
    if ((this.options.execution === 'worker' || this.options.useWorkerThreads) && this.compiled.workerSafe) {
      return this.manager.validateInWorker(this.rawSchema, data, context, this.options);
    }
    return this.manager.engine.validateAsync(this.compiled, data, this.manager.context(context), this.options);
  }
  validateWithSanitization(data, context = {}) { return this.manager.engine.validate(this.compiled, data, this.manager.context(context), { ...this.options, sanitize: true }); }
  validateWithSanitizationAsync(data, context = {}) { return this.manager.engine.validateAsync(this.compiled, data, this.manager.context(context), { ...this.options, sanitize: true }); }
  validateMany(records, context = {}, options = {}) { return this.manager.validateMany(this.rawSchema, records, context, { ...this.options, ...options }); }
  stream(records, context = {}, options = {}) { return this.manager.stream(this.rawSchema, records, context, { ...this.options, ...options }); }
  validateAt(path, value, context = {}) { return this.manager.validateAt(this.rawSchema, path, value, context, this.options); }
  validatePatch(data, context = {}) { return this.manager.validatePatch(this.rawSchema, data, context, this.options); }
  describe() { return this.compiled.describe(); }
  toJSONSchema() { return this.compiled.toJSONSchema(); }
  toOpenApiSchema() { return this.compiled.toOpenApiSchema(); }
  isAsync() { return this.compiled.isAsync(); }
}

class ValidatorManager extends EventEmitter {
  constructor(options = {}) {
    super();

    // Keep mutable runtime services outside the immutable configuration graph.
    // This prevents adapters, event buses, loggers, registries, and metrics from
    // being frozen as a side effect of configuration normalization.
    const configurationOptions = { ...options };
    for (const key of [
      'configuration', 'registry', 'messages', 'metrics', 'adapters',
      'bsonTypes', 'Validator', 'events', 'logger', 'locales', 'attributes',
    ]) delete configurationOptions[key];

    this.configuration = options.configuration instanceof ValidatorConfiguration
      ? options.configuration
      : new ValidatorConfiguration(configurationOptions);
    this.registry = options.registry || new RuleRegistry({ duplicate: options.plugins?.duplicate || 'reject' });
    if (this.registry.size === 0) registerDefaultRules(this.registry, options.Validator || Validator);
    this.messages = options.messages instanceof MessageRegistry
      ? options.messages
      : new MessageRegistry({
          fallbackLocale: options.fallbackLocale || 'en',
          locales: options.locales || options.messages || {},
          attributes: options.attributes || {},
        });
    const metricsInstance = options.metrics && typeof options.metrics.increment === 'function'
      && typeof options.metrics.observe === 'function'
      && typeof options.metrics.snapshot === 'function'
      ? options.metrics
      : null;
    this.metrics = metricsInstance || new ValidatorMetrics({
      enabled: options.metrics?.enabled ?? this.configuration.get('observability.enabled', false),
      prefix: options.metrics?.prefix || 'rawnode_validator',
      historyLimit: options.metrics?.historyLimit || 256,
      historyMaxBytes: options.metrics?.historyMaxBytes || this.configuration.get('observability.historyMaxBytes', 2 * 1024 * 1024),
      maxSeriesPerMetric: options.metrics?.maxSeriesPerMetric || options.metrics?.maxSeries || this.configuration.get('observability.maxSeriesPerMetric', 128),
      maxLabels: options.metrics?.maxLabels || 16,
      maxLabelValueBytes: options.metrics?.maxLabelValueBytes || 128,
      allowedLabels: options.metrics?.allowedLabels,
    });
    this.adapters = new Map();
    this._ownedAdapters = new Set();
    for (const [name, descriptor] of Object.entries(options.adapters || {})) {
      const wrapped = descriptor && typeof descriptor === 'object' && 'adapter' in descriptor;
      this.registerAdapter(name, wrapped ? descriptor.adapter : descriptor, {
        owned: wrapped ? descriptor.owned === true : options.ownAdapters === true,
      });
    }
    this.bsonTypes = options.bsonTypes || buildBsonTypes(bson);
    this.compiler = new SchemaCompiler({ registry: this.registry, configuration: this.configuration, bsonTypes: this.bsonTypes });
    this.engine = new ValidationEngine({
      configuration: this.configuration,
      metrics: this.metrics,
      events: options.events || this,
      logger: options.logger,
      messages: this.messages,
      bsonTypes: this.bsonTypes,
    });
    this.health = new ValidatorHealth(this);
    this._cache = new Map();
    this._cacheHits = 0;
    this._cacheMisses = 0;
    this._cacheEvictions = 0;
    this._cacheBytes = 0;
    this._cacheBytesHighWater = 0;
    this._cacheMax = Math.max(16, Number(options.compilerCacheMax || 1_000));
    this._cacheMaxBytes = Math.max(1024, Number(options.compilerCacheMaxBytes || 32 * 1024 * 1024));
    this.workerPool = null;
    if (this.configuration.get('worker.enabled', false) || options.worker?.enabled) {
      this.workerPool = new ValidationWorkerPool({ ...this.configuration.get('worker', {}), ...(options.worker || {}) });
    }
    this.registry.on('registered', () => this.clearCompilerCache());
    this.registry.on('unregistered', () => this.clearCompilerCache());
  }

  compile(schema, options = {}) {
    if (schema instanceof CompiledSchema) return schema;
    const key = schemaHash({
      schema,
      compileOptions: {
        schema: options.schema || {},
        unknownKeys: options.unknownKeys,
      },
      profile: this.configuration.get('profile'),
      generation: this.registry.generation,
    });
    if (this._cache.has(key)) {
      const record = this._cache.get(key);
      this._cache.delete(key);
      this._cache.set(key, record);
      this._cacheHits++;
      return record.compiled;
    }
    this._cacheMisses++;
    const compiled = this.compiler.compile(schema, options);
    const bytes = estimateCompiledBytes(compiled);
    if (bytes <= this._cacheMaxBytes) {
      this._cache.set(key, { compiled, bytes });
      this._cacheBytes += bytes;
      this._cacheBytesHighWater = Math.max(this._cacheBytesHighWater, this._cacheBytes);
      while (this._cache.size > this._cacheMax || this._cacheBytes > this._cacheMaxBytes) {
        const oldest = this._cache.keys().next().value;
        const removed = this._cache.get(oldest);
        this._cache.delete(oldest);
        this._cacheBytes = Math.max(0, this._cacheBytes - Number(removed?.bytes || 0));
        this._cacheEvictions++;
      }
    }
    this.emit('validator:compiled', { schemaId: compiled.id, async: compiled.async, workerSafe: compiled.workerSafe });
    return compiled;
  }

  make(schema, options = {}) { return new ManagedValidator(this, schema, options); }
  validate(schema, data, context = {}, options = {}) { return this.make(schema, options).validate(data, context); }
  validateAsync(schema, data, context = {}, options = {}) { return this.make(schema, options).validateAsync(data, context); }

  async validateMany(schema, records, context = {}, options = {}) {
    const list = Array.isArray(records) ? records : Array.from(records || []);
    const output = new Array(list.length);
    const concurrency = Math.max(1, Math.min(256, Number(options.concurrency || this.configuration.get('limits.maxAsyncConcurrency', 16))));
    const validator = this.make(schema, options);
    let cursor = 0;
    let stopped = false;
    const workers = Array.from({ length: Math.min(concurrency, list.length || 1) }, async () => {
      while (!stopped) {
        const index = cursor++;
        if (index >= list.length) return;
        const itemContext = typeof context === 'function' ? await context(list[index], index) : { ...context, meta: { ...(context.meta || {}), batchIndex: index } };
        output[index] = await validator.validateAsync(list[index], itemContext);
        if (options.stopOnInvalid && !output[index].isValid) stopped = true;
      }
    });
    await Promise.all(workers);
    return output.filter((value) => value !== undefined);
  }

  async *stream(schema, records, context = {}, options = {}) {
    const validator = this.make(schema, options);
    const budget = Math.max(1, Number(options.maxPerSlice || this.configuration.get('limits.cooperativeMaxPerSlice', 256)));
    let index = 0;
    for await (const record of records || []) {
      const itemContext = typeof context === 'function' ? await context(record, index) : { ...context, meta: { ...(context.meta || {}), streamIndex: index } };
      const result = await validator.validateAsync(record, itemContext);
      yield options.resultsOnly === false ? { index, input: record, result } : result;
      index++;
      if (index % budget === 0) await nextImmediate();
      if (options.stopOnInvalid && !result.isValid) return;
    }
  }

  validateAt(schema, path, value, context = {}, options = {}) {
    const compiled = this.compile(schema, options);
    const field = compiled.get(String(path));
    if (!field) throw new ValidationConfigurationError(`Schema does not define field [${path}].`);
    const input = Object.create(null);
    setPath(input, path, value);
    return this.validate({ [path]: field.source }, input, context, options);
  }

  validatePatch(schema, data, context = {}, options = {}) {
    const source = schema instanceof SchemaDefinition ? schema.partial() : new SchemaDefinition(schema || {}).partial();
    return this.validate(source, data, context, options);
  }

  validateChanged(schema, previous = {}, next = {}, context = {}, options = {}) {
    const changed = Object.create(null);
    const fields = schema instanceof SchemaDefinition ? schema.fields : schema || {};
    for (const field of Object.keys(fields)) {
      const before = getPath(previous, field);
      const after = getPath(next, field);
      if (!Object.is(before, after)) setPath(changed, field, after);
    }
    return this.validatePatch(schema, changed, context, options);
  }

  async validateInWorker(schema, data, context = {}, options = {}) {
    const compiled = this.compile(schema, options);
    if (!compiled.workerSafe) throw new ValidationConfigurationError('This schema contains functions, contextual rules, wildcards, or non-worker-safe rules and cannot run in a worker.');
    if (!this.workerPool) this.workerPool = new ValidationWorkerPool({ ...this.configuration.get('worker', {}), ...(options.worker || {}) });
    const result = await this.workerPool.run({
      schema: serializeForWorker(schema),
      data,
      context: this._serializableContext(context),
      options: { profile: this.configuration.get('profile'), sanitize: options.sanitize === true, manager: { observability: { enabled: false } } },
    }, { signal: context?.signal, timeoutMs: options.timeoutMs || this.configuration.get('worker.timeoutMs', 30_000) });
    return new ValidationResult({
      ...result,
      errorBag: new ErrorBag((result.issues || []).map((issue) => new ValidationIssue(issue))),
    });
  }

  context(input = {}) {
    const adapters = Object.fromEntries(this.adapters);
    return input instanceof ValidationContext ? input : new ValidationContext({ ...input, adapters: { ...adapters, ...(input.adapters || {}) } }, { deadlineMs: this.configuration.get('limits.deadlineMs', 0) });
  }

  _serializableContext(context = {}) {
    return {
      id: context.id,
      requestId: context.requestId,
      tenantId: context.tenantId,
      teamId: context.teamId,
      guard: context.guard,
      transport: context.transport,
      locale: context.locale,
      meta: cloneSafe(context.meta || {}),
      deadlineAt: context.deadlineAt,
    };
  }

  registerRule(name, definition, options = {}) { return this.registry.register(name, definition, options); }
  registerMessages(locale, messages, attributes = undefined) { this.messages.register(locale, messages, attributes); return this; }
  unregisterRule(name) { return this.registry.unregister(name); }
  registerAdapter(name, adapter, options = {}) {
    const key = String(name);
    this.adapters.set(key, adapter);
    this._ownedAdapters.delete(key);
    if (options.owned === true) this._ownedAdapters.add(key);
    return this;
  }
  adapter(name) { return this.adapters.get(String(name)) || null; }
  async unregisterAdapter(name, options = {}) {
    const key = String(name);
    const adapter = this.adapters.get(key);
    const owned = this._ownedAdapters.has(key);
    this.adapters.delete(key);
    this._ownedAdapters.delete(key);
    if (adapter && (options.close === true || owned)) await adapter.close?.();
    return adapter || null;
  }
  freeze() { this.registry.freeze(); return this; }

  clearCompilerCache() { this._cache.clear(); this._cacheBytes = 0; return this; }
  compilerCacheStats() { return { size: this._cache.size, max: this._cacheMax, bytes: this._cacheBytes, maxBytes: this._cacheMaxBytes, bytesHighWater: this._cacheBytesHighWater, hits: this._cacheHits, misses: this._cacheMisses, evictions: this._cacheEvictions }; }
  describe(schema, options = {}) { return this.compile(schema, options).describe(); }
  toJSONSchema(schema, options = {}) { return this.compile(schema, options).toJSONSchema(); }
  rules() { return this.registry.list(); }
  healthSnapshot() { return this.health.snapshot(); }
  metricsSnapshot() { return this.metrics.snapshot(); }
  prometheus() { return this.metrics.toPrometheus(); }

  with(options = {}) {
    return new ValidatorManager({
      ...this.configuration.toJSON(),
      ...options,
      registry: options.registry || this.registry.clone({ duplicate: 'replace' }),
      messages: options.messages || this.messages,
      adapters: { ...Object.fromEntries(this.adapters), ...(options.adapters || {}) },
    });
  }

  async close() {
    await this.workerPool?.close?.();
    for (const key of this._ownedAdapters) await this.adapters.get(key)?.close?.();
    this._ownedAdapters.clear();
    this.removeAllListeners();
  }
}

module.exports = { ValidatorManager, ManagedValidator, buildBsonTypes, serializeForWorker, estimateCompiledBytes };


