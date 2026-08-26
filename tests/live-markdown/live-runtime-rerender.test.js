'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveRuntime } from '../../src/live/src/server/LiveRuntime.js';
import { LiveComponent } from '../../src/live/src/components/LiveComponent.js';
import { action } from '../../src/live/src/components/ActionPolicy.js';
import { LiveViewRenderer } from '../../src/live/src/views/LiveViewRenderer.js';

class MarkdownCounter extends LiveComponent {
  static key = 'markdown-counter';
  static view = { name: 'live.markdown-counter', format: 'markdown', options: { toc: false } };
  static explicitActions = true;
  static actions = { increment: action(), decrement: action(), reset: action() };
  async mount(props = {}) { await super.mount({ count: Number(props.count || 0) }); }
  increment() { this.state.count++; }
  decrement() { this.state.count--; }
  reset() { this.state.count = 0; }
}

class FakeConnection {
  constructor() {
    this.sent = [];
    this.rooms = new Set();
    this.transport = 'test';
    this.meta = { protocolVersion: 3, capabilities: new Set() };
    this.clientSequence = 0;
    this.serverSequence = 0;
  }
  id() { return 'markdown-connection'; }
  send(event, data) { this.sent.push([event, data]); return true; }
  join(room) { this.rooms.add(room); }
  leave(room) { this.rooms.delete(room); }
}

function decode(value) {
  return String(value).replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}

function wire(html) {
  const get = (name) => decode(html.match(new RegExp(`${name}="([^"]+)"`))[1]);
  return {
    data: JSON.parse(get('raw-data')),
    checksum: get('raw-checksum'),
    snapshot: JSON.parse(get('raw-snapshot')),
    signature: get('raw-signature'),
  };
}


test('Markdown-backed Live component keeps signed state and rerenders after an action', async () => {
  const view = {
    async compileMarkdown(_name, data) {
      return { html: `<h1>Markdown Counter</h1><button rn-click="increment">${data.count}</button>`, markdown: `# ${data.count}`, meta: {}, toc: [] };
    },
  };
  const config = {
    get(key) {
      if (key === 'app.env') return 'test';
      if (key === 'live') return { secret: 'markdown-runtime-test-secret-123456', actions: { explicit: true }, tree: { enabled: false } };
      return undefined;
    },
  };
  const app = {
    resolve(key) {
      if (key === 'config') return config;
      if (key === 'view') return view;
      if (key === 'logger') return { debug() {}, info() {}, warn() {}, error() {} };
      if (key === 'live.viewRenderer') return renderer;
      return null;
    },
  };
  const renderer = new LiveViewRenderer({ app, view, production: false });
  const runtime = new LiveRuntime(app, { secret: 'markdown-runtime-test-secret-123456', viewRenderer: renderer, tree: { enabled: false } });
  runtime.register('markdown-counter', MarkdownCounter);

  const initial = await runtime.renderComponent('markdown-counter', { count: 2 }, { cid: 'markdown-counter:1' });
  assert.match(initial, />2<\/button>/);
  const signed = wire(initial);
  assert.equal(signed.snapshot.data.count, 2);

  const connection = new FakeConnection();
  const ok = await runtime.handleLiveAction(connection, {
    ...signed,
    name: 'markdown-counter',
    cid: 'markdown-counter:1',
    action: 'increment',
    params: [],
    operationId: 'op:markdown-counter:increment:1',
    renderId: 'render:markdown-counter:1',
    baseRevision: signed.snapshot.rev,
  });
  assert.equal(ok, true);
  const response = connection.sent.find(([event]) => event === 'live_response')[1];
  assert.equal(response.data.count, 3);
  assert.match(response.html, />3<\/button>/);
  assert.equal(response.snapshot.data.count, 3);
  await runtime.close();
});
