'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { WireProtocol, OP_MSG_FLAGS } from '../../core/protocol.js';
import { OperationExecutor } from '../../operations/executor.js';
import { defaultCommandDescriptors } from '../../core/command-descriptor.js';
import { Connection } from '../../core/pool.js';
import { ResourceBudget } from '../../core/resource-budget.js';

class Reader {
  constructor(buffer) { this.buffer = buffer; this.offset = 0; }
  _need(bytes) {
    if (this.offset + bytes > this.buffer.length) throw new RangeError('truncated');
  }
  peekInt32LE() { this._need(4); return this.buffer.readInt32LE(this.offset); }
  readInt32LE() { const value = this.peekInt32LE(); this.offset += 4; return value; }
  readUInt32LE() { this._need(4); const value = this.buffer.readUInt32LE(this.offset); this.offset += 4; return value; }
  readUInt8() { this._need(1); return this.buffer[this.offset++]; }
  readBytes(bytes) { this._need(bytes); const value = this.buffer.subarray(this.offset, this.offset + bytes); this.offset += bytes; return value; }
}

test('reader-based OP_MSG decode verifies CRC-32C on the live chunk-compatible path', () => {
  const protocol = new WireProtocol({ segmentedWire: false, verifyChecksum: true, strictFlags: true });
  const encoded = protocol.encode({ ping: 1, $db: 'admin' }, { checksum: true, contiguous: true });
  const decoded = protocol.decodeFromReader(new Reader(encoded), encoded.length, { verifyChecksum: true });
  assert.equal(decoded.ping, 1);
  assert.equal(decoded.$db, 'admin');
  assert.equal(typeof decoded.checksum, 'number');

  const corrupted = Buffer.from(encoded);
  // Corrupt an integer value while keeping BSON structurally decodable so
  // the checksum path—not the BSON parser—owns the rejection.
  corrupted[31] ^= 0x01;
  assert.throws(
    () => protocol.decodeFromReader(new Reader(corrupted), corrupted.length, { verifyChecksum: true }),
    /CRC-32C checksum mismatch/,
  );
});

test('strict OP_MSG parsing rejects unknown required flags and unsafe document-sequence paths', () => {
  const protocol = new WireProtocol({ segmentedWire: false, strictFlags: true });
  const flagged = protocol.encode({ ping: 1, $db: 'admin' }, { contiguous: true });
  flagged.writeUInt32LE(flagged.readUInt32LE(16) | (1 << 2), 16);
  assert.throws(() => protocol.decode(flagged, { strictFlags: true }), /unknown required OP_MSG flags/);

  assert.throws(
    () => protocol.encode(
      { insert: 'users', $db: 'app' },
      { identifier: '__proto__.documents', documents: [{ name: 'blocked' }], contiguous: true },
    ),
    /unsafe document-sequence path component/,
  );
});

test('frame-aware backpressure never pauses an incomplete admitted large response', async () => {
  const budget = new ResourceBudget({ name: 'connection-test', limitBytes: 512 * 1024 });
  const connection = new Connection({
    id: 11,
    address: 'mongo.test:27017',
    resourceBudget: budget,
    segmentedWire: false,
    inboundHighWaterMark: 64 * 1024,
    inboundLowWaterMark: 32 * 1024,
    maxMessageSizeBytes: 256 * 1024,
  });
  let paused = 0;
  let resumed = 0;
  connection.socket = {
    destroyed: false,
    writableEnded: false,
    pause() { paused++; },
    resume() { resumed++; },
    destroy() { this.destroyed = true; },
  };

  const responseTo = 42;
  const encoded = connection.protocol.encode({
    ok: 1,
    payload: 'x'.repeat(100 * 1024),
    $db: 'admin',
  }, { responseTo, contiguous: true });
  assert.ok(encoded.length > 64 * 1024);

  const received = new Promise((resolve, reject) => {
    connection.pendingRequests.set(responseTo, {
      commandName: 'find',
      lazyDocuments: false,
      multiResponse: false,
      resolve(value) { connection.pendingRequests.delete(responseTo); resolve(value); },
      reject(error) { connection.pendingRequests.delete(responseTo); reject(error); },
    });
  });

  const firstLength = 70 * 1024;
  connection._onData(encoded.subarray(0, firstLength));
  assert.equal(connection.snapshot().inboundFrameLength, encoded.length);
  assert.equal(budget.used, encoded.length);
  assert.equal(paused, 0, 'an incomplete admitted frame must continue receiving bytes');

  connection._onData(encoded.subarray(firstLength));
  const message = await received;
  assert.equal(message.payload.length, 100 * 1024);
  assert.equal(paused, 1, 'a complete buffered frame may apply ordinary backpressure');
  assert.equal(resumed, 1, 'flow control resumes after the frame is consumed');
  assert.equal(budget.used, 0, 'frame reservation is released exactly once');
  connection.destroy();
});

test('post-ack cache failure never re-enters the database retry loop', async () => {
  let executions = 0;
  const connection = {
    id: 7,
    async command() {
      executions++;
      return { ok: 1, n: 1, nModified: 1 };
    },
  };
  const server = { address: 'mongo.test:27017', requestCheck() {} };
  const topology = {
    description: { type: 'ReplicaSetWithPrimary' },
    capabilities() { return { sessions: true, retryableWrites: true }; },
    async acquire() { return { server, pool: {}, connection }; },
    release() {},
    clearServer() {},
  };
  const client = {
    options: {
      profile: 'enterprise',
      retryReads: true,
      retryWrites: true,
      retries: 3,
      retryBaseDelayMS: 0,
      retryMaxDelayMS: 0,
      cacheFailurePolicy: 'propagate',
      postCommitPolicy: 'propagate',
    },
    commandDescriptors: defaultCommandDescriptors,
    metricsCollector: { recordCommand() {}, recordRetry() {}, recordEvent() {} },
    queryCache: { async invalidateForCommand() { throw new Error('cache unavailable'); } },
    applyResultCodecs: null,
    tracer: null,
    flightRecorder: { record() {} },
    _slowCommandMS: Number.POSITIVE_INFINITY,
    _redactCommands: false,
    _redactFields: [],
    listenerCount() { return 0; },
    emit() {},
  };
  const session = {
    id: { id: 'session-1' },
    inTransaction: false,
    snapshotEnabled: false,
    causalConsistency: false,
    clusterTime: null,
    operationTime: null,
    nextTransactionNumber() { return 1; },
    assertUsable() {},
    advanceClusterTime() {},
    advanceOperationTime() {},
  };

  const executor = new OperationExecutor(client, topology);
  await assert.rejects(
    () => executor.execute('app', {
      update: 'users',
      updates: [{ q: { _id: 1 }, u: { $set: { active: true } } }],
    }, {
      session,
      retryWrites: true,
      retries: 3,
      cacheFailurePolicy: 'propagate',
    }),
    (error) => {
      assert.equal(error.code, 'RAWMONGO_CACHE_INVALIDATION_ERROR');
      assert.equal(error.committed, true);
      assert.equal(error.delivery, 'acknowledged');
      assert.equal(error.retryable, false);
      assert.match(error.remediation, /never execute the database command again/i);
      return true;
    },
  );
  assert.equal(executions, 1);
});

test('OP_MSG checksum flag remains stable for contiguous messages', () => {
  const protocol = new WireProtocol({ segmentedWire: false });
  const message = protocol.encode({ ping: 1, $db: 'admin' }, { checksum: true, contiguous: true });
  assert.equal((message.readUInt32LE(16) & OP_MSG_FLAGS.CHECKSUM_PRESENT) !== 0, true);
});
