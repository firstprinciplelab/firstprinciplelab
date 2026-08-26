'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateHashConfig, assertHashConfig } from '../../config/validate.js';

test('configuration validation rejects unsafe production settings and redacts secrets', () => {
  const result = validateHashConfig({
    profile: 'testing',
    pepper: 'do-not-print-me',
    execution: { mode: 'broken', scheduler: { concurrency: 1, maxActivePerTenant: 2 } },
  }, { production: true });
  assert.equal(result.ok, false);
  assert.equal(result.safeConfig.pepper, '[redacted]');
  assert.ok(result.errors.some((entry) => entry.code === 'HASH_TEST_PROFILE_IN_PRODUCTION'));
  assert.ok(result.errors.some((entry) => entry.code === 'HASH_EXECUTION_MODE_INVALID'));
  assert.throws(() => assertHashConfig({ profile: 'testing' }, { production: true }), { code: 'HASH_CONFIGURATION_INVALID' });
});

test('configuration validation warns rather than breaking a valid unpeppered production profile', () => {
  const result = validateHashConfig({ profile: 'balanced', execution: { mode: 'native' } }, { production: true });
  assert.equal(result.ok, true);
  assert.ok(result.warnings.some((entry) => entry.code === 'HASH_PEPPER_NOT_CONFIGURED'));
});
