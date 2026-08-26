'use strict';

import { assert, isMain, print, withLiveClient } from '../_shared.mjs';
import { MongoClient } from '#rawmongo';

export async function main() {
  return withLiveClient(async (client, db) => {
    const collection = db.collection('concerns');
const result = await collection.insertOne({ cookbook: true, durable: true }, { writeConcern: { w: 'majority', j: true, wtimeoutMS: 5000 } });
const found = await collection.findOne({ _id: result.insertedId }, { readConcern: { level: 'majority' }, readPreference: 'primaryPreferred' });
assert.equal(found.durable, true);
print('read-and-write-concerns', { acknowledged: result.acknowledged, readConcern: 'majority', writeConcern: 'majority+journal' });
  }, { label: "read-and-write-concerns", topology: "replica-set-or-sharded" });
}

if (isMain(import.meta.url)) await main();
