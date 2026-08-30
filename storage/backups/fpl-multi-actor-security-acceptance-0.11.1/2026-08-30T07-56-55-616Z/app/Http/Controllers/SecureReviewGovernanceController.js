'use strict';

import Controller from '#routes-http/controller/Controller.js';
import { getInstitutionalRuntime } from '#app/Identity/Runtime/InstitutionalRuntime.js';
import { getOnboardingRuntime } from '#app/Onboarding/Runtime/OnboardingRuntime.js';
import { requestInput, param, query, path } from '#app/Onboarding/Http/onboardingRequest.js';

export default class SecureReviewGovernanceController extends Controller {
  async guard(req,permission){const institutional=await getInstitutionalRuntime({request:req});const actor=await institutional.identity.resolveActor(req);await institutional.identity.authorize(actor,'workspace.access');await institutional.identity.authorize(actor,permission);return {institutional,actor,onboarding:await getOnboardingRuntime()};}
  async index(req){const {actor,onboarding}=await this.guard(req,'review.governance.read');return this.viewResult('workspace.governance.reviewers.index',{title:'Reviewer governance — First Principle Lab',actor,assignments:await onboarding.repository.listAssignments({organizationId:actor.organizationId}),conflicts:await onboarding.repository.listAudit?.({organizationId:actor.organizationId})||[]});}
  async assign(req){const {actor,onboarding}=await this.guard(req,'review.assignments.manage');await onboarding.assignments.assign(await requestInput(req),actor);return this.redirectResult('/workspace/governance/reviewers',303);}
  async revoke(req){const {actor,onboarding}=await this.guard(req,'review.assignments.manage');const input=await requestInput(req);await onboarding.assignments.revoke(param(req,'assignment'),actor,input.reason);return this.redirectResult('/workspace/governance/reviewers',303);}
  async declare(req){const {actor,onboarding}=await this.guard(req,'review.conflicts.declare');await onboarding.conflicts.declare({...await requestInput(req),reviewerAccountId:actor.id,declaredBy:actor.id},actor);return this.redirectResult('/workspace/governance/reviewers',303);}
  async offboard(req){const {actor,onboarding}=await this.guard(req,'identity.members.offboard');await onboarding.membership.offboard({...await requestInput(req),membershipId:param(req,'membership')},actor);return this.redirectResult('/workspace/governance/reviewers',303);}
}
