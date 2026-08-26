'use strict';

import { assert, isMain, print, withMemory } from '../_shared.mjs';

export async function main() {
    await withMemory(async (_client, db) => {
  const collection = db.collection('streaming');
  await collection.insertMany(Array.from({ length: 10 }, (_, index) => ({ index })));
  const cursor = collection.find({}).sort({ index: 1 });
  const values = [];
  for await (const row of cursor) values.push(row.index);
  assert.equal(values.length, 10);
  print('cursor-streaming', { first: values[0], last: values.at(-1), count: values.length });
});
  }

  if (isMain(import.meta.url)) await main();
