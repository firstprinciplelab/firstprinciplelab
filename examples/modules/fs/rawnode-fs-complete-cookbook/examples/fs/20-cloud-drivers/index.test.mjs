import test from 'node:test';
import assert from 'node:assert/strict';
import { run as run0 } from './example-41-local-production.mjs';
import { run as run1 } from './example-42-s3-driver.mjs';
import { run as run2 } from './example-43-s3-compatible-providers.mjs';
import { run as run3 } from './example-44-gcs-driver.mjs';
import { run as run4 } from './example-45-azure-blob.mjs';
import { run as run5 } from './example-46-webdav.mjs';
import { run as run6 } from './example-47-http-cdn-readonly.mjs';
import { run as run7 } from './example-48-network-policy.mjs';

test('20-cloud-drivers examples execute successfully', async () => {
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
  const result6 = await run6();
  assert.equal(result6.ok, true);
  const result7 = await run7();
  assert.equal(result7.ok, true);
});
