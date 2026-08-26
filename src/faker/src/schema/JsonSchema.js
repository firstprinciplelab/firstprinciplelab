'use strict';

import { FakerConfigurationError } from '../core/errors.js';
import { isPlainObject } from '../core/utils.js';
import { field } from './Field.js';

const DEFAULT_PATTERN_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

function expandClass(source) {
  if (source.startsWith('^')) {
    throw new FakerConfigurationError(`Negated regular-expression classes are not supported by schema inference: [${source}]`);
  }
  let out = '';
  for (let index = 0; index < source.length; index++) {
    const current = source[index];
    if (current === '\\' && index + 1 < source.length) {
      const next = source[++index];
      if (next === 'd') out += '0123456789';
      else if (next === 'w') out += `${DEFAULT_PATTERN_CHARS}_`;
      else if (next === 's') out += ' ';
      else out += next;
      continue;
    }
    if (source[index + 1] === '-' && index + 2 < source.length) {
      const end = source[index + 2].codePointAt(0);
      const start = current.codePointAt(0);
      if (end < start || end - start > 1_024) throw new FakerConfigurationError(`Invalid or oversized regex range ${current}-${source[index + 2]}.`);
      for (let code = start; code <= end; code++) out += String.fromCodePoint(code);
      index += 2;
      continue;
    }
    out += current;
  }
  if (!out) throw new FakerConfigurationError('Regular-expression character class cannot be empty.');
  return out;
}

function readQuantifier(source, index) {
  const token = source[index];
  if (token === '?') return { min: 0, max: 1, next: index + 1 };
  if (token === '+') return { min: 1, max: 8, next: index + 1 };
  if (token === '*') return { min: 0, max: 8, next: index + 1 };
  if (token !== '{') return { min: 1, max: 1, next: index };

  const end = source.indexOf('}', index + 1);
  if (end === -1) throw new FakerConfigurationError('Unclosed regex quantifier.');
  const body = source.slice(index + 1, end);
  const match = /^(\d+)(?:,(\d*))?$/.exec(body);
  if (!match) throw new FakerConfigurationError(`Unsupported regex quantifier {${body}}.`);
  const min = Number(match[1]);
  const max = match[2] === undefined ? min : match[2] === '' ? Math.min(min + 8, 1_000) : Number(match[2]);
  if (max < min || max > 1_000_000) throw new FakerConfigurationError(`Invalid regex quantifier {${body}}.`);
  return { min, max, next: end + 1 };
}

/** Generate strings for a deliberately safe, useful subset of regular expressions. */
export function generatePatternString(faker, pattern) {
  const regex = pattern instanceof RegExp ? pattern : new RegExp(String(pattern));
  let source = regex.source;
  if (source.startsWith('^')) source = source.slice(1);
  if (source.endsWith('$')) source = source.slice(0, -1);

  const pieces = [];
  for (let index = 0; index < source.length;) {
    let generator;
    const current = source[index];

    if (current === '[') {
      let end = index + 1;
      let escaped = false;
      for (; end < source.length; end++) {
        const char = source[end];
        if (!escaped && char === ']') break;
        escaped = !escaped && char === '\\';
        if (char !== '\\') escaped = false;
      }
      if (end >= source.length) throw new FakerConfigurationError('Unclosed regex character class.');
      const chars = expandClass(source.slice(index + 1, end));
      generator = () => faker.random.choice(Array.from(chars));
      index = end + 1;
    } else if (current === '\\') {
      const next = source[index + 1];
      if (!next) throw new FakerConfigurationError('Dangling regex escape.');
      if (next === 'd') generator = () => faker.random.choice('0123456789'.split(''));
      else if (next === 'w') generator = () => faker.random.choice(`${DEFAULT_PATTERN_CHARS}_`.split(''));
      else if (next === 's') generator = () => ' ';
      else generator = () => next;
      index += 2;
    } else if (current === '.') {
      generator = () => faker.random.choice(DEFAULT_PATTERN_CHARS.split(''));
      index++;
    } else if ('()|'.includes(current)) {
      throw new FakerConfigurationError(`Regex groups and alternation require a custom x-faker generator: ${regex}`);
    } else {
      generator = () => current;
      index++;
    }

    const quantifier = readQuantifier(source, index);
    index = quantifier.next;
    const count = quantifier.min === quantifier.max
      ? quantifier.min
      : faker.random.int(quantifier.min, quantifier.max + 1);
    for (let repeat = 0; repeat < count; repeat++) pieces.push(generator());
  }

  const value = pieces.join('');
  regex.lastIndex = 0;
  if (!regex.test(value)) {
    throw new FakerConfigurationError(`Pattern inference produced an invalid value for ${regex}; provide x-faker for this pattern.`);
  }
  return value;
}

function normalizeType(node) {
  const raw = node?.type;
  if (Array.isArray(raw)) {
    const nullable = raw.includes('null');
    return { type: raw.find((entry) => entry !== 'null') || 'null', nullable };
  }
  return { type: raw || (node?.properties ? 'object' : node?.items ? 'array' : undefined), nullable: false };
}

function pathGenerator(spec) {
  const normalized = typeof spec === 'string' ? { path: spec } : spec;
  if (!normalized?.path) throw new FakerConfigurationError('x-faker requires a method path.');
  return ({ faker, record, index, params }) => {
    const callable = faker.resolve(normalized.path);
    const args = Array.isArray(normalized.args)
      ? normalized.args.map((value) => typeof value === 'function' ? value({ faker, record, index, params }) : value)
      : [];
    return callable(...args);
  };
}

function descriptorFor(node, context, SchemaClass) {
  if (!isPlainObject(node)) return field.any(node);
  const { type, nullable } = normalizeType(node);
  let descriptor;

  if (node['x-faker']) {
    descriptor = field.custom(pathGenerator(node['x-faker']), { kind: type === 'integer' ? 'number' : (type || 'any') });
  } else if (Object.prototype.hasOwnProperty.call(node, 'const')) {
    descriptor = field.literal(node.const);
  } else if (Array.isArray(node.enum)) {
    descriptor = field.enum(node.enum);
  } else if (type === 'object') {
    const nested = fromJsonSchema(`${context.name}.${context.path}`, node, context.options, SchemaClass);
    descriptor = field.object(nested);
  } else if (type === 'array') {
    const item = descriptorFor(node.items || {}, { ...context, path: `${context.path}[]` }, SchemaClass);
    descriptor = field.array(item, {
      min: node.minItems ?? 0,
      max: node.maxItems ?? Math.max(node.minItems ?? 0, 3),
      ...(node.minItems === node.maxItems && node.minItems !== undefined ? { length: node.minItems } : {}),
    });
  } else if (type === 'string') {
    const format = String(node.format || '').toLowerCase();
    if (format === 'email') descriptor = field.email();
    else if (format === 'uuid') descriptor = field.uuid();
    else if (format === 'uri' || format === 'url' || format === 'uri-reference') descriptor = field.url();
    else if (format === 'date-time') descriptor = field.string(({ faker }) => faker.date.iso()).pattern(/^\d{4}-\d{2}-\d{2}T/);
    else if (format === 'date') descriptor = field.string(({ faker }) => faker.date.iso().slice(0, 10)).pattern(/^\d{4}-\d{2}-\d{2}$/);
    else if (format === 'ipv4') descriptor = field.string(({ faker }) => faker.internet.ipv4());
    else if (format === 'ipv6') descriptor = field.string(({ faker }) => faker.internet.ipv6());
    else if (node.pattern) {
      const regex = new RegExp(node.pattern, node['x-pattern-flags'] || '');
      descriptor = field.custom(({ faker }) => generatePatternString(faker, regex), { kind: 'string' }).pattern(regex);
    } else {
      descriptor = field.string({
        min: node.minLength ?? 0,
        max: node.maxLength ?? Math.max(node.minLength ?? 0, 24),
        characters: node['x-characters'],
      });
    }
  } else if (type === 'integer') {
    const min = node.minimum !== undefined
      ? node.minimum
      : node.exclusiveMinimum !== undefined ? Number(node.exclusiveMinimum) + 1 : 0;
    const max = node.maximum !== undefined
      ? node.maximum
      : node.exclusiveMaximum !== undefined ? Number(node.exclusiveMaximum) - 1 : 1_000;
    descriptor = field.integer({ min, max });
  } else if (type === 'number') {
    descriptor = field.float({ min: node.minimum ?? 0, max: node.maximum ?? 1_000, decimals: node['x-decimals'] ?? 6 });
  } else if (type === 'boolean') {
    descriptor = field.boolean({ probability: node['x-true-probability'] ?? 0.5 });
  } else if (type === 'null') {
    descriptor = field.literal(null);
  } else if (Array.isArray(node.examples) && node.examples.length) {
    descriptor = field.custom(({ faker }) => faker.random.choice(node.examples));
  } else {
    descriptor = field.any(node.default);
  }

  if (type === 'string') {
    if (node.minLength !== undefined) descriptor = descriptor.min(node.minLength);
    if (node.maxLength !== undefined) descriptor = descriptor.max(node.maxLength);
  }
  if (node.description) descriptor = descriptor.describe(node.description);
  if (node['x-unique']) descriptor = descriptor.unique(node['x-unique'] === true ? {} : node['x-unique']);
  if (Array.isArray(node['x-depends-on'])) descriptor = descriptor.dependsOn(...node['x-depends-on']);
  if (nullable) descriptor = descriptor.nullable(context.options.nullableProbability ?? 0.1);
  return descriptor;
}

export function fromJsonSchema(name, contract, options = {}, SchemaClass = null) {
  if (!SchemaClass) throw new FakerConfigurationError('fromJsonSchema requires a schema constructor. Use FakerSchema.fromJSONSchema(...) or pass FakerSchema explicitly.');
  if (!isPlainObject(contract)) throw new FakerConfigurationError('JSON Schema contract must be a plain object.');
  const type = normalizeType(contract).type;
  if (type !== 'object') throw new FakerConfigurationError('Top-level JSON Schema must describe an object.');

  const required = new Set(Array.isArray(contract.required) ? contract.required.map(String) : []);
  const fields = {};
  for (const [key, node] of Object.entries(contract.properties || {})) {
    let descriptor = descriptorFor(node, { name, path: key, options }, SchemaClass);
    if (Object.prototype.hasOwnProperty.call(node, 'default') && options.useDefaults === true) {
      descriptor = field.literal(node.default);
    }
    if (!required.has(key)) descriptor = descriptor.optional(options.optionalProbability ?? 0.25);
    fields[key] = descriptor;
  }

  const schema = new SchemaClass(name, fields, {
    strict: options.strict ?? contract.additionalProperties === false,
    version: String(contract.$id || contract.version || options.version || '1.0.0'),
    ...options.schemaOptions,
  });
  schema.jsonSchema = contract;
  return schema;
}

export default fromJsonSchema;
