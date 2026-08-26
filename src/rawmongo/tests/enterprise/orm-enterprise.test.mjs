import test from 'node:test';
import assert from 'node:assert/strict';
import { runMongoContext } from '../../context.js';
import { ModelIdentityPlanner } from '../../orm/identity-planner.js';
import { QueryAst, defineSpecification } from '../../orm/query-ast.js';
import { WritePlan } from '../../orm/write-plan.js';
import { FieldProtector } from '../../orm/field-protection.js';
import { RelationBatchRegistry } from '../../orm/relation-batch.js';
import { QueryCacheCoordinator } from '../../orm/cache.js';

class TenantModel {
  static primaryKey = '_id';
  static tenantKey = 'tenant_id';
  static versionKey = 'version';
  static softDeletes = true;
  static deletedAt = 'deleted_at';
  static identityFields = ['aggregate_type'];
  static tenancy = { required: true };
  static collectionName = 'users';
  static _resolveDbName() { return 'app'; }
}

function model(document, original = document) {
  return { constructor: TenantModel, _doc: structuredClone(document), _original: structuredClone(original) };
}

test('model identity planner composes primary, tenant, version, discriminator, and deletion state', async () => {
  await runMongoContext({ tenantId: 'tenant-a' }, async () => {
    const instance = model({ _id: 'u1', tenant_id: 'tenant-a', version: 4, aggregate_type: 'user', deleted_at: null });
    const plan = new ModelIdentityPlanner(instance).build({ operation: 'save', deletedState: 'active' });
    assert.deepEqual({ ...plan.filter }, { _id: 'u1', aggregate_type: 'user', tenant_id: 'tenant-a', version: 4, deleted_at: null });
    assert.throws(() => new ModelIdentityPlanner(model({ _id: 'u1', tenant_id: 'tenant-b', version: 4 })).build(), /Tenant identity changed/);
    assert.throws(() => new ModelIdentityPlanner(instance).assertResult({ matchedCount: 0 }, plan), /identity, tenant, version, or deletion state changed/);
  });
});

test('query AST structurally protects security predicates and produces deterministic fingerprints', () => {
  const ast = new QueryAst({
    collection: 'users',
    security: [{ name: 'tenant', predicate: { tenant_id: 't1' }, protected: true }, { name: 'soft-delete', predicate: { deleted_at: null }, protected: true }],
    predicate: { $or: [{ active: true }, { role: 'admin' }] },
    options: { sort: { created_at: -1 } },
  });
  assert.deepEqual(ast.compile().filter, { $and: [{ tenant_id: 't1' }, { deleted_at: null }, { $or: [{ active: true }, { role: 'admin' }] }] });
  const changed = ast.withPredicate({ verified: true });
  assert.equal(changed.security.length, 2);
  assert.notEqual(changed.fingerprint, ast.fingerprint);
  assert.equal(new QueryAst(ast.toJSON({ fingerprint: false })).fingerprint, ast.fingerprint);

  const spec = defineSpecification('active-users', { predicate: { active: true }, policy: { requireIndex: true } });
  assert.equal(spec.name, 'active-users');
  assert.equal(typeof spec.fingerprint, 'string');
});

test('write plan detects conflicting paths and treats matched-count mismatches as committed post-ack failures', async () => {
  const calls = [];
  const collection = {
    dbName: 'app', collectionName: 'users',
    async updateOne(filter, update, options) { calls.push({ kind: 'one', filter, update, options }); return { acknowledged: true, matchedCount: 0, modifiedCount: 0 }; },
    async updateMany(filter, update, options) { calls.push({ kind: 'many', filter, update, options }); return { acknowledged: true, matchedCount: 2, modifiedCount: 2 }; },
  };
  const plan = new WritePlan(collection, { tenant_id: 't1' }).set('profile.name', 'Ada').increment('visits').audit('profile sync').idempotency('request-1');
  const compiled = plan.compile();
  assert.equal(compiled.kind, 'updateOne');
  assert.equal(compiled.options.comment.rawmongo.writePlan, true);
  assert.throws(() => new WritePlan(collection, {}).set('profile', {}).set('profile.name', 'x'), /conflicts/);
  await assert.rejects(plan.expectMatches(1).execute(), (error) => error.code === 'RAWMONGO_WRITE_PLAN_ERROR' && error.committed === true && error.delivery === 'acknowledged');
  assert.equal(calls.length, 1);

  const broad = new WritePlan(collection, {}).allowAll('normalize all users', { actor: 'admin' }).set('active', true);
  const result = await broad.execute();
  assert.equal(result.matchedCount, 2);
  assert.equal(calls.at(-1).options.intent.reason, 'normalize all users');

  const currentDate = WritePlan.fromUpdate(collection, { _id: '1' }, { $currentDate: { updated_at: { $type: 'timestamp' } } }).compile();
  assert.deepEqual(currentDate.update.$currentDate.updated_at, { $type: 'timestamp' });
});

test('field protection provides randomized encryption, tenant-separated blind indexes, rotation, and update guards', () => {
  const old = new Uint8Array(32).fill(7);
  const current = new Uint8Array(32).fill(9);
  const protector = new FieldProtector({ keys: [{ id: 'old', secret: old }, { id: 'current', secret: current, primary: true }] });
  const policy = { tenantField: 'tenant_id', fields: { email: { blindIndex: 'email_lookup', lowercase: true }, ssn: true } };
  const one = protector.protectDocument({ tenant_id: 't1', email: 'ADA@EXAMPLE.TEST', ssn: '123' }, policy);
  const two = protector.protectDocument({ tenant_id: 't1', email: 'ADA@EXAMPLE.TEST', ssn: '123' }, policy);
  assert.notEqual(one.email.data, two.email.data);
  assert.equal(one.email_lookup, two.email_lookup);
  assert.notEqual(one.email_lookup, protector.blindIndex('ada@example.test', { path: 'email', tenantId: 't2', lowercase: true }));
  assert.deepEqual(protector.decryptDocument(one, policy), { tenant_id: 't1', email: 'ada@example.test', ssn: '123', email_lookup: one.email_lookup });
  const rotated = protector.rotate(protector.encrypt('value', { keyId: 'old', path: 'secret', tenantId: 't1' }), { path: 'secret', tenantId: 't1' });
  assert.equal(rotated.kid, 'current');
  assert.throws(() => protector.protectUpdate({ $inc: { ssn: 1 } }, policy, { tenantId: 't1' }), /not supported for protected field/);
});

test('request relation batching coalesces concurrent keys, caches misses, and emits evidence-backed N+1 diagnostics', async () => {
  const diagnostics = [];
  const registry = new RelationBatchRegistry({ nPlusOneThreshold: 2, onNPlusOne: (value) => diagnostics.push(value) });
  let loads = 0;
  const loader = async (keys) => { loads++; return keys.filter((key) => key !== 'missing').map((id) => ({ owner_id: id, id: `row-${id}` })); };
  const options = (keys) => ({ signature: 'posts-by-owner', shape: { relation: 'posts' }, keys, loader, keyOf: (row) => row.owner_id });
  const [a, b] = await Promise.all([registry.load(options(['a', 'missing'])), registry.load(options(['b', 'a']))]);
  assert.equal(loads, 1);
  assert.deepEqual(a.map((row) => row.id), ['row-a']);
  assert.deepEqual(b.map((row) => row.id), ['row-b', 'row-a']);
  const missing = await registry.load(options(['missing']));
  assert.deepEqual(missing, []);
  assert.equal(loads, 1);
  await registry.load(options(['c']));
  assert.equal(loads, 2);
  assert.equal(diagnostics.length, 1);
});

test('query cache defers and deduplicates invalidations until commit and discards them on rollback', async () => {
  const values = new Map();
  const backend = {
    async get(key) { return values.get(key); },
    async set(key, value) { values.set(key, value); return true; },
    async incr(key) { const value = Number(values.get(key)?.value ?? values.get(key) ?? 0) + 1; values.set(key, { value }); return value; },
  };
  const cache = new QueryCacheCoordinator(backend);
  const callbacks = { commit: [], rollback: [] };
  const session = {
    inTransaction: true,
    afterCommit(fn) { callbacks.commit.push(fn); },
    afterRollback(fn) { callbacks.rollback.push(fn); },
  };
  assert.equal(await cache.invalidate(['db:app', 'db:app'], { session }), 0);
  assert.equal(await cache.invalidate(['collection:app.users'], { session }), 0);
  assert.equal(callbacks.commit.length, 1);
  assert.equal(callbacks.rollback.length, 1);
  assert.equal(cache.snapshot().pendingTransactions, 1);
  await callbacks.commit[0]();
  assert.equal(cache.snapshot().pendingTransactions, 0);
  assert.equal(cache.snapshot().invalidations, 2);

  const second = { inTransaction: true, afterCommit(fn) { this.commit = fn; }, afterRollback(fn) { this.rollback = fn; } };
  await cache.invalidate(['db:other'], { session: second });
  second.rollback();
  assert.equal(cache.snapshot().rolledBackInvalidations, 1);
});
