'use strict';

import { assert, isMain, print, withMemory } from '../_shared.mjs';

export async function main() {
    await withMemory(async (_client, db) => {
  const collection = db.collection('basics');
  await collection.insertOne({ name: 'first' });
  assert.equal(await collection.countDocuments({}), 1);
  assert.deepEqual((await db.listCollections().toArray()).map((item) => item.name), ['basics']);
  print('database-and-collection-basics', { database: db.databaseName, count: 1 });
});
  }

  if (isMain(import.meta.url)) await main();
