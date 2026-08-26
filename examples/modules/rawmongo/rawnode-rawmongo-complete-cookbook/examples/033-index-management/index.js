'use strict';

import { assert, isMain, print, withMemory } from '../_shared.mjs';

export async function main() {
    await withMemory(async (_client, db) => {
  const collection = db.collection('indexes');
  const one = await collection.createIndex({ tenant_id: 1, email: 1 }, { unique: true, name: 'tenant_email_unique' });
  const many = await collection.createIndexes([{ key: { created_at: -1 }, name: 'created_timeline' }]);
  const indexes = await collection.listIndexes().toArray();
  assert.equal(one, 'tenant_email_unique');
  assert.equal(indexes.some((index) => index.name === 'created_timeline'), true);
  await collection.dropIndex('created_timeline');
  print('index-management', { one, many, indexes });
});
  }

  if (isMain(import.meta.url)) await main();
