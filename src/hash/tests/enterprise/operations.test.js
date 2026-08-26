'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { HashManager, HashCalibrator, HashBenchmarker, HashMigrationPlanner } from '../../index.js';

test('calibration, benchmarking, and migration planning are policy-safe and secret-free', async () => {
  const manager = new HashManager({ profile: 'testing', production: false });
  try {
    const calibration = await new HashCalibrator(manager).scrypt({ targetMs: 1, minLn: 10, maxLn: 10, samples: 1 });
    assert.equal(calibration.algorithm, 'scrypt');
    assert.equal(calibration.recommendation.ln, 10);

    const benchmark = await new HashBenchmarker(manager).run({ iterations: 10, passwordRuns: 1, pbkdf2Iterations: 1 });
    assert.equal(benchmark.iterations, 10);
    assert.ok(benchmark.digest.operationsPerSecond > 0);
    assert.ok(benchmark.eventLoop.p99Ms >= 0);

    const current = await manager.make('secret');
    const legacy = '100000:32:sha256:73616c74:2c34ce1df23b838c5abf2a7f643c4371609d878ab2b9f5d16e7c2efef7162e9a';
    const plan = new HashMigrationPlanner(manager).plan([current, legacy, 'invalid']);
    assert.equal(plan.total, 3);
    assert.equal(plan.invalid, 1);
    assert.equal(plan.valid, 2);
    assert.ok(plan.upgradeCandidates >= 1);
    assert.doesNotMatch(JSON.stringify(plan), /secret|73616c74|2c34ce1d/i);
  } finally { await manager.dispose(); }
});
