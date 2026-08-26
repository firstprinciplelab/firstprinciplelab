import test from 'node:test';
import assert from 'node:assert/strict';
import { run as run0 } from './example-56-faker-export-rnfs.mjs';
import { run as run1 } from './example-57-faker-ecommerce-assets.mjs';

test('23-faker-fixtures examples execute successfully', async () => {
  const result0 = await run0();
  assert.equal(result0.ok, true);
  const result1 = await run1();
  assert.equal(result1.ok, true);
});
