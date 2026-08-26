'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as Session from '../../index.js';

const manifest = JSON.parse(await readFile(new URL('../../contracts/v1-public-manifest.json', import.meta.url), 'utf8'));

test('all V1 exports remain available', () => {
  for (const name of manifest.exports) assert.ok(name in Session, `missing legacy export: ${name}`);
  assert.equal(Session.default, Session.createSessionMiddleware);
  assert.equal(Session.session, Session.createSessionMiddleware);
  assert.equal(Session.csrf, Session.createCsrfMiddleware);
  assert.equal(Session.Store, Session.NativeStore);
});

test('all V1 public prototype methods remain available', () => {
  for (const [name, methods] of Object.entries(manifest.classes)) {
    const value = Session[name];
    if (typeof value !== 'function') continue;
    for (const method of methods) {
      const descriptor = Object.getOwnPropertyDescriptor(value.prototype, method);
      assert.ok(descriptor || typeof value.prototype[method] === 'function', `${name}.${method} is missing`);
    }
  }
});

test('enterprise additions are exported without replacing the legacy surface', () => {
  for (const name of [
    'SessionConfiguration', 'SessionCommitCoordinator', 'SessionCommitQueue',
    'SessionStoreManager', 'RedisSessionRegistry', 'MongoSessionRegistry',
    'SessionRevocationService', 'SessionDiagnostics', 'SessionHealth',
    'SessionFlightRecorder', 'SessionServiceProvider', 'SessionRequestHarness',
    'SessionFacade', 'SessionContextStorage',
  ]) assert.equal(typeof Session[name], 'function', `${name} must be exported`);
});
