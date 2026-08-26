'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createEditorTestHarness } from '../../src/editor/testing/EditorFactory.js';
import { FakeEditorTransport } from '../../src/editor/testing/FakeEditorTransport.js';
import { EditorRealtimeBridge } from '../../src/editor/realtime/EditorRealtimeBridge.js';

test('realtime bridge enforces membership, joins scoped rooms, acknowledges operations and detaches cleanly', async () => {
  const harness = createEditorTestHarness({
    config: {
      profile: 'testing',
      realtime: { enabled: true, joinCreatesDocument: false, requireMembershipForMutations: true },
    },
  });
  const context = harness.context({ actorId: 'realtime-user', tenantId: 'tenant-a', workspaceId: 'workspace-a' });
  const document = await harness.engine.create(harness.document({ id: 'rt-doc', tenantId: context.tenantId, workspaceId: context.workspaceId }), context);
  const transport = new FakeEditorTransport();
  const bridge = new EditorRealtimeBridge({ engine: harness.engine, events: harness.events, config: harness.config });
  bridge.attach(transport);

  const socket = transport.connect({ id: 'socket-a', user: { id: 'realtime-user' }, tenant: 'tenant-a', workspace: 'workspace-a' });
  const outbound = [];
  socket.clientOn('editor:op:error', (payload) => outbound.push(['error', payload]));
  socket.clientOn('editor:joined', (payload) => outbound.push(['joined', payload]));
  socket.clientOn('editor:op:ack', (payload) => outbound.push(['ack', payload]));

  await socket.receive('editor:op', {
    requestId: 'before-join',
    documentId: document.id,
    operation: harness.operation('set_title', { baseVersion: 0, title: 'blocked' }),
  });
  assert.equal(outbound[0][0], 'error');
  assert.equal(outbound[0][1].code, 'EDITOR_REALTIME_NOT_JOINED');

  await socket.receive('editor:join', { documentId: document.id, knownVersion: 0, requestId: 'join-1' });
  assert.equal(outbound[1][0], 'joined');
  assert.equal(outbound[1][1].document.id, document.id);
  assert.equal(socket.rooms.has(bridge.room(document.id, context)), true);

  await socket.receive('editor:op', {
    requestId: 'op-1',
    documentId: document.id,
    operation: harness.operation('set_title', { baseVersion: 0, title: 'Realtime title' }),
  });
  const ack = outbound.find(([type]) => type === 'ack')?.[1];
  assert.equal(ack.version, 1);
  assert.equal(ack.operation.type, 'set_title');

  await socket.disconnect();
  assert.equal(bridge.snapshot().connections, 0);
  await bridge.close();
  assert.equal(transport.listenerCount('connection'), 0);
  await harness.close();
});

test('realtime bridge ignores non-editor sockets and rejects only unauthorized editor packets', async () => {
  const harness = createEditorTestHarness({
    config: {
      profile: 'production',
      security: { requireAuthentication: true, defaultAuthorization: 'allow' },
      outbox: { worker: false },
    },
  });
  const transport = new FakeEditorTransport();
  const bridge = new EditorRealtimeBridge({ engine: harness.engine, events: harness.events, config: harness.config });
  bridge.attach(transport);
  const socket = new (await import('../../src/editor/testing/FakeEditorTransport.js')).FakeEditorSocket({ id: 'anonymous-live-socket' });
  const errors = [];
  socket.clientOn('editor:join:error', (payload) => errors.push(payload));
  transport.connect(socket);

  await new Promise((resolve) => queueMicrotask(resolve));
  assert.equal(errors.length, 0);
  assert.equal(socket.connected, true);
  assert.equal(bridge.snapshot().connections, 0);

  // A Live packet is not Editor intent and must remain untouched.
  await socket.receive('live_action', { name: 'counter', action: 'increment' });
  assert.equal(socket.connected, true);
  assert.equal(bridge.snapshot().connections, 0);

  // Once an Editor packet arrives, fail closed for Editor only. The shared
  // physical socket remains available to Live and other protocols.
  await socket.receive('editor:join', { documentId: 'missing', requestId: 'editor-auth-check' });
  assert.equal(errors[0].code, 'EDITOR_AUTHENTICATION_REQUIRED');
  assert.equal(socket.connected, true);
  assert.equal(bridge.snapshot().connections, 0);

  await bridge.close();
  assert.equal(socket.connected, true);
  assert.deepEqual(await socket.receive('editor:join', { documentId: 'missing' }), []);
  await socket.disconnect();
  await harness.close();
});
