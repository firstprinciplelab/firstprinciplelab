
'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import MemoryOnboardingRepository from '../../app/Onboarding/Persistence/MemoryOnboardingRepository.js';
import ReviewerAssignmentPolicy from '../../app/Onboarding/Policies/ReviewerAssignmentPolicy.js';
import ConflictOfInterestPolicy from '../../app/Onboarding/Policies/ConflictOfInterestPolicy.js';
import ReviewerAssignmentService from '../../app/Onboarding/Services/ReviewerAssignmentService.js';
import ConflictDeclarationService from '../../app/Onboarding/Services/ConflictDeclarationService.js';
import WorkflowSeparationOfDutyGuard from '../../app/Onboarding/Services/WorkflowSeparationOfDutyGuard.js';

const membership = { id: 'membership-1', accountId: 'reviewer', organizationId: 'org', status: 'ACTIVE', roles: ['reviewer'], version: 1 };
const identity = { repository: { async findMembership() { return membership; } } };
const stepUp = { async assert() { return true; } };

test('assignment is revision-bound and a blocking conflict prevents review', async () => {
  const repository = new MemoryOnboardingRepository();
  const assignments = new ReviewerAssignmentService({ repository, identity, policy: new ReviewerAssignmentPolicy() });
  const policy = new ConflictOfInterestPolicy();
  const conflicts = new ConflictDeclarationService({ repository, policy }); conflicts.policy = policy;
  const guard = new WorkflowSeparationOfDutyGuard({ assignments, conflicts, stepUp, highRiskTransitions: [] });
  await assignments.assign({ organizationId: 'org', domain: 'publication', workflowInstanceId: 'wf', subjectId: 'subject', subjectRevision: 'r1', currentSubjectRevision: 'r1', reviewRole: 'reviewer', reviewerAccountId: 'reviewer', reviewerMembershipId: 'membership-1' }, { id: 'owner' });
  const actor = { id: 'reviewer', organizationId: 'org', sessionId: 's' };
  assert.ok(await guard.assert({ workflowInstanceId: 'wf', subjectId: 'subject', subjectRevision: 'r1', reviewRole: 'reviewer', transition: 'review' }, actor));
  await conflicts.declare({ organizationId: 'org', workflowInstanceId: 'wf', subjectRevision: 'r1', reviewerAccountId: 'reviewer', status: 'POTENTIAL' }, actor);
  await assert.rejects(() => guard.assert({ workflowInstanceId: 'wf', subjectId: 'subject', subjectRevision: 'r1', reviewRole: 'reviewer', transition: 'review' }, actor));
});
