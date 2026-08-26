'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateMailConfig } = require('../../src/submodules/enterprise');

test('config validator redacts and fails production hardcoded secrets', () => {
  const result = validateMailConfig({ drivers: { mailgun: { apiKey: 'cd70cecd9aaafced4e3380f61d1ed767' } } }, { production: true });
  assert.equal(result.ok, false);
  assert.equal(result.safeConfig.drivers.mailgun.apiKey, '[redacted]');
  assert.ok(result.errors.some((e) => e.code === 'MAIL_SECRET_HARDCODED'));
});

test('config validator accepts env-shaped empty config', () => {
  const result = validateMailConfig({ drivers: { mailgun: { apiKey: '', domain: '' } } }, { production: false });
  assert.equal(result.ok, true);
});
