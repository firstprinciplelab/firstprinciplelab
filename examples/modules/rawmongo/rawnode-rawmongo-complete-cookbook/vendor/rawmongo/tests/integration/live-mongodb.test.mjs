'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import MongoClient from '../../index.js';

const uri = process.env.RAWMONGO_INTEGRATION_URI
  || process.env.MONGODB_URI
  || process.env.MONGO_URI
  || null;

function names(prefix) {
  const token = `${process.pid}_${Date.now()}_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
  return {
    database: process.env.RAWMONGO_INTEGRATION_DATABASE || 'rawmongo_validation',
    collection: `${prefix}_${token}`,
  };
}

async function closeQuietly(client) {
  try { await client?.close?.({ timeoutMS: 10_000 }); } catch {}
}

async function dropQuietly(db, collection) {
  try { await db?.dropCollection?.(collection, { timeoutMS: 10_000 }); }
  catch (error) {
    if (!/namespace|not found|ns not found/i.test(error?.message || '')) throw error;
  }
}

test('live MongoDB: production profile performs CRUD and receives a frame larger than its inbound water mark', {
  skip: !uri && 'Set RAWMONGO_INTEGRATION_URI to run live MongoDB validation.',
  timeout: 60_000,
}, async () => {
  const identity = names('crud');
  const client = new MongoClient(uri, {
    profile: 'production',
    globalModelBinding: false,
    inboundHighWaterMark: 64 * 1024,
    inboundLowWaterMark: 32 * 1024,
    clientMemoryLimitBytes: 128 * 1024 * 1024,
    poolMemoryLimitBytes: 64 * 1024 * 1024,
    flightRecorderEnabled: true,
  });

  try {
    await client.connect();
    const db = client.db(identity.database);
    const collection = db.collection(identity.collection);
    const payload = 'x'.repeat(512 * 1024);

    const ping = await db.command({ ping: 1 });
    assert.equal(Number(ping.ok), 1);

    const inserted = await collection.insertOne({ tenant_id: 'integration', value: 1, payload });
    assert.ok(inserted.insertedId);

    const found = await collection.findOne({ _id: inserted.insertedId });
    assert.equal(found?.payload?.length, payload.length);

    const updated = await collection.updateOne(
      { _id: inserted.insertedId, tenant_id: 'integration' },
      { $inc: { value: 1 } },
      { expectedMatchedCount: 1 },
    );
    assert.equal(updated.matchedCount, 1);

    const after = await collection.findOne({ _id: inserted.insertedId });
    assert.equal(after?.value, 2);

    const removed = await collection.deleteOne({ _id: inserted.insertedId, tenant_id: 'integration' });
    assert.equal(removed.deletedCount, 1);
    assert.equal(await collection.countDocuments({ tenant_id: 'integration' }), 0);

    const health = await client.health({ deep: true });
    assert.equal(health.live, true);
    assert.equal(health.ready, true);
  } finally {
    if (client.connected) await dropQuietly(client.db(identity.database), identity.collection);
    await closeQuietly(client);
  }
});

test('live MongoDB: transactions commit once and expose authoritative session state when supported', {
  skip: !uri && 'Set RAWMONGO_INTEGRATION_URI to run live MongoDB validation.',
  timeout: 60_000,
}, async (context) => {
  const identity = names('transaction');
  const client = new MongoClient(uri, {
    profile: 'production',
    globalModelBinding: false,
    postCommitPolicy: 'collect',
  });

  try {
    await client.connect();
    if (client.capabilities().transactions !== true) {
      context.skip('Connected MongoDB topology does not support transactions.');
      return;
    }

    const db = client.db(identity.database);
    const collection = db.collection(identity.collection);
    const session = client.startSession();
    let callbackRuns = 0;

    try {
      await session.withTransaction(async () => {
        callbackRuns++;
        await collection.insertOne({ tenant_id: 'integration', value: 1 }, { session });
        await collection.updateOne(
          { tenant_id: 'integration' },
          { $set: { committed: true } },
          { session, expectedMatchedCount: 1 },
        );
      });
    } finally {
      await session.endSession();
    }

    assert.equal(callbackRuns, 1);
    assert.equal((await collection.findOne({ tenant_id: 'integration' }))?.committed, true);
  } finally {
    if (client.connected) await dropQuietly(client.db(identity.database), identity.collection);
    await closeQuietly(client);
  }
});
