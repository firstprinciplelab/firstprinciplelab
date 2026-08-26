'use strict';

import { assert, isMain, print, withMemory } from '../_shared.mjs';

export async function main() {
    await withMemory(async (_client, db) => {
  const collection = db.collection('cursors');
  await collection.insertMany(Array.from({ length: 5 }, (_, index) => ({ index })));
  const cursor = collection.find({}).sort({ index: 1 }).batchSize(2);
  const values = [];
  while (await cursor.hasNext()) values.push((await cursor.next()).index);
  await cursor.close();
  assert.deepEqual(values, [0, 1, 2, 3, 4]);
  print('cursors', { values, closed: cursor.closed });
});
  }

  if (isMain(import.meta.url)) await main();
