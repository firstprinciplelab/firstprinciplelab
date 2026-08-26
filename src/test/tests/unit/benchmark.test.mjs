'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { benchmark } from '../../src/cli/commands/bench.mjs';

test('benchmark executes and reports the declared operation counts with an optimizer guard', async () => {
  const result = await benchmark({ warmup: 1, samples: 2 });

  assert.equal(result.schemaVersion, 1);
  assert.match(result.methodology.optimizerGuard, /checksum/i);
  assert.equal(Number.isInteger(result.verification.sink), true);
  assert.notEqual(result.verification.sink, 0);

  assert.deepEqual(
    result.results.map(({ name, iterations }) => [name, iterations]),
    [
      ['toBe assertion', 50_000],
      ['snapshot serialization', 1_000],
      ['glob matching', 100_000],
    ],
  );

  assert.ok(result.results.every((entry) => entry.medianMs > 0));
  assert.ok(result.results.every((entry) => entry.opsPerSecond > 0));
});
