'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveLiveAction } from '#live';
import ValidatedProfile from '../app/Http/Live/ValidatedProfile.js';
import { FakeApp } from '#cookbook-tests/FakeApp.js';
test('action validator rejects invalid profile and accepts valid profile', async () => {
  const component = new ValidatedProfile({ app: new FakeApp() }); await component.mount();
  const { definition } = resolveLiveAction(component, 'save', { strict: true });
  assert.equal(await definition.validator([{ name: 'Ada', email: 'ada@example.test' }], { app: component.app }), true);
  assert.equal(await definition.validator([{ name: 'Ada', email: 'bad' }], { app: component.app }), false);
});
