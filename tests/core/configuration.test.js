'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { SessionConfiguration } from '../../index.js';

test('profiles normalize and freeze all plain configuration branches', () => {
  const config = new SessionConfiguration({ profile: 'production', secret: 'x'.repeat(64) });
  assert.equal(config.get('token.writeVersion'), 3);
  assert.equal(config.get('record.internalStorage'), 'sidecar');
  assert.equal(config.get('csrf.allowQuery'), false);
  assert.equal(Object.isFrozen(config.value), true);
  assert.equal(Object.isFrozen(config.value.commit), true);
  assert.throws(() => { config.value.commit.maxPasses = 99; }, TypeError);
});

test('legacy options normalize without changing their accepted names', () => {
  const config = new SessionConfiguration({ profile: 'compat', ttlSeconds: 10, cookie: { sameSite: 'Strict' }, metrics: { historyLimit: 5 } });
  assert.equal(config.get('ttlMs'), 10_000);
  assert.equal(config.get('cookieOptions.sameSite'), 'Strict');
  assert.equal(config.get('observability.historyLimit'), 5);
});

test('invalid enum and range values fail at boot', () => {
  assert.throws(() => new SessionConfiguration({ profile: 'unknown' }), (error) => error?.code === 'SESSION_PROFILE_INVALID');
  assert.throws(() => new SessionConfiguration({ conflict: 'silently-clobber' }), (error) => error?.code === 'SESSION_CONFLICT_MODE_INVALID');
  assert.throws(() => new SessionConfiguration({ serializer: { maxSessionBytes: 0 } }), (error) => error?.code === 'SESSION_CONFIGURATION_RANGE');
  assert.throws(() => new SessionConfiguration({ cookieOptions: { sameSite: 'None', secure: false } }), (error) => error?.code === 'SESSION_COOKIE_SAMESITE_SECURE');
});


test('configuration exposes immutable DX helpers without changing snapshots', () => {
  const configuration = new SessionConfiguration({ profile: 'enterprise', driver: 'memory' });
  assert.equal(configuration.profile, 'enterprise');
  assert.equal(configuration.production, false);
  assert.equal(configuration.has('serializer.maxSessionBytes'), true);
  assert.equal(configuration.has('missing.path'), false);
  assert.equal(configuration.diagnostics().frozen, true);
  assert.equal(SessionConfiguration.normalize(configuration), configuration.value);
});
