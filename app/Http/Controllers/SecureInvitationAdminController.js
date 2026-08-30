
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

export default class SecureInvitationAdminController extends Controller {
  async guard(req, permission = 'identity.invitations.manage') {
    const institutional = await getInstitutionalRuntime({ request: req });
    const actor = await institutional.identity.resolveActor(req);
    await institutional.identity.authorize(actor, 'workspace.access');
    await institutional.identity.authorize(actor, permission);
    return { institutional, actor, onboarding: await getOnboardingRuntime() };
  }

  async index(req) {
    const { actor, onboarding } = await this.guard(req);
    const model = await onboarding.application.dashboard(actor);
    return this.viewResult('workspace.governance.invitations.index', {
      title: 'Institutional invitations — First Principle Lab',
      ...model,
      csrfCreate: onboarding.csrf.issue(expected(actor, 'invitation.create', actor.organizationId)),
      invitations: model.invitations.map((invitation) => ({
        ...invitation,
        csrfRevoke: onboarding.csrf.issue(expected(
          actor, 'invitation.revoke', invitation.id, invitation.version || 1,
        )),
      })),
    });
  }

  async create(req) {
    const { actor, onboarding } = await this.guard(req);
    const input = await requestInput(req);
    onboarding.csrf.verify(input._csrf, expected(actor, 'invitation.create', actor.organizationId));
    await onboarding.invitations.create({
      ...input,
      organizationId: actor.organizationId,
      roles: Array.isArray(input.roles) ? input.roles : String(input.roles || '').split(','),
    }, actor);
    return this.redirectResult('/workspace/governance/invitations', 303);
  }

  async revoke(req) {
    const { actor, onboarding } = await this.guard(req);
    const input = await requestInput(req);
    const invitation = await onboarding.repository.findInvitation(param(req, 'invitation'));
    if (!invitation) return this.redirectResult('/workspace/governance/invitations', 303);
    onboarding.csrf.verify(input._csrf, expected(
      actor, 'invitation.revoke', invitation.id, invitation.version || 1,
    ));
    await onboarding.invitations.revoke(invitation.id, actor, input.reason);
    return this.redirectResult('/workspace/governance/invitations', 303);
  }
}
