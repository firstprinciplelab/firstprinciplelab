'use strict';

import { assert, isMain, print, withLiveClient } from '../_shared.mjs';
import { MongoClient } from '#rawmongo';

export async function main() {
  return withLiveClient(async (client, db) => {
    const collection = db.collection('live_dashboard_events');
const stream = collection.watch([{ $match: { operationType: { $in: ['insert', 'update', 'replace'] } } }], { maxAwaitTimeMS: 1000 });
try {
  const insert = await collection.insertOne({ dashboard: true, status: 'open', created_at: new Date() });
  const change = await stream.next();
  const payload = { event: 'dashboard.record.changed', operationType: change.operationType, documentKey: change.documentKey, resumeToken: stream.getResumeToken() };
  assert.equal(String(payload.documentKey._id), String(insert.insertedId));
  print('live-dashboard-with-change-streams', payload);
} finally {
  await stream.close();
}
  }, { label: "live-dashboard-with-change-streams", topology: "replica-set-or-sharded", capability: "changeStreams" });
}

if (isMain(import.meta.url)) await main();
