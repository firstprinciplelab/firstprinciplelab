'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

async function runtime() { return import('../../src/universal/index.mjs'); }

test('universal runtime normalizes portable data and preserves deterministic output', async (t) => {
  const { UniversalValidatorManager, Rule, Schema } = await runtime();
  const manager = new UniversalValidatorManager({ profile: 'strict', target: 'universal' });
  t.after(() => manager.close());
  const schema = Schema.object({
    email: Rule.string().required().email().trim().lower(),
    age: Rule.integer().required().min(13).coerce(),
  }).id('users.create').version('1.0.0').strict();
  const result = await manager.validateAsync(schema, {
    email: ' PERSON@EXAMPLE.COM ', age: '17',
  });
  assert.equal(result.passes(), true);
  assert.deepEqual({ ...result.validated() }, { email: 'person@example.com', age: 17 });
  assert.equal(result.schemaId, 'users.create');
  assert.equal(result.issues.length, 0);
});

test('server-authoritative rules are deferred in browser plans without leaking arguments', async (t) => {
  const { UniversalValidatorManager, Rule, Schema } = await runtime();
  const manager = new UniversalValidatorManager({ profile: 'browser', target: 'browser' });
  t.after(() => manager.close());
  const schema = Schema.object({ email: Rule.string().required().email().unique('users', 'email') }).id('users.email');
  const manifest = manager.manifest(schema, { target: 'browser' });
  const operation = manifest.fields[0].operations.find((entry) => entry.name === 'unique');
  assert.equal(operation.deferred, true);
  assert.deepEqual(operation.args, []);
  const result = await manager.validateAsync(schema, { email: 'a@example.com' }, {}, { target: 'browser', mode: 'hybrid' });
  assert.equal(result.pending.length, 1);
  assert.equal(result.authority, 'mixed');
});

test('incremental validation includes reverse dependencies', async (t) => {
  const { UniversalValidatorManager, Rule, Schema } = await runtime();
  const manager = new UniversalValidatorManager({ profile: 'strict' });
  t.after(() => manager.close());
  const schema = Schema.object({ password: Rule.string().required(), confirmation: Rule.string().same('password') });
  const compiled = manager.compile(schema);
  assert.deepEqual(compiled.affected(['password']), ['password', 'confirmation']);
});

test('wildcard iteration is lazy and bounded', async () => {
  const { iterateWildcardPaths } = await runtime();
  const data = { users: Array.from({ length: 10 }, (_, index) => ({ id: index })) };
  const iterator = iterateWildcardPaths(data, 'users.*.id', { maxPaths: 3 });
  assert.deepEqual(iterator.next().value, ['users', 0, 'id']);
  assert.deepEqual(iterator.next().value, ['users', 1, 'id']);
  assert.deepEqual(iterator.next().value, ['users', 2, 'id']);
  assert.throws(() => iterator.next(), /wildcard/i);
});

test('scheduler rejects item and byte overflow before execution', async () => {
  const { UniversalValidationScheduler } = await runtime();
  const scheduler = new UniversalValidationScheduler({ maxQueued: 2, maxQueuedBytes: 8, maxTaskBytes: 8 });
  await assert.rejects(() => scheduler.run([
    { bytes: 5, run: async () => 1 },
    { bytes: 5, run: async () => 2 },
  ]), /queue exceeds/i);
  await assert.rejects(() => scheduler.run([
    { bytes: 9, run: async () => 1 },
  ]), /task exceeds/i);
  assert.equal(scheduler.snapshot().stats.rejected, 2);
});

test('input guard enforces blocked keys, accessors, cycles, and Unicode policy', async () => {
  const { UniversalInputGuard } = await runtime();
  const guard = new UniversalInputGuard({ unicode: 'error', normalization: 'NFC' });
  const blocked = JSON.parse('{"__proto__":{"polluted":true}}');
  assert.throws(() => guard.scan(blocked), /blocked input key/i);
  const accessor = {};
  Object.defineProperty(accessor, 'value', { enumerable: true, get() { return 1; } });
  assert.throws(() => guard.scan(accessor), /accessor input property/i);
  const cycle = {}; cycle.self = cycle;
  assert.throws(() => guard.scan(cycle), /circular input/i);
  assert.throws(() => guard.scan({ text: 'e\u0301' }), /unicode policy/i);
});

test('fluent aggregate and composition rules remain portable and deterministic', async (t) => {
  const { UniversalValidatorManager, Rule, Schema } = await runtime();
  const manager = new UniversalValidatorManager({ profile: 'strict', target: 'universal' });
  t.after(() => manager.close());
  const schema = Schema.object({
    mode: Rule.literal('invite').required(),
    role: Rule.enum('admin', 'member').required(),
    first: Rule.string().optional(),
    last: Rule.string().optional(),
    email: Rule.string().email().requiredWithAll('first', 'last'),
    tags: Rule.array().distinct(),
    metadata: Rule.string().json(),
    secret: Rule.string().prohibitedIf('role', 'member'),
  }).id('fluent.portable').strict();

  const valid = await manager.validateAsync(schema, {
    mode: 'invite', role: 'member', first: 'Ada', last: '',
    tags: ['math', 'code'], metadata: '{"safe":true}',
  });
  assert.equal(valid.passes(), true);

  const invalid = await manager.validateAsync(schema, {
    mode: 'other', role: 'member', first: 'Ada', last: 'Lovelace',
    tags: ['math', 'math'], metadata: '{bad}', secret: 'not-allowed',
  });
  assert.equal(invalid.fails(), true);
  const codes = invalid.issues.map((issue) => issue.code).sort();
  assert.ok(codes.includes('LITERAL'));
  assert.ok(codes.includes('REQUIRED_WITH_ALL'));
  assert.ok(codes.includes('DISTINCT'));
  assert.ok(codes.includes('INVALID_JSON'));
  assert.ok(codes.includes('PROHIBITED_IF'));
});

test('universal manager normalizes provider-style scheduler and cache configuration', async (t) => {
  const { UniversalValidatorManager } = await runtime();
  const manager = new UniversalValidatorManager({
    profile: 'universal',
    cacheMaxEntries: 17,
    cacheMaxBytes: 4096,
    maxWildcardPaths: 23,
    scheduler: {
      concurrency: 3,
      maxQueued: 11,
      maxQueuedBytes: 2048,
      maxTaskBytes: 1024,
      deadlineMs: 3210,
      cooperativeBudgetMs: 2,
      cooperativeMaxPerSlice: 7,
    },
  });
  t.after(() => manager.close());
  assert.equal(typeof manager.scheduler.run, 'function');
  assert.equal(manager.configuration.limits.maxAsyncConcurrency, 3);
  assert.equal(manager.configuration.limits.maxQueuedAsyncRules, 11);
  assert.equal(manager.configuration.limits.maxQueuedAsyncBytes, 2048);
  assert.equal(manager.configuration.limits.maxWildcardMatches, 23);
  assert.equal(manager.cacheStats().maxEntries, 17);
  assert.equal(manager.cacheStats().maxBytes, 4096);
  const result = await manager.validateAsync({ name: 'required|string' }, { name: 'RawNode' });
  assert.equal(result.passes(), true);
});
