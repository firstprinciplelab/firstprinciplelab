'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorRealtimeClient, RawSocketTransport } from '../_support/enterprise-client-source.js';
import { FakeRawSocketClient } from '../_support/enterprise-source.js';

function envelope(payload) { return { protocol: 'rawnode.editor', version: 3, payload }; }

test('preferred realtime client delegates the physical connection and ACKs to RawSocket transport', async () => {
  const socket = new FakeRawSocketClient();
  socket
    .handle('editor:join', ({ documentId }) => envelope({ documentId, document: { id: 'doc', version: 0, blocks: [] }, serverVersion: 0 }))
    .handle('editor:transact', ({ payload }) => ({ payload: { transaction: payload.transaction, documentVersion: 1 } }))
    .handle('editor:leave', () => ({ payload: { ok: true } }));
  const snapshots = [];
  const client = new EditorRealtimeClient({
    transport: new RawSocketTransport(socket),
    documentId: 'doc',
    applySnapshot: async (document) => snapshots.push(document),
  });
  await client.connect();
  const ack = await client.submit({ id: 'tx-1', operations: [] });
  assert.equal(snapshots.length, 1);
  assert.equal(ack.documentVersion, 1);
  assert.equal(socket.sent.filter((row) => row.ack).length, 2);
  await client.destroy();
  assert.equal(socket.connected, false);
});
