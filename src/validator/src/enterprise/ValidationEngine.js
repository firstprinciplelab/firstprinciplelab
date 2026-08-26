'use strict';

const { ErrorBag } = require('./ErrorBag');
const { ValidationIssue } = require('./ValidationIssue');
const { ValidationResult } = require('./ValidationResult');
const { ValidationContext } = require('./ValidationContext');
const { InputGuard } = require('./security/InputGuard');
const { ValidationAsyncRequiredError, ValidationConfigurationError, ValidationAdapterError, ValidationLimitError } = require('./errors');
const {
  cloneSafe,
  getPath,
  hasPath,
  setPath,
  pathToString,
  normalizePath,
  escapeHtml,
  isPromiseLike,
  nextImmediate,
  nowMs,
} = require('./support');
const { PHASES } = require('./constants');
const { empty } = require('./builtins');

function receivedType(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (Buffer.isBuffer(value)) return 'buffer';
  if (value instanceof Date) return 'date';
  return typeof value;
}

function formatMessage(template, replacements = {}) {
  return String(template || '').replace(/{([^}]+)}/g, (match, key) => {
    const value = replacements[key];
    if (value === undefined || value === null) return match;
    if (Array.isArray(value)) return value.join(', ');
    if (typeof value === 'object') return value.path || value.$ref || JSON.stringify(value);
    return String(value);
  });
}

function normalizeRuleResult(result) {
  if (result === true || result === undefined) return { ok: true };
  if (result === false || result === null) return { ok: false };
  if (typeof result === 'string') return { ok: false, message: result };
  if (typeof result === 'object') {
    if ('ok' in result) return { ...result, ok: result.ok === true };
    if ('valid' in result) return { ...result, ok: result.valid === true };
  }
  return { ok: Boolean(result) };
}

function* iterateWildcardPaths(data, template, options = {}) {
  const maxPaths = Math.max(1, Number(options.maxPaths || 100_000));
  let yielded = 0;
  function* visit(cursor, index, path) {
    if (index >= template.length) {
      yielded++;
      if (yielded > maxPaths) throw new ValidationLimitError('maxWildcardPaths', yielded, maxPaths);
      yield path;
      return;
    }
    const segment = template[index];
    if (segment !== '*') {
      yield* visit(cursor == null ? undefined : cursor[segment], index + 1, [...path, segment]);
      return;
    }
    if (Array.isArray(cursor)) {
      for (let itemIndex = 0; itemIndex < cursor.length; itemIndex++) {
        yield* visit(cursor[itemIndex], index + 1, [...path, itemIndex]);
      }
      return;
    }
    if (cursor && typeof cursor === 'object') {
      for (const key of Object.keys(cursor)) yield* visit(cursor[key], index + 1, [...path, key]);
    }
  }
  yield* visit(data, 0, []);
}

function expandWildcardPaths(data, template, options = {}) {
  return [...iterateWildcardPaths(data, template, options)];
}

function topLevelKnownKeys(compiled) {
  const keys = new Set();
  for (const field of compiled.fields) if (field.path.length) keys.add(String(field.path[0]));
  return keys;
}

class ValidationEngine {
  constructor(options = {}) {
    this.configuration = options.configuration;
    this.metrics = options.metrics;
    this.events = options.events || null;
    this.logger = options.logger || null;
    this.messages = options.messages || null;
    this.bsonTypes = options.bsonTypes || Object.create(null);
    this.inputGuard = new InputGuard(this.configuration);
  }

  validate(compiled, input, context = {}, options = {}) {
    if (compiled.async && this.configuration.get('asyncPolicy') !== 'legacy-skip') {
      const names = compiled.fields.flatMap((field) => field.operations.filter((operation) => operation.async).map((operation) => `${field.field}:${operation.name}`));
      throw new ValidationAsyncRequiredError(names);
    }
    return this._executeSync(compiled, input, context, { ...options, mode: 'sync' });
  }

  validateAsync(compiled, input, context = {}, options = {}) {
    return this._executeAsync(compiled, input, context, { ...options, mode: options.cooperative === false ? 'async' : 'cooperative' });
  }

  _prepareInput(input) {
    if (input == null || typeof input !== 'object' || Array.isArray(input)) {
      throw new ValidationConfigurationError('Validation input must be an object.', { receivedType: receivedType(input) });
    }
    const clone = this.configuration.get('cloneInput', false);
    return clone ? cloneSafe(input, { maxDepth: this.configuration.get('limits.maxDepth', 32), mode: this.configuration.get('security.blockedKeyPolicy', 'strip') }) : input;
  }

  _start(compiled, input, contextInput, execution) {
    const startedAt = nowMs();
    const context = contextInput instanceof ValidationContext
      ? contextInput
      : new ValidationContext(contextInput, {
          locale: execution.locale || 'en',
          adapters: execution.adapters,
          services: execution.services,
          deadlineMs: execution.deadlineMs || this.configuration.get('limits.deadlineMs', 0),
        });
    context.ensureActive();
    // Inspect the original descriptor graph before cloning. This guarantees
    // blocked keys and accessor properties are reported with typed validation
    // errors instead of leaking a lower-level clone error.
    if (input == null || typeof input !== 'object' || Array.isArray(input)) {
      throw new ValidationConfigurationError('Validation input must be an object.', { receivedType: receivedType(input) });
    }
    const inputStats = this.inputGuard.scan(input);
    const data = this._prepareInput(input);
    const bag = new ErrorBag();
    const output = this._initialOutput(compiled, data);
    const state = {
      compiled,
      data,
      output,
      bag,
      warnings: [],
      context,
      operations: 0,
      fields: 0,
      globalBail: false,
      mode: execution.mode,
      sliceStartedAt: nowMs(),
      sliceOperations: 0,
      sanitize: execution.sanitize === true,
      pathPrefix: normalizePath(execution.pathPrefix || []),
    };
    this._emit('validator:started', { schemaId: compiled.id, profile: this.configuration.get('profile'), contextId: context.id });
    this.metrics?.increment('validations_total', { profile: this.configuration.get('profile') });
    return { state, inputStats, startedAt };
  }

  _executeSync(compiled, input, contextInput, execution) {
    const { state, inputStats, startedAt } = this._start(compiled, input, contextInput, execution);
    try {
      this._applyUnknownPolicy(compiled, state.data, state.output, state.bag, state.pathPrefix);
      for (const field of compiled.fields) {
        if (state.globalBail) break;
        const concretePaths = field.wildcard
          ? iterateWildcardPaths(state.data, field.path, { maxPaths: this.configuration.get('limits.maxWildcardPaths', 100_000) })
          : [field.path];
        for (const concretePath of concretePaths) {
          if (state.globalBail) break;
          state.context.ensureActive();
          this._runFieldSync(field, concretePath, state);
          state.fields++;
        }
      }
      this._runSchemaRefinementsSync(state);
      if (!state.bag.has()) this._runSchemaTransformsSync(state);
    } catch (error) {
      this._recordEngineError(compiled, state, error);
      throw error;
    }
    return this._finish(state, inputStats, startedAt, execution);
  }

  async _executeAsync(compiled, input, contextInput, execution) {
    const { state, inputStats, startedAt } = this._start(compiled, input, contextInput, execution);
    try {
      this._applyUnknownPolicy(compiled, state.data, state.output, state.bag, state.pathPrefix);
      for (const field of compiled.fields) {
        if (state.globalBail) break;
        const concretePaths = field.wildcard
          ? iterateWildcardPaths(state.data, field.path, { maxPaths: this.configuration.get('limits.maxWildcardPaths', 100_000) })
          : [field.path];
        for (const concretePath of concretePaths) {
          if (state.globalBail) break;
          state.context.ensureActive();
          await this._runFieldAsync(field, concretePath, state);
          state.fields++;
          await this._yieldIfNeeded(state);
        }
      }
      await this._runSchemaRefinementsAsync(state);
      if (!state.bag.has()) await this._runSchemaTransformsAsync(state);
    } catch (error) {
      this._recordEngineError(compiled, state, error);
      throw error;
    }
    return this._finish(state, inputStats, startedAt, execution);
  }

  _schemaIssue(state, refinement, outcome = {}) {
    const path = outcome.path || refinement.path || [];
    const message = outcome.message || refinement.message || 'The input is invalid.';
    state.bag.add(new ValidationIssue({
      path,
      rule: 'schema',
      code: outcome.code || refinement.code || 'SCHEMA_REFINEMENT_FAILED',
      message,
      severity: outcome.severity || refinement.severity || 'error',
      status: outcome.status || refinement.status || 422,
      meta: outcome.meta || null,
    }));
    this._enforceErrorBudget(state);
  }

  _runSchemaRefinementsSync(state) {
    for (const refinement of state.compiled.options.refinements || []) {
      state.context.ensureActive();
      this._countOperation(state);
      let outcome;
      try { outcome = refinement.callback(state.output, state.data, state.context); }
      catch (error) { outcome = { ok: false, message: error.message, code: error.code || refinement.code }; }
      if (isPromiseLike(outcome)) throw new ValidationAsyncRequiredError(['schema:refine']);
      const normalized = normalizeRuleResult(outcome);
      if (!normalized.ok) this._schemaIssue(state, refinement, normalized);
      if (state.globalBail) break;
    }
  }

  async _runSchemaRefinementsAsync(state) {
    for (const refinement of state.compiled.options.refinements || []) {
      state.context.ensureActive();
      this._countOperation(state);
      let outcome;
      try { outcome = await refinement.callback(state.output, state.data, state.context); }
      catch (error) { outcome = { ok: false, message: error.message, code: error.code || refinement.code }; }
      const normalized = normalizeRuleResult(outcome);
      if (!normalized.ok) this._schemaIssue(state, refinement, normalized);
      if (state.globalBail) break;
      await this._yieldIfNeeded(state);
    }
  }

  _runSchemaTransformsSync(state) {
    for (const transform of state.compiled.options.transforms || []) {
      state.context.ensureActive();
      this._countOperation(state);
      const output = transform(state.output, state.data, state.context);
      if (isPromiseLike(output)) throw new ValidationAsyncRequiredError(['schema:transform']);
      if (output !== undefined) state.output = output;
    }
  }

  async _runSchemaTransformsAsync(state) {
    for (const transform of state.compiled.options.transforms || []) {
      state.context.ensureActive();
      this._countOperation(state);
      const output = await transform(state.output, state.data, state.context);
      if (output !== undefined) state.output = output;
      await this._yieldIfNeeded(state);
    }
  }

  _recordEngineError(compiled, state, error) {
    this.metrics?.increment('errors_total', { code: error.code || error.name || 'ERROR' });
    this._emit('validator:error', { schemaId: compiled.id, contextId: state.context.id, code: error.code || error.name });
  }

  _finish(state, inputStats, startedAt, execution) {
    const elapsedMs = nowMs() - startedAt;
    const result = new ValidationResult({
      isValid: !state.bag.has(),
      errorBag: state.bag,
      data: state.output,
      validatedData: state.output,
      sanitizedData: state.sanitize ? state.output : undefined,
      warnings: state.warnings,
      meta: {
        input: inputStats,
        fieldsProcessed: state.fields,
        ruleExecutions: state.operations,
        async: state.mode !== 'sync',
        contextId: state.context.id,
      },
      timings: { validationTimeMs: elapsedMs },
      benchmark: execution.enableBenchmark || this.configuration.get('enableBenchmark', false) ? { validationTimeMs: elapsedMs } : undefined,
      profile: this.configuration.get('profile'),
      schemaId: state.compiled.id,
    });
    this.metrics?.observe('validation_duration_ms', elapsedMs, { profile: this.configuration.get('profile') });
    this.metrics?.increment(result.isValid ? 'passed_total' : 'failed_total', { schema: state.compiled.id });
    this.metrics?.record({ schemaId: state.compiled.id, durationMs: elapsedMs, valid: result.isValid, errors: state.bag.size });
    const slowMs = this.configuration.get('observability.slowMs', 25);
    if (elapsedMs >= slowMs) this._emit('validator:slow', { schemaId: state.compiled.id, durationMs: elapsedMs, errors: state.bag.size });
    this._emit(result.isValid ? 'validator:passed' : 'validator:failed', { schemaId: state.compiled.id, durationMs: elapsedMs, errors: state.bag.size, contextId: state.context.id });
    this._logResult(result);
    return result;
  }

  _initialOutput(compiled, data) {
    const policy = compiled.options.unknownKeys || this.configuration.get('unknownKeys', 'preserve');
    if (policy === 'preserve' || policy === 'passthrough') return cloneSafe(data, { maxDepth: this.configuration.get('limits.maxDepth', 32) });
    return Object.create(null);
  }

  _applyUnknownPolicy(compiled, data, output, bag, prefix) {
    const policy = compiled.options.unknownKeys || this.configuration.get('unknownKeys', 'preserve');
    if (policy === 'preserve' || policy === 'passthrough') return;
    const known = topLevelKnownKeys(compiled);
    for (const key of Object.keys(data)) {
      if (known.has(key)) continue;
      if (policy === 'strip') delete output[key];
      else if (policy === 'error') {
        bag.add(new ValidationIssue({
          path: [...prefix, key],
          rule: 'unknownKeys',
          code: 'UNKNOWN_FIELD',
          message: `The field ${[...prefix, key].join('.')} is not allowed.`,
          status: 422,
        }));
      }
    }
  }

  _prepareField(field, concretePath, state) {
    const fullPath = [...state.pathPrefix, ...concretePath];
    let present = hasPath(state.data, concretePath);
    let value = getPath(state.data, concretePath);
    const options = field.options || Object.create(null);

    if ((!present || value == null) && Object.prototype.hasOwnProperty.call(options, 'default')) {
      value = typeof options.default === 'function' ? options.default(state.data, state.context) : cloneSafe(options.default);
      setPath(state.data, concretePath, value);
      present = true;
    }
    if (!this._conditionPasses(options.when, state.data, state.context, value)) {
      return { skip: true, value, present, fullPath, fieldName: pathToString(concretePath) };
    }
    if (options.coerce || this.configuration.get('coercion', false)) {
      const coerced = this._coerce(value, field.type, options.coerce);
      if (coerced.ok) {
        value = coerced.value;
        setPath(state.data, concretePath, value);
      }
    }
    return { skip: false, value, present, fullPath, fieldName: pathToString(concretePath) };
  }

  _conditionPasses(when, data, context, value) {
    if (!when) return true;
    if (typeof when === 'function') return when(data, context, value) !== false;
    if (typeof when === 'object' && typeof when.condition === 'function') return when.condition(data, context, value) !== false;
    if (typeof when === 'object') {
      const path = when.field || when.path;
      const actual = path == null ? value : getPath(data, path);
      if (Object.prototype.hasOwnProperty.call(when, 'equals')) return Object.is(actual, when.equals);
      if (Object.prototype.hasOwnProperty.call(when, 'is')) return Object.is(actual, when.is);
      if (Object.prototype.hasOwnProperty.call(when, 'notEquals')) return !Object.is(actual, when.notEquals);
      if (Array.isArray(when.in)) return when.in.some((candidate) => Object.is(candidate, actual));
      if (Object.prototype.hasOwnProperty.call(when, 'exists')) return hasPath(data, path) === Boolean(when.exists);
    }
    return when !== false;
  }

  _mergeConditionalField(field, branch) {
    if (!branch) return field;
    const operations = [...field.operations, ...branch.operations]
      .map((operation, index) => ({ ...operation, index }))
      .sort((left, right) => left.phase - right.phase || left.index - right.index);
    return {
      ...field,
      type: branch.type === undefined ? field.type : branch.type,
      operations,
      options: { ...field.options, ...branch.options, when: null },
      messages: { ...field.messages, ...branch.messages },
      meta: { ...field.meta, ...branch.meta },
      optional: field.optional || branch.optional,
      nullable: field.nullable || branch.nullable,
      nested: branch.nested || field.nested,
      nestedScalar: branch.nested ? branch.nestedScalar : field.nestedScalar,
      async: field.async || branch.async,
      workerSafe: field.workerSafe && branch.workerSafe,
      conditional: null,
    };
  }

  _selectConditionalFieldSync(field, concretePath, state) {
    if (!field.conditional) return field;
    const value = getPath(state.data, concretePath);
    const outcome = typeof field.conditional.condition === 'function'
      ? field.conditional.condition(state.data, state.context, value)
      : this._conditionPasses(field.conditional.condition, state.data, state.context, value);
    if (isPromiseLike(outcome)) throw new ValidationAsyncRequiredError([`${field.field}:when`]);
    return this._mergeConditionalField(field, outcome !== false ? field.conditional.thenField : field.conditional.elseField);
  }

  async _selectConditionalFieldAsync(field, concretePath, state) {
    if (!field.conditional) return field;
    const value = getPath(state.data, concretePath);
    const outcome = typeof field.conditional.condition === 'function'
      ? await field.conditional.condition(state.data, state.context, value)
      : this._conditionPasses(field.conditional.condition, state.data, state.context, value);
    return this._mergeConditionalField(field, outcome !== false ? field.conditional.thenField : field.conditional.elseField);
  }

  _runFieldSync(field, concretePath, state) {
    field = this._selectConditionalFieldSync(field, concretePath, state);
    const prepared = this._prepareField(field, concretePath, state);
    if (prepared.skip) return;
    let { value, present } = prepared;
    const fieldStartErrors = state.bag.size;
    const runtime = this._runtime(field, concretePath, prepared, state);

    let presenceBailed = false;
    for (const operation of field.operations) {
      if (operation.phase !== PHASES.PRESENCE) continue;
      const outcome = this._executeRuleSync(operation, value, runtime, state);
      if (!outcome.ok) {
        this._recordFailure(outcome, operation, field, runtime, state, value);
        if (this._shouldBail(field, operation, state)) { presenceBailed = true; break; }
      }
    }
    if (presenceBailed || (state.bag.size > fieldStartErrors && this._fieldBail(field, state))) return;
    if (!present && field.optional) return;
    const presence = field.operations.filter((operation) => operation.phase === PHASES.PRESENCE);
    if (!present && !presence.some((operation) => operation.name.startsWith('required') || operation.name === 'present')) return;
    if (value === null && field.nullable) { setPath(state.output, concretePath, null); return; }
    if (empty(value) && !presence.some((operation) => operation.name === 'required' || operation.name === 'filled')) return;

    value = this._runNormalizersSync(field, value, runtime, state);
    if (state.bag.size > fieldStartErrors) return;
    if (!Object.is(value, prepared.value)) setPath(state.data, concretePath, cloneSafe(value));

    if (field.type !== undefined && !this._checkType(value, field.type)) {
      this._recordTypeFailure(field, runtime, state, value);
      return;
    }
    for (const operation of field.operations) {
      if (operation.phase === PHASES.PRESENCE || operation.kind === 'transformer' || operation.kind === 'normalizer') continue;
      if (operation.async) {
        if (this.configuration.get('asyncPolicy') === 'legacy-skip') continue;
        throw new ValidationAsyncRequiredError([`${field.field}:${operation.name}`]);
      }
      const outcome = this._executeRuleSync(operation, value, runtime, state);
      if (!outcome.ok) {
        this._recordFailure(outcome, operation, field, runtime, state, value);
        if (this._shouldBail(field, operation, state)) break;
      }
    }
    if (state.bag.size === fieldStartErrors && field.nested) {
      value = this._runNestedSync(field, value, runtime, state);
    }
    if (state.bag.size === fieldStartErrors) {
      value = this._runTransformsSync(field, value, runtime, state);
      value = this._sanitizeValue(field, value, state);
      setPath(state.output, concretePath, cloneSafe(value));
    } else if ((field.options?.keepInvalid ?? false) && present) setPath(state.output, concretePath, cloneSafe(value));
  }

  async _runFieldAsync(field, concretePath, state) {
    field = await this._selectConditionalFieldAsync(field, concretePath, state);
    const prepared = this._prepareField(field, concretePath, state);
    if (prepared.skip) return;
    let { value, present } = prepared;
    const fieldStartErrors = state.bag.size;
    const runtime = this._runtime(field, concretePath, prepared, state);

    let presenceBailed = false;
    for (const operation of field.operations) {
      if (operation.phase !== PHASES.PRESENCE) continue;
      const outcome = await this._executeRuleAsync(operation, value, runtime, state);
      if (!outcome.ok) {
        this._recordFailure(outcome, operation, field, runtime, state, value);
        if (this._shouldBail(field, operation, state)) { presenceBailed = true; break; }
      }
      await this._yieldIfNeeded(state);
    }
    if (presenceBailed || (state.bag.size > fieldStartErrors && this._fieldBail(field, state))) return;
    if (!present && field.optional) return;
    const presence = field.operations.filter((operation) => operation.phase === PHASES.PRESENCE);
    if (!present && !presence.some((operation) => operation.name.startsWith('required') || operation.name === 'present')) return;
    if (value === null && field.nullable) { setPath(state.output, concretePath, null); return; }
    if (empty(value) && !presence.some((operation) => operation.name === 'required' || operation.name === 'filled')) return;

    value = await this._runNormalizersAsync(field, value, runtime, state);
    if (state.bag.size > fieldStartErrors) return;
    if (!Object.is(value, prepared.value)) setPath(state.data, concretePath, cloneSafe(value));

    if (field.type !== undefined && !this._checkType(value, field.type)) {
      this._recordTypeFailure(field, runtime, state, value);
      return;
    }
    for (const operation of field.operations) {
      if (operation.phase === PHASES.PRESENCE || operation.kind === 'transformer' || operation.kind === 'normalizer') continue;
      const outcome = await this._executeRuleAsync(operation, value, runtime, state);
      if (!outcome.ok) {
        this._recordFailure(outcome, operation, field, runtime, state, value);
        if (this._shouldBail(field, operation, state)) break;
      }
      await this._yieldIfNeeded(state);
    }
    if (state.bag.size === fieldStartErrors && field.nested) {
      value = await this._runNestedAsync(field, value, runtime, state);
    }
    if (state.bag.size === fieldStartErrors) {
      value = await this._runTransformsAsync(field, value, runtime, state);
      value = this._sanitizeValue(field, value, state);
      setPath(state.output, concretePath, cloneSafe(value));
    } else if ((field.options?.keepInvalid ?? false) && present) setPath(state.output, concretePath, cloneSafe(value));
  }

  _runtime(field, concretePath, prepared, state) {
    return {
      data: state.data,
      output: state.output,
      field: prepared.fieldName,
      path: prepared.fullPath,
      present: prepared.present,
      context: state.context,
      options: field.options,
      meta: field.meta,
      compiledField: field,
      engine: this,
    };
  }

  _executeRuleSync(operation, value, runtime, state) {
    this._countOperation(state);
    try {
      const result = operation.definition.validate(value, operation.args, runtime);
      if (isPromiseLike(result)) throw new ValidationAsyncRequiredError([`${runtime.field}:${operation.name}`]);
      return normalizeRuleResult(result);
    } catch (error) {
      if (error instanceof ValidationAsyncRequiredError) throw error;
      return { ok: false, cause: error, code: error.code || 'RULE_EXECUTION_ERROR' };
    }
  }

  async _executeRuleAsync(operation, value, runtime, state) {
    this._countOperation(state);
    try {
      const result = await operation.definition.validate(value, operation.args, runtime);
      return normalizeRuleResult(result);
    } catch (error) {
      if (error?.code === 'VALIDATION_ADAPTER_ERROR') throw error;
      if (/requires a .* adapter/i.test(error?.message || '')) {
        throw new ValidationAdapterError(error.message, { field: runtime.field, rule: operation.name }, error);
      }
      return { ok: false, cause: error, code: error.code || 'RULE_EXECUTION_ERROR' };
    }
  }

  _recordFailure(outcome, operation, field, runtime, state, value) {
    const definition = operation.definition;
    const args = operation.args;
    const parameters = { value: args[0], min: args[0], max: args[0], size: args[0], other: args[0], fields: args };
    const locale = state.context.locale;
    const label = field.meta?.label || this.messages?.attribute?.(locale, runtime.field, runtime.field) || runtime.field;
    const template = field.messages?.[operation.name]
      || field.messages?.['*']
      || outcome.message
      || this.messages?.template?.(locale, operation.name)
      || this.messages?.template?.(locale, definition.code)
      || definition.message;
    const message = formatMessage(template, {
      field: label,
      rule: operation.name,
      expected: args[0],
      ...parameters,
    });
    const issue = state.bag.add(new ValidationIssue({
      path: runtime.path,
      rule: operation.name,
      code: outcome.code || field.meta?.codes?.[operation.name] || field.meta?.code || definition.code,
      message,
      severity: outcome.severity || definition.severity,
      status: outcome.status || definition.status,
      expected: args.length <= 1 ? args[0] : args,
      receivedType: receivedType(value),
      parameters,
      meta: outcome.meta || (outcome.cause ? { cause: outcome.cause.message } : null),
    }));
    this.metrics?.increment('rule_failures_total', { rule: operation.name, code: issue.code });
    this._emit('validator:rule:failed', { schemaId: state.compiled.id, field: issue.field, rule: operation.name, code: issue.code });
    this._enforceErrorBudget(state);
  }

  _recordTypeFailure(field, runtime, state, value) {
    const expected = typeof field.type === 'function' ? field.type.name || 'constructor' : field.type;
    const locale = state.context.locale;
    const label = field.meta?.label || this.messages?.attribute?.(locale, runtime.field, runtime.field) || runtime.field;
    const template = field.messages?.type || this.messages?.template?.(locale, 'type') || 'The field {field} must be of type {expected}.';
    const message = formatMessage(template, { field: label, expected });
    state.bag.add(new ValidationIssue({ path: runtime.path, rule: 'type', code: 'INVALID_TYPE', message, expected, receivedType: receivedType(value), status: 422 }));
    this.metrics?.increment('rule_failures_total', { rule: 'type', code: 'INVALID_TYPE' });
    this._enforceErrorBudget(state);
  }

  _checkType(value, type) {
    if (typeof type === 'function') return value instanceof type;
    const normalized = String(type).toLowerCase();
    const Bson = this.bsonTypes[normalized];
    if (Bson) {
      try { return typeof Bson.isValid === 'function' ? Bson.isValid(value) : value instanceof Bson; }
      catch { return false; }
    }
    switch (normalized) {
      case 'any': return true;
      case 'string': return typeof value === 'string';
      case 'number': return typeof value === 'number' && Number.isFinite(value);
      case 'integer': return Number.isInteger(value);
      case 'boolean': return typeof value === 'boolean';
      case 'bigint': return typeof value === 'bigint';
      case 'symbol': return typeof value === 'symbol';
      case 'function': return typeof value === 'function';
      case 'array': return Array.isArray(value);
      case 'object': return value !== null && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date) && !Buffer.isBuffer(value);
      case 'date': return value instanceof Date && Number.isFinite(value.getTime());
      case 'buffer': return Buffer.isBuffer(value) || value instanceof Uint8Array;
      case 'null': return value === null;
      default: return false;
    }
  }

  _coerce(value, type, options) {
    if (value == null || type == null) return { ok: false, value };
    const normalized = typeof type === 'string' ? type.toLowerCase() : null;
    try {
      switch (normalized) {
        case 'string': return { ok: true, value: String(value) };
        case 'number': {
          const number = typeof value === 'number' ? value : Number(String(value).trim());
          return Number.isFinite(number) ? { ok: true, value: number } : { ok: false, value };
        }
        case 'integer': {
          const number = typeof value === 'number' ? value : Number(String(value).trim());
          return Number.isInteger(number) ? { ok: true, value: number } : { ok: false, value };
        }
        case 'boolean': {
          if (typeof value === 'boolean') return { ok: true, value };
          const text = String(value).trim().toLowerCase();
          if (['1', 'true', 'yes', 'on'].includes(text)) return { ok: true, value: true };
          if (['0', 'false', 'no', 'off'].includes(text)) return { ok: true, value: false };
          return { ok: false, value };
        }
        case 'date': {
          const date = value instanceof Date ? value : new Date(value);
          return Number.isFinite(date.getTime()) ? { ok: true, value: date } : { ok: false, value };
        }
        case 'bigint': return { ok: true, value: BigInt(value) };
        case 'array': return options === 'single' || options?.single ? { ok: true, value: Array.isArray(value) ? value : [value] } : { ok: Array.isArray(value), value };
        default: return { ok: false, value };
      }
    } catch { return { ok: false, value }; }
  }

  _mergeNestedErrors(state, errorBag, scalar = false) {
    for (const issue of errorBag?.all?.() || []) {
      const json = issue.toJSON();
      const path = scalar && json.path[json.path.length - 1] === '$value'
        ? json.path.slice(0, -1)
        : json.path;
      const message = scalar
        ? String(json.message || '').replace(/\$value\b/g, pathToString(path))
        : json.message;
      state.bag.add(new ValidationIssue({ ...json, path, message }));
      this._enforceErrorBudget(state);
    }
  }

  _runNestedSync(field, value, runtime, state) {
    if (field.type === 'array') {
      if (!Array.isArray(value)) return value;
      const output = [];
      for (let index = 0; index < value.length; index++) {
        const childInput = field.nestedScalar ? { $value: value[index] } : value[index];
        const child = this._executeSync(field.nested, childInput, state.context.child(), { mode: 'sync', pathPrefix: [...runtime.path, index], sanitize: state.sanitize });
        this._mergeNestedErrors(state, child.errorBag, field.nestedScalar);
        output.push(field.nestedScalar ? child.validatedData?.$value : child.validatedData);
      }
      return output;
    }
    if (value && typeof value === 'object') {
      const child = this._executeSync(field.nested, value, state.context.child(), { mode: 'sync', pathPrefix: runtime.path, sanitize: state.sanitize });
      this._mergeNestedErrors(state, child.errorBag, false);
      return child.validatedData;
    }
    return value;
  }

  async _runNestedAsync(field, value, runtime, state) {
    if (field.type === 'array') {
      if (!Array.isArray(value)) return value;
      const output = [];
      for (let index = 0; index < value.length; index++) {
        const childInput = field.nestedScalar ? { $value: value[index] } : value[index];
        const child = await this._executeAsync(field.nested, childInput, state.context.child(), { mode: state.mode, pathPrefix: [...runtime.path, index], sanitize: state.sanitize });
        this._mergeNestedErrors(state, child.errorBag, field.nestedScalar);
        output.push(field.nestedScalar ? child.validatedData?.$value : child.validatedData);
      }
      return output;
    }
    if (value && typeof value === 'object') {
      const child = await this._executeAsync(field.nested, value, state.context.child(), { mode: state.mode, pathPrefix: runtime.path, sanitize: state.sanitize });
      this._mergeNestedErrors(state, child.errorBag, false);
      return child.validatedData;
    }
    return value;
  }

  _runNormalizersSync(field, value, runtime, state) {
    let output = value;
    for (const operation of field.operations) {
      if (operation.kind !== 'normalizer') continue;
      this._countOperation(state);
      try {
        const transformed = operation.definition.transform(output, operation.args, runtime);
        if (isPromiseLike(transformed)) throw new ValidationAsyncRequiredError([`${field.field}:${operation.name}`]);
        output = transformed;
      } catch (error) {
        if (error instanceof ValidationAsyncRequiredError) throw error;
        this._recordFailure({ ok: false, message: error.message, code: 'NORMALIZATION_FAILED' }, operation, field, runtime, state, output);
        break;
      }
    }
    return output;
  }

  async _runNormalizersAsync(field, value, runtime, state) {
    let output = value;
    for (const operation of field.operations) {
      if (operation.kind !== 'normalizer') continue;
      this._countOperation(state);
      try { output = await operation.definition.transform(output, operation.args, runtime); }
      catch (error) {
        this._recordFailure({ ok: false, message: error.message, code: 'NORMALIZATION_FAILED' }, operation, field, runtime, state, output);
        break;
      }
      await this._yieldIfNeeded(state);
    }
    return output;
  }

  _runTransformsSync(field, value, runtime, state) {
    let output = value;
    for (const operation of field.operations) {
      if (operation.kind !== 'transformer') continue;
      this._countOperation(state);
      try {
        const transformed = operation.definition.transform(output, operation.args, runtime);
        if (isPromiseLike(transformed)) throw new ValidationAsyncRequiredError([`${field.field}:${operation.name}`]);
        output = transformed;
      } catch (error) {
        if (error instanceof ValidationAsyncRequiredError) throw error;
        this._recordFailure({ ok: false, message: error.message, code: 'TRANSFORM_FAILED' }, operation, field, runtime, state, output);
        break;
      }
    }
    return output;
  }

  async _runTransformsAsync(field, value, runtime, state) {
    let output = value;
    for (const operation of field.operations) {
      if (operation.kind !== 'transformer') continue;
      this._countOperation(state);
      try { output = await operation.definition.transform(output, operation.args, runtime); }
      catch (error) {
        this._recordFailure({ ok: false, message: error.message, code: 'TRANSFORM_FAILED' }, operation, field, runtime, state, output);
        break;
      }
      await this._yieldIfNeeded(state);
    }
    return output;
  }

  _sanitizeValue(field, value, state) {
    if (!state.sanitize && field.options?.sanitize === undefined) return value;
    const policy = field.options?.sanitize;
    if (policy === false) return value;
    if (typeof policy === 'function') return policy(value, state.data, state.context);
    if (typeof value !== 'string') return value;
    let output = value;
    const trim = field.options?.trim ?? this.configuration.get('sanitize.trim', false);
    const htmlEscape = field.options?.htmlEscape ?? this.configuration.get('sanitize.htmlEscape', false);
    if (trim) output = output.trim();
    if (htmlEscape) output = escapeHtml(output);
    return output;
  }

  _fieldBail(field, state) {
    return field.options?.bail === true || this.configuration.get('bail') === true || this.configuration.get('bail') === 'field';
  }

  _shouldBail(field, operation, state) {
    const policy = this.configuration.get('bail');
    if (policy === 'global') { state.globalBail = true; return true; }
    return operation.definition.bail || field.options?.bail === true || policy === true || policy === 'field';
  }

  _countOperation(state) {
    state.operations++;
    state.sliceOperations++;
    const max = this.configuration.get('limits.maxRuleExecutions', 1_000_000);
    if (state.operations > max) throw new ValidationConfigurationError(`Validation exceeded maxRuleExecutions (${max}).`, { maximum: max });
  }

  _enforceErrorBudget(state) {
    const max = this.configuration.get('limits.maxErrors', 1_000);
    if (state.bag.size >= max) state.globalBail = true;
  }

  async _yieldIfNeeded(state) {
    if (state.mode !== 'cooperative') return;
    const budgetMs = this.configuration.get('limits.cooperativeBudgetMs', 6);
    const maxPerSlice = this.configuration.get('limits.cooperativeMaxPerSlice', 256);
    if (state.sliceOperations < maxPerSlice && nowMs() - state.sliceStartedAt < budgetMs) return;
    state.context.ensureActive();
    await nextImmediate();
    state.sliceStartedAt = nowMs();
    state.sliceOperations = 0;
  }

  _emit(event, payload) {
    if (!this.configuration.get('observability.emitEvents', false)) return;
    try {
      if (typeof this.events?.dispatch === 'function') this.events.dispatch(event, payload);
      else if (typeof this.events?.emit === 'function') this.events.emit(event, payload);
    } catch {}
  }

  _logResult(result) {
    if (!this.logger || typeof this.logger.info !== 'function') return;
    const payload = { schemaId: result.schemaId, profile: result.profile, valid: result.isValid, issueCount: result.errorBag.size, durationMs: result.timings.validationTimeMs };
    try { setImmediate(() => Promise.resolve(this.logger.info('Validation completed', payload)).catch(() => {})); }
    catch {}
  }
}

module.exports = { ValidationEngine, iterateWildcardPaths, expandWildcardPaths, formatMessage, normalizeRuleResult };


