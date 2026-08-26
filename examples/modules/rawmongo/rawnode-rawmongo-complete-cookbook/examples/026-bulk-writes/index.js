'use strict';

import { assert, isMain, print, withLiveClient } from '../_shared.mjs';
import { MongoClient } from '#rawmongo';

export async function main() {
  return withLiveClient(async (client, db) => {
    const collection = db.collection('bulk_writes');
await collection.deleteMany({ cookbook: true });
const result = await collection.bulkWrite([
  { insertOne: { document: { cookbook: true, key: 'a', value: 1 } } },
  { updateOne: { filter: { cookbook: true, key: 'a' }, update: { $inc: { value: 1 } } } },
  { replaceOne: { filter: { cookbook: true, key: 'b' }, replacement: { cookbook: true, key: 'b', value: 3 }, upsert: true } },
], { ordered: true });
assert.equal(result.acknowledged, true);
print('bulk-writes', result);
  }, { label: "bulk-writes", topology: "standalone-or-better" });
}

if (isMain(import.meta.url)) await main();
