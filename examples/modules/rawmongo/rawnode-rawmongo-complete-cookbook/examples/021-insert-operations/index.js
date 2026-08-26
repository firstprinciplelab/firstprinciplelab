'use strict';

import { assert, isMain, print, withMemory } from '../_shared.mjs';

export async function main() {
    await withMemory(async (_client, db) => {
  const collection = db.collection('inserts');
  const one = await collection.insertOne({ name: 'one' });
  const many = await collection.insertMany([{ name: 'two' }, { name: 'three' }]);
  assert.equal(one.acknowledged, true);
  assert.equal(many.insertedCount, 2);
  print('insert-operations', { insertedId: one.insertedId, insertedCount: many.insertedCount });
});
  }

  if (isMain(import.meta.url)) await main();
