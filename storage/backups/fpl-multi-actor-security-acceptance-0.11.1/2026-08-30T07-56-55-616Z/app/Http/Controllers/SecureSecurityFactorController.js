'use strict';

import Controller from '#routes-http/controller/Controller.js';
import { getInstitutionalRuntime } from '#app/Identity/Runtime/InstitutionalRuntime.js';
import { getOnboardingRuntime } from '#app/Onboarding/Runtime/OnboardingRuntime.js';
import { requestInput, param, query, path } from '#app/Onboarding/Http/onboardingRequest.js';

export default class SecureSecurityFactorController extends Controller {
  async guard(req){const institutional=await getInstitutionalRuntime({request:req});const actor=await institutional.identity.resolveActor(req);await institutional.identity.authorize(actor,'workspace.access');await institutional.identity.authorize(actor,'identity.factors.manage');return {institutional,actor,onboarding:await getOnboardingRuntime()};}
  async index(req){const {actor,onboarding}=await this.guard(req);return this.viewResult('workspace.security.factors',{title:'Security factors — First Principle Lab',...(await onboarding.application.factors(actor))});}
  async passkeyOptions(req){const {actor,onboarding}=await this.guard(req);return this.jsonResult(await onboarding.passkeys.registrationOptions({actor}));}
  async passkeyRegister(req){const {actor,onboarding}=await this.guard(req);return this.jsonResult(await onboarding.passkeys.verifyRegistration({actor,response:await requestInput(req)}));}
  async mfaBegin(req){const {actor,onboarding}=await this.guard(req);return this.jsonResult(await onboarding.mfa.beginEnrollment({actor}));}
  async mfaVerify(req){const {actor,onboarding}=await this.guard(req);return this.jsonResult(await onboarding.mfa.verifyEnrollment({actor,response:await requestInput(req)}));}
}
