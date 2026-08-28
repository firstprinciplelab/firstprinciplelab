'use strict';

import assert from 'node:assert/strict';
import test from 'node:test';
import CommissioningReport from '../../app/Identity/Commissioning/CommissioningReport.js';
import ConfigurationProbe from '../../app/Identity/Commissioning/ConfigurationProbe.js';

test('production configuration rejects memory persistence and reused secrets', async () => {
  const previous = { ...process.env };

  try {
    process.env.NODE_ENV = 'production';
    process.env.FPL_IDENTITY_DRIVER = 'memory';
    process.env.WORKFLOW_DRIVER = 'memory';
    process.env.FPL_REQUIRE_RAWNODE_HASH = 'true';
    process.env.FPL_REQUIRE_RAWNODE_AUTH = 'true';
    process.env.FPL_REQUIRE_RAWNODE_ACCESS = 'true';
    process.env.FPL_IDENTITY_CSRF_SECRET = 'x'.repeat(40);
    process.env.WORKFLOW_CSRF_SECRET = 'x'.repeat(40);
    process.env.FPL_PUBLIC_PROJECTION_SECRET = 'y'.repeat(40);
    process.env.SECURITY_AUDIT_CHAIN_KEY = 'z'.repeat(40);

    const report = new CommissioningReport();
    await new ConfigurationProbe({
      configuration: {
        requireRawMongo: true,
        requireProductionEnvironment: true,
        acceptedEnvironments: ['production'],
        secretMinimumBytes: 32,
      },
    }).run({ report });

    report.complete();
    assert.equal(report.accepted, false);
    assert.equal(report.checks[0].status, 'FAIL');
  } finally {
    for (const key of Object.keys(process.env)) {
      if (!Object.hasOwn(previous, key)) delete process.env[key];
    }
    Object.assign(process.env, previous);
  }
});
