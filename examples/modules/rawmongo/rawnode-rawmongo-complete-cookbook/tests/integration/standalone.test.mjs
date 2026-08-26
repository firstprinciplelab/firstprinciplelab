'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { MongoClient } from '#rawmongo';

const uri = process.env.RAWMONGO_INTEGRATION_URI || process.env.MONGO_URI;

test('standalone-or-better CRUD and readiness', { skip: !uri }, async () => {
  const client = new MongoClient(uri, { profile: process.env.RAWMONGO_PROFILE || 'enterprise' });
  await client.connect();
  try {
    const db = client.db(process.env.RAWMONGO_DATABASE || 'rawmongo_cookbook_validation');
    const collection = db.collection('standalone_validation');
    await collection.deleteMany({ suite: 'standalone' });
    const inserted = await collection.insertOne({ suite: 'standalone', value: 1 });
    const found = await collection.findOne({ _id: inserted.insertedId });
    assert.equal(found.value, 1);
    const health = await client.health?.({ deep: true }) || { ok: true };
    assert.notEqual(health.ok, false);
  } finally { await client.close({ force: true }); }
});
