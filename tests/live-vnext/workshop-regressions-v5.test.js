'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import { LiveRuntime } from '../../src/live/src/server/LiveRuntime.js';
import WorkshopCounter from '../../app/Live/WorkshopCounter.js';
import WorkshopContactForm from '../../app/Live/WorkshopContactForm.js';
import WorkshopTodos from '../../app/Live/WorkshopTodos.js';

class FakeConnection {
  constructor(id = 'workshop-connection', protocolVersion = 3) {
    this._id = id;
    this.sent = [];
    this.rooms = new Set();
    this.transport = 'test';
    this.meta = { protocolVersion, capabilities: new Set() };
    this.clientSequence = 0;
    this.serverSequence = 0;
  }
  send(event, data) { this.serverSequence++; this.sent.push([event, data]); return true; }
  join(room) { this.rooms.add(String(room)); return true; }
  leave(room) { this.rooms.delete(String(room)); return true; }
  id() { return this._id; }
  last(event) { return [...this.sent].reverse().find(([name]) => name === event)?.[1] || null; }
}

function createApp() {
  const view = {
    render(name, data) {
      if (name === 'live.workshop.counter') return `<output>${data.count}</output>`;
      if (name === 'live.workshop.contact-form') {
        return `<form><input value="${escapeAttr(data.form?.data?.name || '')}"><span>${data.sent ? 'sent' : 'pending'}</span></form>`;
      }
      if (name === 'live.workshop.todos') {
        return `<form><input value="${escapeAttr(data.draft || '')}"></form><ul>${(data.todos || []).map((todo) => `<li>${escapeAttr(todo.title)}</li>`).join('')}</ul>`;
      }
      throw new Error(`Unexpected view: ${name}`);
    },
  };
  return {
    resolve(key) {
      if (key === 'config') return { get(name) { return name === 'live' ? { secret: 'workshop-test-secret', actions: { explicit: true } } : undefined; } };
      if (key === 'view') return view;
      if (key === 'logger') return { debug() {}, info() {}, warn() {}, error() {} };
      return null;
    },
  };
}

function wireFromHtml(html) {
  const get = (name) => {
    const match = String(html).match(new RegExp(`${name}="([^"]*)"`, 'i'));
    return match ? decodeAttribute(match[1]) : null;
  };
  return {
    data: JSON.parse(get('raw-data')),
    checksum: get('raw-checksum'),
    snapshot: JSON.parse(get('raw-snapshot')),
    signature: get('raw-signature'),
  };
}

async function call(runtime, connection, name, cid, wire, action, options = {}) {
  connection.sent.length = 0;
  const operationId = options.operationId || `workshop:${name}:${action}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
  const ok = await runtime.handleLiveAction(connection, {
    ...wire,
    name,
    componentName: name,
    cid,
    componentId: cid,
    action,
    params: options.params || [],
    sync: options.sync,
    operationId,
    actionId: operationId,
    renderId: `render:${operationId}`,
    baseRevision: wire.snapshot?.rev ?? null,
  });
  return { ok, response: connection.last('live_response') };
}

test('WorkshopCounter renders mutated state instead of shadowing it with initial route props', async () => {
  const runtime = new LiveRuntime(createApp(), { secret: 'workshop-test-secret' });
  runtime.register('workshop-counter', WorkshopCounter);
  const cid = 'workshop-counter-test';
  const initial = await runtime.renderComponent('workshop-counter', { count: 0, step: 1 }, { cid });
  const wire = wireFromHtml(initial);
  assert.match(initial, /<output>0<\/output>/);

  const { ok, response } = await call(runtime, new FakeConnection(), 'workshop-counter', cid, wire, 'increment');
  assert.equal(ok, true);
  assert.equal(response.data.count, 1);
  assert.match(response.html, /<output>1<\/output>/);
  await runtime.close();
});

test('WorkshopContactForm submits deferred synchronized form state without positional parameters', async () => {
  const runtime = new LiveRuntime(createApp(), { secret: 'workshop-test-secret' });
  runtime.register('workshop-contact-form', WorkshopContactForm);
  const cid = 'workshop-contact-test';
  const wire = wireFromHtml(await runtime.renderComponent('workshop-contact-form', {}, { cid }));

  const { ok, response } = await call(runtime, new FakeConnection(), 'workshop-contact-form', cid, wire, 'submit', {
    sync: {
      'form.data.name': 'Ericson',
      'form.data.email': 'ericson@example.test',
      'form.data.message': 'This workshop message is valid.',
    },
  });

  assert.equal(ok, true);
  assert.equal(response.status, 'acknowledged');
  assert.equal(response.data.sent, true);
  assert.equal(response.data.form.data.name, 'Ericson');
  assert.equal(response.data.form.data.email, 'ericson@example.test');
  assert.match(response.html, /<span>sent<\/span>/);
  await runtime.close();
});

test('WorkshopTodos validates synchronized draft state and adds the item with no explicit action parameter', async () => {
  const runtime = new LiveRuntime(createApp(), { secret: 'workshop-test-secret' });
  runtime.register('workshop-todos', WorkshopTodos);
  const cid = 'workshop-todos-test';
  const wire = wireFromHtml(await runtime.renderComponent('workshop-todos', { todos: [] }, { cid }));

  const { ok, response } = await call(runtime, new FakeConnection(), 'workshop-todos', cid, wire, 'add', {
    sync: { draft: 'Ship the hotfix' },
  });

  assert.equal(ok, true);
  assert.equal(response.data.draft, '');
  assert.deepEqual(response.data.todos, [{ id: 'todo-1', title: 'Ship the hotfix', done: false }]);
  assert.match(response.html, /Ship the hotfix/);
  await runtime.close();
});

test('rejected Live actions do not instruct the browser to replace a component with empty HTML', async () => {
  const runtime = new LiveRuntime(createApp(), { secret: 'workshop-test-secret' });
  runtime.register('workshop-todos', WorkshopTodos);
  const cid = 'workshop-todos-invalid-test';
  const wire = wireFromHtml(await runtime.renderComponent('workshop-todos', { todos: [] }, { cid }));

  const { ok, response } = await call(runtime, new FakeConnection(), 'workshop-todos', cid, wire, 'add', {
    sync: { draft: '   ' },
  });

  assert.equal(ok, false);
  assert.equal(response.status, 'rejected');
  assert.equal(Object.hasOwn(response, 'html'), false);
  assert.equal(Array.isArray(response.errors), true);
  await runtime.close();
});

function decodeAttribute(value) {
  return String(value)
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function escapeAttr(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}
