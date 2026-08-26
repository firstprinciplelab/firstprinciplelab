'use strict';

import { assert, isMain, print, withMemory } from '../_shared.mjs';

export async function main() {
    await withMemory(async (_client, db) => {
  const collection = db.collection('aggregation');
  await collection.insertMany([{ team: 'a', active: true }, { team: 'a', active: false }, { team: 'b', active: true }]);
  const result = await collection.aggregate([{ $match: { active: true } }, { $sort: { team: 1 } }, { $project: { team: 1, _id: 0 } }]).toArray();
  assert.deepEqual(result, [{ team: 'a' }, { team: 'b' }]);
  print('aggregation', result);
});
  }

  if (isMain(import.meta.url)) await main();
