'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveLiveAction, LiveActionDefinition } from '#live';
import PolicyActions from '../app/Http/Live/PolicyActions.js';
import { FakeApp } from '#cookbook-tests/FakeApp.js';
test('explicit actions reject private and unknown methods', () => {
  const component = new PolicyActions({ app: new FakeApp() });
  assert.equal(resolveLiveAction(component, 'publicPing', { strict: true }).name, 'publicPing');
  assert.throws(() => resolveLiveAction(component, 'secretPing', { strict: true }), /not exposed/i);
  assert.throws(() => resolveLiveAction(component, 'destroy', { strict: true }), /not exposed/i);
  const save = PolicyActions.actions.save;
  assert.equal(save instanceof LiveActionDefinition, true);
  assert.equal(save.requiresAuth, true);
  assert.equal(save.ability, 'live.component.update');
  assert.deepEqual(save.rate, { max: 10, windowMs: 60_000 });
});
