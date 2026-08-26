'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as Auth from '../index.js';

const manifest = JSON.parse(await readFile(new URL('./fixtures/v1-public-manifest.json', import.meta.url), 'utf8'));

test('preserves every v1 public export', () => {
  for (const name of manifest.exports) assert.ok(name in Auth, `missing legacy export ${name}`);
});

test('preserves fragile v1 prototype methods', () => {
  for (const [name, methods] of Object.entries(manifest.methods)) {
    const value = Auth[name];
    assert.equal(typeof value, 'function', `${name} is not a class/function`);
    for (const method of methods) assert.equal(typeof value.prototype?.[method], 'function', `${name}.${method} is missing`);
  }
});

test('adds the Identity Platform surface without replacing v1 names', () => {
  for (const name of ['IdentityPlatform', 'AuthPrincipal', 'AuthenticationResult', 'AuthConfiguration', 'CredentialBroker', 'AssuranceManager', 'AuthKeyCoordinator', 'PasskeyManager']) {
    assert.equal(typeof Auth[name], 'function', `missing identity export ${name}`);
  }
});
