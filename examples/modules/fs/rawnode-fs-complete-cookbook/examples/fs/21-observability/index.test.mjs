import test from 'node:test';
import assert from 'node:assert/strict';
import { run as run0 } from './example-35-operation-context.mjs';
import { run as run1 } from './example-37-admission-control.mjs';
import { run as run2 } from './example-49-audit.mjs';
import { run as run3 } from './example-50-events.mjs';
import { run as run4 } from './example-51-metrics.mjs';
import { run as run5 } from './example-52-health-readiness.mjs';
import { run as run6 } from './example-53-execution-snapshot.mjs';

test('21-observability examples execute successfully', async () => {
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
});
