'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { MongoClient } from '#rawmongo';

const uri = process.env.RAWMONGO_SHARDED_URI;

test('sharded deployment reports sharded topology and supports majority writes', { skip: !uri }, async () => {
  const client = new MongoClient(uri, { profile: 'production', retryReads: true, retryWrites: true });
  await client.connect();
  try {
    const snapshot = client.topology?.snapshot?.() || client.diagnostics?.().topology || {};
    const text = JSON.stringify(snapshot).toLowerCase();
    assert.match(text, /shard|mongos/);
    const result = await client.db(process.env.RAWMONGO_DATABASE || 'rawmongo_cookbook_validation')
      .collection('sharded_validation')
      .insertOne({ suite: 'sharded', at: new Date() }, { writeConcern: { w: 'majority' } });
    assert.equal(result.acknowledged, true);
  } finally { await client.close({ force: true }); }
});
