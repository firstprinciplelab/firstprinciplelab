'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Phone = require('../../index.cjs');
const { RecordingProvider, phoneOptions } = require('../helpers.cjs');

test('strict scheduling delegates to the queue and the worker later dispatches the message', async () => {
  const gateway = new RecordingProvider({ name: 'gateway' });
  const phone = new Phone(phoneOptions(gateway, {
    profile: 'strict',
    queue: { enabled: true, autoStart: false, concurrency: 1, pollIntervalMs: 1, maxItems: 100 },
  }));
  try {
    const queued = await phone.sendDetailed({
      to: '+15551234567',
      message: 'later',
      scheduleTime: Date.now() + 10,
    });
    assert.equal(queued.queued, true);
    assert.equal(gateway.calls.length, 0);

    await new Promise((resolve) => setTimeout(resolve, 20));
    const dispatched = await phone.manager.worker.runOnce();
    assert.equal(dispatched, 1);
    assert.equal(gateway.calls.length, 1);
    assert.equal(gateway.calls[0].message.text, 'later');
  } finally {
    await phone.close();
  }
});
