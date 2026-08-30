
'use strict';

import CommissioningCheck, { CHECK_STATUS } from '../../Contracts/CommissioningCheck.js';
import { actorFromIdentity, identityForEmail, activeSession } from '../Support/actors.js';

export default class StepUpBindingCheck extends CommissioningCheck {
  constructor() { super({ id: 'multi-actor.step-up-binding', title: 'Action- and revision-bound step-up proof', modes: ['acceptance', 'offboarding'] }); }
  async run(context) {
    const target = context.config.target;
    if (!target.transition || !target.subjectId || !target.subjectRevision) {
      return { status: CHECK_STATUS.BLOCKED, summary: 'A governed workflow target is required to verify step-up binding.' };
    }
    const identity = context.acceptanceState?.get('reviewerIdentity') || await identityForEmail(context, context.config.reviewer.email);
    const session = identity?.account ? await activeSession(context, identity.account.id) : null;
    if (!identity || !session) return { status: CHECK_STATUS.BLOCKED, summary: 'The reviewer needs an active authenticated session.' };
    const actor = actorFromIdentity(context, identity, session);
    const input = { sessionId: session.id, action: `workflow:${target.transition}`, subjectId: target.subjectId, subjectRevision: target.subjectRevision };
    try {
      const receipt = await context.onboarding.stepUp.assert(input, actor);
      context.acceptanceState?.set('reviewerActor', actor);
      return { status: CHECK_STATUS.PASS, summary: 'A current step-up receipt matches the exact actor, session, action, subject, and revision.', evidence: { factor: receipt.factor, issuedAt: receipt.issuedAt, expiresAt: receipt.expiresAt } };
    } catch {
      return { status: CHECK_STATUS.BLOCKED, summary: 'No matching current step-up receipt exists.', recommendations: ['Sign in as the reviewer and complete the step-up flow for the configured action and revision.'] };
    }
  }
}
