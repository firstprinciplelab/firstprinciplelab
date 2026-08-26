import test from 'node:test';
import assert from 'node:assert/strict';
import { run as run0 } from './example-05-input-types.mjs';
import { run as run1 } from './example-06-stream-first-reading.mjs';
import { run as run2 } from './example-07-bounded-convenience-reads.mjs';
import { run as run3 } from './example-15-range-reads.mjs';
import { run as run4 } from './example-30-large-file-upload.mjs';
import { run as run5 } from './example-36-deadlines-cancellation.mjs';

test('04-streaming examples execute successfully', async () => {
  const result0 = await run0();
  assert.equal(result0.ok, true);
  const result1 = await run1();
  assert.equal(result1.ok, true);
  const result2 = await run2();
  assert.equal(result2.ok, true);
  const result3 = await run3();
  assert.equal(result3.ok, true);
  const result4 = await run4();
  assert.equal(result4.ok, true);
  const result5 = await run5();
  assert.equal(result5.ok, true);
});
