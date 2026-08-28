'use strict';

import assert from 'node:assert/strict';
import test from 'node:test';
import CommissioningReport from '../../app/Identity/Commissioning/CommissioningReport.js';

test('commissioning report accepts only when required checks pass', () => {
  const accepted = new CommissioningReport();
  accepted.pass('one', 'One', 'ok');
  accepted.complete();

  assert.equal(accepted.accepted, true);
  assert.match(accepted.fingerprint, /^[a-f0-9]{64}$/);

  const rejected = new CommissioningReport();
  rejected.fail('one', 'One', 'failed');
  rejected.complete();

  assert.equal(rejected.accepted, false);
  assert.deepEqual(rejected.summary().requiredFailures, ['one']);
});

test('optional blocked checks do not reject commissioning', () => {
  const report = new CommissioningReport();
  report.pass('required', 'Required', 'ok');
  report.blocked('optional', 'Optional', 'not configured', null, false);
  report.complete();

  assert.equal(report.accepted, true);
});
