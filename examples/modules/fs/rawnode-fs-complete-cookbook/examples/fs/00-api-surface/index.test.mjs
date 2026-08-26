  import test from 'node:test';
  import assert from 'node:assert/strict';
  import { run as run0 } from './example-01-public-api.mjs';

  test('00-api-surface examples execute successfully', async () => {
    const result0 = await run0();
assert.equal(result0.ok, true);
  });
