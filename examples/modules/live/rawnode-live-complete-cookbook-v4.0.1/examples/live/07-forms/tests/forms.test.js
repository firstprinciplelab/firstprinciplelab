'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { form } from '#live';
import { LiveFormController } from '#rawnode-live/browser';

test('server LiveForm tracks values, errors, touched and dirty state', () => {
  const contact = form({ email: '' }).rules({ email: 'required|email' }).submit('submit');
  contact.set('email', 'bad');
  assert.equal(contact.validate(), false);
  assert.equal(contact.errors.email, 'email must be a valid email.');
  assert.equal(contact.toJSON().dirty.email, true);
  contact.reset();
  assert.deepEqual(contact.toJSON().errors, {});
});

test('browser form controller sets, resets and disposes forms through its snapshot API', () => {
  const controller = new LiveFormController({ engine: { call: async () => ({ ok: true }) } });
  const api = controller.register('profile', { componentId: 'c1', values: { name: 'Ada' }, allowed: ['name'] });
  api.set('name', 'Grace');
  assert.equal(api.snapshot().values.name, 'Grace');
  assert.equal(api.snapshot().dirty.includes('name'), true);
  api.reset();
  assert.equal(api.snapshot().values.name, 'Ada');
  assert.equal(api.cancel(), false);
  controller.close();
  assert.deepEqual(controller.snapshot(), []);
});
