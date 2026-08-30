

'use strict';

import { auditId, outboxId } from '../Support/ids.js';
import { StepUpRequiredError } from '../Errors/OnboardingErrors.js';

export class MembershipLifecycleService {
  constructor(options = {}) {
    this.identity = options.identity;
    this.onboarding = options.onboarding || options.repository;
    this.stepUp = options.stepUp || null;
  }

  async offboard(input = {}, actor = {}) {
    const current = await this.identity.findMembership(input.membershipId);
    if (!current) return null;
    if (!this.stepUp) throw new StepUpRequiredError('Membership offboarding requires step-up authority.');
    await this.stepUp.assert({
      sessionId: actor.sessionId,
      action: 'identity:member.offboard',
      subjectId: current.id,
      subjectRevision: String(current.version || 1),
    }, actor);

    const result = await this.identity.offboardMembership(actor, {
      membershipId: current.id,
      reason: input.reason,
    });
    if (!result?.membership) return null;
    const membership = result.membership;
    return await this.onboarding.transaction(async (repo) => {
      const active = await repo.listAssignments({ reviewerMembershipId: membership.id, status: 'ACTIVE' });
      let assignmentsRevoked = 0;
      for (const assignment of active) {
        await repo.updateAssignment(assignment.id, {
          status: 'REVOKED', revokedAt: new Date().toISOString(), revokedBy: actor.id,
          revocationReason: 'MEMBER_OFFBOARDED',
        }, assignment.version);
        assignmentsRevoked += 1;
      }
      if (result.alreadyRevoked && assignmentsRevoked === 0) {
        return { ...result, assignmentsRevoked, recovered: true };
      }
      const event = {
        id: `lifecycle:${membership.id}:${Date.now()}`, type: 'MEMBER_OFFBOARDED',
        membershipId: membership.id, accountId: membership.accountId,
        organizationId: membership.organizationId, actorId: actor.id,
        reason: String(input.reason || ''), sessionsRevoked: result.sessionsRevoked,
        assignmentsRevoked, createdAt: new Date().toISOString(),
      };
      await repo.appendLifecycle?.(event);
      await repo.appendAudit({
        id: auditId(), action: 'MEMBER_OFFBOARDED', actorId: actor.id,
        organizationId: membership.organizationId, resourceType: 'membership',
        resourceId: membership.id, createdAt: event.createdAt,
        details: { sessionsRevoked: result.sessionsRevoked, assignmentsRevoked },
      });
      await repo.appendOutbox({
        id: outboxId(), event: 'OnboardingMemberOffboarded', status: 'PENDING',
        attempts: 0, fence: 0, organizationId: membership.organizationId,
        aggregateType: 'membership', aggregateId: membership.id,
        payload: { membershipId: membership.id, accountId: membership.accountId },
        createdAt: event.createdAt, updatedAt: event.createdAt,
      });
      return { ...result, assignmentsRevoked, event, recovered: false };
    });
  }
}

export default MembershipLifecycleService;
