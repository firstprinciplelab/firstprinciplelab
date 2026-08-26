import test from 'node:test';
import assert from 'node:assert/strict';
import { run as run0 } from './example-31-same-driver-copy.mjs';
import { run as run1 } from './example-32-cross-driver-copy.mjs';
import { run as run2 } from './example-33-partial-move.mjs';

test('18-transfer examples execute successfully', async () => {
  const result0 = await run0();
  assert.equal(result0.ok, true);
  const result1 = await run1();
  assert.equal(result1.ok, true);
  const result2 = await run2();
  assert.equal(result2.ok, true);
});
