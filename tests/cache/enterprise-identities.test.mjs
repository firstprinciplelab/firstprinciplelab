import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createRawMongoQueryCacheKey,
  canonicalizeRawMongoQuery,
  createViewFingerprint,
} from '../../src/cache/enterprise/index.js';

test('RawMongo query keys are deterministic across object property order', () => {
  const left = createRawMongoQueryCacheKey({
    connection: 'primary',
    database: 'shop',
    collection: 'products',
    filter: { active: true, price: { $gte: 10, $lte: 50 } },
    sort: { createdAt: -1, name: 1 },
    limit: 20,
  });
  const right = createRawMongoQueryCacheKey({
    limit: 20,
    sort: { name: 1, createdAt: -1 },
    filter: { price: { $lte: 50, $gte: 10 }, active: true },
    collection: 'products',
    database: 'shop',
    connection: 'primary',
  });
  assert.equal(left, right);
});

test('RawMongo query keys vary by connection, tenant and query semantics', () => {
  const base = { database: 'shop', collection: 'products', filter: { active: true } };
  const primary = createRawMongoQueryCacheKey({ ...base, connection: 'primary', tenant: 'a' });
  const replica = createRawMongoQueryCacheKey({ ...base, connection: 'replica', tenant: 'a' });
  const otherTenant = createRawMongoQueryCacheKey({ ...base, connection: 'primary', tenant: 'b' });
  assert.notEqual(primary, replica);
  assert.notEqual(primary, otherTenant);
});

test('RawMongo canonicalization rejects cyclic query descriptors', () => {
  const cyclic = {};
  cyclic.self = cyclic;
  assert.throws(() => canonicalizeRawMongoQuery(cyclic), /Cyclic/);
});

test('view fingerprints ignore request-scoped nonce and CSRF values', () => {
  const first = createViewFingerprint({
    view: 'products.card',
    fragment: 'featured',
    locale: 'en',
    data: { productId: 42, cspNonce: 'one', csrfToken: 'a' },
  });
  const second = createViewFingerprint({
    data: { csrfToken: 'b', cspNonce: 'two', productId: 42 },
    locale: 'en',
    fragment: 'featured',
    view: 'products.card',
  });
  assert.equal(first, second);
});

test('view fingerprints vary by locale and source/compiler version', () => {
  const base = { view: 'products.card', data: { productId: 42 } };
  const en = createViewFingerprint({ ...base, locale: 'en', sourceVersion: 1 }, { compilerVersion: 1 });
  const fr = createViewFingerprint({ ...base, locale: 'fr', sourceVersion: 1 }, { compilerVersion: 1 });
  const recompiled = createViewFingerprint({ ...base, locale: 'en', sourceVersion: 2 }, { compilerVersion: 2 });
  assert.notEqual(en, fr);
  assert.notEqual(en, recompiled);
});
