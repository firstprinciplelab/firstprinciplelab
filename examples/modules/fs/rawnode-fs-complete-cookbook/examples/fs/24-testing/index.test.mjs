import test from 'node:test';
import assert from 'node:assert/strict';
import { run as run0 } from './example-58-memory-tests.mjs';
import { run as run1 } from './example-59-temporary-local-tests.mjs';
import { run as run2 } from './example-60-driver-conformance.mjs';
import { run as run3 } from './example-61-graceful-shutdown.mjs';

test('24-testing examples execute successfully', async () => {
  const result0 = await run0();
  assert.equal(result0.ok, true);
  const result1 = await run1();
  assert.equal(result1.ok, true);
  const result2 = await run2();
  assert.equal(result2.ok, true);
  const result3 = await run3();
  assert.equal(result3.ok, true);
});
