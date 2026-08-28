'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import Compiler from '../../app/Technologies/RawNode/Workflow/Runtime/RawNodeReleaseProjectionCompiler.js';
import definition from '../../app/Technologies/RawNode/Workflow/Definitions/RawNodeReleaseEvidenceApprovalWorkflowV1.js';
import { REQUIRED_RELEASE_REVIEWS } from '../../app/Technologies/RawNode/Workflow/Runtime/RawNodeReleaseRequirementEvaluator.js';

test('release projection requires complete workflow proof', () => {
  const compiler = new Compiler({ secret: 'test-release-projection-secret-000000000000' });
  const instance = {
    id: 'wf-release', state: 'RELEASED', subjectType: 'rawnode-release',
    subjectId: 'rn-release-test', subjectRevision: 'r1', subjectFingerprint: 'subject-fingerprint',
    definitionFingerprint: definition.fingerprint,
  };
  const subject = {
    id: 'rn-release-test', revisionId: 'r1', fingerprint: 'subject-fingerprint', approvalReady: true,
    version: '1.0.0', title: 'RawNode 1.0.0', summary: 'Test', canonicalPath: '/technologies/rawnode/releases/1.0.0',
    sourceRevision: 'git:abc', buildIdentity: 'build:test', includedScope: ['core'], excludedScope: [],
    compatibilityStatus: 'approved', compatibilityProfiles: ['production'], migrationRequired: false,
    securityEvidenceIds: ['security'], correctnessEvidenceIds: ['correctness'], benchmarkMethodologyIds: ['method'],
    benchmarkResultIds: ['result'], approvedProductionValidationIds: ['production'], rollbackStatus: 'tested',
    rollbackProcedure: 'Restore prior artifact.', limitations: ['Scoped test'],
  };
  const reviews = REQUIRED_RELEASE_REVIEWS.map((stage) => ({ stage, outcome: 'approved', subjectRevision: 'r1' }));
  const snapshot = {
    reviews,
    approvals: [{ kind: 'rawnode-release', outcome: 'approved', subjectRevision: 'r1', actorId: 'approver', createdAt: '2026-08-28T00:00:00.000Z' }],
    decisions: [{ kind: 'rawnode-release-issued', outcome: 'approved', subjectRevision: 'r1' }],
    transitions: [{ transitionId: 'release', to: 'RELEASED', actorId: 'releaser', occurredAt: '2026-08-28T00:01:00.000Z' }],
    audit: [{ hash: 'audit-head' }],
  };
  const projection = compiler.compile({ instance, definition, subject, snapshot });
  assert.equal(projection.version, '1.0.0');
  assert.match(projection.fingerprint, /^[a-f0-9]{64}$/);
  assert.match(projection.signature, /^[a-f0-9]{64}$/);
});
