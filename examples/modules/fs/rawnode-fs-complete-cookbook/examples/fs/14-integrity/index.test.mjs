    import test from 'node:test';
    import assert from 'node:assert/strict';
    import { run as run0 } from './example-17-conditional-writes.mjs';
import { run as run1 } from './example-18-integrity-verification.mjs';

    test('14-integrity examples execute successfully', async () => {
      const result0 = await run0();
  assert.equal(result0.ok, true);
  const result1 = await run1();
  assert.equal(result1.ok, true);
    });
