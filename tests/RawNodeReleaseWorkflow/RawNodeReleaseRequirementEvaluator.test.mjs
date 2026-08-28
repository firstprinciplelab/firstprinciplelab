'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import Evaluator from '../../app/Technologies/RawNode/Workflow/Runtime/RawNodeReleaseRequirementEvaluator.js';

const evaluator = new Evaluator();

test('release evidence requirements fail closed when evidence is absent', () => {
  const result = evaluator.evaluate([
    'release.source-revision.frozen',
    'benchmark.results.present',
    'production.validation.approved',
    'release.rollback.documented',
  ], { subject: {}, snapshot: {}, instance: {} });
  assert.equal(result.ok, false);
  assert.equal(result.failures.length, 4);
});

test('release evidence requirements accept a complete scoped subject', () => {
  const subject = {
    sourceRevisionFrozen: true,
    benchmarkResultIds: ['benchmark-1'],
    approvedProductionValidationIds: ['production-1'],
    rollbackDocumented: true,
  };
  const result = evaluator.evaluate([
    'release.source-revision.frozen',
    'benchmark.results.present',
    'production.validation.approved',
    'release.rollback.documented',
  ], { subject, snapshot: {}, instance: {} });
  assert.equal(result.ok, true);
});
