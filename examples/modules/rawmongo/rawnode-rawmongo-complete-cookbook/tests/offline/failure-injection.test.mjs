'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DeliveryState,
  OperationExecutionRecord,
  PostAcknowledgementCoordinator,
  RawMongoResourceBudgets,
  ResourceBudget,
  WireProtocol,
} from '#rawmongo/core';
import {
  RAWMONGO_AUDIT_GENESIS_HASH,
  RawMongoAuditChain,
  RawMongoAuditVerificationError,
  WritePlan,
} from '#rawmongo/enterprise';
import { ScriptedConnection } from '#rawmongo/testing';

test('an acknowledged operation cannot re-enter the retryable delivery domain', () => {
  const context = { operationId: 'failure-injection-ack', commandName: 'insert', delivery: DeliveryState.NOT_ADMITTED };
  const record = new OperationExecutionRecord(context);
  record.begin().beginAttempt(0).checkedOut('mongo:27017', 1).writing().serverResult().acknowledge();
  assert.equal(record.committed, true);
  assert.equal(record.retryProhibited, true);
  assert.equal(record.retry(new Error('late failure')), false);
  assert.throws(() => record.assertRetryAllowed(), /retry is prohibited/i);
});

test('post-ack failure preserves committed state and remains non-retryable', async () => {
  const context = {
    operationId: 'post-ack', correlationId: 'corr', commandName: 'update', dbName: 'app',
    delivery: DeliveryState.ACKNOWLEDGED,
    execution: { committed: true, postAckFailures: [] },
    retryHistory: [],
  };
  const coordinator = new PostAcknowledgementCoordinator({ policy: 'propagate' });
  await assert.rejects(
    coordinator.run({ ok: 1 }, context, [
      { kind: 'cache', run: async () => { throw new Error('cache unavailable'); } },
    ]),
    (error) => error.committed === true
      && error.delivery === DeliveryState.ACKNOWLEDGED
      && error.retryable === false
      && error.code === 'RAWMONGO_CACHE_INVALIDATION_ERROR',
  );
});

test('hierarchical resource budgets reject over-admission and release idempotently', () => {
  const root = new ResourceBudget({ name: 'client', limitBytes: 128 });
  const pool = root.child('pool', 64);
  const first = pool.reserve(48, 'first');
  assert.equal(first.bytes, 48);
  assert.equal(pool.tryReserve(32, 'second').accepted, false);
  assert.equal(first.release(), true);
  assert.equal(first.release(), false);
  assert.equal(root.used, 0);

  const hierarchy = new RawMongoResourceBudgets({ clientMemoryLimitBytes: 128, defaultChildLimitBytes: 64 });
  const reservation = hierarchy.child('server:a').reserve(32, 'frame');
  assert.equal(hierarchy.snapshot().client.used, 32);
  reservation.release();
  assert.equal(hierarchy.snapshot().client.used, 0);
});

test('wire checksum corruption is rejected on the reader-compatible decode path', () => {
  const protocol = new WireProtocol({ segmentedWire: false, verifyChecksum: true, strictFlags: true });
  const bytes = Buffer.from(protocol.encode({ ping: 1, $db: 'admin' }, { checksum: true, contiguous: true }));
  bytes[31] ^= 0x01;
  assert.throws(() => protocol.decode(bytes, { verifyChecksum: true }), /CRC-32C checksum mismatch/);
});

test('audit chain detects tampering and continuity breaks', () => {
  const chain = new RawMongoAuditChain({ secret: Buffer.alloc(32, 7), keyId: 'test', stream: 'operations' });
  try {
    const records = chain.sealBatch([
      { _id: 'a', event: 'created' },
      { _id: 'b', event: 'updated' },
    ], { previousHash: RAWMONGO_AUDIT_GENESIS_HASH, sequence: 1 });
    assert.equal(chain.verifyChain(records), true);
    const tampered = structuredClone(records);
    tampered[1].event = 'tampered';
    assert.throws(() => chain.verifyChain(tampered), RawMongoAuditVerificationError);
  } finally { chain.close(); }
});

test('write planner rejects conflicting parent and child paths', () => {
  const collection = {
    dbName: 'app', collectionName: 'users',
    async updateOne() { return { acknowledged: true, matchedCount: 1, modifiedCount: 1 }; },
    async updateMany() { return { acknowledged: true, matchedCount: 1, modifiedCount: 1 }; },
  };
  assert.throws(
    () => new WritePlan(collection, {}).set('profile', {}).set('profile.name', 'Grace'),
    /conflicts/i,
  );
});

test('scripted connection settles configured failures deterministically', async () => {
  const failure = Object.assign(new Error('network reset'), { code: 'ECONNRESET' });
  const connection = new ScriptedConnection([failure, { ok: 1 }]);
  await assert.rejects(connection.command({ ping: 1 }), /network reset/);
  assert.deepEqual(await connection.command({ ping: 1 }), { ok: 1 });
  assert.equal(connection.commands.length, 2);
});
