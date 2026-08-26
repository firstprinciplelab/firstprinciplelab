'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import Register from '../../app/Live/Auth/Register.js';

function componentWith(service) {
  const app = {
    resolve(key) {
      if (key === 'registration.service') return service;
      return null;
    },
  };
  return new Register({ app, name: 'auth-register', cid: 'register-test' });
}

test('Live Register binds synchronized state, submits once, clears credentials, and emits a safe event', async () => {
  let payload = null;
  const service = {
    async register(input) {
      payload = { ...input };
      return {
        ok: true,
        user: {
          id: 'user-1', name: 'Ada Lovelace', username: 'ada', email: 'ada@example.com', status: 'active',
        },
      };
    },
  };
  const component = componentWith(service);
  await component.mount({ loginUrl: '/login' });
  component.applySync({
    'form.data.first_name': 'Ada',
    'form.data.last_name': 'Lovelace',
    'form.data.username': 'ada',
    'form.data.email': 'ada@example.com',
    'form.data.password': 'StrongPassword9',
    'form.data.password_confirmation': 'StrongPassword9',
    'form.data.terms': true,
  });

  assert.equal(await component.register(), true);
  assert.equal(payload.email, 'ada@example.com');
  assert.equal(component.state.form.data.password, '');
  assert.equal(component.state.form.data.password_confirmation, '');
  assert.equal(component.state.completed, true);
  const events = component.takeBrowserEvents();
  assert.equal(events[0].event, 'auth:registered');
  assert.equal(JSON.stringify(events).includes('StrongPassword9'), false);
});

test('Live Register maps field errors and still removes credentials from response state', async () => {
  const component = componentWith({
    async register() {
      throw Object.assign(new Error('invalid'), {
        code: 'REGISTRATION_VALIDATION_FAILED',
        status: 422,
        fieldErrors: { email: 'The email is invalid.' },
      });
    },
  });
  await component.mount();
  component.applySync({
    'form.data.email': 'invalid',
    'form.data.password': 'SecretPassword9',
    'form.data.password_confirmation': 'SecretPassword9',
  });

  assert.equal(await component.register(), false);
  assert.equal(component.state.form.errors.email, 'The email is invalid.');
  assert.equal(component.errors().email, 'The email is invalid.');
  assert.equal(component.state.form.data.password, '');
  assert.equal(component.state.form.data.password_confirmation, '');
});
