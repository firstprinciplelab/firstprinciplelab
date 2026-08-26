'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createSnapshot, signSnapshot, verifySnapshot, signChecksum, verifyChecksum } from '../../src/security/checksum.js';
import { sanitizeSync, deepSetSafe, sanitizeRoomName } from '../../src/security/payload.js';

test('signed snapshots verify and legacy checksums remain compatible', () => {
  const secret = 'test-secret';
  const snapshot = createSnapshot({ componentName: 'counter', data: { count: 1 }, allowedActions: ['increment'] });
  const signature = signSnapshot({ secret, snapshot });
  assert.equal(verifySnapshot({ secret, snapshot, signature, componentName: 'counter' }).ok, true);
  assert.equal(verifySnapshot({ secret, snapshot: { ...snapshot, data: { count: 2 } }, signature, componentName: 'counter' }).ok, false);

  const checksum = signChecksum({ secret, componentName: 'counter', data: { count: 1 } });
  assert.equal(verifyChecksum({ secret, componentName: 'counter', data: { count: 1 }, checksum }), true);
});

test('sync sanitizer rejects prototype pollution and preserves safe paths', () => {
  assert.throws(() => sanitizeSync({ '__proto__.polluted': true }, { allow: ['form.*'] }), /Unsafe sync path/);

  const clean = sanitizeSync({ 'form.title': 'Hello' }, { allow: ['form.*'] });
  const state = {};
  deepSetSafe(state, 'form.title', clean['form.title']);
  assert.equal(state.form.title, 'Hello');
  assert.equal({}.polluted, undefined);
});

test('room names are constrained', () => {
  assert.equal(sanitizeRoomName('tenant.123.chat'), 'tenant.123.chat');
  assert.throws(() => sanitizeRoomName('../escape', { required: true }), /Invalid room/i);
});
