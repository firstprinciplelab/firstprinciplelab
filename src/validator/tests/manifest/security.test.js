'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const api = require('../../index.cjs');

test('browser manifest redacts database arguments and sensitive metadata', async (t) => {
  const manager = new api.ValidatorManager({ profile: 'strict' });
  t.after(() => manager.close());
  const manifests = new api.ValidatorManifestManager({ manager, root: process.cwd() });
  manifests.register('users.register', {
    email: api.Rule.string().required().email().unique('users', 'email').meta({ privateSource: '/secret/file.js', label: 'Email' }),
    password: api.Rule.string().required().minLength(12).sensitive().meta({ tokenName: 'never-disclose' }),
  });
  const manifest = manifests.build({ target: 'browser', generatedAt: '2026-08-08T00:00:00.000Z' });
  const serialized = JSON.stringify(manifest);
  assert.doesNotMatch(serialized, /never-disclose|\/secret\/file\.js|"users"/);
  const unique = manifest.schemas[0].fields.find((field) => field.field === 'email').operations.find((op) => op.name === 'unique');
  assert.equal(unique.deferred, true);
  assert.deepEqual(unique.args, []);
  const validation = new api.ValidatorManifestValidator().validate(manifest);
  assert.equal(validation.ok, true);
});

test('manifest integrity detects mutation and byte limits', async (t) => {
  const manager = new api.ValidatorManager({ profile: 'strict' });
  t.after(() => manager.close());
  const compiler = new api.ValidatorManifestCompiler({ manager, maxBytes: 1024 * 1024 });
  const manifest = compiler.compileSchema('simple', { name: 'required|string' }, { generatedAt: '2026-08-08T00:00:00.000Z' });
  const validator = new api.ValidatorManifestValidator();
  assert.equal(validator.validate(manifest).ok, true);
  assert.equal(validator.validate({ ...manifest, id: 'tampered' }).ok, false);
});
