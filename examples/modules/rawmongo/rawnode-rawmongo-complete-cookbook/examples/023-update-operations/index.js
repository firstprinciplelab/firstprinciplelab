'use strict';

import { assert, isMain, print, withMemory } from '../_shared.mjs';

export async function main() {
    await withMemory(async (_client, db) => {
  const collection = db.collection('updates');
  await collection.insertMany([{ name: 'Ada', visits: 1 }, { name: 'Grace', visits: 1 }]);
  const one = await collection.updateOne({ name: 'Ada' }, { $inc: { visits: 2 }, $set: { active: true } });
  const many = await collection.updateMany({}, { $set: { verified: true } });
  assert.deepEqual({ matchedCount: one.matchedCount, modifiedCount: one.modifiedCount }, { matchedCount: 1, modifiedCount: 1 });
  assert.equal(many.matchedCount, 2);
  print('update-operations', { one, many });
});
  }

  if (isMain(import.meta.url)) await main();
