  import test from 'node:test';
  import assert from 'node:assert/strict';
  import { run as run0 } from './example-02-local-quick-start.mjs';

  test('01-local-quick-start examples execute successfully', async () => {
    const result0 = await run0();
assert.equal(result0.ok, true);
  });
