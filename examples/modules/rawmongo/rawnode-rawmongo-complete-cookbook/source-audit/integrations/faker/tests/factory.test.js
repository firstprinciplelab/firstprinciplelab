'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createFaker, MemoryPersistenceAdapter } from '../src/index.js';

test('factories support named states, counts, sequences, and callbacks', async () => {
  const faker = createFaker({ seed: 'factory' });
  try {
    let made = 0;
    const factory = faker.factory.define('Member', ({ faker, index }) => ({
      id: faker.uuid(),
      index,
      name: faker.name.fullName(),
      active: true,
    }), {
      states: { inactive: { active: false } },
      override: true,
    })
      .state('inactive')
      .sequence({ tier: 'free' }, { tier: 'pro' })
      .afterMaking((record) => { made++; return { ...record, touched: true }; });

    const records = await factory.count(4).makeAsync();
    assert.equal(records.length, 4);
    assert.deepEqual(records.map((record) => record.tier), ['free', 'pro', 'free', 'pro']);
    assert.ok(records.every((record) => record.active === false && record.touched));
    assert.equal(made, 4);
  } finally { faker.close(); }
});

test('factory persistence uses adapter and executes afterCreating', async () => {
  const adapter = new MemoryPersistenceAdapter();
  const faker = createFaker({ seed: 'persist', persistence: adapter });
  try {
    let created = 0;
    const factory = faker.factory.define('Widget', ({ faker }) => ({ id: faker.uuid(), name: faker.commerce.productName() }), { override: true })
      .afterCreating(() => { created++; });
    const records = await factory.count(5).create();
    assert.equal(records.length, 5);
    assert.equal(adapter.all('Widget').length, 5);
    assert.equal(created, 5);
  } finally { faker.close(); }
});

test('factory relationships attach parent and child foreign keys', async () => {
  const faker = createFaker({ seed: 'relations' });
  try {
    const company = faker.factory.define('CompanyX', ({ faker }) => faker.business.company(), { override: true });
    const employee = faker.factory.define('EmployeeX', ({ faker }) => ({ id: faker.uuid(), name: faker.name.fullName() }), { override: true });
    const post = faker.factory.define('PostX', ({ faker }) => ({ id: faker.uuid(), title: faker.lorem.sentence() }), { override: true });

    const record = await employee
      .for(company, 'company', { foreignKey: 'companyId' })
      .has(post, 'posts', { count: 2, foreignKey: 'employeeId' })
      .makeAsync();

    assert.equal(record.companyId, record.company.id);
    assert.equal(record.posts.length, 2);
    assert.ok(record.posts.every((item) => item.employeeId === record.id));
  } finally { faker.close(); }
});

test('create persists each child graph once and attaches created children', async () => {
  const adapter = new MemoryPersistenceAdapter();
  const faker = createFaker({ seed: 'create-relations', persistence: adapter });
  try {
    const parent = faker.factory.define('ParentX', ({ faker }) => ({ id: faker.uuid() }), { override: true });
    const child = faker.factory.define('ChildX', ({ faker }) => ({ id: faker.uuid() }), { override: true });
    const created = await parent.has(child, 'children', { count: 3, foreignKey: 'parentId' }).create();
    assert.equal(adapter.all('ParentX').length, 1);
    assert.equal(adapter.all('ChildX').length, 3);
    assert.equal(created.children.length, 3);
    assert.ok(created.children.every((item) => item.parentId === created.id));
  } finally { faker.close(); }
});

test('chunked factory persistence stays bounded and reports progress', async () => {
  const faker = createFaker({ seed: 'factory-chunked' });
  const batches = [];
  const adapter = {
    chunkSize: 3,
    async persistMany(records) {
      batches.push(records.length);
      return {
        acknowledged: true,
        insertedIds: Object.fromEntries(records.map((_record, index) => [index, `db-${batches.length}-${index}`])),
      };
    },
  };

  try {
    const Factory = faker.factory.define('Chunked', ({ faker: instance, index }) => ({
      id: `local-${index}`,
      value: instance.random.string(6),
    }), { persistence: adapter });

    const progress = [];
    const result = await Factory.createChunked({
      count: 8,
      chunkSize: 3,
      collect: true,
      onProgress: ({ created }) => progress.push(created),
    });

    assert.deepEqual(batches, [3, 3, 2]);
    assert.deepEqual(progress, [3, 6, 8]);
    assert.equal(result.count, 8);
    assert.equal(Number.isFinite(result.elapsedMs), true);
    assert.equal(result.chunks, 3);
    assert.equal(result.records.length, 8);
  } finally { faker.close(); }
});

test('persistence operation results merge database inserted ids', async () => {
  const faker = createFaker({ seed: 'factory-insert-id' });
  try {
    const Factory = faker.factory.define('Inserted', ({ index }) => ({ sequence: index }), {
      persistence: {
        async persistMany(records) {
          return { acknowledged: true, insertedIds: records.map((_record, index) => `mongo-${index}`) };
        },
      },
    });

    const rows = await Factory.count(2).create();
    assert.deepEqual(rows.map((row) => row._id), ['mongo-0', 'mongo-1']);
  } finally { faker.close(); }
});
