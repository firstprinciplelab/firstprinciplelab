'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveRuntime } from '../../src/server/LiveRuntime.js';
import { LiveComponent } from '../../src/components/LiveComponent.js';

class FakeConnection {
  constructor() { this.sent = []; this.rooms = new Set(); this.transport = 'test'; }
  send(event, data) { this.sent.push([event, data]); return true; }
  join(room) { this.rooms.add(room); }
  leave(room) { this.rooms.delete(room); }
  id() { return 'conn-1'; }
}

class Counter extends LiveComponent {
  static actions = ['increment'];
  async mount(props = {}) { await super.mount({ count: 0, ...props }); }
  increment(by = 1) { this.state.count += by; }
  async renderInner() { return `<button rn-click="increment">${this.state.count}</button>`; }
}

function app() {
  return {
    resolve(key) {
      if (key === 'config') return { get(k) { return k === 'live' ? { secret: 'test-secret', actions: { explicit: true } } : undefined; } };
      if (key === 'view') return null;
      if (key === 'logger') return console;
      return null;
    }
  };
}

test('runtime renders signed component and processes an explicit action', async () => {
  const runtime = new LiveRuntime(app(), { secret: 'test-secret' });
  runtime.register('counter', Counter);
  const html = await runtime.renderComponent('counter', { count: 1 }, { cid: 'c1' });
  assert.match(html, /raw-snapshot=/);
  assert.match(html, /raw-signature=/);

  const rawData = html.match(/raw-data="([^"]+)"/)[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  const rawChecksum = html.match(/raw-checksum="([^"]+)"/)[1];
  const rawSnapshot = html.match(/raw-snapshot="([^"]+)"/)[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  const rawSignature = html.match(/raw-signature="([^"]+)"/)[1];

  const conn = new FakeConnection();
  await runtime.handleLiveAction(conn, {
    name: 'counter',
    cid: 'c1',
    actionId: 'a1',
    action: 'increment',
    params: [2],
    renderId: 'r1',
    data: JSON.parse(rawData),
    checksum: rawChecksum,
    snapshot: JSON.parse(rawSnapshot),
    signature: rawSignature,
  });

  assert.deepEqual(conn.sent[0], ['ack', { renderId: 'r1', status: 'accepted' }]);
  const response = conn.sent.find(([event]) => event === 'live_response')[1];
  assert.equal(response.data.count, 3);
  assert.ok(response.signature);
});
