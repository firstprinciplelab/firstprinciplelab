import test from 'node:test';
import assert from 'node:assert/strict';
import { run as run0 } from './example-54-standalone-cli.mjs';
import { run as run1 } from './example-55-framework-storage-commands.mjs';

test('22-console examples execute successfully', async () => {
  const result0 = await run0();
  assert.equal(result0.ok, true);
  const result1 = await run1();
  assert.equal(result1.ok, true);
});
