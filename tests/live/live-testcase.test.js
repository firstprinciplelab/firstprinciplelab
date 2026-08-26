'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveTestCase } from '../../src/live/src/testing/LiveTestCase.js';

class RuntimeStub {
  constructor() { this.map = new Map(); }
  register(name, C) { this.map.set(name, C); }
  async renderComponent(name, props, ctx) {
    const data = JSON.stringify({ count: props.count || 0 });
    const snap = JSON.stringify({ component: name, data: { count: props.count || 0 } });
    return `<div raw-live raw-name="${name}" raw-data="${data.replace(/"/g, '&quot;')}" raw-checksum="ok" raw-snapshot="${snap.replace(/"/g, '&quot;')}" raw-signature="sig" data-rn-cid="${ctx.cid}"><button>${props.count || 0}</button></div>`;
  }
  async handleLiveAction(conn, payload) {
    const count = Number(payload.data.count || 0) + Number(payload.params[0] || 1);
    conn.send('ack', { renderId: payload.renderId, status: 'accepted' });
    conn.send('live_response', { data: { count }, html: await this.renderComponent(payload.name, { count }, { cid: payload.cid }), signature: 'sig2' });
  }
}

function app(runtime) {
  return { resolve(key) { if (key === 'live') return runtime; return null; } };
}

test('LiveTestCase mounts and calls through runtime-like API', async () => {
  const runtime = new RuntimeStub();
  const testCase = await LiveTestCase.mount(app(runtime), 'counter', { count: 1 });
  await testCase.call('increment', [2]);
  testCase.assertState({ count: 3 }).assertHtmlContains('3').assertEvent('live_response');
  assert.equal(testCase.state().count, 3);
});