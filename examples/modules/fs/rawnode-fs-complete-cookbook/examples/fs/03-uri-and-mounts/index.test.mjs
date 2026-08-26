    import test from 'node:test';
    import assert from 'node:assert/strict';
    import { run as run0 } from './example-04-uri-resolution.mjs';
import { run as run1 } from './example-14-cursor-listing.mjs';
import { run as run2 } from './example-16-capability-inspection.mjs';

    test('03-uri-and-mounts examples execute successfully', async () => {
      const result0 = await run0();
  assert.equal(result0.ok, true);
  const result1 = await run1();
  assert.equal(result1.ok, true);
  const result2 = await run2();
  assert.equal(result2.ok, true);
    });
