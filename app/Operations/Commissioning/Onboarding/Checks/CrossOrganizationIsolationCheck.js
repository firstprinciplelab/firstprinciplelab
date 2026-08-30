

'use strict';

import CommissioningCheck, { CHECK_STATUS } from '../../Contracts/CommissioningCheck.js';
import { actorFromIdentity, identityForEmail, activeSession } from '../Support/actors.js';

export default class CrossOrganizationIsolationCheck extends CommissioningCheck {
  constructor() { super({ id: 'multi-actor.cross-organization-isolation', title: 'Cross-organization reviewer isolation', modes: ['acceptance', 'offboarding'] }); }
  async run(context) {
    const target = context.config.target;
    if (!target.workflowInstanceId || !target.subjectRevision || !target.reviewRole) {
      return { status: CHECK_STATUS.SKIP, summary: 'No governed target is configured for isolation testing.' };
    }
    const identity = context.acceptanceState?.get('reviewerIdentity')
      || await identityForEmail(context, context.config.reviewer.email);
    const session = identity?.account ? await activeSession(context, identity.account.id) : null;
    const reviewer = actorFromIdentity(context, identity, session);
    if (!reviewer) return { status: CHECK_STATUS.BLOCKED, summary: 'Reviewer identity is unavailable for isolation testing.' };
    const outsider = {
      ...reviewer,
      organizationId: context.config.outsider.email
        ? `${context.config.organizationId}:outsider:${context.config.outsider.email}`
        : `${context.config.organizationId}:other`,
    };
    try {
      await context.onboarding.guard.assert({
        domain: target.domain,
        workflowInstanceId: target.workflowInstanceId,
        subjectId: target.subjectId,
        subjectRevision: target.subjectRevision,
        reviewRole: target.reviewRole,
        transition: target.transition || 'review',
      }, outsider);
      return { status: CHECK_STATUS.FAIL, summary: 'The reviewer retained authority after its organization context was changed.' };
    } catch (error) {
      return {
        status: CHECK_STATUS.PASS,
        summary: 'The same reviewer identity is denied when evaluated under another organization.',
        evidence: { denialCode: error.code || error.name, reviewerAccountId: reviewer.id },
      };
    }
  }
}
