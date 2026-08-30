
'use strict';

import CommissioningCheck, { CHECK_STATUS } from '../../Contracts/CommissioningCheck.js';
import { actorFromIdentity, identityForEmail, activeSession } from '../Support/actors.js';

export default class ReviewerGovernanceCheck extends CommissioningCheck {
  constructor() { super({ id: 'multi-actor.reviewer-governance', title: 'Reviewer assignment and conflict authority', modes: ['acceptance', 'offboarding'] }); }
  async run(context) {
    const target = context.config.target;
    if (!target.workflowInstanceId || !target.subjectRevision || !target.reviewRole || !target.transition) {
      return { status: CHECK_STATUS.BLOCKED, summary: 'Workflow instance, revision, review role, and transition are required.' };
    }
    const identity = context.acceptanceState?.get('reviewerIdentity') || await identityForEmail(context, context.config.reviewer.email);
    const membership = identity?.memberships?.find((entry) => entry.organizationId === context.config.organizationId && entry.status === 'ACTIVE');
    const session = identity?.account ? await activeSession(context, identity.account.id) : null;
    if (!identity || !membership) return { status: CHECK_STATUS.BLOCKED, summary: 'Reviewer identity or membership is unavailable.' };
    const actor = actorFromIdentity(context, identity, session);
    const assignment = await context.onboarding.assignments.activeFor({
      organizationId: context.config.organizationId,
      workflowInstanceId: target.workflowInstanceId,
      subjectRevision: target.subjectRevision,
      reviewerAccountId: actor.id,
      reviewRole: target.reviewRole,
      status: 'ACTIVE',
    });
    if (!assignment) return { status: CHECK_STATUS.BLOCKED, summary: 'No active revision-bound reviewer assignment exists.', recommendations: ['Create the assignment in /workspace/governance/reviewers.'] };
    const conflict = await context.onboarding.conflicts.latest({
      organizationId: context.config.organizationId,
      workflowInstanceId: target.workflowInstanceId,
      subjectRevision: target.subjectRevision,
      reviewerAccountId: actor.id,
    });
    try { context.onboarding.conflicts.policy.assertMayReview(conflict); }
    catch (error) { return { status: CHECK_STATUS.FAIL, summary: error.message, evidence: { conflictStatus: conflict?.status || null } }; }
    try {
      await context.onboarding.guard.assert({
        domain: target.domain, workflowInstanceId: target.workflowInstanceId,
        subjectId: target.subjectId, subjectRevision: target.subjectRevision,
        reviewRole: target.reviewRole, transition: target.transition,
      }, actor);
    } catch (error) {
      return { status: CHECK_STATUS.FAIL, summary: error.message, evidence: { assignmentId: assignment.id, conflictStatus: conflict?.status || null } };
    }
    return { status: CHECK_STATUS.PASS, summary: 'The reviewer has explicit current authority and no blocking conflict.', evidence: { assignmentId: assignment.id, reviewerAccountId: actor.id, conflictStatus: conflict?.status || 'NONE' } };
  }
}
