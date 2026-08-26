'use strict';

import { RESULT_AUTHORITY, RULE_CAPABILITY, RULE_PHASE, VALIDATION_TARGET } from './contracts.mjs';
import { UniversalInputGuard } from './InputGuard.mjs';
import { UniversalErrorBag, UniversalValidationIssue, UniversalValidationResult } from './ValidationResult.mjs';
import { UniversalValidationScheduler } from './ValidationScheduler.mjs';
import { UniversalValidationAbortError, UniversalValidationConfigurationError, UniversalValidationDeadlineError } from './errors.mjs';
import { assertDeadline, assertNotAborted, cloneSafe, createOperationId, deadlineAt, estimateBytes, getPath, hasPath, normalizePath, nowMs, pathToString, setPath } from './support.mjs';
import { empty } from './builtins.mjs';

export function* iterateWildcardPaths(data, template, options = {}) {
  const path = normalizePath(template);
  const maxMatches = Math.max(1, Number(options.maxMatches || options.maxPaths || 100_000));
  let matches = 0;
  function* visit(cursor, index, concrete) {
    if (index >= path.length) {
      matches++;
      if (matches > maxMatches) throw new UniversalValidationConfigurationError(`Wildcard expansion exceeds ${maxMatches} paths.`, { code: 'VALIDATION_WILDCARD_LIMIT', status: 413, details: { template: path, maximum: maxMatches } });
      yield concrete;
      return;
    }
    const segment = path[index];
    if (segment !== '*') { yield* visit(cursor == null ? undefined : cursor[segment], index + 1, [...concrete, segment]); return; }
    if (Array.isArray(cursor)) {
      for (let item = 0; item < cursor.length; item++) yield* visit(cursor[item], index + 1, [...concrete, item]);
      return;
    }
    if (cursor && typeof cursor === 'object') for (const key of Object.keys(cursor)) yield* visit(cursor[key], index + 1, [...concrete, key]);
  }
  yield* visit(data, 0, []);
}

export function expandWildcardPaths(data, template, options = {}) { return [...iterateWildcardPaths(data, template, options)]; }

function receivedType(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (value instanceof Date) return 'date';
  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return 'buffer';
  return typeof value;
}

function matchesType(value, type) {
  if (type == null || type === 'any') return true;
  if (typeof type === 'function') return value instanceof type;
  switch (String(type).toLowerCase()) {
    case 'string': return typeof value === 'string';
    case 'number': return typeof value === 'number' && Number.isFinite(value);
    case 'integer': return Number.isSafeInteger(value);
    case 'boolean': return typeof value === 'boolean';
    case 'bigint': return typeof value === 'bigint';
    case 'array': return Array.isArray(value);
    case 'object': return value != null && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date) && !(value instanceof ArrayBuffer) && !ArrayBuffer.isView(value);
    case 'date': return value instanceof Date && Number.isFinite(value.getTime());
    case 'buffer': return value instanceof ArrayBuffer || ArrayBuffer.isView(value);
    case 'function': return typeof value === 'function';
    case 'symbol': return typeof value === 'symbol';
    case 'null': return value === null;
    default: return false;
  }
}

function coerce(value, type, policy) {
  if (value == null || !policy) return { ok: false, value };
  try {
    switch (String(type).toLowerCase()) {
      case 'string': return { ok: true, value: String(value) };
      case 'number': { const number = typeof value === 'number' ? value : Number(String(value).trim()); return { ok: Number.isFinite(number), value: number }; }
      case 'integer': { const number = typeof value === 'number' ? value : Number(String(value).trim()); return { ok: Number.isSafeInteger(number), value: number }; }
      case 'boolean': { if (typeof value === 'boolean') return { ok: true, value }; const text = String(value).trim().toLowerCase(); if (['1', 'true', 'yes', 'on'].includes(text)) return { ok: true, value: true }; if (['0', 'false', 'no', 'off'].includes(text)) return { ok: true, value: false }; return { ok: false, value }; }
      case 'date': { const date = value instanceof Date ? value : new Date(value); return { ok: Number.isFinite(date.getTime()), value: date }; }
      case 'bigint': return { ok: true, value: BigInt(value) };
      case 'array': return policy === 'single' || policy?.single ? { ok: true, value: Array.isArray(value) ? value : [value] } : { ok: false, value };
      default: return { ok: false, value };
    }
  } catch { return { ok: false, value }; }
}

function normalizeOutcome(value) {
  if (value === true || value === undefined) return { ok: true };
  if (value === false || value === null) return { ok: false };
  if (typeof value === 'string') return { ok: false, message: value };
  if (typeof value === 'object') {
    if ('ok' in value) return { ...value, ok: value.ok === true };
    if ('valid' in value) return { ...value, ok: value.valid === true };
  }
  return { ok: Boolean(value) };
}

function formatMessage(template, replacements = {}) {
  return String(template || '').replace(/{([^}]+)}/g, (match, key) => {
    const value = replacements[key];
    if (value === undefined || value === null) return match;
    if (Array.isArray(value)) return value.join(', ');
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
  });
}

export class UniversalValidationEngine {
  constructor(options = {}) {
    this.options = {
      profile: options.profile || 'universal',
      target: options.target || VALIDATION_TARGET.UNIVERSAL,
      unknownKeys: options.unknownKeys || 'strip',
      cloneInput: options.cloneInput !== false,
      coerce: options.coerce === true,
      bail: options.bail ?? 'field',
      maxErrors: Math.max(1, Number(options.maxErrors || options.limits?.maxErrors || 250)),
      maxRuleExecutions: Math.max(1, Number(options.maxRuleExecutions || options.limits?.maxRuleExecutions || 1_000_000)),
      maxWildcardMatches: Math.max(1, Number(options.maxWildcardMatches || options.limits?.maxWildcardMatches || 100_000)),
      deadlineMs: Math.max(0, Number(options.deadlineMs || options.limits?.deadlineMs || 10_000)),
      ...options,
    };
    this.inputGuard = options.inputGuard || new UniversalInputGuard(options);
    this.scheduler = options.scheduler || new UniversalValidationScheduler({ ...options.limits, ...(options.schedulerOptions || {}) });
    this.metrics = options.metrics || null;
    this.events = options.events || null;
  }

  validate(compiled, input, context = {}, options = {}) {
    const execution = this.start(compiled, input, context, { ...options, async: false });
    try {
      this.prepareAll(execution);
      this.validateSyncOperations(execution, false);
      this.validateNestedSync(execution);
      this.schemaRefinementsSync(execution);
      this.applyTransformsSync(execution);
      return this.finish(execution);
    } catch (error) { this.recordEngineError(execution, error); throw error; }
  }

  async validateAsync(compiled, input, context = {}, options = {}) {
    const execution = this.start(compiled, input, context, { ...options, async: true });
    try {
      this.prepareAll(execution);
      this.validateSyncOperations(execution, true);
      await this.validateNestedAsync(execution);
      await this.validateAsyncOperations(execution);
      await this.schemaRefinementsAsync(execution);
      await this.applyTransformsAsync(execution);
      return this.finish(execution);
    } catch (error) { this.recordEngineError(execution, error); throw error; }
  }

  start(compiled, input, context, options) {
    if (!compiled?.fields) throw new UniversalValidationConfigurationError('A compiled universal schema is required.');
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new UniversalValidationConfigurationError('Validation input must be an object.', { details: { receivedType: receivedType(input) } });
    const startedAt = nowMs();
    const signal = options.signal || context.signal;
    const deadline = deadlineAt({ deadlineAt: options.deadlineAt || context.deadlineAt, deadlineMs: options.deadlineMs ?? context.deadlineMs }, this.options.deadlineMs);
    this.ensureActive(signal, deadline);
    const inputStats = this.inputGuard.scan(input);
    const data = this.options.cloneInput || options.cloneInput !== false ? cloneSafe(input, { maxDepth: this.options.limits?.maxDepth || 64, blocked: 'strip', getters: 'skip', cycles: this.options.security?.cyclePolicy === 'allow' ? 'allow' : 'error' }) : input;
    const unknownKeys = options.unknownKeys || compiled.options.unknownKeys || this.options.unknownKeys;
    const output = unknownKeys === 'preserve' || unknownKeys === 'passthrough' ? cloneSafe(data, { cycles: 'allow', blocked: 'strip', getters: 'skip' }) : Object.create(null);
    const operationId = options.operationId || createOperationId();
    const execution = {
      compiled, input, inputStats, data, output, context: { ...context, adapters: { ...(this.options.adapters || {}), ...(context.adapters || {}) }, target: options.target || compiled.target || this.options.target, mode: options.mode || 'local', signal, deadlineAt: deadline }, options, operationId, revision: options.revision ?? context.revision ?? null,
      bag: new UniversalErrorBag(), warnings: [], pending: [], records: [], recordMap: new Map(), operations: 0, globalBail: false, startedAt, phaseTimings: {}, unknownKeys,
    };
    for (const unicode of inputStats.unicodeIssues || []) execution.warnings.push(new UniversalValidationIssue({ path: unicode.path, rule: 'unicode', code: 'UNICODE_POLICY_OBSERVED', message: `Unicode input is ${unicode.kind}.`, severity: 'warning', origin: 'input-guard', meta: unicode }));
    this.emit('validator:universal:started', { operationId, schemaId: compiled.id, target: execution.context.target, mode: execution.context.mode });
    return execution;
  }

  prepareAll(execution) {
    const started = nowMs();
    this.applyUnknownPolicy(execution);
    const mask = execution.options.fieldMask?.length ? new Set(execution.compiled.affected(execution.options.fieldMask)) : null;
    for (const field of execution.compiled.fields) {
      if (mask && !mask.has(field.field)) continue;
      const paths = field.wildcard ? iterateWildcardPaths(execution.data, field.path, { maxMatches: this.options.maxWildcardMatches }) : [field.path];
      for (const path of paths) {
        this.ensureActive(execution.context.signal, execution.context.deadlineAt);
        const record = this.prepareField(field, path, execution);
        execution.records.push(record); execution.recordMap.set(pathToString(path), record);
        if (execution.globalBail) break;
      }
      if (execution.globalBail) break;
    }
    execution.phaseTimings.prepareMs = nowMs() - started;
  }

  prepareField(field, path, execution) {
    const present = hasPath(execution.data, path);
    let value = present ? getPath(execution.data, path) : undefined;
    let effectivePresent = present;
    const record = { field, path: [...path], key: pathToString(path), present, effectivePresent, value, initialValue: value, issues: [], pending: [], syncValid: true, skipped: false, transformed: false };
    if (!present && Object.prototype.hasOwnProperty.call(field.options, 'default')) {
      if (typeof field.options.default === 'function') {
        if ([VALIDATION_TARGET.NODE, VALIDATION_TARGET.SERVER].includes(execution.context.target)) value = field.options.default(execution.data, execution.context);
        else record.pending.push(this.pendingDescriptor(field, null, path, 'default', ['server-authoritative']));
      } else value = cloneSafe(field.options.default, { cycles: 'allow' });
      effectivePresent = true; record.effectivePresent = true; record.value = value;
    }
    const hasPresenceRule = field.operations.some((operation) => operation.phase === RULE_PHASE.PRESENCE);
    if (!effectivePresent && field.optional && !hasPresenceRule) { record.skipped = true; return record; }
    if (value === null && field.nullable) { setPath(execution.output, path, null); record.skipped = true; return record; }
    const policy = field.options.coerce ?? execution.options.coerce ?? execution.compiled.options.coerce ?? this.options.coerce;
    if (effectivePresent && !matchesType(value, field.type) && policy) {
      const result = coerce(value, field.type, policy);
      if (result.ok) { value = result.value; record.value = value; }
    }
    for (const operation of field.operations) {
      if (operation.kind !== 'normalizer' || operation.deferred) continue;
      this.countOperation(execution);
      try {
        const transformed = operation.definition.transform(value, operation.args, this.ruleContext(record, execution));
        if (transformed && typeof transformed.then === 'function') throw new UniversalValidationConfigurationError(`Async normalizer [${operation.name}] requires validateAsync().`, { code: 'ASYNC_VALIDATION_REQUIRED' });
        value = transformed; record.value = value;
      } catch (error) { this.addFailure(execution, record, operation, { ok: false, message: error.message, code: 'NORMALIZATION_FAILED', origin: 'normalizer' }); break; }
    }
    if (effectivePresent && value !== null && !matchesType(value, field.type)) this.addIssue(execution, record, { path, field: record.key, rule: 'type', code: 'INVALID_TYPE', message: `The ${record.key || field.field} field must be of type ${typeof field.type === 'function' ? field.type.name : field.type}.`, severity: 'error', status: 422, origin: 'universal', meta: { expected: typeof field.type === 'function' ? field.type.name : field.type, received: receivedType(value) } });
    if (effectivePresent) setPath(execution.data, path, value);
    if (effectivePresent && !record.issues.some((issue) => issue.severity === 'error')) setPath(execution.output, path, value);
    return record;
  }

  validateSyncOperations(execution, allowAsync) {
    const started = nowMs();
    for (const record of execution.records) {
      if (execution.globalBail || record.skipped) continue;
      for (const operation of record.field.operations) {
        if (operation.kind !== 'validator' || operation.kind === 'normalizer') continue;
        // Deferred operations are part of the portable result contract even when
        // their authoritative implementation is asynchronous. Record them before
        // skipping async work so browser/hybrid validation never reports a fully
        // authoritative pass while a database/network rule is still outstanding.
        if (operation.deferred) { record.pending.push(this.pendingDescriptor(record.field, operation, record.path)); continue; }
        if (operation.async) continue;
        if (!record.effectivePresent && operation.phase !== RULE_PHASE.PRESENCE) continue;
        if (record.value === null && record.field.nullable && operation.phase !== RULE_PHASE.PRESENCE) continue;
        if (this.fieldShouldBail(record, execution)) break;
        this.countOperation(execution);
        let raw;
        try { raw = operation.definition.validate(record.value, operation.args, this.ruleContext(record, execution)); }
        catch (error) { raw = { ok: false, message: error.message, code: error.code || operation.code, origin: 'rule-exception' }; }
        if (raw && typeof raw.then === 'function') {
          if (!allowAsync) throw new UniversalValidationConfigurationError(`Rule [${operation.name}] requires validateAsync().`, { code: 'ASYNC_VALIDATION_REQUIRED' });
          record.__unexpectedAsync ||= []; record.__unexpectedAsync.push({ operation, promise: raw }); continue;
        }
        const outcome = normalizeOutcome(raw);
        if (outcome.deferred) record.pending.push(this.pendingDescriptor(record.field, operation, record.path));
        else if (!outcome.ok) this.addFailure(execution, record, operation, outcome);
      }
      execution.pending.push(...record.pending);
    }
    execution.phaseTimings.syncRulesMs = nowMs() - started;
  }

  async validateAsyncOperations(execution) {
    const started = nowMs();
    const tasks = [];
    for (const record of execution.records) {
      const asyncOperations = record.field.operations.filter((operation) => operation.kind === 'validator' && operation.async && !operation.deferred);
      if ((!asyncOperations.length && !record.__unexpectedAsync?.length) || record.skipped || this.fieldShouldBail(record, execution)) continue;
      tasks.push({
        bytes: estimateBytes({ value: record.value, operations: asyncOperations.map((operation) => operation.args) }, { maxDepth: 16 }),
        meta: { field: record.key },
        run: async () => {
          const failures = []; const pending = [];
          for (const operation of asyncOperations) {
            if (!record.effectivePresent && operation.phase !== RULE_PHASE.PRESENCE) continue;
            if (record.value === null && record.field.nullable && operation.phase !== RULE_PHASE.PRESENCE) continue;
            this.ensureActive(execution.context.signal, execution.context.deadlineAt);
            this.countOperation(execution);
            let raw;
            try { raw = await operation.definition.validate(record.value, operation.args, this.ruleContext(record, execution)); }
            catch (error) { raw = { ok: false, message: error.message, code: error.code || operation.code, origin: 'rule-exception', retryable: error.retryable === true }; }
            const outcome = normalizeOutcome(raw);
            if (outcome.deferred) pending.push(this.pendingDescriptor(record.field, operation, record.path));
            else if (!outcome.ok) failures.push({ operation, outcome });
            if (failures.length && this.fieldBailPolicy(record.field, execution)) break;
          }
          for (const unexpected of record.__unexpectedAsync || []) {
            const outcome = normalizeOutcome(await unexpected.promise);
            if (!outcome.ok) failures.push({ operation: unexpected.operation, outcome });
          }
          return { failures, pending };
        },
      });
    }
    const results = await this.scheduler.run(tasks, { signal: execution.context.signal, deadlineAt: execution.context.deadlineAt, failFast: false });
    for (let index = 0; index < results.length; index++) {
      const result = results[index]; const task = tasks[index]; const record = execution.records.find((entry) => entry.key === task.meta.field);
      if (!record) continue;
      if (result?.error) throw result.error;
      for (const failure of result.failures || []) this.addFailure(execution, record, failure.operation, failure.outcome);
      for (const pending of result.pending || []) { record.pending.push(pending); execution.pending.push(pending); }
    }
    execution.phaseTimings.asyncRulesMs = nowMs() - started;
  }

  validateNestedSync(execution) {
    const started = nowMs();
    for (const record of execution.records) {
      const nested = record.field.nested;
      if (!nested || record.skipped || this.fieldShouldBail(record, execution)) continue;
      if (record.field.type === 'array' && Array.isArray(record.value)) {
        const output = [];
        for (let index = 0; index < record.value.length; index++) {
          const childInput = record.field.nestedScalar ? { $value: record.value[index] } : record.value[index];
          const child = this.validate(nested, childInput, { ...execution.context, operationId: execution.operationId }, { ...execution.options, operationId: execution.operationId });
          this.mergeNested(execution, record, child, [...record.path, index], record.field.nestedScalar);
          output.push(record.field.nestedScalar ? child.validatedData?.$value : child.validatedData);
        }
        if (!this.fieldShouldBail(record, execution)) { record.value = output; setPath(execution.output, record.path, output); }
      } else if (record.value && typeof record.value === 'object') {
        const child = this.validate(nested, record.value, { ...execution.context, operationId: execution.operationId }, { ...execution.options, operationId: execution.operationId });
        this.mergeNested(execution, record, child, record.path, false);
        if (!this.fieldShouldBail(record, execution)) { record.value = child.validatedData; setPath(execution.output, record.path, child.validatedData); }
      }
    }
    execution.phaseTimings.nestedMs = nowMs() - started;
  }

  async validateNestedAsync(execution) {
    const started = nowMs();
    for (const record of execution.records) {
      const nested = record.field.nested;
      if (!nested || record.skipped || this.fieldShouldBail(record, execution)) continue;
      if (record.field.type === 'array' && Array.isArray(record.value)) {
        const output = [];
        for (let index = 0; index < record.value.length; index++) {
          const childInput = record.field.nestedScalar ? { $value: record.value[index] } : record.value[index];
          const child = await this.validateAsync(nested, childInput, { ...execution.context, operationId: execution.operationId }, { ...execution.options, operationId: execution.operationId });
          this.mergeNested(execution, record, child, [...record.path, index], record.field.nestedScalar);
          output.push(record.field.nestedScalar ? child.validatedData?.$value : child.validatedData);
        }
        if (!this.fieldShouldBail(record, execution)) { record.value = output; setPath(execution.output, record.path, output); }
      } else if (record.value && typeof record.value === 'object') {
        const child = await this.validateAsync(nested, record.value, { ...execution.context, operationId: execution.operationId }, { ...execution.options, operationId: execution.operationId });
        this.mergeNested(execution, record, child, record.path, false);
        if (!this.fieldShouldBail(record, execution)) { record.value = child.validatedData; setPath(execution.output, record.path, child.validatedData); }
      }
    }
    execution.phaseTimings.nestedMs = nowMs() - started;
  }

  schemaRefinementsSync(execution) {
    for (const refinement of execution.compiled.options.refinements || []) {
      if (typeof refinement?.callback !== 'function') continue;
      this.countOperation(execution);
      const raw = refinement.callback(execution.output, execution.data, execution.context);
      if (raw && typeof raw.then === 'function') throw new UniversalValidationConfigurationError('Async schema refinement requires validateAsync().', { code: 'ASYNC_VALIDATION_REQUIRED' });
      const outcome = normalizeOutcome(raw); if (!outcome.ok) this.addSchemaFailure(execution, refinement, outcome);
    }
  }
  async schemaRefinementsAsync(execution) {
    for (const refinement of execution.compiled.options.refinements || []) {
      if (typeof refinement?.callback !== 'function') continue;
      this.countOperation(execution);
      const outcome = normalizeOutcome(await refinement.callback(execution.output, execution.data, execution.context)); if (!outcome.ok) this.addSchemaFailure(execution, refinement, outcome);
    }
  }

  applyTransformsSync(execution) {
    if (execution.bag.has()) return;
    for (const record of execution.records) this.applyFieldTransformsSync(execution, record);
    for (const transform of execution.compiled.options.transforms || []) {
      if (typeof transform !== 'function') continue; const next = transform(execution.output, execution.data, execution.context); if (next && typeof next.then === 'function') throw new UniversalValidationConfigurationError('Async schema transform requires validateAsync().', { code: 'ASYNC_VALIDATION_REQUIRED' }); if (next !== undefined) execution.output = next;
    }
  }
  async applyTransformsAsync(execution) {
    if (execution.bag.has()) return;
    for (const record of execution.records) await this.applyFieldTransformsAsync(execution, record);
    for (const transform of execution.compiled.options.transforms || []) { if (typeof transform !== 'function') continue; const next = await transform(execution.output, execution.data, execution.context); if (next !== undefined) execution.output = next; }
  }
  applyFieldTransformsSync(execution, record) {
    if (record.skipped || this.fieldShouldBail(record, execution)) return;
    let value = record.value;
    for (const operation of record.field.operations) if (operation.kind === 'transformer' && !operation.deferred) { const next = operation.definition.transform(value, operation.args, this.ruleContext(record, execution)); if (next && typeof next.then === 'function') throw new UniversalValidationConfigurationError('Async transform requires validateAsync().', { code: 'ASYNC_VALIDATION_REQUIRED' }); value = next; }
    record.value = value; if (record.effectivePresent) setPath(execution.output, record.path, value);
  }
  async applyFieldTransformsAsync(execution, record) {
    if (record.skipped || this.fieldShouldBail(record, execution)) return;
    let value = record.value;
    for (const operation of record.field.operations) if (operation.kind === 'transformer' && !operation.deferred) value = await operation.definition.transform(value, operation.args, this.ruleContext(record, execution));
    record.value = value; if (record.effectivePresent) setPath(execution.output, record.path, value);
  }

  finish(execution) {
    const issues = [...execution.bag.all(), ...execution.warnings];
    const authority = execution.context.target === VALIDATION_TARGET.SERVER || execution.context.target === VALIDATION_TARGET.NODE
      ? RESULT_AUTHORITY.AUTHORITATIVE
      : execution.pending.length ? RESULT_AUTHORITY.MIXED : RESULT_AUTHORITY.PROVISIONAL;
    const fieldStates = Object.fromEntries(execution.records.map((record) => [record.key, { path: [...record.path], present: record.effectivePresent, dirty: !Object.is(record.initialValue, record.value), valid: !record.issues.some((issue) => issue.severity === 'error') && record.pending.length === 0, invalid: record.issues.some((issue) => issue.severity === 'error'), pending: record.pending.length > 0, errors: record.issues.filter((issue) => issue.severity === 'error').map((issue) => issue.message), warnings: record.issues.filter((issue) => issue.severity === 'warning').map((issue) => issue.message) }]));
    const timings = { ...execution.phaseTimings, validationTimeMs: nowMs() - execution.startedAt };
    const result = new UniversalValidationResult({ schemaId: execution.compiled.id, schemaVersion: execution.compiled.version, schemaBuildId: execution.compiled.buildId, revision: execution.revision, operationId: execution.operationId, profile: this.options.profile, target: execution.context.target, mode: execution.context.mode, authority, pending: execution.pending, errorBag: new UniversalErrorBag(issues), input: execution.input, validatedData: execution.output, fieldStates, timings, inputStats: execution.inputStats, metadata: { operations: execution.operations, scheduler: this.scheduler.snapshot() } });
    this.metrics?.increment?.('universal_validations_total', { target: execution.context.target, valid: String(result.isValid) });
    this.metrics?.observe?.('universal_validation_duration_ms', timings.validationTimeMs, { target: execution.context.target });
    this.emit('validator:universal:finished', { operationId: execution.operationId, schemaId: execution.compiled.id, valid: result.isValid, pending: result.pending.length, durationMs: timings.validationTimeMs });
    return result;
  }

  applyUnknownPolicy(execution) {
    if (execution.unknownKeys === 'preserve' || execution.unknownKeys === 'passthrough') return;
    const known = new Set(execution.compiled.fields.filter((field) => field.path.length).map((field) => String(field.path[0])));
    for (const key of Object.keys(execution.data)) {
      if (known.has(key)) continue;
      if (execution.unknownKeys === 'error') this.addIssue(execution, null, { path: [key], field: key, rule: 'unknown', code: 'UNKNOWN_FIELD', message: `The ${key} field is not allowed.`, severity: 'error', status: 422, origin: 'universal' });
    }
  }

  addFailure(execution, record, operation, outcome) {
    const replacements = { attribute: record.key || record.field.field, field: record.key || record.field.field };
    operation.args.forEach((value, index) => { replacements[index] = value; });
    const template = outcome.message || record.field.messages[operation.name] || record.field.messages[operation.code] || operation.message;
    this.addIssue(execution, record, { path: outcome.path || record.path, field: pathToString(outcome.path || record.path), rule: operation.name, ruleVersion: operation.version, code: outcome.code || operation.code, message: formatMessage(template, replacements), severity: outcome.severity || operation.severity, status: outcome.status || operation.status, origin: outcome.origin || (operation.capabilities.includes(RULE_CAPABILITY.DATABASE) ? 'database' : operation.capabilities.includes(RULE_CAPABILITY.NETWORK) ? 'network' : 'universal'), retryable: outcome.retryable === true, meta: outcome.meta || null });
  }

  addSchemaFailure(execution, refinement, outcome) { this.addIssue(execution, null, { path: outcome.path || refinement.path || [], rule: 'schema', code: outcome.code || refinement.code || 'SCHEMA_REFINEMENT_FAILED', message: outcome.message || refinement.message || 'The input is invalid.', severity: outcome.severity || refinement.severity || 'error', status: outcome.status || refinement.status || 422, origin: 'schema' }); }

  addIssue(execution, record, input) {
    const issue = input instanceof UniversalValidationIssue ? input : new UniversalValidationIssue(input);
    execution.bag.add(issue); if (record) record.issues.push(issue);
    if (execution.bag.count('error') >= this.options.maxErrors) execution.globalBail = true;
    if (this.options.bail === 'global' && issue.severity === 'error') execution.globalBail = true;
    return issue;
  }

  pendingDescriptor(field, operation, path, name = null, capabilities = null) {
    return Object.freeze({ field: pathToString(path), path: [...path], rule: operation?.name || name || null, code: operation?.code || 'SERVER_VALIDATION_REQUIRED', authoritative: true, capabilities: [...(capabilities || operation?.capabilities || [RULE_CAPABILITY.SERVER_AUTHORITATIVE])] });
  }

  mergeNested(execution, record, result, prefix, scalar) {
    for (const issue of result.issues || []) {
      const childPath = scalar && issue.path.at(-1) === '$value' ? issue.path.slice(0, -1) : issue.path;
      const path = [...prefix, ...childPath];
      this.addIssue(execution, record, new UniversalValidationIssue({ ...issue.toJSON(), path, field: pathToString(path) }));
    }
    for (const pending of result.pending || []) { const path = [...prefix, ...(scalar && pending.path?.at(-1) === '$value' ? pending.path.slice(0, -1) : pending.path || [])]; const descriptor = Object.freeze({ ...pending, path, field: pathToString(path) }); record.pending.push(descriptor); execution.pending.push(descriptor); }
  }

  ruleContext(record, execution) { return { field: record.field.field, path: [...record.path], attribute: record.key, present: record.effectivePresent, data: execution.data, output: execution.output, context: execution.context, adapters: execution.context.adapters, signal: execution.context.signal, deadlineAt: execution.context.deadlineAt, target: execution.context.target, mode: execution.context.mode, operationId: execution.operationId, revision: execution.revision }; }
  fieldBailPolicy(field, execution) { return field.options?.bail === true || execution.options.bail === true || execution.options.bail === 'field' || this.options.bail === true || this.options.bail === 'field'; }
  fieldShouldBail(record, execution) { return record.issues.some((issue) => issue.severity === 'error') && this.fieldBailPolicy(record.field, execution); }
  countOperation(execution) { execution.operations++; if (execution.operations > this.options.maxRuleExecutions) throw new UniversalValidationConfigurationError(`Validation exceeded maxRuleExecutions (${this.options.maxRuleExecutions}).`, { code: 'VALIDATION_LIMIT_EXCEEDED', status: 413 }); }
  ensureActive(signal, deadline) { try { assertNotAborted(signal); assertDeadline(deadline); } catch (error) { if (error.code === 'VALIDATION_ABORTED' || error.name === 'AbortError') throw new UniversalValidationAbortError(error.message, { cause: error }); if (error.code === 'VALIDATION_DEADLINE_EXCEEDED') throw new UniversalValidationDeadlineError(error.message, { cause: error }); throw error; } }
  recordEngineError(execution, error) { this.metrics?.increment?.('universal_validation_errors_total', { code: error.code || error.name || 'error' }); this.emit('validator:universal:error', { operationId: execution.operationId, schemaId: execution.compiled.id, error: { name: error.name, code: error.code || null, message: error.message } }); }
  emit(name, payload) { try { if (typeof this.events?.dispatch === 'function') void this.events.dispatch(name, payload); else if (typeof this.events?.emit === 'function') this.events.emit(name, payload); else if (typeof globalThis.dispatchEvent === 'function' && typeof CustomEvent === 'function') globalThis.dispatchEvent(new CustomEvent(name, { detail: payload })); } catch {} }
}

export default UniversalValidationEngine;
