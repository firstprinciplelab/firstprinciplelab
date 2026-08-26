import test from 'node:test';
import assert from 'node:assert/strict';
import { run as run0 } from './example-29-multipart-upload.mjs';

test('17-multipart examples execute successfully', async () => {
  const result0 = await run0();
  assert.equal(result0.ok, true);
});
