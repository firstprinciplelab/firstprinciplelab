

'use strict';

import Controller from '#routes-http/controller/Controller.js';
import { getInstitutionalRuntime } from '#app/Identity/Runtime/InstitutionalRuntime.js';
import { getOnboardingRuntime } from '#app/Onboarding/Runtime/OnboardingRuntime.js';
import { requestInput } from '#app/Onboarding/Http/onboardingRequest.js';

function csrfExpected(actor, purpose) {
  return {
    purpose, actorId: actor.id, sessionId: actor.sessionId,
    organizationId: actor.organizationId, resourceId: actor.id,
  };
}

export default class SecureSecurityFactorController extends Controller {
  async guard(req) {
    const institutional = await getInstitutionalRuntime({ request: req });
    const actor = await institutional.identity.resolveActor(req);
    await institutional.identity.authorize(actor, 'workspace.access');
    await institutional.identity.authorize(actor, 'identity.factors.manage');
    return { institutional, actor, onboarding: await getOnboardingRuntime() };
  }

  async index(req) {
    const { actor, onboarding } = await this.guard(req);
    return this.viewResult('workspace.security.factors', {
      title: 'Security factors — First Principle Lab',
      ...(await onboarding.application.factors(actor)),
      csrf: {
        passkey: onboarding.csrf.issue(csrfExpected(actor, 'factor.passkey.enroll')),
        mfa: onboarding.csrf.issue(csrfExpected(actor, 'factor.mfa.enroll')),
      },
    });
  }

  async passkeyOptions(req) {
    const { actor, onboarding } = await this.guard(req);
    const input = await requestInput(req);
    onboarding.csrf.verify(input._csrf, csrfExpected(actor, 'factor.passkey.enroll'));
    return this.jsonResult(await onboarding.passkeys.registrationOptions({ actor }));
  }

  async passkeyRegister(req) {
    const { actor, onboarding } = await this.guard(req);
    const input = await requestInput(req);
    onboarding.csrf.verify(input._csrf, csrfExpected(actor, 'factor.passkey.enroll'));
    return this.jsonResult(await onboarding.passkeys.verifyRegistration({
      actor, response: input.credential || input.response || input,
      challengeId: input.challengeId,
    }));
  }

  async mfaBegin(req) {
    const { actor, onboarding } = await this.guard(req);
    const input = await requestInput(req);
    onboarding.csrf.verify(input._csrf, csrfExpected(actor, 'factor.mfa.enroll'));
    return this.jsonResult(await onboarding.mfa.beginEnrollment({ actor }));
  }

  async mfaVerify(req) {
    const { actor, onboarding } = await this.guard(req);
    const input = await requestInput(req);
    onboarding.csrf.verify(input._csrf, csrfExpected(actor, 'factor.mfa.enroll'));
    return this.jsonResult(await onboarding.mfa.verifyEnrollment({ actor, response: input }));
  }
}
