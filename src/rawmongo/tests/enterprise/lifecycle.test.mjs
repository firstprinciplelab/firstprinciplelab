'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { ClientSession, TRANSACTION_STATES } from '../../driver/session.js';
import { FindCursor, CURSOR_STATES } from '../../driver/cursor.js';

function serverSession() {
  return {
    id: { id: Buffer.alloc(16, 7) },
    txnNumber: 0n,
    dirty: false,
    nextTransactionNumber() { this.txnNumber += 1n; return this.txnNumber; },
  };
}

class FakeClient extends EventEmitter {
  constructor() {
    super();
    this.options = { profile: 'enterprise', postCommitPolicy: 'propagate' };
    this.connected = false;
    this._activeSessions = new Set();
    this._openCursors = new Set();
    this._sessionPool = {
      releases: 0,
      release: () => { this._sessionPool.releases++; },
      discard() {},
    };
    this.commands = [];
  }

  capabilities() { return { transactions: true }; }
  async executeCommand(dbName, command) {
    this.commands.push({ dbName, command });
    return { ok: 1, acknowledged: true };
  }
}

test('session lifecycle emits exactly once under concurrent endSession calls', async () => {
  const client = new FakeClient();
  let started = 0;
  let ended = 0;
  client.on('sessionStarted', () => { started++; });
  client.on('sessionEnded', () => { ended++; });

  const session = new ClientSession(client, { serverSession: serverSession(), explicit: true });
  assert.equal(started, 1);
  await Promise.all([session.endSession(), session.endSession(), session.endSession()]);
  assert.equal(ended, 1);
  assert.equal(client._sessionPool.releases, 1);
  assert.equal(session.hasEnded, true);
});

test('transaction commit becomes authoritative before post-commit callback failure', async () => {
  const client = new FakeClient();
  let committedEvents = 0;
  let commitFailedEvents = 0;
  client.on('transactionCommitted', () => { committedEvents++; });
  client.on('transactionCommitFailed', () => { commitFailedEvents++; });

  const session = new ClientSession(client, { serverSession: serverSession() });
  session.startTransaction();
  session.markTransactionInProgress();
  session.afterCommit(async () => { throw new Error('projection unavailable'); }, { name: 'project-read-model' });

  await assert.rejects(
    () => session.commitTransaction({ retries: 3, baseDelayMS: 0, maxDelayMS: 0 }),
    (error) => {
      assert.equal(error.code, 'RAWMONGO_POST_COMMIT_ERROR');
      assert.equal(error.committed, true);
      assert.equal(error.delivery, 'acknowledged');
      assert.match(error.message, /transaction committed/i);
      return true;
    },
  );

  assert.equal(session.transactionState, TRANSACTION_STATES.COMMITTED);
  assert.equal(session.inTransaction, false);
  assert.equal(client.commands.filter(({ command }) => command.commitTransaction === 1).length, 1);
  assert.equal(committedEvents, 1);
  assert.equal(commitFailedEvents, 0);
  await session.endSession();
});

test('withTransaction never replays an application callback after a post-commit failure', async () => {
  const client = new FakeClient();
  const session = new ClientSession(client, { serverSession: serverSession() });
  let bodyExecutions = 0;

  await assert.rejects(
    () => session.withTransaction(async (active) => {
      bodyExecutions++;
      active.markTransactionInProgress();
      active.afterCommit(() => { throw new Error('cache publication failed'); }, { name: 'publish-cache' });
      return { saved: true };
    }, { retries: 5, commitRetries: 5, baseDelayMS: 0, maxDelayMS: 0 }),
    (error) => error?.committed === true,
  );

  assert.equal(bodyExecutions, 1);
  assert.equal(client.commands.filter(({ command }) => command.commitTransaction === 1).length, 1);
  assert.equal(session.transactionState, TRANSACTION_STATES.COMMITTED);
  await session.endSession();
});

test('cursor operations serialize initialization and preserve callable isClosed()', async () => {
  const client = new FakeClient();
  let initializations = 0;
  client.executeCommand = async (_dbName, command) => {
    if (command.find) {
      initializations++;
      await sleep(5);
      return { cursor: { id: 0, firstBatch: [{ n: 1 }, { n: 2 }] } };
    }
    if (command.killCursors) return { ok: 1 };
    throw new Error(`Unexpected command: ${JSON.stringify(command)}`);
  };

  const cursor = new FindCursor(client, 'app.users', {}, { maxQueuedOperations: 8 });
  assert.equal(typeof cursor.isClosed, 'function');
  assert.equal(cursor.isClosed(), false);

  const [first, second] = await Promise.all([cursor.next(), cursor.next()]);
  assert.deepEqual(first, { n: 1 });
  assert.deepEqual(second, { n: 2 });
  assert.equal(initializations, 1);
  assert.equal(cursor.state, CURSOR_STATES.EXHAUSTED);

  assert.equal(await cursor.next(), null);
  assert.equal(cursor.isClosed(), true);
  assert.equal(cursor.closed, true);
  assert.equal(cursor.state, CURSOR_STATES.CLOSED);
  assert.equal(client._openCursors.size, 0);
});


test('cursor prefetch overlaps consumer work while remaining single-batch bounded', async () => {
  const client = new FakeClient();
  let getMoreCalls = 0;
  client.executeCommand = async (_dbName, command) => {
    if (command.find) return { cursor: { id: 99, firstBatch: [{ n: 1 }] } };
    if (command.getMore) {
      getMoreCalls++;
      await sleep(8);
      return { cursor: { id: 0, nextBatch: [{ n: 2 }] } };
    }
    if (command.killCursors) return { ok: 1 };
    throw new Error(`Unexpected command: ${JSON.stringify(command)}`);
  };

  const cursor = new FindCursor(client, 'app.users', {}, { prefetchBatches: 1 });
  assert.deepEqual(await cursor.next(), { n: 1 });
  await sleep(1);
  assert.equal(getMoreCalls, 1, 'getMore begins while the consumer processes the last current-batch item');
  assert.deepEqual(await cursor.next(), { n: 2 });
  assert.equal(await cursor.next(), null);
  assert.equal(getMoreCalls, 1);
  assert.equal(cursor.snapshot().prefetchEnabled, true);
});

test('cursor idle deadline closes abandoned cursors without holding the event loop open', async () => {
  const client = new FakeClient();
  const cursor = new FindCursor(client, 'app.users', {}, { idleTimeoutMS: 5 });
  await sleep(20);
  assert.equal(cursor.closed, true);
  assert.equal(cursor.state, CURSOR_STATES.CLOSED);
  assert.equal(client._openCursors.size, 0);
});
