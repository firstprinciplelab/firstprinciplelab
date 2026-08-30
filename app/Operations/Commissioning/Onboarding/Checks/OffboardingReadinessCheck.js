

'use strict';

import CommissioningCheck, { CHECK_STATUS } from '../../Contracts/CommissioningCheck.js';
import { identityForEmail, actorFromIdentity, activeSession } from '../Support/actors.js';

export default class OffboardingReadinessCheck extends CommissioningCheck {
  constructor() { super({ id: 'multi-actor.offboarding', title: 'Reviewer offboarding and authority revocation', modes: ['offboarding'], destructive: true }); }
  async run(context) {
    if (!context.config.allowOffboarding) return { status: CHECK_STATUS.BLOCKED, summary: 'Explicit offboarding authorization is absent.' };
    const identity = await identityForEmail(context, context.config.reviewer.email);
    const membership = identity?.memberships?.find((entry) => entry.organizationId === context.config.organizationId && entry.status === 'ACTIVE');
    if (!identity || !membership) return { status: CHECK_STATUS.BLOCKED, summary: 'The configured reviewer has no active membership to offboard.' };
    const ownerIdentity = await identityForEmail(context, context.config.owner.email);
    const ownerSession = ownerIdentity?.account ? await activeSession(context, ownerIdentity.account.id) : null;
    const owner = ownerIdentity && ownerSession ? actorFromIdentity(context, ownerIdentity, ownerSession) : null;
    if (!owner) return { status: CHECK_STATUS.BLOCKED, summary: 'An active, recently authenticated owner session is required for offboarding.' };
    try {
      await context.onboarding.stepUp.assert({
        sessionId: owner.sessionId,
        action: 'identity:member.offboard',
        subjectId: membership.id,
        subjectRevision: String(membership.version || 1),
      }, owner);
    } catch {
      return { status: CHECK_STATUS.BLOCKED, summary: 'An exact owner step-up receipt is required for this membership revision.' };
    }
    const result = await context.onboarding.membership.offboard({
      membershipId: membership.id,
      reason: 'Controlled multi-actor commissioning offboarding and authority-revocation verification.',
    }, owner);
    const current = await context.onboarding.identity.repository.findMembership({ id: membership.id });
    const assignments = await context.onboarding.repository.listAssignments({ reviewerMembershipId: membership.id });
    const activeSessions = (await context.onboarding.identity.repository.listSessions(identity.account.id)).filter((entry) => entry.status === 'ACTIVE');
    const pass = current?.status === 'REVOKED' && !assignments.some((entry) => entry.status === 'ACTIVE') && activeSessions.length === 0;
    return { status: pass ? CHECK_STATUS.PASS : CHECK_STATUS.FAIL, summary: pass ? 'Offboarding revoked membership, sessions, and reviewer assignments.' : 'Offboarding left active authority behind.', evidence: { membershipStatus: current?.status, activeAssignments: assignments.filter((entry) => entry.status === 'ACTIVE').length, activeSessions: activeSessions.length, result } };
  }
}
