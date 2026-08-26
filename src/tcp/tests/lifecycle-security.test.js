'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import HeartbeatManager from '../core/HeartbeatManager.js';
import HandshakeAuthenticator from '../security/HandshakeAuthenticator.js';
import RpcClient from '../client/RpcClient.js';

test('handshake authentication enforces its deadline even when resolver ignores AbortSignal', async () => {
  const auth = new HandshakeAuthenticator({
    timeoutMs: 15,
    resolver: () => new Promise(() => {}),
  });

  await assert.rejects(
    auth.authenticate({}, {}),
    (error) => error?.code === 'TCP_AUTH_TIMEOUT',
  );
});

test('heartbeat timeout is single-shot and removes its entry', async () => {
  let timeouts = 0;
  const heartbeat = new HeartbeatManager({ intervalMs: 5, timeoutMs: 8 });
  heartbeat.start('connection', () => undefined, () => { timeouts += 1; });

  await delay(40);
  assert.equal(timeouts, 1);
  assert.equal(heartbeat.snapshot().active, 0);
  heartbeat.close();
});

test('RPC call rejects an already-aborted operation before transport admission', async () => {
  const client = new RpcClient('127.0.0.1', 1, { autoConnect: false });
  const controller = new AbortController();
  controller.abort(new Error('cancelled'));

  await assert.rejects(client.call('GET', '/health', null, { signal: controller.signal }), /cancelled/);
  assert.equal(client._rpcPending.size, 0);
  await client.close();
});
