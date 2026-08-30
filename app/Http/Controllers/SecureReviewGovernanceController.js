
'use strict';

import Controller from '#routes-http/controller/Controller.js';
import { getInstitutionalRuntime } from '#app/Identity/Runtime/InstitutionalRuntime.js';
import { getOnboardingRuntime } from '#app/Onboarding/Runtime/OnboardingRuntime.js';
import { requestInput, param } from '#app/Onboarding/Http/onboardingRequest.js';

function expected(actor, purpose, resourceId, revision = '1') {
  return {
    purpose, actorId: actor.id, sessionId: actor.sessionId,
    organizationId: actor.organizationId, resourceId: String(resourceId || ''),
    revision: String(revision || ''),
  };
}

export default class SecureReviewGovernanceController extends Controller {
  async guard(req, permission) {
    const institutional = await getInstitutionalRuntime({ request: req });
    const actor = await institutional.identity.resolveActor(req);
    await institutional.identity.authorize(actor, 'workspace.access');
    await institutional.identity.authorize(actor, permission);
    return { institutional, actor, onboarding: await getOnboardingRuntime() };
  }

  async index(req) {
    const { actor, onboarding } = await this.guard(req, 'review.governance.read');
    const model = await onboarding.application.dashboard(actor);
    return this.viewResult('workspace.governance.reviewers.index', {
      title: 'Reviewer governance — First Principle Lab',
      ...model,
      conflicts: await onboarding.repository.listAudit?.({ organizationId: actor.organizationId }) || [],
      csrfAssign: onboarding.csrf.issue(expected(actor, 'reviewer.assign', actor.organizationId)),
      csrfConflict: onboarding.csrf.issue(expected(actor, 'reviewer.conflict.declare', actor.organizationId)),
      assignments: model.assignments.map((assignment) => ({
        ...assignment,
        csrfRevoke: onboarding.csrf.issue(expected(
          actor, 'reviewer.assignment.revoke', assignment.id, assignment.version || 1,
        )),
      })),
      memberships: model.memberships.map((membership) => ({
        ...membership,
        csrfOffboard: onboarding.csrf.issue(expected(
          actor, 'member.offboard', membership.id, membership.version || 1,
        )),
      })),
    });
  }

  async assign(req) {
    const { actor, onboarding } = await this.guard(req, 'review.assignments.manage');
    const input = await requestInput(req);
    onboarding.csrf.verify(input._csrf, expected(actor, 'reviewer.assign', actor.organizationId));
    await onboarding.assignments.assign(input, actor);
    return this.redirectResult('/workspace/governance/reviewers', 303);
  }

  async revoke(req) {
    const { actor, onboarding } = await this.guard(req, 'review.assignments.manage');
    const input = await requestInput(req);
    const assignment = await onboarding.repository.findAssignment(param(req, 'assignment'));
    if (!assignment) return this.redirectResult('/workspace/governance/reviewers', 303);
    onboarding.csrf.verify(input._csrf, expected(
      actor, 'reviewer.assignment.revoke', assignment.id, assignment.version || 1,
    ));
    await onboarding.assignments.revoke(assignment.id, actor, input.reason);
    return this.redirectResult('/workspace/governance/reviewers', 303);
  }

  async declare(req) {
    const { actor, onboarding } = await this.guard(req, 'review.conflicts.declare');
    const input = await requestInput(req);
    onboarding.csrf.verify(input._csrf, expected(actor, 'reviewer.conflict.declare', actor.organizationId));
    await onboarding.conflicts.declare({
      ...input, organizationId: actor.organizationId,
      reviewerAccountId: actor.id, declaredBy: actor.id,
    }, actor);
    return this.redirectResult('/workspace/governance/reviewers', 303);
  }

  async offboard(req) {
    const { actor, onboarding } = await this.guard(req, 'identity.members.offboard');
    const input = await requestInput(req);
    const membership = await onboarding.identity.findMembership(param(req, 'membership'));
    if (!membership) return this.redirectResult('/workspace/governance/reviewers', 303);
    onboarding.csrf.verify(input._csrf, expected(
      actor, 'member.offboard', membership.id, membership.version || 1,
    ));
    await onboarding.membership.offboard({
      ...input, membershipId: membership.id,
    }, actor);
    return this.redirectResult('/workspace/governance/reviewers', 303);
  }
}
