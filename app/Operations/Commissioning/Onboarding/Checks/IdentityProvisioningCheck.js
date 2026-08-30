
'use strict';

import CommissioningCheck, { CHECK_STATUS } from '../../Contracts/CommissioningCheck.js';
import { identityForEmail } from '../Support/actors.js';

export default class IdentityProvisioningCheck extends CommissioningCheck {
  constructor() { super({ id: 'multi-actor.identity-provisioning', title: 'Invited-member identity provisioning', modes: ['acceptance', 'offboarding'] }); }
  async run(context) {
    let identity = await identityForEmail(context, context.config.reviewer.email);
    if (!identity && !context.config.allowProvision) {
      return { status: CHECK_STATUS.BLOCKED, summary: 'Reviewer identity is absent and provisioning is not authorized.', recommendations: ['Set FPL_MULTI_ACTOR_ALLOW_PROVISION=true and provide process-scoped reviewer credentials.'] };
    }
    if (!identity) {
      const password = process.env.FPL_MULTI_ACTOR_REVIEWER_PASSWORD;
      if (!password) return { status: CHECK_STATUS.BLOCKED, summary: 'Reviewer password is required for controlled provisioning.' };
      const created = await context.onboarding.invitations.create({
        organizationId: context.config.organizationId,
        email: context.config.reviewer.email,
        name: context.config.reviewer.name,
        roles: context.config.reviewer.roles,
      }, { id: 'multi-actor-commissioning' });
      await context.onboarding.invitations.accept(created.token, {
        email: context.config.reviewer.email,
        name: context.config.reviewer.name,
        password,
      });
      identity = await identityForEmail(context, context.config.reviewer.email);
    }
    const membership = identity?.memberships?.find((entry) => entry.organizationId === context.config.organizationId && entry.status === 'ACTIVE');
    const hashValid = Boolean(identity?.account?.passwordHash)
      && await context.onboarding.identity.hash.verify(String(process.env.FPL_MULTI_ACTOR_REVIEWER_PASSWORD || ''), identity.account.passwordHash).catch(() => false);
    context.acceptanceState?.set('reviewerIdentity', identity);
    return {
      status: identity?.account && membership && (hashValid || !process.env.FPL_MULTI_ACTOR_REVIEWER_PASSWORD) ? CHECK_STATUS.PASS : CHECK_STATUS.FAIL,
      summary: identity?.account && membership ? 'Invited reviewer has a durable account and active organization membership.' : 'Invited reviewer provisioning is incomplete.',
      evidence: {
        accountId: identity?.account?.id || null,
        membershipId: membership?.id || null,
        roles: membership?.roles || [],
        permissionCount: membership?.permissions?.length || 0,
        passwordHashPresent: Boolean(identity?.account?.passwordHash),
        suppliedPasswordVerified: process.env.FPL_MULTI_ACTOR_REVIEWER_PASSWORD ? hashValid : null,
      },
    };
  }
}
