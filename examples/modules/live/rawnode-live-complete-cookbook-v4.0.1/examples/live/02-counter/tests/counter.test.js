'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveRuntime } from '#live';
import LiveTestCase from '../../../../vendor/rawnode-live/server/src/testing/LiveTestCase.js';
import Counter from '../app/Http/Live/Counter.js';
import { FakeApp, createView } from '#cookbook-tests/FakeApp.js';

function setup() {
  const app = new FakeApp();
  app.instance('view', createView({
    'live.counter': ({ count }) => `<section><output>${count}</output></section>`,
  }));
  const runtime = new LiveRuntime(app, { secret: 'cookbook-counter-secret', production: true, actions: { explicit: true } });
  runtime.register('counter', Counter);
  app.instance('live', runtime);
  return { app, runtime };
}

test('Counter renders signed state and executes only explicit actions', async () => {
  const { app, runtime } = setup();
  try {
    const component = await LiveTestCase.mount(app, 'counter', { count: 5, step: 2 });
    assert.match(component.html, /raw-signature=/);
    await component.call('increment');
    component.assertState({ count: 7 });
    await component.call('decrement', [3]);
    component.assertState({ count: 4 });
    await component.call('reset');
    component.assertState({ count: 0 });
    component.connection.meta.protocolVersion = 3;
    await component.call('destroy');
    assert.equal(component.response?.status, 'rejected');
    assert.equal(component.response?.errors?.[0]?.code, 'LIVE_ACTION_NOT_EXPOSED');
  } finally { await runtime.close(); }
});
