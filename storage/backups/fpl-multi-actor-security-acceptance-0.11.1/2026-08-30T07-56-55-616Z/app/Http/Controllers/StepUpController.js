'use strict';

import Controller from '#routes-http/controller/Controller.js';
import { getInstitutionalRuntime } from '#app/Identity/Runtime/InstitutionalRuntime.js';
import { getOnboardingRuntime } from '#app/Onboarding/Runtime/OnboardingRuntime.js';
import { requestInput, param, query, path } from '#app/Onboarding/Http/onboardingRequest.js';

export default class StepUpController extends Controller {
  async guard(req){const institutional=await getInstitutionalRuntime({request:req});const actor=await institutional.identity.resolveActor(req);return {institutional,actor,onboarding:await getOnboardingRuntime()};}
  async show(req){const {actor,onboarding}=await this.guard(req);const action=query(req,'action');const subjectId=query(req,'subject');const subjectRevision=query(req,'revision');return this.viewResult('auth.step-up',{title:'Verify sensitive action — First Principle Lab',actor,action,subjectId,subjectRevision,returnTo:query(req,'return','/workspace'),factors:{passkey:Boolean(onboarding.passkeys.api()),mfa:Boolean(onboarding.mfa.api())}});}
  async begin(req){const {actor,onboarding}=await this.guard(req);const input=await requestInput(req);return this.jsonResult(await onboarding.stepUp.begin({...input,sessionId:actor.sessionId},actor));}
  async verify(req){const {actor,onboarding}=await this.guard(req);const input=await requestInput(req);const receipt=await onboarding.stepUp.verify({...input,sessionId:actor.sessionId},actor);return this.jsonResult({ok:true,receipt,returnTo:input.returnTo||'/workspace'});}
}
