'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import ResearchRequirementEvaluator from '../../app/Research/Runtime/ResearchRequirementEvaluator.js';

test('research requirements distinguish evidence and limitations', () => {
  const evaluator = new ResearchRequirementEvaluator();
  const subject = { evidenceCount: 1, limitations: ['bounded'], methodology: ['inspect'], supportedClaims: ['supported'], findingStatement: 'finding', questionId: 'q', question: 'question', investigationId: 'i' };
  assert.equal(evaluator.check('research.evidence.present', { subject }).ok, true);
  assert.equal(evaluator.check('research.limitations.documented', { subject }).ok, true);
  assert.equal(evaluator.check('research.evidence.present', { subject: { evidenceCount: 0 } }).ok, false);
});
