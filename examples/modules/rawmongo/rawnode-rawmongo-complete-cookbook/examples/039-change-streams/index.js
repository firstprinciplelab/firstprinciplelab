'use strict';

import { assert, isMain, print, withLiveClient } from '../_shared.mjs';
import { MongoClient } from '#rawmongo';

export async function main() {
  return withLiveClient(async (client, db) => {
    const collection = db.collection('change_streams');
const stream = collection.watch([], { maxAwaitTimeMS: 1000 });
try {
  const inserted = await collection.insertOne({ cookbook: true, event: 'created' });
  const change = await stream.next();
  assert.equal(change.operationType, 'insert');
  assert.equal(String(change.documentKey._id), String(inserted.insertedId));
  print('change-streams', { operationType: change.operationType, resumeToken: stream.getResumeToken() });
} finally {
  await stream.close();
}
  }, { label: "change-streams", topology: "replica-set-or-sharded", capability: "changeStreams" });
}

if (isMain(import.meta.url)) await main();
