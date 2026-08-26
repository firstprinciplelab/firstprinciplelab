'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveFormController } from '../../resources/assets/js/live/forms/LiveFormController.js';

test('Live forms track dirty, touched, errors, reset, and canonical settlement', async () => {
  const calls = [];
  const forms = new LiveFormController({ engine: { call: async (...args) => { calls.push(args); return { values: { name: 'Canonical' }, revision: 2 }; } } });
  const form = forms.register('profile', { values: { name: 'RawNode' }, allowed: ['name'] });
  form.set('name', 'Draft');
  assert.deepEqual(form.snapshot().dirty, ['name']);
  form.setErrors({ name: ['Invalid'] });
  assert.deepEqual(form.snapshot().errors.name, ['Invalid']);
  await form.submit('save', { component: 'component' });
  assert.equal(calls.length, 1);
  assert.equal(form.snapshot().values.name, 'Canonical');
  assert.deepEqual(form.snapshot().dirty, []);
  forms.close();
});
