'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { Facade } from '../../src/support/Facade.js';
import { Auth } from '../../src/support/Facades/Auth.js';
import { createSupportTestApplication } from '../../src/support/testing/index.js';

test('facade preserves static forwarding and application context isolation', async () => {
  const first = createSupportTestApplication({ auth: { id: 'first', user() { return this.id; } } });
  const second = createSupportTestApplication({ auth: { id: 'second', user() { return this.id; } } });
  await Promise.all([first.manager.start(), second.manager.start()]);
  try {
    const values = await Promise.all([
      Facade.runWithApplication(first.app, async () => {
        await Promise.resolve();
        return Auth.user();
      }),
      Facade.runWithApplication(second.app, async () => {
        await Promise.resolve();
        return Auth.user();
      }),
    ]);
    assert.deepEqual(values, ['first', 'second']);
    assert.equal(Auth.then, undefined);
    assert.equal(await Promise.resolve(Auth), Auth);
  } finally {
    await first.manager.close();
    await second.manager.close();
    Facade.clearApplication(first.app);
    Facade.clearApplication(second.app);
  }
});

test('facade fakes and spies are context-local', async () => {
  const fixture = createSupportTestApplication({ auth: { id: 'real', user() { return this.id; } } });
  await fixture.manager.start();
  try {
    const result = await Facade.runWithApplication(fixture.app, async () => {
      const spy = Auth.spy();
      spy.id = 'fake';
      assert.equal(Auth.user(), 'fake');
      assert.equal(spy.callCount('user'), 1);
      assert.equal(Auth.isFake(), true);
      Auth.restore();
      return Auth.user();
    });
    assert.equal(result, 'real');
  } finally {
    await fixture.manager.close();
    Facade.clearApplication(fixture.app);
  }
});
