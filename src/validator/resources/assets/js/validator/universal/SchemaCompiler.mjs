'use strict';

import { RULE_CAPABILITY, UNIVERSAL_SCHEMA_VERSION, VALIDATION_TARGET, supportsTarget } from './contracts.mjs';
import { UniversalValidationConfigurationError } from './errors.mjs';
import { UniversalRuleParser, serializeArgument } from './RuleParser.mjs';
import { cloneSafe, deepFreeze, isPlainObject, normalizePath, stableId, stableStringify } from './support.mjs';

function isSerializable(value, seen = new WeakSet()) {
  if (value == null || ['string', 'number', 'boolean', 'bigint', 'undefined'].includes(typeof value)) return true;
  if (typeof value === 'function' || typeof value === 'symbol') return false;
  if (value instanceof RegExp || value instanceof Date || value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return true;
  if (seen.has(value)) return false;
  seen.add(value);
  if (Array.isArray(value)) return value.every((item) => isSerializable(item, seen));
  return Object.values(value).every((item) => isSerializable(item, seen));
}

function safeMetadata(value) {
  if (!isPlainObject(value)) return {};
  const output = {};
  for (const [key, item] of Object.entries(value)) {
    if (/(?:secret|password|token|credential|collection|table|query|callback|source|private)/i.test(key)) continue;
    if (typeof item === 'function') continue;
    output[key] = cloneSafe(item, { blocked: 'strip', getters: 'skip', cycles: 'allow' });
  }
  return output;
}

function safeOptions(value) {
  if (!isPlainObject(value)) return {};
  const output = {};
  for (const [key, item] of Object.entries(value)) {
    if (['refinements', 'transforms', 'when'].includes(key) || typeof item === 'function') continue;
    output[key] = cloneSafe(item, { blocked: 'strip', getters: 'skip', cycles: 'allow' });
  }
  return output;
}

function dependenciesFor(definition, args = []) {
  const output = [];
  for (const dependency of definition?.dependencies || []) {
    if (dependency === '$arg0' && typeof args[0] === 'string') output.push(args[0]);
    else if (dependency === '$args') output.push(...args.filter((arg) => typeof arg === 'string'));
    else if (typeof dependency === 'string' && !dependency.startsWith('$')) output.push(dependency);
  }
  return [...new Set(output)];
}

export class UniversalCompiledField {
  constructor(values = {}) {
    this.field = values.field;
    this.path = Object.freeze(normalizePath(values.path || values.field));
    this.wildcard = this.path.includes('*');
    this.type = values.type || 'any';
    this.optional = values.optional === true;
    this.nullable = values.nullable === true;
    this.operations = Object.freeze(values.operations || []);
    this.options = deepFreeze(values.options || {});
    this.messages = deepFreeze(values.messages || {});
    this.meta = deepFreeze(values.meta || {});
    this.dependencies = Object.freeze([...(values.dependencies || [])]);
    this.capabilities = Object.freeze([...(values.capabilities || [])]);
    this.targets = Object.freeze([...(values.targets || [])]);
    this.async = values.async === true;
    this.workerSafe = values.workerSafe === true;
    this.portable = values.portable === true;
    this.nested = values.nested || null;
    this.nestedScalar = values.nestedScalar === true;
    this.source = values.source;
    Object.freeze(this);
  }
  describe() {
    return { field: this.field, path: [...this.path], wildcard: this.wildcard, type: typeof this.type === 'function' ? this.type.name || 'constructor' : this.type, optional: this.optional, nullable: this.nullable, async: this.async, workerSafe: this.workerSafe, portable: this.portable, dependencies: [...this.dependencies], capabilities: [...this.capabilities], targets: [...this.targets], operations: this.operations.map((operation) => ({ index: operation.index, name: operation.name, phase: operation.phase, kind: operation.kind, async: operation.async, workerSafe: operation.workerSafe, deferred: operation.deferred, targets: [...operation.targets], capabilities: [...operation.capabilities], args: operation.args.map(serializeArgument) })), options: safeOptions(this.options), meta: safeMetadata(this.meta), nested: this.nested?.describe?.() || null, nestedScalar: this.nestedScalar };
  }
}

export class UniversalCompiledSchema {
  constructor(values = {}) {
    this.kind = 'rawnode.validator.compiled';
    this.schemaVersion = UNIVERSAL_SCHEMA_VERSION;
    this.id = values.id;
    this.version = String(values.version || '1');
    this.description = values.description || null;
    this.target = values.target || VALIDATION_TARGET.UNIVERSAL;
    this.fields = Object.freeze(values.fields || []);
    this.options = deepFreeze(values.options || {});
    this.registryGeneration = values.registryGeneration || 0;
    this.async = values.async === true;
    this.workerSafe = values.workerSafe === true;
    this.portable = values.portable === true;
    this.diagnostics = deepFreeze(values.diagnostics || []);
    this.sourceHash = values.sourceHash;
    this.buildId = values.buildId || stableId({ id: this.id, version: this.version, sourceHash: this.sourceHash, target: this.target }, 'validator-build');
    this.dependencies = deepFreeze(values.dependencies || {});
    this.reverseDependencies = deepFreeze(values.reverseDependencies || {});
    this.fieldMap = new Map(this.fields.map((field) => [field.field, field]));
    Object.freeze(this);
  }
  isAsync() { return this.async; }
  get(field) { return this.fieldMap.get(String(field)) || null; }
  affected(paths = []) {
    const pending = [...new Set(paths.map(String))]; const output = new Set(pending);
    while (pending.length) {
      const path = pending.shift();
      for (const dependent of this.reverseDependencies[path] || []) if (!output.has(dependent)) { output.add(dependent); pending.push(dependent); }
    }
    return [...output];
  }
  describe() { return { kind: this.kind, schemaVersion: this.schemaVersion, id: this.id, version: this.version, description: this.description, target: this.target, buildId: this.buildId, async: this.async, workerSafe: this.workerSafe, portable: this.portable, registryGeneration: this.registryGeneration, sourceHash: this.sourceHash, options: safeOptions(this.options), diagnostics: cloneSafe(this.diagnostics, { cycles: 'allow' }), dependencies: cloneSafe(this.dependencies, { cycles: 'allow' }), reverseDependencies: cloneSafe(this.reverseDependencies, { cycles: 'allow' }), fields: this.fields.map((field) => field.describe()) }; }
  toJSON() { return this.describe(); }
  toManifest(options = {}) {
    const target = options.target || VALIDATION_TARGET.BROWSER;
    const fields = this.fields.map((field) => ({
      field: field.field,
      path: [...field.path],
      wildcard: field.wildcard,
      type: typeof field.type === 'string' ? field.type : 'custom',
      optional: field.optional,
      nullable: field.nullable,
      options: safeOptions(field.options),
      messages: cloneSafe(field.messages, { cycles: 'allow' }),
      meta: safeMetadata(field.meta),
      dependencies: [...field.dependencies],
      operations: field.operations.map((operation) => {
        const supported = supportsTarget(operation, target);
        const disclose = supported && !operation.capabilities.includes(RULE_CAPABILITY.DATABASE) && !operation.capabilities.includes(RULE_CAPABILITY.NETWORK) && operation.privacy !== 'sensitive';
        return { name: operation.name, code: operation.code, phase: operation.phase, kind: operation.kind, async: operation.async, workerSafe: operation.workerSafe, targets: [...operation.targets], capabilities: [...operation.capabilities], deferred: !supported || operation.deferred === true, authoritative: operation.capabilities.includes(RULE_CAPABILITY.SERVER_AUTHORITATIVE), args: disclose ? operation.args.map(serializeArgument) : [], version: operation.version };
      }),
      nested: field.nested ? field.nested.toManifest({ ...options, target }) : null,
      nestedScalar: field.nestedScalar,
    }));
    const stable = { kind: 'rawnode.validator.manifest', schemaVersion: UNIVERSAL_SCHEMA_VERSION, protocolVersion: 1, id: this.id, version: this.version, description: this.description, target, sourceBuildId: this.buildId, options: safeOptions(this.options), dependencies: cloneSafe(this.dependencies, { cycles: 'allow' }), fields };
    return deepFreeze({ ...stable, buildId: stableId(stable, 'validator-manifest'), bytes: new TextEncoder().encode(stableStringify(stable)).byteLength });
  }
  toJSONSchema() {
    const properties = {}; const required = [];
    for (const field of this.fields) {
      if (field.path.length !== 1 || field.wildcard) continue;
      const schema = {};
      if (typeof field.type === 'string' && field.type !== 'any') schema.type = field.type === 'date' || field.type === 'buffer' ? 'string' : field.type;
      for (const operation of field.operations) {
        if (operation.name === 'minLength') schema.minLength = Number(operation.args[0]);
        else if (operation.name === 'maxLength') schema.maxLength = Number(operation.args[0]);
        else if (operation.name === 'min') schema.minimum = Number(operation.args[0]);
        else if (operation.name === 'max') schema.maximum = Number(operation.args[0]);
        else if (operation.name === 'regex' && operation.args[0] instanceof RegExp) schema.pattern = operation.args[0].source;
        else if (operation.name === 'in') schema.enum = operation.args.map(serializeArgument);
        else if (operation.name === 'isEmail') schema.format = 'email';
        else if (operation.name === 'isURL') schema.format = 'uri';
        else if (operation.name === 'isUUID') schema.format = 'uuid';
      }
      if (field.nested) field.type === 'array' ? schema.items = field.nested.toJSONSchema() : Object.assign(schema, field.nested.toJSONSchema());
      if (field.meta.description) schema.description = field.meta.description;
      properties[field.field] = schema;
      if (field.operations.some((operation) => operation.name === 'required')) required.push(field.field);
    }
    const output = { type: 'object', properties };
    if (required.length) output.required = required;
    if (['error', 'strip'].includes(this.options.unknownKeys)) output.additionalProperties = false;
    return output;
  }
  toOpenApiSchema() { return this.toJSONSchema(); }
}

export class UniversalSchemaCompiler {
  constructor(options = {}) {
    if (!options.registry) throw new TypeError('UniversalSchemaCompiler requires a UniversalRuleRegistry.');
    this.registry = options.registry;
    this.parser = options.parser || new UniversalRuleParser();
    this.options = { strict: options.strict !== false, target: options.target || VALIDATION_TARGET.UNIVERSAL, unknownKeys: options.unknownKeys || 'strip', profile: options.profile || 'universal' };
  }

  compile(rawSchema, overrides = {}) {
    if (rawSchema instanceof UniversalCompiledSchema) return rawSchema;
    const parsedSchema = this.parser.parseSchema(rawSchema);
    if (parsedSchema.manifest) return this.compileManifest(parsedSchema.manifest, overrides);
    const target = overrides.target || this.options.target;
    const options = { ...this.options, ...(parsedSchema.options || {}), ...(overrides.schema || {}), target };
    const diagnostics = [];
    const fields = [];
    for (const [field, rawRule] of Object.entries(parsedSchema.fields || {})) fields.push(this.compileField(field, rawRule, diagnostics, { ...overrides, target }));
    const dependencies = {}; const reverse = {};
    const known = new Set(fields.map((field) => field.field));
    for (const field of fields) {
      dependencies[field.field] = [...field.dependencies];
      for (const dependency of field.dependencies) {
        (reverse[dependency] ||= []).push(field.field);
        if (!known.has(dependency) && !dependency.includes('*')) diagnostics.push({ level: 'warning', code: 'VALIDATION_DEPENDENCY_UNKNOWN', field: field.field, dependency });
      }
      this.analyzeField(field, diagnostics);
    }
    const sourceHash = stableId({ schema: parsedSchema.fields, options: safeOptions(options), generation: this.registry.generation }, 'validator-source');
    const id = options.id || `schema:${sourceHash.split(':').at(-1)}`;
    const async = fields.some((field) => field.async) || (options.refinements || []).some((entry) => entry?.callback?.constructor?.name === 'AsyncFunction');
    const workerSafe = fields.every((field) => field.workerSafe) && !(options.refinements || []).length && !(options.transforms || []).length;
    const portable = fields.every((field) => field.portable);
    const buildId = stableId({ id, version: options.version || '1', sourceHash, target, registryGeneration: this.registry.generation }, 'validator-build');
    return new UniversalCompiledSchema({ id, version: options.version || '1', description: options.description || null, target, fields, options, registryGeneration: this.registry.generation, async, workerSafe, portable, diagnostics, sourceHash, buildId, dependencies, reverseDependencies: reverse });
  }

  compileManifest(manifest, overrides = {}) {
    if (!manifest || manifest.kind !== 'rawnode.validator.manifest') throw new UniversalValidationConfigurationError('Invalid RawNode Validator manifest.', { code: 'VALIDATOR_MANIFEST_INVALID' });
    if (Number(manifest.schemaVersion) !== UNIVERSAL_SCHEMA_VERSION) throw new UniversalValidationConfigurationError(`Unsupported validator manifest schema version [${manifest.schemaVersion}].`, { code: 'VALIDATOR_MANIFEST_VERSION' });
    const fields = Object.fromEntries((manifest.fields || []).map((field) => [field.field, { ...field, operations: field.operations || [] }]));
    return this.compile({ fields, options: { ...(manifest.options || {}), id: manifest.id, version: manifest.version, description: manifest.description } }, { ...overrides, target: overrides.target || manifest.target || VALIDATION_TARGET.BROWSER });
  }

  compileField(field, rawRule, diagnostics, overrides) {
    const parsed = this.parser.parse(rawRule);
    const operations = [];
    let optional = false; let nullable = false; let asynchronous = false; let workerSafe = typeof parsed.type !== 'function'; let portable = true;
    const dependencies = new Set(); const capabilities = new Set(); const targets = new Set();
    for (let index = 0; index < parsed.operations.length; index++) {
      const operation = parsed.operations[index];
      if (operation.name === 'optional') { optional = true; continue; }
      if (operation.name === 'nullable') { nullable = true; continue; }
      let definition = this.registry.get(operation.name);
      if (!definition && operation.descriptor?.deferred) {
        definition = placeholderDefinition(operation);
      }
      if (!definition) {
        const diagnostic = { level: this.options.strict ? 'error' : 'warning', code: 'UNKNOWN_RULE', field, rule: operation.name };
        diagnostics.push(diagnostic);
        if (diagnostic.level === 'error') throw new UniversalValidationConfigurationError(`Unknown validation rule [${operation.name}] on field [${field}].`, { details: diagnostic });
        continue;
      }
      const args = operation.args || [];
      const supported = supportsTarget(definition, overrides.target);
      const deferred = !supported || operation.descriptor?.deferred === true;
      asynchronous ||= definition.async === true;
      workerSafe &&= definition.workerSafe !== false && isSerializable(args) && !deferred;
      portable &&= definition.capabilities.includes(RULE_CAPABILITY.PORTABLE) && !deferred;
      for (const dependency of dependenciesFor(definition, args)) dependencies.add(dependency);
      for (const capability of definition.capabilities) capabilities.add(capability);
      for (const target of definition.targets) targets.add(target);
      operations.push(deepFreeze({ index, name: definition.name, definition, args, phase: definition.phase, kind: definition.kind, async: definition.async === true, workerSafe: definition.workerSafe !== false, deferred, code: operation.descriptor?.code || definition.code, severity: definition.severity, status: definition.status, message: definition.message, version: operation.descriptor?.version || definition.version, capabilities: definition.capabilities, targets: definition.targets, privacy: definition.privacy }));
    }
    operations.sort((left, right) => left.phase - right.phase || left.index - right.index);
    let nested = null; let nestedScalar = false;
    const nestedSource = parsed.options.schema || parsed.options.items;
    if (nestedSource) {
      const scalar = typeof nestedSource === 'string' || typeof nestedSource === 'function' || Array.isArray(nestedSource) || Array.isArray(nestedSource?._fluent);
      nestedScalar = parsed.type === 'array' && scalar;
      nested = this.compile(nestedScalar ? { $value: nestedSource } : nestedSource, overrides);
      asynchronous ||= nested.async; workerSafe &&= nested.workerSafe; portable &&= nested.portable;
    }
    return new UniversalCompiledField({ field, path: normalizePath(field), type: normalizeType(parsed.type), optional, nullable, operations, options: parsed.options, messages: parsed.messages, meta: parsed.meta, dependencies: [...dependencies], capabilities: [...capabilities], targets: [...targets], async: asynchronous, workerSafe, portable, nested, nestedScalar, source: rawRule });
  }

  analyzeField(field, diagnostics) {
    const bounds = Object.fromEntries(field.operations.filter((operation) => ['min', 'max', 'minLength', 'maxLength'].includes(operation.name)).map((operation) => [operation.name, Number(operation.args[0])]));
    if (Number.isFinite(bounds.min) && Number.isFinite(bounds.max) && bounds.min > bounds.max) diagnostics.push({ level: 'error', code: 'VALIDATION_CONTRADICTORY_BOUNDS', field: field.field, minimum: bounds.min, maximum: bounds.max });
    if (Number.isFinite(bounds.minLength) && Number.isFinite(bounds.maxLength) && bounds.minLength > bounds.maxLength) diagnostics.push({ level: 'error', code: 'VALIDATION_CONTRADICTORY_LENGTHS', field: field.field, minimum: bounds.minLength, maximum: bounds.maxLength });
    if (field.optional && field.operations.some((operation) => operation.name === 'required')) diagnostics.push({ level: 'warning', code: 'VALIDATION_OPTIONAL_REQUIRED', field: field.field });
  }
}

function normalizeType(type) {
  if (typeof type === 'string') return type.toLowerCase();
  if (typeof type === 'function') return type;
  return 'any';
}
function placeholderDefinition(operation) {
  const descriptor = operation.descriptor || {};
  return deepFreeze({ name: operation.name, aliases: [], phase: Number(descriptor.phase || 80), kind: descriptor.kind || 'validator', async: descriptor.async === true, workerSafe: false, deterministic: false, sideEffect: false, batchable: false, cacheable: false, cost: 'unknown', privacy: 'private', code: descriptor.code || 'SERVER_VALIDATION_REQUIRED', severity: 'error', status: 422, version: descriptor.version || '1.0.0', owner: 'server', message: 'Server validation is required.', capabilities: Object.freeze(descriptor.capabilities || [RULE_CAPABILITY.SERVER_AUTHORITATIVE]), targets: Object.freeze(descriptor.targets || [VALIDATION_TARGET.SERVER, VALIDATION_TARGET.NODE]), dependencies: Object.freeze([]), validate: () => ({ ok: true, deferred: true }) });
}

export default UniversalSchemaCompiler;
