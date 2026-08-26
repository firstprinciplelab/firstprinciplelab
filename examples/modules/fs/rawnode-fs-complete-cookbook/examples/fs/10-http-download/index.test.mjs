import test from 'node:test';
import assert from 'node:assert/strict';
import { run as run0 } from './example-26-private-download.mjs';

test('10-http-download examples execute successfully', async () => {
  const result0 = await run0();
  assert.equal(result0.ok, true);
});
