'use strict';

import { assert, isMain, print, withMemory } from '../_shared.mjs';

export async function main() {
    await withMemory(async (_client, db) => {
  const collection = db.collection('find_modify');
  await collection.insertOne({ key: 'counter', value: 1 });
  const after = await collection.findOneAndUpdate({ key: 'counter' }, { $inc: { value: 1 } }, { returnDocument: 'after' });
  const replaced = await collection.findOneAndReplace({ key: 'counter' }, { key: 'counter', value: 10 }, { returnDocument: 'after' });
  const deleted = await collection.findOneAndDelete({ key: 'counter' });
  assert.equal(after.value, 2);
  assert.equal(replaced.value, 10);
  assert.equal(deleted.value, 10);
  print('find-and-modify-operations', { after, replaced, deleted });
});
  }

  if (isMain(import.meta.url)) await main();
