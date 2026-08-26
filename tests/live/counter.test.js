'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  LiveRuntime,
} from '#live';

import {
  LiveTestCase,
} from '#rawnode-live/src/testing/LiveTestCase.js';

import Counter from '../../app/Http/Live/Counter.js';

function createTestApp() {
  const services = new Map();

  const view = {
    async render(name, data = {}) {
      assert.equal(name, 'live.counter');
      return `<section class="rn-live-counter"><output>${data.count}</output><span>${data.step}</span></section>`;
    },
  };

  const config = {
    get(key) {
      if (key === 'live') {
        return {
          secret: 'rawnode-live-counter-test-secret',
          defaultRoom: 'examples.live-counter',
          actions: { explicit: true },
          state: { driver: 'memory' },
          rooms: { defaultAllow: true },
        };
      }

      return undefined;
    },
  };

  const app = {
    resolve(key) {
      if (key === 'config') return config;
      if (key === 'view') return view;
      if (key === 'logger') return console;
      return services.get(key) || null;
    },
  };

  const runtime = new LiveRuntime(app, {
    secret: 'rawnode-live-counter-test-secret',
    defaultRoom: 'examples.live-counter',
  });

  runtime.register('counter', Counter);
  services.set('live', runtime);
  services.set('live.runtime', runtime);

  return { app, runtime };
}

test('Counter renders a signed Live root and performs explicit actions', async () => {
  const { app, runtime } = createTestApp();

  const counter = await LiveTestCase.mount(
    app,
    'counter',
    {
      count: 5,
      step: 2,
      min: -100,
      max: 100,
      resetTo: 5,
    },
    { runtime },
  );

  assert.match(counter.html, /raw-snapshot=/);
  assert.match(counter.html, /raw-signature=/);
  counter.assertState({ count: 5, step: 2 });

  await counter.call('increment', [], {
    room: 'examples.live-counter',
  });
  counter.assertOk().assertState({ count: 7, step: 2 });

  await counter.call('decrement', [], {
    room: 'examples.live-counter',
  });
  counter.assertState({ count: 5 });

  await counter.call('add', [5], {
    room: 'examples.live-counter',
  });
  counter.assertState({ count: 10 });

  await counter.call('setStep', [], {
    room: 'examples.live-counter',
    sync: { step: '3' },
  });
  counter.assertState({ step: 3 });

  await counter.call('increment', [], {
    room: 'examples.live-counter',
  });
  counter.assertState({ count: 13, step: 3 });

  await counter.call('reset', [], {
    room: 'examples.live-counter',
  });
  counter.assertState({ count: 5 });
});

test('Counter rejects an unexposed method', async () => {
  const { app, runtime } = createTestApp();
  const counter = await LiveTestCase.mount(app, 'counter', {}, { runtime });

  await counter.call('destroy', [], {
    room: 'examples.live-counter',
  });

  const ack = counter.connection.last('ack')?.[1];
  assert.equal(ack?.code, 'LIVE_ACTION_NOT_EXPOSED');
});
