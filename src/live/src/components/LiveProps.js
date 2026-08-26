'use strict';

import { createHash } from 'node:crypto';
import { cloneJson, isPlainObject, parseBytes } from '../security/payload.js';
import { stableStringify } from '../util/stableStringify.js';

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const TYPE_NAMES = new Set(['any', 'string', 'number', 'integer', 'boolean', 'array', 'object', 'date', 'json']);
const UNKNOWN_POLICIES = new Set(['preserve', 'strip', 'error']);

export class LivePropError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || 'LivePropError';
    this.code = options.code || 'LIVE_PROP_ERROR';
    this.status = Number(options.status || 422);
    this.retryable = options.retryable === true;
    this.prop = options.prop || null;
    this.details = options.details || null;
  }
}

/**
 * Immutable fluent prop descriptor. The server compiles descriptors once and
 * freezes the resulting schema; instances are safe to reuse across components.
 */
export class LivePropDefinition {
  constructor(type = 'any', options = {}) {
    this.type = normalizeType(type);
    this.options = Object.freeze({ ...options });
    Object.freeze(this);
  }

  _with(patch) { return new LivePropDefinition(this.type, { ...this.options, ...patch }); }
  required(value = true) { return this._with({ required: value === true }); }
  optional() { return this._with({ required: false }); }
  default(value) { return this._with({ default: value, hasDefault: true }); }
  coerce(value = true) { return this._with({ coerce: value }); }
  validate(callback) {
    if (typeof callback !== 'function') throw new TypeError('Live prop validator must be a function.');
    return this._with({ validate: callback });
  }
  alias(value) { return this._with({ alias: normalizeName(value, 'alias') }); }
  maxBytes(value) { return this._with({ maxBytes: positiveInteger(value, 'maxBytes') }); }
  maxDepth(value) { return this._with({ maxDepth: positiveInteger(value, 'maxDepth') }); }
  sensitive(value = true) { return this._with({ sensitive: value === true, expose: value === true ? false : this.options.expose }); }
  expose(value = true) { return this._with({ expose: value === true }); }
  immutable(value = true) { return this._with({ immutable: value === true }); }
  modelable(value = true) { return this._with({ modelable: value === true }); }
  nullable(value = true) { return this._with({ nullable: value === true }); }
  serialize(callback) {
    if (typeof callback !== 'function') throw new TypeError('Live prop serializer must be a function.');
    return this._with({ serialize: callback });
  }
}

export function prop(type = 'any', options = {}) {
  return new LivePropDefinition(type, options);
}

export class LivePropsResolver {
  constructor(options = {}) {
    this.unknown = UNKNOWN_POLICIES.has(options.unknown) ? options.unknown : 'preserve';
    this.coerce = options.coerce !== false;
    this.maxProps = boundedInteger(options.maxProps, 128, 1, 4_096);
    this.maxKeys = boundedInteger(options.maxKeys, this.maxProps * 8, this.maxProps, 65_536);
    this.maxBytes = parseBytes(options.maxBytes, 256 * 1024);
    this.maxDepth = boundedInteger(options.maxDepth, 16, 1, 128);
    this.freeze = options.freeze !== false;
    this.production = options.production === true;
    this._compiled = new WeakMap();
  }

  compile(ComponentClass) {
    if (typeof ComponentClass !== 'function') throw new TypeError('Live props require a component class.');
    const existing = this._compiled.get(ComponentClass);
    if (existing) return existing;

    const raw = ComponentClass.props;
    if (raw == null) {
      const legacy = Object.freeze({ declared: false, definitions: Object.freeze(Object.create(null)), aliases: Object.freeze(Object.create(null)), modelable: null });
      this._compiled.set(ComponentClass, legacy);
      return legacy;
    }
    if (!isPlainObject(raw)) {
      throw new LivePropError('Live component static props must be a plain object.', {
        code: 'LIVE_PROPS_SCHEMA_INVALID',
        status: 500,
      });
    }

    const rawEntries = Object.entries(raw);
    if (rawEntries.length > this.maxProps) {
      throw new LivePropError('Live component prop declarations exceed the configured limit.', {
        code: 'LIVE_PROPS_LIMIT',
        status: 413,
        details: { count: rawEntries.length, max: this.maxProps },
      });
    }

    const definitions = Object.create(null);
    const aliases = Object.create(null);
    let modelable = null;
    for (const [rawName, rawDefinition] of rawEntries) {
      const name = normalizeName(rawName, 'prop');
      if (BLOCKED_KEYS.has(name)) throw unsafeProp(name);
      const definition = compileDefinition(name, rawDefinition, this);
      definitions[name] = definition;
      if (definition.alias) {
        if (definitions[definition.alias] || aliases[definition.alias]) {
          throw new LivePropError(`Duplicate Live prop alias: ${definition.alias}`, {
            code: 'LIVE_PROP_ALIAS_DUPLICATE',
            status: 500,
            prop: name,
          });
        }
        aliases[definition.alias] = name;
      }
      if (definition.modelable) {
        if (modelable) {
          throw new LivePropError('A Live component may declare only one modelable prop by default.', {
            code: 'LIVE_PROP_MODELABLE_MULTIPLE',
            status: 500,
            details: { first: modelable, second: name },
          });
        }
        modelable = name;
      }
    }

    const compiled = Object.freeze({
      declared: true,
      definitions: Object.freeze(definitions),
      aliases: Object.freeze(aliases),
      modelable,
    });
    this._compiled.set(ComponentClass, compiled);
    return compiled;
  }

  async resolve(ComponentClass, input = {}, context = {}) {
    const schema = this.compile(ComponentClass);
    if (!isPlainObject(input)) {
      throw new LivePropError('Live component props must be a plain object.', {
        code: 'LIVE_PROPS_INPUT_INVALID',
      });
    }
    const inputCount = Object.keys(input).length;
    if (inputCount > this.maxProps) {
      throw new LivePropError('Live component props exceed the configured count limit.', {
        code: 'LIVE_PROPS_LIMIT',
        status: 413,
        details: { count: inputCount, max: this.maxProps },
      });
    }
    assertSafeObject(input, { maxDepth: this.maxDepth, maxKeys: this.maxKeys });
    assertBytes(input, this.maxBytes, 'Live component props');

    if (!schema.declared) {
      const props = cloneJson(input);
      return Object.freeze({
        schema,
        props: this.freeze ? deepFreeze(props) : props,
        publicProps: cloneJson(props),
        protectedProps: Object.freeze(Object.create(null)),
        revision: livePropsRevision(props),
        publicRevision: livePropsRevision(props),
        sensitive: Object.freeze([]),
      });
    }

    const normalizedInput = Object.create(null);
    for (const [rawKey, value] of Object.entries(input)) {
      const key = normalizeName(rawKey, 'prop');
      if (BLOCKED_KEYS.has(key)) throw unsafeProp(key);
      const canonical = schema.aliases[key] || key;
      if (!schema.definitions[canonical]) {
        const policy = normalizeUnknownPolicy(context.unknown ?? this.unknown, this.production);
        if (policy === 'error') {
          throw new LivePropError(`Unknown Live prop: ${key}`, {
            code: 'LIVE_PROP_UNKNOWN',
            prop: key,
          });
        }
        if (policy === 'preserve') normalizedInput[key] = cloneJson(value);
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(normalizedInput, canonical)) {
        throw new LivePropError(`Live prop was supplied more than once: ${canonical}`, {
          code: 'LIVE_PROP_DUPLICATE',
          prop: canonical,
        });
      }
      normalizedInput[canonical] = value;
    }

    const resolved = Object.create(null);
    const publicProps = Object.create(null);
    const protectedProps = Object.create(null);
    const sensitive = [];

    for (const [name, definition] of Object.entries(schema.definitions)) {
      let present = Object.prototype.hasOwnProperty.call(normalizedInput, name);
      let value = present ? normalizedInput[name] : undefined;

      if (!present && definition.hasDefault) {
        value = typeof definition.default === 'function'
          ? await definition.default({ component: ComponentClass, prop: name, context })
          : definition.default;
        present = true;
      }
      if (!present && definition.required) {
        throw new LivePropError(`Required Live prop is missing: ${name}`, {
          code: 'LIVE_PROP_REQUIRED',
          prop: name,
        });
      }
      if (!present) continue;

      value = await resolveValue(name, value, definition, {
        resolver: this,
        ComponentClass,
        context,
      });
      resolved[name] = value;

      const serialized = definition.serialize
        ? await definition.serialize(value, { component: ComponentClass, prop: name, context })
        : cloneJson(value);
      assertSafeObject(serialized, { maxDepth: definition.maxDepth, maxKeys: this.maxKeys });
      assertBytes(serialized, definition.maxBytes, `Live prop ${name}`);

      if (definition.sensitive || definition.expose === false) {
        protectedProps[name] = serialized;
        sensitive.push(name);
      } else {
        publicProps[name] = serialized;
      }
    }

    // Compatibility-preserved unknown props are public because no policy was
    // declared for them. Production profiles should use unknown='error'.
    for (const [name, value] of Object.entries(normalizedInput)) {
      if (schema.definitions[name]) continue;
      resolved[name] = cloneJson(value);
      publicProps[name] = cloneJson(value);
    }

    assertBytes(resolved, this.maxBytes, 'Resolved Live component props');
    const finalProps = this.freeze ? deepFreeze(resolved) : resolved;
    return Object.freeze({
      schema,
      props: finalProps,
      publicProps: deepFreeze(publicProps),
      protectedProps: deepFreeze(protectedProps),
      revision: livePropsRevision(resolved),
      publicRevision: livePropsRevision(publicProps),
      sensitive: Object.freeze(sensitive.sort()),
    });
  }

  async reconcile(ComponentClass, previous = {}, incoming = {}, context = {}) {
    const before = await this.resolve(ComponentClass, previous, context);
    const after = await this.resolve(ComponentClass, incoming, context);
    const changes = [];
    const schema = after.schema;
    const names = new Set([...Object.keys(before.props), ...Object.keys(after.props)]);

    for (const name of names) {
      const previousValue = before.props[name];
      const nextValue = after.props[name];
      if (stableStringify(previousValue) === stableStringify(nextValue)) continue;
      const definition = schema.definitions[name];
      if (definition?.immutable && Object.prototype.hasOwnProperty.call(before.props, name)) {
        throw new LivePropError(`Immutable Live prop cannot change: ${name}`, {
          code: 'LIVE_PROP_IMMUTABLE',
          status: 409,
          prop: name,
        });
      }
      changes.push(Object.freeze({
        name,
        previous: cloneJson(previousValue),
        value: cloneJson(nextValue),
        removed: !Object.prototype.hasOwnProperty.call(after.props, name),
      }));
    }

    return Object.freeze({
      before,
      after,
      changed: changes.length > 0,
      changes: Object.freeze(changes),
    });
  }

  public(ComponentClass, props = {}) {
    const schema = this.compile(ComponentClass);
    if (!schema.declared) return cloneJson(props);
    const out = Object.create(null);
    for (const [name, value] of Object.entries(props || {})) {
      const definition = schema.definitions[name];
      if (!definition || (definition.expose !== false && !definition.sensitive)) out[name] = cloneJson(value);
    }
    return out;
  }

  snapshot() {
    return Object.freeze({
      unknown: this.unknown,
      coerce: this.coerce,
      maxProps: this.maxProps,
      maxKeys: this.maxKeys,
      maxBytes: this.maxBytes,
      maxDepth: this.maxDepth,
      freeze: this.freeze,
      production: this.production,
    });
  }
}

async function resolveValue(name, input, definition, { resolver, ComponentClass, context }) {
  if (input == null) {
    if (definition.nullable) return null;
    if (input === undefined && !definition.required) return undefined;
    throw new LivePropError(`Live prop ${name} may not be null.`, {
      code: 'LIVE_PROP_NULL',
      prop: name,
    });
  }

  let value = input;
  const coerce = definition.coerce ?? resolver.coerce;
  if (typeof coerce === 'function') value = await coerce(value, { component: ComponentClass, prop: name, context });
  else if (coerce === true) value = coerceValue(value, definition.type, name);

  if (!matchesType(value, definition.type)) {
    throw new LivePropError(`Live prop ${name} must be ${typeLabel(definition.type)}.`, {
      code: 'LIVE_PROP_TYPE',
      prop: name,
      details: { expected: typeLabel(definition.type), received: typeOf(value) },
    });
  }

  assertSafeObject(value, { maxDepth: definition.maxDepth, maxKeys: resolver.maxKeys });
  assertBytes(value, definition.maxBytes, `Live prop ${name}`);

  if (typeof definition.validate === 'function') {
    const result = await definition.validate(value, { component: ComponentClass, prop: name, context });
    if (result !== true && result !== undefined) {
      const message = typeof result === 'string' ? result : `Live prop ${name} failed validation.`;
      throw new LivePropError(message, {
        code: 'LIVE_PROP_VALIDATION_FAILED',
        prop: name,
      });
    }
  }

  return cloneJson(value);
}

function compileDefinition(name, raw, resolver) {
  let type = 'any';
  let options = {};
  if (raw instanceof LivePropDefinition) {
    type = raw.type;
    options = raw.options;
  } else if (typeof raw === 'string' || typeof raw === 'function' || Array.isArray(raw)) {
    type = normalizeType(raw);
  } else if (isPlainObject(raw)) {
    type = normalizeType(raw.type ?? 'any');
    options = { ...raw };
    delete options.type;
  } else {
    throw new LivePropError(`Invalid Live prop definition: ${name}`, {
      code: 'LIVE_PROP_DEFINITION_INVALID',
      status: 500,
      prop: name,
    });
  }

  const alias = options.alias == null ? null : normalizeName(options.alias, 'alias');
  if (alias && BLOCKED_KEYS.has(alias)) throw unsafeProp(alias);
  const sensitive = options.sensitive === true;
  const expose = sensitive ? false : options.expose !== false;
  return Object.freeze({
    name,
    type,
    required: options.required === true,
    nullable: options.nullable === true,
    hasDefault: options.hasDefault === true || Object.prototype.hasOwnProperty.call(options, 'default'),
    default: options.default,
    coerce: options.coerce,
    validate: options.validate,
    alias,
    sensitive,
    expose,
    immutable: options.immutable === true,
    modelable: options.modelable === true,
    serialize: options.serialize,
    maxBytes: parseBytes(options.maxBytes, Math.min(resolver.maxBytes, 64 * 1024)),
    maxDepth: boundedInteger(options.maxDepth, resolver.maxDepth, 1, resolver.maxDepth),
  });
}

function normalizeType(value) {
  if (Array.isArray(value)) {
    const output = [];
    const seen = new Set();
    for (const raw of value) {
      const normalized = normalizeType(raw);
      const entries = Array.isArray(normalized) ? normalized : [normalized];
      for (const entry of entries) {
        const identity = typeof entry === 'function' ? entry : `type:${entry}`;
        if (seen.has(identity)) continue;
        seen.add(identity);
        output.push(entry);
      }
    }
    if (!output.length) throw new TypeError('Live prop union must contain at least one type.');
    return Object.freeze(output);
  }
  if (value === String) return 'string';
  if (value === Number) return 'number';
  if (value === Boolean) return 'boolean';
  if (value === Array) return 'array';
  if (value === Object) return 'object';
  if (value === Date) return 'date';
  if (typeof value === 'function') return value;
  const type = String(value || 'any').trim().toLowerCase();
  if (!TYPE_NAMES.has(type)) throw new TypeError(`Unsupported Live prop type: ${type}`);
  return type;
}


function matchesType(value, type) {
  if (Array.isArray(type)) return type.some((entry) => matchesType(value, entry));
  if (typeof type === 'function') return value instanceof type;
  switch (type) {
    case 'any': return true;
    case 'string': return typeof value === 'string';
    case 'number': return typeof value === 'number' && Number.isFinite(value);
    case 'integer': return Number.isSafeInteger(value);
    case 'boolean': return typeof value === 'boolean';
    case 'array': return Array.isArray(value);
    case 'object': return isPlainObject(value);
    case 'date': return value instanceof Date || (typeof value === 'string' && Number.isFinite(Date.parse(value)));
    case 'json': return isJsonValue(value);
    default: return false;
  }
}

function coerceValue(value, type, name) {
  if (Array.isArray(type)) {
    if (type.some((candidate) => matchesType(value, candidate))) return value;
    for (const candidate of type) {
      try {
        const next = coerceValue(value, candidate, name);
        if (matchesType(next, candidate)) return next;
      } catch {}
    }
    return value;
  }
  if (typeof type === 'function') return value;
  if (type === 'string') return typeof value === 'string' ? value : String(value);
  if (type === 'number' || type === 'integer') {
    if (typeof value === 'number') return type === 'integer' ? Math.trunc(value) : value;
    if (typeof value === 'string' && value.trim() !== '') {
      const number = Number(value);
      if (Number.isFinite(number)) return type === 'integer' ? Math.trunc(number) : number;
    }
    return value;
  }
  if (type === 'boolean') {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value !== 0;
    const normalized = String(value).trim().toLowerCase();
    if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
    if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
    return value;
  }
  if (type === 'date' && value instanceof Date) return value.toISOString();
  if (type === 'json' && typeof value === 'string') {
    try { return JSON.parse(value); } catch { return value; }
  }
  return value;
}

function typeLabel(type) {
  if (Array.isArray(type)) return type.map(typeLabel).join('|');
  if (typeof type === 'function') return type.name || 'instance';
  return String(type);
}

function typeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (value instanceof Date) return 'date';
  return typeof value;
}

function assertSafeObject(value, options = {}, depth = 0, seen = new Set(), tracker = { count: 0 }) {
  const maxDepth = boundedInteger(options.maxDepth, 16, 1, 128);
  const maxKeys = boundedInteger(options.maxKeys, 1_024, 1, 1_000_000);
  if (depth > maxDepth) throw new LivePropError('Live prop nesting exceeds the configured limit.', { code: 'LIVE_PROP_DEPTH_LIMIT', status: 413 });
  if (value == null || typeof value !== 'object') return;
  if (seen.has(value)) throw new LivePropError('Live props may not contain cycles.', { code: 'LIVE_PROP_CYCLE', status: 422 });
  seen.add(value);
  const entries = Array.isArray(value) ? value.entries() : Object.entries(value);
  for (const [rawKey, child] of entries) {
    if (++tracker.count > maxKeys) throw new LivePropError('Live props exceed the configured key limit.', { code: 'LIVE_PROP_KEY_LIMIT', status: 413 });
    const key = String(rawKey);
    if (BLOCKED_KEYS.has(key)) throw unsafeProp(key);
    assertSafeObject(child, { maxDepth, maxKeys }, depth + 1, seen, tracker);
  }
  seen.delete(value);
}

function assertBytes(value, maxBytes, label) {
  let bytes;
  try { bytes = Buffer.byteLength(stableStringify(value), 'utf8'); }
  catch (cause) {
    throw new LivePropError(`${label} is not serializable.`, { code: 'LIVE_PROP_NOT_SERIALIZABLE', cause });
  }
  if (bytes > maxBytes) {
    throw new LivePropError(`${label} exceeds the configured byte limit.`, {
      code: 'LIVE_PROP_BYTES_LIMIT',
      status: 413,
      details: { bytes, maxBytes },
    });
  }
}

export function livePropsRevision(value) {
  return createHash('sha256').update(stableStringify(value ?? null)).digest('base64url').slice(0, 32);
}

function normalizeName(value, label) {
  const name = String(value || '').trim();
  if (!name || !/^[A-Za-z_$][A-Za-z0-9_$.-]*$/.test(name)) throw new TypeError(`Invalid Live ${label} name: ${name || '(empty)'}`);
  return name;
}

function normalizeUnknownPolicy(value, production) {
  const normalized = String(value || '').trim().toLowerCase();
  if (UNKNOWN_POLICIES.has(normalized)) return normalized;
  return production ? 'error' : 'preserve';
}

function unsafeProp(name) {
  return new LivePropError(`Unsafe Live prop path: ${name}`, {
    code: 'LIVE_PROP_PATH_UNSAFE',
    prop: name,
  });
}

function deepFreeze(value, seen = new Set()) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value) || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

function isJsonValue(value, seen = new Set()) {
  if (value == null || ['string', 'number', 'boolean'].includes(typeof value)) return true;
  if (typeof value !== 'object' || seen.has(value)) return false;
  seen.add(value);
  const valid = Array.isArray(value)
    ? value.every((entry) => isJsonValue(entry, seen))
    : isPlainObject(value) && Object.entries(value).every(([key, entry]) => !BLOCKED_KEYS.has(key) && isJsonValue(entry, seen));
  seen.delete(value);
  return valid;
}

function positiveInteger(value, label) {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number <= 0) throw new TypeError(`Live prop ${label} must be a positive integer.`);
  return number;
}

function boundedInteger(value, fallback, min, max) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= min && number <= max ? number : fallback;
}

export default LivePropsResolver;
