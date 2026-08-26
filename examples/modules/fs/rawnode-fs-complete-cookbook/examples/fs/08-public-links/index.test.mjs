import test from 'node:test';
import assert from 'node:assert/strict';
import { run as run0 } from './example-24-public-storage-link.mjs';

test('08-public-links examples execute successfully', async () => {
  const result0 = await run0();
  assert.equal(result0.ok, true);
});
