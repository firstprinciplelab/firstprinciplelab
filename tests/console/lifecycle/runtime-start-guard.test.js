'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import dgram from 'node:dgram';
import inspector from 'node:inspector';
import { once } from 'node:events';
import { runWithInvocationContext } from '../../../src/foundation/lifecycle/InvocationContext.js';
import { installRuntimeStartGuard, runtimeStartGuardSnapshot } from '../../../src/foundation/lifecycle/RuntimeStartGuard.js';

installRuntimeStartGuard();

test('primitive listener guard denies TCP, UDP and inspector starts for finite console commands', async () => {
  await runWithInvocationContext({
    kind: 'console', command: 'live:doctor', profile: 'application',
    allowTransportStart: false,
  }, async () => {
    const tcp = net.createServer();
    assert.throws(() => tcp.listen(0, '127.0.0.1'), { code: 'RUNTIME_START_DENIED' });

    const udp = dgram.createSocket('udp4');
    assert.throws(() => udp.bind(0, '127.0.0.1'), { code: 'RUNTIME_START_DENIED' });

    assert.throws(() => inspector.open(0, '127.0.0.1', false), { code: 'RUNTIME_START_DENIED' });
  });
  assert.equal(runtimeStartGuardSnapshot().installed, true);
});

test('an explicitly authorized owner may bind and close ephemeral TCP and UDP listeners', async () => {
  await runWithInvocationContext({
    kind: 'console', command: 'serve', profile: 'full', processMode: 'long-running',
    allowTransportStart: true,
  }, async () => {
    const tcp = net.createServer();
    tcp.listen(0, '127.0.0.1');
    await once(tcp, 'listening');
    assert.ok(tcp.address().port > 0);
    await new Promise((resolve, reject) => tcp.close((error) => error ? reject(error) : resolve()));

    const udp = dgram.createSocket('udp4');
    udp.bind(0, '127.0.0.1');
    await once(udp, 'listening');
    assert.ok(udp.address().port > 0);
    await new Promise((resolve) => udp.close(resolve));
  });
});

test('normal application code outside console remains unaffected', async () => {
  const tcp = net.createServer();
  tcp.listen(0, '127.0.0.1');
  await once(tcp, 'listening');
  await new Promise((resolve, reject) => tcp.close((error) => error ? reject(error) : resolve()));
});
