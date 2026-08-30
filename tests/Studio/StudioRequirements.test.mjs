import test from 'node:test';
import assert from 'node:assert/strict';
import StudioRequirementEvaluator from '../../app/Studio/Runtime/StudioRequirementEvaluator.js';

test('Studio requirements fail closed when required evidence is absent', async () => {
  const evaluator = new StudioRequirementEvaluator();
  const result = await evaluator.evaluate({
    transitionId: 'approve_architecture',
    records: [{ type: 'REQUIREMENT' }],
  });
  assert.equal(result.ok, false);
  assert.deepEqual(result.missing, ['ARCHITECTURE_DECISION']);
});

test('Studio requirements accept the exact required record type', async () => {
  const evaluator = new StudioRequirementEvaluator();
  const result = await evaluator.evaluate({
    transitionId: 'approve_architecture',
    records: [{ type: 'ARCHITECTURE_DECISION' }],
  });
  assert.equal(result.ok, true);
});
