'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import { createColors } from '../../src/foundation/createColors.js';
import { BenchmarkCommand } from '../../src/console/commands/BenchmarkCommand.js';

test('benchmark reports repeatable methodology and the complete managed hot-path matrix', async () => {
  const colors = createColors({ profile: 'safe', forcedLevel: 1, legacy: false });
  try {
    const report = await new BenchmarkCommand(colors).handle({
      iterations: 1_000,
      rounds: 1,
      warmup: 100,
    });

    assert.equal(report.schemaVersion, 2);
    assert.equal(report.methodology.iterations, 1_000);
    assert.equal(report.methodology.rounds, 1);
    assert.equal(report.methodology.warmupIterations, 100);
    assert.ok(report.results.length >= 12);
    assert.ok(report.results.some((entry) => entry.label === 'compiled-style-level-3'));
    assert.ok(report.results.some((entry) => entry.label === 'structured-ansi-render-level-1'));
    assert.ok(report.results.some((entry) => entry.label === 'visible-length-unicode'));
    assert.ok(report.results.every((entry) => entry.operationsPerSecond > 0));
  } finally {
    await colors.dispose();
  }
});
