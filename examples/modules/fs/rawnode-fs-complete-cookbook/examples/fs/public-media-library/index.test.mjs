import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from './run.mjs';

test('complete public media library boots and shuts down', async () => {
  const result = await run();
  assert.equal(result.ok, true);
  assert.equal(result.application, 'public-media-library');
});
