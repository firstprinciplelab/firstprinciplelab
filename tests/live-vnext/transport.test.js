'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LiveClientTransport,
  liveConnectionPoolSnapshot,
} from '../../resources/assets/js/live/transport/LiveClientTransport.js';

class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(key) { return this.map.has(String(key)) ? this.map.get(String(key)) : null; }
  setItem(key, value) { this.map.set(String(key), String(value)); }
  removeItem(key) { this.map.delete(String(key)); }
  clear() { this.map.clear(); }
}

class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances = [];

  constructor(url) {
    this.url = url;
    this.readyState = FakeWebSocket.CONNECTING;
    this.bufferedAmount = 0;
    this.sent = [];
    FakeWebSocket.instances.push(this);
    queueMicrotask(() => {
      if (this.readyState !== FakeWebSocket.CONNECTING) return;
      this.readyState = FakeWebSocket.OPEN;
      this.onopen?.({ target: this });
    });
  }

  send(payload) {
    if (this.readyState !== FakeWebSocket.OPEN) throw new Error('not open');
    this.sent.push(payload);
  }

  receive(event, data) {
    this.onmessage?.({ data: JSON.stringify([event, data]) });
  }

  close(code = 1000, reason = '') {
    if (this.readyState === FakeWebSocket.CLOSED) return;
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.({ code, reason, wasClean: true });
  }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test('LiveClientTransport pools one RawSocketClient per auth-scoped endpoint', async () => {
  globalThis.sessionStorage = new MemoryStorage();
  FakeWebSocket.instances.length = 0;

  const options = {
    WebSocket: FakeWebSocket,
    token: 'token-a',
    authMode: 'token',
    reconnect: false,
    heartbeat: { enabled: false },
  };
  const first = new LiveClientTransport('ws://example.test/realtime?nsp=/live', options);
  const second = new LiveClientTransport('ws://example.test/realtime?nsp=/live', options);
  let firstOpened = 0;
  let secondOpened = 0;
  first.on('open', () => { firstOpened++; });
  second.on('open', () => { secondOpened++; });

  first.connect();
  await tick();
  assert.equal(FakeWebSocket.instances.length, 1);
  assert.equal(first.socket, second.socket);
  assert.equal(firstOpened, 1);
  assert.equal(secondOpened, 1);
  assert.equal(liveConnectionPoolSnapshot()[0].owners, 2);

  assert.equal(first.emit('join', 'public.chat'), true);
  assert.equal(first.lastDeliveryState, 'written');
  assert.ok(FakeWebSocket.instances[0].sent.some((value) => JSON.parse(value)[0] === 'join'));

  let negotiated = null;
  first.on('negotiated', (payload) => { negotiated = payload; });
  FakeWebSocket.instances[0].receive('live:hello_ack', {
    protocolVersion: 3,
    capabilities: ['resume'],
    connectionId: 'server-1',
    resumeToken: 'resume.token.signature',
  });
  await tick();
  assert.equal(negotiated.protocolVersion, 3);
  assert.equal(first.resumeToken, 'resume.token.signature');

  const differentAuth = new LiveClientTransport('ws://example.test/realtime?nsp=/live', { ...options, token: 'token-b' });
  differentAuth.connect();
  await tick();
  assert.equal(FakeWebSocket.instances.length, 2);
  assert.notEqual(differentAuth.socket, first.socket);
  const snapshot = liveConnectionPoolSnapshot();
  assert.equal(snapshot.length, 2);
  assert.ok(snapshot.every((entry) => !entry.key.includes('token-a') && !entry.key.includes('token-b')));

  first.disconnect();
  assert.equal(FakeWebSocket.instances[0].readyState, FakeWebSocket.OPEN);
  second.disconnect();
  assert.equal(FakeWebSocket.instances[0].readyState, FakeWebSocket.CLOSED);
  differentAuth.disconnect();
  assert.equal(liveConnectionPoolSnapshot().length, 0);
});
