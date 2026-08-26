'use strict';

import { assert, isMain, print, withMemory } from '../_shared.mjs';

export async function main() {
    await withMemory(async (_client, db) => {
  const collection = db.collection('reads');
  await collection.insertMany([{ name: 'Ada', active: true }, { name: 'Grace', active: false }, { name: 'Linus', active: true }]);
  const one = await collection.findOne({ name: 'Ada' });
  const active = await collection.find({ active: true }).sort({ name: 1 }).project({ name: 1, _id: 0 }).toArray();
  assert.equal(one.name, 'Ada');
  assert.deepEqual(active, [{ name: 'Ada' }, { name: 'Linus' }]);
  print('read-operations', { one, active });
});
  }

  if (isMain(import.meta.url)) await main();
