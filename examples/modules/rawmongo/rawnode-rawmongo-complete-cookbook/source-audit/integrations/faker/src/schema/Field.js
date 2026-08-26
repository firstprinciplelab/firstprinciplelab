'use strict';

import { FakerSchemaError } from '../core/errors.js';
import { asArray, clampInt, isPlainObject } from '../core/utils.js';

export const SKIP_FIELD = Symbol('rawnode.faker.schema.skip');

function copyOptions(options) {
  return {
    ...options,
    transforms: [...(options.transforms || [])],
    refinements: [...(options.refinements || [])],
    dependencies: [...(options.dependencies || [])],
  };
}

function assertProbability(value, label) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 1) throw new RangeError(`${label} probability must be between 0 and 1.`);
  return n;
}

function isPromiseLike(value) {
  return value && (typeof value === 'object' || typeof value === 'function') && typeof value.then === 'function';
}

function normalizeRange(options = {}) {
  return {
    min: options.min,
    max: options.max,
    integer: options.integer !== false,
    decimals: options.decimals,
  };
}

/** Immutable fluent field descriptor. */
export class FakerField {
  constructor(kind = 'any', options = {}) {
    this.kind = kind;
    this.options = copyOptions(options);
    Object.freeze(this.options.transforms);
    Object.freeze(this.options.refinements);
    Object.freeze(this.options.dependencies);
    Object.freeze(this.options);
    Object.freeze(this);
  }

  _copy(patch = {}) {
    return new FakerField(this.kind, {
      ...copyOptions(this.options),
      ...patch,
      transforms: patch.transforms || this.options.transforms,
      refinements: patch.refinements || this.options.refinements,
      dependencies: patch.dependencies || this.options.dependencies,
    });
  }

  optional(probability = 0.5) {
    return this._copy({ optional: true, optionalProbability: assertProbability(probability, 'Optional') });
  }

  required() { return this._copy({ optional: false, optionalProbability: 0 }); }

  nullable(probability = 0.1) {
    return this._copy({ nullable: true, nullableProbability: assertProbability(probability, 'Nullable') });
  }

  nonNullable() { return this._copy({ nullable: false, nullableProbability: 0 }); }

  default(value) { return this._copy({ hasDefault: true, defaultValue: value }); }

  transform(transformer) {
    if (typeof transformer !== 'function') throw new TypeError('Field transform must be a function.');
    return this._copy({ transforms: [...this.options.transforms, transformer] });
  }

  refine(validator, message = 'Field refinement failed.') {
    if (typeof validator !== 'function') throw new TypeError('Field refinement must be a function.');
    return this._copy({ refinements: [...this.options.refinements, { validator, message }] });
  }

  unique(options = {}) {
    return this._copy({ unique: typeof options === 'string' ? { scope: options } : { ...options } });
  }

  dependsOn(...paths) {
    const dependencies = asArray(paths.flat()).map(String).filter(Boolean);
    return this._copy({ dependencies: Array.from(new Set([...this.options.dependencies, ...dependencies])) });
  }

  min(value) { return this._copy({ min: value }); }
  max(value) { return this._copy({ max: value }); }
  length(value) { return this._copy({ length: clampInt(value, 0, 0, 10_000_000) }); }
  pattern(value) {
    if (!(value instanceof RegExp)) throw new TypeError('Field pattern must be a RegExp.');
    return this._copy({ pattern: value });
  }
  describe(description) { return this._copy({ description: String(description) }); }
  metadata(metadata) { return this._copy({ metadata: { ...(this.options.metadata || {}), ...(metadata || {}) } }); }

  _rawSync(context) {
    const { faker } = context;
    const generator = this.options.generator;
    if (typeof generator === 'function') {
      const value = generator(context);
      if (isPromiseLike(value)) {
        throw new FakerSchemaError(`Async generator encountered in synchronous schema generation at "${context.path}".`, {
          path: context.path,
        });
      }
      return value;
    }

    switch (this.kind) {
      case 'string': {
        if (this.options.format === 'email') return faker.internet.email(context.record);
        if (this.options.format === 'uuid') return faker.uuid();
        if (this.options.format === 'url') return faker.internet.url();
        const minLength = Math.max(0, Number(this.options.min ?? this.options.minLength ?? 5));
        const maxLength = Math.max(minLength, Number(this.options.max ?? this.options.maxLength ?? 17));
        const length = this.options.length ?? faker.random.int(minLength, maxLength + 1);
        return faker.random.string(length, this.options.characters);
      }
      case 'number': {
        const range = normalizeRange(this.options);
        const min = range.min ?? 0;
        const max = range.max ?? 1_000;
        return range.integer
          ? faker.random.int(min, Number(max) + 1)
          : faker.random.float(min, max, range.decimals);
      }
      case 'boolean': return faker.random.boolean(this.options.probability ?? 0.5);
      case 'date': return faker.date.between(this.options.min ?? new Date(2000, 0, 1), this.options.max ?? faker.now());
      case 'enum': return faker.random.choice(this.options.values);
      case 'literal': return this.options.value;
      case 'computed': return this.options.compute(context);
      case 'object': return this.options.schema.generate(faker, { ...context, parent: context.record });
      case 'array': {
        const min = this.options.min ?? 1;
        const max = this.options.max ?? Math.max(min, 3);
        const count = this.options.length ?? faker.random.int(min, max + 1);
        const out = new Array(count);
        for (let i = 0; i < count; i++) {
          out[i] = this.options.item._resolveSync({ ...context, path: `${context.path}[${i}]`, index: i });
          if (out[i] === SKIP_FIELD) out[i] = undefined;
        }
        return out;
      }
      case 'any': return this.options.value;
      default: throw new FakerSchemaError(`Unknown field kind "${this.kind}".`, { path: context.path });
    }
  }

  async _rawAsync(context) {
    const { faker } = context;
    if (typeof this.options.generator === 'function') return await this.options.generator(context);
    if (this.kind === 'computed') return await this.options.compute(context);
    if (this.kind === 'object') return await this.options.schema.generateAsync(faker, { ...context, parent: context.record });
    if (this.kind === 'array') {
      const min = this.options.min ?? 1;
      const max = this.options.max ?? Math.max(min, 3);
      const count = this.options.length ?? faker.random.int(min, max + 1);
      const out = new Array(count);
      for (let i = 0; i < count; i++) {
        out[i] = await this.options.item._resolveAsync({ ...context, path: `${context.path}[${i}]`, index: i });
        if (out[i] === SKIP_FIELD) out[i] = undefined;
      }
      return out;
    }
    return this._rawSync(context);
  }

  _resolveSync(context) {
    const { faker } = context;
    if (this.options.optional && faker.random.boolean(this.options.optionalProbability ?? 0.5)) return SKIP_FIELD;
    if (this.options.nullable && faker.random.boolean(this.options.nullableProbability ?? 0.1)) return null;

    const produce = () => {
      let value = this._rawSync(context);
      if (value === undefined && this.options.hasDefault) {
        value = typeof this.options.defaultValue === 'function'
          ? this.options.defaultValue(context)
          : this.options.defaultValue;
      }
      for (const transform of this.options.transforms) {
        value = transform(value, context);
        if (isPromiseLike(value)) {
          throw new FakerSchemaError(`Async transform encountered in synchronous schema generation at "${context.path}".`, {
            path: context.path,
          });
        }
      }
      return value;
    };

    return this.options.unique
      ? faker.unique(produce, {
          ...this.options.unique,
          scope: this.options.unique.scope || `schema:${context.schema.name}:${context.path}`,
        })
      : produce();
  }

  async _resolveAsync(context) {
    const { faker } = context;
    if (this.options.optional && faker.random.boolean(this.options.optionalProbability ?? 0.5)) return SKIP_FIELD;
    if (this.options.nullable && faker.random.boolean(this.options.nullableProbability ?? 0.1)) return null;

    const produce = async () => {
      let value = await this._rawAsync(context);
      if (value === undefined && this.options.hasDefault) {
        value = typeof this.options.defaultValue === 'function'
          ? await this.options.defaultValue(context)
          : this.options.defaultValue;
      }
      for (const transform of this.options.transforms) value = await transform(value, context);
      return value;
    };

    return this.options.unique
      ? faker.uniqueAsync(produce, {
          ...this.options.unique,
          scope: this.options.unique.scope || `schema:${context.schema.name}:${context.path}`,
        })
      : produce();
  }

  validate(value, context = {}) {
    const issues = [];
    const path = context.path || '';
    const issue = (code, message) => issues.push({ path, code, message, value });

    if (value === undefined) {
      if (!this.options.optional && !this.options.hasDefault) issue('required', 'Required field is missing.');
      return issues;
    }
    if (value === null) {
      if (!this.options.nullable) issue('non_nullable', 'Field cannot be null.');
      return issues;
    }

    const typeChecks = {
      string: () => typeof value === 'string',
      number: () => typeof value === 'number' && Number.isFinite(value),
      boolean: () => typeof value === 'boolean',
      date: () => value instanceof Date && !Number.isNaN(value.getTime()),
      enum: () => this.options.values.includes(value),
      literal: () => Object.is(value, this.options.value),
      object: () => isPlainObject(value),
      array: () => Array.isArray(value),
      computed: () => true,
      any: () => true,
    };

    if (typeChecks[this.kind] && !typeChecks[this.kind]()) {
      issue('type', `Expected ${this.kind}.`);
      return issues;
    }

    if (this.options.length !== undefined && value?.length !== this.options.length) {
      issue('length', `Expected length ${this.options.length}.`);
    }
    if (this.options.min !== undefined) {
      const comparable = typeof value === 'number' ? value : value instanceof Date ? value.getTime() : value?.length;
      const min = this.options.min instanceof Date ? this.options.min.getTime() : this.options.min;
      if (comparable < min) issue('min', `Expected a value greater than or equal to ${this.options.min}.`);
    }
    if (this.options.max !== undefined) {
      const comparable = typeof value === 'number' ? value : value instanceof Date ? value.getTime() : value?.length;
      const max = this.options.max instanceof Date ? this.options.max.getTime() : this.options.max;
      if (comparable > max) issue('max', `Expected a value less than or equal to ${this.options.max}.`);
    }
    if (this.kind === 'number' && this.options.integer === true && !Number.isInteger(value)) {
      issue('integer', 'Expected an integer.');
    }

    if (this.kind === 'string' && this.options.format) {
      const format = String(this.options.format).toLowerCase();
      if (format === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
        issue('format', 'Expected a valid email address.');
      } else if (format === 'uuid' && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
        issue('format', 'Expected a valid UUID.');
      } else if (format === 'url') {
        try {
          const parsed = new URL(value);
          if (!parsed.protocol || !parsed.hostname) issue('format', 'Expected a valid URL.');
        } catch {
          issue('format', 'Expected a valid URL.');
        }
      }
    }

    if (this.options.pattern && typeof value === 'string') {
      this.options.pattern.lastIndex = 0;
      const matches = this.options.pattern.test(value);
      this.options.pattern.lastIndex = 0;
      if (!matches) issue('pattern', `Value does not match ${this.options.pattern}.`);
    }
    if (this.kind === 'object') issues.push(...this.options.schema.validate(value, { path, throw: false }).issues);
    if (this.kind === 'array') {
      value.forEach((item, index) => issues.push(...this.options.item.validate(item, { ...context, path: `${path}[${index}]` })));
    }

    for (const refinement of this.options.refinements) {
      let ok = false;
      try { ok = refinement.validator(value, context) === true; } catch {}
      if (!ok) issue('refinement', typeof refinement.message === 'function' ? refinement.message(value, context) : refinement.message);
    }

    return issues;
  }

  describeDefinition() {
    const options = this.options;
    return {
      kind: this.kind,
      optional: options.optional === true,
      nullable: options.nullable === true,
      dependencies: options.dependencies,
      min: options.min,
      max: options.max,
      length: options.length,
      format: options.format,
      pattern: options.pattern?.toString?.(),
      integer: options.integer === true,
      description: options.description,
      metadata: options.metadata,
    };
  }
}

export const field = Object.freeze({
  any: (value = undefined) => new FakerField('any', { value }),
  string: (options = {}) => new FakerField('string', typeof options === 'function' ? { generator: options } : options),
  number: (options = {}) => new FakerField('number', typeof options === 'function' ? { generator: options } : options),
  integer: (options = {}) => new FakerField('number', { ...options, integer: true }),
  float: (options = {}) => new FakerField('number', { ...options, integer: false }),
  boolean: (options = {}) => new FakerField('boolean', options),
  date: (options = {}) => new FakerField('date', options),
  email: (generator = undefined) => new FakerField('string', { format: 'email', generator }),
  uuid: (generator = undefined) => new FakerField('string', { format: 'uuid', generator }),
  url: (generator = undefined) => new FakerField('string', { format: 'url', generator }),
  enum: (values) => new FakerField('enum', { values: asArray(values) }),
  literal: (value) => new FakerField('literal', { value }),
  custom: (generator, options = {}) => new FakerField(options.kind || 'any', { ...options, generator }),
  computed: (dependencies, compute) => {
    if (typeof dependencies === 'function') return new FakerField('computed', { compute: dependencies, dependencies: [] });
    return new FakerField('computed', { compute, dependencies: asArray(dependencies).map(String) });
  },
  object: (schema) => new FakerField('object', { schema }),
  array: (item, options = {}) => new FakerField('array', {
    item: item instanceof FakerField ? item : new FakerField('any', { value: item }),
    ...options,
  }),
});

export default FakerField;
