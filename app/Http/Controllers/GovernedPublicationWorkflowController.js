'use strict';
import Parent from '#controllers/SecurePublicationWorkflowController.js';
import { getInstitutionalRuntime } from '#app/Identity/Runtime/InstitutionalRuntime.js';
import { getOnboardingRuntime } from '#app/Onboarding/Runtime/OnboardingRuntime.js';
import { requestInput } from '#app/Onboarding/Http/onboardingRequest.js';
export default class GovernedController extends Parent {
  async transition(req,...rest) {
    const institutional=await getInstitutionalRuntime({request:req});const actor=await institutional.identity.resolveActor(req);const input=await requestInput(req);const onboarding=await getOnboardingRuntime();
    await onboarding.guard.assert({domain:'publication',workflowInstanceId:input.instanceId||req?.params?.instance,subjectId:input.subjectId||req?.params?.record,subjectRevision:input.subjectRevision,reviewRole:input.reviewRole,transition:input.transition||req?.params?.transition},actor);
    try{req.__fplWorkflowInput=input;}catch{}
    return await super.transition(req,...rest);
  }
}
