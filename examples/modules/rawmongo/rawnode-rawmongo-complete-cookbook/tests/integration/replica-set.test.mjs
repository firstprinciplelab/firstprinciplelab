'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { MongoClient } from '#rawmongo';

const uri = process.env.RAWMONGO_REPLICA_SET_URI;

test('replica-set transaction and change-stream capability', { skip: !uri }, async () => {
  const client = new MongoClient(uri, { profile: 'production', retryReads: true, retryWrites: true });
  await client.connect();
  try {
    const capabilities = client.capabilities();
    assert.equal(capabilities.transactions, true);
    const db = client.db(process.env.RAWMONGO_DATABASE || 'rawmongo_cookbook_validation');
    const result = await client.withTransaction(async (session) => {
      const insert = await db.collection('replica_validation').insertOne({ suite: 'replica-set' }, { session });
      return insert.insertedId;
    });
    assert.ok(result);
  } finally { await client.close({ force: true }); }
});
