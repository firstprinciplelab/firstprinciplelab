'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { runFaultLab } from './fixtures/fault-lab/multi-node.mjs';

test('process-level fault lab preserves semantic guarantees across nodes', async () => {
  const report = await runFaultLab();
  assert.equal(report.ok, true, JSON.stringify(report, null, 2));

  const crash = report.scenarios.processCrashFailover;
  assert.equal(crash.assertions.completedOnHealthyProcess, true);
  assert.equal(crash.assertions.logicalMessageIdentityStable, true);
  assert.equal(crash.assertions.attemptIdentityAdvanced, true);
  assert.equal(crash.assertions.failedEndpointEjected, true);

  const loss = report.scenarios.lostResponseDeduplication;
  assert.equal(loss.assertions.crossedProcessBoundary, true);
  assert.equal(loss.assertions.handlerExecutedExactlyOnce, true);
  assert.equal(loss.assertions.duplicateReturnedOriginalResult, true);
  assert.equal(loss.assertions.traceIdentityStable, true);
});
