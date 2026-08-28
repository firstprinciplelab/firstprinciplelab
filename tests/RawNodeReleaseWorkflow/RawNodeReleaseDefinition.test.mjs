'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import definition from '../../app/Technologies/RawNode/Workflow/Definitions/RawNodeReleaseEvidenceApprovalWorkflowV1.js';

test('RawNode release workflow preserves all evidence-review stages', () => {
  assert.equal(definition.key(), 'rawnode-release-evidence-approval@1.0.0');
  for (const state of [
    'SCOPE_REVIEW', 'COMPATIBILITY_REVIEW', 'SECURITY_REVIEW',
    'CORRECTNESS_REVIEW', 'BENCHMARK_METHODOLOGY_REVIEW',
    'BENCHMARK_RESULT_REVIEW', 'PRODUCTION_VALIDATION_REVIEW',
    'ROLLBACK_REVIEW', 'RELEASE_APPROVED', 'RELEASED',
  ]) assert.ok(definition.state(state), state);
  assert.equal(definition.transition('release').to, 'RELEASED');
  assert.equal(definition.transition('approve_release').effect.approval, 'rawnode-release');
  assert.equal(definition.transition('release').effect.projection, 'rawnode-release-public');
});
