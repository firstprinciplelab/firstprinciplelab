'use strict';

import { assert, isMain, print, withLiveClient } from '../_shared.mjs';
import { MongoClient } from '#rawmongo';

export async function main() {
  return withLiveClient(async (client, db) => {
    const collection = db.collection('quick_start');
await collection.deleteMany({ cookbook: true });
const inserted = await collection.insertOne({ cookbook: true, name: 'RawMongo', created_at: new Date() });
const found = await collection.findOne({ _id: inserted.insertedId });
assert.equal(found.name, 'RawMongo');
print('mongo-client-quick-start', { insertedId: String(inserted.insertedId), found: found.name });
  }, { label: "mongo-client-quick-start", topology: "standalone-or-better" });
}

if (isMain(import.meta.url)) await main();
