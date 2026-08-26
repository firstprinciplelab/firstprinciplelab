  import test from 'node:test';
  import assert from 'node:assert/strict';
  import { run as run0 } from './example-03-memory-capacity.mjs';

  test('02-memory examples execute successfully', async () => {
    const result0 = await run0();
assert.equal(result0.ok, true);
  });
