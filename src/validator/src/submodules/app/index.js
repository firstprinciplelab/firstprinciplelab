'use strict';

const LegacySchemaValidator = require('./legacy');
const { ValidatorManager } = require('../../enterprise/ValidatorManager');
const { ValidationResult } = require('../../enterprise/ValidationResult');
const { ErrorBag } = require('../../enterprise/ErrorBag');
const { SchemaDefinition } = require('../../enterprise/SchemaDefinition');
const { RuleBuilder } = require('../../enterprise/RuleBuilder');

function isAsyncFunction(fn) {
  return typeof fn === 'function' && fn.constructor?.name === 'AsyncFunction';
}

function normalizeSchemaInput(schema) {
  if (schema instanceof SchemaDefinition) return schema;
  return schema || {};
}

class SchemaValidator extends LegacySchemaValidator {
  static enterprisePlugins = new Map();

  constructor(rawSchema, options = {}) {
    const profile = String(options.profile || 'legacy').toLowerCase();
    super(profile === 'legacy' ? rawSchema : {}, profile === 'legacy' ? options : { ...options, errorMessages: options.errorMessages || {} });
    this.profile = profile;
    this.rawSchema = normalizeSchemaInput(rawSchema);
    this._ownsManager = false;
    this._lastResult = null;

    if (profile !== 'legacy') {
      this.manager = options.manager || new ValidatorManager({
        ...options,
        profile,
        events: options.events,
        logger: options.logger,
        adapters: options.adapters,
      });
      this._ownsManager = !options.manager;
      this._installEnterprisePlugins();
      this.compiled = this.manager.compile(this.rawSchema, options);
      this.schema = this.rawSchema instanceof SchemaDefinition ? this.rawSchema.fields : this.rawSchema;
    }
  }

  static registerValidator(name, validatorFn, defaultErrorDetail = {}) {
    LegacySchemaValidator.registerValidator(name, validatorFn, defaultErrorDetail);
    SchemaValidator.enterprisePlugins.set(name, { validatorFn, defaultErrorDetail });
    SchemaValidator.plugins = LegacySchemaValidator.plugins;
    return SchemaValidator;
  }

  static unregisterValidator(name) {
    SchemaValidator.enterprisePlugins.delete(name);
    if (LegacySchemaValidator.plugins) delete LegacySchemaValidator.plugins[name];
    return SchemaValidator;
  }

  _installEnterprisePlugins() {
    for (const [name, plugin] of SchemaValidator.enterprisePlugins) {
      if (this.manager.registry.has(name)) continue;
      const detail = plugin.defaultErrorDetail || {};
      this.manager.registerRule(name, {
        phase: 80,
        async: isAsyncFunction(plugin.validatorFn),
        code: detail.code || 'PLUGIN_ERROR',
        status: detail.status || 422,
        severity: detail.severity || 'error',
        message: detail.message || `The field {field} failed the ${name} rule.`,
        validate(value, args, runtime) {
          const option = args.length <= 1 ? args[0] : args;
          return plugin.validatorFn(value, option, runtime.data, runtime.context);
        },
      });
    }
  }

  isLegacy() { return this.profile === 'legacy'; }
  isEnterprise() { return this.profile === 'enterprise'; }
  isStrict() { return this.profile === 'strict' || this.profile === 'enterprise'; }

  compile() {
    if (this.isLegacy()) return this.schema;
    this.compiled = this.manager.compile(this.rawSchema, this.options);
    return this.compiled;
  }

  describe() {
    if (this.isLegacy()) {
      return {
        profile: 'legacy',
        fields: Object.keys(this.schema || {}),
        async: false,
        compatibility: true,
      };
    }
    return this.compiled.describe();
  }

  explain() { return this.describe(); }
  toJSONSchema() { return this.isLegacy() ? this.managerForIntrospection().toJSONSchema(this.rawSchema) : this.compiled.toJSONSchema(); }
  toOpenApiSchema() { return this.isLegacy() ? this.managerForIntrospection().compile(this.rawSchema).toOpenApiSchema() : this.compiled.toOpenApiSchema(); }
  isAsync() { return this.isLegacy() ? false : this.compiled.isAsync(); }

  managerForIntrospection() {
    if (this.manager) return this.manager;
    this.manager = new ValidatorManager({ profile: 'strict', observability: { enabled: false } });
    this._ownsManager = true;
    this._installEnterprisePlugins();
    return this.manager;
  }

  before(callback) {
    if (typeof callback !== 'function') throw new TypeError('before() expects a function.');
    this.beforeHooks.push(callback);
    return this;
  }

  after(callback) {
    if (typeof callback !== 'function') throw new TypeError('after() expects a function.');
    this.afterHooks.push(callback);
    return this;
  }

  validate(data, context = {}) {
    if (this.isLegacy()) return super.validate(data, context);
    for (const hook of this.beforeHooks) hook(data, context);
    const result = this.manager.engine.validate(this.compiled, data, this.manager.context(context), {
      ...this.options,
      enableBenchmark: this.options.enableBenchmark,
    });
    this._lastResult = result;
    for (const hook of this.afterHooks) hook(data, context, result);
    return result;
  }

  async validateAsync(data, context = {}) {
    if (this.isLegacy()) return super.validateAsync(data, context);
    for (const hook of this.beforeHooks) await hook(data, context);
    let result;
    if ((this.options.execution === 'worker' || this.options.useWorkerThreads) && this.compiled.workerSafe) {
      result = await this.manager.validateInWorker(this.rawSchema, data, context, this.options);
    } else {
      result = await this.manager.engine.validateAsync(this.compiled, data, this.manager.context(context), {
        ...this.options,
        enableBenchmark: this.options.enableBenchmark,
      });
    }
    this._lastResult = result;
    for (const hook of this.afterHooks) await hook(data, context, result);
    return result;
  }

  sanitizeData(data, context = {}) {
    if (this.isLegacy()) return super.sanitizeData(data);
    const result = this.manager.engine.validate(this.compiled, data, this.manager.context(context), { ...this.options, sanitize: true });
    return result.sanitizedData ?? result.validatedData;
  }

  validateWithSanitization(data, context = {}) {
    if (this.isLegacy()) return super.validateWithSanitization(data, context);
    for (const hook of this.beforeHooks) hook(data, context);
    const result = this.manager.engine.validate(this.compiled, data, this.manager.context(context), { ...this.options, sanitize: true, enableBenchmark: this.options.enableBenchmark });
    this._lastResult = result;
    for (const hook of this.afterHooks) hook(data, context, result);
    return result;
  }

  async validateWithSanitizationAsync(data, context = {}) {
    if (this.isLegacy()) return super.validateWithSanitizationAsync(data, context);
    for (const hook of this.beforeHooks) await hook(data, context);
    const result = await this.manager.engine.validateAsync(this.compiled, data, this.manager.context(context), { ...this.options, sanitize: true, enableBenchmark: this.options.enableBenchmark });
    this._lastResult = result;
    for (const hook of this.afterHooks) await hook(data, context, result);
    return result;
  }

  validateAt(path, value, context = {}) {
    if (this.isLegacy()) {
      const rule = this.schema[path];
      if (!rule) return { isValid: true, errors: {} };
      return new SchemaValidator({ [path]: rule }, this.options).validate({ [path]: value }, context);
    }
    const field = this.compiled.get(path);
    if (!field) return new ValidationResult({ isValid: true, errorBag: new ErrorBag(), data: {}, validatedData: {}, profile: this.profile, schemaId: this.compiled.id });
    return this.manager.validate({ [path]: field.source }, { [path]: value }, context, this.options);
  }

  validatePartial(data, context = {}) {
    if (this.isLegacy()) {
      const schema = Object.fromEntries(Object.entries(this.schema).map(([field, rule]) => [field, typeof rule === 'string' ? rule.replace(/(^|\|)required(?=\||$)/g, '').replace(/^\||\|$/g, '') : { ...rule, required: false, optional: true }]));
      return new SchemaValidator(schema, this.options).validate(data, context);
    }
    const schema = Object.fromEntries(Object.entries(this.rawSchema instanceof SchemaDefinition ? this.rawSchema.fields : this.rawSchema).map(([field, rule]) => {
      if (rule instanceof RuleBuilder) return [field, rule.optional()];
      if (typeof rule === 'string') return [field, rule.split('|').filter((part) => part !== 'required').concat('optional').join('|')];
      return [field, { ...(rule || {}), required: false, optional: true }];
    }));
    return this.manager.validate(schema, data, context, this.options);
  }

  aggregateErrors(validationResult) {
    if (validationResult?.errorBag instanceof ErrorBag) {
      const aggregated = validationResult.errorBag.all().map((issue) => ({ field: issue.field, ...issue.toJSON() }));
      return {
        aggregated,
        aggregateErrors: aggregated,
        errors: Object.fromEntries(aggregated.map((issue) => [issue.field, issue.message])),
      };
    }
    return super.aggregateErrors(validationResult);
  }

  extendSchema(newSchema) {
    if (this.isLegacy()) return super.extendSchema(newSchema);
    const current = this.rawSchema instanceof SchemaDefinition ? this.rawSchema.fields : this.rawSchema;
    this.rawSchema = { ...current, ...(newSchema instanceof SchemaDefinition ? newSchema.fields : newSchema) };
    this.schema = this.rawSchema;
    this.compiled = this.manager.compile(this.rawSchema, this.options);
    return this;
  }

  lastResult() { return this._lastResult; }
  validated() { return this._lastResult?.validated?.() || null; }
  errors() { return this._lastResult?.errorBag || null; }

  async close() {
    if (this._ownsManager) await this.manager?.close?.();
  }
}

SchemaValidator.defaultOptions = LegacySchemaValidator.defaultOptions;
SchemaValidator.DEFAULT_RULE_ORDER = LegacySchemaValidator.DEFAULT_RULE_ORDER;
SchemaValidator.plugins = LegacySchemaValidator.plugins || Object.create(null);

module.exports = SchemaValidator;


