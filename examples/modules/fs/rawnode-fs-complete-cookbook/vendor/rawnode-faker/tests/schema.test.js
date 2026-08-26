'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createFaker, defineSchema, field, fromJsonSchema, FakerSchema, FakerSchemaError } from '../src/index.js';

test('schema compiles dependencies, generates coherent fields, and validates', () => {
  const faker = createFaker({ seed: 'schema' });
  try {
    const schema = defineSchema('Account', {
      firstName: field.string(({ faker }) => faker.name.firstName()),
      lastName: field.string(({ faker }) => faker.name.lastName()),
      fullName: field.computed(['firstName', 'lastName'], ({ record }) => `${record.firstName} ${record.lastName}`),
      email: field.email(({ faker, record }) => faker.internet.email(record)).unique('account:email'),
      age: field.integer({ min: 18, max: 65 }),
      tags: field.array(field.string(({ faker }) => faker.lorem.word()), { min: 2, max: 4 }),
      note: field.string(() => 'optional').optional(1),
    }).refine((record) => record.fullName.includes(record.firstName), 'Name mismatch');

    const value = schema.generate(faker);
    assert.equal(value.fullName, `${value.firstName} ${value.lastName}`);
    assert.equal('note' in value, false);
    assert.ok(value.age >= 18 && value.age <= 65);
    assert.equal(schema.validate(value).ok, true);
    assert.deepEqual(schema.compile().order.slice(0, 2), ['firstName', 'lastName']);
  } finally { faker.close(); }
});

test('schema supports async generators and reports sync misuse', async () => {
  const faker = createFaker({ seed: 'async-schema' });
  try {
    const schema = defineSchema('Async', {
      value: field.custom(async () => 'done', { kind: 'string' }),
    });
    assert.throws(() => schema.generate(faker), FakerSchemaError);
    assert.deepEqual(await schema.generateAsync(faker), { value: 'done' });
  } finally { faker.close(); }
});

test('schema detects dependency cycles and validation errors', () => {
  const faker = createFaker({ seed: 'cycle' });
  try {
    const cycle = defineSchema('Cycle', {
      a: field.computed(['b'], () => 1),
      b: field.computed(['a'], () => 2),
    });
    assert.throws(() => cycle.compile(), /Circular schema dependency/);

    const strict = defineSchema('Strict', { name: field.string().min(3) });
    const result = strict.validate({ name: 'x', extra: true }, { throw: false });
    assert.equal(result.ok, false);
    assert.ok(result.issues.some((issue) => issue.code === 'min'));
    assert.ok(result.issues.some((issue) => issue.code === 'unknown'));
  } finally { faker.close(); }
});

test('JSON Schema inference generates and validates contract-shaped records', () => {
  const faker = createFaker({ seed: 'json-schema' });
  try {
    const Contract = FakerSchema.fromJSONSchema('ApiUser', {
      type: 'object',
      additionalProperties: false,
      required: ['id', 'email', 'code', 'age', 'profile'],
      properties: {
        id: { type: 'string', format: 'uuid' },
        email: { type: 'string', format: 'email' },
        code: { type: 'string', pattern: '^[A-Z]{3}-\\d{6}$' },
        age: { type: 'integer', minimum: 18, maximum: 90 },
        profile: {
          type: 'object',
          required: ['name'],
          properties: {
            name: { type: 'string', minLength: 3, maxLength: 12 },
            active: { type: 'boolean' },
          },
        },
        tags: { type: 'array', minItems: 1, maxItems: 3, items: { type: 'string', minLength: 2, maxLength: 5 } },
      },
    }, { optionalProbability: 0 });

    const value = Contract.generate(faker);
    assert.match(value.code, /^[A-Z]{3}-\d{6}$/);
    assert.equal(value.age >= 18 && value.age <= 90, true);
    assert.equal(value.profile.name.length >= 3 && value.profile.name.length <= 12, true);
    assert.equal(Contract.validate(value).ok, true);
  } finally { faker.close(); }
});

test('JSON Schema x-faker extension resolves fluent domain paths', () => {
  const faker = createFaker({ seed: 'json-schema-extension' });
  try {
    const Contract = FakerSchema.fromJSONSchema('Ticket', {
      type: 'object',
      required: ['subject'],
      properties: {
        subject: { type: 'string', 'x-faker': 'lorem.sentence' },
      },
    });
    assert.match(Contract.generate(faker).subject, /\.$/);
  } finally { faker.close(); }
});


test('standalone JSON Schema converter preserves default additionalProperties semantics and strict format checks', () => {
  const faker = createFaker({ seed: 'json-schema-public' });
  try {
    const OpenContract = fromJsonSchema('OpenContract', {
      type: 'object',
      required: ['count', 'email'],
      properties: {
        count: { type: 'integer', minimum: 1, maximum: 3 },
        email: { type: 'string', format: 'email' },
      },
    });

    const value = OpenContract.generate(faker);
    assert.equal(OpenContract.validate({ ...value, extension: true }).ok, true);

    const invalid = OpenContract.validate({ count: 1.5, email: 'not-an-email' }, { throw: false });
    assert.ok(invalid.issues.some((issue) => issue.code === 'integer'));
    assert.ok(invalid.issues.some((issue) => issue.code === 'format'));
  } finally { faker.close(); }
});

test('global regular-expression fields validate repeatedly without lastIndex drift', () => {
  const schema = defineSchema('RegexState', {
    code: field.string(() => 'ABC-123').pattern(/^[A-Z]{3}-\d{3}$/g),
  });
  assert.equal(schema.validate({ code: 'ABC-123' }).ok, true);
  assert.equal(schema.validate({ code: 'ABC-123' }).ok, true);
});
