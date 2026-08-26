'use strict';

import { assert, isMain, print, withMemory } from '../_shared.mjs';

export async function main() {
    await withMemory(async (_client, db) => {
  const collection = db.collection('deletes');
  await collection.insertMany([{ group: 'a' }, { group: 'a' }, { group: 'b' }]);
  const one = await collection.deleteOne({ group: 'a' });
  const many = await collection.deleteMany({ group: 'a' });
  assert.equal(one.deletedCount, 1);
  assert.equal(many.deletedCount, 1);
  assert.equal(await collection.countDocuments({}), 1);
  print('delete-operations', { one, many, remaining: 1 });
});
  }

  if (isMain(import.meta.url)) await main();
